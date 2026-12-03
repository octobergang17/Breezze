import { CommonsImport } from "./CommonsImport";
import { LoadingRows } from "../ui/LoadingSkeleton";
import type { OfflineMediaEntry } from "./offlineMedia";
import { iconUrl } from "../ui/icons";
export function OfflineLibraryPanel({entries,loading,busy,error,onImport,onPlay,onExport,onRemove}:{
  entries:readonly OfflineMediaEntry[];
  loading:boolean;busy:boolean;error:string|null;
  onImport:(file:File)=>void;
  onPlay:(entry:OfflineMediaEntry)=>void;
  onExport:(entry:OfflineMediaEntry)=>void;
  onRemove:(entry:OfflineMediaEntry)=>void;
}) {
  return <section className="offline-library-panel" aria-labelledby="offline-files-heading">
    <div className="offline-library-heading">
      <div><span className="eyebrow">SAVED ON THIS DEVICE</span>
        <h2 id="offline-files-heading">Offline files</h2>
        <p>Play audio or videos you own or have permission to store.
          These files stay on this device and do not sync to your Breezze cloud account.</p></div>
      <label className="offline-import-button">
        <img src={iconUrl("plus")} alt=""/>
        <span>Import local file</span>
        <input type="file" accept="audio/*,video/mp4,video/webm"
          disabled={busy} aria-label="Choose your own audio or video file"
          onChange={event=>{
            const file=event.currentTarget.files?.[0];
            event.currentTarget.value="";
            if(file)onImport(file);
          }}/>
      </label>
    </div>
    <p className="offline-library-notice">Export local copy saves only a file you previously imported, where your browser supports downloads. Commons imports are limited to recordings marked CC0.
      Supported files: MP3, M4A, WAV, OGG, FLAC, MP4 and WebM (up to 150 MB each).
      Import availability depends on your device storage.</p>
    <CommonsImport onImport={onImport} disabled={busy}/>
    {error&&<p className="offline-library-error" role="alert">{error}</p>}
    {loading&&<LoadingRows count={3} label="Reading this device's offline files"/>}
    {!loading&&entries.length===0&&<p className="empty">
      No local audio or video files imported for this profile yet.
    </p>}
    <div className="offline-library-list">
      {entries.map(entry=><article key={entry.id} className="offline-library-row">
        <span className="offline-library-icon">
          <img src={iconUrl(entry.kind==="video"?"video":"audio")} alt=""/>
        </span>
        <div className="offline-library-meta">
          <strong title={entry.title}>{entry.title}</strong>
          <small>{entry.kind==="audio"?"Audio":"Video"} ·
            {" "}{Math.max(1,Math.round(entry.sizeBytes/1048576))} MB · Local</small>
        </div>
        <button type="button" className="offline-play" disabled={busy}
          onClick={()=>onPlay(entry)}>
          <img src={iconUrl("play")} alt=""/> Play in Breezze
        </button>
        <button type="button" className="offline-export" disabled={busy}
          aria-label={"Export local copy of "+entry.title}
          onClick={()=>onExport(entry)} title="Save a copy of your imported file">
          <img src={iconUrl("downloads")} alt=""/> Save copy
        </button>
        <button type="button" className="offline-delete" disabled={busy}
          aria-label={"Delete local file "+entry.title}
          onClick={()=>onRemove(entry)} title="Remove local copy">
          <img src={iconUrl("trash")} alt=""/>
        </button>
      </article>)}
    </div>
  </section>;
}
