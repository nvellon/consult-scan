import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ALL_REGISTERS,
  AT_PARAMS,
  CLIMATE_PARAMS,
  ConsultClient,
  ConsultError,
  ConsultSession,
  formatValue,
  param,
  PARAMS,
} from "@/protocol";
import { encodeParam } from "@/simulator";
import { SimulatorTransport } from "@/transport";

let transport: SimulatorTransport | null = null;
afterEach(async () => {
  await transport?.close();
  transport = null;
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FAST = { initTimeoutMs: 150, initAttempts: 2, byteTimeoutMs: 150, frameTimeoutMs: 300, quietMs: 15 };

describe("XD-101: full PLMS engine register map", () => {
  it("covers every address in the PLMS generic table", () => {
    const plms = [
      0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0f, 0x11, 0x12, 0x13, 0x14,
      0x15, 0x16, 0x17, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x21, 0x22, 0x23, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2e,
      0x2f, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x4a, 0x52, 0x53,
    ];
    expect(plms.filter((r) => !ALL_REGISTERS.includes(r))).toEqual([]);
  });

  it("has unique ids across all units", () => {
    const ids = [...PARAMS, ...AT_PARAMS, ...CLIMATE_PARAMS].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([...PARAMS, ...AT_PARAMS].map((p) => [p.id, p] as const))(
    "%s decoder is linear (simulator can encode it)",
    (_, p) => {
      const sample = p.decode(p.registers.map(() => 0x37));
      expect(p.decode(encodeParam(p, sample))).toBeCloseTo(sample, 6);
    },
  );
});

describe("XD-201: bit labels", () => {
  it("labels 0x13 per the PLMS table", () => {
    expect(param("bits13").bitLabels?.[0]).toBe("Closed throttle");
    expect(param("bits13").bitLabels?.[4]).toBe("A/C switch");
    expect(param("bits1e").bitLabels?.[6]).toBe("Fuel pump relay");
  });
});

it("streams provisional Pathfinder readings alongside raw bytes", async () => {
  transport = new SimulatorTransport({ frameIntervalMs: 2 });
  const session = new ConsultSession(transport, {}, FAST, true);
  try {
    await session.connect();
    expect(session.startupRegisters).toHaveLength(68);
    expect(session.startupRegisters).toEqual(expect.arrayContaining([0x10, 0x20, 0x3b, 0x47]));
    expect(session.params.find((param) => param.id === "reg_45")).toMatchObject({
      unit: "raw",
      group: "undocumented",
      registers: [0x45],
    });
    session.applyDeepScan([0x10, 0x45]);
    expect(session.undocumented).toEqual([]);
    expect(session.params.filter((param) => param.id === "reg_45")).toHaveLength(1);
    expect(session.params.find((param) => param.id === "rpm")).toMatchObject({
      label: "Engine speed",
      verified: false,
    });
    expect(session.params.find((param) => param.id === "rpmRef")).toMatchObject({
      unit: "rpm",
      registers: [0x02, 0x03],
      verified: false,
    });
    expect(session.params.find((param) => param.id === "o2Lh")?.unit).toBe("V");
    expect(session.params.find((param) => param.id === "bits13")).toMatchObject({
      kind: "bits",
      registers: [0x13],
      verified: false,
    });
    expect(session.params.find((param) => param.id === "mafPct")).toMatchObject({
      unit: "%",
      registers: [0x38],
      verified: false,
    });
    const timing = session.params.find((param) => param.id === "timing")!;
    expect(timing).toMatchObject({ unit: "° BTDC", registers: [0x16], verified: false });
    expect(timing.decode([0x3b])).toBe(11);
    expect(timing.decode([0x1d])).toBe(41);
    expect(timing.decode([0x00])).toBe(70);
    await session.startStreaming();
    await expect.poll(() => session.latestRaw.reg_45).toHaveLength(1);
    await expect.poll(() => session.latestRaw.coolant?.[0]).toEqual(expect.any(Number));
    expect(session.latest.coolant).toBe(session.latestRaw.coolant![0]! - 50);
    await expect.poll(() => session.latestRaw.timing?.[0]).toEqual(expect.any(Number));
    expect(session.latest.timing).toBe(timing.decode(session.latestRaw.timing!));
  } finally {
    await session.disconnect();
  }
});

describe("XD-3xx: deep scan", () => {
  it("finds undocumented registers and streams them as raw values", async () => {
    transport = new SimulatorTransport({ frameIntervalMs: 2 });
    const session = new ConsultSession(transport, {}, FAST);
    await session.connect();
    const found = await session.deepScan();
    expect(found).toEqual([0x45]);
    expect(session.undocumented.map((p) => p.id)).toEqual(["reg_45"]);

    await session.startStreaming(3);
    await wait(500);
    await session.stopStreaming();
    expect(session.latest.reg_45).toBeTypeOf("number");
    expect(session.latestRaw.reg_45).toHaveLength(1);
  }, 20_000);

  it("can be cancelled (XD-304) and restored from a saved result (XD-303)", async () => {
    transport = new SimulatorTransport({ frameIntervalMs: 2 });
    const session = new ConsultSession(transport, {}, FAST);
    await session.connect();
    const ctl = new AbortController();
    ctl.abort();
    expect(await session.deepScan(ctl.signal)).toEqual([]);
    expect(session.undocumented).toEqual([]);
    session.applyDeepScan([0x45]);
    expect(session.params.at(-1)?.id).toBe("reg_45");
  });
});

describe("CU-1xx/2xx: other control units", () => {
  it("CU-105/106: paces Pathfinder init and keeps unidentified responders out of the unit tabs", async () => {
    transport = new SimulatorTransport({ frameIntervalMs: 2 });
    const session = new ConsultSession(transport, {}, FAST, true);
    const traffic: { direction: string; bytes: number[]; at: number }[] = [];
    transport.onTraffic = (direction, bytes) => traffic.push({ direction, bytes: [...bytes], at: Date.now() });
    await session.connect();
    traffic.length = 0;
    const init = session.client.init.bind(session.client);
    vi.spyOn(session.client, "init").mockImplementation((selector, attempts, spacing) => {
      if (selector === 0xdc || selector === 0xe7) return Promise.resolve();
      return init(selector, attempts, spacing);
    });
    expect(await session.scanUnits()).toEqual(["engine", "at"]);
    expect(session.respondingUnidentifiedUnits).toEqual([0xdc, 0xe7]);
    const writes = traffic.filter(({ direction }) => direction === "tx");
    const at = writes.findIndex(({ bytes }) => bytes[0] === 0xea);
    const handshake = writes.slice(at - 2, at + 1);
    expect(handshake.map(({ bytes }) => bytes)).toEqual([[0xff], [0xff], [0xea]]);
    expect(handshake[1]!.at - handshake[0]!.at).toBeGreaterThanOrEqual(275);
    expect(handshake[2]!.at - handshake[1]!.at).toBeGreaterThanOrEqual(275);
    expect(traffic).toContainEqual(expect.objectContaining({ direction: "rx", bytes: [0x15] }));
  }, 10_000);

  it("finds engine and A/T, and nothing answers for climate/HICAS", async () => {
    transport = new SimulatorTransport({ frameIntervalMs: 2 });
    const session = new ConsultSession(transport, {}, FAST);
    await session.connect();
    expect(await session.scanUnits()).toEqual(["engine", "at"]);
    // Engine is re-selected afterwards and still works.
    expect((await session.readFaultCodes()).map((c) => c.code)).toEqual([34]);
  }, 10_000);

  it("streams A/T data after switching units", async () => {
    transport = new SimulatorTransport({ frameIntervalMs: 2 });
    const session = new ConsultSession(transport, {}, FAST);
    await session.connect();
    await session.selectUnit("at");
    expect(session.params.map((p) => p.id)).toEqual(AT_PARAMS.map((p) => p.id));
    await session.startStreaming();
    await wait(200);
    await session.stopStreaming();
    expect(formatValue(param("at.lever", AT_PARAMS), session.latest["at.lever"])).toBe("N/P");
    expect(session.latest["at.gear"]).toBe(1);
    expect(await session.readFaultCodes()).toEqual([]);
    await expect(session.clearFaultCodes()).rejects.toThrow(/engine/);
  });

  it("an absent unit fails init quickly", async () => {
    transport = new SimulatorTransport();
    await transport.open();
    const client = new ConsultClient(transport, {
      initTimeoutMs: 100,
      initAttempts: 1,
      byteTimeoutMs: 100,
      frameTimeoutMs: 100,
      quietMs: 20,
    });
    await expect(client.init(0xdf, 1)).rejects.toThrow(ConsultError);
    await client.init();
    expect(client.isConnected).toBe(true);
  });
});
