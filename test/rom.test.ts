import { describe, expect, it, vi } from "vitest";

import { ConsultClient } from "@/protocol/consult";
import { param } from "@/protocol/registers";
import {
  IGNITION_AXIS_OFFSET,
  IGNITION_ROM_LENGTH,
  IGNITION_ROM_START,
  ignitionAdvance,
  PATHFINDER_ROM_ID,
} from "@/protocol/rom";
import { ConsultSession } from "@/protocol/session";

import { syntheticIgnitionCalibration } from "./helpers/ignitionCalibration";
import type { LogStep } from "./helpers/replayTransport";
import { ReplayTransport } from "./helpers/replayTransport";

const calibration = syntheticIgnitionCalibration();
const timings = { initTimeoutMs: 20, initAttempts: 1, byteTimeoutMs: 20, frameTimeoutMs: 20, quietMs: 5 };
const rpmSteps = (lowByte = 0): LogStep[] => [
  { dir: "W", bytes: [0x5a, 0, 0x5a, 1] },
  { dir: "R", bytes: [0xa5, 0, 0xa5, 1] },
  { dir: "W", bytes: [0xf0] },
  { dir: "R", bytes: [0xff, 2, 0, lowByte] },
  { dir: "W", bytes: [0x30] },
  { dir: "R", bytes: [0xcf] },
];

function romSteps(address: number): LogStep[] {
  const addresses = Array.from({ length: 8 }, (_, offset) => address + offset);
  const offset = address - IGNITION_ROM_START;
  const data = [...calibration.subarray(offset, offset + 8)];
  return [
    { dir: "W", bytes: addresses.flatMap((location) => [0xc9, location >> 8, location & 0xff]) },
    { dir: "R", bytes: addresses.flatMap((location) => [0x36, location >> 8, location & 0xff]) },
    { dir: "W", bytes: [0xf0] },
    { dir: "R", bytes: [0xff, 8, ...data] },
    { dir: "W", bytes: [0x30] },
    { dir: "R", bytes: [0xff, 8, ...data, 0xcf] },
  ];
}

function connectedSession(steps: LogStep[]) {
  const transport = new ReplayTransport(steps);
  const session = new ConsultSession(transport, {}, timings, true);
  session.state = "idle";
  session.partNumber = PATHFINDER_ROM_ID;
  return { transport, session };
}

describe("Pathfinder ROM viewer", () => {
  it("ROM-111/112: pauses live data, reads a synthetic calibration, and resumes live data", async () => {
    const batches = Array.from({ length: IGNITION_ROM_LENGTH / 8 }, (_, i) =>
      romSteps(IGNITION_ROM_START + ((IGNITION_AXIS_OFFSET + i * 8) % IGNITION_ROM_LENGTH)),
    ).flat();
    const resumed = rpmSteps(2);
    resumed[1]!.bytes.unshift(0xcf);
    const { transport, session } = connectedSession([...rpmSteps(), ...rpmSteps(), ...batches, ...resumed]);
    vi.spyOn(session, "params", "get").mockReturnValue([param("rpm")]);
    await session.startStreaming();
    await vi.waitFor(() => expect(session.latest.rpm).toBe(0), { interval: 1 });

    const onProgress = vi.fn();
    const result = await session.readIgnitionMaps(new AbortController(), onProgress);
    await vi.waitFor(() => expect(session.latest.rpm).toBe(25), { interval: 1 });
    await session.stopStreaming();

    expect(transport.finished).toBe(true);
    expect(onProgress).toHaveBeenNthCalledWith(
      4,
      32,
      expect.objectContaining({
        maps: [
          { address: 0x0c00, bytes: new Uint8Array() },
          { address: 0x0d00, bytes: new Uint8Array() },
        ],
      }),
    );
    expect(onProgress).toHaveBeenLastCalledWith(544, result);
    expect(result.maps.map((map) => map.address)).toEqual([0x0c00, 0x0d00]);
    expect(result.rpmAxis[4]! * 50).toBe(2000);
    expect(result.loadAxis[8]).toBe(40);
    for (const map of result.maps) {
      expect(map.bytes[4 * 16 + 8]).toBe(0xa5);
      expect(ignitionAdvance(map.bytes[4 * 16 + 8]!)).toBe(37);
      expect(ignitionAdvance(map.bytes[11]!)).toBe(-8);
    }
    expect(session.state).toBe("idle");
  });

  it("ROM-110/111: checks the ECU identity and checks actual RPM before issuing C9", async () => {
    const { transport, session } = connectedSession(rpmSteps(1));
    session.partNumber = "23710-1W110 (ROM 0000)";
    await expect(session.readIgnitionMaps(new AbortController(), vi.fn())).rejects.toThrow("unavailable");
    expect(transport.writes).toHaveLength(0);
    session.partNumber = PATHFINDER_ROM_ID;
    await expect(session.readIgnitionMaps(new AbortController(), vi.fn())).rejects.toThrow("0 rpm");
    expect(transport.finished).toBe(true);
    expect(transport.writes.flat()).not.toContain(0xc9);
  });

  it("ROM-111: cancels between validated batches without returning a partial result", async () => {
    const { transport, session } = connectedSession([
      ...rpmSteps(),
      ...romSteps(IGNITION_ROM_START + IGNITION_AXIS_OFFSET),
    ]);
    const controller = new AbortController();
    await expect(session.readIgnitionMaps(controller, () => controller.abort())).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(transport.finished).toBe(true);
    expect(session.state).toBe("idle");
    expect(session.cancelProcedure).toBeNull();
  });

  it("CP-103: accepts a late STOP acknowledgement before live polling resumes", async () => {
    const steps = rpmSteps();
    steps[1]!.bytes.unshift(0xcf);
    const transport = new ReplayTransport(steps);
    const client = new ConsultClient(transport, timings);
    const stream = await client.stream([param("rpm")], () => {});
    await stream.stop();

    expect(transport.finished).toBe(true);
  });

  it("CP-103: rejects a STOP acknowledgement where the echo requires address data", async () => {
    const steps = rpmSteps().slice(0, 2);
    steps[1]!.bytes[1] = 0xcf;
    const transport = new ReplayTransport(steps);
    const client = new ConsultClient(transport, timings);
    await expect(client.stream([param("rpm")], () => {})).rejects.toThrow("got a5 cf");
    expect(transport.writes).toEqual([[0x5a, 0, 0x5a, 1]]);
  });

  it("ROM-113: rejects the wrong frame length, recovers with STOP and identifies the failed address", async () => {
    const transport = new ReplayTransport([
      { dir: "W", bytes: [0xc9, 0x0c, 0] },
      { dir: "R", bytes: [0x36, 0x0c, 0] },
      { dir: "W", bytes: [0xf0] },
      { dir: "R", bytes: [0xff, 2, 0, 0] },
      { dir: "W", bytes: [0x30] },
      { dir: "R", bytes: [0xcf] },
    ]);
    await expect(new ConsultClient(transport, timings).readRomBatch(0x0c00, 1)).rejects.toThrow(
      "ROM read at 0x0C00 failed: Unexpected ROM frame length",
    );
    expect(transport.finished).toBe(true);
  });
});
