import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { pauseForSleep, usePlayer } from '@/state/player';
import { listOfflineAudio, readOfflineMedia, removeOfflineAudio, saveOfflineMedia, localMediaKind, type OfflineRecord, type OfflineKind } from '@/playback/offlineLibrary';
import { settingsUi } from './settingsStyles';

function formatBytes(bytes: number): string {
  return bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(2) + ' GiB' : (bytes / 1024 ** 2).toFixed(2) + ' MiB';
}

export default function OfflineAudioPage() {
  const [rows, setRows] = useState<OfflineRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [active, setActive] = useState<{ id: string; url: string; name: string; kind: OfflineKind } | null>(null);
  const [storage, setStorage] = useState<StorageEstimate | null>(null);
  const media = useRef<HTMLMediaElement | null>(null);
  const busyRef = useRef(false);
  async function refresh() {
    setRows(await listOfflineAudio());
    if (navigator.storage?.estimate) setStorage(await navigator.storage.estimate().catch(() => null));
  }
  useEffect(() => { void refresh().catch(() => setMessage('Could not open browser storage.')); }, []);
  useEffect(() => {
    if (!active) return;
    const url = active.url;
    return () => URL.revokeObjectURL(url);
  }, [active]);
  useEffect(() => usePlayer.subscribe((state) => {
    if (['loading', 'playing', 'buffering'].includes(state.status)) media.current?.pause();
  }), []);
  async function run(task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    try { await task(); }
    catch (error) { setMessage(error instanceof DOMException && error.name === 'QuotaExceededError'
      ? 'Browser storage is full. Free space and try again.'
      : 'Could not complete the operation. Check file format and available browser storage.'); }
    finally {
      try { await refresh(); }
      catch { setMessage((previous) => [previous, 'Could not refresh browser storage.'].filter(Boolean).join(' ')); }
      finally { busyRef.current = false; setBusy(false); }
    }
  }
  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Offline media" back fallback="/settings/downloads" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <div className="p-4">
            <p>No fixed offline storage limit. Saved files use browser storage and may be reclaimed under storage pressure unless persistent storage is granted.</p>
            <p className={settingsUi.rowDetail}>{rows.length} tracks · {formatBytes(rows.reduce((sum, row) => sum + row.bytes, 0))} saved</p>
            {typeof storage?.quota === 'number' && typeof storage.usage === 'number' && <p className={settingsUi.rowDetail}>Estimated browser space available: {formatBytes(Math.max(0, storage.quota - storage.usage))}</p>}
            <label className="mt-4 block">
              <span>Import your media files</span>
              <input aria-label="Import your media files" type="file" accept="audio/*,video/*,.flac,.opus,.m4a,.aiff,.mp4,.m4v,.webm,.ogv,.mov" multiple disabled={busy} className="mt-2 block w-full"
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  if (files.length) void run(async () => {
                    let saved = 0;
                    let unsupported = 0;
                    let failed = 0;
                    let full = false;
                    for (const file of files) {
                      if (!localMediaKind(file)) { unsupported++; continue; }
                      try { await saveOfflineMedia(file); saved++; }
                      catch (error) {
                        failed++;
                        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
                          full = true;
                          break;
                        }
                      }
                    }
                    const remaining = files.length - saved - unsupported - failed;
                    setMessage([
                      `${saved} of ${files.length} files saved.`,
                      unsupported ? `${unsupported} unsupported.` : '',
                      failed ? `${failed} failed.` : '',
                      remaining ? `${remaining} not attempted.` : '',
                      full ? 'Browser storage is full. Free space and try again.' : '',
                    ].filter(Boolean).join(' '));
                  });
                }} />
            </label>
            {navigator.storage?.persist && <button type="button" disabled={busy} className={settingsUi.secondaryButton + ' mt-3'} onClick={() => void run(async () => {
              const granted = await navigator.storage.persist();
              setMessage(granted ? 'Persistent storage granted.' : 'Browser may reclaim saved media under storage pressure.');
            })}>Request persistent storage</button>}
          </div>
        </section>
        {message && <p role="status" className={settingsUi.footer}>{message}</p>}
        {active && <section className={settingsUi.group + ' mt-4 p-4'}>
          <p>{active.name}</p>
          {active.kind === 'video'
            ? <video key={active.id} ref={(node) => { media.current = node; }} src={active.url} controls autoPlay playsInline className="mt-2 w-full max-h-[60vh] bg-black" onPlay={pauseForSleep} aria-label="Offline video player" />
            : <audio key={active.id} ref={(node) => { media.current = node; }} src={active.url} controls autoPlay className="mt-2 w-full" onPlay={pauseForSleep} aria-label="Offline audio player" />}
        </section>}
        <section className={settingsUi.group + ' mt-4'}>
          {!rows.length && <p className="p-4 text-secondary">No offline media yet.</p>}
          {rows.map((row) => <div key={row.id} className={settingsUi.row + ' gap-2'}>
            <span className="min-w-0 flex-1 truncate">{row.name}</span><small className="text-secondary">{row.kind ?? 'audio'}</small>
            <button disabled={busy} type="button" className={settingsUi.secondaryButton} aria-label={`Play ${row.name}`} onClick={() => void run(async () => {
              const recording = await readOfflineMedia(row.id);
              if (!recording) throw new Error('Missing recording');
              pauseForSleep();
              setActive({ id: row.id, url: URL.createObjectURL(recording.file), name: row.name, kind: recording.kind });
            })}>Play</button>
            <button disabled={busy} type="button" className={settingsUi.secondaryButton} aria-label={`Remove ${row.name}`} onClick={() => {
              if (!window.confirm('Remove this offline copy? Your original file is untouched.')) return;
              void run(async () => { await removeOfflineAudio(row.id); if (active?.id === row.id) setActive(null); });
            }}>Remove</button>
          </div>)}
        </section>
      </div>
    </div>
  );
}
