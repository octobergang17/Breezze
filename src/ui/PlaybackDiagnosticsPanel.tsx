import { useState } from "react";
import type { DiagnosticProvider, PlaybackDiagnostics } from "../domain/playbackDiagnostics.ts";

const LABELS: Record<DiagnosticProvider,string> = {
  addon:"Connected music source",ytmusic:"YouTube Music",publisher:"Publisher audio",local:"Device file",
  internet_archive:"Internet Archive",wikimedia_commons:"Wikimedia Commons",unknown:"Other source",
};

export function PlaybackDiagnosticsPanel({diagnostics}: {diagnostics: PlaybackDiagnostics}) {
  const [snapshot,setSnapshot]=useState(()=>diagnostics.snapshot());
  return <section className="setting-group backend-diagnostics" aria-labelledby="playback-diagnostics-title">
    <div className="backend-diagnostics-heading">
      <h3 id="playback-diagnostics-title">Playback diagnostics</h3>
      <button type="button" className="action" onClick={()=>setSnapshot(diagnostics.snapshot())}>Refresh playback stats</button>
    </div>
    <p>Runtime: {snapshot.runtime}. This session only, never sent or saved. Starts are player events, not proof of audio output.</p>
    {snapshot.rows.length === 0
      ? <p>No playback measurements yet.</p>
      : <ul aria-label="Playback statistics by source">
        {snapshot.rows.map(row=><li key={row.provider}>
          <strong>{LABELS[row.provider]}</strong>
          <ul>
            <li>Player starts: {row.starts}</li>
            <li>Tap to start average: {row.averageTapToStartMs === null ? "Not measured" : `${row.averageTapToStartMs} ms (${row.tapSamples} starts)`}</li>
            <li>Buffering after start: {row.bufferCount} events, {(row.bufferTotalMs/1000).toFixed(1)} s measured</li>
            <li>Terminal failures: {row.failures.resolve} to resolve, {row.failures.media} player errors, {row.failures.blocked} blocked</li>
            <li>Automatic retries: {row.retryMediaErrors} player errors, {row.retryBlocks} blocked</li>
            <li>Recovery player starts: {row.recoveryStarts}</li>
            <li>Autoplay needed a tap: {row.autoplayInterventions}</li>
          </ul>
        </li>)}
      </ul>}
    <button type="button" className="action" disabled={snapshot.rows.length === 0}
      onClick={()=>{diagnostics.clear();setSnapshot(diagnostics.snapshot());}}>Clear playback stats</button>
  </section>;
}
