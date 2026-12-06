import type { Condition } from "@/analysis/conditions";
import type { Sample } from "@/analysis/evaluate";
import { pathfinderRules } from "@/analysis/reference-ranges";
import type { ParamId } from "@/protocol/registers";

import { avg, conditionOf } from "./helpers";
import type { Rule } from "./types";

/** Return the current inspection window only when the samples cover it without a gap. */
function inspectionWindow(
  samples: readonly Sample[],
  condition: Condition,
  reference: ParamId,
  durationMs: number,
  reading = reference,
): readonly Sample[] | undefined {
  const last = samples.at(-1);
  if (!last) return undefined;

  for (let i = samples.length - 1; i >= 0; i--) {
    const sample = samples[i]!;
    const next = samples[i + 1];
    if (next && next.t - sample.t > 1_000) return undefined;
    if (sample.values[reading] === undefined || conditionOf(sample) !== condition) return undefined;
    if (!pathfinderRules(condition, sample.values).some((rule) => rule.param === reference)) return undefined;
    if (last.t - sample.t >= durationMs) return samples.slice(i);
  }
  return undefined;
}

function referenceCheck(
  id: string,
  param: ParamId,
  condition: Condition,
  needs: string,
  unit: string,
  checks: string[],
): Rule {
  return {
    id,
    needs,
    run: ({ samples }, t) => {
      const window = inspectionWindow(samples, condition, param, 3_000);
      if (!window) return "waiting";
      const rule = pathfinderRules(condition, window.at(-1)!.values).find((r) => r.param === param)!;
      const value = avg(window, param)!;
      const { min, max } = rule.range;
      if (value >= min && value <= max) return null;
      return {
        id,
        title: `${t.labels[id]} outside reference`,
        severity: "warn",
        confidence: "possible",
        evidence: [
          `Average ${t.n(value, unit === "rpm" ? 0 : 2)} ${unit}, expected ${min}–${max} ${unit}. ${rule.note}`,
        ],
        checks,
      };
    },
  };
}

function oxygenCheck(bank: 1 | 2, param: ParamId): Rule {
  const id = `DX-22${bank}`;
  return {
    id,
    needs: "vg33eOxygen",
    run: ({ samples }, t) => {
      const window = inspectionWindow(samples, "warm-2000", "mafLh", 10_000, param);
      if (!window) return "waiting";

      // EC-28/29 and EC-79: ignore voltages between the lean and rich bands.
      let previous: "lean" | "rich" | undefined;
      let transitions = 0;
      for (const sample of window) {
        const voltage = sample.values[param]!;
        const side = voltage <= 0.3 ? "lean" : voltage >= 0.6 ? "rich" : undefined;
        if (side === undefined) continue;
        if (previous !== undefined && side !== previous) transitions++;
        previous = side;
      }
      const cycles = Math.floor(transitions / 2);
      if (cycles > 5) return null;
      return {
        id,
        title: t.o2slow.title(t.bank(bank)),
        severity: "warn",
        confidence: "possible",
        evidence: [
          `${cycles} full cycles in a warm 10 s window near 2,000 rpm. EC-79 expects more than 5. This provisional check uses sensor voltage to infer lean and rich.`,
        ],
        checks: [
          "Compare the front O2 voltage and lean/rich indication with a scan tool.",
          "Check the sensor heater circuit and look for exhaust leaks upstream of the sensor.",
        ],
      };
    },
  };
}

/** DX-219..223: use only the reviewed VG33E checks on the Pathfinder. */
export const PATHFINDER_DIAGNOSIS_RULES: readonly Rule[] = [
  referenceCheck("DX-219", "battery", "engine-off", "vg33eKeyOn", "V", [
    "Compare the ECU reading with a multimeter across the battery terminals with the ignition on.",
    "If the readings differ, check the ECU power supply and grounds.",
  ]),
  referenceCheck("DX-220", "rpm", "warm-idle", "vg33eIdle", "rpm", [
    "Confirm the truck is in Neutral with the A/C and electrical loads off.",
    "Check for intake leaks and inspect the idle air control valve if the idle remains out of range.",
  ]),
  oxygenCheck(1, "o2Lh"),
  oxygenCheck(2, "o2Rh"),
  referenceCheck("DX-223", "mafLh", "warm-idle", "vg33eIdle", "V", [
    "Inspect the intake duct and MAF connector.",
    "Check that MAF voltage rises smoothly as engine speed increases.",
  ]),
];
