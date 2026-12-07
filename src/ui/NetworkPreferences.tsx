import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import { connectionState, DATA_SAVER_STORAGE_KEY, parseDataSaverMode, shouldSaveData,
  type ConnectionHints, type ConnectionState, type DataSaverMode } from "../domain/networkPolicy";

type NetworkNavigator = Navigator & { connection?: ConnectionHints & EventTarget };

function browserConnection() {
  return typeof navigator === "undefined" ? undefined : (navigator as NetworkNavigator).connection;
}
function readConnection(): ConnectionState {
  return connectionState(typeof navigator === "undefined" || navigator.onLine !== false, browserConnection());
}
function subscribeConnection(update: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const connection = browserConnection();
  window.addEventListener("online",update);
  window.addEventListener("offline",update);
  connection?.addEventListener?.("change",update);
  return () => {
    window.removeEventListener("online",update);
    window.removeEventListener("offline",update);
    connection?.removeEventListener?.("change",update);
  };
}
function readMode(): DataSaverMode {
  try { return parseDataSaverMode(window.localStorage.getItem(DATA_SAVER_STORAGE_KEY)); }
  catch { return "auto"; }
}

export function useNetworkPreferences() {
  const [mode, updateMode] = useState(readMode);
  const state = useSyncExternalStore(subscribeConnection,readConnection,()=> "standard" as const);
  useEffect(()=>{
    const changed = (event: StorageEvent) => {
      if (event.key === DATA_SAVER_STORAGE_KEY || event.key === null) updateMode(readMode());
    };
    window.addEventListener("storage",changed);
    return () => window.removeEventListener("storage",changed);
  },[]);
  const setMode = useCallback((value: DataSaverMode)=>{
    updateMode(value);
    try { window.localStorage.setItem(DATA_SAVER_STORAGE_KEY,value); } catch { /* Browser may block storage. */ }
  },[]);
  return { mode, setMode, saveData:shouldSaveData(mode,state), online:state!=="offline" };
}

export function NetworkPreferences({ value }: { value: ReturnType<typeof useNetworkPreferences> }) {
  const labelId = useId();
  const detailsId = useId();
  return <label className="setting-row">
    <span><strong id={labelId}>Data Saver</strong><small id={detailsId}>Uses smaller artwork, skips background requests and prefers audio at or below 128 kbps when available. Higher or unknown rates may still play when necessary.</small></span>
    <select value={value.mode} aria-labelledby={labelId} aria-describedby={detailsId}
      onChange={event=>value.setMode(parseDataSaverMode(event.currentTarget.value))}>
      <option value="auto">Automatic</option><option value="on">On</option><option value="off">Off</option>
    </select>
  </label>;
}
