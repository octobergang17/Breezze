import {catalogDurationSeconds} from "./catalogDuration.ts";
import {normalizePlaybackRate,type PlaybackRate} from "./playbackRate.ts";
import { isCatalogTrackId } from "./providerTrackId.ts";
import { withRecordingIdentity,recordingIdForLegacy,sourceForRecording,type RecordingId } from "./recordingIdentity.ts";
/** Breezze local-first user metadata. No audio/video/catalog media is stored. */
import type { ListeningKind, ListeningSignal } from "./recommendations";
import { addRecapEntry, sanitizeRecapRows, recapDay, type RecapEntry } from "./recap.ts";
import { recapMetadata, recapPlaylist, type RecapMetadata, type RecapPlaylist } from "./recapMetadata.ts";
export interface LibraryTrack extends RecapMetadata {
  /** Legacy source key remains playable by existing clients. */
  id: string;
  /** Breezze-owned identity, dual-written and verified on import. */
  recordingId?: RecordingId;
  title: string;
  artist: string;
  artwork: string | null;
  duration?: string;
  recordingKind?: "song" | "video" | "episode";
}
export interface SavedAlbum {
  id: string; title: string; artist: string; artwork: string | null;
}
export interface PlaylistFolder { id:string; name:string; }
export interface LibraryPlaylist {
  description?: string;
  folderId?: string;
  id: string;
  name: string;
  trackIds: string[];
  /** Optional USER-UPLOADED image, compressed to <=256 KiB (not music media). */
  customCover?: string;
  createdAt: number;
}
export interface ActivityNotice {
  id: string;
  text: string;
  at: number;
  read: boolean;
}
export type Mood = "All" | "Energize" | "Workout" | "Relax" | "Focus" |
  "Commute" | "Feel Good" | "Sad" | "Romance" | "Sleep" | "Party";
export const MOODS: readonly Mood[] = ["All","Energize","Workout","Relax","Focus",
  "Commute","Feel Good","Sad","Romance","Sleep","Party"];
/** Genre SEARCH seeds, never preselected tracks or hardcoded charts. */
export const GENRES = ["Afrobeats","Bongo Flava","Amapiano","Hip-Hop","Pop",
  "R&B","Gospel","Jazz","Dancehall","Electronic","Classical","Rock"] as const;
export type Genre = typeof GENRES[number];
export interface UserPreferences {
  volume?: number;
  playbackRate?: PlaybackRate;
  repeatMode?: "off"|"all"|"one";
  crossfade?: boolean;
  crossfadeSeconds?: number;
  historyEnabled: boolean;
  ambientEffects: boolean;
  notificationsEnabled: boolean;
  reduceMotion: boolean;
}
export interface LocalProfile {
  id: string;
  name: string;
  avatar?: string;
  mood: Mood;
  interests: Genre[];
  onboarded: boolean;
  favorites: LibraryTrack[];
  history: LibraryTrack[];
  recap?: RecapEntry[];
  /** Profile-specific, bounded preference events (no media bytes). */
  signals: ListeningSignal[];
  /** Minimal metadata for user-curated playlists; not a music catalog. */
  savedTracks: LibraryTrack[];
  /** Pins are in-device metadata, never an imported Google playlist. */
  pinnedTrackIds: string[];
  albums: SavedAlbum[];
  playlists: LibraryPlaylist[];
  folders?: PlaylistFolder[];
  following: string[];
  notices: ActivityNotice[];
  preferences: UserPreferences;
}
export interface LocalLibrary {
  version: 2;
  activeId: string;
  profiles: LocalProfile[];
}
export const STORAGE_KEY = "breezze.v8.local-accounts";
const DEFAULT_SETTINGS: UserPreferences = Object.freeze({
  crossfade:true, historyEnabled: true, ambientEffects: true, notificationsEnabled: true,
  reduceMotion: false,
});
const max = (value: string, count: number): string => value.trim().slice(0, count);
const generateId = () =>
  globalThis.crypto?.randomUUID?.() || "breezze-" + Date.now() + "-" + Math.random().toString(36).slice(2);
export const validVideoId = (id: string) => isCatalogTrackId(id);

