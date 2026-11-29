import { useRef, useState } from "react";
import type { CatalogCard, Track } from "../api/ytmusic";
import { iconUrl } from "./icons";

const ID=/^[A-Za-z0-9_-]{11}$/;
export function sampleToTrack(card:CatalogCard):Track|null {
  return card.category==="videos" && card.playable && ID.test(card.id) &&
    !!card.title.trim()
    ? {id:card.id,title:card.title,artist:card.subtitle,artwork:card.artwork}
    : null;
}

/** Vertical, swipeable short-form discovery rail.
 * We never fake a 15-second preview or auto-mount invisible video players:
 * press Play to open the real provider video within Breezze Now Playing.
 */
export function MobileSamples({cards,loading,error,onPlay,onLike,liked,onBrowse,onRetry}:{
  cards:CatalogCard[];loading:boolean;error:string|null;
  onPlay:(track:Track)=>void;onLike:(track:Track)=>void;
  liked:ReadonlySet<string>;onBrowse:()=>void;onRetry:()=>void;
}) {
  const [position,setPosition]=useState(0);
  const touchStartY=useRef<number|null>(null);
  const valid=cards.flatMap(card=>{
    const track=sampleToTrack(card);
    return track?[track]:[];
  });
  const index=Math.min(Math.max(0,position),Math.max(0,valid.length-1));
  const item=valid[index]??null;
  function moveSample(direction: 1|-1){
    setPosition(value=>Math.max(0,Math.min(valid.length-1,value+direction)));
  }
  return <section className="mobile-samples" aria-labelledby="samples-heading">
    <div className="samples-topline">
      <div><span className="eyebrow">DISCOVER BY VIDEO</span>
        <h2 id="samples-heading">Samples</h2>
        <p>Discover actual music videos. Playback opens in Breezze.</p></div>
      <button type="button" onClick={onBrowse} className="samples-search">
        <img src={iconUrl("search")} alt=""/> Search music
      </button>
    </div>
    {error&&<div className="samples-error" role="alert">{error}
      <button type="button" onClick={onRetry}>Retry videos</button></div>}
    {!item ? <div className="samples-empty">
      {loading?<p role="status">Loading videos from the music source…</p>:
        <p>Public music video results aren't available right now.</p>}
      <button type="button" onClick={onBrowse}>Explore music</button>
    </div> : <>
      <div className="samples-viewport" role="region" tabIndex={0}
        aria-label="Music video Samples. Swipe up or down to browse, or use arrow keys."
        onTouchStart={event=>{touchStartY.current=event.touches[0]?.clientY??null}}
        onTouchEnd={event=>{
          const start=touchStartY.current;touchStartY.current=null;
          const end=event.changedTouches[0]?.clientY;
          if(start===null||end===undefined)return;
          const distance=start-end;
          if(Math.abs(distance)>=65)moveSample(distance>0?1:-1);
        }}
        onKeyDown={event=>{
          if(event.key==="ArrowDown"||event.key==="PageDown"){
            event.preventDefault();moveSample(1);
          }else if(event.key==="ArrowUp"||event.key==="PageUp"){
            event.preventDefault();moveSample(-1);
          }
        }}>
        <article className="sample-story" aria-live="polite" key={item.id}>
          <div className="sample-story-backdrop" aria-hidden="true">
            {item.artwork&&<img src={item.artwork} alt="" referrerPolicy="no-referrer"/>}
          </div>
          <div className="sample-story-cover">
            {item.artwork?<img src={item.artwork} alt="" referrerPolicy="no-referrer"/>:
              <img src="/brand/breezze-symbol-white.svg" alt="" className="sample-story-mark"/>}
          </div>
          <div className="sample-story-content">
            <span className="sample-story-kicker">MUSIC VIDEO · {index+1} / {valid.length}</span>
            <h3>{item.title}</h3><p>{item.artist}</p>
            <button type="button" className="sample-story-play" onClick={()=>onPlay(item)}>
              <img src={iconUrl("play")} alt=""/> Play in Breezze
            </button>
          </div>
          <div className="sample-story-actions">
            <button type="button" onClick={()=>onLike(item)}
              aria-pressed={liked.has(item.id)}
              aria-label={liked.has(item.id)?"Remove from liked songs":"Like this song"}>
              <img src={iconUrl(liked.has(item.id)?"heart-filled":"heart")} alt=""/>
              <span>{liked.has(item.id)?"Liked":"Like"}</span>
            </button>
            <button type="button" onClick={onBrowse} aria-label="Find more music videos">
              <img src={iconUrl("search")} alt=""/><span>Explore</span>
            </button>
          </div>
        </article>
      </div>
      <div className="samples-pager" role="group" aria-label="Sample navigation">
        <button type="button" disabled={index===0} onClick={()=>moveSample(-1)}>
          <img src={iconUrl("chevron-left")} alt=""/> Previous
        </button>
        <span aria-live="polite">{index+1} of {valid.length}</span>
        <button type="button" disabled={index===valid.length-1}
          onClick={()=>moveSample(1)}>
          Next <img src={iconUrl("chevron-right")} alt=""/>
        </button>
      </div>
    </>}
  </section>;
}
