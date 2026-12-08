/** Runtime-checked models for the single-source Breezze discovery API. */
import { Capacitor } from "@capacitor/core";
import { resolveGatewayBase } from "../domain/backendEndpoint.ts";
import { createRequestCoalescer } from "../domain/requestCoalescer.ts";
import { GatewayHttpError } from "../domain/gatewayErrors.ts";
import { archiveIdentifier, isArchiveTrackId, isAddonTrackId } from "../domain/providerTrackId.ts";
import { recapMetadata, type RecapMetadata } from "../domain/recapMetadata.ts";
import {parseTimedLyrics,type LyricWord} from "../domain/richLyrics.ts";
export interface Track extends RecapMetadata {
  id: string;
  /** Only user-imported device files set this; provider IDs are unchanged. */
  source?: "local" | "internet_archive" | "wikimedia_commons" | "addon";
  recordingKind?: "song" | "video" | "episode";
  title: string;
  artist: string;
  artwork: string | null;
  duration?: string;
}
export interface Shelf { title: string; tracks: Track[]; videos?: Track[]; cards?: CatalogCard[] }
export interface MediaDescriptor { url: string; mimeType: string; bitrate: number }
export interface PublisherAudio extends MediaDescriptor {
  credit: string;
  sourceUrl: string;
  licenseUrl: string;
  sourceProvider?: "internet_archive" | "wikimedia_commons";
  expiresAt?: number;
}
export type Playback = {
  publisherAudio?: PublisherAudio;
  publisherAudioOptions?: PublisherAudio[];
  mode: string; status: string; videoId: string; embedUrl?: string;
  audio: MediaDescriptor | null; video: MediaDescriptor | null;
  audioOptions: MediaDescriptor[]; videoOptions: MediaDescriptor[];
  expiresInSeconds: number | null; streamVerified: boolean;
};
type RecordLike = Record<string, unknown>;

// Vite development has a working /api proxy. Native Capacitor and Tauri
// cannot silently use that local browser-only proxy in a packaged app.
function gatewayBase(): string {
  const native=Capacitor.isNativePlatform() ||
    (typeof window!=="undefined" && "__TAURI_INTERNALS__" in window);
  return resolveGatewayBase(import.meta.env?.VITE_BREEZZE_API_URL,native);
}
const idPattern = /^[A-Za-z0-9_-]{11}$/;
function object(value: unknown): RecordLike | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordLike : null;
}
function safeArtwork(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? value : null;
  } catch { return null; }
}
function firstArtwork(item: RecordLike): string | null {
  for (const field of ["thumbnails", "thumbnail"]) {
    const data = item[field];
    const list = Array.isArray(data) ? data : object(data)?.thumbnails;
    if (!Array.isArray(list)) continue;
    // Older responses omit dimensions and list their best thumbnail last.
    const ranked=[...list].reverse().sort((a,b)=>
      Number(object(b)?.width || 0)-Number(object(a)?.width || 0));
    for (const candidate of ranked) {
      const src = safeArtwork(object(candidate)?.url);
      if (src) return src;
    }
  }
  return null;
}
export function toTrack(value: unknown): Track | null {
  const item = object(value);
  if (!item || typeof item.videoId !== "string" || !idPattern.test(item.videoId)) return null;
  if (typeof item.title !== "string" || !item.title.trim()) return null;
  const artists = Array.isArray(item.artists) ? item.artists : [];
  const names = artists.map(a => object(a)?.name).filter((x): x is string => typeof x === "string" && !!x.trim());
  return {
    ...recapMetadata(item),
    id: item.videoId,
    recordingKind: item.videoType === "MUSIC_VIDEO_TYPE_PODCAST_EPISODE" ? "episode" :
      item.resultType === "video" || ["MUSIC_VIDEO_TYPE_OMV","MUSIC_VIDEO_TYPE_UGC"].includes(String(item.videoType)) ? "video" :
      item.resultType === "song" || item.videoType === "MUSIC_VIDEO_TYPE_ATV" ? "song" : undefined,
    title: item.title.trim(),
    artist: names.join(", ") || (typeof item.artist === "string" ? item.artist : "Unknown artist"),
    artwork: firstArtwork(item),
    duration: typeof item.duration === "string" ? item.duration : undefined,
  };
}
function tracksFrom(data: unknown, limit = 120): Track[] {
  const results: Track[] = [];
  const seen = new Set<string>();
  const visit = (input: unknown, depth: number) => {
    if (depth > 6 || results.length >= limit) return;
    const found = toTrack(input);
    if (found && !seen.has(found.id)) { results.push(found); seen.add(found.id); return; }
    if (Array.isArray(input)) for (const value of input.slice(0, 150)) visit(value, depth + 1);
    else {
      const obj = object(input);
      if (obj) for (const field of ["contents", "results", "tracks", "items", "songs", "videos", "new_releases", "albums", "playlists"]) {
        if (field in obj) visit(obj[field], depth + 1);
      }
    }
  };
  visit(data, 0);
  return results;
}
const pendingMetadata = createRequestCoalescer<unknown>();
// Only public metadata is eligible. Never share expiring media, quota health
// or account data. Include session identity and exact URL in the in-flight key.
const publicDiscoveryPath = /^\/v1\/(home|explore|search|suggestions|charts|moods|artist|artist-releases|album|playlist|queue|related|lyrics|radio)(?:[/?]|$)/;

