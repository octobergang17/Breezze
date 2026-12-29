import { queries, rankRecordingSubstitutions, type MatchTarget } from '@/data/match/trackMatcher';
import { trackLog } from '@/playback/trackLog';
import { AddonAccessDenied, AddonNotFound, allowMissingManifest } from './client';
import { formatOf, isBetter, isLossless, qualityTier, statesNothingLossy, summary, unplayable, type StreamFormat } from './format';
import { declares, type AddonStream, type AddonTrack } from './models';
import { activeAddons, addonById, addonName, clientFor, ensureAddonsLoaded, lengthSlackSec, recordPolicy, useAddons, type AddonConfig } from './store';

/**
 * From a queued track to an addon's copy of it (SourceResolver.kt). The
 * desktop app plays it the way the phone's "Direct Source Stream" does: the
 * addons are asked first, and YouTube plays only when none has the recording.
 * With no audition after the first note, the phone's bar for a substitute
 * applies up front: matching title, lead artist and runtime, and
 * the stream's own length checked once it's loaded (engine.ts).
 */

/** An addon stream, ready for the player. */
export interface ResolvedAddonStream {
  url: string;
  expiresAt: number | null;
  transport: 'hls' | 'dash' | null;
  format: StreamFormat;
  /** The addon row's runtime, to catch a preview served under a full-length row. */
  durationSec: number | null;
  configId: string;
  sourceName: string;
  trackId: string;
  /** Not what was asked for (lossy when lossless was wanted): a floor, used if nothing better turns up. */
  belowRequest: boolean;
}

/** Search rows asked for per query (MATCH_CANDIDATES), rows opened per source (STREAM_ATTEMPTS). */
const MATCH_CANDIDATES = 15;
const STREAM_ATTEMPTS = 3;

// ── Track keys: an addon row in the queue ────────────────────────────────────

const PREFIX = 'src:';
const SEPARATOR = '::';

/** An addon row's id as it travels through the queue, in place of a YouTube video id (SourceRegistry.trackKey). */
export const trackKey = (configId: string, trackId: string) => `${PREFIX}${configId}${SEPARATOR}${trackId}`;

export function parseTrackKey(key: string): { configId: string; trackId: string } | null {
  if (!key.startsWith(PREFIX)) return null;
  const at = key.indexOf(SEPARATOR, PREFIX.length);
  if (at < 0) return null;
  return { configId: key.slice(PREFIX.length, at), trackId: key.slice(at + SEPARATOR.length) };
}

export const isAddonKey = (key: string) => key.startsWith(PREFIX);

/** Rows recently handed over, by key, with their recording metadata and grant. */
type SearchQuery = [query: string, title?: string, artist?: string];
const rows = new Map<string, { baseUrl: string; row: AddonTrack; query: SearchQuery }>();
function currentSource(source: AddonConfig): boolean {
  const current = addonById(source.id);
  return !!current?.enabled && current.baseUrl === source.baseUrl;
}

function remember(source: AddonConfig, row: AddonTrack, query: SearchQuery) {
  if (!currentSource(source)) return;
  if (rows.size > 256) rows.clear();
  rows.set(trackKey(source.id, row.id), { baseUrl: source.baseUrl, row, query });
}

// ── Opening a stream ───────────────────────────────────────────────────────────

/** A URL the player may open: http(s), and not the doubled origin some backends hand out. */
function malformed(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return true;
  if (parsed.username || parsed.password) return true;
  return url.indexOf(parsed.origin, parsed.origin.length) >= 0;
}

function expired(answer: Pick<AddonStream, 'expiresAt'>): boolean {
  return answer.expiresAt !== null && answer.expiresAt <= Date.now() / 1000;
}

/** Everything between a grant the addon returned and a URL the player may open (AddonSource.openable). */
function openable(source: AddonConfig, trackId: string, answer: AddonStream, row: AddonTrack | undefined, download: boolean): ResolvedAddonStream | null {
  if (!currentSource(source)) return null;
  const name = addonName(source);
  const { url } = answer;
  // Match Convx EclipseAddon. A denial in a 200 response has the same
  // priority as HTTP 403, even when a lower-ranked source answered first.
  if (answer.error || answer.isEncrypted) {
    throw new AddonAccessDenied('The provider refused the requested stream');
  }
  if (!url) {
    trackLog.w(`${name}: no stream for the requested recording`);
    return null;
  }
  if (malformed(url)) {
    trackLog.w(`${name}: malformed URL for ${trackId}; skipping it`);
    return null;
  }
  if (answer.reportedTrackIds.some((id) => id !== trackId)) {
    trackLog.w(`${name}: the stream grant identifies a different recording`);
    return null;
  }
  if (expired(answer)) {
    trackLog.w(`${name}: the stream grant has expired`);
    return null;
  }
  if (download && (row?.downloadsAllowed === false || answer.downloadsAllowed === false ||
      answer.transport || /\.(?:m3u8|mpd)$/i.test(new URL(url).pathname))) {
    return null;
  }
  const format = formatOf(answer, url);
  const refusal = unplayable(format);
  if (refusal) {
    trackLog.w(`${name}: answered with ${summary(format)}, but ${refusal}; passing`);
    return null;
  }
  return {
    url,
    expiresAt: answer.expiresAt,
    transport: answer.transport,
    format,
    durationSec: row?.durationSec ?? null,
    configId: source.id,
    sourceName: name,
    trackId,
    belowRequest: false,
  };
}

