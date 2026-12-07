/**
 * High-level session: connect, select control unit, detect supported registers,
 * stream pages, keep a rolling history. Serialises all ECU operations.
 * Spec: 004-live-dashboard (LD-1xx), 001 (CP-5xx), 008 (XD-3xx), 009 (CU-1xx)
 */
import type { Sample } from "@/analysis/evaluate";
import type { ConsultTimings, StreamHandle } from "@/protocol/consult";
import { ConsultClient, ConsultError, DEFAULT_TIMINGS } from "@/protocol/consult";
import type { FaultCodeReading } from "@/protocol/fault-codes";
import type { ParamDef, ParamValues, RawValues } from "@/protocol/registers";
import { pageParams, param, paramsForRegisters, registersOf, undocumentedParam } from "@/protocol/registers";
import type { IgnitionCalibration } from "@/protocol/rom";
import {
  decodeIgnitionCalibration,
  IGNITION_AXIS_OFFSET,
  IGNITION_ROM_LENGTH,
  IGNITION_ROM_START,
  PATHFINDER_ROM_ID,
} from "@/protocol/rom";
import type { UnitId } from "@/protocol/units";
import { UNIT_LIST, UNITS } from "@/protocol/units";
import type { Transport } from "@/transport/types";

import { HISTORY_LIMIT, PATHFINDER_UNIDENTIFIED_UNIT_SELECTORS, PATHFINDER_UNIT_BYTE_SPACING_MS } from "./constants";
import { PATHFINDER_PARAMS } from "./pathfinderParams";
import type { SessionEvents, SessionState, UnitDetection } from "./types";

// CP-502: stream the established Maxima channels when probes yield no supported parameters.
const MAXIMA_ENGINE_FALLBACK_PARAMS = [
  "rpm",
  "rpmRef",
  "mafLh",
  "coolant",
  "o2Lh",
  "speed",
  "battery",
  "tps",
  "injLh",
  "timing",
  "aac",
  "afAlphaLh",
].map((id) => param(id));

export class ConsultSession {
  readonly client: ConsultClient;
  partNumber = "";
  unit: UnitId = "engine";
  /** CU-102: units that answered the init sequence. */
  availableUnits: UnitId[] = ["engine"];
  respondingUnidentifiedUnits: number[] = [];
  latest: ParamValues = {};
  latestRaw: RawValues = {};
  history: Sample[] = [];
  state: SessionState = "disconnected";

  /** Set by a running procedure (power balance) so disconnect / unit switch stop it instead of waiting. */
  cancelProcedure: (() => void) | null = null;

  private detected = new Map<UnitId, UnitDetection>();
  private queue: Promise<unknown> = Promise.resolve();
  private stream: StreamHandle | null = null;
  private streaming = false;
  private disconnecting = false;

  constructor(
    readonly transport: Transport,
    private readonly events: SessionEvents = {},
    timings: ConsultTimings = DEFAULT_TIMINGS,
    private readonly pathfinder = false,
  ) {
    this.client = new ConsultClient(transport, timings);
  }

  /** Mapped + undocumented params of the current unit that the unit answers. */
  get params(): ParamDef[] {
    const d = this.detected.get(this.unit);
    return d ? [...d.params, ...d.undocumented] : [];
  }

  get undocumented(): ParamDef[] {
    return this.detected.get(this.unit)?.undocumented ?? [];
  }

  get startupRegisters(): number[] {
    return registersOf(this.profileParams(this.unit));
  }

  private profileParams(unit: UnitId): readonly ParamDef[] {
    return this.pathfinder && unit === "engine" ? PATHFINDER_PARAMS : UNITS[unit].params;
  }

