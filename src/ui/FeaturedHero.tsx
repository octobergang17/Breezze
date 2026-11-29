import type { Track } from "../api/ytmusic";
import { iconUrl } from "./icons";

/** Breezze-only editorial stage: never invent a celebrity, catalog cover
 * or playability claim. Every displayed recording comes from provider results.
 */
export function FeaturedHero({track,recent,onPlay,onDiscover}:{
  track:Track|null;recent:boolean;onPlay:(track:Track)=>void;
  onDiscover:()=>void;
}) {
  return <section className={"hero premium-featured-hero"+(track?" has-real-feature":"")}
    aria-label="Featured music">
    {track?.artwork&&<div className="premium-featured-backdrop" aria-hidden="true">
      <img src={track.artwork} alt="" referrerPolicy="no-referrer"/>
    </div>}
    <div className="premium-featured-content">
      <span className="premium-featured-kicker">
        <img src="/brand/breezze-symbol-white.svg" alt=""/>
        {track?(recent?"PICK UP WHERE YOU LEFT OFF":"FOR YOUR NEXT LISTEN"):"DISCOVER YOUR NEXT FAVORITE"}
      </span>
      <h2 title={track?.title}>{track?.title||"Everything starts with a sound."}</h2>
      <p>{track?.artist||"Explore tracks, artists and videos from real music sources."}</p>
      <div className="premium-featured-actions">
        <button type="button" className="premium-hero-play"
          onClick={()=>track?onPlay(track):onDiscover()}>
          <img src={iconUrl(track?"play":"search")} alt=""/>
          {track?"Play in Breezze":"Find music"}
        </button>
        {track&&<button type="button" className="premium-hero-discover"
          onClick={onDiscover}>Explore more
          <img src={iconUrl("chevron-right")} alt=""/></button>}
      </div>
      <span className="premium-featured-disclaimer">
        {track?"Source availability is confirmed by the player":"Your listening experience, shaped by you"}
      </span>
    </div>
    <div className="premium-featured-art" aria-hidden="true">
      {track?.artwork
        ? <img src={track.artwork} alt="" referrerPolicy="no-referrer"/>
        : <img src="/brand/breezze-symbol-white.svg" alt="" className="premium-featured-symbol"/>}
    </div>
  </section>;
}
