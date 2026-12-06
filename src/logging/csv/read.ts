// LOG-301, LOG-303: Consult Scan exports decoded numbers, with raw columns only when recorded.
interface CsvSample {
  timeMs: number;
  cells: string[];
}

export interface CsvRecording {
  columns: { name: string; unit: string }[];
  samples: [CsvSample, ...CsvSample[]];
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function isNumber(cell: string): boolean {
  return NUMBER.test(cell) && Number.isFinite(Number(cell));
}

export function readCsv(text: string): CsvRecording {
  const [header = "", ...rows] = text
    .trimEnd()
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/);
  const [time, ...headers] = header.split(",");
  if (time !== "time_s" || headers.length === 0) {
    throw new Error("Choose a Consult Scan live-data CSV with a time_s column.");
  }
  const names = new Set<string>();
  const columns = headers.map((field) => {
    const match = /^([^\s]+) \[([^\]]*)\]$/.exec(field);
    const [, name, unit] = match ?? [];
    if (!name || unit === undefined || names.has(name)) {
      throw new Error(`Invalid or duplicate CSV column: ${field}`);
    }
    names.add(name);
    return { name, unit };
  });

  let previousTime = 0;
  const [first, ...rest] = rows.map((row, index) => {
    const [time = "", ...cells] = row.split(",");
    const seconds = Number(time);
    const timeMs = Math.round(seconds * 1000);
    if (
      !isNumber(time) ||
      seconds < 0 ||
      !Number.isSafeInteger(timeMs) ||
      timeMs < previousTime ||
      cells.length !== columns.length ||
      cells.some((cell) => cell !== "" && !isNumber(cell))
    ) {
      throw new Error(`Invalid CSV data on line ${index + 2}.`);
    }
    previousTime = timeMs;
    return { timeMs, cells };
  });
  if (!first) throw new Error("The CSV contains no samples.");

  for (const sample of rest) sample.timeMs -= first.timeMs;
  return { columns, samples: [{ ...first, timeMs: 0 }, ...rest] };
}
