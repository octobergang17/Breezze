/**
 * The addon protocol's wire shapes (AddonModels.kt). An addon is an ordinary
 * HTTP server answering `/manifest.json`, `/search?q=` and `/stream/{id}` with
 * JSON; nothing of it ever runs here. Parsing is lenient, as on the phone: an
 * odd field costs that field, never the whole answer.
 */

// ── Lenient readers ─────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const optStr = (v: unknown): string | null => str(v) || null;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** A scalar as the string that would go in a query parameter (`320` stays `320`); null for null or a composite. */
export function queryValue(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() ? v : null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
}

/** A manifest switch however it was written: 1/0, true/false, either as a string. Null is "use the default". */
export function asFlag(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v !== 'string') return null;
  const t = v.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(t)) return true;
  if (['0', 'false', 'no', 'off'].includes(t)) return false;
  const n = Number(t);
  return t && Number.isFinite(n) ? n !== 0 : null;
}

// ── Manifest ─────────────────────────────────────────────────────────────────

export interface AddonSetting {
  key: string;
  defaultValue: string | null;
  options: { value: string; label: string }[];
}

export interface AddonQualityOption {
  value: string;
  label: string;
}

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  resources: string[];
  settings: AddonSetting[];
  /** `allowDownloads`; the provider explicitly allows saving media files. */
  downloadsAllowed: boolean;
  /** `bitchordAuth`: every request has to carry addon auth's token and proof. */
  requiresBitChordAuth: boolean;
}

export const QUALITY_KEY = 'quality';

export function parseManifest(raw: unknown): AddonManifest {
  const o = isObject(raw) ? raw : {};
  const settings = (Array.isArray(o.settings) ? o.settings : []).filter(isObject).map(
    (s): AddonSetting => ({
      key: str(s.key),
      defaultValue: queryValue(s.default),
      options: (Array.isArray(s.options) ? s.options : []).filter(isObject).flatMap((option) => {
        const value = queryValue(option.value);
        return value ? [{ value, label: queryValue(option.label) ?? value }] : [];
      }),
    }),
  );
  return {
    id: str(o.id),
    name: str(o.name),
    version: str(o.version),
    resources: strList(o.resources),
    settings,
    downloadsAllowed: asFlag(o.allowDownloads) === true,
    requiresBitChordAuth: asFlag(o.bitchordAuth) ?? false,
  };
}

export function declares(manifest: AddonManifest, resource: string): boolean {
  return manifest.resources.some((r) => r.toLowerCase() === resource.toLowerCase());
}

/** Only `search` is required, and only when the addon said what it does at all (AddonManifest.isPlayable). */
export function isPlayable(manifest: AddonManifest): boolean {
  return manifest.resources.length === 0 || declares(manifest, 'search');
}

export const displayNameOf = (manifest: AddonManifest) => manifest.name.trim() || manifest.id;

/** The renditions the listener can choose between, from a declared `quality` select; empty for fewer than two. */
export function qualityOptions(manifest: AddonManifest): AddonQualityOption[] {
  const options = manifest.settings.find((s) => s.key === QUALITY_KEY)?.options ?? [];
  const seen = new Set<string>();
  const distinct = options.filter((o) => !seen.has(o.value) && seen.add(o.value));
  return distinct.length > 1 ? distinct : [];
}

// ── Search ───────────────────────────────────────────────────────────────────

export interface AddonTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number | null;
  artwork: string | null;
  format: string;
  audioQuality: string;
  /** The grant a public search-only addon returned with this recording. */
  stream: AddonStream | null;
  downloadsAllowed: boolean | null;
  isDolbyAtmos: boolean;
  isHiRes: boolean;
}

/** How a row spells the hi-res tier: Tidal's `HI_RES_LOSSLESS`, `hires-96`, `24-bit`. */
const HI_RES_HINT = /hi[-_ ]?res|24[-_ ]?bit/i;
/** The spellings of an immersive mix, in any free-text field. */
const ATMOS_HINT = /atmos|dolby|eac3[_-]?joc|ec-?3/i;

export function parseSearch(raw: unknown): AddonTrack[] {
  const tracks = isObject(raw) && Array.isArray(raw.tracks) ? raw.tracks : [];
  return tracks.filter(isObject).map((t) => {
    const duration = num(t.duration);
    const audioQuality = str(t.audioQuality);
    const format = str(t.format);
    const modes = `${str(t.audioMode)} ${strList(t.audioModes).join(' ')}`;
    const streamURL = optStr(t.streamURL);
    return {
      id: str(t.id),
      title: str(t.title),
      artist: str(t.artist),
      album: str(t.album),
      durationSec: duration && duration > 0 ? Math.trunc(duration) : null,
      artwork: optStr(t.artworkURL) ?? optStr(t.albumArtworkURL),
      format,
      audioQuality,
      // A denial may omit the URL. Keep it on the matching row until selection.
      stream: streamURL || grantError(t.error) || isEncrypted(t.encrypted)
        ? parseStream({ ...t, url: streamURL }) : null,
      downloadsAllowed: asFlag(t.allowDownloads),
      isDolbyAtmos: t.atmos === true || ATMOS_HINT.test(`${audioQuality} ${modes} ${format}`),
      isHiRes: HI_RES_HINT.test(`${audioQuality} ${format}`),
    };
  });
}

