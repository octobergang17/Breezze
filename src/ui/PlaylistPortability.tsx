import {useState} from "react";
import {exportJspf,exportPlaylistCsv,parseJspf,PLAYLIST_IMPORT_LIMIT,type PortablePlaylist} from "../domain/playlistPortability";
import type {LibraryTrack} from "../domain/localLibrary";

function saveFile(name:string,contents:string,mime:string,extension:string){
  const stem=name.replace(/[^\p{L}\p{N} ._-]/gu,"_").slice(0,80).trim()||"playlist";
  const url=URL.createObjectURL(new Blob([contents],{type:mime}));
  const link=document.createElement("a");link.href=url;link.download=stem+extension;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
export function PlaylistExport({name,tracks}:{name:string;tracks:readonly LibraryTrack[]}){
  return <div className="inline-actions">
    <button className="action" type="button" disabled={!tracks.length} onClick={()=>saveFile(name,exportJspf(name,tracks),"application/json",".jspf")}>Export JSPF</button>
    <button className="action" type="button" disabled={!tracks.length} onClick={()=>saveFile(name,exportPlaylistCsv(tracks),"text/csv;charset=utf-8",".csv")}>Export CSV</button>
  </div>;
}
export function PlaylistImport({onImport,disabled}:{onImport:(playlist:PortablePlaylist)=>void;disabled:boolean}){
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  return <section className="setting-group" aria-label="Import playlist" style={{minWidth:0,maxWidth:"100%",boxSizing:"border-box",overflowWrap:"anywhere"}}>
    <label style={{display:"block",minWidth:0}}>Import Breezze JSPF playlist<input style={{display:"block",width:"100%",minWidth:0,maxWidth:"100%",boxSizing:"border-box"}} type="file" accept=".jspf,.json,application/json" disabled={disabled||busy} onChange={async event=>{
      const file=event.currentTarget.files?.[0];event.currentTarget.value="";
      if(!file)return;
      setBusy(true);setNotice("");
      try{
        if(file.size>PLAYLIST_IMPORT_LIMIT)throw new Error("Playlist file exceeds 1 MiB.");
        const playlist=parseJspf(await file.text());onImport(playlist);
        setNotice("Read "+playlist.tracks.length+" supported recording identities. No media files were imported.");
      }catch(error){setNotice(error instanceof Error?error.message:"Could not read playlist.");}
      finally{setBusy(false);}
    }}/></label>
    <small>Imports supported Breezze recording identifiers only. External media URLs and credentials are ignored.</small>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
