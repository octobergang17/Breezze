import {useEffect,useMemo,useRef,useState} from "react";
import {createMountedShareAdapter,createWebDavAdapter,MAX_WEBDAV_AUDIO_BYTES,networkAudioMime,type MountedDirectory,type NetworkStorageAdapter} from "../domain/networkStorage";
import {scanNetworkLibrary,type NetworkLibrary,type NetworkTrack} from "../domain/networkLibrary";
import {openProgressiveNetworkAudio,supportsNetworkBridge,type NetworkMediaResource} from "../domain/networkMediaBridge";
import {YTMusicStreamPlayer} from "../player/YTMusicStreamPlayer";
import type {YouTubePlayerHandle,YouTubePlayerSignal} from "../player/YouTubePlayer";

type DirectoryPicker=()=>Promise<MountedDirectory>;
function picker():DirectoryPicker|undefined{
  const fn=(window as Window&{showDirectoryPicker?:DirectoryPicker}).showDirectoryPicker;
  return fn?.bind(window);
}
function basicAuth(user:string,password:string){
  if(!user&&!password)return undefined;
  if(user.includes(":"))throw new Error("Invalid username");
  return "Basic "+btoa(Array.from(new TextEncoder().encode(user+":"+password),b=>String.fromCharCode(b)).join(""));
}

