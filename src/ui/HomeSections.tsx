import { ArtworkImage } from "./ArtworkImage";
import { TrackActionsButton } from "./TrackActions";
import { AvailabilityBadge } from "./PlaybackAvailability";
import { useState } from "react";
import type { Track } from "../api/ytmusic";
import type { HomeMix } from "../domain/homeCuration";
import { iconUrl } from "./icons";
import { selectPlaylistArtwork } from "../domain/playlistArtwork";

function TileArtwork({track}: {track:Track}) {
  return track.artwork
    ? <ArtworkImage src={track.artwork} sizes="160px"/>
    : <img src="/brand/breezze-symbol-white.svg" className="home-fallback-art" alt=""/>;
}

/** Current mobile Speed Dial pattern: three pages of 3×3, real user-only tracks. */
export function HomeSpeedDial({tracks,pinned,onPlay,onPin,onDiscover}:{
  tracks:Track[];pinned:ReadonlySet<string>;onPlay:(track:Track)=>void;
  onPin:(track:Track)=>void;onDiscover:()=>void;
}) {
  const [rawPage,setPage]=useState(0);
  const pages=Math.min(3,Math.max(1,Math.ceil(tracks.length/9)));
  const page=Math.min(rawPage,pages-1);
  const visible=tracks.slice(page*9,(page+1)*9);
  return <section className="home-speed-dial" aria-labelledby="speed-dial-title">
    <div className="home-section-head">
      <div>
        <h2 id="speed-dial-title">Speed Dial</h2>
        <p>Your pinned songs and recent plays</p></div>
      {tracks.length>9 && <div className="home-pager" role="group" aria-label="Speed Dial pages">
        <button type="button" aria-label="Previous Speed Dial page" disabled={page===0}
          onClick={()=>setPage(Math.max(0,page-1))}>
          <img src={iconUrl("chevron-left")} alt=""/></button>
        <span aria-live="polite">{page+1} / {pages}</span>
        <button type="button" aria-label="Next Speed Dial page" disabled={page===pages-1}
          onClick={()=>setPage(Math.min(pages-1,page+1))}>
          <img src={iconUrl("chevron-right")} alt=""/></button>
      </div>}
    </div>
    {visible.length ? <div className="speed-grid" aria-label={"Speed Dial page "+(page+1)}>
      {visible.map(track=><div className="speed-tile" key={track.id}>
        <button type="button" className="speed-play"
          onClick={()=>onPlay(track)} ><span className="visually-hidden">Play </span>
          <span className="speed-art"><TileArtwork track={track}/></span>
          <span className="speed-meta"><strong>{track.title}</strong><small>by {track.artist}</small><AvailabilityBadge id={track.id}/></span>
          <img className="speed-play-indicator" src={iconUrl("play")} alt=""/>
        </button>
        <TrackActionsButton track={track} className="home-track-more"/>
        <button type="button" className={"speed-pin"+(pinned.has(track.id)?" is-pinned":"")}
          aria-pressed={pinned.has(track.id)}
          onClick={()=>onPin(track)}
          aria-label={(pinned.has(track.id)?"Unpin ":"Pin ")+track.title+" from Speed Dial"}>
          <img src={iconUrl("pin")} alt=""/>
        </button>
      </div>)}
    </div> : <div className="home-empty-feature">
      <p>Speed Dial learns as you listen. Pin your favorites to keep them close.</p>
      <button type="button" onClick={onDiscover}>Discover music</button>
    </div>}
  </section>;
}

/** Quick Picks support normal playback and an honest provider radio request. */
export function HomeQuickPicks({tracks,pinned,onPlay,onPin,onPlayAll}:{
  tracks:Track[];pinned:ReadonlySet<string>;
  onPlay:(track:Track)=>void;onPin:(track:Track)=>void;
  onPlayAll:(tracks:Track[])=>void;
}) {
  const [expanded,setExpanded]=useState(false);
  if (!tracks.length) return null;
  const visible=tracks.slice(0,expanded?18:9);
  return <section className="home-quick-picks" aria-labelledby="quick-picks-title">
    <div className="home-section-head">
      <div>
        <h2 id="quick-picks-title">Quick Picks</h2>
</div>
      <button type="button" className="home-heading-action" onClick={()=>onPlayAll(tracks)}
        aria-label="Play all Quick Picks in this order">Play all</button>
    </div>
    <div className="quick-picks-grid">
      {visible.map(track=><div className="quick-pick" key={track.id}>
        <button className="quick-pick-main" type="button" onClick={()=>onPlay(track)}
          ><span className="visually-hidden">Play </span>
          <span className="quick-pick-art"><TileArtwork track={track}/></span>
          <span className="quick-pick-info"><strong>{track.title}</strong><small>by {track.artist}</small><AvailabilityBadge id={track.id}/></span>
          <img className="quick-pick-play" src={iconUrl("play")} alt=""/>
        </button>
        <TrackActionsButton track={track} className="home-track-more"/>
        <button className="quick-pick-pin" type="button"
          aria-pressed={pinned.has(track.id)}
          onClick={()=>onPin(track)}
          aria-label={(pinned.has(track.id)?"Unpin ":"Pin ")+track.title+" to Speed Dial"}>
          <img src={iconUrl("pin")} alt=""/>
        </button>
      </div>)}
    </div>
    {tracks.length>9&&<button type="button" className="home-expand-list"
      aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
      {expanded?"Show fewer":"Show all Quick Picks"}
    </button>}
  </section>;
}

export function HomeMixRail({mixes,onPlayMix,onSaveMix,savedIds,libraryFull}:{
  mixes:HomeMix<Track>[];onPlayMix:(mix:HomeMix<Track>)=>void;
  onSaveMix:(mix:HomeMix<Track>)=>void; savedIds:readonly string[]; libraryFull:boolean;
}) {
  if(!mixes.length) return null;
  return <section className="home-mix-rail" aria-labelledby="home-mix-title">
    <div className="home-section-head"><div>
      <h2 id="home-mix-title">Mixed for you</h2>
    </div></div>
    <div className="home-mix-scroll">
      {mixes.map(mix=>{
        const covers=selectPlaylistArtwork(mix.tracks.map(track=>track.id),new Map(mix.tracks.map(track=>[track.id,track])));
        return <div className="mix-entry" key={mix.id}><button type="button" className={"home-mix-card mix-"+mix.id}
        onClick={()=>onPlayMix(mix)}
        ><span className="visually-hidden">Play </span>
        <span className="home-mix-art">
          {Array.from({length:4},(_,i)=><span className="home-mix-art-tile" key={i}>
            {covers[i]
              ? <ArtworkImage src={covers[i]} sizes="96px"/>
              : <img src="/brand/breezze-symbol-white.svg" alt="" className="home-fallback-art"/>}
          </span>)}
          <span className="breezze-mix-badge">Breezze AutoMix</span>
          <span className="home-mix-play"><img src={iconUrl("play")} alt=""/></span>
        </span>
        <strong>{mix.title}</strong><small>{mix.description}</small>
      </button>
        <button type="button" className="action mix-library-action"
          disabled={libraryFull && !savedIds.includes("breezze-mix-"+mix.id)}
          aria-label={(savedIds.includes("breezze-mix-"+mix.id) ? "Open in Library" : libraryFull ? "Library full" : "Save playlist") + " · " + mix.title}
          onClick={()=>onSaveMix(mix)}>
          {savedIds.includes("breezze-mix-"+mix.id) ? "Open in Library" : libraryFull ? "Library full" : "Save playlist"}
        </button></div>;})}
    </div>
  </section>;
}
