# 005 — Reference ranges & checks

- **Status:** implemented — applicability to the target ECU remains under review
- **Prefix:** RR
- **Related:** 004

## Context
FSM section EC lists "CONSULT reference values in data monitor mode". They depend on the engine condition
(e.g. MAF 1.0–1.7 V at idle but 1.5–2.1 V at 2000 rpm), so ranges are keyed by a detected condition.

## Requirements

### Condition detection (RR-1xx)
| ID | Requirement | Acceptance criterion |
|---|---|---|
| RR-101 | Classify each sample: engine-off (<50 rpm), cranking (<400), driving (>3 km/h), cold (coolant <70 °C), warm-idle (RR-102), warm-2000 (1800–2200 rpm), warm-other. | `test/analysis.test.ts` table. |
| RR-102 | Warm idle = throttle closed (TPS ≤ 0.65 V, FSM closed-throttle range) and < 1500 rpm; without a TPS value, < 1200 rpm. *Revised 2026-10-13 (was < 1000 rpm): the A32 idles at 925–1025 rpm and flipped condition 130 times in 75 s.* | `a32-vq30de-2026-10-13-warm-idle-2.csv`: every sample is warm idle. |

### Range table (RR-2xx)
| ID | Requirement | Acceptance criterion |
|---|---|---|
| RR-201 | Each rule: param, conditions (empty = always), min/max, and a source or applicability note. | `VQ30DE_RULES`. |
| RR-202 | Initial VQ30DE table (below) MUST be shipped. Track applicability in this specification. | — |
| RR-203 | Rules MUST match the closest available FSM: 1998 US Maxima EC-90/91 "CONSULT Reference Value in Data Monitor Mode" (http://pdf.textfiles.com/manuals/AUTOMOBILE/NISSAN/maxima/1998/EC.pdf), checked page by page on 2026-10-13. Notes say "FSM" only for values from that table; others say "heuristic". Applicability remains open because the car is European and no EU EC section was found. | Table below. |

| Param | Condition | Range | Note / source |
|---|---|---|---|
| rpm | warm idle | 575–800 | Idle 625±50 M/T, 700±50 A/T (N) — FSM EC basic inspection |
| MAF | key on, engine off | 0.2–0.5 V | |
| MAF | warm idle | 1.0–1.7 V | FSM ref. values |
| MAF | 2000 rpm | 1.5–2.1 V | FSM (1995: 2000 rpm; 1998: 2500 rpm) |
| Coolant | always / warm | −40–105 / 70–100 °C | overheat guard / "after warm-up" |
| Battery | engine off / running | 11.8–13.0 / 13.2–14.8 V | FSM lists 11–14 V; charging norm used |
| TPS | closed throttle | 0.35–0.65 V | FSM ref. values |
| TPS | always | 0.2–4.8 V | circuit sanity |
| Injection pulse | warm idle / 2000 rpm | 2.4–3.2 / 1.9–2.8 ms | FSM ref. values |
| Ignition timing | warm idle / 2000 rpm | 13–17 / 25–45 ° BTDC | FSM: 15° idle, >25° at 2000 rpm. CONSULT IGN TIMING is a calculated value; FSM requires a timing-light check (base 15±2°, TPS unplugged, EC-35) |
| IACV-AAC | warm idle | 20–40 % | heuristic — FSM gives 2–10 *steps*; register 0x17 is not answered by the A32 ECU |
| A/F alpha | 2000 rpm / warm idle | 54–155 % / 75–125 % | FSM 54–155 % at 2000 rpm / idle: heuristic (no FSM value) |
| CAL/LD | warm idle / 2000 rpm | 14–33 / 12–25 % | FSM (12–25 % is given at 2500 rpm) |
| Self-learn | always | 80–120 % | heuristic |
| O2 sensors | always | 0–1.1 V | sensor range |

### Pathfinder VG33E (RR-204/205)

| ID | Requirement | Acceptance criterion |
|---|---|---|
| RR-204 | Pathfinder engine readings MUST use the 1996 VG33E references below in the existing Expected column and trend bands. Record validation evidence and open checks in development notes. | A matching warm-idle RPM row shows 700–800 rpm and its graph has a band. |
| RR-205 | A range MUST apply only while its inspection conditions are detected. Key-on checks require zero RPM and speed. Warm checks require over 70°C, zero speed, P/N asserted, and A/C and steering-load inputs inactive. The closed-throttle input also gates the idle and key-on TPS checks. Clear the Expected cell and chart band immediately when the rule no longer applies in live data or replay. | No warm-idle bands while driving, cold, in gear, or with A/C requested. |

| Parameter | Key on, engine off | Warm idle | Warm at 2,000 rpm |
|---|---|---|---|
| Battery voltage | 11–14 V | — | — |
| TPS voltage (closed) | 0.35–0.65 V | — | — |
| RPM | — | 700–800 rpm | — |
| MAF voltage | — | 1.0–1.7 V | 1.5–2.1 V |
| Injector pulse (both banks) | — | 2.4–3.2 ms | 1.9–2.8 ms |
| IACV-AAC | — | 10–20% | — |
| A/F alpha (both banks) | — | — | 54–155% |

Sources are the 1996 Pathfinder engine control manual [EC-27](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=27), [EC-79](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=79), and [EC-80](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=80).

The manual's warm no-load checks specify Neutral. The provisional 0x13 P/N bit also accepts Park and cannot distinguish the two. Closed throttle and P/N are consistent with the observed key-on byte. The steering and A/C bit assignments are pending vehicle verification. See [Pathfinder capture notes](../../CONTEXT.md#key-on-snapshot). Oxygen sensor criteria describe switching behavior. The timing and calculated-load decoders are provisional, so those readings have no Pathfinder range.

### Evaluation (RR-3xx)
| ID | Requirement | Acceptance criterion |
|---|---|---|
| RR-301 | Status per value: `ok` inside every applicable range, `na` when no rule applies. | Tests. |
| RR-302 | Outside by ≤10 % of the range width → `warn`; further → `bad`. | Timing 17.3° at idle → warn; 5° → bad. |
| RR-303 | Worst status across applicable rules wins; the failing rule's note is the explanation. | — |
| RR-304 | The live view MUST judge condition and statuses on the per-param mean of the last 3 s of samples; the displayed value stays the latest sample. | `windowMean` test. |
| RR-305 | A changed status MUST be shown only after it has held for 2 s (hysteresis in time); the filter resets on reconnect. | Same recording: raw judging flips > 20 times per param, with RR-304/305 ≤ 2. |

### History checks (RR-4xx)

> In the UI these are now shown through the diagnosis block (011: DX-201/203/205). `historyFindings` remains as the tested reference implementation.

| ID | Requirement | Acceptance criterion |
|---|---|---|
| RR-401 | Front O2: over a steady 10 s warm window, fewer than 6 lean↔rich cycles (threshold 0.45 V) → finding: `bad` at 2000 rpm, `warn` at idle. | 0.1 Hz → flagged; 1.2 Hz → clean. |
| RR-402 | A/F alpha >115 % with self-learn >110 % → "running lean" finding; <85 % with <90 % → "running rich". | Lean test. |

## Open questions
- [ ] Verify the VG33E bands and their switch gating on the truck in Neutral with A/C off.
- [ ] Transcribe the actual FSM EC table for the user's market/year → market is **European** (Maxima QX A32, 1998; user, 2026-10-13); source the EU EC section and record any corrected ranges here.
- [ ] M/T or A/T? Narrows the idle-speed rule.
- [ ] Is "cycles" (our interpretation) or "transitions" what the FSM means by "changes more than 5 times"?

## Traceability
| ID | Code | Test |
|---|---|---|
| RR-1xx | `src/analysis/conditions/` | "RR-1xx: condition detection" |
| RR-2xx | `src/analysis/reference-ranges/` | "RR-3xx" uses the table |
| RR-204/205 | `src/analysis/reference-ranges/pathfinder.ts`, `src/ui/App/App.tsx` | `test/analysis.test.ts`, `test/ui.dom.test.tsx` |
| RR-3xx | `src/analysis/evaluate/ › evaluateValue, rulesFor` | "RR-3xx: range evaluation" |
| RR-102 | `src/analysis/conditions/ › detectCondition` | `test/statusStability.test.ts › "RR-102…"` |
| RR-304, RR-305 | `src/analysis/evaluate/ › windowMean, StatusFilter`, `src/ui/App/` | `test/statusStability.test.ts › "RR-304…"`, `"RR-305…"` |
| RR-4xx | `evaluate.ts › historyFindings` | "RR-401", "RR-402" |
