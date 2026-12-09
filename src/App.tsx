import {PLAYBACK_RATES} from "./domain/playbackRate";
import {useListenTogether} from "./ui/useListenTogether";
import {ListenTogetherPanel} from "./ui/ListenTogetherPanel";
import {shareableTrack} from "./domain/listenTogether";
import { LoadingCards, LoadingDetail, LoadingRows, LoadingShelves } from "./ui/LoadingSkeleton";
import { PlayerPanel } from "./ui/PlayerPanel";
import { PlaybackTimebar } from "./ui/PlaybackTimebar";
import { SyncedLyrics } from "./ui/SyncedLyrics";
import { TrackActionsContext, TrackActionsButton } from "./ui/TrackActions";
import { canInsert } from "./domain/queueInsertion";
import {manualUpcoming,withManualQueue,insertManual,shuffleContext} from "./domain/manualQueue";
import { AvailabilityBadge, AvailabilityContext, confirmsFullRecording, type Availability } from "./ui/PlaybackAvailability";
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { iconUrl, type BreezzeIconName } from "./ui/icons";
import { rankRecommendations } from "./domain/recommendations";
import { ArtworkDataSaver, ArtworkImage } from "./ui/ArtworkImage";
import { NetworkPreferences, useNetworkPreferences } from "./ui/NetworkPreferences";
import { NetworkLibraryPanel } from "./ui/NetworkLibraryPanel";
import { ExploreMoodGrid } from "./ui/ExploreMoodGrid";
import { AmbientArtwork } from "./ui/AmbientArtwork";
import { PlaylistArtwork } from "./ui/PlaylistArtwork";
import {PlaylistImport,PlaylistExport} from "./ui/PlaylistPortability";
import { autoMixOrder, makeHomeMixes, quickPickTracks, speedDialTracks } from "./domain/homeCuration";
import { HomeMixRail, HomeQuickPicks, HomeSpeedDial } from "./ui/HomeSections";
import { FeaturedHero } from "./ui/FeaturedHero";
import { DesktopLibraryPanel } from "./ui/DesktopLibraryPanel";
import { MobileSamples } from "./ui/MobileSamples";
import { RecapMeter } from "./domain/recap";
import type { RecapPlaylist } from "./domain/recapMetadata";
import { DESKTOP_PAGES, MOBILE_PAGES, activeMobileNavigation, libraryViewLabel,
  type AppPage, type LibraryView } from "./domain/adaptiveNavigation";
import { desktopWorkspaceShortcut } from "./domain/desktopShortcuts";
import { LatestRequest } from "./domain/latestRequest";
import { moveInQueue, removeFromUpNext, cycleRepeat, nextQueueTrack, previousQueueTrack, previousAction, shuffleUpcoming, type RepeatMode } from "./domain/upNextQueue";

import { PlaybackDiagnostics } from "./domain/playbackDiagnostics";
import { PlaybackDiagnosticsPanel } from "./ui/PlaybackDiagnosticsPanel";
import { GatewayDiagnostics } from "./ui/GatewayDiagnostics";
import { OfflineLibraryPanel } from "./offline/OfflineLibraryPanel";
import { importLocalMedia, isOfflineMediaId, listLocalMedia, openLocalMedia,
  removeLocalMedia, removeProfileLocalMedia, type OfflineMediaEntry } from "./offline/offlineMedia";
import { selectPlatformShell } from "./domain/platformShell";
import { bindPlaybackCheckpointLifecycle, loadPlaybackCheckpoint, PlaybackCheckpointWriter } from "./domain/playbackResume";
import { advanceSession, idleSession } from "./domain/playbackPipeline";
import { isIndependentAudioRecording,isAddonTrackId,isCommonsTrackId } from "./domain/providerTrackId";
import { addonRefreshStage, nextPlaybackStage, type PlaybackProvider, type PlaybackStage, type SearchMusicProvider } from "./domain/musicProviderRouter";
import { musicProviders } from "./api/musicProviders";
import type {CommonsCursor} from "./api/commons";
import { OPEN_SEARCH_SOURCES, unifiedCatalogTracks, type OpenSearchSource } from "./domain/federatedSearch";
import { InAppPlaybackRecovery } from "./ui/InAppPlaybackRecovery";
import { connectedRecordingAlternatives,inAppVideoAlternatives,type RecoveryCard } from "./domain/inAppRecovery";
import { nextQueueCursor, resolveQueueCursor } from "./domain/queueCursor";
import { clampPlayerVolume } from "./domain/playerVolume";
import { bindMediaSessionActions, getMediaSession, updateMediaSessionMetadata,
  updateMediaSessionPosition, type MediaTransportControls } from "./domain/mediaSession";
import { nextCandidate, restoreQueue, preparedAudioFresh,
  audioQualityRequest, type TransportCandidate } from "./domain/playbackRecovery";
import { YouTubePlayer, warmYouTubePlayer, type YouTubePlayerHandle } from "./player/YouTubePlayer";
import { loadSpatialMode, saveSpatialMode, spatialAudioSupported } from "./player/spatialAudio";
import {EqualizerPreferences,useEqualizerPreferences} from "./ui/EqualizerPreferences";
import { AutoMixTransition } from "./player/autoMixTransition";
import { YTMusicStreamPlayer } from "./player/YTMusicStreamPlayer";
import { catalogDurationSeconds } from "./domain/catalogDuration";
import { type Shelf, type Track, type CatalogCard, type CatalogCategory,
  type QueueContext, type ArtistDetail, type AlbumDetail, type ProviderPlaylistDetail,
  type LyricSheet, type MusicMoodCategory, type ArtistMoreKind, type ArtistMore } from "./api/ytmusic";
import { addLocalProfile, addPlaylistTrack, clearActivity, clearHistory, completeOnboarding,
  createPlaylist, importPortablePlaylist, createPlaylistFolder, renamePlaylistFolder, movePlaylistToFolder, deletePlaylistFolder, currentProfile, deletePlaylist, followArtist, loadLibrary, markActivityRead,
  recordPlay, recordListeningSignal, recordRecap, saveHomeMix, saveRecapPlaylist, removeLocalProfile, removePlaylistTrack, setPlaylistDescription, reorderPlaylistTrack, duplicatePlaylist, renamePlaylist, saveLibrary,
  restartOnboarding, setProfileName, setProfileAvatar, setMood, setPlaylistCover, setPreference, setPlaybackVolume, setPlaybackRate, setPlaybackRepeat, setCrossfadeSeconds, normalizeCrossfadeSeconds, switchLocalProfile, toggleFavorite,
  toggleSpeedDialPin, toggleSavedAlbum,
  toggleInterest, GENRES, MOODS, type LocalLibrary, type Mood } from "./domain/localLibrary";

type Page = AppPage;
// Desktop workspace and mobile tab navigation deliberately have different
// information architecture; neither duplicates unimplemented features.
const DESKTOP_NAV = DESKTOP_PAGES;
const MOBILE_NAV = MOBILE_PAGES;
const MOBILE_BREAKPOINT = 920;
const SETTINGS_SECTIONS = [
  ["profile-edit","profile","Profile","Display name and profile photo"],
  ["profile-switch","account-switch","Local profiles","Create, switch or remove device profiles"],
  ["profile-preferences","sliders","Music preferences","Favorite genres and recommendations"],
  ["profile-playback","audio","Playback & appearance","Volume, repeat, AutoMix and artwork effects"],
  ["profile-privacy","lock","Privacy & activity","Listening history and notifications"],
  ["profile-cloud","globe","Cloud account","Sign in and manage library backups"],
  ["profile-network","wifi","Network","Data usage and connection preferences"],
  ["profile-listen-together","audio","Listen Together","Private listening rooms (local preview)"],
  ["profile-diagnostics","info","Diagnostics","Gateway and playback health"],
] as const;
type SettingsView = "overview"|typeof SETTINGS_SECTIONS[number][0];
function tauriDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
function initialMobileShell(): boolean {
  return selectPlatformShell(Capacitor.getPlatform(),tauriDesktop(),
    typeof window !== "undefined" ? window.innerWidth : 1280,
    typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches)==="mobile";
}

function Glyph({ name, cls = "" }: { name: BreezzeIconName; cls?: string }) {
  return <img className={"nav-symbol " + cls} src={iconUrl(name)} alt="" aria-hidden="true"/>;
}
function Cover({ track }: { track: Track }) {
  return track.artwork
    ? <ArtworkImage src={track.artwork} loading="lazy" sizes="(max-width:600px) 140px, 195px"/>
    : <span className="no-cover" aria-hidden="true"><img className="empty-mark"
      src="/brand/breezze-symbol-white.svg" alt=""/></span>;
}
const Recap = lazy(() => import("./ui/Recap").then(module => ({ default: module.Recap })));
const CloudAccountPanel = lazy(() => import("./cloud/CloudAccountPanel").then(module => ({ default: module.CloudAccountPanel })));

function TrackRow({ track, active, onPlay, onLike, liked, onCheck, checking, onPin, pinned }: {
  track: Track; active: boolean; onPlay: (track: Track) => void;
  onLike?: (track: Track) => void; liked?: boolean;
  onCheck?: (track: Track) => void; checking?: boolean;
  onPin?: (track:Track)=>void; pinned?: boolean;
}) {
  return <div className={"track-row" + (active ? " is-active" : "")}>
    <button type="button" className="track-main" onClick={() => onPlay(track)}
      ><span className="visually-hidden">Play </span>
      <span className="track-thumb"><Cover track={track}/></span>
      <span className="track-meta"><strong>{track.title}</strong><small>by {track.artist}</small><AvailabilityBadge id={track.id}/></span>
    </button>
    {onCheck && <button type="button" className="check-audio" disabled={checking}
      aria-label={`Check audio for ${track.title}`} onClick={()=>onCheck(track)}>{checking ? "Checking…" : "Check audio"}</button>}
    {onLike && <button type="button" className="icon-plain" onClick={() => onLike(track)}
      aria-pressed={liked??false} aria-label={liked ? "Remove from Liked Songs" : "Add to Liked Songs"}>
      <Glyph name={liked ? "heart-filled" : "heart"}/></button>}
    {onPin && <button type="button" className="icon-plain" onClick={()=>onPin(track)} aria-pressed={pinned??false} aria-label={(pinned?"Unpin ":"Pin ")+track.title+" to Speed Dial"}><Glyph name="pin"/></button>}
    {track.duration && <span className="duration">{track.duration}</span>}
    <TrackActionsButton track={track}/>
  </div>;
}
function TrackCards({ tracks, onPlay, activeId, onPin, pinned, railRef }: {
  railRef?: React.Ref<HTMLDivElement>;
  tracks: Track[];
  onPlay: (t: Track) => void; activeId?: string;
  onPin?: (t:Track)=>void; pinned?: ReadonlySet<string>;
}) {
  return <div ref={railRef} className="card-grid" role="list">
    {tracks.map(track => <article role="listitem" key={track.id}
      className={"music-card" + (activeId === track.id ? " selected" : "")}>
      <button type="button" className="music-card-main"
        onClick={() => onPlay(track)} ><span className="visually-hidden">Play </span>
        <span className="artwork"><Cover track={track}/></span>
        <span className="card-play-indicator" aria-hidden="true"><Glyph name="play"/></span>
        <strong title={track.title}>{track.title}</strong>
        <span className="music-card-artist" title={track.artist}>by {track.artist}</span>
        <AvailabilityBadge id={track.id}/>
      </button>
      <TrackActionsButton track={track} className="card-more-action"/>
      {onPin && <button type="button" className="card-pin-action"
        onClick={()=>onPin(track)} aria-pressed={pinned?.has(track.id)??false}
        aria-label={(pinned?.has(track.id)?"Unpin ":"Pin ")+track.title+" to Speed Dial"}>
        <Glyph name="pin"/>
      </button>}
    </article>)}
  </div>;
}
function Shelf({ title, subtitle, tracks, onPlay, activeId, onPin, pinned,
  cards, onCatalog }: {
  title: string; subtitle?: string; tracks: Track[]; onPlay: (track: Track) => void;
  activeId?: string; onPin?: (track:Track)=>void; pinned?: ReadonlySet<string>;
  cards?: CatalogCard[]; onCatalog?: (card: CatalogCard)=>void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const railId = useId();
  const [edges,setEdges] = useState({left:false,right:false});
  useEffect(()=>{
    const element=rail.current;
    if(!element) return;
    function measure() {
      const left=element!.scrollLeft>4;
      const right=element!.scrollWidth-element!.clientWidth-element!.scrollLeft>4;
      setEdges(old=>old.left===left&&old.right===right ? old : {left,right});
    }
    const resized=new ResizeObserver(measure);
    resized.observe(element);measure();
    element.addEventListener("scroll",measure,{passive:true});
    return ()=>{resized.disconnect();element.removeEventListener("scroll",measure);};
  },[tracks.length,cards?.length]);
  function scrollPage(direction:number) {
    const element=rail.current;
    if(element) element.scrollBy({left:direction*element.clientWidth*.9,behavior:"auto"});
  }
  if (!tracks.length && !cards?.length) return null;
  return <section className="shelf">
    <div className="shelf-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {(edges.left || edges.right)&&<div className="shelf-pager" role="group" aria-label={title+" navigation"}>
        <button type="button" aria-label={"Previous in "+title} aria-controls={railId} disabled={!edges.left}
          onClick={()=>scrollPage(-1)}><Glyph name="chevron-left"/></button>
        <button type="button" aria-label={"Next in "+title} aria-controls={railId} disabled={!edges.right}
          onClick={()=>scrollPage(1)}><Glyph name="chevron-right"/></button>
      </div>}
    </div>
    <div id={railId}>
    {!!tracks.length && <TrackCards railRef={rail} tracks={tracks} onPlay={onPlay} activeId={activeId}
      onPin={onPin} pinned={pinned}/>}
    {!!cards?.length && onCatalog && <div ref={tracks.length ? undefined : rail}
      className={"catalog-grid home-source-cards"+(!tracks.length?" catalog-rail":"")}>
      {cards.map(card=><button className="catalog-card" key={card.id} type="button"
        onClick={()=>onCatalog(card)}
        ><span className="visually-hidden">Open {card.category.slice(0,-1)} </span>
        <span className={"catalog-art"+(card.category==="artists"?" circular":"")}>
          {card.artwork?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
            <Glyph name={card.category==="artists"?"artists":card.category==="albums"?"albums":"playlists"}/>}
        </span><strong>{card.title}</strong><small>{card.subtitle}</small>
      </button>)}
    </div>}
    </div>
  </section>;
}
function appendDistinct<T extends {id:string}>(previous:T[],next:T[]):T[] {
  const seen=new Set(previous.map(item=>item.id));
  return [...previous,...next.filter(item=>{
    if(seen.has(item.id))return false;
    seen.add(item.id);return true;
  })];
}
function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(safe / 60) + ":" + String(safe % 60).padStart(2, "0");
}
function safeError(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to complete this request";
}
async function convertCustomCover(file: File, size=360, limit=350_000): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5_000_000)
    throw new Error("Use a JPG, PNG or WebP image under 5 MB.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Cannot read this image."));
      img.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is unavailable.");
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - side)/2, (image.naturalHeight - side)/2,
      side, side, 0, 0, size, size);
    const webp = canvas.toDataURL("image/webp", 0.82);
    const encoded = webp.startsWith("data:image/webp;")
      ? webp : canvas.toDataURL("image/jpeg", 0.72);
    if (encoded.length > limit) throw new Error("The image is too large for on-device storage.");
    return encoded;
  } finally { URL.revokeObjectURL(objectUrl); }
}