// ── Stream ───────────────────────────────────────────────────────────────────

export interface AddonStream {
  url: string;
  /** Recording identifiers echoed by the provider, when present. */
  reportedTrackIds: string[];
  downloadsAllowed: boolean | null;
  /** The provider's grant deadline in Unix epoch seconds. */
  expiresAt: number | null;
  format: string;
  /** Every free-text quality field at once (quality, streamQuality, audioQuality, format). */
  qualityText: string;
  statedCodec: string | null;
  statedContainer: string | null;
  mimeType: string | null;
  /** `hls`, `dash`, or null for a file. */
  transport: 'hls' | 'dash' | null;
  isEncrypted: boolean;
  sampleRateHz: number | null;
  bits: number | null;
  kbps: number | null;
  isDolbyAtmos: boolean;
  /** Why there's no URL, when the addon said (`{"error": "…ARL required…"}`). */
  error: string | null;
}

const KBPS_LABEL = /(\d{2,4})\s*kbps/i;
const KHZ_LABEL = /([\d.]+)\s*kHz/i;
const BIT_DEPTH_LABEL = /(\d{1,2})\s*-?\s*bit/i;

function transportOf(o: Json): AddonStream['transport'] {
  for (const value of [o.manifest, o.mediaType, o.mimeType, o.format]) {
    switch (optStr(value)?.split(';')[0]?.trim().toLowerCase()) {
      case 'hls':
      case 'm3u8':
      case 'application/x-mpegurl':
      case 'application/vnd.apple.mpegurl':
        return 'hls';
      case 'dash':
      case 'mpd':
      case 'application/dash+xml':
        return 'dash';
    }
  }
  return null;
}

function isEncrypted(encrypted: unknown): boolean {
  return encrypted != null && encrypted !== false && encrypted !== 0 &&
    !(typeof encrypted === 'string' && ['', 'false', 'none', '0'].includes(encrypted.trim().toLowerCase()));
}

function grantError(value: unknown): string | null {
  if (value == null || value === false || value === 0) return null;
  if (typeof value === 'string') return value.trim() || null;
  return 'Provider refused the stream';
}

export function parseStream(raw: unknown): AddonStream {
  const o = isObject(raw) ? raw : {};
  const format = str(o.format);
  const qualityText = `${str(o.quality)} ${str(o.streamQuality)} ${str(o.audioQuality)} ${format}`;
  const statedCodec = (optStr(o.codec) ?? optStr(o.fileCodec))?.toLowerCase() ?? null;
  const rate = num(o.sampleRate);
  const labelKhz = Number(KHZ_LABEL.exec(qualityText)?.[1]);
  const depth = num(o.bitDepth);
  const labelBits = Number(BIT_DEPTH_LABEL.exec(qualityText)?.[1]);
  const bitrate = num(o.bitrate);
  const labelKbps = Number(KBPS_LABEL.exec(qualityText)?.[1]);
  const modes = `${str(o.audioMode)} ${strList(o.audioModes).join(' ')}`;

  return {
    url: str(o.url),
    reportedTrackIds: [optStr(o.trackId), isObject(o.track) ? optStr(o.track.id) : null].filter((id): id is string => id !== null),
    downloadsAllowed: asFlag(o.allowDownloads),
    expiresAt: num(o.expiresAt),
    format,
    qualityText,
    statedCodec,
    statedContainer: (optStr(o.container) ?? optStr(o.containerFormat))?.toLowerCase() ?? null,
    mimeType: optStr(o.mimeType),
    transport: transportOf(o),
    isEncrypted: isEncrypted(o.encrypted),
    // Some publishers state kHz where the field is specified in Hz.
    sampleRateHz: rate && rate > 0 ? Math.trunc(rate < 1000 ? rate * 1000 : rate) : labelKhz > 0 ? Math.trunc(labelKhz * 1000) : null,
    bits: depth && depth > 0 ? Math.trunc(depth) : labelBits >= 8 && labelBits <= 32 ? labelBits : null,
    // Bits per second or kbps, whichever the addon used: nothing played here exceeds 3000 kbps.
    kbps: bitrate && bitrate > 0 ? Math.trunc(bitrate > 3000 ? bitrate / 1000 : bitrate) : labelKbps > 0 ? labelKbps : null,
    isDolbyAtmos: ATMOS_HINT.test(`${qualityText} ${modes} ${statedCodec ?? ''}`),
    error: grantError(o.error),
  };
}
