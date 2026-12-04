# Consult Scan development context

See [Pathfinder vehicle context](CONTEXT.md) for the truck, captures, and diagnostic findings.

## Repository and local setup

- Working directory is `/Users/nico/consult`. The original project is [Consult Scan](https://github.com/vitalii-zalyva/consult-scan), a React 18, strict TypeScript, Vite 5 browser app with no backend. The upstream description still names the 1998 Maxima A32 VQ30DE.
- The original implementation was tested on an A32 ECU `23710-44U01`. A32 captures are used as fixtures. Maxima-specific register corrections, reference ranges, diagnosis rules, fuel calculations, power balance and the simulator explain why a separate Pathfinder profile was needed.
- This machine reported Intel macOS 13. Node.js **22.23.5** and npm **10.9.9** were installed from Node's official macOS x64 archive after SHA-256 verification. They are on PATH through `/usr/local/bin`. Homebrew would have built Node and dependencies from source on this OS, so that install was canceled. CI uses Node 22. The package manifest accepts Node 20 and newer.
- `npm ci` initially failed to resolve the registry inside the sandbox. It succeeded with network access, installed **394 packages**, and left the lockfile intact. The install-time audit reported **14 advisories** (9 moderate, 2 high, 3 critical). No dependency upgrades were made as part of the adaptation.
- `npm run dev -- --host 127.0.0.1` started Vite at `http://127.0.0.1:5173/` and the page was opened in Google Chrome. Localhost binding and opening Chrome required elevated tool permissions in this workspace. Restart Vite if that session has ended.
- `npm run check` runs typecheck, ESLint, Prettier and Vitest. `npm run build` runs typecheck and Vite production build. The Pathfinder timing revision passed all 194 tests and the production build.
- `AGENTS.md` contains contributor instructions. At handoff, the adaptation was in the working tree. The last existing commit was `4324d48`, `fix(ui): give selects a custom chevron and add a favicon`. Preserve existing local edits.

## Architecture and current Pathfinder behavior

- UI calls the protocol session, which calls the CONSULT client, which calls the selected transport. The protocol layer does not depend on DOM APIs. See `src/ui/App/`, `src/protocol/session/`, `src/protocol/consult/`, and `src/transport/`.
- The Vehicle selector is available while disconnected and remembers the last selection in browser storage. Local builds default to Pathfinder and `VITE_PUBLIC_DEMO=1` defaults to Maxima with the simulator selected. The app uses a cable for Pathfinder mode. The WebUSB direct FTDI route was verified on the truck. A Web Serial path also exists.
- `src/protocol/session/pathfinderParams.ts` uses shared CONSULT-I decoders and a Pathfinder timing override (`70 − unsigned byte` for register `0x16`). It marks every interpretation provisional and supplies Pathfinder wording for engine speed and EGR temperature. A definition is used only if all its registers respond. The session retains supported unmapped bytes as raw entries and avoids the Maxima assumed-register fallback in Pathfinder mode.
- Live rows show interpreted values and hex bytes. The bit panel shows flags and the original hex byte. Candidate decoders intentionally include shared assumptions such as `0x33/0x34` load and the A32-derived `0x38` percent-of-maximum airflow, so a displayed unit is not proof of the VG33E encoding. A response from a register establishes that the address answered, not that the generic label or scaling is correct.
- Pathfinder mode connects, reads ECU identification, probes and streams engine registers, and supports recording. Maxima-specific range judgments, automatic diagnosis, fuel estimates, fault-code actions, and unit coverage scanning are absent in this mode. The compression log and power balance UI were removed from both profiles.
- CONSULT-I initializes with `FF FF EF`, configures register pages using `5A <address>`, streams using `F0`, and stops with `30` and ECU acknowledgment `CF`. Stream data arrives in `FF <length> <payload>` frames. USB reads can split or combine frames, so reconstruct frames from the byte stream, not from text line boundaries. See `docs/consult-protocol.md`.
- **Record CSV** exports the sampled values with relative seconds and parameter/unit headers. It does not export a separate raw hex column for each metric. Flag and raw-only columns can contain decimal source bytes. Samples merge the most recent values across stream pages, so values on the same CSV row may have been refreshed at slightly different times.
- **Save traffic** exports transmitted (`W`) and received (`R`) bytes in hex. The buffer retains 4,000 lines, including its header. Once it fills, it drops the oldest traffic lines and can start mid-frame. A header timestamp can represent connection start even when the retained bytes are much later.

The live timing row shows the decoded angle and raw byte with the **unverified** marker. The owner previously asked to restore the decoded values after interim builds used raw-only readings for timing and other uncertain registers. The timing revision changed app decoding only.
