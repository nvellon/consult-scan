// Spec: 004-live-dashboard (LD-1xx), 001 (CP-5xx), 008 (XD-3xx), 009 (CU-1xx)

/** History kept in memory for charts and checks (≈ 10 min at 25 Hz). */
export const HISTORY_LIMIT = 15_000;

// CU-105/106: observed on the 1996 Pathfinder during the initialization survey.
export const PATHFINDER_UNIT_BYTE_SPACING_MS = 300;
export const PATHFINDER_UNIDENTIFIED_UNIT_SELECTORS = [0xdc, 0xe7] as const;
