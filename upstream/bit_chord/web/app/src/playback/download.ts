import { create } from 'zustand';
import { proxied } from '@/addons/media';
import { addonStreamFor, isAddonKey, streamForKey, type ResolvedAddonStream } from '@/addons/resolve';
import { isLossless } from '@/addons/format';
import type { Track } from '@/data/music/types';
import { desktop } from '@/desktop';
import { trackLog } from '@/playback/trackLog';
import { toast } from '@/state/toast';

/** Selects an eligible copy from connected sources. */
export type DownloadQuality = 'auto' | 'lossless';

interface DownloadSettings {
  quality: DownloadQuality;
}

const PREFS_KEY = 'bitchord:downloads';

function loadSettings(): DownloadSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<DownloadSettings>;
    const quality = saved.quality === 'lossless' ? 'lossless' : 'auto';
    return { quality };
  } catch {
    return { quality: 'auto' };
  }
}

export const useDownloadSettings = create<DownloadSettings>()(() => loadSettings());

export function setDownloadSettings(change: Partial<DownloadSettings>): void {
  useDownloadSettings.setState(change);
  localStorage.setItem(PREFS_KEY, JSON.stringify(useDownloadSettings.getState()));
}

/** Tracks being saved, so a second click doesn't start a second copy. */
interface DownloadsState {
  active: Record<string, number>;
}

export const useDownloads = create<DownloadsState>()(() => ({ active: {} }));

const setProgress = (videoId: string, fraction: number | null) =>
  useDownloads.setState((s) => {
    const active = { ...s.active };
    if (fraction === null) delete active[videoId];
    else active[videoId] = fraction;
    return { active };
  });

const ADDON_FILE_LIMIT = 1024 * 1024 * 1024;

function extensionFor(mime: string | null, codec: string | null): string {
  switch (codec) {
    case 'flac':
      return 'flac';
    case 'alac':
    case 'aac':
    case 'he-aac':
    case 'm4a':
    case 'mp4':
      return 'm4a';
    case 'mp3':
      return 'mp3';
    case 'opus':
      return mime?.includes('ogg') ? 'opus' : 'webm';
    case 'wav':
      return 'wav';
  }
  if (!mime) return 'm4a';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('mpeg')) return 'mp3';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'opus';
  if (mime.includes('wav')) return 'wav';
  return 'm4a';
}

/** An addon's plain file (not HLS/DASH, which has no one file to save), read with progress. */
async function fetchAddonFile(stream: ResolvedAddonStream, onProgress: (f: number) => void) {
  if (stream.transport) return null;
  const response = await fetch(proxied(stream.url), { credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`addon file HTTP ${response.status}`);
  const mime = response.headers.get('content-type');
  if (response.status === 206 || /mpegurl|dash\+xml/i.test(mime ?? '')) {
    await response.body.cancel();
    throw new Error('The provider did not return a complete downloadable file');
  }
  const total = Number(response.headers.get('content-length')) || 0;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    read += value.byteLength;
    if (read > ADDON_FILE_LIMIT) throw new Error('the addon file is too large');
    if (total) onProgress(read / total);
  }
  const bytes = new Uint8Array(read);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return { bytes, ext: extensionFor(mime, stream.format.codec) };
}

async function addonCopy(track: Track, quality: DownloadQuality): Promise<ResolvedAddonStream | null> {
  if (isAddonKey(track.videoId)) return streamForKey(track.videoId, { download: true });
  const stream = await addonStreamFor({
    title: track.title,
    artist: track.artists.map((a) => a.name).join(', '),
    album: track.album?.name ?? null,
    durationSec: track.durationSec,
  }, undefined, { download: true });
  if (!stream || stream.transport) return null;
  return quality === 'lossless' && isLossless(stream.format) !== true ? null : stream;
}

async function save(name: string, ext: string, bytes: Uint8Array): Promise<void> {
  if (desktop?.downloads) {
    const path = await desktop.downloads.save(name, ext, bytes);
    if (!path) throw new Error('the app refused the file');
    toast(`Downloaded “${name}”`, { label: 'Show', run: () => void desktop!.downloads!.reveal(path) }, 5000);
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${ext}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(`Downloaded “${name}”`);
}

export async function downloadTrack(track: Track): Promise<void> {
  const id = track.videoId;
  if (id in useDownloads.getState().active) {
    toast('Already downloading');
    return;
  }
  const { quality } = useDownloadSettings.getState();
  const artists = track.artists.map((a) => a.name).join(', ');
  const name = artists ? `${artists} - ${track.title}` : track.title;
  setProgress(id, 0);
  toast(`Downloading “${track.title}”…`);
  try {
    const stream = await addonCopy(track, quality);
    if (!stream) {
      toast('Your connected sources haven’t granted a download for this recording');
      return;
    }
    trackLog.i(`download: from ${stream.sourceName}`, id);
    const file = await fetchAddonFile(stream, (fraction) => setProgress(id, fraction));
    if (!file) throw new Error('The provider did not return a downloadable file');
    await save(name, file.ext, file.bytes);
    trackLog.i(`download: saved ${(file.bytes.byteLength / 1048576).toFixed(1)} MB .${file.ext}`, id);
  } catch (error) {
    trackLog.e(`download failed: ${String(error)}`, id);
    toast('Couldn’t download this song');
  } finally {
    setProgress(id, null);
  }
}
