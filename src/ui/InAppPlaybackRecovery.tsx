import type { CatalogCard, Track } from "../api/ytmusic";
import { iconUrl } from "./icons";

interface Props {
  track: Track;
  loading: boolean;
  alternatives: CatalogCard[];
  onChoose: (card: CatalogCard) => void;
  onRetry: () => void;
}

/** Playback recovery stays in Breezze. A returned video result is only a
 * candidate: the provider's actual embedded player decides playability.
 */
export function InAppPlaybackRecovery({
  track, loading, alternatives, onChoose, onRetry,
}: Props) {
  return <section className="in-app-recovery" aria-label="In-app playback recovery">
    <div className="in-app-recovery-header">
      <span className="eyebrow">BREEZZE NOW PLAYING</span>
      <h2>Try another version here</h2>
      <p>This recording may be restricted by its provider. Choose a different
        public video without leaving Breezze. Playback is confirmed only after
        the embedded player actually starts.</p>
      <button className="action" type="button" onClick={onRetry}>
        <img src={iconUrl("refresh")} alt=""/> Retry this track
      </button>
    </div>
    {loading ? <p role="status" className="in-app-recovery-loading">
      Searching for other public versions of {track.title}…
    </p> : alternatives.length ? <>
      <h3>Other video versions</h3>
      <div className="in-app-recovery-results" role="list">
        {alternatives.map(card=><div role="listitem" key={card.id}>
          <button type="button" className="in-app-recovery-result"
            onClick={()=>onChoose(card)} aria-label={"Try "+card.title+" inside Breezze"}>
            <span className="in-app-recovery-cover">
              {card.artwork?<img src={card.artwork} alt="" loading="lazy" referrerPolicy="no-referrer"/>:
                <img className="in-app-recovery-fallback" src="/brand/breezze-symbol-white.svg" alt=""/>}
            </span>
            <span className="in-app-recovery-text">
              <strong>{card.title}</strong><small>{card.subtitle}</small>
              <span>Play in Breezze</span>
            </span>
            <img className="in-app-recovery-play" src={iconUrl("play")} alt=""/>
          </button>
        </div>)}
      </div>
    </>:<p role="status" className="in-app-recovery-empty">
      No alternate public videos were found. Try a different song in Breezze Search.
    </p>}
  </section>;
}
