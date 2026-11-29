import { useEffect, useMemo, useRef, useState } from "react";
import { iconUrl, type BreezzeIconName } from "./ui/icons";
import { rankRecommendations } from "./domain/recommendations";
import { advanceSession, idleSession } from "./domain/playbackPipeline";
import { YouTubePlayer, type YouTubePlayerHandle } from "./player/YouTubePlayer";
import { getExplore, getHome, getPlayback, getQueue, searchSongs, type Shelf, type Track } from "./api/ytmusic";

type Tab = "home" | "new" | "library" | "search";
const FAVORITES_KEY = "breezze.v8.favorites";
const HISTORY_KEY = "breezze.v8.history";
const NAV: { id: Tab; name: string; icon: BreezzeIconName }[] = [
  { id: "home", name: "Home", icon: "home" },
  { id: "new", name: "New", icon: "new" },
  { id: "library", name: "Library", icon: "library" },
  { id: "search", name: "Search", icon: "search" },
];
// YouTube Music's current compact navigation: Explore is nested in Search.
// Desktop retains the dedicated New/Explore workspace destination.
const MOBILE_NAV = NAV.filter(item => item.id !== "new");

function loadLocal(key: string): Track[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((x): x is Track => !!x && typeof x.id === "string" && /^[A-Za-z0-9_-]{11}$/.test(x.id) && typeof x.title === "string").slice(0, 300)
      : [];
  } catch { return []; }
}
function saveLocal(key: string, items: Track[]) {
  try { localStorage.setItem(key, JSON.stringify(items)); } catch { /* Storage is optional */ }
}
function message(e: unknown) { return e instanceof Error ? e.message : "Unknown error"; }

function Cover({ track }: { track: Track }) {
  return track.artwork ? <img src={track.artwork} loading="lazy" alt="" /> :
    <span className="no-cover" aria-hidden="true">
      <img className="empty-mark" src="/brand/breezze-symbol-white.svg" alt=""/>
    </span>;
}

function NavIcon({ name }: { name: BreezzeIconName }) {
  // Static monochrome SVG <img> renders in Android, WKWebView, WebView2,
  // WebKitGTK, and browsers without Apple-only SF Symbols or CSS masks.
  return <img className="nav-symbol" src={iconUrl(name)} alt="" aria-hidden="true"/>;
}

function TrackGrid({ tracks, onPlay, playingId }: { tracks: Track[]; onPlay: (track: Track) => void; playingId: string | null }) {
  return <div className="card-grid">
    {tracks.map(track => <button className="music-card" key={track.id} type="button" onClick={() => onPlay(track)}
      aria-label={"Play " + track.title + " by " + track.artist} aria-current={playingId === track.id ? "true" : undefined}>
      <div className="artwork"><Cover track={track}/></div>
      <strong title={track.title}>{track.title}</strong>
      <span title={track.artist}>{track.artist}</span>
    </button>)}
  </div>;
}

