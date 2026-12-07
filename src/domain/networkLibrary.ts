// SPDX-License-Identifier: GPL-3.0-only
// Adapted from Convx NetworkLibraryScanner.kt and NetworkMedia.kt, revision
// 00377fe3b6ff63dfaa8abb385c6035eb137a596f. Copyright Convx contributors.
// Modified 2026-12-07 for TypeScript, bounded queues and strict path containment.
import {pathSegments,type NetworkEntry,type NetworkStorageAdapter} from "./networkStorage.ts";

export interface NetworkTrack {
  id:string; path:string; title:string; artist:string|null; album:string|null;
  artworkPath:string|null; size:number|null;
}
export interface NetworkLibrary {tracks:NetworkTrack[];truncated:boolean;foldersScanned:number}
const AUDIO=new Set(["mp3","m4a","flac","ogg","oga","opus","aac","wav","wma","aif","aiff","webm"]);
const IMAGE=new Set(["jpg","jpeg","png","webp"]);
const COVER_PRIORITY=["cover","folder","front","albumart"];
const extension=(name:string)=>name.split(".").at(-1)?.toLowerCase()??"";
const stem=(name:string)=>name.replace(/\.[^.]*$/,"").trim();
const parent=(path:string)=>pathSegments(path).slice(0,-1).join("/");
const sourceIdPattern=/^[A-Za-z0-9_-]{1,80}$/;
export function networkTrackId(sourceId:string,path:string){
  if(!sourceIdPattern.test(sourceId))throw new Error("Invalid network source identifier");
  const parts=pathSegments(path);
  if(!parts.length)throw new Error("Invalid network media path");
  return "breezze-network://"+sourceId+"/"+parts.map(encodeURIComponent).join("/");
}
function validChild(folder:string,entry:NetworkEntry):boolean{
  try {
    const parts=pathSegments(entry.path);
    return parts.length>0&&parts.at(-1)===entry.name&&parent(entry.path)===folder&&
      typeof entry.directory==="boolean"&&(entry.size===null||
        Number.isSafeInteger(entry.size)&&entry.size>=0);
  } catch{return false;}
}
function mediaTrack(sourceId:string,entry:NetworkEntry,images:NetworkEntry[]):NetworkTrack{
  const fileStem=stem(entry.name)||entry.name,split=fileStem.indexOf(" - ");
  const prefix=split<0?"":fileStem.slice(0,split).trim();
  const title=split<0?fileStem:fileStem.slice(split+3).trim()||fileStem;
  const artist=prefix&&!/^\d+$/.test(prefix)?prefix:null;
  const folder=parent(entry.path);
  const priority=(image:NetworkEntry)=>{
    const name=stem(image.name).toLowerCase();
    if(name===fileStem.toLowerCase())return 0;
    const index=COVER_PRIORITY.indexOf(name);return index<0?5:index+1;
  };
  const artwork=images.slice().sort((a,b)=>priority(a)-priority(b)||a.path.localeCompare(b.path))[0];
  return {id:networkTrackId(sourceId,entry.path),path:entry.path,title,artist,
    album:folder?pathSegments(folder).at(-1)!:null,artworkPath:artwork?.path??null,size:entry.size};
}
/** Read metadata only, with bounded breadth-first traversal. No media bytes fetched. */
export async function scanNetworkLibrary(sourceId:string,adapter:Pick<NetworkStorageAdapter,"list">,
  signal?:AbortSignal,limits:{maxTracks?:number;maxFolders?:number;maxEntries?:number}={}):Promise<NetworkLibrary>{
  if(!sourceIdPattern.test(sourceId))throw new Error("Invalid network source identifier");
  const maxTracks=limits.maxTracks??10000,maxFolders=limits.maxFolders??1000,maxEntries=limits.maxEntries??100000;
  if(![maxTracks,maxFolders,maxEntries].every(n=>Number.isSafeInteger(n)&&n>0&&n<=100000)||
    maxFolders>10000)throw new Error("Invalid network scan limits");
  const queued=new Set([""]),folders=[""],files=new Map<string,NetworkEntry>();
  const images=new Map<string,NetworkEntry[]>();
  let truncated=false,scanned=0,entries=0;
  scan:for(let i=0;i<folders.length;i++){
    signal?.throwIfAborted();
    const folder=folders[i],listing=await adapter.list(folder,signal);
    signal?.throwIfAborted();scanned++;
    for(const entry of listing){
      signal?.throwIfAborted();
      if(++entries>maxEntries){truncated=true;break scan;}
      if(!validChild(folder,entry))continue;
      if(entry.directory){
        if(queued.has(entry.path))continue;
        if(queued.size>=maxFolders){truncated=true;continue;}
        queued.add(entry.path);folders.push(entry.path);
      }else if(AUDIO.has(extension(entry.name))&&!files.has(entry.path)){
        if(files.size>=maxTracks){truncated=true;break scan;}
        files.set(entry.path,entry);
      }else if(IMAGE.has(extension(entry.name))){
        const rows=images.get(folder)??[];
        if(rows.length<100&&!rows.some(row=>row.path===entry.path)){rows.push(entry);images.set(folder,rows);}
      }
    }
  }
  signal?.throwIfAborted();
  return {tracks:[...files.values()].map(entry=>mediaTrack(sourceId,entry,images.get(parent(entry.path))??[])),
    truncated,foldersScanned:scanned};
}
