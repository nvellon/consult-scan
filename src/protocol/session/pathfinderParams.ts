import type { ParamDef } from "@/protocol/registers";
import { BIT_LABELS, PARAMS, u8 } from "@/protocol/registers";

// PLMS assigns bits 0–4. The 1996 Pathfinder manual documents the inputs and their behavior.
const PATHFINDER_INPUT_LABELS = BIT_LABELS[0x13].map((label, bit) => {
  if (bit === 3) return "Power steering pressure switch";
  if (bit === 4) return "A/C request";
  return label;
});

// The shared CONSULT-I decoders are provisional for the VG33E ECU.
export const PATHFINDER_PARAMS: readonly ParamDef[] = PARAMS.map((param) => ({
  ...param,
  verified: false,
  ...(param.id === "bits13" ? { bitLabels: PATHFINDER_INPUT_LABELS } : {}),
  ...(param.id === "rpm" ? { label: "Engine speed", fsmName: "CMPS·RPM (POS)" } : {}),
  ...(param.id === "egt" ? { label: "EGR temperature sensor voltage" } : {}),
  // Matched the Car Scanner readings at warm idle and near 2,000 rpm.
  ...(param.id === "timing" ? { decode: (bytes: readonly number[]) => 70 - u8(bytes) } : {}),
}));