  async connect(detectRegisters = true): Promise<void> {
    this.disconnecting = false;
    this.setState("connecting");
    try {
      await this.transport.open();
      this.events.onProgress?.({ kind: "init" });
      await this.initUnit(UNITS.engine.initByte);
      this.events.onProgress?.({ kind: "part-number" });
      this.partNumber = (await this.client.readPartNumber()).partNumber;
      if (detectRegisters) await this.detect("engine");
      this.setState("idle");
    } catch (err) {
      this.setState("error", errorMessage(err));
      await this.transport.close().catch(() => undefined);
      throw err;
    }
  }

  /** CP-501: probe each known register of the unit once per connection. */
  private async detect(unitId: UnitId): Promise<UnitDetection> {
    const cached = this.detected.get(unitId);
    if (cached) return cached;
    const profileParams = this.profileParams(unitId);
    const registers = registersOf(profileParams);
    const supported = new Set<number>();
    for (const [i, reg] of registers.entries()) {
      this.events.onProgress?.({ kind: "detect", unit: unitId, i: i + 1, n: registers.length });
      if (await this.client.probeRegister(reg)) supported.add(reg);
    }
    const pathfinderEngine = this.pathfinder && unitId === "engine";
    let params = paramsForRegisters(supported, profileParams);
    if (pathfinderEngine) {
      const mapped = new Set(registersOf(params));
      params = [...params, ...[...supported].filter((reg) => !mapped.has(reg)).map(undocumentedParam)];
    }
    if (!params.length && unitId === "engine" && !pathfinderEngine) params = MAXIMA_ENGINE_FALLBACK_PARAMS;
    const detection: UnitDetection = { params, undocumented: [] };
    this.detected.set(unitId, detection);
    return detection;
  }

  private initUnit(initByte: number, attempts?: number): Promise<void> {
    return this.client.init(initByte, attempts, this.pathfinder ? PATHFINDER_UNIT_BYTE_SPACING_MS : 0);
  }

  /** CU-102/106: probe known selectors and restore the current unit afterwards. */
  scanUnits(): Promise<UnitId[]> {
    return this.withStreamPaused(async () => {
      const found: UnitId[] = [];
      const unidentified: number[] = [];
      const selectors: { id: UnitId | null; initByte: number }[] = [...UNIT_LIST];
      if (this.pathfinder) {
        selectors.push(...PATHFINDER_UNIDENTIFIED_UNIT_SELECTORS.map((initByte) => ({ id: null, initByte })));
      }
      for (const { id, initByte } of selectors) {
        this.events.onProgress?.({ kind: "looking-for-unit", unit: id ?? initByte });
        try {
          await this.initUnit(initByte, 1);
          if (id) found.push(id);
          else unidentified.push(initByte);
        } catch (err) {
          if (!(err instanceof ConsultError) || (err.code !== "init-failed" && err.code !== "unit-init-failed")) {
            throw err;
          }
        }
      }
      await this.initUnit(UNITS[this.unit].initByte);
      this.availableUnits = UNIT_LIST.filter((unit) => found.includes(unit.id) || unit.id === this.unit).map(
        (unit) => unit.id,
      );
      this.respondingUnidentifiedUnits = unidentified;
      this.events.onProgress?.({ kind: "units-found", units: this.availableUnits });
      return this.availableUnits;
    });
  }

  /** CU-101/CU-201: switch to another control unit and stream its data. */
  async selectUnit(unitId: UnitId, onDetected?: () => void): Promise<void> {
    if (unitId === this.unit) return;
    this.cancelProcedure?.();
    const wasStreaming = this.streaming;
    if (wasStreaming) await this.stopStreaming();
    this.setState("busy");
    try {
      await this.exclusive(async () => {
        await this.initUnit(UNITS[unitId].initByte);
        this.unit = unitId;
        this.latest = {};
        this.latestRaw = {};
        this.history = [];
        await this.detect(unitId);
        onDetected?.();
      });
    } finally {
      this.setState("idle");
    }
    if (wasStreaming) await this.startStreaming();
  }