export function App() {
  const network = useNetworkPreferences();
  const [library, setLibrary] = useState<LocalLibrary>(loadLibrary);
  const profile = currentProfile(library);
  const equalizer=useEqualizerPreferences(profile.id);
  const [availability, setAvailability] = useState<Map<string, Availability>>(() => new Map());
  const [checkingAudio, setCheckingAudio] = useState<string | null>(null);
  const [checkMessage, setCheckMessage] = useState("");
  const audioProbe = useRef<AbortController | null>(null);
  useEffect(() => () => audioProbe.current?.abort(), []);

  function rememberAvailability(id: string, evidence: Availability) {
    setAvailability(previous => {
      const old = previous.get(id);
      const next = {...old, ...evidence};
      if (old?.audio === "full" && next.audio === "playing") next.audio = "full";
      if (evidence.audio === "source" && (old?.audio === "full" || old?.audio === "playing")) next.audio = old.audio;
      if (old && old.audio === next.audio && old.video === next.video) return previous;
      const updated = new Map(previous);
      updated.delete(id);
      updated.set(id, next);
      if (updated.size > 250) updated.delete(updated.keys().next().value!);
      return updated;
    });
  }

  function cancelAudioCheck() {
    audioProbe.current?.abort();
    audioProbe.current = null;
    setCheckingAudio(null);
    setCheckMessage("");
  }

  async function checkAudio(track: Track) {
    cancelAudioCheck();
    const controller = new AbortController();
    audioProbe.current = controller;
    setCheckingAudio(track.id);
    try {
      const result = await musicProviders.resolve({id:track.id, profileId:profile.id, mode:"audio",
        signal:controller.signal, canDecode:(kind,mime)=>!!document.createElement(kind).canPlayType(mime),
        quality:audioQualityRequest(network.saveData,network.preferLossless), codecConfidence:mime=>document.createElement("audio").canPlayType(mime)});
      if (controller.signal.aborted) return;
      const found = result.provider === "local" ? result.mode === "audio" : result.options.some(option=>option.mode === "audio");
      rememberAvailability(track.id, {audio:found ? "source" : "missing"});
      setCheckMessage(track.title + (found ? " has an audio source." : " has no compatible audio source right now."));
    } catch {
      if (!controller.signal.aborted) setCheckMessage("Couldn’t check " + track.title + ". Try again.");
    } finally {
      if (audioProbe.current === controller) { audioProbe.current = null; setCheckingAudio(null); }
    }
  }
  const [storageWarning, setStorageWarning] = useState(false);
  const [onboardName, setOnboardName] = useState("");
  const [emailReturn] = useState(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.has("access_token") && params.has("refresh_token")) return "session";
    if (params.has("error") && params.has("error_code")) return "error";
    return null;
  });
  const [page, setPage] = useState<Page>(emailReturn ? "profile" : "home");
  const [settingsView,setSettingsView]=useState<SettingsView>(emailReturn?"profile-cloud":"overview");
  const settingsFocus=useRef(false);
  const settingsTrigger=useRef<SettingsView>("overview");
  const [cloudSettingsVisited,setCloudSettingsVisited]=useState(Boolean(emailReturn));
  const settingsTitle=SETTINGS_SECTIONS.find(([id])=>id===settingsView)?.[2];
  useLayoutEffect(()=>{if(page!=="profile"||!settingsFocus.current)return;settingsFocus.current=false;
    const target=settingsView==="overview"?document.querySelector<HTMLElement>(`[data-settings-target="${settingsTrigger.current}"]`)??document.getElementById("settings-heading"):document.getElementById("settings-section-heading");
    target?.focus({preventScroll:true});document.getElementById("settings-top")?.scrollIntoView({block:"start",behavior:"auto"});
  },[page,settingsView]);
  function openSettingsView(view:SettingsView){if(view===settingsView)return;if(view!=="overview")settingsTrigger.current=view;settingsFocus.current=true;if(view==="profile-cloud")setCloudSettingsVisited(true);setSettingsView(view);}
  const showOnboarding = !profile.onboarded && !(emailReturn && page === "profile");
  const onboarding = useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=onboarding.current;
    if(!showOnboarding || !dialog || dialog.open) return;
    if(typeof dialog.showModal==="function"){dialog.showModal();return;}
    // iOS 15.0–15.3 WebViews predate the native modal dialog.
    dialog.setAttribute("open","");dialog.classList.add("legacy-dialog");
    const background=Array.from(dialog.parentElement?.children??[]).filter(node=>node!==dialog);
    const previousHidden=background.map(node=>node.getAttribute("aria-hidden"));
    background.forEach(node=>node.setAttribute("aria-hidden","true"));
    dialog.querySelector<HTMLElement>("input,button")?.focus();
    function trapFocus(event:KeyboardEvent){
      if(event.key!=="Tab" || !dialog) return;
      const controls=dialog.querySelectorAll<HTMLElement>("input,button:not(:disabled)");
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
    }
    dialog.addEventListener("keydown",trapFocus);
    return ()=>{dialog.removeEventListener("keydown",trapFocus);
      dialog.removeAttribute("open");dialog.classList.remove("legacy-dialog");
      background.forEach((node,i)=>{if(previousHidden[i]===null)node.removeAttribute("aria-hidden");
        else node.setAttribute("aria-hidden",previousHidden[i]!);});};
  },[profile.id,showOnboarding]);
  const [detailOrigin,setDetailOrigin] = useState<Page>("home");
  const detailLibraryOrigin = useRef<{view:LibraryView;playlist:string|null}>({view:"all",playlist:null});
  const onDetailPage = page==="artist" || page==="album" || page==="providerPlaylist";
  const navigationPage = onDetailPage ? detailOrigin : page;
  const [mobileShell,setMobileShell] = useState(initialMobileShell);
  const [libraryView,setLibraryView] = useState<LibraryView>("all");
  const [libraryFilter,setLibraryFilter]=useState("");
  const [librarySort,setLibrarySort]=useState<"default"|"title"|"artist">("default");
  const [offlineEntries,setOfflineEntries] = useState<OfflineMediaEntry[]>([]);
  const [offlineRevision,setOfflineRevision] = useState(0);
  const [offlineLoading,setOfflineLoading] = useState(false);
  const [offlineBusy,setOfflineBusy] = useState(false);
  const offlineOperation=useRef<symbol|null>(null);
  function beginOfflineOperation(){
    if(offlineOperation.current!==null)return null;
    const ticket=Symbol();
    offlineOperation.current=ticket;
    setOfflineBusy(true);setOfflineError(null);
    return ticket;
  }
  function finishOfflineOperation(ticket:symbol){
    if(offlineOperation.current!==ticket)return;
    offlineOperation.current=null;setOfflineBusy(false);
  }
  const [offlineError,setOfflineError] = useState<string|null>(null);
  useEffect(()=>{
    let alive=true;
    setOfflineEntries([]);setOfflineError(null);setOfflineLoading(true);
    void listLocalMedia(profile.id).then(entries=>{
      if(alive)setOfflineEntries(entries);
    }).catch(error=>{
      if(alive)setOfflineError(error instanceof Error?error.message:"Offline storage unavailable.");
    }).finally(()=>{if(alive)setOfflineLoading(false)});
    return ()=>{alive=false};
  },[profile.id,offlineRevision]);
  const [sampleCards,setSampleCards] = useState<CatalogCard[]>([]);
  const [sampleError,setSampleError] = useState<string|null>(null);
  const [sampleLoading,setSampleLoading] = useState(false);
  const [sampleRevision,setSampleRevision] = useState(0);
  useEffect(()=>{
    const platform=Capacitor.getPlatform();
    if(platform==="ios"||platform==="android"||tauriDesktop()){
      setMobileShell(selectPlatformShell(platform,tauriDesktop(),window.innerWidth)==="mobile");
      return;
    }
    const query=window.matchMedia("(max-width: "+MOBILE_BREAKPOINT+"px)");
    const touch=window.matchMedia("(hover: none) and (pointer: coarse)");
    const listener=()=>setMobileShell(
      selectPlatformShell(platform,false,window.innerWidth,touch.matches)==="mobile");
    listener();
    query.addEventListener("change",listener);
    touch.addEventListener("change",listener);
    return ()=>{query.removeEventListener("change",listener);touch.removeEventListener("change",listener);};
  },[]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [newVideos, setNewVideos] = useState<Track[]>([]);
  const [newMusic, setNewMusic] = useState<Track[]>([]);
  const [tasteState, setTasteState] = useState<{profileId: string; tracks: Track[]}>({
    profileId: "", tracks: [],
  });
  const [feedRevision, setFeedRevision] = useState(0);
  const lastRefreshRef = useRef(Date.now());
  const [newAlbums, setNewAlbums] = useState<CatalogCard[]>([]);
  const [charts, setCharts] = useState<Track[]>([]);
  const [chartVideos,setChartVideos] = useState<Track[]>([]);
  const [relatedShelves, setRelatedShelves] = useState<Shelf[]>([]);
  const [lyrics, setLyrics] = useState<LyricSheet | null>(null);
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricsFullscreen,setLyricsFullscreen]=useState(false);
  const [spotlight, setSpotlight] = useState<CatalogCard[]>([]);
  const [personalArtistsState,setPersonalArtistsState] = useState<{
    profileId:string; cards:CatalogCard[];
  }>({profileId:"",cards:[]});
  const [moodTracks, setMoodTracks] = useState<Track[]>([]);
  const publicMoodCache=useRef(new Map<string,Shelf[]>());
  const [providerMoods,setProviderMoods] = useState<MusicMoodCategory[]>([]);
  const [selectedProviderMood,setSelectedProviderMood] = useState<MusicMoodCategory|null>(null);
  const [providerMoodShelves,setProviderMoodShelves] = useState<Shelf[]>([]);
  const [providerMoodLoading,setProviderMoodLoading] = useState(false);
  const [providerMoodError,setProviderMoodError] = useState<string|null>(null);
  const [providerMoodRevision,setProviderMoodRevision] = useState(0);
  const radioQueueOverrideRef=useRef(false);
  const radioAbortRef=useRef<AbortController|null>(null);
  useEffect(()=>()=>radioAbortRef.current?.abort(),[]);
  const [radioLoading,setRadioLoading] = useState(false);
  const [radioError,setRadioError] = useState<string|null>(null);
  const [soundCloudTrack, setSoundCloudTrack] = useState("");
  const [searchText, setSearchText] = useState("");
  const searchQuery=searchText.trim();
  const soundCloudLink = searchQuery.match(/^https:\/\/(?:www\.)?soundcloud\.com\/([a-z0-9_-]+\/[a-z0-9_-]+)\/?(?:\?[^#]*)?$/i);
  const soundCloudUrl = soundCloudLink ? "https://soundcloud.com/" + soundCloudLink[1] : "";
  const [category, setCategory] = useState<CatalogCategory>("songs");
  const [spatialMode,setSpatialMode] = useState(loadSpatialMode);
  const [publicDomainOnly,setPublicDomainOnly] = useState(false);
  const [searchProvider,setSearchProvider] = useState<SearchMusicProvider|"all">("all");
  const youtubeSearch=searchProvider==="ytmusic"||searchProvider==="all";
  const [openMatches,setOpenMatches]=useState<{
    key:string; sources:Partial<Record<OpenSearchSource,{status:"loading"|"ready"|"unavailable";tracks:Track[];nextPage?:number|null;hasMore?:boolean;moreLoading?:boolean;moreError?:boolean}>>;
  }>({key:"",sources:{}});
  const [addonEnabled,setAddonEnabled]=useState(false);
  const [addonMatches,setAddonMatches]=useState<{key:string;tracks:Track[];pending:boolean}>({key:"",tracks:[],pending:false});
  useEffect(()=>{const controller=new AbortController();void musicProviders.metadata.addonConfigured(controller.signal).then(value=>{if(!controller.signal.aborted)setAddonEnabled(value);}).catch(()=>{});return ()=>controller.abort();},[]);
  const [publisherMatches,setPublisherMatches]=useState<{key:string;status:"loading"|"ready"|"unavailable";tracks:Track[]}>({key:"",status:"loading",tracks:[]});
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [catalogResults, setCatalogResults] = useState<CatalogCard[]>([]);
  const [artistResults, setArtistResults] = useState<CatalogCard[]>([]);
  const [artistDetail, setArtistDetail] = useState<ArtistDetail | null>(null);
  const [artistMore,setArtistMore]=useState<ArtistMore|null>(null);
  const [artistMoreLoading,setArtistMoreLoading]=useState<ArtistMoreKind|null>(null);
  const [artistMoreError,setArtistMoreError]=useState<string|null>(null);
  const artistMoreRequests=useRef(new LatestRequest());
  useEffect(()=>()=>artistMoreRequests.current.cancel(),[]);
  const [detailError,setDetailError] = useState<string|null>(null);
  const [detailTarget,setDetailTarget] = useState<CatalogCard|null>(null);
  const detailTrail=useRef<CatalogCard[]>([]);
  const detailRequests = useRef(new LatestRequest());
  useEffect(()=>()=>detailRequests.current.cancel(),[]);
  const [albumDetail, setAlbumDetail] = useState<AlbumDetail | null>(null);
  const [providerPlaylistDetail,setProviderPlaylistDetail] =
    useState<ProviderPlaylistDetail | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<string | null>(null);
  const [folderView,setFolderView]=useState<string>("");
  const [folderName,setFolderName]=useState("");
  const [folderRename,setFolderRename]=useState("");
  useLayoutEffect(()=>{
    window.scrollTo(0,0);
  },[page,libraryView,selectedPlaylist,detailTarget?.id]);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [newProfileName, setNewProfileName] = useState("");
  const [editProfileName,setEditProfileName] = useState("");
  const avatarInput=useRef<HTMLInputElement>(null);
  const avatarRequest=useRef(0);
  const [renameValue, setRenameValue] = useState("");
  const [playlistEditMode,setPlaylistEditMode]=useState(false);
  const [playlistFilter,setPlaylistFilter]=useState("");
  const [playlistDescription,setPlaylistDescriptionDraft]=useState("");
  const [playlistPicker, setPlaylistPicker] = useState<Track|null>(null);
  const [menuTrack,setMenuTrack]=useState<Track|null>(null);
  const [collectionMenu,setCollectionMenu]=useState(false);
  const [pickerName,setPickerName]=useState("");
  const [actionNotice,setActionNotice]=useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [secondaryLoading, setSecondaryLoading] = useState(false);
  const [homeIssue, setHomeIssue] = useState(false);
  const [exploreIssue, setExploreIssue] = useState(false);
  const homeStarted = useRef<Promise<unknown>>(Promise.resolve());
  const wantSecondary = !network.saveData || page==="new";
  const loading = page==="new" ? secondaryLoading : homeLoading;
  const [searching, setSearching] = useState(false);
  const [settledSearchKey,setSettledSearchKey] = useState("");
  const [searchNextPage,setSearchNextPage] = useState<number|null>(null);
  const [searchMoreLoading,setSearchMoreLoading] = useState(false);
  const [searchMoreError,setSearchMoreError] = useState<string|null>(null);
  const [suggestions,setSuggestions] = useState<{query:string;items:string[]}>({query:"",items:[]});
  const [searchFocused,setSearchFocused] = useState(false);
  const [dismissedSuggestions,setDismissedSuggestions] = useState("");
  const [activeSuggestion,setActiveSuggestion] = useState(-1);
  const immediateSearch=useRef("");
  const searchWork=useRef<{
    key:string;start:()=>void;loadNext:(nextPage:number)=>void;loadArchiveNext:()=>void;loadCommonsNext:()=>void;
  }|null>(null);
  const searchListId=useId();
  const [searchError,setSearchError] = useState<string|null>(null);
  const [searchRevision,setSearchRevision] = useState(0);
  const searchKey=JSON.stringify([searchQuery,category,searchProvider,publicDomainOnly,searchRevision,addonEnabled]);
  const hasSearch=page==="search"&&!soundCloudUrl&&!!searchQuery;
  const searchReady=settledSearchKey===searchKey;
  const allSongSearch=searchProvider==="all"&&category==="songs";
  const currentOpenSources=useMemo<typeof openMatches.sources>(()=>
    openMatches.key===searchKey?openMatches.sources:{},[openMatches,searchKey]);
  const publisherTracks=useMemo(()=>allSongSearch&&publisherMatches.key===searchKey?publisherMatches.tracks:[],[allSongSearch,publisherMatches,searchKey]);
  const publisherIds=useMemo(()=>new Set(publisherTracks.map(track=>track.id)),[publisherTracks]);
  const addonTracks=useMemo(()=>allSongSearch&&addonMatches.key===searchKey?addonMatches.tracks:[],[allSongSearch,addonMatches,searchKey]);
  const openSearchPending=allSongSearch&&((addonEnabled&&(addonMatches.key!==searchKey||addonMatches.pending))||publisherMatches.key!==searchKey||publisherMatches.status==="loading"||OPEN_SEARCH_SOURCES.some(source=>
    !currentOpenSources[source]||currentOpenSources[source]?.status==="loading"));
  const visibleSongs=useMemo(()=>allSongSearch
    ? appendDistinct(addonTracks,unifiedCatalogTracks(appendDistinct(publisherTracks,searchReady?searchResults:[]),
      currentOpenSources.internet_archive?.tracks??[],currentOpenSources.wikimedia_commons?.tracks??[]))
    : searchResults,[allSongSearch,searchReady,searchResults,currentOpenSources,publisherTracks,addonTracks]);
  const showSearchLoading=hasSearch&&(!searchReady||searching)&&
    !(allSongSearch&&visibleSongs.length);
  const visibleSuggestions=searchFocused&&dismissedSuggestions!==searchQuery&&
    suggestions.query===searchQuery&&hasSearch&&youtubeSearch ? suggestions.items : [];
  const [error, setError] = useState("");
  const [failedPlaybackVideoId, setFailedPlaybackVideoId] = useState<string | null>(null);
  const [recoverySearch,setRecoverySearch] = useState<{
    forId:string;loading:boolean;results:RecoveryCard[];
  }>({forId:"",loading:false,results:[]});
  const [active, setActive] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const manualQueueIds=useRef(new Set<string>());
  const [queueCursorId,setQueueCursorId] = useState<string | null>(null);
  const [alternate, setAlternate] = useState<Track | null>(null);
  const [alternateType, setAlternateType] = useState<string | null>(null);
  const [session, setSession] = useState({ ...idleSession });
  const [diagnostics] = useState(()=>{
    const platform=Capacitor.getPlatform();
    return new PlaybackDiagnostics(platform==="ios"||platform==="android" ? platform : tauriDesktop() ? "desktop" : "web");
  });
  const startIntent=useRef(true);
  const [checkpointWriter]=useState(()=>new PlaybackCheckpointWriter());
  const [savedPlayback,setSavedPlayback]=useState(()=>profile.preferences.historyEnabled
    ? loadPlaybackCheckpoint(profile.id) : null);
  useEffect(()=>{
    const unbind=bindPlaybackCheckpointLifecycle(()=>checkpointWriter.flush());
    return ()=>{unbind();checkpointWriter.flush();};
  },[checkpointWriter]);
  useEffect(()=>{
    if(profile.preferences.historyEnabled&&active)
      checkpointWriter.observe(profile.id,active,session,queue,queueCursorId);
  },[checkpointWriter,profile.id,profile.preferences.historyEnabled,active,session,queue,queueCursorId]);
  useEffect(()=>()=>diagnostics.cancel(),[diagnostics]);
  const recapMeter = useRef(new RecapMeter());
  const recapListen = useRef(0);
  const recapTrack = useRef<Track | null>(null);
  const recapContext = useRef<RecapPlaylist | undefined>(undefined);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<TransportCandidate[]>([]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const currentCandidateRef = useRef(0);
  const attemptedCandidatesRef = useRef<Set<number>>(new Set());
  const playRecordedRef = useRef<number>(-1);
  const curatedQueueRef = useRef<Track[] | null>(null);
  const activeCandidate = candidates[candidateIndex] || null;
  const [transition] = useState(() => new AutoMixTransition());
  const autoMixQueue = useRef(false);
  type Resolved = Awaited<ReturnType<typeof musicProviders.resolve>>;
  const preparedNext = useRef<{id:string; request:number; startedAt:number; result?:Resolved} | null>(null);
  useEffect(()=>()=>transition.stop(),[transition]);
  useEffect(()=>{if(profile.preferences.crossfade===false||(profile.preferences.playbackRate??1)!==1)transition.stop();},[transition,profile.preferences.crossfade,profile.preferences.playbackRate]);
  const [resumeAt, setResumeAt] = useState(0);
  const [working, setWorking] = useState(false);
  const [expandedPlayer, setExpandedPlayer] = useState(false);
  const expandedPlayerRef=useRef<HTMLElement>(null);
  const [showQueue, setShowQueue] = useState(false);
  const repeatMode:RepeatMode=profile.preferences.repeatMode??"off";
  const repeatOne=repeatMode==="one";
  const volume=profile.preferences.volume??100;
  const playbackRate=profile.preferences.playbackRate??1;
  const room=useListenTogether(profile.id,active,session,playbackRate,target=>{
    if(sleepExpired.current)return;
    if(active?.id!==target.track.id||session.mode!=="audio"||session.phase==="idle"||(session.phase==="ended"&&target.playing&&target.seconds<session.positionSeconds-1.5)){
      void play(target.track,target.seconds,false,[target.track],false,"audio","primary",undefined,undefined,target.playing?"automatic":"paused");
      return;
    }
    if(["resolving","blocked","error","ended"].includes(session.phase))return;
    if(Math.abs(session.positionSeconds-target.seconds)>1.5)player.current?.seek(target.seconds);
    if(!target.playing){startIntent.current=false;player.current?.pause();}
    else if(session.phase==="paused"||session.phase==="ready"){startIntent.current=true;player.current?.play();}
  });
  const [sleepOpen,setSleepOpen]=useState(false);
  const [sleepDeadline,setSleepDeadline]=useState<number|null>(null);
  const [sleepRemaining,setSleepRemaining]=useState(0);
  const sleepExpired=useRef(false);
  useEffect(()=>{transition.setVolume(volume);},[transition,volume]);
  const player = useRef<YouTubePlayerHandle | null>(null);
  const offlineBlobUrlRef=useRef<string|null>(null);
  useEffect(()=>()=>{if(offlineBlobUrlRef.current)
    URL.revokeObjectURL(offlineBlobUrlRef.current);},[]);
  const requestSeq = useRef(0);
  const playbackAbort = useRef<AbortController | null>(null);
  const playbackRoute = useRef<{provider: PlaybackProvider; stage: PlaybackStage} | null>(null);
  useEffect(() => () => playbackAbort.current?.abort(), []);
  const mediaControlsRef = useRef<MediaTransportControls | null>(null);
  useEffect(()=>{
    if(sleepDeadline===null)return;
    function update(){const left=Math.max(0,sleepDeadline!-Date.now());setSleepRemaining(Math.ceil(left/1000));if(left===0){sleepExpired.current=true;transition.stop();mediaControlsRef.current?.pause();setSleepDeadline(null);}}
    update();const timer=window.setInterval(update,1000);document.addEventListener("visibilitychange",update);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",update);};
  },[sleepDeadline,transition]);
  useEffect(() => bindMediaSessionActions(getMediaSession(), {
    play: () => mediaControlsRef.current?.play(),
    pause: () => mediaControlsRef.current?.pause(),
    previous: () => mediaControlsRef.current?.previous(),
    next: () => mediaControlsRef.current?.next(),
    seekTo: n => mediaControlsRef.current?.seekTo(n),
    seekBackward: n => mediaControlsRef.current?.seekBackward(n),
    seekForward: n => mediaControlsRef.current?.seekForward(n),
  }), []);
  useEffect(() => {
    updateMediaSessionMetadata(getMediaSession(),active);
  }, [active?.id,active?.title,active?.artist,active?.artwork]);
  useEffect(() => {
    updateMediaSessionPosition(getMediaSession(),session.phase,
      session.positionSeconds,session.durationSeconds);
  }, [session.phase,session.positionSeconds,session.durationSeconds]);
  useEffect(()=>{
    if(mobileShell || page === "recap") return;
    const onShortcut=(event:KeyboardEvent)=>{
      const focus=document.activeElement as HTMLElement|null;
      const editing=!!focus && (
        ["INPUT","TEXTAREA","SELECT"].includes(focus.tagName) ||
        focus.isContentEditable);
      const action=desktopWorkspaceShortcut(event,editing,
        !!document.querySelector('dialog[open],[aria-modal="true"]'));
      if(!action || (action==="playpause" && focus?.closest('button,a[href],[role="button"]'))) return;
      event.preventDefault();
      if(action==="search"){
        switchPage("search");
        window.requestAnimationFrame(()=>document.getElementById("music-search")?.focus());
      }else if(action==="playpause"){
        if(session.phase==="playing")mediaControlsRef.current?.pause();
        else mediaControlsRef.current?.play();
      }else if(action==="next")mediaControlsRef.current?.next();
      else if(action==="previous")mediaControlsRef.current?.previous();
    };
    window.addEventListener("keydown",onShortcut);
    return ()=>window.removeEventListener("keydown",onShortcut);
  },[mobileShell,session.phase,page]);
  const fullPlayerVisible = expandedPlayer && Boolean(active);
  useLayoutEffect(() => {
    const panel = expandedPlayerRef.current;
    if (!fullPlayerVisible || !panel) return;
    const trigger = document.activeElement;
    const close = panel.querySelector<HTMLButtonElement>(".player-view-toggle");
    const background = [...(panel.parentElement?.children ?? [])].filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== panel &&
        node.tagName !== "DIALOG" && !node.inert,
    );
    // Keep the audio/video renderer in place. Only interaction with the
    // background changes when the mini player becomes a full-screen dialog.
    close?.focus({preventScroll:true});
    background.forEach(node => { node.inert = true; });
    function onKey(event: KeyboardEvent) {
      if (!panel || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setExpandedPlayer(false);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [...panel.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),a[href],iframe,[tabindex="0"]',
      )].filter(node => node.tabIndex >= 0 && node.getClientRects().length && getComputedStyle(node).visibility !== "hidden");
      const first = controls[0], last = controls.at(-1);
      const focused = document.activeElement;
      if (!panel.contains(focused) || (event.shiftKey ? focused === first : focused === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    window.addEventListener("keydown",onKey);
    return () => {
      window.removeEventListener("keydown",onKey);
      background.forEach(node => { node.inert = false; });
      if (trigger instanceof HTMLElement && trigger !== document.body && trigger.isConnected)
        trigger.focus({preventScroll:true});
      else if (close?.isConnected) close.focus({preventScroll:true});
    };
  },[fullPlayerVisible]);
  // Browse alternate recordings in the selected mode after a playback
  // failure. Search stays inside Breezze and never declares a result playable.
  useEffect(()=>{
    const failed=active&&["blocked","error"].includes(session.phase);
    if(!failed || !active || isOfflineMediaId(active.id) || (isIndependentAudioRecording(active.id)&&!isAddonTrackId(active.id))) {
      setRecoverySearch({forId:"",loading:false,results:[]});
      return;
    }
    const controller=new AbortController();
    const id=active.id;
    setRecoverySearch({forId:id,loading:true,results:[]});
    const filter = session.mode==="audio" ? "songs" : "videos";
    const query=(active.title+" "+active.artist).slice(0,150);
    // An independent recording must not be silently routed into YouTube.
    const original=isAddonTrackId(id)?Promise.resolve([]):
      musicProviders.metadata.searchCatalog(query,filter,controller.signal)
        .then(cards=>inAppVideoAlternatives(cards,id,8,filter,filter==="songs"?active:undefined))
        .catch(()=>[]);
    const connected=addonEnabled&&filter==="songs"&&active.recordingKind==="song"
      ? musicProviders.search("addon",query.slice(0,120),controller.signal)
        .then(tracks=>connectedRecordingAlternatives(active,tracks)).catch(()=>[])
      : Promise.resolve([]);
    void Promise.all([connected,original]).then(([matches,cards])=>{
      if(controller.signal.aborted)return;
      setRecoverySearch({forId:id,loading:false,results:[...matches,...cards].slice(0,8)});
    });
    return ()=>controller.abort();
  },[active?.id,session.phase,session.mode,addonEnabled]);

  const apply = useCallback((fn: (previous: LocalLibrary) => LocalLibrary) => setLibrary(fn), []);
  // Playback samples can arrive four times a second. Persist at most once a
  // second, and flush the latest account metadata before the page is hidden.
  const latestLibrary = useRef(library);
  latestLibrary.current = library;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (saveTimer.current !== null) return;
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      setStorageWarning(!saveLibrary(latestLibrary.current));
    }, 1000);
  }, [library]);
  useEffect(() => {
    const flush = () => { saveLibrary(latestLibrary.current); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); if (saveTimer.current) clearTimeout(saveTimer.current); saveTimer.current = null; flush(); };
  }, []);
  const likedIds = useMemo(() => new Set(profile.favorites.map(t => t.id)), [profile.favorites]);
  const pinnedIds = useMemo(() => new Set(profile.pinnedTrackIds),
    [profile.pinnedTrackIds]);
  const allTracks = useMemo(() => {
    const unique = new Map<string, Track>();
    [...profile.savedTracks, ...profile.history, ...profile.favorites,
      ...shelves.flatMap(x => x.tracks), ...newMusic, ...moodTracks,
      ...visibleSongs, ...queue].forEach(track => unique.set(track.id, track));
    return [...unique.values()];
  }, [profile.savedTracks, profile.history, profile.favorites, shelves, newMusic, moodTracks, visibleSongs, queue]);
  // All profile signals stay on this device. Guest discovery is shared public
  // metadata, but ordering and artist-seeded searches belong to this profile.
  const historyForRanking = profile.preferences.historyEnabled ? profile.history : [];
  const signalsForRanking = profile.preferences.historyEnabled ? profile.signals : [];
  const rankOptions = {
    history: historyForRanking, following: profile.following, maxPerArtist: 3,
  };
  const allTasteSeeds = [
    ...profile.following,
    ...profile.favorites.map(t => t.artist),
    ...historyForRanking.map(t => t.artist),
    ...profile.interests,
  ].map(x => x.trim()).filter(x => x && x.toLowerCase() !== "unknown artist")
    .filter((x,i,a) => a.findIndex(y=>y.toLowerCase()===x.toLowerCase())===i);
  // Keep the strongest taste seed, rotate the other two on Refresh so the
  // discovery candidate pool isn't frozen to the exact same artist searches.
  const tasteSeeds = allTasteSeeds.length <= 3 ? allTasteSeeds :
    [allTasteSeeds[0],
     allTasteSeeds[1 + (feedRevision * 2) % (allTasteSeeds.length - 1)],
     allTasteSeeds[1 + (feedRevision * 2 + 1) % (allTasteSeeds.length - 1)]];
  const tasteKey = tasteSeeds.join("|");
  const tasteTracks = tasteState.profileId === profile.id ? tasteState.tracks : [];
  const personalize = (tracks: readonly Track[], limit = 30): Track[] =>
    rankRecommendations(tracks, profile.favorites, signalsForRanking,
      { ...rankOptions, limit }).map(item => item.track);
  const personalizedMix = useMemo(() => {
    const known = new Set([...profile.favorites, ...historyForRanking].map(t=>t.id));
    const pool = [...tasteTracks, ...charts, ...newMusic, ...shelves.flatMap(x=>x.tracks)]
      .filter(track => !known.has(track.id));
    return rankRecommendations(pool, profile.favorites, signalsForRanking,
      { ...rankOptions, limit: 24 }).map(item=>item.track);
  }, [tasteTracks, charts, newMusic, shelves, profile.favorites,
      profile.following, historyForRanking, signalsForRanking]);
  const trendingForProfile = useMemo(() =>
    rankRecommendations([...charts,...newMusic], profile.favorites, signalsForRanking,
      { ...rankOptions, limit: 24 }).map(item=>item.track),
    [charts, newMusic, profile.favorites, profile.following, historyForRanking, signalsForRanking]);
  const speedDial = useMemo(() => speedDialTracks(profile.pinnedTrackIds,
    profile.savedTracks, profile.history, profile.favorites),
    [profile.pinnedTrackIds,profile.savedTracks,profile.history,profile.favorites]);
  const homeQuickPicks = useMemo(() => quickPickTracks(
    [...tasteTracks,...shelves.flatMap(s=>s.tracks),...charts,...newMusic],
    profile.favorites, historyForRanking, signalsForRanking, profile.following),
    [tasteTracks,shelves,charts,newMusic,profile.favorites,historyForRanking,signalsForRanking,profile.following]);
  const homeMixes = useMemo(() => makeHomeMixes({
    favorites:profile.favorites,history:historyForRanking,
    personalDiscovery:tasteTracks,fresh:newMusic,
    publicDiscovery:[...shelves.flatMap(s=>s.tracks),...charts],
    signals:signalsForRanking,following:profile.following,
  }), [profile.favorites,historyForRanking,tasteTracks,newMusic,shelves,charts,
    signalsForRanking,profile.following]);
  const followedMusic = useMemo(() => tasteTracks.filter(track =>
    profile.following.some(artist => track.artist.toLocaleLowerCase().includes(
      artist.toLocaleLowerCase()))), [tasteTracks,profile.following]);
  const trackIndex = useMemo(() => new Map(allTracks.map(t => [t.id, t])), [allTracks]);
  const savedSongs = useMemo(() => {
    const ids = new Set([...profile.favorites.map(t=>t.id),...profile.pinnedTrackIds,
      ...profile.playlists.flatMap(list=>list.trackIds)]);
    return [...ids].flatMap(id=>trackIndex.get(id) ?? []);
  },[profile.favorites,profile.pinnedTrackIds,profile.playlists,trackIndex]);
  const visibleSavedSongs=useMemo(()=>{
    const query=libraryFilter.trim().toLocaleLowerCase();
    const tracks=savedSongs.filter(t=>!query||[t.title,t.artist].some(value=>value.toLocaleLowerCase().includes(query)));
    if(librarySort!=="default")tracks.sort((a,b)=>a[librarySort].localeCompare(b[librarySort])||a.title.localeCompare(b.title));
    return tracks;
  },[savedSongs,libraryFilter,librarySort]);
  const folders=profile.folders??[];
  const selectedFolder=folders.find(folder=>folder.id===folderView);
  const visiblePlaylists=profile.playlists.filter(list=>folderView==="unfiled"?!list.folderId:selectedFolder?list.folderId===selectedFolder.id:true);
  const folderNameValid=Boolean(folderName.trim())&&folders.length<50&&!folders.some(f=>f.name.toLocaleLowerCase()===folderName.trim().toLocaleLowerCase());
  const selected = profile.playlists.find(x => x.id === selectedPlaylist) || null;
  useEffect(()=>{setPlaylistEditMode(false);setPlaylistFilter("");},[profile.id,selected?.id]);
  useEffect(()=>{setPlaylistDescriptionDraft(selected?.description??"");},[profile.id,selected?.id,selected?.description]);
  const selectedTracks = selected ? selected.trackIds.flatMap(id =>
    trackIndex.get(id) ?? []) : [];
  // Artist pictures must come from real artist entities, not song thumbnails.
  const featuredArtists = useMemo(() => {
    const unique = new Set<string>();
    const personal = personalArtistsState.profileId===profile.id
      ? personalArtistsState.cards : [];
    return [...personal,...spotlight,...shelves.flatMap(s=>s.cards??[])].filter(card => {
      if(card.category!=="artists" || !card.id || !card.title.trim()) return false;
      const key=card.id.toLowerCase();
      if(unique.has(key)) return false;
      unique.add(key);
      return true;
    }).slice(0,16);
  }, [personalArtistsState, spotlight,shelves,profile.id]);
  const artistImages = useMemo(() => new Map(featuredArtists.map(a => [a.title.toLowerCase(), a.artwork])), [featuredArtists]);
  const activeIndex = resolveQueueCursor(queue,active?.id??null,queueCursorId);
  const previous = previousQueueTrack(queue,activeIndex,repeatMode);
  const previousIntent=previousAction(session.positionSeconds,Boolean(previous));
  const next = nextQueueTrack(queue,activeIndex,repeatMode);
  const canShuffle=activeIndex>=0&&queue.length-activeIndex>2;
  function shuffleQueue(){if(!canShuffle)return;radioQueueOverrideRef.current=true;setQueue(shuffleContext(queue,activeIndex,manualQueueIds.current,shuffleUpcoming));}
  const unread = profile.notices.filter(n => !n.read).length;
  const motionReduced = profile.preferences.reduceMotion;

  useEffect(() => {
    if(!network.online){setHomeLoading(false);return;}
    const cancel=new AbortController();
    const {signal}=cancel;
    setHomeLoading(true);setHomeIssue(false);
    homeStarted.current=musicProviders.metadata.getHome(signal).then(feed=>{
      if(!signal.aborted)setShelves(feed);
    }).catch(()=>{
      if(!signal.aborted)setHomeIssue(true);
    }).finally(()=>{if(!signal.aborted)setHomeLoading(false);});
    return ()=>cancel.abort();
  },[feedRevision,network.online]);

  useEffect(()=>{
    if(!network.online||!wantSecondary){setSecondaryLoading(false);return;}
    const cancel=new AbortController();
    const {signal}=cancel;
    setSecondaryLoading(true);setExploreIssue(false);
    // Home is first on cold startup. Explicit Explore navigation is never
    // disabled by Data Saver; only its idle preload is skipped.
    let continueNow:()=>void=()=>{};
    const secondary=new Promise<void>(resolve=>{continueNow=resolve;});
    const timer=window.setTimeout(continueNow,450);
    void homeStarted.current.then(continueNow,continueNow);
    void secondary.then(async()=>{
      if(signal.aborted)return;
      const results=await Promise.allSettled([
        musicProviders.metadata.getExploreFeed(signal).then(feed=>{
          if(!signal.aborted){setNewMusic(feed.songs);setNewAlbums(feed.albums);setNewVideos(feed.videos);}
        }),
        musicProviders.metadata.getChartFeed("ZZ",signal).then(feed=>{
          if(!signal.aborted){
            setCharts(feed.tracks.filter(t=>t.recordingKind!=="video"));
            setChartVideos(feed.tracks.filter(t=>t.recordingKind==="video"));
            setSpotlight(feed.artists);
          }
        }),
      ]);
      if(!signal.aborted){
        setExploreIssue(results.every(result=>result.status==="rejected"));
        setSecondaryLoading(false);
      }
    });
    return ()=>{window.clearTimeout(timer);cancel.abort();continueNow();};
  },[feedRevision,network.online,wantSecondary]);

  // On slow or offline links, leave the last good feed in place. Reconnecting
  // or tapping the explicit refresh button can request a fresh feed.
  useEffect(() => {
    if(!network.online||network.saveData)return;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastRefreshRef.current >= 15 * 60 * 1000) {
        lastRefreshRef.current = now;
        setFeedRevision(revision => revision + 1);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [network.online,network.saveData]);

  // A mixed provider search supplies both candidate tracks and artist cards
  // for the current profile, avoiding a second round trip for every seed.
  useEffect(() => {
    const controller=new AbortController();
    setTasteState(state=>state.profileId===profile.id&&tasteKey?state:{profileId:profile.id, tracks:[]});
    setPersonalArtistsState(state=>state.profileId===profile.id&&tasteKey?state:{profileId:profile.id, cards:[]});
    if(!tasteKey||!network.online||network.saveData)return ()=>controller.abort();
    void Promise.allSettled(tasteSeeds.map(seed=>musicProviders.metadata.searchTasteSeed(seed,controller.signal))).then(results=>{
      if(controller.signal.aborted)return;
      const tracks=new Map<string,Track>();
      const cards=new Map<string,CatalogCard>();
      for(const result of results)if(result.status==="fulfilled"){
        for(const item of result.value.tracks)tracks.set(item.id,item);
        for(const item of result.value.artists)cards.set(item.id,item);
      }
      setTasteState({profileId:profile.id,tracks:[...tracks.values()]});
      setPersonalArtistsState({profileId:profile.id,cards:[...cards.values()]});
    });
    return ()=>controller.abort();
  },[profile.id,tasteKey,feedRevision,network.online,network.saveData]);

  useEffect(() => {
    if (profile.mood === "All") { setMoodTracks([]); return; }
    const controller = new AbortController();
    void musicProviders.search("ytmusic",profile.mood + " music", controller.signal).then(setMoodTracks)
      .catch(() => { if (!controller.signal.aborted) setMoodTracks([]); });
    return () => controller.abort();
  }, [profile.mood]);

  // Load real provider moods/genres only while browsing Explore. These are
  // actual provider category tokens, not generated search suggestions.
  useEffect(()=>{
    if(page!=="new") return;
    const controller=new AbortController();
    setProviderMoodError(null);
    if(!selectedProviderMood){
      setProviderMoodLoading(true);
      void musicProviders.metadata.getMoodCategories(controller.signal).then(categories=>{
        if(!controller.signal.aborted)setProviderMoods(categories);
      }).catch(error=>{
        if(!controller.signal.aborted)setProviderMoodError(safeError(error));
      }).finally(()=>{
        if(!controller.signal.aborted)setProviderMoodLoading(false);
      });
    }else{
      setProviderMoodLoading(true);setProviderMoodShelves([]);
      const params=selectedProviderMood.params;
      const cached=publicMoodCache.current.get(params);
      void (cached?Promise.resolve(cached):musicProviders.metadata.getMoodShelves(params,controller.signal)).then(shelves=>{
        if(!controller.signal.aborted){publicMoodCache.current.set(params,shelves);setProviderMoodShelves(shelves);}
      }).catch(error=>{
        if(!controller.signal.aborted)setProviderMoodError(safeError(error));
      }).finally(()=>{
        if(!controller.signal.aborted)setProviderMoodLoading(false);
      });
    }
    return ()=>controller.abort();
  },[page,selectedProviderMood?.params,providerMoodRevision]);

  // Samples is a real provider video discovery screen, never a simulated
  // autoplay preview. Its items play in Breezze's existing media renderer.
  useEffect(()=>{
    if(page!=="samples") return;
    const controller=new AbortController();
    setSampleLoading(true);setSampleError(null);
    const seed=(profile.following[0] || profile.interests[0] || "new music").slice(0,70);
    void musicProviders.metadata.searchCatalog(seed+" music video","videos",controller.signal)
      .then(cards=>{
        if(!controller.signal.aborted) setSampleCards(
          cards.filter(card=>card.category==="videos"&&card.playable));
      }).catch(()=>{
        if(!controller.signal.aborted){
          setSampleError("Video discovery is unavailable. Try again.");
          setSampleCards([]);
        }
      }).finally(()=>{if(!controller.signal.aborted)setSampleLoading(false)});
    return ()=>controller.abort();
  },[page,profile.id,profile.following[0],profile.interests[0],sampleRevision]);

  useEffect(()=>{
    setActiveSuggestion(-1);
    if(!hasSearch||!searchFocused||!youtubeSearch||
      searchQuery.length<2||searchQuery.length>120||dismissedSuggestions===searchQuery){
      setSuggestions({query:"",items:[]});
      return;
    }
    const controller=new AbortController();
    const timer=window.setTimeout(()=>{
      void musicProviders.metadata.getSearchSuggestions(searchQuery,controller.signal).then(items=>{
        if(!controller.signal.aborted)setSuggestions({query:searchQuery,items});
      }).catch(()=>{/* Autocomplete must never block full results. */});
    },180);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[hasSearch,searchQuery,youtubeSearch,searchFocused,dismissedSuggestions]);

  useEffect(()=>{
    // The normalized query and filters, rather than raw keystrokes, own one
    // lifecycle shared by the debounce timer, Enter and pagination.
    cancelAudioCheck();
    setSearchResults([]);setCatalogResults([]);setArtistResults([]);
    setSearchError(null);setSearchMoreError(null);setSearchNextPage(null);
    setSearchMoreLoading(false);
    setOpenMatches({key:"",sources:{}});
    setPublisherMatches({key:"",status:"loading",tracks:[]});
    setAddonMatches({key:"",tracks:[],pending:false});
    if(!hasSearch){setSearching(false);return;}
    const controller=new AbortController();
    const {signal}=controller;
    let started=false,paging=false,nextPage:number|null=null;
    let archivePaging=false,archiveNext:number|null=1;
    let commonsPaging=false,commonsStarted=false,commonsNext:CommonsCursor|null=null;
    setSearching(true);
    const requestPage=async(number:number)=>{
      if(category==="songs"){
        const result=searchProvider==="ytmusic"||searchProvider==="all"
          ? await musicProviders.searchNumberPage("ytmusic",searchQuery,number,signal)
          : searchProvider==="addon"
            ? await musicProviders.searchNumberPage("addon",searchQuery,number,signal)
            : searchProvider==="internet_archive"
            ? await musicProviders.searchNumberPage("internet_archive",searchQuery,number,signal,publicDomainOnly)
            : {items:await musicProviders.search(searchProvider,searchQuery,signal,publicDomainOnly),nextPage:null};
        if(signal.aborted)return;
        setSearchResults(previous=>appendDistinct(number===1?[]:previous,result.items));
        nextPage=result.nextPage;
      }else{
        const result=await musicProviders.metadata.searchCatalogPage(searchQuery,category,number,signal);
        if(signal.aborted)return;
        setCatalogResults(previous=>appendDistinct(number===1?[]:previous,result.items));
        nextPage=result.nextPage;
      }
      setSearchNextPage(nextPage);
    };
    type OpenRow=NonNullable<typeof openMatches.sources[OpenSearchSource]>;
    const updateOpen=(source:OpenSearchSource,change:(row:OpenRow)=>OpenRow)=>{
      if(!signal.aborted)setOpenMatches(previous=>{
        const row=previous.sources[source];
        return previous.key===searchKey&&row?{key:searchKey,sources:{...previous.sources,[source]:change(row)}}:previous;
      });
    };
    const loadArchiveNext=()=>{
      if(signal.aborted||archivePaging||archiveNext===null)return;
      const number=archiveNext;
      archivePaging=true;updateOpen("internet_archive",row=>({...row,moreLoading:true,moreError:false}));
      void musicProviders.searchNumberPage("internet_archive",searchQuery,number,signal).then(page=>{
        if(signal.aborted)return;
        archiveNext=page.nextPage;
        updateOpen("internet_archive",row=>({...row,status:"ready",tracks:appendDistinct(row.tracks,unifiedCatalogTracks([],page.items,[])),nextPage:archiveNext,moreLoading:false}));
      }).catch(()=>updateOpen("internet_archive",row=>({...row,status:row.status==="loading"?"unavailable":row.status,moreLoading:false,moreError:true})))
        .finally(()=>{archivePaging=false;});
    };
    const loadCommonsNext=()=>{
      if(signal.aborted||commonsPaging||(commonsStarted&&commonsNext===null))return;
      commonsPaging=true;updateOpen("wikimedia_commons",row=>({...row,moreLoading:true,moreError:false}));
      void musicProviders.searchCommonsPage(searchQuery,commonsNext,signal).then(page=>{
        if(signal.aborted)return;
        commonsStarted=true;commonsNext=page.nextCursor;
        updateOpen("wikimedia_commons",row=>({...row,status:"ready",tracks:appendDistinct(row.tracks,unifiedCatalogTracks([],[],page.items)),
          hasMore:commonsNext!==null,moreLoading:false,moreError:page.retryPending}));
      }).catch(()=>updateOpen("wikimedia_commons",row=>({...row,status:row.status==="loading"?"unavailable":row.status,moreLoading:false,moreError:true})))
        .finally(()=>{commonsPaging=false;});
    };
    const start=()=>{
      if(started||signal.aborted)return;
      started=true;
      window.clearTimeout(timer);
      if(searchProvider==="all"&&category==="songs"){
        // All-sources is an explicit search scope, not playback prefetch.
        // Let each catalog publish independently; no slow provider holds the others.
        setOpenMatches({key:searchKey,sources:{
          internet_archive:{status:"loading",tracks:[]},wikimedia_commons:{status:"loading",tracks:[]},
        }});
        setPublisherMatches({key:searchKey,status:"loading",tracks:[]});
        void musicProviders.metadata.searchPublisherTracks(searchQuery,signal).then(tracks=>{
          if(!signal.aborted)setPublisherMatches({key:searchKey,status:"ready",tracks});
        }).catch(()=>{
          if(!signal.aborted)setPublisherMatches({key:searchKey,status:"unavailable",tracks:[]});
        });
        if(addonEnabled){setAddonMatches({key:searchKey,tracks:[],pending:true});
          void musicProviders.search("addon",searchQuery,signal).then(tracks=>{if(!signal.aborted)setAddonMatches({key:searchKey,tracks,pending:false});}).catch(()=>{if(!signal.aborted)setAddonMatches({key:searchKey,tracks:[],pending:false});});}
        loadArchiveNext();
        loadCommonsNext();
      }
      void requestPage(1).then(()=>{
        // Artist suggestions are independently useful, but not on the
        // critical path for primary results or their loading indicator.
        if(!signal.aborted&&category!=="artists"&&youtubeSearch)
          void musicProviders.metadata.searchCatalog(searchQuery,"artists",signal).then(items=>{
            if(!signal.aborted)setArtistResults(items);
          }).catch(()=>{/* Supplementary only. */});
      }).catch(error=>{
        if(!signal.aborted)setSearchError(safeError(error));
      }).finally(()=>{
        if(!signal.aborted){setSettledSearchKey(searchKey);setSearching(false);}
      });
    };
    const loadNext=(number:number)=>{
      if(signal.aborted||paging||nextPage!==number)return;
      paging=true;setSearchMoreLoading(true);setSearchMoreError(null);
      void requestPage(number).catch(error=>{
        if(!signal.aborted)setSearchMoreError(safeError(error));
      }).finally(()=>{
        paging=false;
        if(!signal.aborted)setSearchMoreLoading(false);
      });
    };
    const timer=window.setTimeout(start,350);
    searchWork.current={key:searchKey,start,loadNext,loadArchiveNext,loadCommonsNext};
    if(immediateSearch.current===searchQuery){
      immediateSearch.current="";
      start();
    }
    return ()=>{
      window.clearTimeout(timer);controller.abort();
      if(searchWork.current?.key===searchKey)searchWork.current=null;
    };
  },[hasSearch,searchKey,searchQuery,category,searchProvider,publicDomainOnly,youtubeSearch,addonEnabled]);

  function submitSearch(value=searchText){
    const query=value.trim();
    setDismissedSuggestions(query);setActiveSuggestion(-1);
    if(!query)return;
    if(query!==searchQuery){
      immediateSearch.current=query;setSearchText(value);
    }else if(searchWork.current?.key===searchKey){
      searchWork.current.start();
    }else if(hasSearch){
      immediateSearch.current=query;
    }
  }

  function switchPage(destination: Page) {
    if(destination==="profile"){setSettingsView("overview");settingsFocus.current=false;setCloudSettingsVisited(false);}else{settingsFocus.current=false;setSettingsView("overview");setCloudSettingsVisited(false);}
    setCollectionMenu(false);
    setSleepOpen(false);    setMenuTrack(null);setPlaylistPicker(null);setActionNotice("");
    // Any previous artist/album/playlist query is no longer relevant.
    detailRequests.current.cancel();
    artistMoreRequests.current.cancel();
    setArtistMore(null);setArtistMoreLoading(null);setArtistMoreError(null);
    setDetailError(null);setDetailTarget(null);detailTrail.current=[];
    if(destination!=="new"){
      setSelectedProviderMood(null);setProviderMoodShelves([]);
    }
    setPage(destination);setSelectedPlaylist(null);setRenameValue("");setEditProfileName("");setError("");
    setFailedPlaybackVideoId(null);setExpandedPlayer(false);
    if(destination!=="library") setLibraryView("all");
  }
  function openLibraryView(view: LibraryView) {
    switchPage("library");setLibraryView(view);
  }
  function openSavedPlaylist(id: string) {
    switchPage("library");setLibraryView("playlists");setFolderView(profile.playlists.find(list=>list.id===id)?.folderId??"");setSelectedPlaylist(id);
  }
  function openArtistSearch(artist: string) {
    switchPage("search");setSearchText(artist);setSearchProvider("ytmusic");setCategory("artists");
  }
  function openCreatePlaylist() {
    switchPage("library");setLibraryView("playlists");
    window.requestAnimationFrame(()=>document.getElementById("playlist-name")?.focus());
  }
  function offlineTrack(entry:OfflineMediaEntry):Track {
    return {id:entry.id,source:"local",title:entry.title,
      artist:entry.artist,artwork:null};
  }
  async function importOfflineFile(file:File) {
    const ticket=beginOfflineOperation();
    if(!ticket)return;
    try{
      await importLocalMedia(file,profile.id);
      if(offlineOperation.current===ticket)setOfflineRevision(value=>value+1);
    }catch(problem){
      if(offlineOperation.current===ticket)setOfflineError(problem instanceof Error?problem.message:"Offline import failed.");
    }finally{finishOfflineOperation(ticket)}
  }
  async function deleteOfflineFile(entry:OfflineMediaEntry) {
    if(offlineOperation.current!==null||entry.ownerProfileId!==profile.id)return;
    if(!window.confirm("Permanently remove this local file from this device?"))return;
    const ticket=beginOfflineOperation();
    if(!ticket)return;
    const deletingRequestId=requestSeq.current;
    try{
      await removeLocalMedia(entry.id,profile.id);
      checkpointWriter.complete(profile.id,entry.id);
      if(offlineOperation.current!==ticket)return;
      setSavedPlayback(snapshot=>snapshot?.track.id===entry.id?null:snapshot);
      setQueue(current=>current.filter(track=>track.id!==entry.id));
      if(active?.id===entry.id&&requestSeq.current===deletingRequestId){
        ++requestSeq.current;
        playbackAbort.current?.abort();playbackRoute.current=null;
        transition.stop();setWorking(false);
        setPlayerId(null);setCandidates([]);setActive(null);setQueue([]);setQueueCursorId(null);
        setShowQueue(false);setExpandedPlayer(false);setShowLyrics(false);
        setSession({...idleSession});
        if(offlineBlobUrlRef.current){
          URL.revokeObjectURL(offlineBlobUrlRef.current);
          offlineBlobUrlRef.current=null;
        }
      }
      setOfflineRevision(value=>value+1);
    }catch(problem){
      if(offlineOperation.current===ticket)setOfflineError(problem instanceof Error?problem.message:"Offline delete failed.");
    }finally{finishOfflineOperation(ticket)}
  }
  function playOfflineFile(entry:OfflineMediaEntry) {
    if(entry.ownerProfileId!==profile.id||offlineOperation.current!==null)return;
    const tracks=offlineEntries.filter(item=>item.ownerProfileId===profile.id).map(offlineTrack);
    void play(offlineTrack(entry),0,false,tracks);
  }
  async function exportOfflineFile(entry:OfflineMediaEntry) {
    // Only export the original media explicitly imported into this profile.
    // Never turn a ytmusicapi metadata result or video URL into a download.
    if(entry.ownerProfileId!==profile.id)return;
    const ticket=beginOfflineOperation();
    if(!ticket)return;
    try {
      const saved=await openLocalMedia(entry.id,profile.id);
      if(offlineOperation.current!==ticket)return;
      const suffix:Record<string,string>={
        "audio/mpeg":".mp3","audio/mp4":".m4a","audio/x-m4a":".m4a",
        "audio/ogg":".ogg","audio/webm":".webm","audio/wav":".wav",
        "audio/x-wav":".wav","audio/flac":".flac",
        "video/mp4":".mp4","video/webm":".webm",
      };
      const name=saved.entry.title.replace(/[^\p{L}\p{N} ._()-]/gu,"_").slice(0,120) || "Breezze local media";
      const objectUrl=URL.createObjectURL(saved.blob);
      try {
        const link=document.createElement("a");
        link.href=objectUrl;link.download=name+(suffix[saved.entry.mimeType]||".bin");
        link.style.display="none";document.body.appendChild(link);
        try{link.click()}finally{link.remove()}
      }finally{
        // Preserve the object URL long enough for browser download startup.
        window.setTimeout(()=>URL.revokeObjectURL(objectUrl),30_000);
      }
    }catch(problem){
      if(offlineOperation.current===ticket)setOfflineError(problem instanceof Error?problem.message:"Local copy export failed.");
    }finally{finishOfflineOperation(ticket)}
  }
  async function startSongRadio() {
    if(!active||isOfflineMediaId(active.id)||isIndependentAudioRecording(active.id)||radioLoading)return;
    const currentId=active.id;
    const requestId=requestSeq.current;
    radioAbortRef.current?.abort();
    const controller=new AbortController();
    radioAbortRef.current=controller;
    setRadioLoading(true);setRadioError(null);
    try{
      const tracks=await musicProviders.metadata.getSongRadio(currentId,controller.signal);
      if(requestId!==requestSeq.current)return;
      const seen=new Set<string>([currentId]);
      const upcoming=tracks.filter(track=>{
        if(seen.has(track.id))return false;
        seen.add(track.id);return true;
      });
      if(!upcoming.length)throw new Error("No radio is available for this song yet.");
      // Replace only Up Next: keep real current playback, volume and seek.
      setQueue(current=>withManualQueue([active,...upcoming],active,manualUpcoming(current,queueCursorId,manualQueueIds.current)));
      setQueueCursorId(currentId);
      radioQueueOverrideRef.current=true;
      recapContext.current=undefined;autoMixQueue.current=false;
      curatedQueueRef.current=null;
      setShowQueue(true);
    }catch(error){
      if(requestId===requestSeq.current && !controller.signal.aborted)
        setRadioError(safeError(error));
    }finally{
      if(radioAbortRef.current===controller){
        radioAbortRef.current=null;
        setRadioLoading(false);
      }
    }
  }
  function playVideo(track:Track) { return play(track,0,false,undefined,true,"video"); }
  function canQueueCollection(tracks:readonly Track[]){return queue.length<100&&queue.some(t=>t.id===queueCursorId)&&tracks.some(t=>!queue.some(item=>item.id===t.id));}
  function queueCollection(tracks:Track[]){
    if(!canQueueCollection(tracks))return;
    const updated=insertManual(queue,queueCursorId,tracks,manualQueueIds.current,false);
    const before=new Set(queue.map(t=>t.id));
    for(const track of updated)if(!before.has(track.id))manualQueueIds.current.add(track.id);
    radioQueueOverrideRef.current=true;setQueue(updated);setActionNotice("Added "+(updated.length-queue.length)+" tracks to queue.");
  }
  function shuffleCollection(tracks:Track[],playlist?:RecapPlaylist){
    if(!tracks.length)return;
    const shuffled=[...tracks];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
    playCollection(shuffled,playlist);
  }
  function playCollection(tracks: Track[], playlist?: RecapPlaylist) {
    if (!tracks.length) return;
    void play(tracks[0],0,false,tracks,true,"audio","primary",playlist);
  }
  function playAutoMix(tracks:Track[], playlist:RecapPlaylist) {
    playCollection(autoMixOrder(tracks),playlist);
    autoMixQueue.current=true;
  }
  function togglePin(track: Track) {
    apply(l=>toggleSpeedDialPin(l,track));
  }
  async function play(track: Track, atSeconds = 0, preserveQueue = false,
                      curatedQueue?: Track[], expandOnSelect = true,
                      mode: "audio" | "video" = "audio", stage: PlaybackStage = "primary", playlist?: RecapPlaylist,
                      crossfade?:Resolved, intent: "tap"|"automatic"|"paused"="tap") {
    if(intent==="tap")sleepExpired.current=false;
    startIntent.current=intent!=="paused"&&!sleepExpired.current;
    cancelAudioCheck();
    if (!crossfade) transition.stop();
    preparedNext.current=null;
    if (!preserveQueue) autoMixQueue.current=false;
    const continuingListen = preserveQueue && (active?.id === track.id || atSeconds > 0);
    if (!continuingListen) { recapListen.current++; recapTrack.current = track; }
    if (!preserveQueue) recapContext.current = playlist;
    // Reset the position anchor across candidate/mode changes without counting another play.
    recapMeter.current.observe(profile.id + ":" + recapListen.current, "BUFFERING", undefined, Date.now());
    if (mode === "video") warmYouTubePlayer();
    const alreadyRecorded = stage !== "primary" && active?.id === track.id && playRecordedRef.current === requestSeq.current;
    setSoundCloudTrack("");
    if (!preserveQueue) pairedModes.current=null;
    const previousRequestId=requestSeq.current;
    const requestId = ++requestSeq.current;
    if(stage!=="primary"&&active?.id===track.id)diagnostics.continueAttempt(previousRequestId,requestId);
    else diagnostics.begin(requestId,isOfflineMediaId(track.id)?"local":isCommonsTrackId(track.id)
      ?"wikimedia_commons":isAddonTrackId(track.id)?"addon":isIndependentAudioRecording(track.id)?"internet_archive":"ytmusic",intent==="tap"?"tap":"automatic");
    playbackAbort.current?.abort();
    const resolveController = new AbortController();
    playbackAbort.current = resolveController;
    playbackRoute.current = null;
    radioAbortRef.current?.abort();
    radioAbortRef.current=null;
    setRadioLoading(false);setRadioError(null);
    // Early manual selection is a weak negative signal, not a failed play.
    if (!crossfade && active && track.id !== active.id &&
        ["playing", "paused", "buffering"].includes(session.phase) &&
        session.positionSeconds >= 1 && session.positionSeconds < 20) {
      apply(l => recordListeningSignal(l, active.id, "skip"));
    }
    setWorking(true); setError(""); setFailedPlaybackVideoId(null);
    if (expandOnSelect) setExpandedPlayer(true);
    // Media-key and automatic next actions must not reopen fullscreen.
    if (!preserveQueue) {
      curatedQueueRef.current = curatedQueue ?? null;
      radioQueueOverrideRef.current=false;
    }
    playRecordedRef.current = alreadyRecorded ? requestId : -1;
    setPlayerId(null);
    if(offlineBlobUrlRef.current){
      URL.revokeObjectURL(offlineBlobUrlRef.current);
      offlineBlobUrlRef.current=null;
    }
    setCandidates([]);
    setCandidateIndex(0);
    currentCandidateRef.current=0;
    attemptedCandidatesRef.current=new Set();
    setLyrics(null);
    setRelatedShelves([]);

    setAlternate(null);
    setAlternateType(null);
    // Show the selected track even if a provider denies every playable format.
    // Player state still waits for real media events; no playback is fabricated.
    setActive(track);
    setQueueCursorId(current=>nextQueueCursor(queue,track.id,current,preserveQueue));
    if (!preserveQueue) {
      const hand=manualUpcoming(queue,queueCursorId,manualQueueIds.current).filter(item=>item.id!==track.id);
      manualQueueIds.current=new Set(hand.map(item=>item.id));
      setQueue(withManualQueue(curatedQueue?.length
        ? restoreQueue(track,curatedQueue,curatedQueue)
        : restoreQueue(track,[],allTracks),track,hand));
    }
    setSession(previous => advanceSession(previous, {
      type:"SELECT",videoId:track.id,requestId,
      mode,
    }));
    try {
      const resolved = crossfade ?? await musicProviders.resolve({
        id:track.id, profileId:profile.id, mode, stage, signal:resolveController.signal,
        canDecode:(kind,mime)=>document.createElement(kind).canPlayType(mime)!=="",
        quality:audioQualityRequest(network.saveData,network.preferLossless), codecConfidence:mime=>document.createElement("audio").canPlayType(mime),
      });
      if(requestId!==requestSeq.current || resolveController.signal.aborted)return;
      playbackRoute.current = {provider:resolved.provider, stage:resolved.stage};
      if(resolved.provider==="local"){
        const offline=resolved.recording;
        const fileUrl=URL.createObjectURL(offline.blob);
        offlineBlobUrlRef.current=fileUrl;
        const option:TransportCandidate={
          mode:resolved.mode,key:"local:"+offline.entry.id,
          stream:{url:fileUrl,mimeType:offline.entry.mimeType,bitrate:0},
        };
        setCandidates([option]);setCandidateIndex(0);
        setResumeAt(Number.isFinite(atSeconds)?Math.max(0,atSeconds):0);
        setPlayerId(track.id);
        setSession(previous=>advanceSession(previous,{type:"SWITCH",requestId,mode:resolved.mode}));
        return;
      }
      const options=resolved.options;
      diagnostics.setProvider(requestId,options[0]?.credits?.sourceProvider ??
        (resolved.provider==="addon"?"addon":options[0]?.credits ? "publisher" : resolved.provider));
      setCandidates(options);
      setCandidateIndex(0);
      currentCandidateRef.current=0;
      attemptedCandidatesRef.current=new Set();
      setResumeAt(Number.isFinite(atSeconds)?Math.max(0,atSeconds):0);
      setActive(track); setPlayerId(track.id);
      // Queue, counterpart, lyrics and related cards are OPTIONAL metadata.
      // Never hold transport controls in a busy state while those HTTP calls
      // are pending: browser autoplay may need a manual Play tap immediately.
      // Guard every late result against song/profile changes.
      if (resolved.provider === "ytmusic") void musicProviders.metadata.getQueueContext(track.id).then((context: QueueContext) => {
        if (requestId !== requestSeq.current) return;
        if (!preserveQueue && !curatedQueue?.length && !radioQueueOverrideRef.current) {
          setQueue(current=>withManualQueue(restoreQueue(track,context.tracks,allTracks),track,manualUpcoming(current,track.id,manualQueueIds.current)));
        }
        setAlternate(context.counterpart);
        setAlternateType(context.counterpartType);
        if (context.lyricsBrowseId) {
          void musicProviders.metadata.getLyrics(context.lyricsBrowseId).then(value => {
            if (requestId === requestSeq.current) setLyrics(value);
          }).catch(() => { /* no lyrics for this source */ });
        }
        if (context.relatedBrowseId) {
          void musicProviders.metadata.getRelated(context.relatedBrowseId).then(value => {
            if (requestId === requestSeq.current) setRelatedShelves(value);
          }).catch(() => { /* no related rails for this source */ });
        }
      }).catch(() => {
        // Playback remains responsive with the discovered track/queue even
        // when the optional provider watch queue is slow or unavailable.
      });
      if (!options.length && mode === "audio") rememberAvailability(track.id, {audio:"missing"});
      if (!options.length) throw new Error(mode === "audio"
        ? resolved.provider === "ytmusic"
          ? "Audio is unavailable for this recording. You can choose to watch the video."
          : "This source has no compatible audio for the selected recording."
        : "Video is unavailable for this recording.");
    } catch (failure) {
      if (requestId === requestSeq.current) {
        diagnostics.fail(requestId,"resolve");
        const msg = safeError(failure);
        setError(msg);
        setFailedPlaybackVideoId(isOfflineMediaId(track.id)?null:track.id);
        setSession(previous => advanceSession(previous,{ type:"BLOCKED",requestId,message:msg }));
      }
    } finally { if (requestId === requestSeq.current) setWorking(false); }
  }
  function selectCandidate(index: number, atSeconds=session.positionSeconds || resumeAt) {
    if (!candidates[index] || index === currentCandidateRef.current) return;
    const nextOption=candidates[index];
    diagnostics.observe(requestSeq.current,"SWITCH");
    const source=nextOption.credits?.sourceProvider ?? (playbackRoute.current?.provider==="addon"?"addon":nextOption.credits?"publisher":playbackRoute.current?.provider);
    if(source)diagnostics.setProvider(requestSeq.current,source);
    currentCandidateRef.current = index;
    setResumeAt(atSeconds);
    setCandidateIndex(index);
    setSession(previous => advanceSession(previous, {
      type:"SWITCH", requestId:previous.requestId,
      mode:previous.mode,
    }));
    setError(""); setFailedPlaybackVideoId(null);
  }
  const pairedModes = useRef<{audio:Track;video:Track} | null>(null);
  function switchRecordingMode(mode:"audio"|"video") {
    if (!active || isIndependentAudioRecording(active.id) || mode === session.mode) return;
    const pair = pairedModes.current;
    let target = active;
    if (pair && pair[session.mode].id === active.id) {
      target = pair[mode];
    } else if (alternate && (mode==="audio"
      ? /^(?:song|audio|MUSIC_VIDEO_TYPE_ATV)$/i.test(alternateType??"")
      : /^(?:video|MUSIC_VIDEO_TYPE_(?:OMV|UGC))$/i.test(alternateType??""))) {
      target = alternate;
      pairedModes.current = mode === "video"
        ? {audio:active,video:alternate} : {audio:alternate,video:active};
    }
    const paused=session.phase==="paused" || !startIntent.current;
    void play(target,session.positionSeconds,true,undefined,true,mode,"primary",undefined,undefined,paused?"paused":"tap");
  }
  function handleMediaSignal(
    signal: import("./player/YouTubePlayer").YouTubePlayerSignal,
    emittedCandidate: number, emittedRequestId: number,
  ) {
    // Prevent late events from old songs, even if both use candidate 0.
    if (emittedRequestId !== requestSeq.current ||
        emittedCandidate !== currentCandidateRef.current) return;
    if(active && profile.preferences.historyEnabled){
      const now=Date.now();
      const sample=recapMeter.current.observe(profile.id+":"+recapListen.current,signal.type,signal.type==="POSITION"?signal.seconds:undefined,now,signal.type==="POSITION"?signal.playbackRate:1);
      const measuredTrack = recapTrack.current || active;
      const measuredContext = { playlist: recapContext.current, mode: session.mode };
      if(sample)apply(l=>recordRecap(l,profile.id,measuredTrack,sample,now,measuredContext));
    }else recapMeter.current=new RecapMeter();
    if (["SEEKING","ERROR","AUTOPLAY_BLOCKED","BLOCKED"].includes(signal.type) ||
        (signal.type==="PAUSED" && playRecordedRef.current===emittedRequestId)) transition.stop();
    if (signal.type === "SEEKING") {
      diagnostics.observe(emittedRequestId,signal.type);
      return;
    }
    if (signal.type==="POSITION" && signal.durationSeconds && signal.durationSeconds >= 8 &&
        !room.following && !sleepExpired.current && autoMixQueue.current && profile.preferences.crossfade !== false && playbackRate===1 && !network.saveData && network.online && !repeatOne && next && next.id!==queueCursorId &&
        activeCandidate?.mode==="audio" && session.phase==="playing" && !isOfflineMediaId(next.id)) {
      const remaining = signal.durationSeconds - signal.seconds;
      const overlap=Math.min(normalizeCrossfadeSeconds(profile.preferences.crossfadeSeconds),signal.durationSeconds/2);
      if (remaining > 0 && remaining <= Math.max(12,overlap+6)) {
        const entry=preparedNext.current;
        if (!entry || entry.request!==emittedRequestId || entry.id!==next.id) {
          const pending:{id:string;request:number;startedAt:number;result?:Resolved} = {id:next.id,request:emittedRequestId,startedAt:Date.now()};
          preparedNext.current=pending;
          void musicProviders.resolve({id:next.id,profileId:profile.id,mode:"audio",
            signal:playbackAbort.current?.signal,
            canDecode:(kind,mime)=>!!document.createElement(kind).canPlayType(mime),
            quality:audioQualityRequest(network.saveData,network.preferLossless), codecConfidence:mime=>document.createElement("audio").canPlayType(mime),
          }).then(result=>{if(preparedNext.current===pending)pending.result=result;}).catch(()=>{});
        } else if (remaining<=overlap && entry.result && entry.result.provider!=="local" &&
                   entry.result.options[0]?.mode==="audio" &&
                   preparedAudioFresh(entry.startedAt,Date.now(),entry.result.expiresAt)) {
          const tail=player.current?.releaseAudioTail?.();
          if(tail){
            transition.begin(tail,volume,overlap);
            void play(next,0,true,undefined,false,"audio","primary",undefined,entry.result,"automatic");
            return;
          }
        }
      }
    }
    if (signal.type==="ERROR" || signal.type==="BLOCKED") {
      const failurePosition=typeof signal.positionSeconds==="number"&&Number.isFinite(signal.positionSeconds)&&signal.positionSeconds>=0
        ?signal.positionSeconds:session.positionSeconds||resumeAt;
      attemptedCandidatesRef.current.add(emittedCandidate);
      const fallback = nextCandidate(candidates, attemptedCandidatesRef.current, emittedCandidate);
      if (fallback !== null) {
        diagnostics.retry(emittedRequestId,signal.type==="ERROR"?"media":"blocked");
        selectCandidate(fallback,failurePosition);
        return;
      }
      const route = playbackRoute.current;
      const nextStage = route && (addonRefreshStage(route.provider,session.mode,route.stage,signal,candidates[emittedCandidate]) ?? nextPlaybackStage(route.provider, session.mode, route.stage, candidates[emittedCandidate]));
      if (active && nextStage) {
        diagnostics.retry(emittedRequestId,signal.type==="ERROR"?"media":"blocked");
        void play(active, failurePosition, true, undefined, false, "audio", nextStage,undefined,undefined,startIntent.current?"automatic":"paused");
        return;
      }
    }
    const requestId = emittedRequestId;
    diagnostics.observe(requestId,signal.type);
    if(signal.type==="PAUSED"&&(session.phase==="playing"||session.phase==="buffering"))
      startIntent.current=false;
    if(signal.type==="PLAYING"){if(sleepExpired.current){startIntent.current=false;player.current?.pause();}else startIntent.current=true;}
    if(signal.type==="ENDED"&&active&&profile.preferences.historyEnabled)
      checkpointWriter.complete(profile.id,active.id);
    setSession(previous=>advanceSession(previous,{...signal,requestId}));
    if(signal.type==="PLAYING" && active) {
      rememberAvailability(active.id, activeCandidate?.mode === "audio" ? {audio:"playing"} : {video:"playing"});
      setError(""); setFailedPlaybackVideoId(null);
      // Ignore duplicate PLAYING events after buffering/pause for this request.
      if (playRecordedRef.current !== requestId) {
        playRecordedRef.current = requestId;
        const playedBefore = profile.history.some(t=>t.id===active.id);
        apply(l => {
          const withHistory = recordPlay(l,active);
          return playedBefore ? recordListeningSignal(withHistory,active.id,"replay") : withHistory;
        });
      }
    }
    if(signal.type==="ENDED") {
      if(sleepExpired.current||room.following)return;
      if (playRecordedRef.current !== requestId) return;
      if (active && signal.completeAudioSeconds && confirmsFullRecording(active, signal.completeAudioSeconds))
        rememberAvailability(active.id, {audio:"full"});
      if (active) apply(l=>recordListeningSignal(l,active.id,"complete"));
      if(repeatOne||(repeatMode==="all"&&queue.length===1&&activeIndex===0)){
        setSession(previous=>advanceSession(previous,{type:"RESTART",requestId}));
        player.current?.seek(0);player.current?.play();
      } else if(next)void play(next,0,true,undefined,false,"audio","primary",undefined,undefined,"automatic");
    }
    if(signal.type==="ERROR"||signal.type==="BLOCKED"||signal.type==="AUTOPLAY_BLOCKED") {
      if (active && signal.type === "ERROR" && signal.videoUnavailable) rememberAvailability(active.id, {video:"blocked"});
      setError(signal.message);
      // Do not auto-open external content: the user explicitly chooses it.
      if (signal.type!=="AUTOPLAY_BLOCKED") setFailedPlaybackVideoId(active?.id ?? null);
    }
  }
  mediaControlsRef.current = {
    play: () => {
      if (!active) return;
      sleepExpired.current=false;startIntent.current=true;
      if (session.phase==="blocked"||session.phase==="error")
        void play(active,session.positionSeconds||resumeAt,true,undefined,false,session.mode);
      else {
        diagnostics.tap(requestSeq.current);
        player.current?.play();
      }
    },
    pause: () => {startIntent.current=false;player.current?.pause();},
    previous: () => {
      if(working)return;
      if(previousIntent==="restart") player.current?.seek(0);
      else if(previousIntent==="previous"&&previous) void play(previous,0,true,undefined,false,session.mode);
    },
    next: () => {
      if(next && !working)
        void play(next,0,true,undefined,false);
    },
    seekTo: seconds => {
      if(Number.isFinite(seconds)&&seconds>=0&&
         session.durationSeconds!==null&&session.durationSeconds>0)
        player.current?.seek(Math.min(seconds,session.durationSeconds));
    },
    seekBackward: seconds => {
      if(Number.isFinite(seconds)&&seconds>0)
        mediaControlsRef.current?.seekTo(Math.max(0,session.positionSeconds-seconds));
    },
    seekForward: seconds => {
      if(Number.isFinite(seconds)&&seconds>0)
        mediaControlsRef.current?.seekTo(session.positionSeconds+seconds);
    },
  };
  function clearSavedPlayback() {
    checkpointWriter.clear(profile.id);setSavedPlayback(null);
  }
  function resumeSavedPlayback() {
    if(!savedPlayback||active)return;
    void play(savedPlayback.track,savedPlayback.positionSeconds,false,savedPlayback.queue,true,savedPlayback.mode);
    setQueue(savedPlayback.queue);setQueueCursorId(savedPlayback.cursorId);
  }
  function activateLibrary(snapshot: LocalLibrary) {
    setFolderView("");setFolderName("");setFolderRename("");
    avatarRequest.current++;setSleepOpen(false);setSleepDeadline(null);sleepExpired.current=false;
    checkpointWriter.flush();
    if(!snapshot.profiles.some(p=>p.id===profile.id))checkpointWriter.clear(profile.id);
    const nextProfile=currentProfile(snapshot);
    setSavedPlayback(nextProfile.preferences.historyEnabled?loadPlaybackCheckpoint(nextProfile.id):null);
    cancelAudioCheck();diagnostics.clear();setAvailability(new Map());
    transition.stop();autoMixQueue.current=false;preparedNext.current=null;
    if(offlineBlobUrlRef.current){
      URL.revokeObjectURL(offlineBlobUrlRef.current);
      offlineBlobUrlRef.current=null;
    }
    // A profile change must never leave the previous profile's
    // active audio, queue, lyrics, search or pending network jobs running.
    detailRequests.current.cancel();
    artistMoreRequests.current.cancel();
    radioAbortRef.current?.abort();radioAbortRef.current=null;
    setRadioLoading(false);setArtistMore(null);setArtistMoreError(null);
    ++requestSeq.current;
    playbackAbort.current?.abort();playbackRoute.current=null;
    curatedQueueRef.current=null;playRecordedRef.current=-1;manualQueueIds.current.clear();
    setPlayerId(null);setCandidates([]);
    setActive(null);setQueue([]);setQueueCursorId(null);
    setAlternate(null);setLyrics(null);setRelatedShelves([]);
    setShowQueue(false);setExpandedPlayer(false);setShowLyrics(false);setLyricsFullscreen(false);
    setSearchText("");setSearchResults([]);setArtistResults([]);
    setCatalogResults([]);setArtistDetail(null);setAlbumDetail(null);
    setSampleCards([]);setTasteState({profileId:"",tracks:[]});
    setPersonalArtistsState({profileId:"",cards:[]});
    setError("");setFailedPlaybackVideoId(null);
    setSession({...idleSession});
    setWorking(false);setRadioError(null);setSoundCloudTrack("");setMoodTracks([]);
    setSampleError(null);setSampleLoading(false);setCategory("songs");setSearchProvider("all");setPublicDomainOnly(false);setPlaylistPicker(null);
    setSelectedPlaylist(null);setRenameValue("");setNewPlaylistName("");setOnboardName("");
    setNewProfileName("");setLibraryFilter("");setLibrarySort("default");setEditProfileName("");setDetailTarget(null);setDetailError(null);setProviderPlaylistDetail(null);
    offlineOperation.current=null;setOfflineBusy(false);
    setOfflineEntries([]);setOfflineError(null);setArtistMoreLoading(null);
    pairedModes.current=null;radioQueueOverrideRef.current=false;
    recapMeter.current=new RecapMeter();recapTrack.current=null;recapContext.current=undefined;
    setLibrary(snapshot);switchPage("home");
  }
  function changeProfile(id: string) {
    if(offlineOperation.current===null&&id!==library.activeId) activateLibrary(switchLocalProfile(library,id));
  }
  async function removeCurrentProfile(){
    if(offlineOperation.current!==null||library.profiles.length<=1)return;
    if(!window.confirm("Remove "+profile.name+" and its library, including imported audio and video, from this device?"))return;
    const ticket=beginOfflineOperation();
    if(!ticket)return;
    try{
      await removeProfileLocalMedia(profile.id);
      if(offlineOperation.current===ticket)activateLibrary(removeLocalProfile(library,profile.id));
    }catch(problem){
      if(offlineOperation.current===ticket)setOfflineError(problem instanceof Error?problem.message:"Could not remove profile media. Try again.");
    }finally{finishOfflineOperation(ticket)}
  }
  function beginDetail(card:CatalogCard,remember:boolean) {
    if(!onDetailPage){setDetailOrigin(page);detailTrail.current=[];detailLibraryOrigin.current={view:libraryView,playlist:selectedPlaylist};}
    else if(remember && detailTarget && detailTarget.id!==card.id) detailTrail.current.push(detailTarget);
    setError("");setDetailError(null);setDetailTarget(card);
  }
  function leaveDetail() {
    const parent=detailTrail.current.pop();
    if(!parent) {switchPage(detailOrigin);if(detailOrigin==="library"){setLibraryView(detailLibraryOrigin.current.view);setSelectedPlaylist(detailLibraryOrigin.current.playlist);}return;}
    if(parent.category==="artists")openArtist(parent,false);
    else if(parent.category==="albums")openAlbum(parent,false);
    else openProviderPlaylist(parent,false);
  }
  function openArtist(card: CatalogCard,remember=true) {
    if (card.category !== "artists") return;
    artistMoreRequests.current.cancel();
    setArtistMore(null);setArtistMoreLoading(null);setArtistMoreError(null);
    beginDetail(card,remember);
    setPage("artist");setArtistDetail(null);
    detailRequests.current.run(signal=>musicProviders.metadata.getArtistDetail(card.id,signal),
      setArtistDetail,error=>setDetailError(safeError(error)));
  }
  function loadArtistMore(kind:ArtistMoreKind) {
    if(!artistDetail)return;
    setArtistMoreLoading(kind);setArtistMore(null);setArtistMoreError(null);
    artistMoreRequests.current.run(
      signal=>musicProviders.metadata.getArtistMore(artistDetail.id,kind,signal),
      result=>{setArtistMore(result);setArtistMoreLoading(null);},
      error=>{setArtistMoreError(safeError(error));setArtistMoreLoading(null);}
    );
  }
  function openAlbum(card: CatalogCard,remember=true) {
    if (card.category !== "albums") return;
    beginDetail(card,remember);
    setPage("album");setAlbumDetail(null);
    detailRequests.current.run(signal=>musicProviders.metadata.getAlbumDetail(card.id,signal),
      setAlbumDetail,error=>setDetailError(safeError(error)));
  }
  function openProviderPlaylist(card: CatalogCard,remember=true) {
    if(card.category!=="playlists") return;
    beginDetail(card,remember);
    setPage("providerPlaylist");setProviderPlaylistDetail(null);
    detailRequests.current.run(signal=>musicProviders.metadata.getProviderPlaylistDetail(card.id,signal),
      setProviderPlaylistDetail,error=>setDetailError(safeError(error)));
  }
  function retryDetail() {
    if(!detailTarget)return;
    if(detailTarget.category==="artists")openArtist(detailTarget);
    else if(detailTarget.category==="albums")openAlbum(detailTarget);
    else if(detailTarget.category==="playlists")openProviderPlaylist(detailTarget);
  }
  function onCatalogClick(card: CatalogCard) {
    if (card.category === "artists") return openArtist(card);
    if (card.category === "albums") return openAlbum(card);
    if (card.category === "playlists") return openProviderPlaylist(card);
    if (card.playable) void play({
      id: card.id, title:card.title,artist:card.subtitle,artwork:card.artwork,
    },0,false,undefined,true,card.category==="videos"?"video":"audio");
  }
  function createList() {
    if (!newPlaylistName.trim() || profile.playlists.length>=150) return;
    apply(l=>{const created=createPlaylist(l,newPlaylistName);if(created===l||!selectedFolder)return created;const id=currentProfile(created).playlists.at(-1)?.id;return id?movePlaylistToFolder(created,id,selectedFolder.id):created;}); setNewPlaylistName("");
  }
  function openTrackActions(track:Track){setCollectionMenu(false);setSleepOpen(false);setShowQueue(false);setShowLyrics(false);setPlaylistPicker(null);setMenuTrack(track);}
  function openPlaylistPicker(track:Track){setCollectionMenu(false);setSleepOpen(false);setMenuTrack(null);setShowQueue(false);setShowLyrics(false);setPickerName("");setPlaylistPicker(track);}
  function addSelectedToPlaylist(id:string){
    if(!playlistPicker)return;
    apply(l=>addPlaylistTrack(l,id,playlistPicker));setPlaylistPicker(null);setActionNotice("Added "+playlistPicker.title+" to playlist.");
  }
  function queueFromMenu(track:Track,next:boolean){
    if(!canInsert(queue,queueCursorId,track,next))return;
    radioQueueOverrideRef.current=true;const updated=insertManual(queue,queueCursorId,[track],manualQueueIds.current,next);manualQueueIds.current.add(track.id);setQueue(updated);setMenuTrack(null);setActionNotice(next?"Playing next: "+track.title:"Added to queue: "+track.title);
  }
  async function uploadAvatar(file?:File){
    if(!file)return;const request=++avatarRequest.current;const profileId=profile.id;
    try{const avatar=await convertCustomCover(file,160,120_000);if(request===avatarRequest.current)apply(l=>l.activeId===profileId?setProfileAvatar(l,avatar):l);}
    catch(e){if(request===avatarRequest.current)setError(safeError(e));}
    finally{if(avatarInput.current)avatarInput.current.value="";}
  }
  async function uploadCover(file?: File) {
    if (!selected || !file) return;
    try {
      const url = await convertCustomCover(file);
      const id = selected.id;
      apply(l => l.activeId===profile.id ? setPlaylistCover(l,id,url) : l);
    } catch (e) { setError(safeError(e)); }
    finally { if (fileInputRef.current) fileInputRef.current.value = ""; }
  }
  const moodSelect = (mood: Mood) => apply(l => setMood(l,mood));
  // A recent, followed or provider-discovered recording is the featured
  // visual. Never show cover art for one track alongside another track's title.
  const heroTrack = profile.history.find(track=>track.recordingKind!=="video" && track.recordingKind!=="episode") ||
    homeQuickPicks.find(track=>track.recordingKind==="song") || personalizedMix.find(track=>track.recordingKind==="song") ||
    homeQuickPicks[0] || personalizedMix[0] || null;

  const isPersonalPlaylistPage = page==="library" && Boolean(selected) &&
    (libraryView==="all" || libraryView==="playlists");
  const collectionCover=page==="album"&&albumDetail?albumDetail.artwork||(detailTarget?.category==="albums"?detailTarget.artwork:null):page==="providerPlaylist"&&providerPlaylistDetail?providerPlaylistDetail.artwork||(detailTarget?.category==="playlists"?detailTarget.artwork:null):null;
  const pageArtwork=page==="artist"?artistDetail?.artwork:page==="album"||page==="providerPlaylist"?collectionCover:
    isPersonalPlaylistPage ? selected?.customCover || selectedTracks.find(track=>track.artwork)?.artwork :
    page==="new" ? featuredArtists.find(a=>a.artwork)?.artwork :
    page==="home" ? heroTrack?.artwork : null;
  const collectionTitle=page==="album"?albumDetail?.title:page==="artist"?artistDetail?.title:page==="providerPlaylist"?providerPlaylistDetail?.title:isPersonalPlaylistPage?selected?.name:undefined;
  const collectionTracks=page==="album"?albumDetail?.tracks:page==="artist"?artistDetail?.tracks:page==="providerPlaylist"?providerPlaylistDetail?.tracks:isPersonalPlaylistPage?selectedTracks:undefined;
  const collectionContext=isPersonalPlaylistPage&&selected?{id:selected.id,name:selected.name}:page==="providerPlaylist"&&detailTarget&&providerPlaylistDetail?{id:detailTarget.id,name:providerPlaylistDetail.title}:undefined;
  function openCollectionMenu(){setMenuTrack(null);setPlaylistPicker(null);setShowQueue(false);setShowLyrics(false);setSleepOpen(false);setCollectionMenu(true);}
  const ambientEnabled = !network.saveData && profile.preferences.ambientEffects;
  const fullPageAccent = ambientEnabled && (page==="album" || page==="providerPlaylist" || isPersonalPlaylistPage);
  function finishOnboarding(mood:Mood) {
    apply(l => completeOnboarding(setProfileName(l,onboardName),mood));
    setOnboardName("");
  }

  return <ArtworkDataSaver enabled={network.saveData}><AvailabilityContext.Provider value={availability}><TrackActionsContext.Provider value={openTrackActions}><div data-page={page} data-player-mode={active ? session.mode : undefined} data-player-active={Boolean(active)} data-shell={mobileShell?"mobile":"desktop"}
    className={"app breezze-experience" + (motionReduced ? " reduce-motion" : "")}>
    <a className="skip-to-main" href="#main">Skip to main content</a>
    <aside className="sidebar" aria-label="Desktop main navigation">
      <div className="wordmark"><picture>
        <source media="(max-width: 610px)" srcSet="/brand/breezze-symbol-white.svg"/>
        <img src="/brand/breezze-logo-white.svg" alt="Breezze" className="brand-lockup"/>
      </picture></div>
      <nav className="nav-items" aria-label="Primary">
        {DESKTOP_NAV.map(item => <button type="button" key={item.id} aria-label={item.label} title={item.label}
          aria-current={navigationPage === item.id ? "page" : undefined}
          onClick={() => switchPage(item.id)}>
          <Glyph name={item.icon}/><span>{item.label}</span>
        </button>)}
      </nav>
      <DesktopLibraryPanel tracks={trackIndex} artistImages={artistImages} playlists={profile.playlists} favorites={profile.favorites}
        history={profile.history} following={profile.following}
        offlineCount={offlineEntries.length}
        onView={openLibraryView} onCreate={openCreatePlaylist}
        onOpenPlaylist={openSavedPlaylist} onPlay={track=>void play(track)}
        onArtist={openArtistSearch}/>
    </aside>

    <main id="main" className="main" tabIndex={-1} data-artwork-accent={fullPageAccent}>
      {ambientEnabled && pageArtwork && <AmbientArtwork src={pageArtwork} full={fullPageAccent}/>}
      <header className="top-bar">
        <div className="header-title">
          <div className="mobile-brand"><img src="/brand/breezze-logo-white.svg" alt="Breezze"/></div>
          <h1>{page==="home"?"Listen now":page==="new"?"Explore":page==="library"?"Your Library":
            page==="search"?"Search":page==="samples"?"Samples":page==="activity"?"Activity":page==="profile"?(settingsTitle||"Your profile"):page==="recap"?"Breezze Recap":
            page==="artist"?(artistDetail?.title||"Artist"):page==="providerPlaylist"?(providerPlaylistDetail?.title||"Playlist"):albumDetail?.title||"Album"}</h1>
        </div>
        <div className="top-actions">
          <button type="button" className="header-icon mobile-top-search"
            aria-label="Search songs, artists and albums" onClick={()=>switchPage("search")}>
            <Glyph name="search"/>
          </button>
          <button type="button" className="header-icon" aria-label={unread ? unread+" unread activity notifications" : "Activity"}
            onClick={() => switchPage("activity")}><Glyph name="notifications"/>
            {unread>0&&<span className="unread-dot" aria-hidden="true"/>}</button>
          <button type="button" className="profile-button" aria-label="Open profile and settings"
            onClick={() => switchPage("profile")}>{profile.avatar?<img className="header-profile-avatar" src={profile.avatar} alt=""/>:<Glyph name="profile"/>}
            <span className="profile-label">{profile.name}</span></button>
        </div>
      </header>
      {storageWarning && <div className="error" role="alert">Local storage is full or unavailable. Your latest changes may not be saved.</div>}
      {error && <div className="error" role="alert">{error}
        {failedPlaybackVideoId && active?.id===failedPlaybackVideoId && <button
          type="button" onClick={() => setExpandedPlayer(true)}>
          Find another version inside Breezze
        </button>}
        {page==="home"&&<button type="button" onClick={()=>{
          setError(""); lastRefreshRef.current=Date.now();
          setFeedRevision(value=>value+1);
        }}>Retry Home discovery</button>}
        <button type="button" onClick={() => {
          setError(""); setFailedPlaybackVideoId(null);
        }}>Dismiss</button>
      </div>}

      {(page==="home"||page==="new")&&(!network.online||(page==="home"?homeIssue:exploreIssue))&&
        <div className="error" role="status">
          {!network.online?"You’re offline. Your library is still available.":"Couldn’t refresh music. Showing recent results if available."}
          {network.online&&<button type="button" onClick={()=>{
            lastRefreshRef.current=Date.now();setFeedRevision(value=>value+1);
          }}>Retry discovery</button>}
        </div>}
      {page==="recap" && <Suspense fallback={<LoadingDetail label="Loading Breezze Recap"/>}><Recap key={profile.id} rows={profile.recap||[]} enabled={profile.preferences.historyEnabled} reduceMotion={profile.preferences.reduceMotion}
        onClose={()=>switchPage("home")} onSettings={()=>switchPage("profile")} onPlay={track=>void play(track,0,false,undefined,false)}
        onSave={(year,tracks)=>{if(profile.playlists.length>=150&&!profile.playlists.some(list=>list.name==="Breezze Recap "+year))return false;apply(l=>saveRecapPlaylist(l,year,tracks));return true;}}/></Suspense>}
      {page==="home" && <>
        {!active&&savedPlayback&&profile.preferences.historyEnabled&&profile.onboarded&&
          <section className="inline-actions resume-listening" aria-label="Continue listening">
            <button type="button" className="action" onClick={resumeSavedPlayback}>
              <Glyph name="play"/> Resume {savedPlayback.track.title} at {formatClock(savedPlayback.positionSeconds)}
            </button>
            <button type="button" className="action" onClick={clearSavedPlayback}>Clear resume point</button>
          </section>}
        <div className="home-spotlight">
        {loading&&!heroTrack ? <div className="hero premium-featured-hero hero-skeleton" role="status" aria-label="Loading featured music">
          <span className="skeleton skeleton-line"/><span className="skeleton skeleton-title"/>
        </div> : <FeaturedHero track={heroTrack} recent={profile.history.some(t=>t.id===heroTrack?.id)}
          liked={Boolean(heroTrack&&likedIds.has(heroTrack.id))} onLike={track=>apply(l=>toggleFavorite(l,track))}
          onPlay={track=>void play(track)} onDiscover={()=>switchPage("search")}/>}
          <button type="button" className="home-recap-tile" onClick={()=>switchPage("recap")}>
            <span className="home-recap-disc" aria-hidden="true"/>
            <span className="home-recap-caption"><strong>Breezze Recap</strong>
              <span>{new Date().getFullYear()}</span></span><Glyph name="arrow-right"/>
          </button>
        </div>
        <div className="home-browse-controls">
          <div className="mood-scroll" role="group" aria-label="Listening moods">
            {MOODS.map(mood => <button key={mood} type="button"
              aria-pressed={profile.mood===mood} onClick={()=>moodSelect(mood)}>{mood}</button>)}
          </div>
          <button type="button" className="refresh-feed" disabled={loading}
            aria-label="Refresh music recommendations" title="Refresh music"
            onClick={()=>{lastRefreshRef.current=Date.now();setFeedRevision(n=>n+1);}}>
            <Glyph name="refresh"/>
          </button>
        </div>
        {loading && !heroTrack && <LoadingShelves/>}
        {speedDial.length>0 && <HomeSpeedDial tracks={speedDial} pinned={pinnedIds}
          onPlay={play} onPin={togglePin}
          onDiscover={()=>switchPage("search")}/>}
        <HomeQuickPicks tracks={homeQuickPicks} pinned={pinnedIds}
          onPlay={song=>void play(song,0,false,homeQuickPicks)} onPin={togglePin} onPlayAll={playCollection}/>
        <HomeMixRail mixes={homeMixes} savedIds={profile.playlists.map(list=>list.id)}
          libraryFull={profile.playlists.length>=150}
          onPlayMix={mix=>playAutoMix(mix.tracks,{id:"breezze-mix-"+mix.id,name:mix.title})}
          onSaveMix={mix=>{
            apply(l=>saveHomeMix(l,mix.id,mix.title,autoMixOrder(mix.tracks)));
            openSavedPlaylist("breezze-mix-"+mix.id);
          }}/>
        <Shelf title="Listen again" subtitle="Your last plays, ready to revisit"
          tracks={profile.history} onPlay={song=>void play(song,0,false,profile.history)} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>
        <Shelf title="Liked songs" subtitle="Songs you saved to your library"
          tracks={profile.favorites} onPlay={song=>void play(song,0,false,profile.favorites)} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>
        {!!profile.playlists.length && <section className="shelf home-playlists"
          aria-labelledby="home-playlists-heading">
          <div className="home-section-head">
            <div><span className="home-eyebrow">BUILT BY YOU</span>
              <h2 id="home-playlists-heading">Your playlists</h2></div>
            <button className="home-heading-action" type="button"
              onClick={()=>switchPage("library")}>Your Library</button>
          </div>
          <div className="home-playlist-scroll">
            {profile.playlists.slice(0,12).map(list=><button
              className="home-playlist-card" type="button" key={list.id}
              onClick={()=>openSavedPlaylist(list.id)}
              ><span className="visually-hidden">Open playlist </span>
              <span className="home-playlist-art"><PlaylistArtwork playlist={list} tracks={trackIndex}/></span>
              <strong>{list.name}</strong>
              <small>{list.trackIds.length} saved tracks</small>
            </button>)}
          </div>
        </section>}
        {!!personalizedMix.length && <Shelf
          title={profile.favorites.length || historyForRanking.length || profile.following.length
            ? "Made for you" : "Discover something new"}
          tracks={personalizedMix} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>}
        {profile.mood!=="All" && <Shelf title={profile.mood+" discovery"}
          tracks={moodTracks} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>}
        {shelves.filter(shelf=>!(homeQuickPicks.length && shelf.title.trim().toLowerCase()==="quick picks")).map((shelf,index)=><Shelf key={shelf.title+index} title={shelf.title}
          tracks={personalize(shelf.tracks)}
          onPlay={play} activeId={active?.id} onPin={togglePin} pinned={pinnedIds}
          cards={shelf.cards} onCatalog={onCatalogClick}/>)}
        <Shelf title="Global music charts"
          tracks={charts} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>
        <Shelf title="Trending you might like"
          subtitle="Based on your favorite artists and songs"
          tracks={trendingForProfile} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>
        {!!followedMusic.length && <Shelf title="Because you follow these artists"
          subtitle="From artists you follow"
          tracks={personalize(followedMusic)} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>}
        {relatedShelves.map((s,i)=><Shelf key={"related"+i+s.title} title={s.title}
          tracks={s.tracks} onPlay={play} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>)}
        <Shelf title="New albums & singles" tracks={[]} cards={newAlbums} onCatalog={openAlbum} onPlay={play}/>
        <Shelf title="Music videos" tracks={personalize([...newVideos,...chartVideos,...shelves.flatMap(s=>s.videos??[])])}
          onPlay={playVideo} activeId={active?.id}
          onPin={togglePin} pinned={pinnedIds}/>
        <section className="home-genres-section" aria-labelledby="home-genres-title">
          <div className="home-section-head"><div>
            <h2 id="home-genres-title">Moods & genres</h2>
          </div></div>
          <div className="home-genre-scroll">
            {GENRES.map(genre=><button className="home-genre-tile" type="button" key={genre}
              aria-label={"Browse "+genre+" music"} onClick={()=>{
                switchPage("search");setCategory("songs");setSearchText(genre+" music");
              }}><span className="home-genre-mark"><Glyph name="songs" /></span>
                <strong>{genre}</strong></button>)}
          </div>
        </section>
        {!!featuredArtists.length && <section className="shelf artist-spotlight">
          <h2>{profile.following.length?"Artists in your music":"Discover artists"}</h2>
          <div className="artist-grid">{featuredArtists.map((card,i)=><button className="artist-card" type="button"
            key={card.id+i} onClick={()=>openArtist(card)}>
            <span className="artist-photo">{card.artwork?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
              <img src="/brand/breezze-symbol-white.svg" alt=""/>}</span>
            <strong>{card.title}</strong></button>)}</div>
        </section>}
        {trendingForProfile.length>0 && <section className="home-track-list" aria-labelledby="home-tracks-heading">
          <h2 id="home-tracks-heading">More to listen to</h2>
          {trendingForProfile.slice(0,12).map(track=><TrackRow key={track.id} track={track}
            liked={likedIds.has(track.id)} active={active?.id===track.id}
            onLike={song=>apply(l=>toggleFavorite(l,song))}
            onPlay={song=>void play(song,0,false,trendingForProfile)}/>)}
        </section>}
        {!loading&&!shelves.length&&!profile.history.length&&!newMusic.length&&
          <p className="empty">Nothing to play here yet. Search for a song or refresh your music.</p>}
      </>}

      {page==="new" && <>
        {!selectedProviderMood && featuredArtists.length>0 && <section className="explore-portraits" aria-label="Artist spotlight">
          <h2>Artist spotlight</h2>
          <div className="portrait-rail">{featuredArtists.slice(0,8).map(artist=>
            <button type="button" key={artist.id} onClick={()=>openArtist(artist)} aria-label={"Explore "+artist.title}>
              {artist.artwork && <ArtworkImage src={artist.artwork} sizes="(max-width:600px) 52vw, 280px" loading="lazy"/>}
              <span><strong>{artist.title}</strong><Glyph name="arrow-right"/></span>
            </button>)}</div>
        </section>}
        <section className="provider-moods" aria-labelledby="provider-moods-title">
          <div className="home-section-head"><div>
            <h2 id="provider-moods-title">
              {selectedProviderMood?selectedProviderMood.title:"Moods & genres"}
            </h2>
          </div></div>
          {selectedProviderMood&&<button type="button"
            className="provider-mood-back" onClick={()=>setSelectedProviderMood(null)}>
            <Glyph name="arrow-left"/> All moods & genres
          </button>}
          {providerMoodLoading&&<LoadingCards label="Loading categories"/>}
          {providerMoodError&&<div role="alert" className="platform-search-failure">
            <span>{providerMoodError}</span>
            <button type="button" onClick={()=>setProviderMoodRevision(x=>x+1)}>
              <Glyph name="refresh"/> Retry
            </button></div>}
          {!selectedProviderMood
            ?<ExploreMoodGrid categories={providerMoods} cache={publicMoodCache.current} onSelect={setSelectedProviderMood}/>
            :<div className="provider-mood-results">
              {providerMoodShelves.map((shelf,index)=><div key={shelf.title+"-"+index}>
                {!!shelf.tracks.length&&<Shelf title={shelf.title} tracks={shelf.tracks}
                  onPlay={play} activeId={active?.id}/>}
                {!!shelf.cards?.length&&<section className="shelf">
                  <h3>{shelf.title}</h3>
                  <div className="catalog-grid">{shelf.cards.map(card=>
                    <button type="button" key={card.id} className="catalog-card"
                      onClick={()=>onCatalogClick(card)}>
                      <span className="catalog-art">{card.artwork
                        ?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:<Glyph name="albums"/>}</span>
                      <strong>{card.title}</strong><small>{card.subtitle}</small>
                    </button>)}</div>
                </section>}
              </div>)}
              {!providerMoodLoading&&!providerMoodError&&!providerMoodShelves.length&&
                <p className="empty">There are no playlists in this category yet.</p>}
            </div>}
        </section>
        <div className="platform-explore-actions">
          <button type="button" className="platform-samples-tile"
            onClick={()=>switchPage("samples")}>
            <span><Glyph name="samples"/> Music videos</span>
            <strong>Samples</strong>
            <small>Browse and watch music videos.</small>
            <Glyph name="chevron-right"/>
          </button>
          <button type="button" className="platform-explore-search"
            onClick={()=>{switchPage("search");setCategory("songs");}}>
            <Glyph name="search"/> Search songs, artists and albums
          </button>
        </div>
        {loading&&!newMusic.length&&<LoadingShelves/>}
        {!!newAlbums.length&&<section className="shelf" aria-label="Fresh album releases">
          <h2>Fresh albums & singles</h2>
          <div className="catalog-grid">{newAlbums.map(item=><button
            className="catalog-card" key={item.id} type="button" onClick={()=>openAlbum(item)}>
            <span className="catalog-art">{item.artwork?<ArtworkImage src={item.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
              <Glyph name="albums"/>}</span>
            <strong>{item.title}</strong><small>{item.subtitle}</small>
          </button>)}</div>
        </section>}
        <Shelf title="Trending songs" tracks={newMusic} onPlay={play} activeId={active?.id}/>
        <Shelf title="New music videos" tracks={newVideos} onPlay={playVideo} activeId={active?.id}/>
        <Shelf title="Global song chart" tracks={charts} onPlay={play} activeId={active?.id}/>
        <Shelf title="Global music video chart" tracks={chartVideos} onPlay={playVideo} activeId={active?.id}/>
      </>}

      {page==="samples" && <MobileSamples
        cards={sampleCards} loading={sampleLoading} error={sampleError}
        onPlay={playVideo}
        onLike={track=>apply(l=>toggleFavorite(l,track))}
        liked={likedIds} onBrowse={()=>{
          switchPage("search");setSearchProvider("ytmusic");setCategory("videos");setSearchText("");
        }}
        onRetry={()=>setSampleRevision(x=>x+1)}/>}

      {page==="search" && <section>
        <label htmlFor="music-search" className="search-label">Search music</label>
        <form className="search-controls" onSubmit={event=>{
          event.preventDefault();
          submitSearch(visibleSuggestions[activeSuggestion]??searchText);
        }}>
          <div className="search-box"><Glyph name="search"/>
            <input id="music-search" type="search" role="combobox" autoComplete="off"
              aria-autocomplete="list" aria-expanded={visibleSuggestions.length>0}
              aria-controls={visibleSuggestions.length?searchListId:undefined}
              aria-activedescendant={visibleSuggestions[activeSuggestion]?searchListId+"-"+activeSuggestion:undefined}
              placeholder="Songs, artists, albums or a track link"
              value={searchText}
              onFocus={()=>{setSearchFocused(true);setDismissedSuggestions("");}}
              onBlur={()=>setSearchFocused(false)}
              onChange={event=>{
                setActiveSuggestion(-1);setDismissedSuggestions("");
                setSearchText(event.target.value);
              }}
              onKeyDown={event=>{
                if(event.nativeEvent.isComposing||!visibleSuggestions.length)return;
                if(event.key==="Escape"){
                  event.preventDefault();setDismissedSuggestions(searchQuery);setActiveSuggestion(-1);
                }else if(event.key==="ArrowDown"||event.key==="ArrowUp"){
                  event.preventDefault();
                  setActiveSuggestion(index=>{
                    const count=visibleSuggestions.length;
                    if(index<0)return event.key==="ArrowDown"?0:count-1;
                    return (index+(event.key==="ArrowDown"?1:count-1))%count;
                  });
                }
              }}/>
          </div>
          {visibleSuggestions.length>0&&<ul className="search-suggestions" id={searchListId}
            role="listbox" aria-label="Search suggestions">
            {visibleSuggestions.map((suggestion,index)=><li key={suggestion} id={searchListId+"-"+index}
              role="option" aria-selected={index===activeSuggestion}
              onMouseDown={event=>event.preventDefault()}
              onClick={()=>submitSearch(suggestion)}>
              <Glyph name="search"/><span>{suggestion}</span>
            </li>)}
          </ul>}
        </form>
        {soundCloudUrl && <section aria-label="SoundCloud playback">
          {soundCloudTrack === soundCloudUrl
            ? <><iframe title="SoundCloud player" width="100%" height="166"
                src={"https://w.soundcloud.com/player/?url="+encodeURIComponent(soundCloudUrl)}
                allow="autoplay" /><button type="button" onClick={()=>setSoundCloudTrack("")}>Close SoundCloud player</button></>
            : <button type="button" disabled={working} onClick={()=>{
                player.current?.pause();
                setSoundCloudTrack(soundCloudUrl);
              }}>Open SoundCloud player</button>}
        </section>}
        <div className="filter-scroll" role="group" aria-label="Music sources">
          <button type="button" aria-pressed={searchProvider==="all"}
            onClick={()=>{setSearchProvider("all");setCategory("songs");}}>All sources</button>
          <button type="button" aria-pressed={searchProvider==="ytmusic"}
            onClick={()=>setSearchProvider("ytmusic")}>YouTube Music</button>
          <button type="button" aria-pressed={searchProvider==="internet_archive"}
            onClick={()=>{setSearchProvider("internet_archive");setCategory("songs");}}>
            Open music · no login</button>
          {addonEnabled&&<button type="button" aria-pressed={searchProvider==="addon"} onClick={()=>{setSearchProvider("addon");setCategory("songs");}}>Connected music source</button>}
          <button type="button" aria-pressed={searchProvider==="wikimedia_commons"}
            onClick={()=>{setSearchProvider("wikimedia_commons");setCategory("songs");}}>Commons · open license</button>
        </div>
        {searchProvider==="internet_archive"&&<label><input type="checkbox" checked={publicDomainOnly}
          onChange={event=>setPublicDomainOnly(event.target.checked)}/> Public domain and CC0 only</label>}
        {searchProvider==="internet_archive"&&<p className="search-source-note">
          Open-licensed Archive recordings. Actual playback depends on the file and your device.
        </p>}
        {youtubeSearch&&<div className="filter-scroll" role="group" aria-label="Result types">
          {(["songs","videos","artists","albums","playlists"] as CatalogCategory[]).map(item=>
            <button key={item} type="button" aria-pressed={category===item}
              onClick={()=>setCategory(item)}>
              {item[0].toUpperCase()+item.slice(1)}</button>)}
        </div>}
        {hasSearch&&searchReady&&searchError&&<div className="platform-search-failure" role="alert">
          <span>{allSongSearch?"YouTube Music: ":""}{searchError}</span>
          <button type="button" onClick={()=>setSearchRevision(value=>value+1)}>
            <Glyph name="refresh"/> Retry search
          </button>
        </div>}
        {hasSearch&&searchProvider==="all"&&category==="songs"&&openMatches.key===searchKey&&
          <section className="vertical-results" aria-label="Catalog availability">
            <p className="search-source-note">Results from multiple catalogs. Different recordings keep their own identities.</p>
            {publisherMatches.key===searchKey&&publisherMatches.status==="unavailable"&&<p className="search-source-note">Publisher catalog couldn’t be reached. Other sources can still return music.</p>}
            {OPEN_SEARCH_SOURCES.map(source=>{
              const result=openMatches.sources[source];
              if(!result)return null;
              const label=source==="internet_archive"?"Internet Archive":"Commons";
              return <div key={source} className="search-source-note">
                {result.status==="loading"?<span role="status">Searching {label}…</span>:
                  result.status==="unavailable"?<span>{label} couldn’t be reached. Other results are still available.</span>:
                  <span>{label}: {result.tracks.length} recordings</span>}
                {result.status==="ready"&&<button className="action" type="button" onClick={()=>{
                  setSearchProvider(source);setCategory("songs");
                }}>Browse {label}</button>}
                {source==="internet_archive"&&(result.nextPage!=null||result.moreError)&&<button className="action" type="button" disabled={result.moreLoading} onClick={()=>{
                  if(searchWork.current?.key===searchKey)searchWork.current.loadArchiveNext();
                }}>{result.moreLoading?"Loading more open recordings…":result.moreError?"Retry open recordings page":"Load more open recordings"}</button>}
                {source==="wikimedia_commons"&&(result.hasMore||result.moreError)&&<button className="action" type="button" disabled={result.moreLoading} onClick={()=>{
                  if(searchWork.current?.key===searchKey)searchWork.current.loadCommonsNext();
                }}>{result.moreLoading?"Loading more Commons recordings…":result.moreError?"Retry Commons recordings page":"Load more Commons recordings"}</button>}
              </div>;
            })}
          </section>}
        {!searchQuery?<div>
          <h2>Explore moods & genres</h2><div className="genre-grid">{MOODS.filter(m=>m!=="All").map(m=>
            <button type="button" key={m} onClick={() => {setSearchText(m+" music");setCategory("songs");}}>
              <Glyph name="sparkles"/>{m}</button>)}</div>
          <Shelf title="Popular songs" tracks={newMusic} onPlay={play} activeId={active?.id}/>
        </div>:soundCloudUrl?null:showSearchLoading?(category==="songs"
          ? <LoadingRows label="Searching live music results"/>
          : <LoadingCards label="Searching live music results" circular={category==="artists"}/>):<>
          {category==="songs"?<div className="vertical-results">
            {publisherTracks.length>0&&<section aria-label="Publisher-authorized recordings"><h2>Publisher-authorized recordings</h2><p className="search-source-note">Independent licensed sources. Playback depends on the media host and your device.</p>{publisherTracks.map(track=><TrackRow key={track.id} track={track} active={active?.id===track.id} onPlay={song=>void play(song,0,false,visibleSongs)} onCheck={checkAudio} checking={checkingAudio===track.id} liked={likedIds.has(track.id)} onLike={t=>apply(l=>toggleFavorite(l,t))}/>)}</section>}
            <h2>{searchProvider==="addon"?"Connected music source":searchProvider==="wikimedia_commons"?"Commons recordings":searchProvider==="internet_archive"?"Open-licensed music":searchProvider==="all"?"Songs · All sources":"Songs"}</h2>{visibleSongs.filter(track=>!publisherIds.has(track.id)).map(track=><TrackRow key={track.id} track={track} active={active?.id===track.id}
              onPlay={song=>void play(song,0,false,visibleSongs)} onCheck={checkAudio} checking={checkingAudio===track.id} liked={likedIds.has(track.id)}
              onLike={t=>apply(l=>toggleFavorite(l,t))}/>)}
            <p className="audio-check-message" role="status">{checkMessage}</p>
            {allSongSearch&&searching&&<p role="status" className="search-source-note">Searching YouTube Music…</p>}
            {!searching&&!openSearchPending&&!searchError&&!visibleSongs.length&&<p className="empty">No songs found for this search.</p>}
          </div>:<section className="shelf"><h2>{category[0].toUpperCase()+category.slice(1)}</h2>
            <div className="catalog-grid">{catalogResults.map(c=><button className="catalog-card" type="button"
              key={c.id} onClick={()=>onCatalogClick(c)}>
              <span className={"catalog-art"+(c.category==="artists"?" circular":"")}>
                {c.artwork?<ArtworkImage src={c.artwork} sizes="(max-width:660px) 42vw, 180px"/>:<Glyph name={c.category==="artists"?"artists":"albums"}/>}
              </span><strong>{c.title}</strong><small>{c.subtitle}</small></button>)}</div>
            {!searching&&!searchError&&!catalogResults.length&&<p className="empty">No results found in this category.</p>}
          </section>}
          {searchMoreError&&<p className="platform-search-failure" role="alert">{searchMoreError}</p>}
          {searchNextPage!==null&&<div className="search-pagination">
            <button type="button" className="action" disabled={searchMoreLoading}
              onClick={()=>{
                if(searchWork.current?.key===searchKey)searchWork.current.loadNext(searchNextPage);
              }}>{searchMoreLoading?"Loading more…":searchMoreError?"Retry next page":allSongSearch?"Load more YouTube Music results":"Load more results"}</button>
            {searchMoreLoading&&<span role="status" className="placeholder-sr">Loading the next results page</span>}
          </div>}
          {category!=="artists"&&artistResults.length>0&&<section className="shelf">
            <h2>Artists</h2><div className="catalog-grid">
              {artistResults.slice(0,6).map(c=><button className="catalog-card" type="button" key={c.id}
                onClick={()=>openArtist(c)}>
                <span className="catalog-art circular">{c.artwork?<ArtworkImage src={c.artwork} sizes="(max-width:660px) 42vw, 180px"/>:<Glyph name="artists"/>}</span>
                <strong>{c.title}</strong><small>Artist</small></button>)}
            </div></section>}
        </>}
      </section>}

      {page==="library" && <section className="platform-library-screen">
        <div className="library-toolbar"><h2>Your Library</h2>
          <span>Saved on this device · {profile.name}</span></div>
        <div className="platform-library-tabs" role="group" aria-label="Library subsections">
          {(["all","playlists","songs","albums","artists","liked","history","downloads"] as LibraryView[]).map(view=>
            <button type="button" key={view} aria-pressed={libraryView===view}
              onClick={()=>{setLibraryView(view);setSelectedPlaylist(null);setRenameValue("");}}>
              {libraryViewLabel(view)}
            </button>)}
        </div>
        {(libraryView==="all"||libraryView==="playlists")&&!selected&&<section className="playlist-folder-panel" aria-label="Playlist folders">
          <div className="section-toolbar"><h3>Playlist folders</h3><span>{folders.length} / 50</span></div>
          <div className="folder-tabs" role="group" aria-label="Filter playlists by folder"><button type="button" className="action" aria-pressed={folderView===""} onClick={()=>{setFolderView("");setFolderRename("");}}>All playlists</button><button type="button" className="action" aria-pressed={folderView==="unfiled"} onClick={()=>{setFolderView("unfiled");setFolderRename("");}}>Unfiled</button>{folders.map(folder=><button type="button" key={folder.id} className="action" aria-pressed={folderView===folder.id} onClick={()=>{setFolderView(folder.id);setFolderRename("");}}><Glyph name="folder"/> {folder.name} <small>{profile.playlists.filter(list=>list.folderId===folder.id).length}</small></button>)}</div>
          <form className="create-inline" onSubmit={event=>{event.preventDefault();if(!folderNameValid)return;apply(l=>createPlaylistFolder(l,folderName));setFolderName("");}}><label htmlFor="new-folder-name">New folder</label><div><input id="new-folder-name" maxLength={80} value={folderName} placeholder="Folder name" onChange={e=>setFolderName(e.target.value)}/><button type="submit" className="action" disabled={!folderNameValid}><Glyph name="plus"/> Create folder</button></div></form>
          {selectedFolder&&<div className="folder-edit"><form className="create-inline" onSubmit={e=>{e.preventDefault();if(!folderRename.trim()||folders.some(f=>f.id!==selectedFolder.id&&f.name.toLocaleLowerCase()===folderRename.trim().toLocaleLowerCase()))return;apply(l=>renamePlaylistFolder(l,selectedFolder.id,folderRename));setFolderRename("");}}><label htmlFor="folder-rename">Rename folder</label><div><input id="folder-rename" maxLength={80} value={folderRename} placeholder={selectedFolder.name} onChange={e=>setFolderRename(e.target.value)}/><button type="submit" className="action" disabled={!folderRename.trim()||folders.some(f=>f.id!==selectedFolder.id&&f.name.toLocaleLowerCase()===folderRename.trim().toLocaleLowerCase())}>Save folder name</button></div></form><button type="button" className="danger-action" onClick={()=>{if(window.confirm("Delete folder "+selectedFolder.name+"? Its playlists will move to Unfiled.")){apply(l=>deletePlaylistFolder(l,selectedFolder.id));setFolderView("");setFolderRename("");}}}>Delete folder</button></div>}
        </section>}
        {(libraryView==="all"||libraryView==="playlists")&&!selected&&
        <form className="create-inline" onSubmit={event=>{event.preventDefault();createList();}}>
          <label htmlFor="playlist-name">Create a playlist</label>
          <div><input id="playlist-name" value={newPlaylistName} maxLength={80}
            placeholder="Playlist name" onChange={e=>setNewPlaylistName(e.target.value)}/>
            <button type="submit" className="primary-action" disabled={!newPlaylistName.trim()||profile.playlists.length>=150}>
              <Glyph name="plus"/> Create</button></div>
          {profile.playlists.length>=150&&<p className="empty" role="status">Playlist limit reached (150). Delete a playlist to create another.</p>}
        </form>}
        {(libraryView==="all"||libraryView==="playlists")&&!selected&&<PlaylistImport key={profile.id} disabled={profile.playlists.length>=150} onImport={data=>apply(l=>currentProfile(l).id===profile.id?importPortablePlaylist(l,data.name,data.tracks):l)}/>}
        {(libraryView==="all"||libraryView==="playlists")&&(selected ? <section className="playlist-detail">
          <button className="text-back" type="button" onClick={()=>{setSelectedPlaylist(null);setRenameValue("");}}>
            <Glyph name="chevron-left"/> All playlists</button>
          <div className="playlist-head">
            <div className="playlist-large-cover"><PlaylistArtwork playlist={selected} tracks={trackIndex}/></div>
            <div className="playlist-edit"><span className="eyebrow">YOUR PLAYLIST</span>
              <h2>{selected.name}</h2><p>{selected.trackIds.length} tracks · {profile.name}</p><button type="button" className="action collection-more" aria-label="More playlist options" onClick={openCollectionMenu}><Glyph name="ellipsis"/> More</button>{selected.description&&<p className="playlist-description">{selected.description}</p>}
              {selectedTracks.length>0&&<button type="button" className="primary-action"
                onClick={()=>playCollection(selectedTracks,{id:selected.id,name:selected.name})}><Glyph name="play"/> Play playlist</button>}
              <div className="collection-extra-actions"><button type="button" className="action" disabled={selectedTracks.length<2} onClick={()=>shuffleCollection(selectedTracks,{id:selected.id,name:selected.name})}><Glyph name="shuffle"/> Shuffle playlist</button><button type="button" className="action" disabled={!canQueueCollection(selectedTracks)} onClick={()=>queueCollection(selectedTracks)}><Glyph name="queue"/> Add playlist to queue</button></div>
              {selectedTracks.length>1&&<button type="button" className="action"
                onClick={()=>playAutoMix(selectedTracks,{id:selected.id,name:selected.name})}>Play AutoMix</button>}
              <button type="button" className="action" aria-pressed={playlistEditMode} onClick={()=>{setPlaylistFilter("");setPlaylistEditMode(v=>!v);}}><Glyph name="sliders"/> {playlistEditMode?"Done editing":"Edit playlist tracks"}</button>
              <button type="button" className="action" disabled={profile.playlists.length>=150} onClick={()=>{apply(l=>duplicatePlaylist(l,selected.id));setActionNotice("Created a copy of "+selected.name+".");}}><Glyph name="plus"/> Duplicate playlist</button>
              <PlaylistExport name={selected.name} tracks={selectedTracks}/>
              {selectedTracks.length<selected.trackIds.length&&<small>Export includes only recordings with saved metadata.</small>}
              <form className="create-inline playlist-description-form" onSubmit={event=>{event.preventDefault();apply(l=>setPlaylistDescription(l,selected.id,playlistDescription));}}><label htmlFor="playlist-description">Description</label><textarea id="playlist-description" maxLength={500} rows={3} value={playlistDescription} onChange={e=>setPlaylistDescriptionDraft(e.target.value)} placeholder="Describe this playlist"/><div><small>{playlistDescription.length} / 500</small><button type="submit" className="action" disabled={playlistDescription.trim()===(selected.description??"")}>Save description</button></div></form>
              <label htmlFor="playlist-folder-select">Folder</label><select id="playlist-folder-select" className="playlist-folder-select" value={selected.folderId??""} onChange={e=>{const id=e.target.value;apply(l=>movePlaylistToFolder(l,selected.id,id||null));}}><option value="">Unfiled</option>{folders.map(folder=><option value={folder.id} key={folder.id}>{folder.name}</option>)}</select>
              <label htmlFor="rename-playlist">Rename</label>
              <div className="inline-actions"><input id="rename-playlist" value={renameValue}
                placeholder={selected.name} onChange={e=>setRenameValue(e.target.value)}/>
                <button type="button" className="action" disabled={!renameValue.trim()}
                  onClick={()=>{apply(l=>renamePlaylist(l,selected.id,renameValue));setRenameValue("");}}>Save</button></div>
              <div className="inline-actions">
                <button type="button" className="action" onClick={()=>fileInputRef.current?.click()}>
                  <Glyph name="camera"/> Upload cover</button>
                {selected.customCover&&<button type="button" className="action"
                  onClick={()=>apply(l=>setPlaylistCover(l,selected.id,null))}>Reset cover</button>}
                <button type="button" className="danger-action" onClick={()=>{if(window.confirm("Delete playlist "+selected.name+"? This removes the playlist, not your liked songs.")){apply(l=>deletePlaylist(l,selected.id));setSelectedPlaylist(null);}}}>
                  <Glyph name="trash"/> Delete</button>
              </div>
              <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp"
                className="visually-hidden" aria-label="Upload a custom playlist cover"
                onChange={event=>void uploadCover(event.target.files?.[0])}/>
            </div>
          </div>
          <div className="vertical-results"><div className="section-toolbar"><h3>Tracks</h3>{playlistEditMode&&<span>Editing order</span>}</div>
            {!playlistEditMode&&<label className="playlist-track-search">Find in this playlist<input type="search" value={playlistFilter} onChange={e=>setPlaylistFilter(e.target.value)} placeholder="Search title or artist"/></label>}
            {selectedTracks.filter(t=>playlistEditMode||`${t.title} ${t.artist}`.toLocaleLowerCase().includes(playlistFilter.trim().toLocaleLowerCase())).map(t=><div key={t.id} className="playlist-track">
              <TrackRow track={t} active={active?.id===t.id} onPlay={song=>void play(song,0,false,selectedTracks,true,"audio","primary",{id:selected.id,name:selected.name})}/>
              {playlistEditMode&&<div className="playlist-reorder" role="group" aria-label={"Reorder "+t.title}><button type="button" className="icon-plain" aria-label={"Move "+t.title+" earlier"} disabled={selected.trackIds.indexOf(t.id)<=0} onClick={()=>apply(l=>reorderPlaylistTrack(l,selected.id,t.id,-1))}><Glyph name="chevron-up"/></button><button type="button" className="icon-plain" aria-label={"Move "+t.title+" later"} disabled={selected.trackIds.indexOf(t.id)>=selected.trackIds.length-1} onClick={()=>apply(l=>reorderPlaylistTrack(l,selected.id,t.id,1))}><Glyph name="chevron-down"/></button></div>}
              <button type="button" className="icon-plain" aria-label={"Remove "+t.title+" from playlist"}
                onClick={()=>apply(l=>removePlaylistTrack(l,selected.id,t.id))}><Glyph name="close"/></button>
            </div>)}
            {selectedTracks.length>0&&!playlistEditMode&&playlistFilter.trim()&&!selectedTracks.some(t=>`${t.title} ${t.artist}`.toLocaleLowerCase().includes(playlistFilter.trim().toLocaleLowerCase()))&&<p className="empty">No matching tracks. <button type="button" className="action" onClick={()=>setPlaylistFilter("")}>Clear search</button></p>}
            {!selectedTracks.length&&<p className="empty">No songs yet. Use a song’s options menu to add it to this playlist.</p>}
          </div>
        </section>:<div className="playlist-grid">
          {visiblePlaylists.map(list=><button type="button" className="playlist-card" key={list.id}
            onClick={()=>{setSelectedPlaylist(list.id);setRenameValue("");}}>
            <div className="playlist-cover"><PlaylistArtwork playlist={list} tracks={trackIndex}/></div>
            <strong>{list.name}</strong><span>{list.trackIds.length} songs</span></button>)}
          {!visiblePlaylists.length&&<p className="empty">No playlists here yet. Create one or move an existing playlist to this folder.</p>}
        </div>)}
        {(libraryView==="albums" || (libraryView==="all" && profile.albums.length>0)) &&
          <section className="vertical-results" aria-label="Saved albums"><h2>Saved albums</h2>
            {profile.albums.length ? <div className="catalog-grid">{profile.albums.map(album=>
              <button type="button" className="catalog-card" key={album.id} onClick={()=>openAlbum({
                id:album.id,title:album.title,subtitle:album.artist,artwork:album.artwork,category:"albums",playable:false
              })}><span className="catalog-art">{album.artwork ? <ArtworkImage src={album.artwork} sizes="(max-width:660px) 42vw, 180px"/> : <Glyph name="albums"/>}</span>
                <strong>{album.title}</strong><small>{album.artist}</small></button>)}</div> :
              <p className="empty">Albums you save appear here. <button type="button" className="action"
                onClick={()=>{switchPage("search");setSearchProvider("ytmusic");setCategory("albums");}}>Find albums</button></p>}
          </section>}
        {libraryView==="songs"&&<section className="vertical-results"><h2>Saved songs</h2>
          <div className="library-song-tools"><label>Filter saved songs<input type="search" value={libraryFilter} placeholder="Find title or artist" onChange={e=>setLibraryFilter(e.target.value)}/></label><label>Sort by<select value={librarySort} onChange={e=>{const v=e.target.value;if(v==="default"||v==="title"||v==="artist")setLibrarySort(v);}}><option value="default">Library order</option><option value="title">Title A–Z</option><option value="artist">Artist A–Z</option></select></label></div>
          {visibleSavedSongs.map(track=><TrackRow key={track.id} track={track} active={track.id===active?.id}
            liked={likedIds.has(track.id)} onPlay={song=>void play(song,0,false,visibleSavedSongs)}
            onLike={song=>apply(l=>toggleFavorite(l,song))}/>)}
          {savedSongs.length>0&&!visibleSavedSongs.length&&<p className="empty">No saved songs match this filter. <button type="button" className="action" onClick={()=>setLibraryFilter("")}>Clear filter</button></p>}
          {!savedSongs.length && <p className="empty">Like a song, pin it, or add it to a playlist to find it here.
            <button className="action" type="button" onClick={()=>switchPage("search")}>Find songs</button></p>}
        </section>}
        {(libraryView==="all"||libraryView==="downloads")&&
          <OfflineLibraryPanel key={profile.id} entries={offlineEntries} loading={offlineLoading}
            busy={offlineBusy} error={offlineError}
            onImport={file=>void importOfflineFile(file)}
            onPlay={playOfflineFile} onExport={entry=>void exportOfflineFile(entry)}
            onRemove={entry=>void deleteOfflineFile(entry)}/>}
        {(libraryView==="all"||libraryView==="liked")&&
          <section className="platform-library-subsection">
            <Shelf title="Liked Songs" tracks={profile.favorites} onPlay={song=>void play(song,0,false,profile.favorites)} activeId={active?.id}/>
            {!profile.favorites.length&&<p className="empty">
              Save your favorite songs here.
              <button type="button" className="action" onClick={()=>switchPage("search")}>Find music</button>
            </p>}
          </section>}
        {(libraryView==="all"||libraryView==="history")&&
        <section className="vertical-results"><h2>Recently played</h2>
          {profile.history.map(t=><TrackRow key={t.id} track={t} active={active?.id===t.id}
            liked={likedIds.has(t.id)} onPlay={song=>void play(song,0,false,profile.history)} onLike={song=>apply(l=>toggleFavorite(l,song))}/>)}
          {!profile.history.length&&<p className="empty">Listening history is empty.</p>}
        </section>}
        {(libraryView==="all"||libraryView==="artists")&&
          <section className="platform-followed-artists">
            <div className="home-section-head"><div><h2>Following artists</h2>
              <p>Artists you follow</p></div></div>
            {profile.following.length ? <div className="platform-followed-artists-list">
              {profile.following.map(name=><button type="button" key={name}
                onClick={()=>openArtistSearch(name)}>
                <span className="platform-artist-avatar">{artistImages.get(name.toLowerCase())
                  ? <img src={artistImages.get(name.toLowerCase())!} alt=""/> : <Glyph name="artists"/>}</span>
                <span><strong>{name}</strong><small>View artist</small></span>
                <Glyph name="chevron-right"/>
              </button>)}
            </div> : <p className="empty">Follow artists from Search to see them here.</p>}
          </section>}
      </section>}

      {page==="artist"&&<section className="detail-screen">
        <button type="button" className="text-back" onClick={leaveDetail}><Glyph name="chevron-left"/> Back</button>
        {artistDetail?<><div className="detail-hero">
          <div className="detail-art circular">{artistDetail.artwork?<ArtworkImage src={artistDetail.artwork} sizes="(max-width:660px) 120px, 190px" loading="eager"/>:
            <Glyph name="artists"/>}</div><div><span className="eyebrow">ARTIST</span>
              <h2>{artistDetail.title}</h2>
              <button type="button" className="action collection-more" aria-label="More artist options" onClick={openCollectionMenu}><Glyph name="ellipsis"/> More</button>
              <button type="button" className="primary-action"
                onClick={()=>apply(l=>followArtist(l,artistDetail.title))}>
                <Glyph name={profile.following.includes(artistDetail.title)?"check":"plus"}/>
                {profile.following.includes(artistDetail.title)?"Following":"Follow artist"}
              </button></div></div>
          <div className="platform-artist-actions">
            <button type="button" className="primary-action"
              disabled={!artistDetail.tracks.length}
              onClick={()=>playCollection(artistDetail.tracks)}>
              <Glyph name="play"/> Play popular tracks
            </button>
          </div>
          <Shelf title="Popular songs" tracks={artistDetail.tracks}
            onPlay={song=>void play(song,0,false,artistDetail.tracks)} activeId={active?.id}/>
          {!!artistDetail.videos.length&&<Shelf title="Music videos"
            subtitle="Open video playback inside Breezze" tracks={artistDetail.videos}
            onPlay={playVideo} activeId={active?.id}/>}
          {!!artistDetail.albums.length&&<section className="shelf" aria-label="Artist albums">
            <h2>Albums</h2><div className="catalog-grid">
              {artistDetail.albums.map(card=><button type="button" className="catalog-card"
                key={card.id} onClick={()=>openAlbum(card)}>
                <span className="catalog-art">{card.artwork?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
                  <Glyph name="albums"/>}</span>
                <strong>{card.title}</strong><small>{card.subtitle}</small>
              </button>)}
            </div>
          </section>}
          {!!artistDetail.singles.length&&<section className="shelf" aria-label="Artist singles">
            <h2>Singles & EPs</h2><div className="catalog-grid">
              {artistDetail.singles.map(card=><button type="button" className="catalog-card"
                key={card.id} onClick={()=>openAlbum(card)}>
                <span className="catalog-art">{card.artwork?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
                  <Glyph name="albums"/>}</span>
                <strong>{card.title}</strong><small>{card.subtitle}</small>
              </button>)}
            </div>
          </section>}
          {!!artistDetail.availableMore.length&&<section className="artist-more-discography"
            aria-label="Full artist discography">
            <h2>More from {artistDetail.title}</h2>
            <div className="artist-more-actions" role="group" aria-label="Full releases">
              {artistDetail.availableMore.map(kind=><button type="button" key={kind}
                aria-pressed={artistMore?.kind===kind||artistMoreLoading===kind}
                disabled={artistMoreLoading!==null}
                onClick={()=>loadArtistMore(kind)}>
                <Glyph name={kind==="songs"||kind==="videos"?"songs":"albums"}/>
                See all {kind}
              </button>)}
            </div>
            {artistMoreLoading&&<LoadingShelves count={1} label={"Loading more "+artistMoreLoading}/>}
            {artistMoreError&&<div role="alert" className="platform-search-failure">
              <span>{artistMoreError}</span>
              <button type="button" onClick={()=>{
                if(artistMoreLoading)return;
                // Last choice stays available for another attempt below.
                setArtistMoreError(null);
              }}>Dismiss error</button>
            </div>}
            {artistMore&&<div className="artist-more-results">
              {artistMore.tracks.length>0&&<Shelf
                title={"All "+artistMore.kind} tracks={artistMore.tracks}
                onPlay={artistMore.kind==="videos"?playVideo:play} activeId={active?.id}/>}
              {artistMore.cards.length>0&&<div className="catalog-grid">
                {artistMore.cards.map(card=><button type="button"
                  key={card.id} className="catalog-card" onClick={()=>openAlbum(card)}>
                  <span className="catalog-art">{card.artwork
                    ?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:<Glyph name="albums"/>}</span>
                  <strong>{card.title}</strong><small>{card.subtitle}</small>
                </button>)}
              </div>}
              {!artistMore.tracks.length&&!artistMore.cards.length&&
                <p className="empty">No more releases to show.</p>}
            </div>}
          </section>}
          {!!artistDetail.relatedArtists.length&&<section className="shelf"
            aria-label="Fans also like">
            <h2>Fans also like</h2><div className="artist-grid">
              {artistDetail.relatedArtists.map(card=><button type="button"
                className="artist-card" key={card.id} onClick={()=>openArtist(card)}>
                <span className="artist-photo">{card.artwork?<ArtworkImage src={card.artwork} sizes="(max-width:660px) 42vw, 180px"/>:
                  <Glyph name="artists"/>}</span>
                <strong>{card.title}</strong>
              </button>)}
            </div>
          </section>}
        </>:detailError?<div className="platform-detail-failure" role="alert">
          <h2>Artist information unavailable</h2><p>{detailError}</p>
          <button type="button" className="primary-action" onClick={retryDetail}>
            <Glyph name="refresh"/> Retry artist
          </button>
        </div>:<LoadingDetail label="Loading artist information" circular/>}
      </section>}
      {page==="album"&&<section className="detail-screen">
        <button type="button" className="text-back" onClick={leaveDetail}><Glyph name="chevron-left"/> Back</button>
        {albumDetail?<><div className="detail-hero">
          <div className="detail-art">{collectionCover?<ArtworkImage src={collectionCover} sizes="(max-width:660px) 120px, 190px" loading="eager"/>:
            <Glyph name="albums"/>}</div><div><span className="eyebrow">ALBUM</span><h2>{albumDetail.title}</h2><button type="button" className="action collection-more" aria-label="More album options" onClick={openCollectionMenu}><Glyph name="ellipsis"/> More</button></div></div>
          <div className="platform-artist-actions">
            <button type="button" className="primary-action"
              disabled={!albumDetail.tracks.length}
              onClick={()=>playCollection(albumDetail.tracks)}>
              <Glyph name="play"/> Play album
            </button>
            <button type="button" className="action" disabled={albumDetail.tracks.length<2} onClick={()=>shuffleCollection(albumDetail.tracks)}><Glyph name="shuffle"/> Shuffle album</button>
            <button type="button" className="action" disabled={!canQueueCollection(albumDetail.tracks)} onClick={()=>queueCollection(albumDetail.tracks)}><Glyph name="queue"/> Add album to queue</button>
            {detailTarget&&<button type="button" className="action" aria-pressed={profile.albums.some(a=>a.id===detailTarget.id)}
              onClick={()=>apply(l=>toggleSavedAlbum(l,{id:detailTarget.id,title:albumDetail.title,
                artwork:albumDetail.artwork||detailTarget.artwork,artist:detailTarget.subtitle}))}>
              <Glyph name={profile.albums.some(a=>a.id===detailTarget.id)?"check":"plus"}/>
              {profile.albums.some(a=>a.id===detailTarget.id)?"Saved album":"Save album"}
            </button>}
          </div>
          <section className="vertical-results collection-tracklist" aria-label="Album tracklist"><h2>Tracklist</h2>
            {albumDetail.tracks.map((song,index)=><div className="collection-track" key={song.id+"-"+index}><span className="collection-track-number" aria-hidden="true">{index+1}</span><TrackRow track={song} active={active?.id===song.id} liked={likedIds.has(song.id)} onLike={t=>apply(l=>toggleFavorite(l,t))} onPlay={t=>void play(t,0,false,albumDetail.tracks)}/></div>)}
            {!albumDetail.tracks.length&&<p className="empty">No tracks available for this album.</p>}
          </section>
        </>:detailError?<div className="platform-detail-failure" role="alert">
          <h2>Album unavailable</h2><p>{detailError}</p>
          <button type="button" className="primary-action" onClick={retryDetail}>
            <Glyph name="refresh"/> Retry album
          </button>
        </div>:<LoadingDetail label="Loading album"/>}
      </section>}

      {page==="providerPlaylist"&&<section className="detail-screen">
        <button type="button" className="text-back" onClick={leaveDetail}>
          <Glyph name="chevron-left"/> Back</button>
        {providerPlaylistDetail?<><div className="detail-hero">
          <div className="detail-art">
            {collectionCover?<ArtworkImage src={collectionCover} sizes="(max-width:660px) 120px, 190px" loading="eager"/>:
              <Glyph name="playlists"/>}
          </div>
          <div><span className="eyebrow">PLAYLIST</span>
            <h2>{providerPlaylistDetail.title}</h2>
            <button type="button" className="action collection-more" aria-label="More provider playlist options" onClick={openCollectionMenu}><Glyph name="ellipsis"/> More</button>
            <p>{providerPlaylistDetail.creator&&providerPlaylistDetail.creator+" · "}{providerPlaylistDetail.tracks.length} tracks</p>
            <button type="button" className="primary-action"
              disabled={!providerPlaylistDetail.tracks.length}
              onClick={()=>playCollection(providerPlaylistDetail.tracks,{id:detailTarget!.id,name:providerPlaylistDetail.title})}>
              <Glyph name="play"/> Play playlist
            </button>
          </div></div>
          <div className="platform-artist-actions"><button type="button" className="action" disabled={providerPlaylistDetail.tracks.length<2} onClick={()=>shuffleCollection(providerPlaylistDetail.tracks,{id:detailTarget!.id,name:providerPlaylistDetail.title})}><Glyph name="shuffle"/> Shuffle playlist</button><button type="button" className="action" disabled={!canQueueCollection(providerPlaylistDetail.tracks)} onClick={()=>queueCollection(providerPlaylistDetail.tracks)}><Glyph name="queue"/> Add playlist to queue</button></div>
          {providerPlaylistDetail.tracks.length>1&&<button type="button" className="action"
            onClick={()=>playAutoMix(providerPlaylistDetail.tracks,{id:detailTarget!.id,name:providerPlaylistDetail.title})}>Play AutoMix</button>}
          <section className="vertical-results collection-tracklist" aria-label="Playlist tracklist"><h2>Tracklist</h2>
            {providerPlaylistDetail.tracks.map((song,index)=><div className="collection-track" key={song.id+"-"+index}><span className="collection-track-number" aria-hidden="true">{index+1}</span><TrackRow track={song} active={active?.id===song.id} liked={likedIds.has(song.id)} onLike={t=>apply(l=>toggleFavorite(l,t))} onPin={togglePin} pinned={pinnedIds.has(song.id)} onPlay={t=>void play(t,0,false,providerPlaylistDetail.tracks,true,"audio","primary",{id:detailTarget!.id,name:providerPlaylistDetail.title})}/></div>)}
            {!providerPlaylistDetail.tracks.length&&<p className="empty">No tracks available for this playlist.</p>}
          </section>
        </>:detailError?<div className="platform-detail-failure" role="alert">
          <h2>Playlist unavailable</h2><p>{detailError}</p>
          <button type="button" className="primary-action" onClick={retryDetail}>
            <Glyph name="refresh"/> Retry playlist
          </button>
        </div>:<LoadingDetail label="Loading public playlist"/>}
      </section>}

      {page==="activity"&&<section className="activity-view">
        <div className="section-toolbar"><h2>{unread ? unread+" unread" : "Notifications"}</h2>
          <div><button type="button" className="action" disabled={!unread}
            onClick={()=>apply(l=>markActivityRead(l))}>Mark all read</button>
            <button type="button" className="action" disabled={!profile.notices.length}
              onClick={()=>apply(l=>clearActivity(l))}>Clear</button></div></div>
        {profile.notices.map(note=><button type="button" className={"activity-row"+(!note.read?" unread":"")}
          key={note.id} onClick={()=>apply(l=>markActivityRead(l,note.id))}>
          <Glyph name="notifications"/><span><strong>{note.text}</strong>
            <small>{new Date(note.at).toLocaleDateString()} · {note.read?"Read":"Unread"}</small></span>
          {!note.read&&<span className="unread-dot"/>}</button>)}
        {!profile.notices.length&&<p className="empty">No activity yet. Your follows and playlist updates appear here.</p>}
        <div className="suggested-follow"><h2>Suggested for you</h2>
          {!featuredArtists.length&&<p className="empty">Artist suggestions will appear here as you discover music.</p>}
          {featuredArtists.slice(0,7).map((item,i)=><div className="follow-row" key={item.id+i}>
            <div className="follow-art">{item.artwork?<ArtworkImage src={item.artwork} sizes="(max-width:660px) 42vw, 180px"/>:<Glyph name="artists"/>}</div>
            <button className="follow-name" type="button" onClick={()=>openArtist(item)}>{item.title}</button>
            <button type="button" className="action" aria-pressed={profile.following.includes(item.title)}
              onClick={()=>apply(l=>followArtist(l,item.title))}>
              {profile.following.includes(item.title)?"Following":"Follow"}</button>
          </div>)}
        </div>
      </section>}

      {page==="profile"&&<section className="profile-view settings-workspace" id="settings-top" data-settings-view={settingsView}>
        <div hidden={settingsView!=="overview"}><button type="button" className="bz-recap-entry" onClick={()=>switchPage("recap")}><span><strong>Breezze Recap</strong><small>Explore your listening year</small></span><span aria-hidden="true">→</span></button></div>
        <div className="profile-hero" hidden={settingsView!=="overview"&&settingsView!=="profile-edit"}><img className={profile.avatar?"profile-custom-avatar":""} src={profile.avatar||"/brand/breezze-symbol-white.svg"} alt=""/>
          <div><span className="eyebrow">BREEZZE PROFILE</span><h2>{profile.name}</h2>
            <p>{profile.playlists.length} playlists · {profile.favorites.length} liked songs · {profile.following.length} artists followed</p></div></div>
        <div hidden={settingsView!=="overview"} className="settings-overview">
        <h2 id="settings-heading" tabIndex={-1}>Settings</h2>
        <nav className="settings-index" aria-label="Settings sections">{SETTINGS_SECTIONS.map(([id,icon,label,description])=><button type="button" key={id} data-settings-target={id} aria-label={label} onClick={()=>openSettingsView(id)}><span className="settings-icon"><Glyph name={icon}/></span><span className="settings-label"><strong>{label}</strong><small>{description}</small></span><Glyph name="chevron-right"/></button>)}</nav>
        </div>
        {settingsView!=="overview"&&<div className="settings-detail-heading"><button type="button" className="text-back" onClick={()=>openSettingsView("overview")}><Glyph name="chevron-left"/> All settings</button><h2 id="settings-section-heading" tabIndex={-1}>{settingsTitle}</h2><p>{SETTINGS_SECTIONS.find(([id])=>id===settingsView)?.[3]}</p></div>}
        <section id="profile-edit" className="setting-group" hidden={settingsView!=="profile-edit"}><h3>Edit profile</h3>
          <div className="inline-actions"><button type="button" className="action" onClick={()=>avatarInput.current?.click()}><Glyph name="camera"/> Change photo</button>{profile.avatar&&<button type="button" className="action" onClick={()=>{avatarRequest.current++;apply(l=>setProfileAvatar(l,null));}}>Remove photo</button>}</div>
          <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload profile photo" className="visually-hidden" onChange={e=>void uploadAvatar(e.target.files?.[0])}/>
          <form className="create-inline" onSubmit={event=>{event.preventDefault();if(editProfileName.trim()){apply(l=>setProfileName(l,editProfileName));setEditProfileName("");}}}>
            <label htmlFor="edit-profile-name">Display name</label><div><input id="edit-profile-name" maxLength={40} value={editProfileName} placeholder={profile.name} onChange={event=>setEditProfileName(event.target.value)}/><button type="submit" className="action" disabled={!editProfileName.trim()||editProfileName.trim()===profile.name}>Save name</button></div>
          </form>
        </section>
        <section id="profile-switch" className="setting-group" hidden={settingsView!=="profile-switch"}><h3>Switch profile</h3>
          <p>Choose who’s listening on this device.</p>
          <div className="profile-list">{library.profiles.map(p=><button type="button" key={p.id}
            className={p.id===profile.id?"active-profile":""} aria-pressed={p.id===profile.id} disabled={offlineBusy} onClick={()=>changeProfile(p.id)}>
            <Glyph name="account-switch"/>{p.name}{p.id===profile.id?" · Current":""}</button>)}</div>
          <form onSubmit={event=>{event.preventDefault();if(offlineOperation.current===null&&newProfileName.trim()&&library.profiles.length<5) {
            activateLibrary(addLocalProfile(library,newProfileName));
          }}} className="create-inline">
            <label htmlFor="profile-create">New local profile (up to 5)</label>
            <div><input id="profile-create" maxLength={40} value={newProfileName}
              onChange={e=>setNewProfileName(e.target.value)} placeholder="Profile name"/>
              <button type="submit" className="action" disabled={offlineBusy||library.profiles.length>=5||!newProfileName.trim()}>
                <Glyph name="plus"/> Add</button></div>
          </form>
          {offlineError&&<p role="alert">{offlineError}</p>}
          {library.profiles.length>1&&<button className="danger-action" type="button" disabled={offlineBusy}
            onClick={()=>void removeCurrentProfile()}>
            Remove current local profile</button>}
        </section>
        <section id="profile-preferences" className="setting-group" hidden={settingsView!=="profile-preferences"}><h3>Music preferences</h3>
          {spatialAudioSupported()&&<label>Spatial audio for the next local recording
            <select value={spatialMode} onChange={event=>{
              const mode=event.target.value;
              if(mode==="off"||mode==="wide"||mode==="orbit"){saveSpatialMode(mode);setSpatialMode(mode);}
            }}><option value="off">Off</option><option value="wide">Wide stereo</option>
              <option value="orbit">Orbit</option></select></label>}
          {spatialAudioSupported()&&<EqualizerPreferences {...equalizer}/>}
          <div className="interests-settings">
            <h3>Favorite genres</h3>
            <p>Choose up to four genres for your recommendations.</p>
            <div className="interest-options" role="group" aria-label="Your music genres">
              {GENRES.map(genre=><button type="button" key={genre}
                aria-pressed={profile.interests.includes(genre)}
                disabled={!profile.interests.includes(genre)&&profile.interests.length>=4}
                onClick={()=>apply(l=>toggleInterest(l,genre))}>{genre}</button>)}
            </div>
          </div>
          <button type="button" className="action setup-again" onClick={()=>{
            setOnboardName("");switchPage("home");apply(restartOnboarding);
          }}><Glyph name="sliders"/> Choose my music preferences again</button>
        </section>
        <section id="profile-playback" className="setting-group" hidden={settingsView!=="profile-playback"}><h3>Playback & appearance</h3>
          <label className="setting-row"><span><strong>Repeat mode</strong><small>Remember your repeat preference for this profile.</small></span><select aria-label="Repeat mode" value={repeatMode} onChange={e=>{const mode=e.target.value;if(mode==="off"||mode==="all"||mode==="one")apply(l=>setPlaybackRepeat(l,mode));}}><option value="off">Off</option><option value="all">Repeat all</option><option value="one">Repeat one</option></select></label>
          <label className="setting-row"><span><strong>Saved playback volume</strong><small>{volume}% · applies to Breezze playback, not device volume.</small></span><input type="range" min={0} max={100} value={volume} aria-label="Saved playback volume" onChange={e=>apply(l=>setPlaybackVolume(l,Number(e.target.value)))}/></label>
          <label className="setting-row"><span><strong>Audio playback speed</strong><small>Preserves pitch where supported. Video stays at normal speed; AutoMix overlap is disabled at other speeds.</small></span><select aria-label="Audio playback speed" value={playbackRate} onChange={e=>apply(l=>setPlaybackRate(l,Number(e.target.value)))}>{PLAYBACK_RATES.map(rate=><option key={rate} value={rate}>{rate}×{rate===1?" (Normal)":""}</option>)}</select></label>
          <label className="setting-row"><span><strong>AutoMix crossfade duration</strong><small>{normalizeCrossfadeSeconds(profile.preferences.crossfadeSeconds)} seconds · eligible direct audio only.</small></span><input type="range" min={2} max={12} step={1} aria-label="AutoMix crossfade duration" disabled={profile.preferences.crossfade===false} value={normalizeCrossfadeSeconds(profile.preferences.crossfadeSeconds)} onChange={e=>apply(l=>setCrossfadeSeconds(l,Number(e.target.value)))}/></label>
          {([
            ["crossfade","Crossfade AutoMix songs","Overlap eligible direct audio at the selected duration"],
            ["ambientEffects","Ambient artwork effects","Adapt the page and Now Playing colors to the current artwork"],
            ["reduceMotion","Reduce animations","Minimize transitions and effects"],
          ] as const).map(([key,title,help])=><label key={key} className="setting-row">
            <span><strong>{title}</strong><small>{help}</small></span>
            <input type="checkbox" checked={profile.preferences[key]}
              onChange={e=>apply(l=>setPreference(l,key,e.target.checked))}/>
          </label>)}
        </section>
        <section id="profile-privacy" className="setting-group" hidden={settingsView!=="profile-privacy"}><h3>Privacy & activity</h3>
          {([["historyEnabled","Save listening history","Keep local listening history and a resume point after playback starts"],["notificationsEnabled","Local activity notifications","Show playlist and follow events inside Breezze"]] as const).map(([key,title,help])=><label key={key} className="setting-row"><span><strong>{title}</strong><small>{help}</small></span><input type="checkbox" checked={profile.preferences[key]} onChange={e=>{if(key==="historyEnabled"){recapMeter.current=new RecapMeter();if(!e.target.checked)clearSavedPlayback();}apply(l=>setPreference(l,key,e.target.checked));}}/></label>)}
          <div className="inline-actions"><button type="button" className="action"
            onClick={()=>{if(window.confirm("Clear listening history and the saved resume point for this profile?")){recapMeter.current=new RecapMeter();clearSavedPlayback();apply(l=>clearHistory(l));}}}><Glyph name="trash"/> Clear history</button>
            <button type="button" className="action"
              onClick={()=>apply(l=>clearActivity(l))}><Glyph name="notifications"/> Clear activity</button></div>
        </section>
        <div id="profile-cloud" hidden={settingsView!=="profile-cloud"}>{cloudSettingsVisited&&<Suspense fallback={<LoadingRows label="Loading cloud account settings" count={2}/>}>
          <CloudAccountPanel library={library} onRestore={activateLibrary} emailReturnError={emailReturn==="error"}/>
        </Suspense>}</div>
        <div id="profile-network" hidden={settingsView!=="profile-network"}>{settingsView==="profile-network"&&<><NetworkPreferences value={network}/><NetworkLibraryPanel key={profile.id} playbackRate={playbackRate} mainRequestId={session.requestId} mainPlaying={session.phase==="playing"} onAudioPlay={()=>{transition.stop();mediaControlsRef.current?.pause();}}/></>}</div>
        <div id="profile-listen-together" hidden={settingsView!=="profile-listen-together"}>{settingsView==="profile-listen-together"&&<ListenTogetherPanel key={profile.id} room={room} name={profile.name} canShare={playbackRate===1&&!!shareableTrack(active,session)}/>}</div>
        <div id="profile-diagnostics" hidden={settingsView!=="profile-diagnostics"}>{settingsView==="profile-diagnostics"&&<><GatewayDiagnostics/>
        <PlaybackDiagnosticsPanel diagnostics={diagnostics}/></>}</div>
      </section>}
    </main>

    <aside className="right-pane" aria-label="Now Playing and queue">
      <div className="right-pane-header"><h2>Now Playing</h2>
        <button type="button" className="icon-plain" aria-label="Open queue"
          aria-expanded={showQueue} onClick={()=>{setShowLyrics(false);setShowQueue(x=>!x);}}><Glyph name={showQueue?"albums":"queue"}/></button></div>
      {active?<><div className="right-pane-art"><Cover track={active}/></div>
        <h3>{active.title}</h3><p className="right-pane-artist">{active.artist}</p>

        <h3 className="queue-heading">Up Next</h3>
        <ol className="queue-list">{queue.map((t,i)=><li key={t.id+i}>
          <button type="button"
            onClick={()=>void play(t,0,true)}
            aria-current={queueCursorId===t.id?"true":undefined}>
            <span className="queue-thumb"><Cover track={t}/></span>
            <span className="queue-text"><strong>{t.title}</strong><small>{t.artist}</small></span>
          </button></li>)}</ol>
      </>:<p className="right-pane-empty">Choose a song to start your queue.</p>}
    </aside>

    {active&&<section ref={expandedPlayerRef} role={expandedPlayer?"dialog":undefined} aria-modal={expandedPlayer||undefined} data-mode={session.mode} data-playback-phase={session.phase} className={"player"+(expandedPlayer?" expanded":"")} aria-label="Breezze in-app Now Playing">
      {expandedPlayer && ambientEnabled && active.artwork && <AmbientArtwork src={active.artwork} full/>}
      {expandedPlayer && <div className="now-playing-heading" aria-hidden="true">
        <span className="now-playing-grabber"/><span>NOW PLAYING</span>
      </div>}
      <button type="button" className="player-view-toggle"
        aria-label={expandedPlayer?"Minimize Now Playing":"Open full Now Playing"}
        aria-expanded={expandedPlayer} onClick={()=>setExpandedPlayer(value=>!value)}>
        <Glyph name={expandedPlayer?"chevron-down":"fullscreen"}/>
      </button>
      <div className="player-details">
        <div className="small-art"><Cover track={active}/></div>
        <button type="button" className="player-title" aria-label={(expandedPlayer?"Minimize ":"Open ")+active.title}
          onClick={()=>setExpandedPlayer(v=>!v)}><strong>{active.title}</strong><span>{active.artist}</span></button>
        <button type="button" className="icon-button" aria-label={isOfflineMediaId(active.id)?"Local file not synced to likes":
          likedIds.has(active.id)?"Unlike track":"Like track"}
          disabled={isOfflineMediaId(active.id)}
          aria-pressed={likedIds.has(active.id)}
          onClick={()=>apply(l=>toggleFavorite(l,active))}>
          <Glyph name={likedIds.has(active.id)?"heart-filled":"heart"}/></button>
      </div>
      <div className="player-center">
        <div className="transport">
          {expandedPlayer && <button type="button" className="rewind-ten" aria-label="Rewind 10 seconds"
            title="Rewind 10 seconds" disabled={!session.durationSeconds || !session.positionSeconds}
            onClick={()=>mediaControlsRef.current?.seekBackward(10)}><Glyph name="rewind-ten"/></button>}
          <button type="button" aria-label="Previous track" title={previousIntent==="restart"?"Restart current song":"Previous song"} disabled={working||previousIntent==="none"}
            onClick={()=>mediaControlsRef.current?.previous()}><img className="transport-glyph previous-glyph"
              src="/icons/skip-previous.svg" alt=""/></button>
          <button type="button" className="play-toggle"
            aria-label={["error","blocked"].includes(session.phase)?"Retry playback":
              ["playing","buffering"].includes(session.phase)?"Pause":"Play"}
            disabled={working}
            onClick={()=>{
              if(["playing","buffering"].includes(session.phase)) mediaControlsRef.current?.pause();
              else mediaControlsRef.current?.play();
            }}>
            <img className="transport-glyph"
              src={iconUrl(["playing","buffering"].includes(session.phase)?"pause":"play")} alt=""/></button>
          <button type="button" aria-label="Next track" disabled={!next||working}
            onClick={()=>mediaControlsRef.current?.next()}><img className="transport-glyph next-glyph"
              src="/icons/skip-next.svg" alt=""/></button>
          <button type="button" className="icon-plain loop-button" aria-label={"Repeat: "+repeatMode} title={"Repeat: "+repeatMode}
            aria-pressed={repeatMode!=="off"} onClick={()=>apply(l=>setPlaybackRepeat(l,cycleRepeat(currentProfile(l).preferences.repeatMode??"off")))}><Glyph name={repeatOne?"repeat-one":"repeat"}/></button>
        </div>
        <PlaybackTimebar position={session.positionSeconds} duration={session.durationSeconds||0}
          elapsedLabel={formatClock(session.positionSeconds)}
          endLabel={expandedPlayer && session.durationSeconds ? "−"+formatClock(Math.max(0,session.durationSeconds-session.positionSeconds)) : formatClock(session.durationSeconds||0)}
          reduceMotion={motionReduced} onSeek={seconds=>player.current?.seek(seconds)}/>
      </div>
      <div className="player-actions">
        {expandedPlayer&&<button type="button" className="icon-plain sleep-timer-button" aria-label={sleepDeadline?"Sleep timer active, "+formatClock(sleepRemaining):"Sleep timer"} aria-pressed={sleepDeadline!==null} onClick={()=>{setShowQueue(false);setShowLyrics(false);setPlaylistPicker(null);setMenuTrack(null);setSleepOpen(true);}}><Glyph name="sleep"/>{sleepDeadline!==null&&<small>{formatClock(sleepRemaining)}</small>}</button>}
        {expandedPlayer&&<button type="button" className="icon-plain shuffle-upcoming" aria-label="Shuffle upcoming songs" title="Shuffle upcoming songs" disabled={!canShuffle} onClick={shuffleQueue}><Glyph name="shuffle"/></button>}
        <label className="player-volume-control" htmlFor="breezze-volume"
          aria-label="Breezze playback volume">
          <Glyph name={volume===0?"volume-off":"volume"}/>
          <input id="breezze-volume" type="range" min={0} max={100} step={1}
            value={volume} aria-label="Playback volume"
            onChange={event=>apply(l=>setPlaybackVolume(l,clampPlayerVolume(Number(event.target.value))))}/>
          <span>{volume}%</span>
        </label>
        <button type="button" className="icon-plain" aria-label={showLyrics?"Hide lyrics":"Show lyrics"}
          aria-pressed={showLyrics} onClick={()=>{setShowQueue(false);setLyricsFullscreen(expandedPlayer);setShowLyrics(v=>!v);}}><Glyph name="lyrics"/></button>
        <button type="button" className="icon-plain" aria-label="Add to playlist"
          disabled={isOfflineMediaId(active.id)}
          title={isOfflineMediaId(active.id)?"Local media stays on this device":"Add to playlist"}
          onClick={()=>openPlaylistPicker(active)}><Glyph name="add-to-playlist"/></button>
        <button type="button" className="icon-plain" aria-label={showQueue?"Hide queue":"Show queue"}
          aria-expanded={showQueue} onClick={()=>{setShowLyrics(false);setShowQueue(v=>!v);}}><Glyph name="queue"/></button>
        <button type="button" className="icon-plain" aria-label={expandedPlayer?"Minimize player":"Expand Now Playing"}
          onClick={()=>setExpandedPlayer(v=>!v)}><Glyph name={expandedPlayer?"minimize":"fullscreen"}/></button>
      </div>
      <div className="video">
        <div className="media-mode-toolbar">
          {isOfflineMediaId(active.id)&&<span className="local-mode-label"><Glyph name="downloads"/> Local file</span>}
          {isIndependentAudioRecording(active.id)&&<span className="local-mode-label">{isAddonTrackId(active.id)?"Connected music source":isCommonsTrackId(active.id)?"Wikimedia Commons · open license":"Internet Archive · open license"}</span>}
          <div className="stream-mode-options" role="group" aria-label="Available playback modes">
            {!isOfflineMediaId(active.id)&&!isIndependentAudioRecording(active.id)&&<div className="recording-modes" role="group" aria-label="Recording format">
              {(["audio","video"] as const).map(mode=><button key={mode} type="button"
                aria-pressed={session.mode===mode} onClick={()=>switchRecordingMode(mode)}>
                <Glyph name={mode}/>{mode==="audio"?"Song":"Video"}</button>)}
            </div>}
            {!isOfflineMediaId(active.id)&&!isIndependentAudioRecording(active.id)&&<button type="button"
              className="mode-switch" disabled={radioLoading}
              onClick={()=>void startSongRadio()}>
              <Glyph name="radio"/> {radioLoading?"Loading radio…":"Start song radio"}
            </button>}

          </div>
        </div>
        {isOfflineMediaId(active.id)&&["blocked","error"].includes(session.phase) ?
          <div className="offline-playback-failure" role="alert">
            <Glyph name="info"/>
            <p>{session.message||"Local file playback failed on this device."}</p>
            <button type="button" className="action"
              onClick={()=>void play(active,session.positionSeconds||resumeAt,true,undefined,true,session.mode)}>
              <Glyph name="refresh"/> Retry local file
            </button>
          </div> :
        ["blocked","error"].includes(session.phase) ?
          <InAppPlaybackRecovery track={active} mode={session.mode} message={session.message}
            loading={recoverySearch.forId===active.id&&recoverySearch.loading}
            alternatives={recoverySearch.forId===active.id?recoverySearch.results:[]}
            onRetry={()=>void play(active,session.positionSeconds||resumeAt,true,undefined,true,session.mode)}
            onChoose={card=>void play(card.recording??{
              id:card.id,title:card.title,artist:card.subtitle,artwork:card.artwork,
            },0,false,undefined,true,session.mode)}/> :
          playerId && activeCandidate?.mode === "embed"
          ? <YouTubePlayer ref={player}
              key={playerId+"-"+session.requestId+"-"+activeCandidate.key}
              videoId={playerId} startSeconds={resumeAt} autoPlay={startIntent.current} volume={volume} onSignal={signal=>{
                handleMediaSignal(signal,candidateIndex,session.requestId);
              }}/>
          : playerId && activeCandidate?.stream
            ? <YTMusicStreamPlayer ref={player} key={playerId+"-"+session.requestId+"-"+activeCandidate.key}
                stream={activeCandidate.stream} transition={transition} equalizerSettings={equalizer.settings}
                kind={activeCandidate.mode === "audio" ? "audio" : "video"} startSeconds={resumeAt} autoPlay={startIntent.current}
                volume={volume} playbackRate={room.following?1:playbackRate} artwork={active.artwork}
                expectedDurationSeconds={isAddonTrackId(active.id) || (playbackRoute.current?.stage==="dual-engine"||playbackRoute.current?.stage==="dual-refresh") ? catalogDurationSeconds(active.duration) : undefined}
                onSignal={signal=>{
                  handleMediaSignal(signal,candidateIndex,session.requestId);
                }}/>
            : <div className={"in-app-player-loading"+(expandedPlayer && session.mode==="audio"?" now-playing-preparing":"")} role="status">
              {expandedPlayer && session.mode==="audio" ? <div className="audio-visualization">
                <ArtworkImage className={active.artwork?"now-cover":"now-mark"} src={active.artwork || "/brand/breezze-symbol-white.svg"}
                  sizes="(max-width:850px) 85vw, 620px" loading="eager" alt=""/>
              </div> : <img src="/brand/breezze-symbol-white.svg" alt=""/>}
              <p>Preparing playback inside Breezze…</p>
            </div>}
        {activeCandidate?.credits && <p className="recording-credit">
          <a href={activeCandidate.credits.sourceUrl} target="_blank" rel="noopener noreferrer">{activeCandidate.credits.credit}</a>
          <span aria-hidden="true"> · </span>
          <a href={activeCandidate.credits.licenseUrl} target="_blank" rel="noopener noreferrer">Recording license</a>
        </p>}
        {radioError&&<p className="player-radio-error" role="alert">
          {radioError} <button type="button" onClick={()=>void startSongRadio()}>
            Retry radio</button>
        </p>}
        {/* Actual playback status is derived from HTMLMediaElement/iframe events only. */}
        <div className="player-status" role="status">Playback: {session.phase}
          {(session.phase==="error"||session.phase==="blocked")&&active&&
            <button type="button" className="retry-playback" onClick={()=>void play(active,session.positionSeconds||resumeAt,true,undefined,true,session.mode)}>
              <Glyph name="refresh"/> Retry</button>}
        </div>
      </div>
    </section>}

    {sleepOpen&&active&&<PlayerPanel label="Sleep timer" className="modal-card sleep-timer-modal" onDismiss={()=>setSleepOpen(false)}><div className="section-toolbar"><h2>Sleep timer</h2><button type="button" className="icon-plain" aria-label="Close sleep timer" onClick={()=>setSleepOpen(false)}><Glyph name="close"/></button></div><p>Pause music automatically after a set time.</p>{sleepDeadline!==null&&<p role="status">Pausing in {formatClock(sleepRemaining)}</p>}<div className="sleep-timer-options">{[5,10,15,30,45,60].map(minutes=><button key={minutes} type="button" className="action" onClick={()=>{sleepExpired.current=false;setSleepRemaining(minutes*60);setSleepDeadline(Date.now()+minutes*60_000);setSleepOpen(false);}}>{minutes} minutes</button>)}</div>{sleepDeadline!==null&&<button type="button" className="action" onClick={()=>{setSleepDeadline(null);setSleepOpen(false);}}>Cancel timer</button>}</PlayerPanel>}
    {showQueue&&<PlayerPanel label="Now Playing queue" className="queue-drawer" drawer onDismiss={()=>setShowQueue(false)}>
        <div className="section-toolbar">
          <div><h2>Up Next</h2><p>{queue.length} tracks</p></div>
          <button type="button" className="action" disabled={!canShuffle} onClick={shuffleQueue}><Glyph name="shuffle"/> Shuffle upcoming</button>
          <button type="button" className="icon-plain" aria-label="Close queue"
            onClick={()=>setShowQueue(false)}><Glyph name="close"/></button>
        </div>
        {queue.length ? <ol className="drawer-list">{queue.map((track,index)=><li key={track.id+"-"+index}>
          <button type="button" className="track-main" aria-current={queueCursorId===track.id?"true":undefined}
            onClick={()=>{setShowQueue(false);void play(track,0,true);}}>
            <span className="track-thumb"><Cover track={track}/></span>
            <span className="track-meta"><strong>{track.title}</strong><small>by {track.artist}{index>activeIndex&&manualQueueIds.current.has(track.id)&&<span className="manual-queue-label"> · Queued by you</span>}</small></span>
            {queueCursorId===track.id&&<Glyph name="audio"/>}
          </button>
          <div className="queue-item-actions" role="group" aria-label={"Reorder "+track.title}>
            <button type="button" aria-label={"Move "+track.title+" earlier"}
              title="Move earlier" disabled={index===0}
              onClick={()=>{radioQueueOverrideRef.current=true;setQueue(current=>moveInQueue(current,index,index-1));}}><Glyph name="chevron-up"/></button>
            <button type="button" aria-label={"Move "+track.title+" later"}
              title="Move later" disabled={index===queue.length-1}
              onClick={()=>{radioQueueOverrideRef.current=true;setQueue(current=>moveInQueue(current,index,index+1));}}><Glyph name="chevron-down"/></button>
            <button type="button" aria-label={"Remove "+track.title+" from Up Next"}
              title={queueCursorId===track.id?"Playing now":"Remove from queue"}
              disabled={queueCursorId===track.id}
              onClick={()=>{radioQueueOverrideRef.current=true;manualQueueIds.current.delete(track.id);setQueue(current=>removeFromUpNext(current,index,queueCursorId));}}>
              <Glyph name="close"/>
            </button>
          </div>
        </li>)}</ol> : <p className="empty">Your queue is empty. Play any discovered song.</p>}
    </PlayerPanel>}

    {showLyrics&&active&&<PlayerPanel label={"Lyrics for "+active.title} className={"modal-card lyrics-modal"+(lyricsFullscreen?" lyrics-fullscreen":"")} onDismiss={()=>setShowLyrics(false)}>
        {lyricsFullscreen&&ambientEnabled&&active.artwork&&<AmbientArtwork src={active.artwork} full/>}
        <div className="lyrics-layout">
          <div className="section-toolbar lyrics-header"><button type="button" className="icon-plain" aria-label="Close lyrics" onClick={()=>setShowLyrics(false)}><Glyph name="close"/></button>
            <h2>Lyrics</h2><button type="button" className="icon-plain" aria-label={lyricsFullscreen?"Minimize lyrics":"Expand lyrics"} aria-pressed={lyricsFullscreen} onClick={()=>setLyricsFullscreen(v=>!v)}><Glyph name={lyricsFullscreen?"minimize":"fullscreen"}/></button></div>
          <div className="lyrics-track-heading"><span className="track-thumb"><Cover track={active}/></span><span><strong>{active.title}</strong><small>{active.artist}</small></span></div>
          {lyrics?.lines.length ? <SyncedLyrics key={active.id} sheet={lyrics} position={session.positionSeconds}
            canSeek={Boolean(session.durationSeconds)} onSeek={seconds=>mediaControlsRef.current?.seekTo(seconds)} reduceMotion={motionReduced}/>:<p className="empty lyrics-empty">Lyrics aren’t available for this song yet.</p>}
          {lyrics?.source&&<p className="lyrics-source">{lyrics.source}</p>}
          <div className="lyrics-transport"><div className="timebar"><span>{formatClock(session.positionSeconds)}</span><input type="range" min={0} max={Math.max(1,session.durationSeconds||1)} value={Math.min(session.positionSeconds,session.durationSeconds||1)} disabled={!session.durationSeconds} aria-label="Lyrics playback position" onChange={e=>mediaControlsRef.current?.seekTo(Number(e.target.value))}/><span>{formatClock(session.durationSeconds||0)}</span></div>
            <div className="transport" role="group" aria-label="Lyrics playback controls">
              <button type="button" aria-label="Previous song in lyrics" disabled={working||previousIntent==="none"} onClick={()=>mediaControlsRef.current?.previous()}><Glyph name="skip-previous"/></button>
              <button type="button" className="lyrics-play-toggle" aria-label={["playing","buffering"].includes(session.phase)?"Pause in lyrics":"Play in lyrics"} disabled={working} onClick={()=>["playing","buffering"].includes(session.phase)?mediaControlsRef.current?.pause():mediaControlsRef.current?.play()}><Glyph name={["playing","buffering"].includes(session.phase)?"pause":"play"}/></button>
              <button type="button" aria-label="Next song in lyrics" disabled={working||!next} onClick={()=>mediaControlsRef.current?.next()}><Glyph name="skip-next"/></button>
            </div></div>
        </div>
    </PlayerPanel>}

    {collectionMenu&&collectionTitle&&collectionTracks&&<PlayerPanel label={"Options for "+collectionTitle} className="modal-card song-options" onDismiss={()=>setCollectionMenu(false)}>
      <div className="section-toolbar"><h2>{collectionTitle}</h2><button type="button" className="icon-plain" aria-label="Close collection options" onClick={()=>setCollectionMenu(false)}><Glyph name="close"/></button></div>
      <button type="button" className="song-option" disabled={!collectionTracks.length} onClick={()=>{setCollectionMenu(false);playCollection(collectionTracks,collectionContext);}}><Glyph name="play"/> Play collection</button>
      <button type="button" className="song-option" disabled={collectionTracks.length<2} onClick={()=>{setCollectionMenu(false);shuffleCollection(collectionTracks,collectionContext);}}><Glyph name="shuffle"/> Shuffle collection</button>
      <button type="button" className="song-option" disabled={!canQueueCollection(collectionTracks)} onClick={()=>{setCollectionMenu(false);queueCollection(collectionTracks);}}><Glyph name="queue"/> Add collection to queue</button>
      {page==="album"&&albumDetail&&detailTarget&&<button type="button" className="song-option" onClick={()=>{apply(l=>toggleSavedAlbum(l,{id:detailTarget.id,title:albumDetail.title,artwork:albumDetail.artwork||detailTarget.artwork,artist:detailTarget.subtitle}));setCollectionMenu(false);}}><Glyph name="albums"/>{profile.albums.some(a=>a.id===detailTarget.id)?"Remove saved album":"Save album"}</button>}
      {page==="artist"&&artistDetail&&<button type="button" className="song-option" onClick={()=>{apply(l=>followArtist(l,artistDetail.title));setCollectionMenu(false);}}><Glyph name="artists"/>{profile.following.includes(artistDetail.title)?"Unfollow artist":"Follow artist"}</button>}
      {isPersonalPlaylistPage&&selected&&<><button type="button" className="song-option" onClick={()=>{setCollectionMenu(false);setPlaylistEditMode(true);setPlaylistFilter("");}}><Glyph name="sliders"/> Edit playlist tracks</button><button type="button" className="song-option" disabled={profile.playlists.length>=150} onClick={()=>{apply(l=>duplicatePlaylist(l,selected.id));setCollectionMenu(false);setActionNotice("Created a copy of "+selected.name+".");}}><Glyph name="plus"/> Duplicate playlist</button></>}
    </PlayerPanel>}
    {menuTrack&&<PlayerPanel label={"Options for "+menuTrack.title} className="modal-card song-options" onDismiss={()=>setMenuTrack(null)}>
      <div className="section-toolbar"><h2>Song options</h2><button type="button" className="icon-plain" aria-label="Close song options" onClick={()=>setMenuTrack(null)}><Glyph name="close"/></button></div>
      <div className="song-options-heading"><span className="track-thumb"><Cover track={menuTrack}/></span><span><strong>{menuTrack.title}</strong><small>{menuTrack.artist}</small></span></div>
      <button type="button" className="song-option" onClick={()=>{setMenuTrack(null);void play(menuTrack);}}><Glyph name="play"/> Play now</button>
      <button type="button" className="song-option" disabled={!canInsert(queue,queueCursorId,menuTrack,true)} onClick={()=>queueFromMenu(menuTrack,true)}><Glyph name="skip-next"/> Play next</button>
      <button type="button" className="song-option" disabled={!canInsert(queue,queueCursorId,menuTrack,false)} onClick={()=>queueFromMenu(menuTrack,false)}><Glyph name="queue"/> Add to queue</button>
      {!isOfflineMediaId(menuTrack.id)&&<><button type="button" className="song-option" onClick={()=>{apply(l=>toggleFavorite(l,menuTrack));setMenuTrack(null);}}><Glyph name={likedIds.has(menuTrack.id)?"heart-filled":"heart"}/>{likedIds.has(menuTrack.id)?"Remove from Liked Songs":"Add to Liked Songs"}</button>
      <button type="button" className="song-option" onClick={()=>openPlaylistPicker(menuTrack)}><Glyph name="add-to-playlist"/> Add to playlist</button>
      <button type="button" className="song-option" onClick={()=>{togglePin(menuTrack);setMenuTrack(null);}}><Glyph name="pin"/>{pinnedIds.has(menuTrack.id)?"Unpin from Speed Dial":"Pin to Speed Dial"}</button>
      <button type="button" className="song-option" onClick={()=>openArtistSearch(menuTrack.artist)}><Glyph name="artists"/> Find artist</button></>}
      {!active&&<p className="empty">Start playback to build your queue.</p>}
    </PlayerPanel>}
    {playlistPicker&&<PlayerPanel label="Add song to playlist" className="modal-card" onDismiss={()=>setPlaylistPicker(null)}>
        <div className="section-toolbar"><h2>Add to playlist</h2>
          <button type="button" className="icon-plain" aria-label="Close"
            onClick={()=>setPlaylistPicker(null)}><Glyph name="close"/></button></div>
        <p>{playlistPicker.title} · {playlistPicker.artist}</p>
        {profile.playlists.map(list=><button type="button" className="playlist-option" key={list.id}
          disabled={list.trackIds.includes(playlistPicker.id)||list.trackIds.length>=1000} onClick={()=>addSelectedToPlaylist(list.id)}><Glyph name="playlists"/>{list.name}{list.trackIds.includes(playlistPicker.id)?" · Added":list.trackIds.length>=1000?" · Full":""}</button>)}
        {!profile.playlists.length&&<p className="empty">You have no playlists yet.</p>}
        <form className="create-inline" onSubmit={event=>{event.preventDefault();if(!pickerName.trim()||profile.playlists.length>=150)return;
          apply(l=>{const created=createPlaylist(l,pickerName);if(created===l)return l;
            const id=currentProfile(created).playlists.at(-1)?.id;
            return id?addPlaylistTrack(created,id,playlistPicker):created;});
          setPlaylistPicker(null);setActionNotice("Created playlist "+pickerName+".");}}>
          <label htmlFor="picker-playlist-name">New playlist name</label><div><input id="picker-playlist-name" maxLength={80} value={pickerName} onChange={e=>setPickerName(e.target.value)} placeholder="Name your playlist"/>
          <button type="submit" className="primary-action" disabled={!pickerName.trim()||profile.playlists.length>=150}><Glyph name="plus"/> Create and add</button></div>
        </form>
    </PlayerPanel>}

    {showOnboarding&&<dialog ref={onboarding} className="onboarding-dialog" aria-labelledby="onboard-title"
      onCancel={event=>{event.preventDefault();finishOnboarding("All");}}>
      <section className="onboarding-panel">
        <img className="onboarding-mark" src="/brand/breezze-symbol-white.svg" alt="Breezze"/>
        <h2 id="onboard-title">What do you like to hear?</h2>
        <p>Choose up to four genres, then pick a mood.</p>
        <label className="onboard-name">Profile name <span>(optional)</span>
          <input maxLength={40} value={onboardName} placeholder={profile.name} autoComplete="nickname"
            onChange={e=>setOnboardName(e.target.value)}/>
        </label>
        <div className="interest-options" role="group" aria-label="Choose up to four music genres">
          {GENRES.map(genre=><button type="button" key={genre}
            aria-pressed={profile.interests.includes(genre)}
            disabled={!profile.interests.includes(genre)&&profile.interests.length>=4}
            onClick={()=>apply(l=>toggleInterest(l,genre))}>{genre}</button>)}
        </div>
        <h3>Choose a mood to continue</h3>
        <div className="onboarding-moods">{MOODS.filter(m=>m!=="All").map(m=>
          <button key={m} type="button" onClick={()=>finishOnboarding(m)}>{m}</button>)}</div>
        <button type="button" className="action onboarding-skip"
          onClick={()=>finishOnboarding("All")}>Explore everything</button>
      </section>
    </dialog>}

    {actionNotice&&<div className="music-action-notice" role="status"><span>{actionNotice}</span><button type="button" className="icon-plain" aria-label="Dismiss confirmation" onClick={()=>setActionNotice("")}><Glyph name="close"/></button></div>}
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {MOBILE_NAV.map(item=><button type="button" key={item.id}
        aria-current={activeMobileNavigation(navigationPage)===item.id?"page":undefined}
        onClick={()=>switchPage(item.id)}><Glyph name={item.icon}/><span>{item.label}</span></button>)}
    </nav>
  </div></TrackActionsContext.Provider></AvailabilityContext.Provider></ArtworkDataSaver>;
}
