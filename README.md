# Consult Scan

Consult Scan is a browser-based Nissan CONSULT-I diagnostic app for the **1996 Pathfinder R50 (VG33E)**
and **1998 Maxima A32 (VQ30DE)**. It runs in Chrome or Edge and connects through a CONSULT-I USB adapter
using Web Serial or WebUSB. The app has no backend.

Use the **Vehicle** selector while disconnected. The app remembers your selection in browser storage.
A fresh local build defaults to Pathfinder. A fresh public demo build defaults to Maxima with the simulator selected.

## Vehicle profiles

- **Pathfinder R50:** Reads the engine ECU identification, probes for supported registers, and streams live
  engine data. The dashboard shows decoded readings alongside their raw hex bytes and marks interpretations
  as provisional. Supported registers without a decoder are shown as raw bytes. A connection was verified
  on ECU `23710-1W110` (ROM `0084`) using Chrome on macOS and a direct FTDI connection.
  See the [Pathfinder vehicle context](CONTEXT.md) for captures and decoding notes.
- **Maxima A32:** Shows live data with raw hex and trends, VQ30DE reference checks, diagnostic hints, and
  fuel consumption estimates with fill-up calibration. It can discover supported A/T and climate units,
  read fault codes, and clear them with confirmation where supported. This profile was tested on ECU
  `23710-44U01` and includes a built-in simulator.

Both profiles offer **Record CSV** for sampled live values and **Save traffic log** for recent transmitted
and received bytes in hex. The CSV does not include a separate raw hex column for every decoded reading.
The traffic log retains up to 4,000 lines, including its header.

## Run locally

Use Node.js 22 to match CI.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite in Chrome or Edge. Select your vehicle, choose **USB cable (serial)**,
then click **Connect** and select the adapter. If the adapter does not appear in the serial picker,
try **USB cable (direct FTDI)** with a compatible FTDI adapter. Direct FTDI is the verified connection
path for the Pathfinder above.

To try the app without a cable, select **Maxima A32** and **Simulator**, then click **Connect**.
To run the demo configuration locally, use `VITE_PUBLIC_DEMO=1 npm run dev` and click **Start demo**.
If the browser remembers Pathfinder, switch to Maxima first. To build the demo, run
`VITE_PUBLIC_DEMO=1 npm run build`.

## Development

The app uses React, TypeScript, and Vite. The UI calls the protocol session, which uses the CONSULT-I
client and the selected transport. The protocol layer is independent of browser APIs.

- `src/ui/` contains the dashboard and controls.
- `src/protocol/` handles ECU sessions, wire framing, and register decoding.
- `src/transport/` handles Web Serial, WebUSB, and simulator I/O.
- `src/analysis/`, `src/logging/`, and `src/simulator/` handle diagnostic calculations, recordings,
  and ECU simulation.
- `test/` contains tests and recorded fixtures, including real ECU traffic and Maxima CSV recordings.

```sh
npm run check  # TypeScript, ESLint, Prettier, and Vitest
npm run build  # TypeScript and Vite production build
```

See the [repository guidelines](AGENTS.md), [development context](APP_CONTEXT.md),
[CONSULT-I protocol notes](docs/consult-protocol.md), and [feature specs](specs/README.md).
The [Maxima test-session guide](docs/car-test-session.md) covers recording and reviewing vehicle data.

## License

[MIT](LICENSE)