  /**
   * XD-301..304: probe every address 0x00–0xFF that is not in the unit's map.
   * Returns the addresses that answered; they are streamed as raw values.
   */
  deepScan(signal?: AbortSignal): Promise<number[]> {
    return this.withStreamPaused(async () => {
      const detection = await this.detect(this.unit);
      const mapped = new Set(this.startupRegisters);
      const found: number[] = [];
      for (let reg = 0; reg <= 0xff; reg++) {
        if (signal?.aborted) break;
        this.events.onProgress?.({ kind: "deep-scan", i: reg + 1, found: found.length });
        if (mapped.has(reg)) continue;
        if (await this.client.probeRegister(reg)) found.push(reg);
      }
      if (!signal?.aborted) detection.undocumented = found.map(undocumentedParam);
      this.events.onProgress?.(
        signal?.aborted ? { kind: "deep-scan-cancelled" } : { kind: "deep-scan-done", found: found.length },
      );
      return found;
    });
  }

  /** XD-303: restore a previous deep-scan result without re-probing. */
  applyDeepScan(registers: readonly number[]): void {
    const detection = this.detected.get(this.unit);
    if (!detection) return;
    const mapped = new Set(this.startupRegisters);
    detection.undocumented = [...new Set(registers)].filter((reg) => !mapped.has(reg)).map(undocumentedParam);
  }

  /** Prepare the current unit on demand when the live-data view opens. */
  async prepareLiveData(): Promise<void> {
    await this.withStreamPaused(() => this.detect(this.unit));
  }

  /**
   * LD-102: stream all supported params. When they do not fit one frame
   * (20 registers), rotate through pages, `framesPerPage` frames each.
   */
  async startStreaming(framesPerPage = 6): Promise<void> {
    if (this.streaming || this.disconnecting) return;
    const pages = pageParams(this.params);
    if (!pages.length) return;
    this.streaming = true;
    this.setState("streaming");
    void this.exclusive(async () => {
      let pageIndex = 0;
      try {
        while (this.streaming) {
          const page = pages[pageIndex % pages.length]!;
          let frames = 0;
          let rotate!: () => void;
          const pageDone = new Promise<void>((r) => (rotate = r));
          this.stream = await this.client.stream(page, (values, raw) => {
            this.record(values, raw);
            if (!this.streaming || (pages.length > 1 && ++frames >= framesPerPage)) rotate();
          });
          if (!this.streaming) rotate();
          await Promise.race([pageDone, this.stream.done]);
          await this.stream.stop();
          this.stream = null;
          pageIndex++;
        }
        if (this.state === "streaming" && !this.disconnecting) this.setState("idle");
      } catch (err) {
        this.streaming = false;
        this.stream = null;
        this.setState("error", errorMessage(err));
      }
    });
  }

  /** Merges a frame into the live state and history (also used by tests that stream themselves). */
  record(values: ParamValues, raw: RawValues = {}): Sample {
    this.latest = { ...this.latest, ...values };
    this.latestRaw = { ...this.latestRaw, ...raw };
    const sample: Sample = { t: Date.now(), values: { ...this.latest } };
    this.history.push(sample);
    if (this.history.length > HISTORY_LIMIT) this.history.splice(0, this.history.length - HISTORY_LIMIT);
    this.events.onSample?.(sample);
    return sample;
  }

  /** CY-206: run an ECU procedure with page streaming paused; streaming resumes afterwards. */
  runExclusive<T>(op: (client: ConsultClient) => Promise<T>): Promise<T> {
    return this.withStreamPaused(() => op(this.client));
  }

  get isStreaming(): boolean {
    return this.streaming;
  }

  async stopStreaming(): Promise<void> {
    this.streaming = false;
    await this.stream?.stop();
    await this.queue;
  }

  get canReadIgnitionMaps(): boolean {
    return this.pathfinder && this.unit === "engine" && this.partNumber === PATHFINDER_ROM_ID;
  }

