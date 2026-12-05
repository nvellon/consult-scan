# 009 — Other control units (A/T, climate)

- **Status:** approved (user, 2026-10-09: maximum data)
- **Prefix:** CU
- **Related:** 001, 008

## Context
On Consult-I the **third init byte selects the control unit**: `FF FF EF` engine, `FF FF EA` automatic
transmission, `FF FF DF` auto air-con, `FF FF E4` HICAS (PLMS). The A32 Maxima has an electronically controlled
4-speed automatic (if A/T) and on some trims automatic climate control. ABS and airbag units may also be on
the connector, but their select bytes are not documented.

## Requirements

### Unit selection (CU-1xx)
| ID | Requirement | Acceptance criterion |
|---|---|---|
| CU-101 | `ConsultClient.init(unit)` MUST send `FF FF <unitByte>` and accept the bitwise inverse of the selector as the acknowledgment. The default engine selector is `EF`. | Engine `EF` answers `10`; transmission `EA` answers `15`. |
| CU-102 | "Scan control units" MUST try the known bytes (`EF`, `EA`, `DF`, `E4`) and report acknowledged modules. The session MUST reselect its previously selected unit afterward. | Simulator with engine and A/T shows both modules and resumes the selected unit. |
| CU-103 | Fault codes (`D1`) MUST be readable per unit; descriptions for non-engine units show the raw number until a table is sourced. | A/T codes listed separately. |
| CU-104 | Clearing codes on non-engine units is out of scope for now (read-only). | No clear button on those tabs. |
| CU-105 | Pathfinder startup, control-unit discovery, and selection MUST send the three init bytes individually with 300 ms between bytes and clear trailing init responses before sending a follow-up command. | `FF`, `FF`, `EA` with the existing STOP sequence receives `15`. A trailing `FE` after the engine `10` does not interfere with the part-number read. If the selected unit acknowledges init but none of its live-data probes succeeds, the app reports that result. |
| CU-106 | The Pathfinder scan MUST also try `DC` and `E7` with initialization only, and list any responding addresses as unidentified. | Acknowledgments `23` and `18` surface as addresses `0xDC` and `0xE7` without opening data tabs or reading codes. |

### A/T unit registers (CU-2xx) — PLMS "A/T ECU Sensor Register Table"
| Reg | Name | Decode |
|---|---|---|
| 00 | VHCL/S SE-A/T | b km/h |
| 01 | VHCL/S SE-MTR | b km/h |
| 02 | THRTL POS SEN | b / 50 V |
| 03 | FLUID TEMP SEN | b / 50 V |
| 04 | BATTERY VOLT | b × 8 / 100 V |
| 06 | ENGINE SPEED | b × 32 rpm |
| 08 / 09 / 0A | MULTI 1/2/3 | bits (below) |
| 0C | GEAR | b + 1 |
| 0D | SELECT LVR POS | 83 N-P, 82 1, 81 2, 80 D, 87 R |
| 0E | VEHICLE SPEED | b km/h |
| 0F | THROTTLE POSI | b / 2.55 % |
| 10 | LINE PRESS DUTY | b × 64 / 100 % |
| 11 | TCC S/V DUTY | b % |

| ID | Requirement | Acceptance criterion |
|---|---|---|
| CU-201 | Stream all A/T registers the unit supports (probe like CP-501) in a "Transmission" tab. | Simulator A/T values shown. |
| CU-202 | A/T bit registers shown with labels: 08 = kickdown, closed throttle, power shift, WOT, ASCD OD cut, ASCD cruise, R position, OD switch (bit 7→0); 09 = hold sw, overrun clutch S/V, shift S/V B, shift S/V A (bit positions unverified); 0A = P/N, D, 2, 1 position switches (positions unverified). | Lamps labelled. |
| CU-203 | Reference checks: fluid temp sensor voltage and line pressure have no sourced ranges → `na` (no colouring) until sourced. | — |

### Climate unit (CU-3xx)
| ID | Requirement | Acceptance criterion |
|---|---|---|
| CU-301 | If `DF` answers, stream the PLMS climate registers (word values / 16 °C: ambient 20, in-car 21/22, ducts 23–25, coolant 27, set temp 42, blower 2F, compressor 41). | Shown in a "Climate" tab when present. |

## Safety
Only init, `5A`, `D1`, `F0`, `30` are sent to non-engine units. Active tests (`0A`) remain out of scope.

## Pathfinder R50 initialization survey (approved by owner, 2026-12-05)