async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  let apiBase: string;
  try { apiBase = gatewayBase(); }
  catch { throw new Error("Online music is unavailable in this build. Your offline library is available."); }
  signal?.throwIfAborted();
  const headers: Record<string,string> = { Accept: "application/json" };
  // Never send a session token to an arbitrary configured remote provider.
  if (apiBase === "/api" && import.meta.env?.PROD) {
    try {
      const {getCloudClient} = await import("../cloud/cloudLibrary.ts");
      const cloud = getCloudClient();
      if (cloud) {
        const {data} = await cloud.auth.getSession();
        if (data.session?.access_token) headers["X-Breezze-Session"] = data.session.access_token;
      }
    } catch {
      signal?.throwIfAborted();
      throw new Error("Couldn’t connect to music. Check your connection and try again.");
    }
  }
  signal?.throwIfAborted();
  const run = (upstream?: AbortSignal) => fetchGatewayJson(apiBase, path, headers, upstream);
  if (publicDiscoveryPath.test(path) || /^\/v1\/open-tracks\/search(?:[?]|$)/.test(path)) {
    return pendingMetadata(JSON.stringify([apiBase,path,headers["X-Breezze-Session"] ?? ""]),run,signal);
  }
  return run(signal);
}
async function fetchGatewayJson(apiBase:string,path:string,headers:Record<string,string>,
                                signal?:AbortSignal):Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const stop = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    let res: Response;
    try {
      res = await fetch(apiBase + path, {
        signal: controller.signal, credentials: apiBase === "/api" ? "same-origin" : "omit",
        headers,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (controller.signal.aborted)
        throw new Error("The music request timed out. Try again.");
      throw new Error("Couldn’t connect to music. Check your connection and try again.");
    }
    if (!res.ok) {
      // The error class determines a safe user-facing status. Never echo
      // arbitrary exception text or signed URLs from the gateway response.
      let code:unknown=null;
      if((res.headers.get("content-type")||"").includes("application/json")){
        try{
          const failure=await res.json() as {error?:unknown};
          code=failure && typeof failure==="object" ? failure.error : null;
        }catch{/* unknown error body; preserve safe status mapping */}
      }
      throw new GatewayHttpError(res.status,code);
    }
    const contentType = res.headers.get("content-type") || "";
    if (!/\b(?:application\/json|[a-z-]+\/[^;]+\+json)\b/i.test(contentType))
      throw new Error("Music couldn’t load. Please try again.");
    try { return await res.json(); }
    catch (error) {
      if (signal?.aborted) throw error;
      if (controller.signal.aborted) throw new Error("The music request timed out. Try again.");
      throw new Error("Music couldn’t load. Please try again.");
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
export interface GatewayReadiness {
  ready: boolean;
  source: "ytmusicapi" | "unknown";
  providerVerified: boolean;
  authentication: string | null;
  mediaStored: boolean;
}

/** Capacity-only readiness endpoint, not a promise of available music or
 * full-length playback. A saturated gateway responds 503 with Retry-After.
 */
export async function getGatewayReadiness(signal?: AbortSignal): Promise<GatewayReadiness> {
  const value = object(await getJson("/ready", signal));
  if (!value || value.ready !== true)
    throw new Error("Music is temporarily unavailable.");
  return {
    ready: true,
    source: value.source === "ytmusicapi" ? "ytmusicapi" : "unknown",
    providerVerified: value.providerVerified === true,
    authentication: typeof value.authentication === "string"
      ? value.authentication : null,
    mediaStored: value.mediaStored === true,
  };
}

/** Preserve artist/album/playlist entries in upstream Home shelves.
 * A browseId is not a playable video ID. Only safe provider category IDs are
 * exposed; unsupported/home promotional objects are simply omitted.
 */
export function extractHomeCatalogCards(raw: unknown): CatalogCard[] {
  const entries = Array.isArray(raw) ? raw : object(raw)?.contents;
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  return entries.slice(0,90).flatMap(value => {
    const item = object(value);
    if (!item) return [];
    const kind = [item.resultType,item.type,item.category]
      .find(v => typeof v === "string");
    const name = typeof kind === "string" ? kind.toLowerCase() : "";
    const browse = typeof item.browseId === "string" ? item.browseId : "";
    const playlist = typeof item.playlistId === "string" ? item.playlistId : "";
    const id = browse || playlist;
    if (!/^[A-Za-z0-9_-]{4,180}$/.test(id) || seen.has(id)) return [];
    let category: CatalogCategory | null = null;
    if (/artist/.test(name) || id.startsWith("UC")) category="artists";
    else if (/album|single/.test(name) || id.startsWith("MPREb")) category="albums";
    else if (/playlist|mix/.test(name) ||
      /^(?:VL)?(?:PL|OLAK5uy_|RD)/.test(id)) category="playlists";
    if (!category) return [];
    const title = typeof item.title === "string" ? item.title :
      typeof item.name === "string" ? item.name : "";
    if (!title.trim()) return [];
    const artists = Array.isArray(item.artists) ? item.artists
      .map(v=>object(v)?.name).filter((v):v is string=>typeof v==="string") : [];
    seen.add(id);
    return [{ id,title:title.trim(),subtitle:artists.join(", ")||category,
      category,artwork:firstArtwork(item),playable:false }];
  }).slice(0,45);
}

const isSong = (track: Track) => track.recordingKind!=="video" && track.recordingKind!=="episode";
export async function getHome(signal?: AbortSignal): Promise<Shelf[]> {
  // Retain all available upstream Home shelf types, up to gateway-supported 10.
  const data = await getJson("/v1/home?limit=10", signal);
  if (!Array.isArray(data)) return [];
  return data.map((value, i) => {
    const row = object(value);
    const title = typeof row?.title === "string" ? row.title : "For you " + (i + 1);
    const records = tracksFrom(row?.contents);
    return { title, tracks: records.filter(isSong),videos:records.filter(t=>t.recordingKind==="video"),
      cards:extractHomeCatalogCards(row?.contents) };
  }).filter(shelf => shelf.tracks.length > 0 || shelf.videos.length > 0 || shelf.cards.length > 0);
}
export interface ExploreFeed { tracks: Track[]; songs: Track[]; videos: Track[]; albums: CatalogCard[] }
/** Exact upstream get_explore fields: top_songs.items, trending.items, new_videos,
 * and new_releases albums (browseIds, NOT playable video IDs).
 */
export function extractExploreTracks(raw: unknown): Track[] {
  const data = object(raw);
  if (!data) return [];
  const topSongs = object(data.top_songs);
  const trending = object(data.trending);
  return tracksFrom([topSongs?.items, trending?.items, data.new_videos, data.top_episodes]);
}
export function extractExploreAlbums(raw: unknown): CatalogCard[] {
  const data = object(raw);
  const releases = data?.new_releases;
  if (!Array.isArray(releases)) return [];
  return releases.slice(0, 45).flatMap(value => {
    const item = object(value);
    if (!item || typeof item.browseId !== "string" ||
      !/^[A-Za-z0-9_-]{4,160}$/.test(item.browseId) ||
      typeof item.title !== "string") return [];
    const artists = Array.isArray(item.artists) ? item.artists
      .map(artist => object(artist)?.name)
      .filter((x): x is string => typeof x === "string" && !!x.trim()) : [];
    return [{ id:item.browseId, title:item.title, subtitle:artists.join(", ") || "Album",
      artwork:firstArtwork(item), category:"albums" as const, playable:false }];
  });
}
export async function getExploreFeed(signal?: AbortSignal): Promise<ExploreFeed> {
  const raw = await getJson("/v1/explore", signal);
  const data = object(raw);
  const trending=tracksFrom([object(data?.top_songs)?.items,object(data?.trending)?.items]);
  const videos=new Map([...tracksFrom(data?.new_videos),...trending.filter(t=>t.recordingKind==="video")].map(t=>[t.id,t]));
  return {tracks:extractExploreTracks(raw),songs:trending.filter(isSong),videos:[...videos.values()],albums:extractExploreAlbums(raw)};
}
export async function getExplore(signal?: AbortSignal): Promise<Track[]> {
  const raw = await getJson("/v1/explore", signal);
  return extractExploreTracks(raw);
}
const SEARCH_PAGE_SIZE = 12;
export interface SearchPage<T> { items: T[]; nextPage: number | null }
function readSearchPage(raw:unknown,page:number):SearchPage<unknown> {
  // Keep web clients compatible with an older gateway/fixtures during rollout.
  if (Array.isArray(raw)) return {items:page===1 ? raw : [],nextPage:null};
  const envelope=object(raw);
  if (envelope?.page!==page || !Array.isArray(envelope.results))
    return {items:[],nextPage:null};
  return {items:envelope.results.slice(0,SEARCH_PAGE_SIZE),
    nextPage:envelope.nextPage===page+1 ? page+1 : null};
}
function searchPath(query:string,page:number,filter?:CatalogCategory) {
  return "/v1/search?" + (filter ? "filter="+filter+"&" : "") +
    "q="+encodeURIComponent(query.trim())+"&page="+page+"&pageSize="+SEARCH_PAGE_SIZE;
}
export async function getSearchSuggestions(query:string,signal?:AbortSignal):Promise<string[]> {
  const text=query.trim();
  if (text.length<2 || text.length>120) return [];
  const raw=await getJson("/v1/suggestions?q="+encodeURIComponent(text),signal);
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x):x is string=>typeof x==="string"&&x.length<=120)
    .map(x=>x.trim()).filter(Boolean))].slice(0,8);
}
export async function searchSongsPage(query:string,page:number,signal?:AbortSignal):Promise<SearchPage<Track>> {
  if (!query.trim()) return {items:[],nextPage:null};
  const result=readSearchPage(await getJson(searchPath(query,page,"songs"),signal),page);
  return {...result,items:tracksFrom(result.items)};
}
/** Independently searchable, operator-approved masters. No stream URLs in search. */
export async function searchPublisherTracks(query:string,signal?:AbortSignal):Promise<Track[]> {
  const text=query.trim();
  if(!text||text.length>120)return [];
  const raw=object(await getJson("/v1/publisher-tracks/search?q="+encodeURIComponent(text),signal));
  if(raw?.catalog!=="publisher-authorized"||!Array.isArray(raw.recordings))throw new Error("Invalid publisher catalog response");
  return tracksFrom(raw.recordings,24);
}
export async function searchSongs(query: string, signal?: AbortSignal): Promise<Track[]> {
  if (!query.trim()) return [];
  return tracksFrom(await getJson("/v1/search?filter=songs&q=" + encodeURIComponent(query.trim()), signal));
}
export async function getQueue(id: string): Promise<Track[]> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  return tracksFrom(await getJson("/v1/queue/" + id));
}

