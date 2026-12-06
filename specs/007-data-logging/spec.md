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
| LOG-303 | Replay MUST show the filename and use the live data table, trends, and switch panel to show recorded values and units. Empty cells MUST remain missing. When raw bytes are available for a reading, the table MUST provide them in a value tooltip. | A recording with decoded values, raw bytes, and switch bytes shows its values in the same dashboard groups as live data. Seeking updates the readings and trend history. |
| LOG-304 | Replay MUST run offline and MUST prevent connecting until the recording is closed. It MUST identify ECU operations and live trip and logging features as disabled during replay. | Opening, playing, seeking, and closing a recording sends no ECU commands and does not update live trip totals. |
| LOG-305 | Replay MUST use the live dashboard’s expected ranges and chart bands for the selected vehicle profile, using recorded samples at the playback position. Legacy Pathfinder exports provide the switch input through raw register `0x13`. | A recorded Pathfinder warm idle shows the live MAF range and chart band. Both clear when the recorded driving conditions rule out the idle check. |
| LOG-306 | Engine recordings MUST show Possible problems using the same profile rules as live data and samples up to the replay position. Fault-code checks MUST treat fault codes as unavailable. | A replayed key-on voltage fault appears after the required history and clears when seeking back before that history. |

## Backlog
- Timestamps in the traffic log.

## Traceability
| ID | Code | Test |
|---|---|---|
| LOG-101..102 | `src/logging/csv/`, `src/ui/App/` | "LOG-1xx: CSV" |
| LOG-201..202 | `src/ui/App/`, `src/protocol/session/` | manual |
| LOG-301, LOG-303 | `src/logging/csv/read.ts`, `src/ui/App/`, `src/ui/components/CsvReplayPanel/` | `test/csv-replay.test.ts`, `test/csv-replay.dom.test.tsx` |
| LOG-302, LOG-304, LOG-305, LOG-306 | `src/ui/components/CsvReplayPanel/`, `src/ui/App/` | `test/csv-replay.dom.test.tsx` |
