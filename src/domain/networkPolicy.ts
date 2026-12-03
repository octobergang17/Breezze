export const DATA_SAVER_STORAGE_KEY = "breezze.v8.data-saver";
export type DataSaverMode = "auto" | "on" | "off";
export type ConnectionState = "offline" | "constrained" | "standard";
export interface ConnectionHints {
  saveData?: boolean;
  effectiveType?: string;
}

export function parseDataSaverMode(value: unknown): DataSaverMode {
  return value === "on" || value === "off" ? value : "auto";
}

/** Network Information is optional; absence is not evidence of a slow link. */
export function connectionState(online: boolean, connection?: ConnectionHints): ConnectionState {
  if (!online) return "offline";
  if (connection?.saveData || /^(slow-2g|2g|3g)$/.test(connection?.effectiveType || ""))
    return "constrained";
  return "standard";
}

export function shouldSaveData(mode: DataSaverMode, state: ConnectionState): boolean {
  return mode === "on" || (mode === "auto" && state !== "standard");
}