/** YouTube Music's REAL radio queue for this recording via get_watch_playlist
 * (radio=True). These are metadata candidates, not stream/permission grants.
 */
export async function getSongRadio(id: string, signal?: AbortSignal): Promise<Track[]> {
  if (!idPattern.test(id)) throw new Error("Invalid radio source");
  const raw = object(await getJson("/v1/radio/" + id, signal));
  return tracksFrom(raw?.tracks, 100);
}
function safeMediaDescriptor(value: unknown, kind: "audio" | "video"): MediaDescriptor | null {
  const item = object(value);
  if (!item || typeof item.url !== "string" || typeof item.mimeType !== "string" ||
    !item.mimeType.startsWith(kind + "/")) return null;
  try {
    const url = new URL(item.url);
    const host = url.hostname.toLowerCase();
    const trusted = (host.endsWith(".googlevideo.com") && host !== ".googlevideo.com") ||
      (host.endsWith(".c.youtube.com") && host !== ".c.youtube.com");
    if (url.protocol !== "https:" || !trusted || url.username || url.password ||
        !["", "443"].includes(url.port) || url.hash || url.href.length > 8192) return null;
    return { url: item.url, mimeType: item.mimeType,
      bitrate: typeof item.bitrate === "number" ? item.bitrate : 0 };
  } catch { return null; }
}

