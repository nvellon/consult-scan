# Pathfinder vehicle context

This file records the truck, diagnostic captures, and findings as of 2026-12-07. See [Consult Scan development context](APP_CONTEXT.md) for the app and local setup.

## Owner and vehicle

| Item | What we know |
| --- | --- |
| Vehicle | 1996 Nissan Pathfinder, R50, first-generation R50 as described by the owner |
| Engine | VG33E, 3.3 L V6 |
| Transmission | Four-speed automatic, confirmed by the owner |
| Engine ECU | The app displayed `23710-1W110 (ROM 0084)` during a successful connection |
| Adapter | FT232R USB UART, USB ID `0403:6001` |
| Proven connection | Chrome on macOS via direct FTDI (WebUSB). The owner also reports that the serial option (Web Serial) works well with the same cable. A direct macOS serial session verified module discovery. |
| OBD-II | Car Scanner connected through an ELM Bluetooth adapter with the OBD-II / EOBD profile and showed live timing. The exact ECU protocol and raw PID response were not captured. Market, connector inventory, and drive configuration are unconfirmed. |
| Ignition timing reference | Car Scanner over ELM Bluetooth, using the OBD-II / EOBD profile, reported about 11° at settled warm idle and 41° on two holds near 2,000 rpm. No timing-light reading or factory CONSULT reading has been supplied. |
| Compression | No measurements from this truck have been supplied |

## Owner-reported symptoms