  /** ROM-110/111/113: only a verified engine identity can request the calibration. */
  async readIgnitionMaps(
    controller: AbortController,
    onProgress: (bytes: number, calibration?: IgnitionCalibration) => void,
  ): Promise<IgnitionCalibration> {
    if (
      !this.canReadIgnitionMaps ||
      this.disconnecting ||
      this.cancelProcedure ||
      (this.state !== "idle" && this.state !== "streaming")
    ) {
      throw new ConsultError("Ignition maps are unavailable in this session");
    }
    const { signal } = controller;
    this.cancelProcedure = () => controller.abort();
    try {
      return await this.withStreamPaused(async () => {
        signal.throwIfAborted();
        if (!this.canReadIgnitionMaps) throw new ConsultError("Engine ECU changed before the ROM read");
        let rpm: number | undefined;
        try {
          ({ rpm } = await this.client.readParams([param("rpm")]));
        } catch (err) {
          await this.client.resync().catch(() => undefined);
          throw err;
        }
        if (rpm !== 0) throw new ConsultError("The ROM read requires a fresh reading of 0 rpm.");
        const bytes = new Uint8Array(IGNITION_ROM_LENGTH);
        let received = 0;
        const readRange = async (start: number, end: number) => {
          for (let offset = start; offset < end; offset += 8) {
            signal.throwIfAborted();
            const batch = await this.client.readRomBatch(IGNITION_ROM_START + offset, Math.min(8, end - offset));
            bytes.set(batch, offset);
            received += batch.length;
            const calibration =
              received >= IGNITION_ROM_LENGTH - IGNITION_AXIS_OFFSET
                ? decodeIgnitionCalibration(bytes, offset < IGNITION_AXIS_OFFSET ? offset + batch.length : 0)
                : undefined;
            onProgress(received, calibration);
            signal.throwIfAborted();
          }
        };
        // ROM-115: publish tables only after both axes have been validated.
        await readRange(IGNITION_AXIS_OFFSET, bytes.length);
        await readRange(0, IGNITION_AXIS_OFFSET);
        return decodeIgnitionCalibration(bytes);
      });
    } finally {
      this.cancelProcedure = null;
    }
  }

  readFaultCodes(): Promise<FaultCodeReading[]> {
    return this.withStreamPaused(async () => {
      const codes = await this.client.readFaultCodes(this.pathfinder && this.unit === "engine");
      if (this.unit === "engine") return codes;
      // CU-103: the engine description table does not apply to other units.
      const unit = UNITS[this.unit];
      return codes.map(({ code, startsSinceObserved }) => ({
        code,
        startsSinceObserved,
        name: `${unit.label} code ${code} — see FSM`,
      }));
    });
  }

  clearFaultCodes(): Promise<void> {
    if (this.pathfinder || !UNITS[this.unit].canClearCodes) {
      return Promise.reject(
        new ConsultError("Clearing codes is only enabled for the Maxima engine ECU", "clear-not-allowed"),
      );
    }
    return this.withStreamPaused(() => this.client.clearFaultCodes());
  }

  async disconnect(): Promise<void> {
    this.disconnecting = true;
    this.cancelProcedure?.();
    await this.stopStreaming().catch(() => undefined);
    await this.transport.close();
    this.setState("disconnected");
  }

  private async withStreamPaused<T>(op: () => Promise<T>): Promise<T> {
    if (this.disconnecting) throw new ConsultError("The ECU is disconnecting");
    const wasStreaming = this.streaming;
    this.setState("busy");
    try {
      if (wasStreaming) await this.stopStreaming();
      if (this.disconnecting) throw new ConsultError("The ECU is disconnecting");
      return await this.exclusive(op);
    } finally {
      if (!this.disconnecting) {
        this.setState("idle");
        if (wasStreaming) void this.startStreaming();
      }
    }
  }

  private exclusive<T>(op: () => Promise<T>): Promise<T> {
    const run = this.queue.then(op, op);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private setState(state: SessionState, message?: string): void {
    this.state = state;
    this.events.onState?.(state, message);
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