/** Public YouTube playback is an official IFrame attempt, not a stream.
 * The track videoId already came from ytmusicapi discovery, so no redundant
 * gateway roundtrip or Google session is needed to construct the embed.
 * Only the live YouTube IFrame player's PLAYING/ERROR event verifies playback.
 */
function publicEmbedAttempt(id: string): Playback {
  return {
    videoId:id,mode:"embedded_video_attempt",
    status:"GUEST_PUBLIC_UNVERIFIED",
    embedUrl:"https://www.youtube.com/embed/"+id+"?enablejsapi=1",
    audio:null,video:null,audioOptions:[],videoOptions:[],
    expiresInSeconds:null,streamVerified:false,
  };
}
/** Guest playback remains usable for already-discovered tracks even when
 * the optional catalog API is slow, down or unavailable in a native build.
 * Experimental direct format descriptors still require a working backend.
 */
export async function getPlaybackOrGuest(id: string, signal?: AbortSignal): Promise<Playback> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  if (import.meta.env?.VITE_BREEZZE_PREFER_DIRECT_MEDIA === "1") {
    try {
      return await getPlayback(id, true, signal);
    } catch { signal?.throwIfAborted(); /* public iframe is independent */ }
  }
  return publicEmbedAttempt(id);
}

export async function getGuestPlayback(id: string): Promise<Playback> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  return parsePlayback(id, await getJson("/v1/playback/" + id + "?guest=1"));
}

export async function getPlayback(id: string, catalogOnly = false, signal?: AbortSignal): Promise<Playback> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  return parsePlayback(id, await getJson("/v1/playback/" + id + (catalogOnly ? "?catalog=1" : ""), signal));
}


/** Standalone open-license tracks from Internet Archive (no YT track matching). */
export async function searchOpenTracks(query: string, signal?: AbortSignal, publicDomainOnly = false): Promise<Track[]> {
  const text = query.trim();
  if (!text || text.length > 120) return [];
  const raw = await getJson("/v1/open-tracks/search?q=" + encodeURIComponent(text) + (publicDomainOnly ? "&rights=public-domain" : ""), signal);
  return parseOpenSearchTracks(raw);
}
export async function searchOpenTracksPage(query:string,page:number,signal?:AbortSignal,
                                           publicDomainOnly=false):Promise<SearchPage<Track>> {
  const text=query.trim();
  if (!text || text.length>120) return {items:[],nextPage:null};
  const path="/v1/open-tracks/search?q="+encodeURIComponent(text) +
    (publicDomainOnly ? "&rights=public-domain" : "")+"&page="+page+"&pageSize="+SEARCH_PAGE_SIZE;
  const result=readSearchPage(await getJson(path,signal),page);
  return {...result,items:parseOpenSearchTracks(result.items)};
}
function parseOpenSearchTracks(raw:unknown):Track[] {
  if (!Array.isArray(raw)) throw new Error("Invalid open music search response");
  const seen = new Set<string>();
  return raw.slice(0, 30).flatMap(value => {
    const item = object(value);
    if (!item || !isArchiveTrackId(item.id) || item.source !== "internet_archive" ||
        typeof item.title !== "string" || !item.title.trim() ||
        typeof item.artist !== "string" || !item.artist.trim() ||
        seen.has(item.id)) return [];
    seen.add(item.id);
    return [{ id:item.id, source:"internet_archive" as const,
      recordingKind:"song" as const, title:item.title.slice(0,200),
      artist:item.artist.slice(0,200), artwork:safeArtwork(item.artwork) }];
  });
}

/** BitChord-compatible catalog search; the operator controls the approved server. */
export async function addonConfigured(signal?:AbortSignal):Promise<boolean>{
  const status=object(await getJson("/v1/catalog-status",signal));
  return status?.addonConfigured===true;
}
export async function searchAddonTracks(query:string,signal?:AbortSignal):Promise<Track[]>{
  return (await searchAddonTracksPage(query,1,signal)).items;
}
export async function searchAddonTracksPage(query:string,number:number,signal?:AbortSignal):Promise<SearchPage<Track>>{
  const text=query.trim();
  if(!text||text.length>120)return {items:[],nextPage:null};
  const page=readSearchPage(await getJson("/v1/external-tracks/search?q="+encodeURIComponent(text)+"&page="+number+"&pageSize="+SEARCH_PAGE_SIZE,signal),number);
  const seen=new Set<string>();
  return {...page,items:page.items.flatMap(value=>{
    const item=object(value);
    if(!item||!isAddonTrackId(item.id)||item.source!=="addon"||seen.has(item.id)||
        typeof item.title!=="string"||!item.title.trim()||typeof item.artist!=="string"||!item.artist.trim())return [];
    seen.add(item.id);
    return [{id:item.id,source:"addon" as const,recordingKind:"song" as const,title:item.title.slice(0,200),
      artist:item.artist.slice(0,200),artwork:null,duration:typeof item.duration==="string"?item.duration:undefined}];
  })};
}
export async function getAddonPlayback(id:string,signal?:AbortSignal):Promise<Playback>{
  if(!isAddonTrackId(id))throw new Error("Invalid addon recording");
  const raw=object(await getJson("/v1/external-tracks/"+id,signal));
  if(raw?.provider!=="addon"||raw.videoId!==id||raw.mode!=="publisher_audio")
    throw new Error("Invalid addon playback");
  return parsePlayback(id,{mode:raw.mode,videoId:id,status:raw.status,publisherAudio:raw.publisherAudio,
    streamVerified:false});
}
/** Revalidate open license and file metadata at the moment Play is selected. */
export async function getOpenTrackPlayback(id: string, signal?: AbortSignal): Promise<Playback> {
  const identifier = archiveIdentifier(id);
  if (!identifier) throw new Error("Invalid open music track");
  return parsePlayback(id, await getJson("/v1/open-tracks/" + identifier, signal));
}