- The owner reports that the cold-cranking issue began after a DIY service that replaced both valve cover gaskets and grommets, all six injectors and seals, the fuel pressure regulator, the upper intake manifold gasket, the distributor cap and rotor, and all six spark plug cables. Fuel consumption was worse before that service, when the owner reports injector #2 was inoperative among other issues. The earlier consumption and injector failure mode are unconfirmed.
- On cold starts, fuel pressure is low during cranking and rises as the pump builds pressure. The engine may start at low rpm or fail to start without prior priming. No gauge readings, pressure build times, or shutdown pressure decay measurements have been supplied.
- Fuel consumption is about **19 L/100 km**. The measurement method and driving mix are unconfirmed. The trip CSV records injector commands and ECU speed, with no direct fuel flow or rail pressure measurement.
- The battery's age is unknown. The owner reports that the truck sat unused for about a year with the previous owner. ECU-reported cranking minima were 8.16 V in the earlier capture and 9.60 V at the start of the road trip. Battery-terminal voltage, state of charge, and battery load-test results are unconfirmed.
- A shared cause remains possible if fuel leaks into the intake or cylinders through the regulator diaphragm or an injector. Pump-side drain-back or slow pressure buildup can explain the priming symptom by itself. A pressure trace during the first prime and crank, at warm idle, and after shutdown would help distinguish these cases. The factory warm-idle figures are approximately **34 psi** with the regulator vacuum hose connected and **43 psi** with it disconnected. [1996 Pathfinder fuel-pressure procedure](https://www.jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=21)

## Capture inventory

The December 4 source files were read in `~/Downloads/`. The December 5 initialization traces are archived in the project.

| File | Evidence |
| --- | --- |
| `consult-traffic-2026-12-04T12-41-21.txt` | Key-on capture with 162 complete timing-page frames after explicit stream starts. |
| `consult-traffic-2026-12-04T12-42-54.txt` | 4,000 lines. Header is `2026-12-04T12:39:09.514Z WebUSB 0403:6001 FT232R USB UART`. Contains 341 complete frames in the retained section (160 frames on the 20-byte page, 181 on the 15-byte page). Starts mid-stream, so ECU identification came from the live display, not the retained log. |
| `consult-2026-12-04T12-51-13.csv` | 16,601 rows, 585.506 seconds. Key-on through cranking and warm idle. Many interpreted values plus raw decimal columns named `reg_*`. |
| `consult-2026-12-04T12-54-09.csv` | 2,206 rows, 77.446 seconds. Warm stationary idle. Expanded decoded map with named flag and switch columns. Still has no separate raw column for every metric. |
| `consult-2026-12-04T13-45-32.csv` | 14,362 rows over 502.923 seconds. Warm idle and two stationary holds near 2,000 rpm. Uses the original timing conversion. |
| `consult-2026-12-04T15-52-34.csv` | 52,629 rows over 2,106.418 seconds. Road trip with the updated provisional timing conversion. |
| [R50 initialization survey](docs/captures/r50-2026-12-05-consult-unit-survey.txt) | Timestamped FTDI serial pass over `D0`–`EF`, with engine checks and directed repeats. Only stop and initialization commands were sent. |
| [Nissan DataScan I Find ECU](docs/captures/r50-2026-12-05-datascan-find-ecu.txt) | Timestamped traffic through Wine COM1. Includes an initial engine Connect attempt and the captured portion of the later Find ECU sweep. |

### Key-on snapshot

Engine and vehicle speed were zero. Coolant was **28°C** (raw `4E`), intake air **35°C** (`55`), throttle **0.62 V** (`1F`), MAF about **0.27 V** (`00 35` to `00 36`), and ECU voltage **11.84–11.92 V** (`94`–`95`). Injector pulse widths and oxygen sensor readings were zero. AAC decoded as **68%** (`88`). Both A/F alpha bytes were `64` (100%). Timing byte `00` produces **110° BTDC** under the generic formula, which is not meaningful as spark timing with the engine stopped.

The reported raw diagnostic bytes were `13=85`, `1C=64`, `1D=64`, `1E=00`, `1F=01`, `21=F1`, `30=00`, `31=81`, `32=00`, `33=00`, `34=00`, `37=08`, `38=00`, and `39=0B`. All addresses and byte values in this list are hexadecimal.

The provisional `0x13` mapping assigns bits 0–4 to closed throttle, starter signal, Park/Neutral, power steering pressure switch, and A/C request. The key-on byte `0x85` is consistent with closed throttle and Park/Neutral, and leaves bit 7 set with an unknown meaning. The factory manual lists an ambient temperature switch without a wire register or bit assignment. [PLMS register table](https://www.plmsdevelopments.com/images_ms/Generic_Nissan_ECU_Sensor_or_Data_register_table_Ver_2.pdf#page=2) · [Factory CONSULT monitor list](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=47)

An owner-reported deep scan found 15 additional responding engine addresses: `0x10`, `0x20`, and `0x3B`–`0x47`. The snapshot showed `0x10=69` and zeros for the other 14 addresses. The owner observed `0x10` gradually dropping after startup. These addresses are included in the Pathfinder startup probe and displayed as raw registers. Their meanings are unidentified.

The factory manual lists EGR temperature sensor voltage without a wire address. A published 1999 Maxima capture maps `0x10` to a temperature-sensor voltage, but that decoder has not been verified on this truck. The decline after startup alone establishes that `0x10` changes with operating conditions. [Factory CONSULT monitor list](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=47) · [Maxima register measurements](https://pccar.ru/attachment.php?attachmentid=19893&d=1294851871#page=2)

### Control-unit discovery

With the ignition on and engine off, packed initialization commands found the engine at `EF → 10` and repeatable responders at `DC → 23` and `E7 → 18`. The transmission selector `EA` was silent or returned only zeros in earlier packed probes. DataScan reported all four IDs as active. Its capture showed `EA → 15` with 300 ms gaps between the init bytes. Direct tests reproduced that reply while retaining STOP between probes. The revised Consult Scan session found Engine and Transmission, listed `DC` and `E7` as unidentified, and resumed engine data after visiting Transmission. [Survey details and raw reply table](specs/009-other-control-units/spec.md#observed-on-the-pathfinder-2026-12-05)

The factory manual documents the four-speed automatic's CONSULT data monitor. Individual transmission reads sometimes returned frames for `0x00` or `0x04` (`FF 01 00` and `FF 01 97` respectively), while the app's full mapped passes produced no supported readings. Transmission discovery is verified. Repeatable transmission live data and the identities of `DC` and `E7` remain open. [Factory A/T Data Monitor](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/at.pdf#page=20)

### Cold running traffic

Speed was zero, coolant was **32–35°C**, and decoded engine speed was **1,312.5–1,375 rpm**. MAF was **1.735–1.765 V** and ECU voltage **13.44–14.32 V**. Bank 1 injector pulse width decoded as **3.98–4.28 ms** and bank 2 as **4.19–4.49 ms**. The timing byte stayed at `2D` in all 160 complete frames on that page, yielding **65° BTDC** under the generic formula. AAC fell to **10.5%** (`15`).

The two requested register pages, in wire order, were:

```text
00 01 04 05 08 09 0A 0B 0C 0D 11 14 15 22 23 16 17 1A 1B 35
36 13 1C 1D 1E 1F 21 30 31 32 33 34 37 38 39
```

On the second page, `13=85`, `1C=5B`, `1D=5F`, `1E=40`, `1F=01`, `21=31`, `30=66`, `31=81`, `37=08` and `38=04` were constant. `32` varied from `4C` to `4F`, so treating it as a simple ignition switch is questionable. `33` moved between `21` and `22` while `34` swept `02` to `FD`. This is consistent with an integer and fractional load pair. It is an inference, not an independently validated VG33E mapping. `39` varied from `02` to `2F`.

### Warm-up and warm idle CSVs

| Metric | Last 60 seconds of 12-51-13 | Entire 12-54-09 |
| --- | --- | --- |
| Coolant | 83–84°C | 84°C |
| Engine speed | 788–838 rpm, median 813 | 775–825 rpm, median 813 |
| ECU voltage | 12.72–13.68 V, median 13.04 | 12.56–13.60 V, median 12.96 |
| Throttle | 0.48–0.50 V | 0.48 V |
| Vehicle speed | 0 km/h | 0 km/h |
| Generic timing conversion | 45–53° BTDC, median 47 | 45–53° BTDC, median 47 |

- First CSV began at **28°C**, reached **84°C**, and peaked at a decoded **1,513 rpm**. The lowest ECU-reported voltage, **8.16 V**, occurred roughly **5.87 seconds** into cranking. Three samples were below 9 V. This was not a battery-terminal measurement.
- The same file contains brief decoded injection values up to **65.52 ms** during the full recording. Their cause is unverified. Do not treat extrema across cranking and steady operation as steady-state diagnostics.
- In the second CSV, MAF was **1.38–1.44 V**, intake air **48–51°C**, AAC **10.5%**, and injector pulse width **3.62–3.92 ms** (bank 1) and **3.82–4.23 ms** (bank 2). A/F alpha was **97–99%** and **97–100%**, respectively. Learning was **90%** on bank 1 and **95–96%** on bank 2 under the shared decoder.
- In the second CSV, front oxygen sensor ranges were **0.07–0.83 V** (bank 1) and **0.05–0.82 V** (bank 2), while rears were **0.25–0.26 V** and **0.57–0.70 V**. These are observed decoded outputs at idle. They do not establish sensor or catalyst health.
- The second CSV's candidate load was **30.5–32.0%**, absolute throttle **0.00 V**, airflow percent **2%**, and EVAP pressure sensor voltage **0.52–1.54 V**. These use provisional mappings. The absolute throttle result differs from the separate TPS voltage reading because the definitions use different registers. The nominal ignition switch field varied **72–76** in the export, and the heater fields stayed at **102** and **129**. These numbers are raw numeric values behind the provisional switch interpretation.

## Pathfinder ignition timing conversion

The generic register table gives `degrees BTDC = 110 − unsigned byte` for CONSULT register `0x16`. That makes `2D` equal 65° in the cold log and implies bytes `39`–`41` for the repeatable warm result of 45–53°. The December 7 firmware analysis supports `70 − unsigned byte` for `23710-1W110` ROM `0084`. The ECU maps register `0x16` to `0xF972` and derives the reported byte from 70 minus advance. Physical timing still needs a timing-light check. [Firmware trace](specs/015-rom-probe/spec.md#lower-firmware-and-ignition-results) The warm factory **base timing** reference of **15° ± 2° BTDC** applies under the prescribed inspection conditions. It is not an offset to subtract from the app's normal running value.

Under the `70 − unsigned byte` conversion, key-on byte `00` displays 70° and carries no physical spark angle.

The earlier `consult-traffic-2026-12-04T12-41-21.txt` capture provides a direct key-on check: all 162 complete timing-page frames after explicit stream starts had zero RPM and raw `0x16=00` (generic 110° BTDC). Applying the inverse of the original generic decoder to the warm-up CSV gives implied bytes `3C` (50°) early in cranking and `2D` (65°) at the startup flare. Those CSV bytes are reconstructed from app output. The transition shows that the field responds to engine state, but supplies no reference angle for either scale or offset.

The later `consult-2026-12-04T13-45-32.csv` capture (14,362 rows over 502.923 seconds) provided the initial evidence for the running conversion of `70 − unsigned byte`. At 350–400 s and 450–503 s, warm idle was 788 rpm median and the app's timing was 51° median (inferred `3B`). At 300–344 s, the app reported 81° throughout (inferred `1D`) at a median 2,125 rpm. At 412–446 s, 967 of 974 samples reported 81° at a median 2,000 rpm. Both steady operating points match Car Scanner after subtracting 40° from the generic app value. After throttle release, the CSV includes 47°, 53° and 51° near idle, corresponding to the owner's manual observations of 7°, 13° and 11° under the candidate conversion.

The two tools' readings are matched by operating condition. The CSV exports decoded angles, so the register bytes were reconstructed by reversing `110 − byte`. Car Scanner's key-on 63.5° is consistent with the maximum output of standard PID `0E`; the OBD response byte was not captured. The candidate conversion applies to the observed running conditions. A timing light can verify physical spark timing, and paired raw readings at additional operating points can test the conversion further.

## ECU ROM and remap investigation

- On December 7, a standalone FTDI serial session verified the ECU ID `23710-1W110` (ROM `0084`) and read memory through CONSULT-I command `C9` with the truck parked, ignition on, and engine off. Two reads of `0x0000–0x7FFF` matched byte for byte. In the upper capture, `0x8000–0xE67F` was stable across both reads. The firmware uses `0xE680–0xEFFF` to expose live memory, and 305 bytes in that window changed between passes. The ECU rejected the batch starting at `0xF000`. [Capture and firmware trace](specs/015-rom-probe/spec.md#extended-capture-findings)
- The H8/500 firmware uses two identical 16 × 16 base ignition maps at `0x0C00` and `0x0D00`. Their RPM axis at `0x0E10` uses 50 rpm per count, and their load axis at `0x0E00` uses internal ECU load counts. At 2,000 rpm and load count 72, both maps store `A6`, which decodes to **38° BTDC** before running corrections. The high-bit flag meaning, exact map-selection roles, and physical timing remain unverified. [Ignition map findings](specs/015-rom-probe/spec.md#lower-firmware-and-ignition-results)
- Remap status remains undetermined. A verified stock `23710-1W110 / 0084` image is still needed for a cell-by-cell comparison. [Ignition analysis](specs/015-rom-probe/spec.md#lower-firmware-and-ignition-results)

## Road trip findings

The CSV covers 35 min 6 s, including 28 min moving. Peak indicated speed was 84 km/h. Integrating ECU speed gives 16.8 km in the file. The owner estimated about 20 km for the trip.

### Timing response

- The last 30 seconds at idle had a median of 788 rpm and most often showed 11° BTDC, matching the prior parked Car Scanner reading. Timing briefly reached 7° and occasionally 5° or 13°. At lower-speed stops around 688 rpm, the most common value was 15°.
- At 1,850–2,150 rpm and at least 40 km/h, comparing throttle voltage bands shows less advance as injector pulse width rises. The road capture contains no simultaneous Car Scanner timing data.

| Throttle voltage | Median rpm | Median Bank 1 pulse width | Median advance |
| --- | --- | --- | --- |
| 0.62–0.90 V | 1,950 | 4.80 ms | 46° BTDC |
| 0.92–1.20 V | 1,950 | 8.68 ms | 34° BTDC |
| 1.22–1.58 V | 2,050 | 10.19 ms | 30° BTDC |

- All 302 moving samples with 0° timing occurred during closed-throttle deceleration at 38–82 km/h, with a median Bank 1 injector pulse of 0.28 ms. This is consistent with a fuel-cut phase. The decoded timing shows repeatable responses to driving conditions. It does not isolate knock correction or measure base timing.

### Voltage, oxygen sensors, fueling, and coolant

- ECU voltage had a median of **12.24 V** at low stopped idle around 688 rpm, **12.88 V** at higher stopped idle around 788 rpm, and **13.44 V** above 20 km/h. The log accumulated about **4 min 7 s** at or below 12.4 V while stopped with the engine running. Cranking reached **9.60 V**. Compare ECU voltage with battery-terminal voltage at similar low idle before drawing conclusions about charging.
- Above 20 km/h, with decoded Bank 1 injector pulse width at least 2 ms, the provisional rear oxygen readings differed. Bank 1 had a median of **0.03 V** and showed **0.00 V in 28% of samples**. Bank 2 had a median of **0.19 V** and a minimum of **0.14 V**. Cross-check these readings through OBD-II if available. The difference alone does not identify a sensor or catalyst fault.
- Bank 2's decoded injector pulse was typically **0.19 ms longer**. Above 20 km/h, both short-term A/F Alpha readings had medians of **99%**. Provisional learned values had medians of **91% on Bank 1** and **96% on Bank 2** in that group.
- Coolant was **83–86°C** while moving. The **90°C** peak occurred at startup, before the truck moved.

### Fueling and oxygen sensor correlation

- In the road capture at 1,850–2,150 rpm, at least 40 km/h, and 0.92–1.20 V throttle, the median Bank 2 minus Bank 1 injector pulse was **0.31 ms** when rear O₂ Bank 1 read zero and **0.32 ms** when it read above zero. Median A/F Alpha difference was zero in both groups.
- In the same operating band, when front O₂ Bank 1 was at least 0.25 V higher than Bank 2, Bank 2's pulse was **0.62 ms longer** at the median. When front O₂ Bank 2 was at least 0.25 V higher, its pulse was **0.08 ms shorter**. The front O₂ voltage difference and the opposite-signed pulse difference had a same-row Pearson correlation of **0.57**. These relationships are consistent with front O₂ feedback. Repeated samples, sensor delay, and provisional bank mappings limit causal interpretation.
- Nissan describes front O₂ sensors as the primary feedback inputs and rear O₂ signals as able to compensate for shifts in front sensor switching. The trip comparison provides little evidence that the low rear Bank 1 readings explain the pulse width gap. It does not identify a sensor, catalyst, or injector fault. [1996 Pathfinder engine control manual, mixture ratio feedback](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=14)

## References

- [1996 Pathfinder factory manual, quick reference chart](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/fwd.pdf#page=4)
- [1996 Pathfinder engine control manual, CONSULT data monitor](https://jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=46)
- [1996 Pathfinder CONSULT reference values](https://www.jdmfsm.info/Auto/Japan/Nissan/Pathfinder/R50%20Pathfinder%20%281996-2004%29/1996%20Pathfinder%20R50%20Service%20Manual/ec.pdf#page=79)
- [PLMS generic CONSULT register table](https://www.plmsdevelopments.com/images_ms/Generic_Nissan_ECU_Sensor_or_Data_register_table_Ver_2.pdf)
- [Nissan Technical egroup CONSULT protocol](https://plmsdevelopments.com/images_ms/Consult_Protocol_%26_Commands_Issue_6.pdf)
- [SAE J1979, ignition timing advance PID](https://law.resource.org/pub/us/cfr/ibr/005/sae.j1979.2002.pdf#page=64)
