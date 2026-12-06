import { useEffect, useState } from "react";

import type { CsvRecording } from "@/logging/csv";

import styles from "./CsvReplayPanel.module.css";

// A seek selects the last recorded sample at or before the requested time.
function sampleAt(samples: CsvRecording["samples"], position: number) {
  if (position === 0) return samples[0];
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle]!.timeMs <= position) low = middle + 1;
    else high = middle;
  }
  return samples[low - 1] ?? samples[0];
}

// LOG-302: base playback on elapsed monotonic time so timer delays cannot accumulate.
export function CsvReplayPanel({
  filename,
  recording,
  onClose,
}: {
  filename: string;
  recording: CsvRecording;
  onClose: () => void;
}) {
  const { columns, samples } = recording;
  const duration = samples.at(-1)?.timeMs ?? 0;
  const [position, setPosition] = useState(0);
  const [clock, setClock] = useState<{ offset: number; started: number } | null>(null);

  useEffect(() => {
    if (!clock) return;
    const timer = window.setInterval(() => {
      const next = Math.min(duration, clock.offset + Math.floor(performance.now() - clock.started));
      setPosition(next);
      if (next === duration) setClock(null);
    }, 16);
    return () => window.clearInterval(timer);
  }, [clock, duration]);

  const sample = sampleAt(samples, position);
  return (
    <section className={styles.panel} aria-label="CSV replay">
      <h2>CSV replay</h2>
      <p className={styles.filename}>{filename}</p>
      <div className={styles.controls}>
        <button
          disabled={duration === 0}
          onClick={() => {
            if (clock) {
              setPosition(Math.min(duration, clock.offset + Math.floor(performance.now() - clock.started)));
              setClock(null);
            } else {
              const offset = position === duration ? 0 : position;
              setPosition(offset);
              setClock({ offset, started: performance.now() });
            }
          }}
        >
          {clock ? "Pause" : "Play"}
        </button>
        <button onClick={onClose}>Close</button>
      </div>
      <label className={styles.timeline}>
        Elapsed time
        <input
          type="range"
          name="replayTime"
          min={0}
          max={duration}
          value={position}
          disabled={duration === 0}
          aria-valuetext={`${(position / 1000).toFixed(3)} seconds`}
          onChange={(event) => {
            const offset = event.currentTarget.valueAsNumber;
            setPosition(offset);
            if (clock) setClock(offset === duration ? null : { offset, started: performance.now() });
          }}
        />
      </label>
      <p>
        {(position / 1000).toFixed(3)} / {(duration / 1000).toFixed(3)} s
      </p>
      <table className={styles.readings}>
        <thead>
          <tr>
            <th scope="col">Reading</th>
            <th scope="col">Recorded value</th>
            <th scope="col">Unit</th>
          </tr>
        </thead>
        <tbody>
          {columns.map(({ name, unit }, index) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{sample.cells[index] || "—"}</td>
              <td>{unit}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