/** Request the lazy, no-credentials open-license fallback after primary audio fails. */
export async function getOpenAudioPlayback(id: string, signal?: AbortSignal): Promise<Playback> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  return parsePlayback(id, await getJson("/v1/playback/" + id + "?open-audio=1", signal));
}

function publisherHttps(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        url.hash || !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(url.hostname) ||
        /\.(localhost|local|internal|test|invalid)$/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}
function publisherAudio(value: unknown): PublisherAudio | undefined {
  const item = object(value);
  if (!item || typeof item.credit !== "string" || !item.credit.trim() || item.credit.length > 240 ||
      typeof item.mimeType !== "string" || !/^audio\/(mpeg|mp4|ogg|webm|flac|wav)$/.test(item.mimeType)) return;
  const url = publisherHttps(item.url);
  const sourceUrl = publisherHttps(item.sourceUrl);
  const licenseUrl = publisherHttps(item.licenseUrl);
  if (!url || !sourceUrl || !licenseUrl ||
      /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|googlevideo\.com)$/.test(new URL(url).hostname)) return;
  if(item.expiresAt!==undefined&&(typeof item.expiresAt!=="number"||!Number.isSafeInteger(item.expiresAt)||item.expiresAt<=Date.now()))return;
  return { url, mimeType:item.mimeType, bitrate:0, credit:item.credit.trim(), sourceUrl, licenseUrl,
    ...(typeof item.expiresAt==="number"?{expiresAt:item.expiresAt}:{}),
    ...(item.sourceProvider === "internet_archive" ? {sourceProvider:"internet_archive" as const} : {}) };
}

function parsePlayback(id: string, value: unknown): Playback {
  const raw = object(value);
  if (!raw || typeof raw.mode !== "string" || (raw.videoId !== undefined && raw.videoId !== id))
    throw new Error("Invalid playback response");
  return {
    mode: raw.mode,
    publisherAudio: raw.videoId === id ? publisherAudio(raw.publisherAudio) : undefined,
    publisherAudioOptions: raw.videoId === id && raw.mode === "publisher_audio" &&
      Array.isArray(raw.publisherAudioOptions) ? raw.publisherAudioOptions.slice(0, 3).flatMap(item => {
        const parsed = publisherAudio(item);
        return parsed ? [parsed] : [];
      }) : undefined,
    status: typeof raw.status === "string" ? raw.status : "UNKNOWN",
    videoId: id,
    embedUrl: typeof raw.embedUrl === "string" &&
      raw.embedUrl === "https://www.youtube.com/embed/" + id + "?enablejsapi=1" ? raw.embedUrl : undefined,
    audio: safeMediaDescriptor(raw.audio, "audio"),
    video: safeMediaDescriptor(raw.video, "video"),
    audioOptions: Array.isArray(raw.audioOptions) ? raw.audioOptions.slice(0, 8)
      .flatMap(item => { const parsed=safeMediaDescriptor(item, "audio"); return parsed ? [parsed] : []; }) : [],
    videoOptions: Array.isArray(raw.videoOptions) ? raw.videoOptions.slice(0, 6)
      .flatMap(item => { const parsed=safeMediaDescriptor(item, "video"); return parsed ? [parsed] : []; }) : [],
    expiresInSeconds: typeof raw.expiresInSeconds === "number" &&
      raw.expiresInSeconds > 0 ? raw.expiresInSeconds : null,
    streamVerified: raw.streamVerified === true,
  };
}


