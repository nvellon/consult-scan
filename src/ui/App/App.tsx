import { useEffect, useMemo, useRef, useState } from "react";

import { detectCondition } from "@/analysis/conditions";
import { diagnose } from "@/analysis/diagnosis";
import type { Sample } from "@/analysis/evaluate";
import { evaluateAll, StatusFilter, windowMean } from "@/analysis/evaluate";
import type { FuelSettings, TripState } from "@/analysis/fuel";
import { addToTrip, calibrate, DEFAULT_FUEL_SETTINGS, emptyTrip } from "@/analysis/fuel";
import { pathfinderRules, VQ30DE_RULES } from "@/analysis/reference-ranges";
import { rulesWithout, suspectParams } from "@/analysis/suspect-registers";
import { PUBLIC_DEMO } from "@/config";
import type { CsvRecording } from "@/logging/csv";
import { downloadText, readCsv, timestampForFile, toCsv } from "@/logging/csv";
import type { FaultCodeReading } from "@/protocol/fault-codes";
import type { SessionState } from "@/protocol/session";
import { ConsultSession, HISTORY_LIMIT, PATHFINDER_PARAMS } from "@/protocol/session";
import type { UnitId } from "@/protocol/units";
import { UNITS } from "@/protocol/units";
import { SimulatorTransport } from "@/transport/simulator";
import type { Transport, TransportKind } from "@/transport/types";
import { WebSerialTransport } from "@/transport/web-serial";
import { WebUsbFtdiTransport } from "@/transport/webusb-ftdi";
import {
  BitsPanel,
  CoveragePanel,
  DemoBanner,
  DiagnosisPanel,
  FaultCodesPanel,
  FuelPanel,
  Intro,
  LiveTable,
  RomPanel,
  SimulatorPanel,
} from "@/ui/components";
import { CsvReplayPanel } from "@/ui/components/CsvReplayPanel";
import { createCx } from "@/ui/lib";
import { describeError, describeProgress, m } from "@/ui/messages";

import styles from "./App.module.css";
import {
  FUEL_SETTINGS_KEY,
  FUEL_TRIP_KEY,
  TRAFFIC_LIMIT,
  TREND_WINDOW_MS,
  TRIP_SAVE_MS,
  UI_REFRESH_MS,
  VEHICLE_PROFILE_KEY,
} from "./constants";
import { prepareReplay, replayReferences, replaySampleIndex } from "./replay";
import { loadJson, restoreDeepScan, saveJson } from "./storage";

const cx = createCx(styles);
type VehicleProfile = "pathfinder" | "maxima";

const FUEL_PRESETS: Record<VehicleProfile, FuelSettings> = {
  maxima: DEFAULT_FUEL_SETTINGS,
  // FU-304: provisional VG33E replacement-injector flow and assumed dead time.
  pathfinder: { ...DEFAULT_FUEL_SETTINGS, injectorCcMin: 246 },
};

function fuelStorageKey(key: string, profile: VehicleProfile): string {
  return profile === "maxima" ? key : `${key}.${profile}`;
}

function defaultSource(profile: VehicleProfile, demo: boolean): TransportKind {
  if ((!demo || profile === "pathfinder") && WebSerialTransport.isSupported()) return "web-serial";
  return profile === "pathfinder" ? "web-usb-ftdi" : "simulator";
}

