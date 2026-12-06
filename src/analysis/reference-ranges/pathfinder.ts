import type { Condition } from "@/analysis/conditions";
import type { ParamId, ParamValues } from "@/protocol/registers";

import type { ReferenceRule } from "./types";

function rule(param: ParamId, when: Condition, min: number, max: number, note: string): ReferenceRule {
  return { param, when: [when], range: { min, max }, note: `Provisional VG33E reference. ${note}`, verified: false };
}

// RR-204: 1996 Pathfinder VG33E FSM EC-27 and EC-79/80. See spec 005 for the source.
const KEY_ON_RULES = [rule("battery", "engine-off", 11, 14, "EC-79: key on, engine stopped")];
const CLOSED_THROTTLE_RULES = [
  ...KEY_ON_RULES,
  rule("tps", "engine-off", 0.35, 0.65, "EC-79: key on, throttle fully closed"),
];
const IDLE_RULES = [
  rule("rpm", "warm-idle", 700, 800, "EC-27: warmed up, neutral, no load"),
  rule("mafLh", "warm-idle", 1, 1.7, "EC-79: warm idle, neutral, A/C off"),
  rule("injLh", "warm-idle", 2.4, 3.2, "EC-80: warm idle, neutral, A/C off"),
  rule("injRh", "warm-idle", 2.4, 3.2, "EC-80: warm idle, neutral, A/C off"),
  rule("aac", "warm-idle", 10, 20, "EC-80: warm idle, neutral, A/C off"),
];
const STEADY_2000_RULES = [
  rule("mafLh", "warm-2000", 1.5, 2.1, "EC-79: warm at 2,000 rpm, neutral, A/C off"),
  rule("injLh", "warm-2000", 1.9, 2.8, "EC-80: warm at 2,000 rpm, neutral, A/C off"),
  rule("injRh", "warm-2000", 1.9, 2.8, "EC-80: warm at 2,000 rpm, neutral, A/C off"),
  rule("afAlphaLh", "warm-2000", 54, 155, "EC-80: warm at 2,000 rpm"),
  rule("afAlphaRh", "warm-2000", 54, 155, "EC-80: warm at 2,000 rpm"),
];
const NO_RULES: readonly ReferenceRule[] = [];

// RR-205: use the provisional 0x13 switch mappings only to select inspection conditions.
const CLOSED_THROTTLE = 1 << 0;
const PARK_NEUTRAL = 1 << 2;
const STEERING_LOAD = 1 << 3;
const AC_REQUEST = 1 << 4;

export function pathfinderRules(condition: Condition, live: ParamValues): readonly ReferenceRule[] {
  const { rpm, speed, coolant, bits13 } = live;
  if (rpm === undefined || speed !== 0) return NO_RULES;
  if (condition === "engine-off" && rpm === 0) {
    return bits13 !== undefined && (bits13 & CLOSED_THROTTLE) !== 0 ? CLOSED_THROTTLE_RULES : KEY_ON_RULES;
  }
  if (coolant === undefined || coolant <= 70 || bits13 === undefined) return NO_RULES;
  if ((bits13 & (PARK_NEUTRAL | STEERING_LOAD | AC_REQUEST)) !== PARK_NEUTRAL) return NO_RULES;
  if (condition === "warm-idle" && (bits13 & CLOSED_THROTTLE) !== 0 && rpm >= 400 && rpm < 1500) {
    return IDLE_RULES;
  }
  if (condition === "warm-2000" && rpm >= 1800 && rpm <= 2200) return STEADY_2000_RULES;
  return NO_RULES;
}