/** Metadata grouping for artist-first searches. No other provider is used. */
export type CatalogCategory = "songs" | "videos" | "artists" | "albums" | "playlists";
export interface CatalogCard {
  id: string;
  title: string;
  subtitle: string;
  artwork: string | null;
  category: CatalogCategory;
  playable: boolean;
}
export async function searchCatalog(
  query: string, category: CatalogCategory, signal?: AbortSignal,
): Promise<CatalogCard[]> {
  if (!query.trim()) return [];
  const data = await getJson("/v1/search?filter=" + category + "&q=" +
    encodeURIComponent(query.trim()), signal);
  return catalogSearchCards(data,category);
}
export async function searchCatalogPage(query:string,category:CatalogCategory,page:number,
                                         signal?:AbortSignal):Promise<SearchPage<CatalogCard>> {
  if (!query.trim()) return {items:[],nextPage:null};
  const result=readSearchPage(await getJson(searchPath(query,page,category),signal),page);
  return {...result,items:catalogSearchCards(result.items,category)};
}
/** An unfiltered lookup supplies tracks and artist cards in one upstream call. */
export async function searchTasteSeed(query:string,signal?:AbortSignal):Promise<{tracks:Track[];artists:CatalogCard[]}> {
  if (!query.trim()) return {tracks:[],artists:[]};
  const raw=await getJson("/v1/search?q="+encodeURIComponent(query.trim()),signal);
  const records=Array.isArray(raw) ? raw : [];
  return {
    tracks:tracksFrom(records).filter(isSong),
    artists:catalogSearchCards(records.filter(value=>{
      const row=object(value);
      return row?.resultType==="artist" || (!row?.videoId&&typeof row?.browseId==="string"&&row.browseId.startsWith("UC"));
    }),"artists"),
  };
}
function catalogSearchCards(data:unknown,category:CatalogCategory):CatalogCard[] {
  if (!Array.isArray(data)) return [];
  return data.slice(0, 60).flatMap(raw => {
    const item = object(raw);
    if (!item) return [];
    const videoId = typeof item.videoId === "string" && idPattern.test(item.videoId) ? item.videoId : "";
    const browseId = typeof item.browseId === "string" ? item.browseId : "";
    const playlistId = category === "playlists" && typeof item.playlistId === "string"
      ? item.playlistId : "";
    const id = videoId || browseId || playlistId;
    const title = typeof item.title === "string" ? item.title :
      typeof item.artist === "string" ? item.artist : "";
    if (!id || !title) return [];
    const artists = Array.isArray(item.artists) ? item.artists.map(a => object(a)?.name)
      .filter((x): x is string => typeof x === "string") : [];
    const subtitle = artists.join(", ") || (typeof item.type === "string" ? item.type : category);
    return [{
      id, title, subtitle, category, artwork: firstArtwork(item), playable: !!videoId,
    }];
  });
}
export interface QueueContext {
  tracks: Track[]; counterpart: Track | null;
  counterpartType: string | null; currentType: string | null;
  lyricsBrowseId: string | null; relatedBrowseId: string | null;
}
/** ytmusicapi get_watch_playlist may provide track.counterpart for audio/video IDs. */
export async function getQueueContext(id: string): Promise<QueueContext> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  const raw = object(await getJson("/v1/queue/" + id));
  const tracks = tracksFrom(raw);
  const items = Array.isArray(raw?.tracks) ? raw.tracks : [];
  const current = items.map(object).find(item => item?.videoId === id);
  const candidate = object(current?.counterpart) ?? object(raw?.counterpart);
  const fromProvider = candidate ? toTrack(candidate) : null;
  const currentTrack = current ? toTrack(current) : null;
  // ytmusicapi may return a paired video ID without repeating the title.
  // Reuse title/artist/artwork from the matching current track only.
  const counterpart = fromProvider ?? (
    candidate && currentTrack && typeof candidate.videoId === "string" &&
    idPattern.test(candidate.videoId) ? {
      ...currentTrack, id: candidate.videoId,
    } : null
  );
  const currentType = typeof current?.videoType === "string" ? current.videoType :
    typeof current?.resultType === "string" ? current.resultType : null;
  const counterpartType = typeof candidate?.videoType === "string" ? candidate.videoType :
    typeof candidate?.resultType === "string" ? candidate.resultType :
    typeof candidate?.type === "string" ? candidate.type : null;
  const safeBrowse = (input: unknown): string | null =>
    typeof input === "string" && /^[A-Za-z0-9_-]{4,160}$/.test(input) ? input : null;
  return { tracks, counterpart: counterpart?.id !== id ? counterpart : null,
    currentType, counterpartType, lyricsBrowseId: safeBrowse(raw?.lyrics),
    relatedBrowseId: safeBrowse(raw?.related) };
}
export type ArtistMoreKind = "songs" | "videos" | "albums" | "singles";
export interface ArtistDetail {
  id: string; title: string; artwork: string | null; tracks: Track[];
  videos: Track[]; albums: CatalogCard[]; singles: CatalogCard[];
  relatedArtists: CatalogCard[];
  availableMore: ArtistMoreKind[];
}
export interface ArtistMore {
  kind: ArtistMoreKind;
  tracks: Track[];
  cards: CatalogCard[];
}
function artistBrowseCards(value: unknown, category: "albums" | "artists",
  limit=35): CatalogCard[] {
  const section = object(value);
  const rows = Array.isArray(value) ? value : section?.results;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  return rows.slice(0, limit).flatMap(item => {
    const entry = object(item);
    if (!entry) return [];
    const id = typeof entry.browseId === "string" ? entry.browseId : "";
    const title = typeof entry.title === "string" ? entry.title :
      typeof entry.name === "string" ? entry.name : "";
    if (!/^[A-Za-z0-9_-]{4,160}$/.test(id) || !title.trim() || seen.has(id)) return [];
    seen.add(id);
    return [{id, title:title.trim(), category, subtitle:
      typeof entry.year === "string" ? entry.year :
      typeof entry.type === "string" ? entry.type : category,
      artwork:firstArtwork(entry), playable:false}];
  });
}
/** A single public artist browse response can power multiple actual detail
 * subsections; unsupported sections are omitted rather than fabricated.
 */
