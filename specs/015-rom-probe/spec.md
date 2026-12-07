# 015 — Pathfinder ROM read probe

- **Status:** implemented
- **Prefix:** ROM
- **Related:** [Consult-I protocol client](../001-consult-protocol/spec.md), [Pathfinder vehicle context](../../CONTEXT.md)

## Context

Check whether the Pathfinder VG33E automatic ECU, identified as 23710-1W110
(ROM 0084), answers a CONSULT-I ROM read. This is a prerequisite for comparing
its calibration with a stock image.

## Requirements

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-101 | The probe MUST target only the engine ECU (`EF`) with the ignition on and engine off, using the existing FTDI adapter. | With the adapter released by Chrome, the probe verifies the engine handshake and ECU identity before attempting a ROM read. A mismatch or timeout ends the probe. |
| ROM-102 | The probe MUST request one byte at address `0x8000` twice using `C9`, with a bounded timeout for each reply. | Each successful read has a matching inverted command echo and address followed by a one-byte `FF 01` data frame. The report includes both raw transactions and whether the bytes agree. A malformed reply or timeout ends the probe and is recorded. |

The address is an example from the [CONSULT-I protocol reference, page 3](https://plmsdevelopments.com/images_ms/Consult_Protocol_%26_Commands_Issue_6.pdf#page=3).
Its meaning on this ECU is unverified.

## Out of scope

Calibration comparison and ECU writes.

## Safety

Run with the vehicle parked and the engine off. Use only stream stop, engine
initialization, ECU identification, and the ROM reads described in this spec. End
the session and release the port after the probe or a failure.

## Open questions

- [x] This ECU responds to `C9` at `0x8000`.
- [ ] Which addresses contain calibration data, and where can we obtain a verified stock image for comparison?

## Traceability

Approved for a one-off serial probe. See the recorded vehicle result below.

## Vehicle result

The FTDI serial probe identified 23710-1W110 (ROM 0084) and returned
`C3` at `0x8000` on both reads.


## Contiguous read follow-up

The next vehicle session would test whether a contiguous block can be captured
reliably for offline ignition-map analysis. The owner approved this follow-up after the one-byte probe.

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-103 | With the same vehicle and ignition conditions as ROM-101, read `0x8000–0x80FF` in requests of up to eight bytes per request. | Each inverted command echo and echoed address matches the request, and the frame length matches the requested byte count. Stop and drain each stream through the stop acknowledgement. End the run on a malformed reply or timeout. |
| ROM-104 | Read the block twice and preserve its base address and raw bytes. | Both complete captures contain 256 bytes and match byte for byte. Record any failure and its address; do not fill unread addresses with guessed bytes. |

This block checks acquisition reliability. The location of the ignition table
and its axes are still unknown. A readable map requires further capture and
verification of the table address, dimensions, axes, and scaling.

### Contiguous read result

Both passes completed on ECU 23710-1W110 (ROM 0084). All 32 eight-byte
requests per pass returned the expected echoes and frame lengths. The
two 256-byte captures matched byte for byte.


## Extended capture

Capture the upper 32 KiB (`0x8000–0xFFFF`) as a bounded first pass for
offline analysis. The owner approved two passes with the vehicle parked, ignition on, and engine off.
The lower boundary starts at the verified block. The upper
boundary follows from the two-byte CONSULT address. Coverage of the actual
firmware and calibration remains to be established.

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-105 | Apply the ROM-101 and ROM-103 vehicle, identity, framing, and stop requirements to the extended range. | Each accepted eight-byte block has a verified echo, data frame, and stop acknowledgement. Stop on cancellation, timeout, or malformed framing and release the port. |
| ROM-106 | Save two address-aligned captures with the ECU ID and address range. | Each complete image contains 32,768 bytes. Verify both images byte for byte and against the previously captured 256-byte prefix. Report disagreements and the first unread address if interrupted. |
| ROM-107 | Analyze the capture offline for an ignition table. | Identify the processor and trace the lookup, axes, and conversion before assigning ignition units to bytes. Record any missing evidence if the table cannot be verified. |

Use the same parked, ignition-on, engine-off conditions and the same read-only
commands as the earlier probe. App changes and ECU writes are out of scope.

### Extended capture findings

The first pass produced 28,672 bytes from `0x8000` through `0xEFFF`.
The first 256 match the earlier capture. The ECU answered all eight requests
for `0xF000–0xF007` with `36 F0 FE` instead of echoing the requested low
bytes. The probe stopped before requesting a data frame for that block.
The remaining addresses through `0xFFFF` are unverified.

- Local capture base address `0x8000`.
- SHA-256 `85142b6d28b84265ab3c02f659dcf81cc0f1bad316a083242cb688d1b23a71af`

The captured code is consistent with the Hitachi H8/500 instruction set.
For example, in the sequence beginning at `0x88CD`, `5E 0E C0` loads
`0x0EC0` into R6, followed by `18 23 D8` (JSR to `0x23D8`).
Other calls to `0x23D8` pass nearby addresses such as `0x0F40`.
This is consistent with a shared lookup routine, but the function and
table types are provisional until the referenced bytes can be examined.
[Immediate encoding](https://www.manualslib.com/manual/2965682/Hitachi-H8-500-Series.html?page=359)
and [subroutine-call encoding](https://www.manualslib.com/manual/2965682/Hitachi-H8-500-Series.html?page=361).

The repeat of the readable range returned 28,672 bytes. The captures agree
through `0xE681`, including the earlier 256-byte sample. They differ at 305
addresses from `0xE682` through `0xEF23`. The variable bytes are consistent
with live memory and cannot be used as a stock-calibration fingerprint.
The saved binary is the first capture and includes that variable region.
Disassembly explains the boundary: the C9 validator at `0xD1B5` accepts
addresses below `0xF000` and the separate `0xF680–0xFE7F` range. The
stream code at `0xB087` uses a buffer for `0xE680–0xEFFF`, and code at
`0x8107` maps those addresses into the `0xFxxx` page. The nominal
`0xE680–0xEFFF` bytes therefore cannot stand in for ROM at those addresses.

### Targeted lower-address follow-up

The owner approved these two ranges with the same vehicle conditions.

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-108 | Apply ROM-101 and ROM-103 to `0x0E00–0x11FF` and `0x2300–0x26FF` to capture referenced data and inspect the called routines. | Save both address-aligned blocks, repeat each successful block, and record any differences or first unread address. End the probe on a malformed reply or timeout and release the port. |

### Lower-address results

Both 1,024-byte ranges read successfully twice and matched byte for byte.

| Range | Local capture SHA-256 |
| --- | --- |
| `0x0E00–0x11FF` | `b62d95255ec8ac37ab9fb3341ff3f395ffae4dc7e944903e6611185df8231f26` |
| `0x2300–0x26FF` | `b533d99c9a15e6223316e382fee2514c36412d6af87307d1cd7ac330ffc0f9cd` |

The code at `0x23D8` limits the byte input to `0xF0`; the shared code
shifts a copy right four times before indexing through R6. The identified
call at `0x88D4` supplies table base `0x0EC0`. The 16 stored values fall from 100 to 54. Its input channel and physical output units are unverified.
No ignition table or matching factory calibration has been verified.
[Opcode table](https://sources.debian.org/src/binutils/2.15-6/opcodes/h8500-opc.h).

### Lower firmware capture

The owner approved the range with the same vehicle conditions.

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-109 | Apply ROM-101 and ROM-103 to `0x0000–0x7FFF` to capture the remaining lower firmware and tables for offline analysis. | Save two address-aligned captures, compare bytes against each other and the previously verified lower blocks, and stop on timeout, cancellation, or malformed framing. Record the last validated address and release the port. |

### Lower firmware and ignition results

The two 32,768-byte reads of `0x0000–0x7FFF` matched byte for byte,
including both earlier lower-address blocks. The capture SHA-256 is
`c1fd69355721e8219c82efeb0c12bfa5c7f3cfcf109795b0efe9298ac3ea87d5`.

- **Ignition map addresses.** H8/500 code at `0xA023` and `0xA062` calls
  the interpolator at `0x2536`. The descriptors at `0xA142` and `0xA14A`
  specify 16 rows and 16 columns, map bases `0x0D00` and `0x0C00`, RPM
  axis `0x0E10`, and load axis `0x0E00`. The two tables are identical.
  Their roles in the ECU's map-selection logic remain unnamed here.
- **Axes.** The ROM's CONSULT address table at `0x1D00` maps registers
  `0x00/0x01` to `0xF6AA` and `0x33/0x34` to `0xF6FE`. The lookup
  uses `0xF6AA << 6` and the high byte for breakpoint selection. With the
  12.5 rpm register scale, each RPM axis byte represents 50 rpm. The load
  axis uses the ECU's internal load count.
- **Advance decoding.** The helper at `0x2614` preserves signed values
  `0xF7–0xFF` (−9 through −1) and clears bit 7 on other bytes. It then
  biases the result by 128 for interpolation, and the callers remove the
  bias at `0xA034` and `0xA073`. For example, `0xA6` at 2,000 rpm and
  load count 72 decodes to 38° BTDC in the base table. The CSV shows the
  interpreted values alongside the original bytes. The meaning of the
  high-bit flag and the physical spark advance remain unverified on the
  vehicle.
- **Live timing.** The CONSULT address table maps register `0x16` to
  `0xF972`. The timing path subtracts the corrected advance from 70 at
  `0xA7F2–0xA7F5`, writes the result to `0xF971` at `0xA812`, and
  passes it through timing logic at `0x3012–0x30FA` before reporting
  `0xF972`. This supports the existing 70-minus-byte decoder. The ROM map
  entries are base values upstream of those corrections.

[H8/500 opcode reference](https://sources.debian.org/src/binutils/2.15-6/opcodes/h8500-opc.h).
Comparison with an independently verified stock ROM is still pending.

## Consult Scan ROM viewer

The viewer reads the ignition calibration directly from the connected Pathfinder
ECU and presents it in the same units as the offline analysis. This app
extension was approved by the owner.

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-110 | Offer the dedicated **ROM** view for the Pathfinder engine ECU with an explicit **Read ignition maps** action for ECU `23710-1W110 / 0084`. | The panel shows the connected ECU identity. A matching ECU enables the action. An unsupported identity shows that a map definition is unavailable and sends no ROM commands. |
| ROM-111 | Read `0x0C00–0x0E1F` in validated batches of up to eight bytes over the selected engine transport. | The app asks the operator to confirm the truck is parked with ignition on and engine off, then verifies zero RPM before sending C9. It pauses live polling for the exclusive read, reports progress, and allows cancellation. On success, timeout, cancellation, or disconnect, it performs session cleanup. The dedicated ROM view keeps live polling off. Partial reads never appear as completed maps. |
| ROM-112 | Present both 16 × 16 base ignition maps with RPM rows, ECU load-count columns, and advance in degrees before top dead center. Retain raw bytes in diagnostic exports and display only interpreted values in the app. | Identical maps share one view. When stored values differ, the app outlines the changed cells and lets the driver switch between tables. The captured fixture yields 38° BTDC from raw `A6` at 2,000 rpm and load count 72 in each map. Signed entries such as `F7` display −9°. The panel labels base timing and identifies load as ECU counts. |
| ROM-113 | Bind each displayed batch to the identified ECU session and verify it before displaying the decoded values. | A malformed echo, frame, stop acknowledgement, or timeout identifies the failed address and leaves the feature retryable. Changing the vehicle or disconnecting clears the prior result so it cannot be mistaken for a new ECU's read. |

First-version scope is the two verified ignition maps and their axes. Additional
tables require a verified definition for their addresses, axes, and units.
The viewer uses reviewed protocol and transport paths for read-only access.

### App implementation traceability

| Requirement | Code | Verification |
| --- | --- | --- |
| ROM-110 | `src/protocol/session/ConsultSession.ts`, `src/ui/components/RomPanel/RomPanel.tsx` | `test/rom.test.ts` verifies the ECU identity gate. |
| ROM-111 | `src/protocol/session/ConsultSession.ts`, `src/protocol/consult/ConsultClient.ts` | `test/rom.test.ts` replays the 544-byte read, checks zero RPM, and cancels between batches. |
| ROM-112 | `src/protocol/rom/index.ts`, `src/ui/components/RomPanel/RomPanel.tsx` | `test/rom.test.ts` checks decoding with synthetic calibration data. `test/rom.dom.test.tsx` checks progressive values and the single heatmap for matching tables. |
| ROM-113 | `src/protocol/consult/ConsultClient.ts`, `src/protocol/session/ConsultSession.ts`, `src/ui/App/App.tsx` | `test/rom.test.ts` checks malformed-frame recovery and the failed address. |

The wire protocol and data were captured on the Pathfinder through a standalone
FTDI session. ROM dumps and derived exports stay in local storage. Automated tests use synthetic ignition data. A live browser read of the ROM panel remains unverified.

The first browser report showed a leading `CF` acknowledgement where the
live register-page request expected `A5`. The command parser now tolerates a
bounded number of leading STOP acknowledgements while still verifying every
echo byte. The regression replay checks both the leading acknowledgement and
a mismatched byte in the middle of the echo. A browser retry is pending.

## Dedicated ROM tab and ECU overview

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| ROM-114 | Open the ROM viewer as a dedicated view from ECU overview. Keep live polling paused while the view is open. | Entering ROM uses the connected engine ECU. **Read ignition maps** retains operator confirmation and the fresh zero-RPM check. Returning to the overview during a read cancels it and waits for cleanup, leaving the connection idle. |
| ROM-115 | Read the verified RPM and load axes first, then populate the tables as each validated map batch arrives. | Filled cells show degrees BTDC. Unread cells show a dash. Cancelled or failed reads retain only validated cells and visibly label the result incomplete. The app shows completion only after both maps have arrived. |
| ROM-116 | Show ECU overview after identification with Live data and Ignition maps action cards as applicable. The header shows vehicle and connection context. | Connect performs initialization and identification without register probing or live polling. Selecting Live data detects supported registers and starts polling. Returning from Live data stops polling while keeping the ECU connection open. |

The owner approved this flow. ROM-114 through ROM-116 update the earlier
viewer navigation, read order, and partial-result behavior. The ECU identity,
address range, and read-only commands are unchanged.

| Requirement | Code | Verification |
| --- | --- | --- |
| ROM-114/116 | `src/ui/App/App.tsx`, `src/protocol/session/ConsultSession.ts` | `test/ui.dom.test.tsx` covers overview-first navigation, opening live data and ROM, and returning to overview. |
| ROM-115 | `src/protocol/session/ConsultSession.ts`, `src/protocol/rom/index.ts`, `src/ui/components/RomPanel/RomPanel.tsx` | `test/rom.test.ts` checks axis-first reads and progress snapshots. `test/rom.dom.test.tsx` checks unread cells and incremental values. |

The approved screen redesign presents the full RPM-by-load table as a heatmap
with degrees in each cell and a labeled color scale. The read controls and
progress share one bar. Matching tables display once, with a matching-table
message. Differing stored cells are outlined, with a selector for the two
tables. Raw bytes stay in the diagnostic capture.
