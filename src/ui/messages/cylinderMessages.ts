import type { CompressionReason } from "@/analysis/compression";
import type { AbortReason, Interlock } from "@/analysis/power-balance";

interface CylinderMessages {
  pbTitle: string;
  pbIntro: string;
  start: string;
  stop: string;
  dryRun: string;
  dryRunHint: string;
  rounds: string;
  odometer: string;
  confirm: (dryRun: boolean) => string;
  interlock: Record<Interlock, string>;
  notInPN: string;
  phase: {
    baseline: (c: number, r: number) => string;
    cut: (c: number, r: number) => string;
    recover: (c: number, r: number) => string;
    restoring: string;
    done: string;
  };
  abort: Record<AbortReason, string>;
  restoreWarning: string;
  inconclusive: string;
  cylinder: (n: number) => string;
  dropRpm: string;
  dropPct: string;
  aacRise: string;
  status: Record<"ok" | "warn" | "bad", string>;
  resultHeader: (date: string, mode: string) => string;
  dryRunDone: string;
  weak: (cyls: string) => string;
  allOk: string;
  nextSteps: string;
  history: string;
  exportCsv: string;
  noResults: string;
  compTitle: string;
  compIntro: string;
  date: string;
  warm: string;
  wet: string;
  pressureUnit: string;
  cranking: string;
  notes: string;
  save: string;
  remove: string;
  invalid: string;
  specTitle: string;
  specStandard: string;
  specMinimum: string;
  specMaxDiff: string;
  specNote: string;
  spread: (v: string) => string;
  reason: Record<CompressionReason, string>;
  hint: { rings: (c: number) => string; valves: (c: number) => string; headGasket: (a: number, b: number) => string };
  dryLabel: string;
  wetLabel: string;
}

export const cylinderMessages: CylinderMessages = {
  pbTitle: "Power balance test",
  pbIntro:
    "At warm idle the ECU stops one cylinder at a time for a few seconds; the rpm drop shows how much each cylinder contributes. A weak cylinder barely changes the idle.",
  start: "Start test…",
  stop: "Stop",
  dryRun: "Dry run (cylinder 1 only, 2 s)",
  dryRunHint:
    "Recommended for the first run on the car: confirms the ECU accepts the test. Save the traffic log afterwards.",
  rounds: "Rounds",
  odometer: "Odometer, km",
  confirm: (dry) =>
    `${dry ? "Dry run: cylinder 1 will be switched off for 2 seconds." : "Each cylinder will be switched off for up to 4 seconds, one at a time, with pauses."}\n\nBefore you continue:\n• selector in P, parking brake applied\n• engine warm and idling, A/C off\n• nobody near the engine bay\n• do not drive during the test\n\nThe test stops by itself if rpm falls too low. Start?`,
  interlock: {
    "not-engine": "Select the Engine tab.",
    busy: "Another operation is running.",
    cold: "Engine not warm yet (coolant below 70 °C).",
    "rpm-range": "Engine must be idling (550–1000 rpm).",
    moving: "Vehicle must be stationary.",
    "no-data": "Waiting for live data.",
  },
  notInPN: "P/N switch reads OFF — put the selector in P (bit position unverified).",
  phase: {
    baseline: (c, r) => `Round ${r}: measuring baseline before cylinder ${c}…`,
    cut: (c, r) => `Round ${r}: cylinder ${c} switched off…`,
    recover: (c, r) => `Round ${r}: cylinder ${c} restored, idle recovering…`,
    restoring: "Restoring all cylinders…",
    done: "Test finished, all cylinders firing.",
  },
  abort: {
    "stall-risk": "Stopped: rpm fell too low (stall risk).",
    moving: "Stopped: vehicle moved.",
    overheat: "Stopped: coolant temperature too high.",
    timeout: "Stopped: no data from the ECU.",
    user: "Stopped by you.",
    hidden: "Stopped: the page was hidden.",
    error: "Stopped: communication error or engine did not recover.",
    interlock: "Stopped: start conditions no longer met (warm idle, stationary).",
  },
  restoreWarning:
    "Could not confirm that all cylinders are firing again. Switch the ignition OFF, wait 10 seconds and switch it back ON — this resets all ECU tests.",
  inconclusive: "Inconclusive: no cylinder caused a clear rpm drop (idle control compensating or a misfire elsewhere).",
  cylinder: (n) => `Cyl ${n}`,
  dropRpm: "rpm drop",
  dropPct: "drop %",
  aacRise: "AAC rise",
  status: { ok: "OK", warn: "weaker", bad: "weak" },
  resultHeader: (d, mode) => `Result ${d} (${mode})`,
  dryRunDone: "Dry run completed — the ECU accepted the test. You can now run the full test.",
  weak: (c) => `Weak: ${c}`,
  allOk: "All cylinders contribute evenly.",
  nextSteps: "Next: swap the coil with a neighbour and repeat; check plug and injector; then measure compression.",
  history: "History",
  exportCsv: "Export CSV",
  noResults: "No results yet.",
  compTitle: "Compression log",
  compIntro: "Measured with a gauge: all plugs out, throttle fully open, fuel pump fuse removed, battery charged.",
  date: "Date",
  warm: "Engine warm",
  wet: "Wet test (oil added)",
  pressureUnit: "Unit",
  cranking: "Cranking rpm",
  notes: "Notes",
  save: "Save",
  remove: "Delete",
  invalid: "Enter at least one reading.",
  specTitle: "Specification",
  specStandard: "Standard, kPa",
  specMinimum: "Minimum, kPa",
  specMaxDiff: "Max difference, kPa",
  specNote: "VQ30DE values from memory of the FSM (EM section), unverified — replace with your manual's values.",
  spread: (v) => `Spread ${v}`,
  reason: {
    "below-minimum": "below minimum",
    "below-standard": "below standard",
    spread: "too far below the best cylinder",
  },
  hint: {
    rings: (c) => `Cylinder ${c}: wet reading rises → piston rings / cylinder wall.`,
    valves: (c) => `Cylinder ${c}: wet reading stays low → valves or head gasket.`,
    headGasket: (a, b) =>
      `Cylinders ${a} and ${b} are both low and adjacent → possible head gasket failure between them.`,
  },
  dryLabel: "dry",
  wetLabel: "wet",
};