export async function getArtistDetail(id: string, signal?: AbortSignal): Promise<ArtistDetail> {
  if (!/^[A-Za-z0-9_-]{4,160}$/.test(id)) throw new Error("Invalid artist");
  const data = object(await getJson("/v1/artist/" + id, signal));
  const songs = object(data?.songs);
  const videos = object(data?.videos);
  const availableMore:ArtistMoreKind[]=[];
  for(const kind of ["songs","videos","albums","singles"] as ArtistMoreKind[]){
    const section=object(data?.[kind]);
    const browse=typeof section?.browseId==="string" ? section.browseId : "";
    const validBrowse=/^[A-Za-z0-9_-]{4,160}$/.test(browse);
    const hasAlbumsParams=typeof section?.params==="string" &&
      /^[A-Za-z0-9_=-]{4,512}$/.test(section.params);
    if(validBrowse && (kind==="songs"||kind==="videos"
       ? /^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$/.test(browse)
       : hasAlbumsParams)) availableMore.push(kind);
  }
  return {
    id, title: typeof data?.name === "string" ? data.name : "Artist",
    artwork: data ? firstArtwork(data) : null,
    tracks: tracksFrom(songs?.results ?? data?.songs ?? data?.topResults),
    videos: tracksFrom(videos?.results ?? data?.videos),
    albums: artistBrowseCards(data?.albums,"albums"),
    singles: artistBrowseCards(data?.singles,"albums"),
    relatedArtists: artistBrowseCards(data?.related,"artists"),
    availableMore,
  };
}
/** Each See all category uses actual browseId/params returned by the artist
 * response. No synthetic song or album identifiers are ever generated.
 */
export async function getArtistMore(
  artistId:string,kind:ArtistMoreKind,signal?:AbortSignal,
):Promise<ArtistMore>{
  if(!/^[A-Za-z0-9_-]{4,160}$/.test(artistId))
    throw new Error("Invalid artist");
  if(!(["songs","videos","albums","singles"] as string[]).includes(kind))
    throw new Error("Invalid artist release type");
  const data=object(await getJson("/v1/artist-releases/"+artistId+
    "?kind="+kind,signal));
  const results=Array.isArray(data?.results)?data.results:[];
  if(kind==="songs"||kind==="videos")
    return {kind,tracks:tracksFrom(results,100),cards:[]};
  return {kind,tracks:[],cards:artistBrowseCards(results,"albums",100)};
}

export interface ProviderPlaylistDetail {
  title:string; artwork:string|null; tracks:Track[]; creator:string;
}
/** Read public YouTube Music playlist tracks, never import private user data. */
export async function getProviderPlaylistDetail(id:string, signal?: AbortSignal):Promise<ProviderPlaylistDetail> {
  if (!/^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$/.test(id))
    throw new Error("This playlist is unavailable");
  const data = object(await getJson("/v1/playlist/"+encodeURIComponent(id), signal));
  return {
    title:typeof data?.title==="string" ? data.title : "Playlist",
    artwork:data ? firstArtwork(data) : null,
    creator:typeof data?.author==="string" ? data.author : "",
    tracks:tracksFrom(data?.tracks),
  };
}

export interface AlbumDetail { title: string; artwork: string | null; tracks: Track[] }
export async function getAlbumDetail(id: string, signal?: AbortSignal): Promise<AlbumDetail> {
  if (!/^[A-Za-z0-9_-]{4,160}$/.test(id)) throw new Error("Invalid album");
  const data = object(await getJson("/v1/album/" + id, signal));
  return { title: typeof data?.title === "string" ? data.title : "Album",
    artwork: data ? firstArtwork(data) : null, tracks: tracksFrom(data?.tracks).map(track => ({
      ...recapMetadata(data), ...track,
      album: { id, title: typeof data?.title === "string" ? data.title : "Album",
        ...(typeof data?.trackCount === "number" ? { trackCount: data.trackCount } : {}) },
    })) };
}

