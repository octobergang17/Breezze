import { canStartPlayback, canSaveOffline, type PlaybackGrant,
  type OfflineGrant, type SourceCapabilities, type SourceId } from "./sourceCapabilities.ts";

/** Host-neutral source adapter. Provider implementations can never turn
 * metadata lookup into an implicit playback or offline entitlement.
 */
export interface ExternalTrack {
  canonicalId: string;
  title: string;
  artist: string;
  sourceIds: Partial<Record<SourceId,string>>;
}
export interface SourceAdapter {
  readonly capabilities: SourceCapabilities;
  search(query:string, signal?:AbortSignal):Promise<ExternalTrack[]>;
  requestPlayback(mediaId:string, userId:string|null):Promise<PlaybackGrant>;
  requestOffline?(mediaId:string, userId:string):Promise<OfflineGrant>;
}
export type SourceReadiness =
  | {kind:"ready";provider:SourceId;grant:PlaybackGrant}
  | {kind:"unavailable";provider:SourceId;reason:string};

/** Never auto-substitute another provider's recording or another user's
 * OAuth credentials. Only adapters explicitly linked to the current track
 * can be selected.
 */
export async function resolveAuthorizedSource(
  track: ExternalTrack,
  adapters:ReadonlyMap<SourceId,SourceAdapter>,
  userId:string|null,
  preference:readonly SourceId[],
  now=Date.now(),
):Promise<SourceReadiness> {
  let last:SourceReadiness={kind:"unavailable",provider:preference[0]??"ytmusic-public",
    reason:"No authorized source for this recording."};
  for(const id of preference){
    const mediaId=track.sourceIds[id];
    const adapter=adapters.get(id);
    if(!mediaId || !adapter || adapter.capabilities.id !== id || !adapter.capabilities.configured) continue;
    if(adapter.capabilities.requiresUserSession && !userId) continue;
    try {
      const grant=await adapter.requestPlayback(mediaId,userId);
      if(grant.mediaId !== mediaId) {
        last={kind:"unavailable",provider:id,reason:"The provider returned a different recording."};
        continue;
      }
      const decision=canStartPlayback(adapter.capabilities,grant,userId,now);
      if(decision.allowed) return {kind:"ready",provider:id,grant};
      last={kind:"unavailable",provider:id,reason:decision.reason};
    } catch {
      last={kind:"unavailable",provider:id,
        reason:"The provider could not confirm a playable source."};
    }
  }
  return last;
}

/** Offline is an independent grant, never cached signed playback URLs. */
export async function requestAuthorizedOffline(
  adapter:SourceAdapter,mediaId:string,userId:string|null,now=Date.now(),
):Promise<{allowed:boolean;reason:string;grant?:OfflineGrant}> {
  if(!userId || !adapter.capabilities.offline || !adapter.requestOffline)
    return {allowed:false,reason:"Offline downloads are unavailable for this source."};
  try{
    const grant=await adapter.requestOffline(mediaId,userId);
    if(grant.mediaId !== mediaId)
      return {allowed:false,reason:"The offline grant is for a different recording."};
    const decision=canSaveOffline(adapter.capabilities,grant,userId,now);
    if(!decision.allowed) return {allowed:false,reason:decision.reason};
    return {allowed:true,reason:decision.reason,grant};
  } catch {
    return {allowed:false,reason:"Offline license verification failed."};
  }
}