export function createProfile(name: string = "Guest", id: string = generateId()): LocalProfile {
  return { id, name: max(name, 40) || "Guest", mood: "All", interests: [], onboarded: false,
    favorites: [], history: [], recap: [], signals: [], savedTracks: [], pinnedTrackIds: [],
    albums: [], playlists: [], following: [], notices: [],
    preferences: { ...DEFAULT_SETTINGS } };
}
export function emptyLibrary(): LocalLibrary {
  const profile = createProfile("Guest");
  return { version: 2, activeId: profile.id, profiles: [profile] };
}
export function currentProfile(library: LocalLibrary): LocalProfile {
  return library.profiles.find(x => x.id === library.activeId) || library.profiles[0];
}
function updateActive(library: LocalLibrary, fn: (p: LocalProfile) => LocalProfile): LocalLibrary {
  return { ...library, profiles: library.profiles.map(p => p.id === library.activeId ? fn(p) : p) };
}
export function addLocalProfile(library: LocalLibrary, name: string): LocalLibrary {
  const trimmed = max(name, 40);
  if (!trimmed || library.profiles.length >= 5) return library;
  const profile = createProfile(trimmed);
  return { ...library, activeId: profile.id, profiles: [...library.profiles, profile] };
}
export function switchLocalProfile(library: LocalLibrary, id: string): LocalLibrary {
  return library.profiles.some(p => p.id === id) ? { ...library, activeId: id } : library;
}
export function removeLocalProfile(library: LocalLibrary, id: string): LocalLibrary {
  if (library.profiles.length === 1) return library;
  const profiles = library.profiles.filter(p => p.id !== id);
  return { ...library, profiles, activeId: library.activeId === id ? profiles[0].id : library.activeId };
}
export function completeOnboarding(library: LocalLibrary, mood: Mood): LocalLibrary {
  if (!MOODS.includes(mood)) return library;
  return updateActive(library, p => ({ ...p, mood, onboarded: true }));
}
export function restartOnboarding(library: LocalLibrary): LocalLibrary {
  return updateActive(library, profile => ({...profile, onboarded:false, mood:"All", interests:[]}));
}
export function setProfileName(library: LocalLibrary, name: string): LocalLibrary {
  const trimmed = max(name,40);
  return trimmed ? updateActive(library, profile => ({...profile, name:trimmed})) : library;
}
function validAvatar(value:unknown):value is string {
  return typeof value==="string"&&value.length<=120_000&&/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value);
}
export function setProfileAvatar(library:LocalLibrary,avatar:string|null):LocalLibrary {
  if(avatar!==null&&!validAvatar(avatar))return library;
  return updateActive(library,p=>{const {avatar:oldAvatar,...rest}=p;return avatar===null?rest:{...rest,avatar};});
}
export function setMood(library: LocalLibrary, mood: Mood): LocalLibrary {
  if (!MOODS.includes(mood)) return library;
  return updateActive(library, p => ({ ...p, mood }));
}
export function toggleInterest(library: LocalLibrary, genre: Genre): LocalLibrary {
  if (!GENRES.includes(genre)) return library;
  return updateActive(library, p => ({
    ...p,
    interests: p.interests.includes(genre)
      ? p.interests.filter(item=>item!==genre)
      : p.interests.length >= 4 ? p.interests : [...p.interests, genre],
  }));
}
export function setPreference(library: LocalLibrary, key: Exclude<keyof UserPreferences,"volume"|"repeatMode"|"playbackRate"|"crossfadeSeconds">, enabled: boolean): LocalLibrary {
  return updateActive(library, p => ({ ...p,
    preferences: { ...p.preferences, [key]: Boolean(enabled) },
    ...(key === "historyEnabled" && !enabled ? { history: [], signals: [], recap: [] } : {}),
  }));
}
export function normalizeCrossfadeSeconds(value:unknown):number {
  return typeof value==="number"&&Number.isInteger(value)&&value>=2&&value<=12?value:3;
}
export function setCrossfadeSeconds(library:LocalLibrary,value:number):LocalLibrary {
  if(normalizeCrossfadeSeconds(value)!==value||(currentProfile(library).preferences.crossfadeSeconds??3)===value)return library;
  return updateActive(library,p=>({...p,preferences:{...p.preferences,crossfadeSeconds:value}}));
}
export function setPlaybackVolume(library:LocalLibrary,value:number):LocalLibrary {
  if(!Number.isFinite(value))return library;
  const volume=Math.round(Math.max(0,Math.min(100,value)));
  if((currentProfile(library).preferences.volume??100)===volume)return library;
  return updateActive(library,p=>({...p,preferences:{...p.preferences,volume}}));
}
export function setPlaybackRate(library:LocalLibrary,value:number):LocalLibrary {
  const rate=normalizePlaybackRate(value);
  if(rate!==value||(currentProfile(library).preferences.playbackRate??1)===rate)return library;
  return updateActive(library,p=>({...p,preferences:{...p.preferences,playbackRate:rate}}));
}
export function setPlaybackRepeat(library:LocalLibrary,mode:"off"|"all"|"one"):LocalLibrary {
  if(!["off","all","one"].includes(mode)||(currentProfile(library).preferences.repeatMode??"off")===mode)return library;
  return updateActive(library,p=>({...p,preferences:{...p.preferences,repeatMode:mode}}));
}
const allowedTrack = (track: LibraryTrack): boolean =>
  !!track && validVideoId(track.id) && typeof track.title === "string" &&
  !!track.title.trim() && typeof track.artist === "string";
