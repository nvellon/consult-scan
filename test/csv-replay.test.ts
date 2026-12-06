import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { readCsv, toCsv } from "@/logging/csv";
import type { ParamDef } from "@/protocol/registers";

describe("LOG-301, LOG-303: read Consult Scan CSV recordings", () => {
  it.each(["engine-off", "warm-idle", "warm-idle-2"])("reads the legacy Maxima %s fixture", (capture) => {
    const filename = `a32-vq30de-2026-10-13-${capture}.csv`;
    const text = readFileSync(new URL(`./fixtures/${filename}`, import.meta.url), "utf8");
    const { columns, samples } = readCsv(text);
    expect(columns).toContainEqual({ name: "mafLh", unit: "V" });
    expect(columns).toContainEqual({ name: "bits13", unit: "bits" });
    expect(samples[0].timeMs).toBe(0);
    expect(samples.at(-1)?.timeMs).toBeGreaterThan(0);
  });

  it("reads a current export and preserves precision, empty cells and raw columns", () => {
    const params = [
      { id: "mafLh", unit: "V", digits: 2 },
      { id: "reg_18", unit: "raw", digits: 0 },
    ] as ParamDef[];
    const csv = toCsv(params, [
      { t: 100, values: { mafLh: 0.5, reg_18: 0 } },
      { t: 358, values: { reg_18: 255 } },
    ]);
    expect(readCsv("\uFEFF" + csv.replaceAll("\n", "\r\n"))).toEqual({
      columns: [
        { name: "mafVoltage", unit: "V" },
        { name: "reg_18", unit: "raw" },
      ],
      samples: [
        { timeMs: 0, cells: ["0.50", "0"] },
        { timeMs: 258, cells: ["", "255"] },
      ],
    });
  });

  it.each(["", "0,800,900", "0,NaN", "1,800\n0,900"])("rejects invalid rows: %j", (rows) => {
    expect(() => readCsv(`time_s,rpm [rpm]\n${rows}\n`)).toThrow();
  });
});
