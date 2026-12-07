import { useEffect, useRef, useState } from "react";

import type { IgnitionCalibration } from "@/protocol/rom";
import { IGNITION_ROM_LENGTH, ignitionAdvance } from "@/protocol/rom";
import type { ConsultSession } from "@/protocol/session";
import { createCx } from "@/ui/lib";
import { describeError } from "@/ui/messages";

import styles from "./RomPanel.module.css";

const cx = createCx(styles);
const advanceColors = ["#e2eaf6", "#c6dcef", "#9dcede", "#b3d9bc", "#f2db9b", "#efb479"];

function advanceColor(advance: number, lower: number, upper: number): string {
  const bucket = Math.floor(((advance - lower) / (upper - lower)) * advanceColors.length);
  return advanceColors[Math.min(advanceColors.length - 1, Math.max(0, bucket))]!;
}

export function RomPanel({ session, disabled }: { session: ConsultSession; disabled: boolean }) {
  const active = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [calibration, setCalibration] = useState<IgnitionCalibration | null>(null);
  const [mapIndex, setMapIndex] = useState(0);
  const [issue, setIssue] = useState("");

  useEffect(() => () => active.current?.abort(), [session]);

  const read = async () => {
    if (active.current || !window.confirm("Confirm the Pathfinder is parked with the ignition on and the engine off."))
      return;
    const controller = new AbortController();
    active.current = controller;
    setProgress(0);
    setIssue("");
    setCalibration(null);
    setMapIndex(0);
    try {
      await session.readIgnitionMaps(controller, (bytes, snapshot) => {
        setProgress(bytes);
        if (snapshot) setCalibration(snapshot);
      });
    } catch (err) {
      setIssue(controller.signal.aborted ? "Read cancelled." : describeError(err));
    } finally {
      active.current = null;
      setProgress(null);
    }
  };

  const first = calibration?.maps[0];
  const second = calibration?.maps[1];
  const comparable = Boolean(first && second && first.bytes.length === 256 && second.bytes.length === 256);
  const differences = comparable ? first!.bytes.filter((byte, i) => byte !== second!.bytes[i]).length : 0;
  const matching = comparable && differences === 0;
  const shownIndex = matching ? 0 : mapIndex;
  const map = calibration?.maps[shownIndex];
  const other = calibration?.maps[1 - shownIndex];
  const values = calibration?.maps.flatMap(({ bytes }) => Array.from(bytes, ignitionAdvance)) ?? [];
  const lower = Math.min(-10, ...values);
  const upper = Math.max(50, ...values);
  const percent = progress === null ? null : Math.round((progress / IGNITION_ROM_LENGTH) * 100);
  const supported = session.canReadIgnitionMaps;

  return (
    <section className={cx("viewer")} aria-labelledby="rom-title">
      <header className={cx("header")}>
        <div>
          <h2 id="rom-title">Ignition timing</h2>
          <p>Base spark advance before the ECU applies running corrections.</p>
        </div>
        <div className={cx("read-controls")}>
          {percent === null ? (
            <button className="primary" disabled={disabled || !supported} onClick={() => void read()}>
              {calibration ? "Read again" : "Read ignition maps"}
            </button>
          ) : (
            <>
              <div className={cx("read-progress")}>
                <label htmlFor="rom-progress">
                  Reading maps <strong>{percent}%</strong>
                </label>
                <progress id="rom-progress" value={percent} max={100} />
              </div>
              <button onClick={() => active.current?.abort()}>Cancel</button>
            </>
          )}
        </div>
      </header>
      {issue && (
        <p className={cx("issue")} role="status">
          <strong>Incomplete read.</strong> {issue}
        </p>
      )}
      {!supported ? (
        <p className={cx("empty")}>Ignition maps aren’t available for this ECU.</p>
      ) : calibration && map ? (
        <div className={cx("chart")}>
          <div className={cx("chart-head")}>
            <div>
              <h3>Base advance</h3>
              {matching && <p role="status">Both stored ignition tables match.</p>}
              {differences > 0 && (
                <p role="status">
                  <span className={cx("difference-key")} /> {differences}{" "}
                  {differences === 1 ? "cell differs" : "cells differ"} between the stored tables.
                </p>
              )}
            </div>
            {!matching && second && second.bytes.length > 0 && (
              <label className={cx("map-picker")}>
                Table shown
                <select value={shownIndex} onChange={(event) => setMapIndex(Number(event.target.value))}>
                  <option value={0}>First stored table</option>
                  <option value={1}>Second stored table</option>
                </select>
              </label>
            )}
          </div>
          <div className={cx("chart-labels")}>
            <span>ECU load →</span>
            <div
              className={cx("legend")}
              aria-label={`Advance scale from ${lower} to ${upper} degrees before top dead center`}
            >
              <span>{lower}°</span>
              <span className={cx("swatches")} aria-hidden="true">
                {advanceColors.map((color) => (
                  <span key={color} style={{ backgroundColor: color }} />
                ))}
              </span>
              <span>{upper}° BTDC</span>
            </div>
          </div>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Focus lets keyboard users scroll the wide table. */}
          <div className={cx("scroll")} role="region" aria-label="Ignition map table" tabIndex={0}>
            <table className={cx("map")} aria-label="Base ignition advance by RPM and ECU load">
              <thead>
                <tr>
                  <th scope="col">RPM ↓</th>
                  {Array.from(calibration.loadAxis, (load, column) => (
                    <th key={column} scope="col">
                      {load}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from(calibration.rpmAxis, (rpm, row) => (
                  <tr key={row}>
                    <th scope="row">{rpm * 50}</th>
                    {Array.from(calibration.loadAxis, (load, column) => {
                      const index = row * calibration.loadAxis.length + column;
                      const byte = map.bytes[index];
                      if (byte === undefined)
                        return (
                          <td key={column} className={cx("unread")}>
                            —
                          </td>
                        );
                      const advance = ignitionAdvance(byte);
                      const otherByte = other?.bytes[index];
                      const differs = comparable && otherByte !== undefined && byte !== otherByte;
                      const detail = `${rpm * 50} RPM · ECU load ${load} · ${advance}° BTDC`;
                      return (
                        <td
                          key={column}
                          className={cx("value", differs && "different")}
                          style={{ backgroundColor: advanceColor(advance, lower, upper) }}
                          title={differs ? `${detail} · Other table: ${ignitionAdvance(otherByte)}° BTDC` : detail}
                        >
                          {advance}°
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className={cx("empty")}>
          {percent === null
            ? "Read the maps with the ignition on and the engine off."
            : "Reading the RPM and load scales…"}
        </p>
      )}
    </section>
  );
}