function Section({ title, tracks, onPlay, playingId }: { title: string; tracks: Track[]; onPlay: (track: Track) => void; playingId: string | null }) {
  if (!tracks.length) return null;
  return <section className="shelf" aria-label={title}>
    <h2>{title}</h2>
    <TrackGrid tracks={tracks} onPlay={onPlay} playingId={playingId}/>
  </section>;
}

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [newMusic, setNewMusic] = useState<Track[]>([]);
  const [searchText, setSearchText] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [favorites, setFavorites] = useState<Track[]>(() => loadLocal(FAVORITES_KEY));
  const [history, setHistory] = useState<Track[]>(() => loadLocal(HISTORY_KEY));
  const [active, setActive] = useState<Track | null>(null);
  const requestSeq = useRef(0);
  const player = useRef<YouTubePlayerHandle | null>(null);
  const [session, setSession] = useState({ ...idleSession });
  const [queue, setQueue] = useState<Track[]>([]);
  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => saveLocal(FAVORITES_KEY, favorites), [favorites]);
  useEffect(() => saveLocal(HISTORY_KEY, history), [history]);

  useEffect(() => {
    if (tab !== "home" || shelves.length) return;
    const cancel = new AbortController();
    setLoading(true);
    setError("");
    getHome(cancel.signal).then(setShelves).catch(e => {
      if (!cancel.signal.aborted) setError(message(e));
    }).finally(() => { if (!cancel.signal.aborted) setLoading(false); });
    return () => cancel.abort();
  }, [tab, shelves.length]);

  useEffect(() => {
    if ((tab !== "new" && tab !== "search") || newMusic.length) return;
    const cancel = new AbortController();
    setLoading(true);
    setError("");
    getExplore(cancel.signal).then(setNewMusic).catch(e => {
      if (!cancel.signal.aborted) setError(message(e));
    }).finally(() => { if (!cancel.signal.aborted) setLoading(false); });
    return () => cancel.abort();
  }, [tab, newMusic.length]);

  useEffect(() => {
    if (tab !== "search") return;
    if (!searchText.trim()) { setResults([]); setLoading(false); return; }
    const cancel = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      searchSongs(searchText, cancel.signal).then(setResults).catch(e => {
        if (!cancel.signal.aborted) setError(message(e));
      }).finally(() => { if (!cancel.signal.aborted) setLoading(false); });
    }, 350);
    return () => { clearTimeout(timer); cancel.abort(); };
  }, [tab, searchText]);

  const starred = useMemo(() => new Set(favorites.map(t => t.id)), [favorites]);

  async function play(track: Track) {
    const requestId = ++requestSeq.current;
    setWorking(true);
    setError("");
    setPlayerUrl(null); // Unmount earlier media; never play two songs simultaneously.
    setSession(previous => advanceSession(previous, { type: "SELECT", videoId: track.id, requestId }));
    try {
      const info = await getPlayback(track.id);
      if (requestId !== requestSeq.current) return; // Ignore stale player responses.
      if (info.mode !== "embedded_video" || !info.embedUrl) {
        throw new Error(info.status === "OK"
          ? "Embedded playback is unavailable for this track"
          : "Track unavailable: " + info.status);
      }
      // A descriptor is NOT proof that audio is playing: await real IFrame events.
      setPlayerUrl(info.embedUrl);
      setActive(track);
      // Playback metadata resolution alone is not a play event. History is
      // recorded only after the official YouTube player reports PLAYING.
      try {
        const next = await getQueue(track.id);
        if (requestId === requestSeq.current) setQueue(next.length ? next : [track]);
      } catch { if (requestId === requestSeq.current) setQueue([track]); }
    } catch (e) {
      if (requestId === requestSeq.current) {
        setError(message(e));
        setSession(previous => advanceSession(previous, {
          type: "BLOCKED", requestId, message: message(e),
        }));
      }
    } finally {
      if (requestId === requestSeq.current) setWorking(false);
    }
  }

  const queueIndex = active ? queue.findIndex(t => t.id === active.id) : -1;
  const previousTrack = queueIndex > 0 ? queue[queueIndex - 1] : null;
  const nextTrack = queueIndex >= 0 && queueIndex < queue.length - 1 ? queue[queueIndex + 1] : null;
  const toggleFavorite = () => {
    if (!active) return;
    setFavorites(before => starred.has(active.id)
      ? before.filter(track => track.id !== active.id)
      : [active, ...before].slice(0, 300));
  };
  const playingId = active?.id || null;

  return <div className="app">
    <aside className="sidebar" aria-label="Main navigation">
      <div className="wordmark">
        <img src="/brand/breezze-logo-white.svg" alt="Breezze" className="brand-lockup" width="160" height="40"/>
      </div>
      <nav className="nav-items" aria-label="Primary">
        {NAV.map(item => <button key={item.id} type="button"
          onClick={() => { setTab(item.id); setProfileOpen(false); setError(""); }}
          aria-current={tab === item.id ? "page" : undefined}>
          <NavIcon name={item.icon}/><span>{item.name}</span>
        </button>)}
      </nav>
      <span className="sidebar-foot">Breezze V8 · Development</span>
    </aside>

    <main id="main" className="main">
      <header className="top-bar">
        <div><div className="mobile-brand">
          <img src="/brand/breezze-logo-white.svg" alt="Breezze" width="116" height="29"/>
        </div><span className="eyebrow">YOUR MUSIC EXPERIENCE</span><h1>
          {tab === "home" ? "Listen now" : tab === "new" ? "Explore" : tab === "library" ? "Your library" : "Search"}
        </h1></div>
        <button type="button" className="profile-button" aria-label="Open local profile settings"
          aria-expanded={profileOpen} onClick={() => setProfileOpen(v => !v)}>
          <NavIcon name="profile"/><span className="profile-label">Profile</span>
        </button>
      </header>

      {profileOpen && <section className="settings-panel" aria-label="Guest account settings">
        <h2>Guest profile</h2>
        <p>History and favorites are saved only in this browser or device. Account sync and switching are not configured yet.</p>
        <button type="button" className="action" onClick={() => { setHistory([]); setProfileOpen(false); }}>Clear listening history</button>
      </section>}

      {error && <div className="error" role="alert">{error} <button type="button" onClick={() => {
        setShelves([]); setNewMusic([]); setSearchText(v => v.trim() ? v + " " : v);
        setError("");
      }}>Retry discovery</button></div>}
      {loading && <div className="loading" role="status">Loading music from YouTube Music…</div>}

      {tab === "home" && <>{shelves.map((shelf, i) => <Section key={i + shelf.title} title={shelf.title}
        tracks={favorites.length ? rankRecommendations(shelf.tracks, favorites).map(item => item.track) : shelf.tracks}
        onPlay={play} playingId={playingId}/>)}
        {!loading && !shelves.length && !error && <p className="empty">No recommendations returned. The music gateway may be offline.</p>}</>}

      {tab === "new" && <><Section title="Discover what's new" tracks={newMusic} onPlay={play} playingId={playingId}/>
        {!loading && !newMusic.length && !error && <p className="empty">No playable new releases are available from the provider.</p>}</>}

      {tab === "search" && <section>
        <label htmlFor="music-search">Search YouTube Music</label>
        <input id="music-search" type="search" autoComplete="off" placeholder="Artists, songs, albums…"
          value={searchText} onChange={e => setSearchText(e.target.value)} />
        {searchText.trim()
          ? <Section title="Songs" tracks={results} onPlay={play} playingId={playingId}/>
          : <Section title="Explore and new releases" tracks={newMusic} onPlay={play} playingId={playingId}/>}
        {!loading && !error && !!searchText.trim() && !results.length && <p className="empty">No songs found.</p>}
        {!loading && !error && !searchText.trim() && !newMusic.length && <p className="empty">Explore is unavailable until YouTube Music returns results.</p>}
      </section>}

      {tab === "library" && <><Section title="Liked tracks" tracks={favorites} onPlay={play} playingId={playingId}/>
        <Section title="Recently listened" tracks={history} onPlay={play} playingId={playingId}/>
        {!favorites.length && !history.length && <p className="empty">Your favorites and listening history will appear here.</p>}</>}
    </main>

    <aside className="right-pane" aria-label="Now Playing context">
      <div className="right-pane-header"><h2>Now Playing</h2><span>Breezze queue</span></div>
      {active ? <>
        <div className="right-pane-art"><Cover track={active}/></div>
        <h3>{active.title}</h3>
        <p className="right-pane-artist">{active.artist}</p>
        <p className="right-pane-note">Music and video playback depend on YouTube Music availability.</p>
        <h3 className="queue-heading">Up Next</h3>
        <ol className="queue-list">
          {queue.map((track, index) => <li key={track.id + index}>
            <button type="button" onClick={() => void play(track)} disabled={working}
              aria-current={track.id === active.id ? "true" : undefined}
              aria-label={"Play " + track.title + " by " + track.artist}>
              <span className="queue-thumb"><Cover track={track}/></span>
              <span className="queue-text"><strong>{track.title}</strong><small>{track.artist}</small></span>
            </button>
          </li>)}
        </ol>
      </> : <p className="right-pane-empty">Choose a song to view its artwork, details and the real Up Next queue.</p>}
    </aside>

    {active && playerUrl && <section className="player" aria-label="Now playing">
      <div className="player-details"><div className="small-art"><Cover track={active}/></div>
        <div className="player-title"><strong>{active.title}</strong><span>{active.artist}</span></div>
        <button className="icon-button" type="button" aria-label={starred.has(active.id) ? "Unlike track" : "Like track"}
          aria-pressed={starred.has(active.id)} onClick={toggleFavorite}>
          <NavIcon name={starred.has(active.id) ? "heart-filled" : "heart"}/>
        </button></div>
      <div className="transport">
        <button type="button" aria-label="Previous track" disabled={!previousTrack || working}
          onClick={() => { if (previousTrack) void play(previousTrack); }}>
          <img className="transport-glyph previous-glyph" src="/icons/skip-previous.svg" alt="" aria-hidden="true"/>
        </button>
        <button type="button" className="play-toggle"
          onClick={() => {
            if (session.phase === "playing") player.current?.pause();
            else player.current?.play();
          }}
          aria-label={session.phase === "playing" ? "Pause music" : "Play music"}
          disabled={working || session.phase === "error"}>
          <img className="transport-glyph" src={iconUrl(session.phase === "playing" ? "pause" : "play")} alt="" aria-hidden="true"/>
        </button>
        <button type="button" aria-label="Next track" disabled={!nextTrack || working}
          onClick={() => { if (nextTrack) void play(nextTrack); }}>
          <img className="transport-glyph next-glyph" src="/icons/skip-next.svg" alt="" aria-hidden="true"/>
        </button>
      </div>
      <div className="video">
        <YouTubePlayer ref={player} key={active.id + "-" + session.requestId} videoId={active.id}
          onSignal={signal => {
            const requestId = session.requestId;
            setSession(previous => advanceSession(previous, { ...signal, requestId }));
            if (signal.type === "PLAYING") {
              setHistory(previous => [active, ...previous.filter(t => t.id !== active.id)].slice(0, 100));
            }
            if (signal.type === "ENDED" && nextTrack) void play(nextTrack);
            if (signal.type === "BLOCKED" || signal.type === "ERROR" || signal.type === "AUTOPLAY_BLOCKED") setError(signal.message);
          }}/>
        <div className="playback-state" role="status">
          Player: {session.phase === "playing" ? "Playing" :
            session.phase === "ready" ? "Ready" :
            session.phase === "resolving" ? "Loading" : session.phase}
          {session.durationSeconds !== null && session.durationSeconds > 0 &&
            <input type="range" aria-label="Playback position" min={0}
              max={session.durationSeconds} value={session.positionSeconds}
              onChange={event => player.current?.seek(Number(event.target.value))}/>}
        </div>
      </div>
    </section>}

    <nav className="bottom-nav" aria-label="Mobile navigation">
      {MOBILE_NAV.map(item => <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined}
        onClick={() => { setTab(item.id); setError(""); }}>
        <NavIcon name={item.icon}/><span>{item.name}</span>
      </button>)}
    </nav>
  </div>;
}
