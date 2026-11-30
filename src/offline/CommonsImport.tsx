import { useEffect, useRef, useState } from "react";
import { MAX_LOCAL_FILE_BYTES } from "./offlineMedia";

interface Recording { title: string; url: string; mime: string; size: number }
interface CommonsPage {
  title: string;
  imageinfo?: { url: string; mime: string; size: number; extmetadata?: { LicenseUrl?: { value: string } } }[];
}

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
    const params = new URLSearchParams({action:"query", generator:"search", gsrnamespace:"6",
      gsrsearch:query.trim() + " filetype:audio", gsrlimit:"50", prop:"imageinfo",
      iiprop:"url|mime|size|extmetadata", iiextmetadatafilter:"LicenseUrl", origin:"*", format:"json"});
    const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params, {signal});
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.error) throw Error();
    const pages = Object.values(data.query?.pages ?? {}) as CommonsPage[];
    const matches: Recording[] = [];
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info || !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(info.extmetadata?.LicenseUrl?.value ?? "")) continue;
      if (!/^https:\/\/upload\.wikimedia\.org\//.test(info.url) || !["audio/ogg","audio/mpeg","audio/flac","audio/wav"].includes(info.mime)) continue;
      if (!Number.isSafeInteger(info.size) || info.size <= 0 || info.size > MAX_LOCAL_FILE_BYTES) continue;
      matches.push({title:page.title.replace(/^File:/,""), url:info.url, mime:info.mime, size:info.size});
    }
    if (signal.aborted) return;
    setRows(matches);
    if (!matches.length) setMessage("No supported CC0 audio among these results. Try another title.");
  }
  async function save(row: Recording, signal: AbortSignal) {
    const response = await fetch(row.url, {signal, redirect:"error"});
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader();
    const parts: ArrayBuffer[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > row.size) { await reader.cancel(); throw Error(); }
      parts.push(new Uint8Array(chunk.value).buffer);
    }
    if (size !== row.size) throw Error();
    if (!signal.aborted) await onImport(new File(parts, row.title, {type:row.mime}));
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