/** Resolve through the stream endpoint, or use the row grant from a declared public search-only addon. */
async function streamOf(
  source: AddonConfig,
  trackId: string,
  { stereoOnly = false, download = false, fresh = false, signal }: {
    stereoOnly?: boolean; download?: boolean; fresh?: boolean; signal?: AbortSignal;
  } = {},
): Promise<ResolvedAddonStream | null> {
  const name = addonName(source);
  const client = clientFor(source);
  const held = rows.get(trackKey(source.id, trackId));
  if (held && held.baseUrl !== source.baseUrl) return null;
  const manifest = await client.manifest({ fresh: download || fresh }).catch(allowMissingManifest);
  if (signal?.aborted || !currentSource(source)) return null;
  if (download && !manifest?.downloadsAllowed) return null;
  let row = held?.row;
  if (manifest && declares(manifest, 'search') && !declares(manifest, 'stream')) {
    if (manifest.requiresBitChordAuth) return null;
    if (held && (download || fresh || !held.row.stream || expired(held.row.stream))) {
      const [query, title, artist] = held.query;
      // Retain the query for retry, never the stale grant after a failed refresh.
      remember(source, { ...held.row, stream: null }, held.query);
      const found = await client.search(query, title, artist, { fresh: true }).catch((error: unknown) => {
        if (error instanceof AddonAccessDenied) throw error;
        return [];
      });
      if (signal?.aborted) return null;
      row = found.find((candidate) => candidate.id === trackId);
      if (row) remember(source, row, held.query);
    }
    if (!row?.stream) return null;
    // Reject this attempt, but keep the query for a later change of entitlement.
    const key = trackKey(source.id, trackId);
    if (held && (row.stream.error || row.stream.isEncrypted) && rows.get(key)?.row === row) {
      remember(source, { ...row, stream: null }, held.query);
    }
    return openable(source, trackId, row.stream, row, download);
  }
  let answer: AddonStream;
  try {
    answer = await client.stream(trackId, stereoOnly, { fresh: download || fresh });
  } catch (error) {
    if (error instanceof AddonAccessDenied) throw error;
    if (!(error instanceof AddonNotFound)) trackLog.w(`${name}: unable to open the requested stream`);
    return null;
  }
  return signal?.aborted ? null : openable(source, trackId, answer, row, download);
}

// ── Matching a queued track ──────────────────────────────────────────────────────

const candidate = (row: AddonTrack) => ({ title: row.title, artist: row.artist, durationSec: row.durationSec, album: row.album || null });

/**
 * Among corroborated recordings, prefer lossless and then hi-res. Immersive rows come last.
 */
function preferred(matches: AddonTrack[]): AddonTrack[] {
  const rank = (m: AddonTrack) => (m.isDolbyAtmos ? -1 : qualityTier(`${m.audioQuality} ${m.format}`) !== 'LOSSLESS' ? 0 : m.isHiRes ? 2 : 1);
  return [...matches].sort((a, b) => rank(b) - rank(a));
}

/** One addon's copy of [target], held to the direct-stream bar (SourceResolver.matchAndStream + streamBest). */
async function matchAndStream(
  source: AddonConfig, target: MatchTarget, signal?: AbortSignal, download = false,
): Promise<ResolvedAddonStream | null> {
  const client = clientFor(source);
  const name = addonName(source);
  // Refreshes the stored policy (auth, quality choices) from the cached manifest, as the phone does per request.
  void client.manifest().then((manifest) => {
    if (currentSource(source) && !signal?.aborted) recordPolicy(source.id, manifest);
  }, () => {});
  for (const query of queries(target)) {
    if (signal?.aborted || !currentSource(source)) return null;
    let found: AddonTrack[];
    try {
      found = await client.search(query, target.title, target.artist ?? '');
    } catch (error) {
      if (error instanceof AddonAccessDenied) throw error;
      trackLog.w(`${name}: search failed: ${describe(error)}`);
      return null;
    }
    if (signal?.aborted || !currentSource(source)) return null;
    const usable = found.filter((r) => r.id && r.title).slice(0, MATCH_CANDIDATES);
    usable.forEach((row) => remember(source, row, [query, target.title, target.artist ?? '']));
    const matches = rankRecordingSubstitutions(usable.map((row) => ({ ...candidate(row), row })), target, lengthSlackSec()).map((match) => match.row);
    if (!matches.length) continue;

    let floor: ResolvedAddonStream | null = null;
    for (const match of preferred(matches).slice(0, STREAM_ATTEMPTS)) {
      if (signal?.aborted || !currentSource(source)) return null;
      const stream = await streamOf(source, match.id, { download, signal });
      if (!stream) continue;
      const served = stream.format;
      if (isLossless(served) === true || statesNothingLossy(served)) {
        trackLog.d(`${name} matched '${match.title}' by '${match.artist}' (${match.durationSec ?? '?'}s) → ${summary(served)}`);
        return stream;
      }
      trackLog.d(`${name} offered ${summary(served)} for '${match.title}'; looking further`);
      if (!floor || isBetter(served, floor.format)) floor = { ...stream, belowRequest: true };
    }
    return floor;
  }
  return null;
}

