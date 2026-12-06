import { detectCondition } from "@/analysis/conditions";
import type { Sample } from "@/analysis/evaluate";
import { evaluateAll, windowMean } from "@/analysis/evaluate";
import { pathfinderRules, VQ30DE_RULES } from "@/analysis/reference-ranges";
import type { CsvRecording } from "@/logging/csv";
import { csvColumnName } from "@/logging/csv";
import type { ParamDef, ParamValues, RawValues } from "@/protocol/registers";
import { undocumentedParam } from "@/protocol/registers";
import { UNIT_LIST } from "@/protocol/units";

export function prepareReplay(recording: CsvRecording, engineParams: readonly ParamDef[]) {
  const catalog = [...engineParams, ...UNIT_LIST.filter((unit) => unit.id !== "engine").flatMap((unit) => unit.params)];
  const parameterIds = new Map<string, string>();
  const params = recording.columns.map(({ name, unit }): ParamDef => {
    const known = catalog.find((p) => p.unit === unit && (p.id === name || csvColumnName(p.id) === name));
    if (known) parameterIds.set(name, known.id);
    const register = /^reg_([0-9a-f]{2})$/i.exec(name)?.[1];
    const base = known ?? (unit === "raw" && register ? undocumentedParam(parseInt(register, 16)) : undefined);
    return {
      ...base,
      id: name,
      label: base?.label ?? name,
      unit,
      group: base?.group ?? (unit === "bits" ? "switches" : "undocumented"),
      kind: base?.kind ?? (unit === "bits" ? "bits" : "value"),
      registers: base?.registers ?? [],
      fsmName: base?.fsmName ?? "",
      digits: base?.digits ?? 0,
      decode: base?.decode ?? ((bytes) => bytes[0] ?? 0),
    };
  });

  // Early Pathfinder exports put the 0x13 input byte in an undocumented raw column.
  const legacyInputColumn = params.find((param) => param.unit === "raw" && param.registers[0] === 0x13)?.id;
  const recordedIds = new Set(parameterIds.values());
  const hasEngineData = engineParams.some((param) => recordedIds.has(param.id));

  const samples = recording.samples.map(({ timeMs, cells }) => {
    const values: ParamValues = {};
    const raw: RawValues = {};
    const analysisValues: ParamValues = {};
    const recordedValues: Partial<Record<string, string>> = {};
    for (const [index, param] of params.entries()) {
      const cell = cells[index];
      if (!cell) continue;
      const value = Number(cell);
      values[param.id] = value;
      const knownId = parameterIds.get(param.id);
      if (knownId !== undefined) analysisValues[knownId] = value;
      recordedValues[param.id] = cell;
      if (param.unit === "raw" && Number.isInteger(value) && value >= 0 && value <= 255) raw[param.id] = [value];
    }
    const legacyInput = legacyInputColumn ? raw[legacyInputColumn]?.[0] : undefined;
    if (analysisValues.bits13 === undefined && legacyInput !== undefined) analysisValues.bits13 = legacyInput;
    return { t: timeMs, values, raw, recordedValues, analysisSample: { t: timeMs, values: analysisValues } };
  });
  return { params, samples, parameterIds, hasEngineData };
}

export function replaySampleIndex(samples: readonly { t: number }[], position: number): number {
  if (position === 0) return 0;
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle]!.t <= position) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

// LOG-305: match CSV aliases to the profile's rule IDs while keeping the recorded columns intact.
export function replayReferences(
  recording: ReturnType<typeof prepareReplay> | null,
  history: readonly Sample[],
  pathfinder: boolean,
  engineLatest: ParamValues = {},
) {
  const mean = windowMean(history);
  const columns = [...(recording?.parameterIds ?? [])];
  const engineMean: ParamValues = {};
  for (const [column, id] of columns) {
    if (mean[column] !== undefined) engineMean[id] = mean[column];
  }

  const condition = detectCondition(engineMean);
  const profileRules = pathfinder ? pathfinderRules(condition, engineLatest) : VQ30DE_RULES;
  const rules = profileRules.flatMap((rule) => {
    if (rule.when.length && engineMean.rpm === undefined) return [];
    return columns.flatMap(([column, id]) => (rule.param === id ? [{ ...rule, param: column }] : []));
  });
  return { condition, rules, evaluations: evaluateAll(mean, condition, rules) };
}