export function App({ demo = PUBLIC_DEMO }: { demo?: boolean }) {
  const [profile, setProfile] = useState<VehicleProfile>(() => {
    const fallback = demo ? "maxima" : "pathfinder";
    const { profile } = loadJson(VEHICLE_PROFILE_KEY, { profile: fallback });
    return profile === "pathfinder" || profile === "maxima" ? profile : fallback;
  });
  const pathfinder = profile === "pathfinder";
  const [source, setSource] = useState<TransportKind>(() => defaultSource(profile, demo));
  const [requesting, setRequesting] = useState(false);
  const [session, setSession] = useState<ConsultSession | null>(null);
  const [view, setView] = useState<"overview" | "live" | "rom">("overview");
  const [changingView, setChangingView] = useState(false);
  const viewChange = useRef(false);
  const [state, setState] = useState<SessionState>("disconnected");
  const [message, setMessage] = useState("");
  const [, setTick] = useState(0);
  const [codes, setCodes] = useState<FaultCodeReading[] | null>(null);
  const [recording, setRecording] = useState<Sample[] | null>(null);
  const recordingRef = useRef<Sample[] | null>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const [replay, setReplay] = useState<{ filename: string; recording: CsvRecording } | null>(null);
  const [replayPosition, setReplayPosition] = useState(0);
  const [loadingCsv, setLoadingCsv] = useState(false);
  const [csvError, setCsvError] = useState("");
  const traffic = useRef<string[]>([]);
  const statusFilter = useRef(new StatusFilter());
  // FU-2xx/3xx: trip and settings live in refs so the sample callback always sees the latest.
  const [fuelSettings, setFuelSettingsState] = useState<FuelSettings>(() =>
    loadJson(fuelStorageKey(FUEL_SETTINGS_KEY, profile), FUEL_PRESETS[profile]),
  );
  const fuelSettingsRef = useRef(fuelSettings);
  const [initialTrip] = useState(() => loadJson(fuelStorageKey(FUEL_TRIP_KEY, profile), emptyTrip()));
  const trip = useRef<TripState>({ ...initialTrip, lastT: undefined });
  const lastTripSave = useRef(0);

  const setFuelSettings = (s: FuelSettings) => {
    fuelSettingsRef.current = s;
    setFuelSettingsState(s);
    saveJson(fuelStorageKey(FUEL_SETTINGS_KEY, profile), s);
  };
  const resetTrip = () => {
    trip.current = emptyTrip();
    saveJson(fuelStorageKey(FUEL_TRIP_KEY, profile), trip.current);
    setTick((n) => n + 1);
  };

  // Throttle React renders; samples arrive at up to ~25 Hz.
  useEffect(() => {
    if (state !== "streaming") return;
    const id = setInterval(() => setTick((n) => n + 1), UI_REFRESH_MS);
    return () => clearInterval(id);
  }, [state]);

  const connect = async (kind: TransportKind = source) => {
    if (loadingCsv || replay) return;
    setMessage("");
    setRequesting(true);
    let transport: Transport & { describe(): string };
    try {
      transport =
        kind === "simulator"
          ? new SimulatorTransport()
          : kind === "web-serial"
            ? await WebSerialTransport.request()
            : await WebUsbFtdiTransport.request();
    } catch (err) {
      setMessage(describeError(err));
      return;
    } finally {
      setRequesting(false);
    }
    traffic.current = [`# ${new Date().toISOString()} ${transport.describe()}`];
    statusFilter.current = new StatusFilter();
    transport.onTraffic = (dir, bytes) => {
      const line = `${dir === "tx" ? "W" : "R"} ${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      traffic.current.push(line);
      if (traffic.current.length > TRAFFIC_LIMIT) traffic.current.splice(1, traffic.current.length - TRAFFIC_LIMIT);
    };
    const s = new ConsultSession(
      transport,
      {
        onState: (st, msg) => {
          setState(st);
          if (msg) setMessage(describeError(msg));
        },
        onProgress: (p) => setMessage(describeProgress(p)),
        onSample: (sample) => {
          recordingRef.current?.push(sample);
          const { rpm, injLh, injRh } = sample.values;
          if (s.unit !== "engine" || rpm === undefined || (injLh === undefined && injRh === undefined)) {
            trip.current.lastT = undefined;
            return;
          }
          addToTrip(trip.current, sample.t, sample.values, fuelSettingsRef.current);
          if (sample.t - lastTripSave.current > TRIP_SAVE_MS) {
            lastTripSave.current = sample.t;
            saveJson(fuelStorageKey(FUEL_TRIP_KEY, profile), { ...trip.current, lastT: undefined });
          }
        },
      },
      undefined,
      pathfinder,
    );
    setView("overview");
    setSession(s);
    setCodes(null);
    try {
      await s.connect(false);
      setMessage(m.connectedVia(transport.describe()));
    } catch (err) {
      setMessage(describeError(err));
    }
  };

  // LOG-301, LOG-304: offline recordings never enter the live session or its sample callback.
  const openCsv = async (file: File) => {
    if (session || requesting || loadingCsv || replay) return;
    setLoadingCsv(true);
    setCsvError("");
    try {
      setReplayPosition(0);
      setReplay({ filename: file.name, recording: readCsv(await file.text()) });
    } catch (error) {
      setCsvError(describeError(error));
    } finally {
      setLoadingCsv(false);
    }
  };

  const startDemo = () => {
    setSource("simulator");
    void connect("simulator");
  };

  const selectVehicle = (vehicle: VehicleProfile) => {
    saveJson(fuelStorageKey(FUEL_TRIP_KEY, profile), { ...trip.current, lastT: undefined });
    const settings = loadJson(fuelStorageKey(FUEL_SETTINGS_KEY, vehicle), FUEL_PRESETS[vehicle]);
    fuelSettingsRef.current = settings;
    setFuelSettingsState(settings);
    trip.current = { ...loadJson(fuelStorageKey(FUEL_TRIP_KEY, vehicle), emptyTrip()), lastT: undefined };
    lastTripSave.current = 0;
    setProfile(vehicle);
    saveJson(VEHICLE_PROFILE_KEY, { profile: vehicle });
    setMessage("");
    if (source === "simulator" || (source === "web-usb-ftdi" && !WebUsbFtdiTransport.isSupported())) {
      setSource(defaultSource(vehicle, demo));
    }
  };

  const toggleRecording = () => {
    if (recordingRef.current) {
      const samples = recordingRef.current;
      recordingRef.current = null;
      setRecording(null);
      if (session && samples.length) {
        downloadText(`consult-${timestampForFile()}.csv`, toCsv(session.params, samples));
      }
    } else {
      recordingRef.current = [];
      setRecording(recordingRef.current);
    }
  };

  const disconnect = async () => {
    await session?.disconnect();
    trip.current.lastT = undefined;
    saveJson(fuelStorageKey(FUEL_TRIP_KEY, profile), trip.current);
    if (recordingRef.current) toggleRecording();
    setSession(null);
  };

  const openView = async (next: typeof view) => {
    if (!session || viewChange.current || next === view) return;
    viewChange.current = true;
    setChangingView(true);
    try {
      if (next === "overview") {
        session.cancelProcedure?.();
        await session.stopStreaming();
        trip.current.lastT = undefined;
      } else if (next === "live") {
        await session.prepareLiveData();
        if (session.state === "disconnected") return;
        restoreDeepScan(session);
        if (!pathfinder) setCodes(await session.readFaultCodes());
        if (pathfinder && !session.params.length) setMessage(m.pathfinder.noRegisters(m.units[session.unit]));
        await session.startStreaming();
      } else if (session.unit !== "engine") {
        await session.selectUnit("engine");
      }
      if (session.state !== "disconnected") setView(next);
    } catch (err) {
      setMessage(describeError(err));
    } finally {
      viewChange.current = false;
      setChangingView(false);
    }
  };

  const selectUnit = async (unit: UnitId) => {
    if (!session) return;
    try {
      await session.selectUnit(unit, () => restoreDeepScan(session));
      trip.current.lastT = undefined;
      setCodes(pathfinder ? null : await session.readFaultCodes());
      if (pathfinder) setMessage(session.params.length ? "" : m.pathfinder.noRegisters(m.units[unit]));
      await session.startStreaming();
    } catch (err) {
      setMessage(describeError(err));
    }
    setTick((n) => n + 1);
  };

  const values = session?.latest ?? {};
  const isEngine = (session?.unit ?? "engine") === "engine";
  // RR-304: condition and statuses come from the last 3 s mean; the table still shows live values.
  const judged = session?.history.length ? windowMean(session.history) : values;
  const condition = detectCondition(judged);
  // RC-101..105: per-ECU suspect registers get no ranges.
  const partNumber = session?.partNumber;
  const ecuIdentity = partNumber?.startsWith("unknown") ? "ECU identification unavailable" : partNumber;
  const suspect = useMemo(() => (isEngine ? suspectParams(partNumber) : new Map()), [partNumber, isEngine]);
  const profileRules = pathfinder ? pathfinderRules(condition, values) : VQ30DE_RULES;
  const rules = useMemo(() => (isEngine ? rulesWithout(profileRules, suspect) : []), [isEngine, profileRules, suspect]);
  const previousRules = useRef(rules);
  if (pathfinder && previousRules.current !== rules) statusFilter.current = new StatusFilter();
  previousRules.current = rules;
  // RR-305: hold a new status 2 s before showing it.
  const evaluations = statusFilter.current.update(
    evaluateAll(judged, condition, rules),
    session?.history.at(-1)?.t ?? 0,
  );
  const now = Date.now();
  const history = session?.history.filter((s) => s.t >= now - TREND_WINDOW_MS) ?? [];
  const problems = Object.values(evaluations).filter((e) => e?.status === "bad" || e?.status === "warn").length;
  const connected = state === "idle" || state === "streaming" || state === "busy";
  // DX-101: engine-only; codes shown are the engine ECU's while on the engine tab.
  const diagnosis =
    session && connected && isEngine
      ? diagnose({ samples: session.history, latest: values, codes, fuel: fuelSettings }, profile)
      : null;
  const sim = session?.transport instanceof SimulatorTransport ? session.transport.ecu : null;
  const replayData = useMemo(
    () => (replay ? prepareReplay(replay.recording, pathfinder ? PATHFINDER_PARAMS : UNITS.engine.params) : null),
    [pathfinder, replay],
  );
  const replayIndex = replayData ? replaySampleIndex(replayData.samples, replayPosition) : 0;
  const replaySample = replayData?.samples[replayIndex];
  const replayHistory = useMemo(
    () =>
      replayData?.samples
        .slice(Math.max(0, replayIndex + 1 - HISTORY_LIMIT), replayIndex + 1)
        .filter((sample) => sample.t >= (replaySample?.t ?? 0) - TREND_WINDOW_MS) ?? [],
    [replayData, replayIndex, replaySample],
  );
  const replayChecks = useMemo(
    () => replayReferences(replayData, replayHistory, pathfinder, replaySample?.analysisSample.values),
    [replayData, replayHistory, pathfinder, replaySample],
  );

  const replayDiagnosis = useMemo(() => {
    if (!replayData?.hasEngineData || !replaySample) return null;
    const samples = replayData.samples
      .slice(Math.max(0, replayIndex + 1 - HISTORY_LIMIT), replayIndex + 1)
      .map((sample) => sample.analysisSample);
    return diagnose({ samples, latest: replaySample.analysisSample.values, codes: null, fuel: fuelSettings }, profile);
  }, [replayData, replaySample, replayIndex, fuelSettings, profile]);
  const displayedDiagnosis = replay ? replayDiagnosis : diagnosis;

  return (
    <div className={cx("app")}>
      <header className={cx("bar")}>
        <div className={cx("brand")}>
          <strong>Consult Scan</strong>
          <span className={cx("muted")}>{pathfinder ? m.pathfinder.subtitle : m.subtitle}</span>
        </div>
        <div className={cx("conn")}>
          <select
            name="vehicle"
            aria-label={m.vehicle}
            value={profile}
            onChange={(e) => selectVehicle(e.target.value === "maxima" ? "maxima" : "pathfinder")}
            disabled={!!session || requesting || loadingCsv || !!replay}
          >
            <option value="pathfinder">{m.vehicles.pathfinder}</option>
            <option value="maxima">{m.vehicles.maxima}</option>
          </select>
          <select
            name="source"
            aria-label={m.source}
            value={source}
            onChange={(e) => setSource(e.target.value as TransportKind)}
            disabled={!!session || requesting || loadingCsv || !!replay}
          >
            <option value="web-serial" disabled={!WebSerialTransport.isSupported()}>
              {m.sourceSerial}
            </option>
            <option value="web-usb-ftdi" disabled={!WebUsbFtdiTransport.isSupported()}>
              {m.sourceFtdi}
            </option>
            {!pathfinder && <option value="simulator">{m.sourceSimulator}</option>}
          </select>
          {session ? (
            <button onClick={() => void disconnect()}>{m.disconnect}</button>
          ) : (
            <button
              className={cx("primary")}
              title={replay ? "Disabled during CSV replay" : undefined}
              onClick={() => void connect()}
              disabled={
                requesting ||
                loadingCsv ||
                !!replay ||
                (pathfinder && !WebSerialTransport.isSupported() && !WebUsbFtdiTransport.isSupported())
              }
            >
              {m.connect}
            </button>
          )}
        </div>
      </header>

      {!WebSerialTransport.isSupported() && <div className={cx("notice")}>{m.noWebSerial}</div>}

      <div className={cx("status")}>
        <span className={cx(`state state-${state}`)}>{replay ? "CSV replay" : m.state[state]}</span>
        {ecuIdentity && <span>{m.ecu(ecuIdentity)}</span>}
        {!pathfinder && connected && isEngine && <span className={cx("cond")}>{m.condition[condition]}</span>}
        {!pathfinder && connected && isEngine && (
          <span className={cx(problems ? "warn-text" : "ok-text")}>
            {problems ? m.outOfReference(problems) : m.allInReference}
          </span>
        )}
        <span className={cx("muted msg")}>{message}</span>
      </div>

      {sim && view === "live" && <SimulatorPanel ecu={sim} />}

      {session && view === "live" && session.availableUnits.length > 1 && (
        <nav className={cx("tabs")} aria-label={m.controlUnit}>
          {session.availableUnits.map((u) => (
            <button
              key={u}
              className={cx(session.unit === u ? "active" : "")}
              onClick={() => void selectUnit(u)}
              disabled={!connected || state === "busy" || changingView}
            >
              {m.units[u]}
            </button>
          ))}
        </nav>
      )}

      {session && view !== "overview" && (
        <nav className={cx("tabs")} aria-label="ECU views">
          <button
            disabled={changingView || (view === "live" && state === "busy")}
            onClick={() => void openView("overview")}
          >
            ECU overview
          </button>
        </nav>
      )}

      {session && view === "overview" ? (
        <main className={cx("overview")} aria-labelledby="overview-title">
          <h2 id="overview-title">ECU overview</h2>
          <div className={cx("overview-actions")}>
            <button
              className={cx("overview-action live-action")}
              aria-labelledby="open-live-title"
              aria-describedby="open-live-description"
              disabled={!connected || state === "busy" || changingView}
              onClick={() => void openView("live")}
            >
              <span className={cx("action-icon")} aria-hidden="true">
                <span className={cx("signal")}>∿</span>
              </span>
              <span className={cx("action-title")} id="open-live-title">
                Live data
              </span>
              <span id="open-live-description">Monitor engine readings, check fault codes, and record a session.</span>
              <span className={cx("action-arrow")} aria-hidden="true">
                →
              </span>
            </button>
            {pathfinder && (
              <button
                className={cx("overview-action ignition-action")}
                aria-labelledby="open-ignition-title"
                aria-describedby="open-ignition-description"
                disabled={!connected || state === "busy" || changingView}
                onClick={() => void openView("rom")}
              >
                <span className={cx("action-icon")} aria-hidden="true">
                  <span className={cx("map-icon")} />
                </span>
                <span className={cx("action-title")} id="open-ignition-title">
                  Ignition maps
                </span>
                <span id="open-ignition-description">View the stored spark advance by engine speed and load.</span>
                <span className={cx("action-arrow")} aria-hidden="true">
                  →
                </span>
              </button>
            )}
          </div>
        </main>
      ) : session && view === "rom" ? (
        <main>
          <RomPanel session={session} disabled={!connected || state === "busy" || changingView} />
        </main>
      ) : (
        <>
          {displayedDiagnosis && <DiagnosisPanel diagnosis={displayedDiagnosis} />}

          <main className={cx("grid")}>
            <div className={cx("col-main")}>
              {replay && replayData && replaySample ? (
                <>
                  <CsvReplayPanel
                    filename={replay.filename}
                    duration={replayData.samples.at(-1)?.t ?? 0}
                    position={replayPosition}
                    setPosition={setReplayPosition}
                    onClose={() => setReplay(null)}
                  />
                  <LiveTable
                    params={replayData.params}
                    values={replaySample.values}
                    evaluations={replayChecks.evaluations}
                    condition={replayChecks.condition}
                    history={replayHistory}
                    rules={replayChecks.rules}
                    recordedValues={replaySample.recordedValues}
                  />
                </>
              ) : session && session.params.length > 0 ? (
                <LiveTable
                  params={session.params}
                  values={values}
                  evaluations={evaluations}
                  condition={condition}
                  history={history}
                  rules={rules}
                  suspect={suspect}
                />
              ) : pathfinder ? null : demo && !session ? (
                <>
                  <DemoBanner onStart={startDemo} />
                  <Intro />
                </>
              ) : (
                <Intro />
              )}
            </div>
            <aside className={cx("col-side")}>
              {session &&
                connected &&
                isEngine &&
                values.rpm !== undefined &&
                (values.injLh !== undefined || values.injRh !== undefined) && (
                  <FuelPanel
                    provisional={pathfinder}
                    values={values}
                    trip={trip.current}
                    settings={fuelSettings}
                    onReset={resetTrip}
                    onSettings={setFuelSettings}
                    onCalibrate={(pumped) => {
                      try {
                        setFuelSettings(calibrate(fuelSettings, trip.current.litres, pumped));
                        resetTrip();
                        return null;
                      } catch (err) {
                        return describeError(err);
                      }
                    }}
                  />
                )}
              {session && connected && (
                <CoveragePanel
                  session={session}
                  disabled={state === "busy" || changingView}
                  onChanged={() => setTick((n) => n + 1)}
                  onMessage={setMessage}
                />
              )}
              {replay && (
                <section className={cx("card")}>
                  <h2>Disabled during CSV replay</h2>
                  <p>ECU connection, control-unit scans, fault codes, live fuel and trip tracking, and logging.</p>
                  <p>Labels and expected ranges use the selected vehicle profile.</p>
                </section>
              )}
              {(replay || !pathfinder || (session && connected && isEngine)) && (
                <FaultCodesPanel
                  title={session && !isEngine ? m.faultCodesOf(m.units[session.unit]) : m.faultCodes}
                  canClear={!pathfinder && (!session || UNITS[session.unit].canClearCodes)}
                  codes={replay ? null : codes}
                  disabled={!connected || state === "busy" || changingView}
                  onRead={async () => {
                    if (pathfinder) {
                      setCodes(null);
                      setMessage("");
                    }
                    try {
                      setCodes(await session!.readFaultCodes());
                    } catch (err) {
                      setMessage(describeError(err));
                    }
                  }}
                  onClear={async () => {
                    try {
                      await session!.clearFaultCodes();
                      setCodes(await session!.readFaultCodes());
                    } catch (err) {
                      setMessage(describeError(err));
                    }
                  }}
                />
              )}
              {session && <BitsPanel params={session.params} values={values} />}
              {replayData && replaySample && (
                <BitsPanel params={replayData.params} values={replaySample.values} replay />
              )}
              <section className={cx("card")}>
                <h2>{m.logging}</h2>
                {csvError && <p role="alert">{csvError}</p>}
                <div className={cx("actions")}>
                  <input
                    ref={csvInput}
                    type="file"
                    name="csvRecording"
                    accept=".csv,text/csv"
                    aria-label="CSV recording"
                    hidden
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void openCsv(file);
                    }}
                  />
                  <button
                    disabled={!!session || requesting || loadingCsv || !!replay}
                    onClick={() => csvInput.current?.click()}
                  >
                    {loadingCsv ? "Opening CSV…" : "Open CSV"}
                  </button>
                  <button
                    onClick={toggleRecording}
                    disabled={!recording && (!connected || !session?.params.length)}
                    className={cx(recording ? "rec" : "")}
                  >
                    {recording ? m.stopRecording(recording.length) : m.recordCsv}
                  </button>
                  <button
                    onClick={() =>
                      downloadText(
                        `consult-traffic-${timestampForFile()}.txt`,
                        traffic.current.join("\n") + "\n",
                        "text/plain",
                      )
                    }
                    disabled={!!replay || traffic.current.length === 0}
                    title={m.saveTrafficTitle}
                  >
                    {m.saveTraffic}
                  </button>
                </div>
              </section>
            </aside>
          </main>
        </>
      )}
    </div>
  );
}
