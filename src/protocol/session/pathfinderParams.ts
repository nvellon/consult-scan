import type { ParamDef } from "@/protocol/registers";
import { PARAMS, u8 } from "@/protocol/registers";

// The shared CONSULT-I decoders are provisional for the VG33E ECU.
export const PATHFINDER_PARAMS: readonly ParamDef[] = PARAMS.map((param) => ({
  ...param,
  verified: false,
  ...(param.id === "rpm" ? { label: "Engine speed", fsmName: "CMPS·RPM (POS)" } : {}),
  ...(param.id === "egt" ? { label: "EGR temperature sensor voltage" } : {}),
  // Matched the Car Scanner readings at warm idle and near 2,000 rpm.
  ...(param.id === "timing" ? { decode: (bytes: readonly number[]) => 70 - u8(bytes) } : {}),
}));