/**
 * The addon copy of [target], or null when no enabled addon has it. Every
 * addon is asked at once; the first acceptable answer in list order wins, so
 * two addons cost the quicker one's time when the first has nothing.
 *
 * [exclude] leaves one addon out: a quality upgrade doesn't ask the addon
 * already serving the track the question it has answered (SourceResolver.upgradeFor's servedBy).
 */
export async function addonStreamFor(
  target: MatchTarget,
  signal?: AbortSignal,
  { exclude = null, download = false }: { exclude?: string | null; download?: boolean } = {},
): Promise<ResolvedAddonStream | null> {
  await ensureAddonsLoaded();
  if (signal?.aborted || !useAddons.getState().playFromAddons || !target.title.trim() || !target.artist?.trim() || !target.durationSec || target.isVideo) return null;
  const sources = activeAddons().filter((source) => source.id !== exclude);
  if (!sources.length) return null;
  // Keep BitChord's concurrent, priority-ordered lookup. A denial blocks lower
  // priorities, even if they answered first. A miss or outage can fall through.
  const lookup = new AbortController();
  const stop = () => lookup.abort();
  signal?.addEventListener('abort', stop, { once: true });
  const cancelled = new Promise<null>((resolve) => {
    lookup.signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const runs = sources.map((source) => matchAndStream(source, target, lookup.signal, download)
    .catch((error: unknown) => error instanceof AddonAccessDenied ? error : null));
  const valid = (stream: ResolvedAddonStream) =>
    !expired(stream) && sources.some((source) => source.id === stream.configId && currentSource(source));
  try {
    let best: ResolvedAddonStream | null = null;
    let denied: AddonAccessDenied | null = null;
    for (const run of runs) {
      const answer = await Promise.race([run, cancelled]);
      if (lookup.signal.aborted || !useAddons.getState().playFromAddons) return null;
      if (answer instanceof AddonAccessDenied) {
        denied = answer;
        break;
      }
      if (!answer || !valid(answer)) continue;
      if (!answer.belowRequest) return answer;
      if (!best || !valid(best) || isBetter(answer.format, best.format)) best = answer;
    }
    // A refusal from the highest-priority source is not an ordinary miss.
    // Preserve it for the caller so Direct Source Stream cannot silently
    // substitute YouTube or a lower-priority source.
    if (best && valid(best)) return best;
    if (denied) throw denied;
    return null;
  } finally {
    // Stop remaining candidate searches without cancelling calls shared with other consumers.
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/** The stream for an addon row the listener picked (a `src:` key), or null. */
export async function streamForKey(key: string, opts: { fresh?: boolean; download?: boolean; signal?: AbortSignal } = {}): Promise<ResolvedAddonStream | null> {
  await ensureAddonsLoaded();
  const parsed = parseTrackKey(key);
  const source = parsed && addonById(parsed.configId);
  if (opts.signal?.aborted || !parsed || !source?.enabled) return null;
  // A stereo row picked by hand stays stereo: no Atmos hint to swap it for the immersive sibling.
  const row = rows.get(key)?.row;
  return streamOf(source, parsed.trackId, { ...opts, stereoOnly: !row?.isDolbyAtmos }).catch((error: unknown) => {
    if (error instanceof AddonAccessDenied) return null;
    throw error;
  });
}

/** Rows for the Addons search: every enabled addon at once, each addon's rows in its own order. */
export async function searchAddons(query: string): Promise<{ key: string; row: AddonTrack; source: AddonConfig }[]> {
  await ensureAddonsLoaded();
  const sources = activeAddons();
  const answers = await Promise.all(
    sources.map((source) =>
      clientFor(source)
        .search(query)
        .then((found) => found.filter((r) => r.id && r.title).map((row) => ({ row, source })))
        .catch((error: unknown) => {
          trackLog.w(`${addonName(source)}: search failed: ${describe(error)}`);
          return [];
        }),
    ),
  );
  return answers.flat().map(({ row, source }) => {
    remember(source, row, [query]);
    return { key: trackKey(source.id, row.id), row, source };
  });
}

/**
 * The next track's first search, asked while this one plays: searches are kept
 * ten minutes, so the track starts on a stream lookup alone. Stream URLs aren't
 * fetched ahead: they expire, and a skipped track would waste the addon's work.
 */
export async function warmAddonSearch(target: MatchTarget): Promise<void> {
  await ensureAddonsLoaded();
  if (!useAddons.getState().playFromAddons) return;
  const query = queries(target)[0];
  if (!query) return;
  for (const source of activeAddons()) void clientFor(source).search(query, target.title, target.artist ?? '').catch(() => {});
}

/** Forgets completed lookups so an explicit retry asks the addons again. */
export function clearAddonLookups(): void {
  for (const source of activeAddons()) clientFor(source).clearCompletedTrackCalls();
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