/** Chart and related-song discovery uses sigma67/ytmusicapi exclusively. */
export function extractChartPlaylistIds(raw: unknown): string[] {
  const data=object(raw);
  if (!data) return [];
  const seen=new Set<string>();
  const result:string[]=[];
  for (const name of ["daily","weekly","videos","genres","languages"]) {
    const group=data[name];
    if (!Array.isArray(group)) continue;
    for (const value of group) {
      const id=object(value)?.playlistId;
      if (typeof id !== "string" ||
        !/^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$/.test(id) ||
        seen.has(id)) continue;
      seen.add(id); result.push(id);
    }
  }
  return result;
}
export async function getCharts(country = "ZZ", signal?: AbortSignal): Promise<Track[]> {
  return (await getChartFeed(country,signal)).tracks;
}
export async function getChartFeed(country = "ZZ", signal?: AbortSignal): Promise<{tracks:Track[];artists:CatalogCard[]}> {
  if (!/^[A-Z]{2}$/.test(country)) throw new Error("Invalid charts region");
  // get_charts yields playlist IDs and artist browse IDs, not video IDs.
  // Resolve up to three public chart playlists through ytmusicapi.get_playlist.
  const raw=await getJson("/v1/charts?country=" + country, signal);
  const chart=object(raw);
  const videoPlaylists=new Set(Array.isArray(chart?.videos) ? chart.videos.map(entry=>object(entry)?.playlistId) : []);
  const rawArtists=chart?.artists;
  const artists=extractHomeCatalogCards(Array.isArray(rawArtists)?rawArtists:object(rawArtists)?.items)
    .filter(card=>card.category==="artists");
  for (const playlist of extractChartPlaylistIds(raw).slice(0,3)) {
    if (signal?.aborted) break;
    try {
      const content=await getJson("/v1/playlist/" + encodeURIComponent(playlist), signal);
      const tracks=tracksFrom(object(content)?.tracks).filter(t=>t.recordingKind!=="episode").map(t=>
        videoPlaylists.has(playlist) && !t.recordingKind ? {...t,recordingKind:"video" as const} : t);
      if (tracks.length) return {tracks,artists};
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return {tracks:[],artists};
}
export interface MusicMoodCategory {
  title: string;
  params: string;
  group: string;
}
const moodParamPattern = /^[A-Za-z0-9_-]{6,300}$/;
/** Exact get_mood_categories() groups and their provider-generated params. */
export function parseMoodCategories(value: unknown): MusicMoodCategory[] {
  const groups = object(value);
  if (!groups) return [];
  const unique = new Set<string>();
  const found: MusicMoodCategory[] = [];
  for (const [group, raw] of Object.entries(groups).slice(0, 30)) {
    if (!Array.isArray(raw) || group.length > 90) continue;
    for (const category of raw.slice(0, 60)) {
      const item = object(category);
      const title = typeof item?.title === "string" ? item.title.trim() : "";
      const params = typeof item?.params === "string" ? item.params : "";
      if (!title || title.length > 100 || !moodParamPattern.test(params) ||
          unique.has(params)) continue;
      unique.add(params);
      found.push({title, params, group});
      if (found.length >= 90) return found;
    }
  }
  return found;
}
export async function getMoodCategories(signal?: AbortSignal): Promise<MusicMoodCategory[]> {
  return parseMoodCategories(await getJson("/v1/moods", signal));
}
/** get_mood_playlists returns playlist cards, not shelves or playable songs.
 * Open a provider playlist to resolve its real song video IDs.
 */
export async function getMoodShelves(params: string, signal?: AbortSignal): Promise<Shelf[]> {
  if (!moodParamPattern.test(params)) throw new Error("Invalid mood category");
  const data = await getJson("/v1/moods/" + encodeURIComponent(params), signal);
  if (!Array.isArray(data)) return [];
  const validPlaylists = data.filter(value => {
    const item = object(value);
    const id = typeof item?.playlistId === "string" ? item.playlistId : "";
    return /^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$/.test(id);
  });
  const cards = extractHomeCatalogCards(validPlaylists)
    .filter(card => card.category === "playlists");
  return cards.length ? [{title: "Playlists", tracks: [], cards}] : [];
}
/** Backwards-compatible titles used by older home sections. */
export async function getMoods(signal?: AbortSignal): Promise<string[]> {
  const raw = object(await getJson("/v1/moods", signal));
  return raw ? Object.keys(raw).filter(x => x && x.length < 100).slice(0,30) : [];
}
export async function getRelated(browseId: string, signal?: AbortSignal): Promise<Shelf[]> {
  if (!/^[A-Za-z0-9_-]{4,160}$/.test(browseId)) throw new Error("Invalid related browse ID");
  const data = await getJson("/v1/related/" + encodeURIComponent(browseId), signal);
  if (!Array.isArray(data)) return [];
  return data.map((value, index) => {
    const item = object(value);
    return { title: typeof item?.title === "string" ? item.title : "Related " + (index + 1),
      tracks: tracksFrom(item?.contents) };
  }).filter(shelf => shelf.tracks.length > 0);
}

export interface LyricLine { text: string; startMs?: number; endMs?: number; words?: LyricWord[]; agent?: string; isBackground?: boolean }
export interface LyricSheet {
  lines: LyricLine[]; source: string | null; synchronized: boolean;
}
/** Explicit, exact-signature lookup against the independent LRCLIB adapter. */
export async function getAlternateLyrics(title:string,artist:string,duration:number,signal?:AbortSignal):Promise<LyricSheet|null> {
  const seconds=Math.round(duration);
  if(!title.trim()||!artist.trim()||title.length>200||artist.length>200||!Number.isFinite(seconds)||seconds<1||seconds>3600)return null;
  const query=new URLSearchParams({title,artist,duration:String(seconds)});
  const raw=object(await getJson("/v1/lyrics-lookup?"+query,signal));
  if(raw?.source!=="LRCLIB"||typeof raw.lyrics!=="string"||!raw.lyrics.trim())return null;
  const timed=raw.hasTimestamps===true?parseTimedLyrics(raw.lyrics):[];
  if(timed.length)return {lines:timed,source:"LRCLIB",synchronized:true};
  if(raw.hasTimestamps===true)return null;
  const lines=raw.lyrics.split(/\r?\n/).slice(0,400).map(text=>({text:text.slice(0,400)}));
  return {lines,source:"LRCLIB",synchronized:false};
}
/** Primary source-provided lyrics; no invented timings. */
export async function getLyrics(browseId: string, signal?: AbortSignal): Promise<LyricSheet | null> {
  if (!/^MPLYt[A-Za-z0-9_-]{3,150}$/.test(browseId)) return null;
  const raw = object(await getJson("/v1/lyrics/" + browseId, signal));
  if (!raw) return null;
  const source = typeof raw.source === "string" ? raw.source.slice(0,160) : null;
  if (typeof raw.lyrics === "string") {
    const timed=parseTimedLyrics(raw.lyrics);
    if(timed.length)return {lines:timed,source,synchronized:true};
    const lines = raw.lyrics.split(/\r?\n/).slice(0,400)
      .map(text => ({ text: text.slice(0,400) }));
    return { lines, source, synchronized: false };
  }
  if (!Array.isArray(raw.lyrics)) return null;
  const lines = raw.lyrics.slice(0,400).flatMap(value => {
    const item = object(value);
    if (!item || typeof item.text !== "string") return [];
    const start = item.start_time ?? item.startTime;
    const end = item.end_time ?? item.endTime;
    return [{ text: item.text.slice(0,400),
      ...(typeof start === "number" && Number.isFinite(start) && start >= 0 ?
        { startMs: start } : {}),
      ...(typeof end === "number" && Number.isFinite(end) && end >= 0 ?
        { endMs: end } : {}) }];
  });
  return { lines, source, synchronized: raw.hasTimestamps === true &&
    lines.some(line => line.startMs !== undefined) };
}
