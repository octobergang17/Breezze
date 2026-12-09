import {isCatalogTrackId} from "./providerTrackId.ts";
import type {LibraryTrack} from "./localLibrary.ts";

const PREFIX="urn:breezze:track:";
export const PLAYLIST_IMPORT_LIMIT=1024*1024;
const MAX_TRACKS=1000;
export type PortablePlaylist={name:string;tracks:LibraryTrack[]};
function record(value:unknown):Record<string,unknown>{
  return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
function clean(value:unknown,max:number):string{
  return typeof value==="string"?value.trim().slice(0,max):"";
}
/** Exports opaque identities, not authenticated, signed or downloadable URLs. */
export function exportJspf(name:string,tracks:readonly LibraryTrack[]):string{
  return JSON.stringify({playlist:{title:clean(name,80),track:tracks.slice(0,MAX_TRACKS).filter(t=>isCatalogTrackId(t.id)).map(t=>({
    identifier:[PREFIX+t.id],title:clean(t.title,200),creator:clean(t.artist,200)
  }))}},null,2);
}
/** CSV cells are quoted and spreadsheet formula-like values neutralized. */
function csvCell(value:string):string{
  const safe=/^[\s\u0000-\u001f]*[=+\-@]/.test(value)?"'"+value:value;
  return '"'+safe.replace(/"/g,'""')+'"';
}
export function exportPlaylistCsv(tracks:readonly LibraryTrack[]):string{
  return ["recording_id,title,artist",...tracks.slice(0,MAX_TRACKS).filter(t=>isCatalogTrackId(t.id)).map(t=>[t.id,t.title,t.artist].map(csvCell).join(","))].join("\r\n")+"\r\n";
}
/** Accept only portable recording IDs, never locations, media URLs or credentials.
 * Unknown external identifiers require a separate identity matching workflow. */
export function parseJspf(raw:string):PortablePlaylist{
  if(new TextEncoder().encode(raw).length>PLAYLIST_IMPORT_LIMIT)throw new Error("Playlist file exceeds 1 MiB.");
  const root=record(JSON.parse(raw)),playlist=record(root.playlist);
  const name=clean(playlist.title,80)||"Imported playlist";
  if(!Array.isArray(playlist.track)||playlist.track.length>MAX_TRACKS)throw new Error("Expected at most 1,000 playlist tracks.");
  const seen=new Set<string>(),tracks:LibraryTrack[]=[];
  for(const row of playlist.track){
    const track=record(row);
    const identifiers=Array.isArray(track.identifier)?track.identifier:[track.identifier];
    const candidates=identifiers.filter((v):v is string=>typeof v==="string"&&v.startsWith(PREFIX)).map(v=>v.slice(PREFIX.length)).filter(isCatalogTrackId);
    if(new Set(candidates).size!==1)continue;
    const id=candidates[0],title=clean(track.title,200),artist=clean(track.creator,200);
    if(!title||!artist||seen.has(id))continue;
    seen.add(id);tracks.push({id,title,artist,artwork:null});
  }
  if(!tracks.length)throw new Error("No supported Breezze recording identities were found.");
  return {name,tracks};
}