/** Project only supported display metadata; never persist arbitrary provider fields. */
function libraryTrack(track:LibraryTrack):LibraryTrack {
  let artwork:string|null=null;
  if(typeof track.artwork==="string"&&track.artwork.length<=2000){
    try{const url=new URL(track.artwork);if(url.protocol==="https:"&&!url.username&&!url.password)artwork=url.href;}catch{/* invalid artwork */}
  }
  return withRecordingIdentity({id:track.id,title:max(track.title,300),artist:max(track.artist,300),artwork,
    ...(typeof track.duration==="string"&&catalogDurationSeconds(track.duration)!==undefined?{duration:track.duration}:{}),
    ...(["song","video","episode"].includes(track.recordingKind??"")?{recordingKind:track.recordingKind}:{}),
    ...recapMetadata(track)});
}
function notice(text: string): ActivityNotice {
  return { id: generateId(), text: max(text, 160), at: Date.now(), read: false };
}
export function toggleFavorite(library: LocalLibrary, track: LibraryTrack): LocalLibrary {
  if (!allowedTrack(track)) return library;
  return updateActive(library, p => {
    const isFavorite = p.favorites.some(t => t.id === track.id);
    return { ...p,
      favorites: isFavorite ? p.favorites.filter(t => t.id !== track.id)
        : [libraryTrack(track), ...p.favorites].slice(0, 400),
      notices: isFavorite || !p.preferences.notificationsEnabled ? p.notices :
        [notice("Added " + track.title + " to Liked Songs"), ...p.notices].slice(0, 100) };
  });
}
function normalizeAlbum(album: SavedAlbum): SavedAlbum[] {
  if (!album || typeof album.id !== "string" || !/^[A-Za-z0-9_-]{4,160}$/.test(album.id) ||
      typeof album.title !== "string" || !album.title.trim()) return [];
  return [{id:album.id, title:max(album.title,200), artist:typeof album.artist==="string" ? max(album.artist,200) : "",
    artwork:typeof album.artwork==="string" && /^https?:\/\//i.test(album.artwork) ? album.artwork : null}];
}
export function toggleSavedAlbum(library: LocalLibrary, album: SavedAlbum): LocalLibrary {
  const [item] = normalizeAlbum(album);
  if (!item) return library;
  return updateActive(library, profile => ({...profile,
    albums:profile.albums.some(existing=>existing.id===item.id)
      ? profile.albums.filter(existing=>existing.id!==item.id) : [item,...profile.albums].slice(0,400)}));
}
const SIGNAL_TYPES: readonly ListeningKind[] = [
  "like", "skip", "replay", "complete", "add_to_playlist",
];
const MAX_SIGNALS = 300;
const SIGNAL_TTL_MS = 12 * 7 * 24 * 60 * 60 * 1000;

/** Record only metadata in the ACTIVE local profile, respecting history opt-out. */
export function recordListeningSignal(
  library: LocalLibrary, videoId: string, kind: ListeningKind,
  at: number = Date.now(),
): LocalLibrary {
  if (!validVideoId(videoId) || !SIGNAL_TYPES.includes(kind) ||
      !Number.isFinite(at) || at < 0 || at > Date.now() + 60_000) return library;
  return updateActive(library, p => {
    if (!p.preferences.historyEnabled) return p;
    return { ...p, signals: [
      ...p.signals.filter(e => Number.isFinite(e.timestampMs) &&
        e.timestampMs <= at && at - e.timestampMs <= SIGNAL_TTL_MS),
      { videoId, kind, timestampMs: at },
    ].slice(-MAX_SIGNALS) };
  });
}

/** Toggle a true local Speed Dial pin; persist the track metadata for display. */
export function toggleSpeedDialPin(library: LocalLibrary, track: LibraryTrack): LocalLibrary {
  if (!allowedTrack(track)) return library;
  return updateActive(library, p => {
    const exists = p.pinnedTrackIds.includes(track.id);
    return {
      ...p,
      pinnedTrackIds: exists ? p.pinnedTrackIds.filter(id=>id!==track.id) :
        [track.id, ...p.pinnedTrackIds].slice(0, 27),
      savedTracks: exists ? p.savedTracks :
        [libraryTrack(track), ...p.savedTracks.filter(t=>t.id!==track.id)].slice(0, 1000),
    };
  });
}

export function recordPlay(library: LocalLibrary, track: LibraryTrack): LocalLibrary {
  if (!allowedTrack(track)) return library;
  return updateActive(library, p => !p.preferences.historyEnabled ? p : {
    ...p, history: [libraryTrack(track), ...p.history.filter(t => t.id !== track.id)].slice(0, 200),
  });
}
export function recordRecap(library: LocalLibrary, profileId: string, track: LibraryTrack,
  sample: { seconds: number; plays: number; firstAt: number; from?: number }, at: number,
  context: { playlist?: RecapPlaylist; mode?: "audio" | "video" } = {}): LocalLibrary {
  if (library.activeId !== profileId || !allowedTrack(track) || !Number.isFinite(at) ||
    !Number.isFinite(sample.firstAt) || sample.firstAt <= 0 || sample.firstAt > at ||
    !Number.isFinite(sample.seconds) || sample.seconds <= 0 || sample.seconds > 30 ||
    !Number.isInteger(sample.plays) || sample.plays < 0 || sample.plays > 1) return library;
  const metadata: LibraryTrack = libraryTrack(track);
  const start = Math.max(at - sample.seconds * 1000, sample.from || 0);
  const midnight = new Date(at); midnight.setHours(0, 0, 0, 0);
  const before = start < midnight.getTime() ? Math.min(sample.seconds, (midnight.getTime() - start) / 1000) : 0;
  return updateActive(library, p => {
    if (!p.preferences.historyEnabled) return p;
    let rows = p.recap || [];
    if (before > 0) rows = addRecapEntry(rows, { track: metadata, day: recapDay(start), seconds: before,
      // A sample ending exactly at midnight belongs wholly to the previous day.
      plays: before === sample.seconds ? sample.plays : 0,
      firstAt: sample.firstAt, lastAt: midnight.getTime() - 1,
      playlist: recapPlaylist(context.playlist), mode: context.mode });
    if (sample.seconds - before > 0) rows = addRecapEntry(rows, { track: metadata, day: recapDay(at),
      seconds: sample.seconds - before, plays: sample.plays, firstAt: Math.max(sample.firstAt, midnight.getTime()),
      lastAt: at, playlist: recapPlaylist(context.playlist), mode: context.mode });
    return { ...p, recap: rows };
  });
}
export function saveRecapPlaylist(library:LocalLibrary, year:number, tracks:LibraryTrack[]):LocalLibrary{
  const name="Breezze Recap "+year;
  const profile=currentProfile(library);
  const existing=profile.playlists.find(list=>list.name===name);
  if(!existing&&profile.playlists.length>=150)return library;
  let next=existing?library:createPlaylist(library,name);
  const list=existing||currentProfile(next).playlists.at(-1);
  if(!list)return library;
  const valid = tracks.filter(allowedTrack).slice(0, 100).map(libraryTrack);
  next = updateActive(next, p => ({ ...p,
    playlists: p.playlists.map(item => item.id === list.id ? { ...item, trackIds: [...new Set(valid.map(t => t.id))] } : item),
    savedTracks: [...valid, ...p.savedTracks.filter(t => !valid.some(v => v.id === t.id))].slice(0, 1000),
  }));
  return next;
}
export function saveHomeMix(library: LocalLibrary, mixId: string, title: string, tracks: LibraryTrack[]): LocalLibrary {
  const id = "breezze-mix-" + mixId;
  const valid = tracks.filter(allowedTrack).slice(0, 100).map(libraryTrack);
  if (!valid.length) return library;
  return updateActive(library, profile => {
    if (profile.playlists.length >= 150 || profile.playlists.some(list => list.id === id)) return profile;
    const ids = new Set(valid.map(track => track.id));
    return { ...profile, playlists: [...profile.playlists, {
      id, name: title, trackIds: [...ids], createdAt: Date.now(),
    }], savedTracks: [...valid, ...profile.savedTracks.filter(track => !ids.has(track.id))].slice(0, 1000) };
  });
}
export function clearHistory(library: LocalLibrary): LocalLibrary {
  return updateActive(library, p => ({ ...p, history: [], signals: [], recap: [] }));
}
export function createPlaylist(library: LocalLibrary, name: string): LocalLibrary {
  const trimmed = max(name, 80);
  if (!trimmed || currentProfile(library).playlists.length >= 150) return library;
  return updateActive(library, p => ({
    ...p, playlists: [...p.playlists, {
      id: generateId(), name: trimmed, trackIds: [], createdAt: Date.now(),
    }].slice(0, 150),
    notices: p.preferences.notificationsEnabled ? [notice("Created playlist " + trimmed), ...p.notices].slice(0, 100) : p.notices,
  }));
}
/** Atomically import a metadata-only playlist without evicting existing saved tracks. */
export function importPortablePlaylist(library:LocalLibrary,name:string,tracks:readonly LibraryTrack[]):LocalLibrary {
  const profile=currentProfile(library),title=max(name,80);
  if(!title||profile.playlists.length>=150||tracks.length>1000)return library;
  const seen=new Set<string>();
  const valid=tracks.filter(t=>allowedTrack(t)&&!seen.has(t.id)&&(seen.add(t.id),true)).map(libraryTrack);
  if(!valid.length)return library;
  const existing=new Set(profile.savedTracks.map(t=>t.id));
  const added=valid.filter(t=>!existing.has(t.id));
  if(profile.savedTracks.length+added.length>1000)return library;
  return updateActive(library,p=>({...p,playlists:[...p.playlists,{
    id:generateId(),name:title,trackIds:valid.map(t=>t.id),createdAt:Date.now()
  }],savedTracks:[...p.savedTracks,...added]}));
}
export function createPlaylistFolder(library:LocalLibrary,name:string):LocalLibrary {
  const trimmed=max(name,80),folders=currentProfile(library).folders??[];
  if(!trimmed||folders.length>=50||folders.some(f=>f.name.toLocaleLowerCase()===trimmed.toLocaleLowerCase()))return library;
  return updateActive(library,p=>({...p,folders:[...folders,{id:generateId(),name:trimmed}]}));
}
export function renamePlaylistFolder(library:LocalLibrary,id:string,name:string):LocalLibrary {
  const trimmed=max(name,80),folders=currentProfile(library).folders??[];
  if(!trimmed||!folders.some(f=>f.id===id)||folders.some(f=>f.id!==id&&f.name.toLocaleLowerCase()===trimmed.toLocaleLowerCase()))return library;
  return updateActive(library,p=>({...p,folders:folders.map(f=>f.id===id?{...f,name:trimmed}:f)}));
}
export function movePlaylistToFolder(library:LocalLibrary,playlistId:string,folderId:string|null):LocalLibrary {
  const profile=currentProfile(library);
  if(!profile.playlists.some(p=>p.id===playlistId)||(folderId!==null&&!profile.folders?.some(f=>f.id===folderId)))return library;
  return updateActive(library,p=>({...p,playlists:p.playlists.map(list=>{
    if(list.id!==playlistId)return list;
    const {folderId:old,...rest}=list;
    return folderId===null?rest:{...rest,folderId};
  })}));
}
export function deletePlaylistFolder(library:LocalLibrary,id:string):LocalLibrary {
  const folders=currentProfile(library).folders??[];
  if(!folders.some(f=>f.id===id))return library;
  return updateActive(library,p=>{
    const remaining=folders.filter(f=>f.id!==id);
    const {folders:old,...rest}=p;
    return {...rest,...(remaining.length?{folders:remaining}:{}),playlists:p.playlists.map(list=>{
      if(list.folderId!==id)return list;
      const {folderId,...unfiled}=list;return unfiled;
    })};
  });
}
export function renamePlaylist(library: LocalLibrary, id: string, name: string): LocalLibrary {
  const trimmed = max(name, 80);
  if (!trimmed) return library;
  return updateActive(library, p => ({ ...p,
    playlists: p.playlists.map(x => x.id === id ? { ...x, name: trimmed } : x),
  }));
}
export function deletePlaylist(library: LocalLibrary, id: string): LocalLibrary {
  return updateActive(library, p => ({ ...p, playlists: p.playlists.filter(x => x.id !== id) }));
}
export function addPlaylistTrack(library: LocalLibrary, playlistId: string, track: LibraryTrack): LocalLibrary {
  if (!allowedTrack(track)) return library;
  const target=currentProfile(library).playlists.find(list=>list.id===playlistId);
  if(!target || target.trackIds.includes(track.id) || target.trackIds.length>=1000) return library;
  return updateActive(library, p => ({ ...p,
    playlists: p.playlists.map(list => list.id === playlistId &&
      !list.trackIds.includes(track.id) ? { ...list, trackIds: [...list.trackIds, track.id].slice(0, 1000) } : list),
    savedTracks: [libraryTrack(track), ...p.savedTracks.filter(t => t.id !== track.id)].slice(0, 1000),
  }));
}
export function setPlaylistDescription(library:LocalLibrary,playlistId:string,description:string):LocalLibrary {
  const target=currentProfile(library).playlists.find(list=>list.id===playlistId);
  if(!target)return library;
  const value=max(description,500);
  if((target.description??"")===value)return library;
  return updateActive(library,p=>({...p,playlists:p.playlists.map(list=>{
    if(list.id!==playlistId)return list;
    const {description:old,...rest}=list;
    return value?{...rest,description:value}:rest;
  })}));
}
export function reorderPlaylistTrack(library:LocalLibrary,playlistId:string,trackId:string,direction:-1|1):LocalLibrary {
  const target=currentProfile(library).playlists.find(list=>list.id===playlistId);
  if(!target||(direction!==-1&&direction!==1))return library;
  const from=target.trackIds.indexOf(trackId),to=from+direction;
  if(from<0||to<0||to>=target.trackIds.length)return library;
  const ids=[...target.trackIds];[ids[from],ids[to]]=[ids[to],ids[from]];
  return updateActive(library,p=>({...p,playlists:p.playlists.map(list=>list.id===playlistId?{...list,trackIds:ids}:list)}));
}
export function duplicatePlaylist(library:LocalLibrary,id:string):LocalLibrary {
  const profile=currentProfile(library),source=profile.playlists.find(list=>list.id===id);
  if(!source||profile.playlists.length>=150)return library;
  const name=max(source.name,73)+" (copy)";
  return updateActive(library,p=>({...p,playlists:[...p.playlists,{...source,id:generateId(),name,trackIds:[...source.trackIds],createdAt:Date.now()}]}));
}
export function removePlaylistTrack(library: LocalLibrary, playlistId: string, trackId: string): LocalLibrary {
  return updateActive(library, p => ({ ...p, playlists: p.playlists.map(x => x.id === playlistId ?
    { ...x, trackIds: x.trackIds.filter(id => id !== trackId) } : x) }));
}
export function setPlaylistCover(library: LocalLibrary, playlistId: string, dataUrl: string | null): LocalLibrary {
  if (dataUrl && (!/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(dataUrl) ||
    dataUrl.length > 360_000)) return library;
  return updateActive(library, p => ({ ...p,
    playlists: p.playlists.map(x => x.id === playlistId ?
      { ...x, customCover: dataUrl || undefined } : x),
  }));
}
export function followArtist(library: LocalLibrary, artist: string): LocalLibrary {
  const name = max(artist, 100);
  if (!name) return library;
  return updateActive(library, p => {
    if(!p.following.includes(name)&&p.following.length>=200)return p;
    const following = p.following.includes(name)
      ? p.following.filter(x => x !== name) : [...p.following, name];
    return { ...p, following,
      notices: p.following.includes(name) || !p.preferences.notificationsEnabled ? p.notices :
        [notice("Following " + name), ...p.notices].slice(0, 100) };
  });
}
export function markActivityRead(library: LocalLibrary, id?: string): LocalLibrary {
  return updateActive(library, p => ({ ...p,
    notices: p.notices.map(n => !id || n.id === id ? { ...n, read: true } : n),
  }));
}
export function clearActivity(library: LocalLibrary): LocalLibrary {
  return updateActive(library, p => ({ ...p, notices: [] }));
}
function sanitizeFolders(value:unknown):PlaylistFolder[]{
  if(!Array.isArray(value))return [];
  const result:PlaylistFolder[]=[],ids=new Set<string>(),names=new Set<string>();
  for(const item of value){
    if(!item||typeof item.id!=="string"||!item.id.trim()||item.id.length>160||typeof item.name!=="string")continue;
    const name=max(item.name,80),key=name.toLocaleLowerCase();
    if(!name||ids.has(item.id)||names.has(key))continue;
    result.push({id:item.id,name});ids.add(item.id);names.add(key);
    if(result.length>=50)break;
  }
  return result;
}
/** Preserve first valid identity, applying caps after duplicates are removed. */
function uniqueById<T extends {id:string}>(rows:readonly T[],limit:number):T[]{
  const seen=new Set<string>(),result:T[]=[];
  for(const row of rows){
    if(seen.has(row.id))continue;
    seen.add(row.id);result.push(row);
    if(result.length>=limit)break;
  }
  return result;
}
export function sanitizeLibrary(value: unknown): LocalLibrary {
  if (!value || typeof value !== "object") return emptyLibrary();
  const obj = value as Partial<LocalLibrary>;
  if (obj.version !== 2 || !Array.isArray(obj.profiles) || !obj.profiles.length) return emptyLibrary();
  const seenProfiles=new Set<string>();
  const profiles: LocalProfile[] = obj.profiles.slice(0, 5).filter((p): p is LocalProfile => {
    if(!p||typeof p.id!=="string"||!p.id.trim()||p.id.length>150||
      typeof p.name!=="string"||seenProfiles.has(p.id))return false;
    seenProfiles.add(p.id);return true;
  }).map(p => {
    const folders=sanitizeFolders(p.folders);
    return ({
    ...createProfile(p.name, p.id),
    ...(folders.length?{folders}:{}),
    ...(validAvatar(p.avatar)?{avatar:p.avatar}:{}),
    mood: MOODS.includes(p.mood) ? p.mood : "All",
    interests: Array.isArray(p.interests)
      ? [...new Set(p.interests.filter((genre): genre is Genre => GENRES.includes(genre as Genre)))].slice(0,4)
      : [],
    onboarded: p.onboarded === true,
    favorites: Array.isArray(p.favorites) ? uniqueById(p.favorites.filter(allowedTrack),400).map(libraryTrack) : [],
    history: p.preferences?.historyEnabled !== false && Array.isArray(p.history) ? uniqueById(p.history.filter(allowedTrack),200).map(libraryTrack) : [],
    recap: p.preferences?.historyEnabled === false ? [] : sanitizeRecapRows(p.recap),
    signals: p.preferences?.historyEnabled !== false && Array.isArray(p.signals) ? p.signals.filter((e): e is ListeningSignal =>
      !!e && typeof e.videoId === "string" && validVideoId(e.videoId) &&
      SIGNAL_TYPES.includes(e.kind) && Number.isFinite(e.timestampMs) &&
      e.timestampMs > 0 && e.timestampMs <= Date.now()
      && Date.now() - e.timestampMs <= SIGNAL_TTL_MS).slice(-MAX_SIGNALS) : [],
    albums: Array.isArray(p.albums) ? uniqueById(p.albums.flatMap(normalizeAlbum),400) : [],
    savedTracks: Array.isArray(p.savedTracks) ? uniqueById(p.savedTracks.filter(allowedTrack),1000).map(libraryTrack) : [],
    pinnedTrackIds: Array.isArray(p.pinnedTrackIds) ?
      [...new Set(p.pinnedTrackIds.filter((id): id is string =>
        typeof id === "string" && validVideoId(id)))].slice(0,27) : [],
    playlists: Array.isArray(p.playlists) ? uniqueById(p.playlists.filter(x => x && typeof x.id === "string" && x.id.trim() && x.id.length<=160 &&
      typeof x.name === "string" && x.name.trim() && Array.isArray(x.trackIds)),150).map(x => ({
      id: x.id, name: max(x.name, 80),
      ...(typeof x.description==="string"&&max(x.description,500)?{description:max(x.description,500)}:{}),
      ...(folders.some(f=>f.id===x.folderId)?{folderId:x.folderId}:{}),
      trackIds: [...new Set(x.trackIds.filter((id: string) => typeof id === "string" && validVideoId(id)))].slice(0, 1000),
      customCover: typeof x.customCover === "string" && x.customCover.length <= 360000 &&
        /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(x.customCover) ? x.customCover : undefined,
      createdAt: Number.isFinite(x.createdAt) ? x.createdAt : Date.now(),
    })) : [],
    following: Array.isArray(p.following) ? p.following.filter(x => typeof x === "string").slice(0, 200) : [],
    notices: Array.isArray(p.notices) ? p.notices.filter(x => x && typeof x.id === "string" &&
      typeof x.text === "string").slice(0, 100).map(x => ({
      id: x.id, text: max(x.text, 160), read: x.read === true,
      at: Number.isFinite(x.at) ? x.at : Date.now(),
    })) : [],
    preferences: {
      ...(typeof p.preferences?.volume==="number"&&Number.isFinite(p.preferences.volume)?{volume:Math.round(Math.max(0,Math.min(100,p.preferences.volume)))}:{}),
      ...(["off","all","one"].includes(p.preferences?.repeatMode??"")?{repeatMode:p.preferences.repeatMode}:{}),
      ...(p.preferences?.playbackRate!==undefined&&normalizePlaybackRate(p.preferences.playbackRate)===p.preferences.playbackRate?{playbackRate:p.preferences.playbackRate}:{}),
      crossfade: p.preferences?.crossfade !== false,
      ...(p.preferences?.crossfadeSeconds!==undefined?{crossfadeSeconds:normalizeCrossfadeSeconds(p.preferences.crossfadeSeconds)}:{}),
      historyEnabled: p.preferences?.historyEnabled !== false,
      ambientEffects: p.preferences?.ambientEffects !== false,
      notificationsEnabled: p.preferences?.notificationsEnabled !== false,
      reduceMotion: p.preferences?.reduceMotion === true,
    },
  });});
  if (!profiles.length) return emptyLibrary();
  return { version: 2, activeId: profiles.some(p => p.id === obj.activeId) ? obj.activeId! : profiles[0].id,
    profiles };
}
export function loadLibrary(): LocalLibrary {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitizeLibrary(JSON.parse(raw));
    // Non-destructively migrate metadata from the previous Breezze V8 prototype.
    const oldFavorites = JSON.parse(localStorage.getItem("breezze.v8.favorites") || "[]");
    const oldHistory = JSON.parse(localStorage.getItem("breezze.v8.history") || "[]");
    const current = emptyLibrary();
    current.profiles[0].favorites = Array.isArray(oldFavorites) ? oldFavorites.filter(allowedTrack).slice(0, 400).map(libraryTrack) : [];
    current.profiles[0].history = Array.isArray(oldHistory) ? oldHistory.filter(allowedTrack).slice(0, 200).map(libraryTrack) : [];
    return current;
  } catch { return emptyLibrary(); }
}
export function saveLibrary(library: LocalLibrary): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(library)); return true;
  } catch { return false; }
}

/** Profile-scoped compatibility lookup, derived from currently retained records only.
 * Playlist keys need no duplicate persisted mapping: the seed identity is reversible.
 * Clearing history removes its references instead of leaving a shadow activity log. */
export function recordingReferences(profile:LocalProfile):ReadonlyMap<RecordingId,string>{
  const refs=new Map<RecordingId,string>();
  const add=(legacy:string)=>{const id=recordingIdForLegacy(legacy);if(id)refs.set(id,legacy);};
  for(const track of [...profile.favorites,...profile.history,...profile.savedTracks])add(track.id);
  for(const row of profile.recap??[])add(row.track.id);
  for(const signal of profile.signals)add(signal.videoId);
  for(const playlist of profile.playlists)for(const id of playlist.trackIds)add(id);
  for(const id of profile.pinnedTrackIds)add(id);
  return refs;
}
export function legacyRecordingInProfile(profile:LocalProfile,id:RecordingId):string|null{
  const source=sourceForRecording(id);
  if(!source)return null;
  return recordingReferences(profile).get(id)??null;
}
