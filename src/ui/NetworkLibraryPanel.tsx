import {useEffect,useRef,useState} from "react";
import {createMountedShareAdapter,createWebDavAdapter,type MountedDirectory,type NetworkStorageAdapter} from "../domain/networkStorage";
import {scanNetworkLibrary,type NetworkLibrary} from "../domain/networkLibrary";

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
export function NetworkLibraryPanel(){
  const [address,setAddress]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [result,setResult]=useState<NetworkLibrary|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const current=useRef<AbortController|null>(null);
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;current.current?.abort();},[]);
  const canPick=typeof window!=="undefined"&&Boolean(picker());
  async function start(make:()=>Promise<NetworkStorageAdapter>){
    const ticket=++generation.current;
    current.current?.abort();
    const controller=new AbortController();
    current.current=controller;
    setBusy(true);setError("");setResult(null);
    try{
      const adapter=await make();
      if(ticket!==generation.current)return;
      const library=await scanNetworkLibrary(crypto.randomUUID(),adapter,controller.signal);
      if(ticket===generation.current&&!controller.signal.aborted)setResult(library);
    }catch(failure){
      if(ticket===generation.current&&!controller.signal.aborted&&!(failure instanceof DOMException&&failure.name==="AbortError"))
        setError("Unable to scan this source. Check the address, credentials, permissions and network access.");
    }finally{
      if(ticket===generation.current){current.current=null;setBusy(false);}
    }
  }
  function cancel(){
    generation.current++;current.current?.abort();current.current=null;setBusy(false);setPassword("");
  }
  return <section className="setting-group" aria-label="Network music sources">
    <h3>Network music sources</h3>
    <p>Scan your own remote music folders. Connections and results are session-only. Playback from network sources is not enabled yet.</p>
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
    {result&&<><p>File names provide provisional metadata; they do not verify recording identity or playback support.</p>
      {result.truncated&&<p>Scan stopped at its safety limits.</p>}
      {result.tracks.length>200&&<p>Showing the first 200 results.</p>}
      <ul>{result.tracks.slice(0,200).map(track=><li key={track.id}>
        <strong>{track.title}</strong>{track.artist?" — "+track.artist:""}{track.album?" · "+track.album:""}
      </li>)}</ul>
      <button type="button" className="action" onClick={()=>setResult(null)}>Clear results</button></>}
  </section>;
}
