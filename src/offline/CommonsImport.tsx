import { searchCommonsDownloads, resolveCommonsDownload } from "../api/commons";
import { useEffect, useRef, useState } from "react";
import { MAX_LOCAL_FILE_BYTES } from "./offlineMedia";

interface Recording { id: string; title: string; url: string; mime: string; size: number }
export function CommonsImport({onImport, disabled}: {onImport: (file: File) => void; disabled: boolean}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Recording[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage("");
    try { await action(controller.signal); }
    catch { if (!controller.signal.aborted) setMessage("Commons could not complete the request. Try again."); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  async function search(signal: AbortSignal) {
    setRows([]);
    const matches=(await searchCommonsDownloads(query,signal)).filter(row=>row.size<=MAX_LOCAL_FILE_BYTES);
    if (signal.aborted) return;
    setRows(matches);
    if (!matches.length) setMessage("No supported CC0 audio among these results. Try another title.");
  }
  async function save(row: Recording, signal: AbortSignal) {
    const verified=await resolveCommonsDownload(row.id,signal);
    if(verified.size>MAX_LOCAL_FILE_BYTES)throw Error("Offline file too large.");
    const response = await fetch(verified.url, {signal, redirect:"error",credentials:"omit",referrerPolicy:"no-referrer"});
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader();
    const parts: ArrayBuffer[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > verified.size) { await reader.cancel(); throw Error(); }
      parts.push(new Uint8Array(chunk.value).buffer);
    }
    if (size !== verified.size) throw Error();
    if (!signal.aborted) await onImport(new File(parts, verified.title, {type:verified.mime}));
  }
  return <section aria-label="Wikimedia Commons recordings">
    <h3>Download CC0 recordings</h3>
    <form onSubmit={event => { event.preventDefault(); if(query.trim()) void run(search); }}>
      <input aria-label="Search Wikimedia Commons audio" value={query} maxLength={120}
        onChange={event => setQuery(event.target.value)} placeholder="Recording or composer"/>
      <button type="submit" disabled={busy || disabled || !query.trim()}>Search Commons</button>
    </form>
    {busy && <p role="status">Contacting Wikimedia Commons…</p>}
    {message && <p role="status">{message}</p>}
    {rows.map(row => <p key={row.url}>{row.title} <button type="button" disabled={busy || disabled}
      onClick={() => void run(signal => save(row,signal))}>Save offline</button></p>)}
  </section>;
}
