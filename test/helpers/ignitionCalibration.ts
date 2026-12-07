import { IGNITION_AXIS_OFFSET, IGNITION_ROM_LENGTH } from "@/protocol/rom";

/** Synthetic matching maps with one flagged advance and one signed advance per map. */
export function syntheticIgnitionCalibration(): Uint8Array {
  const map = new Uint8Array(IGNITION_AXIS_OFFSET / 2).fill(22);
  map[11] = 0xf8;
  map[4 * 16 + 8] = 0xa5;
  const calibration = new Uint8Array(IGNITION_ROM_LENGTH);
  calibration.set(map);
  calibration.set(map, map.length);
  calibration.set(
    Array.from({ length: 16 }, (_, i) => 8 + i * 4),
    IGNITION_AXIS_OFFSET,
  );
  calibration.set(
    Array.from({ length: 16 }, (_, i) => (i + 1) * 8),
    IGNITION_AXIS_OFFSET + 16,
  );
  return calibration;
}
