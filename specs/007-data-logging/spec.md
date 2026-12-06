# 007 — Data logging

- **Status:** implemented
- **Prefix:** LOG
- **Related:** 004, 002 (TR-003)

## Requirements

| ID | Requirement | Acceptance criterion |
|---|---|---|
| LOG-101 | "Record CSV" collects every sample until stopped, then downloads `consult-<timestamp>.csv`. | Button toggles; file downloads. |
| LOG-102 | CSV: header `time_s,<column name> [unit],…`, time relative to first sample (3 decimals), values with the param's display precision, empty cell for missing. Use bank-number names for paired oxygen, injection pulse, and A/F correction readings, `mafVoltage` for the primary MAF, and `mafVoltageB2` for the secondary MAF. Use the parameter ID for other readings. | "LOG-1xx: CSV" test. |
| LOG-201 | "Save traffic log" downloads the raw `W <hex>` / `R <hex>` lines (last 4000), first line `# <ISO time> <device>`. Same format as `test/fixtures`. | Downloaded file replays with `ReplayTransport`. |
| LOG-202 | Keep at most 15 000 samples in memory for trends/checks (~10 min). | `HISTORY_LIMIT`. |

## CSV replay

| ID | Requirement | Acceptance criterion |
|---|---|---|
| LOG-301 | The Logging panel MUST provide an Open CSV control while disconnected. It MUST accept Consult Scan live-data exports with current column names and legacy parameter IDs. | A current export and the stored Maxima fixtures open offline. Invalid files show an error and can be replaced. |
| LOG-302 | Replay MUST start paused at the first sample. It MUST provide Play, Pause, an elapsed-time scrubber, and Close. Playback MUST follow the file's timestamps at 1× and stop at the final sample. | Play advances through uneven sample intervals. Pause holds the current position, scrubbing updates the readings, and Close returns to the disconnected screen. |
| LOG-303 | Replay MUST show the filename and display the recorded values and units in the main data area. Empty cells MUST remain missing. | A file with missing cells, decoded readings, and recorded raw or bit columns shows the available data without inventing raw bytes for decoded columns. |
| LOG-304 | Replay MUST run offline and MUST prevent connecting until the recording is closed. | Opening, playing, seeking, and closing a recording sends no ECU commands and does not update live trip totals. |

## Backlog
- Timestamps in the traffic log.

## Traceability
| ID | Code | Test |
|---|---|---|
| LOG-101..102 | `src/logging/csv/`, `src/ui/App/` | "LOG-1xx: CSV" |
| LOG-201..202 | `src/ui/App/`, `src/protocol/session/` | manual |
| LOG-301, LOG-303 | `src/logging/csv/read.ts`, `src/ui/App/`, `src/ui/components/CsvReplayPanel/` | `test/csv-replay.test.ts`, `test/csv-replay.dom.test.tsx` |
| LOG-302, LOG-304 | `src/ui/components/CsvReplayPanel/`, `src/ui/App/` | `test/csv-replay.dom.test.tsx` |
