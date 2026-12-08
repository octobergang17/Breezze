import { ArtworkImage } from "./ArtworkImage";
import type { Track } from "../api/ytmusic";
import type { RecoveryCard } from "../domain/inAppRecovery";
import { iconUrl } from "./icons";

interface Props {
  track: Track;
  mode: "audio" | "video";
  loading: boolean;
  message: string | null;
  alternatives: RecoveryCard[];
  onChoose: (card: RecoveryCard) => void;
  onRetry: () => void;
}

/** Playback recovery stays in Breezze. A returned video result is only a
 * candidate: the provider's actual embedded player decides playability.
 */
export function InAppPlaybackRecovery({
  track, mode, loading, message, alternatives, onChoose, onRetry,
}: Props) {
  return <section className="in-app-recovery" aria-label="In-app playback recovery">
    <div className="in-app-recovery-header">
      <span className="eyebrow">BREEZZE NOW PLAYING</span>
      <h2>Try another version here</h2>
      <p>{message || `Choose another ${mode === "audio" ? "recording" : "video"} or try this one again.`}</p>
      <button className="action" type="button" onClick={onRetry}>
        <img src={iconUrl("refresh")} alt=""/> Retry this track
      </button>
    </div>
    {loading ? <p role="status" className="in-app-recovery-loading">
      Searching for other public versions of {track.title}…
    </p> : alternatives.length ? <>
      <h3>Other {mode==="audio"?"recordings":"video versions"}</h3>
      <div className="in-app-recovery-results" role="list">
        {alternatives.map(card=><div role="listitem" key={card.id}>
          <button type="button" className="in-app-recovery-result"
            onClick={()=>onChoose(card)} aria-label={"Try "+card.title+" inside Breezze"}>
            <span className="in-app-recovery-cover">
              {card.artwork?<ArtworkImage src={card.artwork} sizes="96px"/>:
                <img className="in-app-recovery-fallback" src="/brand/breezze-symbol-white.svg" alt=""/>}
            </span>
            <span className="in-app-recovery-text">
              <strong>{card.title}</strong><small>{card.subtitle}</small>
              <span>{card.recording ? "Connected music source · Try audio" : "Play in Breezze"}</span>
            </span>
            <img className="in-app-recovery-play" src={iconUrl("play")} alt=""/>
          </button>
        </div>)}
      </div>
    </>:<p role="status" className="in-app-recovery-empty">
      No other versions were found. Try a different song in Breezze Search.
    </p>}
  </section>;
}