/** Private, read-only metadata scan. No credentials or media are saved. */
export function NetworkLibraryPanel({onAudioPlay,mainRequestId,mainPlaying,playbackRate}:{onAudioPlay:()=>void;mainRequestId:number;mainPlaying:boolean;playbackRate:number}){
  const [address,setAddress]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [result,setResult]=useState<NetworkLibrary|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const current=useRef<AbortController|null>(null);
  const generation=useRef(0);
  const adapterRef=useRef<NetworkStorageAdapter|null>(null);
  const audioRef=useRef<YouTubePlayerHandle|null>(null);
  const urlRef=useRef<string|null>(null);
  const resourceRef=useRef<NetworkMediaResource|null>(null);
  const audioRequest=useRef<AbortController|null>(null);
  const audioGeneration=useRef(0);
  const [audio,setAudio]=useState<{url:string;track:NetworkTrack;mimeType:string}|null>(null);
  const [audioBusy,setAudioBusy]=useState(false);
  const [audioError,setAudioError]=useState("");
  function releaseAudio(){
    audioGeneration.current++;audioRequest.current?.abort();audioRequest.current=null;
    audioRef.current?.pause();
    urlRef.current=null;resourceRef.current?.dispose();resourceRef.current=null;
  }
  function clearAudio(){
    releaseAudio();setAudio(null);setAudioBusy(false);setAudioError("");
  }
  useEffect(()=>()=>{generation.current++;current.current?.abort();adapterRef.current=null;releaseAudio();},[]);
  useEffect(()=>{audioRef.current?.pause();},[mainRequestId]);
  useEffect(()=>{if(mainPlaying)audioRef.current?.pause();},[mainPlaying]);
  async function openAudio(track:NetworkTrack){
    const adapter=adapterRef.current;
    if(!adapter)return;
    clearAudio();
    const ticket=++audioGeneration.current,controller=new AbortController();
    audioRequest.current=controller;setAudioBusy(true);
    try{
      const mime=networkAudioMime(track.path);
      if(!mime||!document.createElement("audio").canPlayType(mime))throw new Error("This device cannot decode this audio format.");
      let resource:NetworkMediaResource|undefined;
      if(adapter.protocol==="webdav"&&supportsNetworkBridge()){
        try{resource=await openProgressiveNetworkAudio(adapter,track,controller.signal);}
        catch(error){
          controller.signal.throwIfAborted();
          if(track.size===null||track.size>MAX_WEBDAV_AUDIO_BYTES)throw error;
        }
      }
      if(!resource){
        const blob=await adapter.openAudio(track.path,track.size,controller.signal);
        const url=URL.createObjectURL(blob);
        resource={url,dispose:()=>URL.revokeObjectURL(url)};
      }
      if(ticket!==audioGeneration.current||controller.signal.aborted){resource.dispose();return;}
      resourceRef.current=resource;urlRef.current=resource.url;
      setAudio({url:resource.url,track,mimeType:mime});
    }catch{
      if(ticket===audioGeneration.current&&!controller.signal.aborted)
        setAudioError("Unable to open this audio file. Check the format, connection and file size.");
    }finally{
      if(ticket===audioGeneration.current){audioRequest.current=null;setAudioBusy(false);}
    }
  }
  const canPick=typeof window!=="undefined"&&Boolean(picker());
  async function start(make:()=>Promise<NetworkStorageAdapter>){
    const ticket=++generation.current;
    current.current?.abort();
    const controller=new AbortController();
    current.current=controller;
    clearAudio();adapterRef.current=null;
    setBusy(true);setError("");setResult(null);
    try{
      const adapter=await make();
      if(ticket!==generation.current)return;
      const library=await scanNetworkLibrary(crypto.randomUUID(),adapter,controller.signal);
      if(ticket===generation.current&&!controller.signal.aborted){adapterRef.current=adapter;setResult(library);}
    }catch(failure){
      if(ticket===generation.current&&!controller.signal.aborted&&!(failure instanceof DOMException&&failure.name==="AbortError"))
        setError("Unable to scan this source. Check the address, credentials, permissions and network access.");
    }finally{
      if(ticket===generation.current){current.current=null;setBusy(false);}
    }
  }
  const playableTracks=useMemo(()=>{
    if(!result)return [];
    const protocol=adapterRef.current?.protocol;
    if(!protocol)return [];
    const element=document.createElement("audio");
    const support=new Map<string,boolean>();
    return result.tracks.filter(track=>{
      const mime=networkAudioMime(track.path);
      if(!mime)return false;
      if(!support.has(mime))support.set(mime,Boolean(element.canPlayType(mime)));
      return support.get(mime)===true&&(protocol!=="webdav"||
        (track.size!==null&&track.size>0&&(supportsNetworkBridge()||track.size<=MAX_WEBDAV_AUDIO_BYTES)));
    });
  },[result]);
  const playableIds=useMemo(()=>new Set(playableTracks.map(track=>track.id)),[playableTracks]);
  const cursor=playableTracks.findIndex(track=>track.id===audio?.track.id);
  const previous=cursor>0?playableTracks[cursor-1]:null;
  const next=cursor>=0&&cursor+1<playableTracks.length?playableTracks[cursor+1]:null;
  function onPlaybackSignal(signal:YouTubePlayerSignal,url:string){
    if(urlRef.current!==url)return;
    if(signal.type==="ERROR"||signal.type==="BLOCKED"||signal.type==="AUTOPLAY_BLOCKED")setAudioError(signal.message);
    else if(signal.type==="PLAYING")setAudioError("");
  }
  function cancel(){
    generation.current++;current.current?.abort();current.current=null;setBusy(false);setPassword("");
  }
  return <section className="setting-group" aria-label="Network music sources">
    <h3>Network music sources</h3>
    <p>Scan your own remote music folders. Connections and results are session-only. Open an audio file in this panel without importing it into your library.</p>
    <form onSubmit={event=>{
      event.preventDefault();
      const authUser=username,authPassword=password;
      setPassword("");
      void start(async()=>createWebDavAdapter(address.trim(),basicAuth(authUser,authPassword)));
    }}>
      <label className="setting-row"><span>WebDAV folder (HTTPS)</span>
        <input type="url" required placeholder="https://nas.example/music/" value={address} onChange={event=>setAddress(event.target.value)} disabled={busy}/></label>
      <label className="setting-row"><span>Username (optional)</span>
        <input type="text" autoComplete="off" value={username} onChange={event=>setUsername(event.target.value)} disabled={busy}/></label>
      <label className="setting-row"><span>Password (optional)</span>
        <input type="password" autoComplete="off" value={password} onChange={event=>setPassword(event.target.value)} disabled={busy}/></label>
      <button type="submit" className="action" disabled={busy||!address.trim()}>Scan WebDAV</button>
    </form>
    <p>WebDAV requires a trusted HTTPS certificate and compatible cross-origin access.</p>
    <button type="button" className="action" disabled={!canPick||busy} onClick={()=>{
      void start(async()=>{
        const select=picker();if(!select)throw new Error("Directory picker unavailable");
        return createMountedShareAdapter(await select());
      });
    }}>Choose mounted network folder</button>
    {!canPick&&<p>Folder selection is unavailable on this device. Native SMB connections are not enabled.</p>}
    {busy&&<button type="button" className="action" onClick={cancel}>Cancel scan</button>}
    <div aria-live="polite">{busy?"Scanning remote folders…":error|| (result?result.tracks.length+" audio files found across "+result.foldersScanned+" folders.":"")}</div>
    {audioBusy&&<p role="status">Opening audio… <button type="button" className="action" onClick={clearAudio}>Cancel audio</button></p>}
    {audioError&&<p role="alert">{audioError}</p>}
    {audio&&<div className="setting-group">
      <strong>{audio.track.title}</strong>
      <YTMusicStreamPlayer key={audio.url} ref={audioRef} kind="audio" nativeAudioControls
        audioLabel={"Network audio: "+audio.track.title} autoPlay={false} playbackRate={playbackRate} spatialEnabled={false}
        stream={{url:audio.url,mimeType:audio.mimeType,bitrate:0}}
        onAudioStart={onAudioPlay} onSignal={signal=>onPlaybackSignal(signal,audio.url)}/>
      <div role="group" aria-label="Private network queue">
        <button type="button" className="action" disabled={!previous||audioBusy} onClick={()=>{if(previous)void openAudio(previous);}}>Previous network track</button>
        <span>{cursor+1} / {playableTracks.length}</span>
        <button type="button" className="action" disabled={!next||audioBusy} onClick={()=>{if(next)void openAudio(next);}}>Next network track</button>
      </div>
      <button type="button" className="action" onClick={clearAudio}>Close audio</button>
      <p>This private queue uses Breezze’s shared audio renderer. Press Play after selecting a track. It does not sync history, likes or queue. Closing Network settings ends playback.</p>
    </div>}
    {result&&<><p>File names provide provisional metadata; they do not verify recording identity or playback support.</p>
      <p>WebDAV streams bounded byte ranges on supported browsers. Other environments can temporarily buffer files up to 16 MiB. Mounted files use device file handles. No files are saved by Breezze.</p>
      {result.truncated&&<p>Scan stopped at its safety limits.</p>}
      {result.tracks.length>200&&<p>Showing the first 200 results.</p>}
      <ul>{result.tracks.slice(0,200).map(track=><li key={track.id}>
        <strong>{track.title}</strong>{track.artist?" — "+track.artist:""}{track.album?" · "+track.album:""}
        <button type="button" className="action" aria-label={"Open "+track.title+" in network player"}
          disabled={audioBusy||!playableIds.has(track.id)}
          onClick={()=>void openAudio(track)}>Open audio</button>
      </li>)}</ul>
      <button type="button" className="action" onClick={()=>{clearAudio();adapterRef.current=null;setResult(null);}}>Clear results</button></>}
  </section>;
}
