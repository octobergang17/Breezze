import type {Track} from "../api/ytmusic.ts";
import {isArchiveTrackId,isCommonsTrackId} from "./providerTrackId.ts";

export type OpenSearchSource="internet_archive"|"wikimedia_commons";
export const OPEN_SEARCH_SOURCES:readonly OpenSearchSource[]=["internet_archive","wikimedia_commons"];
const PER_SOURCE=4;

/** Keep provider identity and prevent one catalog or a repeat from filling the
 * whole small, federated section. This is not a match/substitute for a YT hit. */
export function openCatalogPreview(source:OpenSearchSource,tracks:readonly Track[]):Track[]{
  const belongs=source==="internet_archive"?isArchiveTrackId:isCommonsTrackId;
  const seen=new Set<string>();
  const results:Track[]=[];
  for(const track of tracks){
    if(!belongs(track.id)||seen.has(track.id))continue;
    seen.add(track.id);results.push(track);
    if(results.length===PER_SOURCE)break;
  }
  return results;
}
