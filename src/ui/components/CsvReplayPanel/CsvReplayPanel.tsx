import { useEffect, useState } from "react";

import styles from "./CsvReplayPanel.module.css";

// LOG-302: base playback on elapsed monotonic time so timer delays cannot accumulate.
export function CsvReplayPanel({
  filename,
  duration,
  position,
  setPosition,
  onClose,
}: {
  filename: string;
  duration: number;
  position: number;
  setPosition: (position: number) => void;
  onClose: () => void;
}) {
  const [clock, setClock] = useState<{ offset: number; started: number } | null>(null);

  useEffect(() => {
    if (!clock) return;
    const timer = window.setInterval(() => {
      const next = Math.min(duration, clock.offset + Math.floor(performance.now() - clock.started));
      setPosition(next);
      if (next === duration) setClock(null);
    }, 16);
    return () => window.clearInterval(timer);
  }, [clock, duration, setPosition]);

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
    </section>
  );
}
