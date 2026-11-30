import type { Track } from "../api/ytmusic";
import { ArtworkImage } from "./ArtworkImage";
import { iconUrl } from "./icons";

export function FeaturedHero({track,recent,liked,onPlay,onDiscover,onLike}: {
  track: Track | null; recent: boolean; liked: boolean;
  onPlay: (track:Track)=>void; onDiscover: ()=>void; onLike: (track:Track)=>void;
}) {
  return <section className="hero premium-featured-hero" aria-label="Featured music">
    {track?.artwork && <ArtworkImage className="feature-cover" sizes="(max-width:920px) 85vw, (max-width:1500px) 60vw, 1000px" key={track.artwork} src={track.artwork}
      alt="" fetchPriority="high" referrerPolicy="no-referrer"/>}
    <div className="premium-featured-content">
      <span className="feature-label">{track ? recent ? "Listen again" : "In rotation" : "Your library"}</span>
      <h2>{track?.title || "Find your first song"}</h2>
      {track && <p>{track.artist}</p>}
      <div className="premium-featured-actions">
        <button type="button" className="premium-hero-play" onClick={()=>track?onPlay(track):onDiscover()}>
          <img src={iconUrl(track?"play":"search")} alt=""/>{track?"Play song":"Search music"}
        </button>
        {track && <button type="button" className="feature-like" aria-pressed={liked}
          aria-label={(liked?"Unlike ":"Like ")+track.title} onClick={()=>onLike(track)}>
          <img src={iconUrl(liked?"heart-filled":"heart")} alt=""/>
        </button>}
      </div>
    </div>
  </section>;
}
