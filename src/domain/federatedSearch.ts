import type {Track} from "../api/ytmusic.ts";
import {isArchiveTrackId,isCommonsTrackId,isAudiusTrackId} from "./providerTrackId.ts";

export type OpenSearchSource="internet_archive"|"wikimedia_commons"|"audius";
export const OPEN_SEARCH_SOURCES:readonly OpenSearchSource[]=["internet_archive","wikimedia_commons"];
const PER_SOURCE=4;

/** Keep provider identity and prevent one catalog or a repeat from filling the
 * whole small, federated section. This is not a match/substitute for a YT hit. */
export function openCatalogPreview(source:OpenSearchSource,tracks:readonly Track[]):Track[]{
  const belongs=source==="internet_archive"?isArchiveTrackId:source==="audius"?isAudiusTrackId:isCommonsTrackId;
  const seen=new Set<string>();
  const results:Track[]=[];
  for(const track of tracks){
    if(!belongs(track.id)||seen.has(track.id))continue;
    seen.add(track.id);results.push(track);
    if(results.length===PER_SOURCE)break;
  }
  return results;
}


/** Merge independent catalog results into one queue without treating a similar
 * title/artist as proof that two recordings are the same master. Interleave
 * by provider rank; every provider keeps its original opaque track identity. */
export function unifiedCatalogTracks(
  youtube:readonly Track[],
  archive:readonly Track[],
  commons:readonly Track[],
  external:readonly Track[] = [],
):Track[]{
  const groups=[youtube.filter(t=>/^[A-Za-z0-9_-]{11}$/.test(t.id)),
    archive.filter(t=>isArchiveTrackId(t.id)),commons.filter(t=>isCommonsTrackId(t.id)),external.filter(t=>isAudiusTrackId(t.id))];
  const result:Track[]=[];
  const seen=new Set<string>();
  const max=Math.max(...groups.map(group=>group.length));
  for(let i=0;i<max;i++){
    for(const group of groups){
      const track=group[i];
      if(!track||seen.has(track.id))continue;
      seen.add(track.id);result.push(track);
    }
  }
  return result;
}
