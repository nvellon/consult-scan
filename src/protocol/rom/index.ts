// ROM-110, ROM-112: verified against the 1W110 / 0084 firmware and capture.
export const PATHFINDER_ROM_ID = "23710-1W110 (ROM 0084)";
export const IGNITION_ROM_START = 0x0c00;
const MAP_SIZE = 16;
const MAP_BYTES = MAP_SIZE * MAP_SIZE;
export const IGNITION_AXIS_OFFSET = 2 * MAP_BYTES;
export const IGNITION_ROM_LENGTH = IGNITION_AXIS_OFFSET + 2 * MAP_SIZE;

export interface IgnitionCalibration {
  rpmAxis: Uint8Array;
  loadAxis: Uint8Array;
  maps: { address: number; bytes: Uint8Array }[];
}

export function decodeIgnitionCalibration(bytes: Uint8Array, mapBytesRead = IGNITION_AXIS_OFFSET): IgnitionCalibration {
  if (bytes.length !== IGNITION_ROM_LENGTH) throw new Error("Incomplete ignition calibration");
  return {
    maps: [0, MAP_BYTES].map((offset) => ({
      address: IGNITION_ROM_START + offset,
      bytes: bytes.slice(offset, Math.min(offset + MAP_BYTES, mapBytesRead)),
    })),
    loadAxis: bytes.slice(2 * MAP_BYTES, 2 * MAP_BYTES + MAP_SIZE),
    rpmAxis: bytes.slice(2 * MAP_BYTES + MAP_SIZE),
  };
}

export const ignitionAdvance = (byte: number): number => (byte >= 0xf7 ? byte - 256 : byte & 0x7f);