Before the survey, an ignition-on, engine-off FTDI serial test on ECU `23710-1W110` (ROM `0084`) returned `10` for `EF`, `00 00` for `EA`, then `10` for `EF` again. The 1996 factory manual documents A/T monitoring through CONSULT, and the generic PLMS table gives `EA` as the A/T select byte. The paced handshake was confirmed in the later tests below. [Factory A/T Data Monitor](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/at.pdf#page=20) · [PLMS A/T table](https://www.plmsdevelopments.com/images_ms/Generic_Nissan_ECU_Sensor_or_Data_register_table_Ver_2.pdf#page=4)

The approval covers a single supervised capture on the parked truck, with the selector in Park, the parking brake set, the engine off, the ignition on, and the app disconnected from the adapter.

| ID | Requirement | Acceptance criterion |
|---|---|---|
| CU-401 | The survey MUST check engine select `EF` before and after one ascending pass over `D0`–`EF`. It MUST use only `30` (stop) and `FF FF xx` (init), with a 150 ms quiet interval after stop, a 1.5 s reply window, and one attempt per selector during the pass. | The trace shows a known engine reply of `10` before the pass, 32 candidate attempts in order, and a final engine check. A failed initial engine check or transport error stops the pass. A failed final engine check marks the capture inconclusive. |
| CU-402 | The survey MUST record each sent sequence and all received bytes with timestamps. STOP replies and init replies MUST be recorded separately. | The report distinguishes silence, incidental bytes such as `00 00`, and other replies. It retains numeric selectors and raw bytes for every attempted candidate. |
| CU-403 | A candidate reply MUST be reproduced in a separate directed init probe before reporting it as repeatable. A module identity requires independent evidence and stays unidentified in this survey. | A reproducible nonzero reply is reported with its selector and raw bytes. `00 00` alone is listed as ambiguous. No codes, register reads, or configuration commands are sent during the survey. |

### Observed on the Pathfinder, 2026-12-05

The FTDI serial survey covered all 32 selectors. The engine checks before and after the pass both returned `00 00 10`. The nonzero reply byte matched the bitwise inverse of each responding selector. Directed repeats reproduced the acknowledgment byte with two leading zeros. [Raw survey trace](../../docs/captures/r50-2026-12-05-consult-unit-survey.txt)

| Selector | First reply | Directed repeat | Interpretation |
|---|---|---|---|
| `DC` | `23` | `00 00 23` | Unidentified on this truck. Other Nissan CONSULT-I documentation associates `DC` with SRS. |
| `E7` | `18` | `00 00 18` | Unidentified on this truck. Other Nissan captures associate `E7` with ABS or HICAS. |
| `EF` | `10` | `00 00 10` in both engine checks | Engine ECU. |
| `D0`, `DD`, `E8` | `00 00`, `00 00`, `00`, respectively | — | Ambiguous zero-only replies. |
| `EA` and the other selectors | Silence | — | No init reply observed on this pass. |

The STOP after each directed `DC` and `E7` acknowledgment returned `CF`. No module identity command was sent. [Published Nissan SRS selector](https://alflash.com.ua/Learn/NissanDD.pdf#page=4) · [Other Nissan ABS and HICAS captures](https://clubmaxima.ru/forum/viewtopic.php?start=15&t=29818)

The owner subsequently ran Nissan DataScan I under Wine on this truck. **Find ECU** reported `EF`, `EA`, `E7`, and `DC` as active before we captured DataScan's traffic. Its manual treats discovering an ID and connecting successfully as separate checks. [Nissan DataScan I manual](https://www.nisscan.com/NDSI/download/Nissan_Datascan_User_Manual_1.0.pdf#page=5)

A subsequent serial capture of **Find ECU** showed DataScan sending each byte of `FF FF EA` separately, with about 300 ms between bytes. The ECU replied `15` about 14 ms after `EA`. The scan also captured `E7 → 18` and `DC → 23`. DataScan sent STOP at the beginning of the sweep and did not send STOP between the adjacent `EB`, `EA`, and `E9` probes. [Raw DataScan trace](../../docs/captures/r50-2026-12-05-datascan-find-ecu.txt)

Direct retries retained STOP before `EA` and spaced the three init bytes 300 ms apart. The A/T controller answered `15`. Read-only register selection for `0x04` returned `A5 04` and stream frames `FF 01 97`. The controller rejected register `0x0D` with `FE` in that capture. Engine reselection occasionally had `FE` trailing its valid `10` reply.

The updated session found Engine and Transmission and reported `DC` and `E7` as unidentified. The engine resumed live streaming after switching back from Transmission. In full transmission register passes, the controller acknowledged initialization but returned `FE` to the mapped live-data probes. Additional directed trials sometimes streamed `0x00` or `0x04` successfully. Settling times of 150 ms, 500 ms, and 1.5 s did not establish reliable streaming under repeated reads. Treat transmission discovery as vehicle-verified and live-data availability as unresolved.

## Open questions
- [ ] Does the A32 TCU answer `EA` on the 14-pin connector? → car session, Scan control units.
- [ ] Confirm the module identities at `DC` and `E7` on the 1996 Pathfinder.
- [ ] Inventory the registers supported by the 1996 Pathfinder A/T control unit and verify their meanings.
- [ ] A/T and climate DTC numbering/descriptions → FSM AT / HA sections.

## Traceability
| ID | Code | Test |
|---|---|---|
| CU-101..104 | `src/protocol/consult/ › init(unit)`, `src/protocol/units/`, `session.ts › scanUnits` | `test/extended.test.ts` |
| CU-105..106 | `src/protocol/consult/ › init(unit)`, `src/protocol/session/ › scanUnits`, `src/ui/components/CoveragePanel/` | `test/extended.test.ts`, `test/ui.dom.test.tsx` |
| CU-201..203 | `src/protocol/units/ › AT_PARAMS` | `test/extended.test.ts` |
| CU-301 | `units.ts › CLIMATE_PARAMS` | `test/extended.test.ts` |
