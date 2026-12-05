# Repository Guidelines

## Working Preferences

- Ask the owner before making design decisions, including changes to the layout or presentation of diagnostic data. Wait for approval before implementing the decision.
- Show the interpreted reading and raw bytes together wherever a decoder exists. Clearly mark provisional interpretations. For switch bit assignments, record verification status in the development notes. In the Switches & outputs panel, group named bits under Identified and unnamed bits under Unidentified, with the raw register byte beside the indicators in each group. Ask before hiding or replacing a displayed reading.

## Project and Vehicle Context

Read [CONTEXT.md](CONTEXT.md) before working on vehicle-specific behavior. It records the Pathfinder and ECU setup, capture analysis, and unresolved diagnostic questions. See [APP_CONTEXT.md](APP_CONTEXT.md) for the app architecture, development setup, and implementation history.

## Project Structure & Module Organization

Consult Scan is a React and TypeScript browser app for Nissan CONSULT-I diagnostics. Local builds default to the 1996 Pathfinder R50 VG33E profile. Set `VITE_PUBLIC_DEMO=1` to run the Maxima demo.

- `src/ui/` contains React components, CSS modules, and shared UI messages.
- `src/protocol/` handles sessions, wire parsing, and register decoding. `src/transport/` handles Web Serial, WebUSB, and simulator I/O.
- `src/analysis/`, `src/logging/`, and `src/simulator/` handle diagnostic calculations, recordings, and ECU simulation.
- `test/` contains tests and recorded fixtures. Static assets live in `public/`, protocol notes in `docs/`, and feature specifications in `specs/`.

## Build, Test, and Development Commands

Use Node.js 22 to match CI.

- `npm ci` installs dependencies from the lockfile.
- `npm run dev` starts Vite. Open the local URL in Chrome or Edge for adapter access.
- `npm test` runs Vitest once. `npm run test:watch` reruns tests during development.
- `npm run check` runs TypeScript, ESLint, Prettier, and the test suite.
- `npm run build` type-checks and writes the production build to `dist/`.

## Coding Style & Naming Conventions

Use strict TypeScript, two-space indentation, and LF line endings. Follow Prettier and ESLint. Use kebab-case module folders and PascalCase React component folders with matching `Name.tsx` and `Name.module.css` files. Import across modules through `@/` aliases and `index.ts` exports. Use relative imports within a module. Keep DOM and browser APIs out of the protocol layer.

## Testing Guidelines

Use `test/*.test.ts` or `*.test.tsx` for Node tests and `test/*.dom.test.tsx` for jsdom interaction tests. Use Testing Library queries by role or label. For register and protocol changes, cover the affected behavior with the simulator or captured ECU fixtures. Flag provisional vehicle-specific conversions and keep raw register bytes available.

## Commit & Pull Request Guidelines

Follow the history’s Conventional Commit style, such as `fix(registers): correct register decoding`. Include the applicable spec or issue reference and summarize behavior changes and verification in the PR. Add screenshots for visible UI changes. Run `npm run check` and `npm run build` before requesting review.

## Specs & ECU Commands

Use the [spec workflow](docs/spec-driven-development.md) and the [Consult-I quick reference](docs/consult-quick-reference.md) when changing protocol behavior. Cite sources for register scaling and ranges, keep unconfirmed readings provisional, and record what has been verified on the vehicle. See the [Maxima test-session guide](docs/car-test-session.md) for capturing and reviewing real-car data.

- The default ECU command set covers initialization, ECU identification, fault-code reads, register selection, and stream start and stop. Fault-code clearing requires explicit user confirmation.
- The retained power balance runner is the implementation covered by spec 012. Preserve its single-cylinder mask validation, interlocks, four-second cut limit, and restore-on-exit behavior. Keep ECU writes in the reviewed protocol and transport paths.
- Other active tests, changes to ECU behavior, and ROM reads require an approved spec that covers the command and its safety implications.
