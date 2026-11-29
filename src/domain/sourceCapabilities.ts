/** Breezze V8 universal source contract.
 *
 * A discovery hit is NOT a streaming right. Media transports and offline
 * grants must be verified per provider, user, territory, and current time.
 * This module never extracts signatures, copies catalog media or exposes keys.
 */
export type SourceId = "ytmusic-public" | "youtube-embed" | "spotify-sdk" |
  "apple-musickit" | "deezer-partner" | "user-media";
export type StreamTransport = "none" | "embed" | "provider-sdk" | "hls" |
  "dash" | "progressive";
export type AccessState = "available" | "login-required" | "subscription-required" |
  "region-blocked" | "embed-restricted" | "rights-unverified" |
  "provider-unavailable";
export interface SourceCapabilities {
  id: SourceId;
  discovery: boolean;
  audio: boolean;
  video: boolean;
  lyrics: boolean;
  playlists: boolean;
  /** Possible only where a verified user-/rights-specific grant is supplied. */
  offline: boolean;
  transports: readonly StreamTransport[];
  requiresUserSession: boolean;
  configured: boolean;
}
/** These are implementation status, not claims that official catalogs are open. */
export const SOURCES: Readonly<Record<SourceId, SourceCapabilities>> = {
  "ytmusic-public": {
    id:"ytmusic-public", discovery:true, audio:false,video:false,
    lyrics:true,playlists:true,offline:false,
    transports:["none"],requiresUserSession:false,configured:true,
  },
  "youtube-embed": {
    id:"youtube-embed",discovery:true,audio:false,video:true,
    lyrics:false,playlists:true,offline:false,
    transports:["embed"],requiresUserSession:false,configured:true,
  },
  "spotify-sdk": {
    id:"spotify-sdk",discovery:false,audio:true,video:false,
    lyrics:false,playlists:false,offline:false,
    transports:["provider-sdk"],requiresUserSession:true,configured:false,
  },
  "apple-musickit": {
    id:"apple-musickit",discovery:false,audio:true,video:false,
    lyrics:false,playlists:false,offline:false,
    transports:["provider-sdk"],requiresUserSession:true,configured:false,
  },
  "deezer-partner": {
    id:"deezer-partner",discovery:false,audio:false,video:false,
    lyrics:false,playlists:false,offline:false,
    transports:["none"],requiresUserSession:true,configured:false,
  },
  "user-media": {
    id:"user-media",discovery:false,audio:true,video:true,
    lyrics:false,playlists:true,offline:true,
    transports:["hls","dash","progressive"],
    requiresUserSession:true,configured:false,
  },
};
export const SOURCE_LABELS: Readonly<Record<SourceId,string>> = {
  "ytmusic-public":"YouTube Music discovery",
  "youtube-embed":"Official YouTube video player",
  "spotify-sdk":"Spotify Playback SDK",
  "apple-musickit":"Apple MusicKit",
  "deezer-partner":"Deezer partner integration",
  "user-media":"Your authorized media",
};

export interface PlaybackGrant {
  provider: SourceId;
  mediaId: string;
  transport: StreamTransport;
  status: AccessState;
  /** Determined by a verified provider, never by raw get_song status 'OK'. */
  playbackAuthorized: boolean;
  /** Exact user ID, never a shared developer Google session. */
  userId?: string;
  region?: string;
  expiresAtMs?: number;
  licenseId?: string;
  offlineAuthorized?: boolean;
}
export interface PlaybackDecision {
  allowed: boolean;
  reason: string;
  transport: StreamTransport | null;
}
const MEDIA_ID=/^[A-Za-z0-9_:.-]{1,180}$/;
export function canStartPlayback(
  source: SourceCapabilities, grant: PlaybackGrant,
  userId: string | null, now=Date.now(),
): PlaybackDecision {
  const denied=(reason:string):PlaybackDecision=>({allowed:false,reason,transport:null});
  if (!source.configured) return denied("Provider is not configured.");
  if (source.id!==grant.provider || !MEDIA_ID.test(grant.mediaId))
    return denied("Provider or media identity mismatch.");
  if (source.requiresUserSession && (!userId || grant.userId!==userId))
    return denied("This source requires its own user session.");
  if (grant.status!=="available" || !grant.playbackAuthorized)
    return denied("Playback access is not confirmed: "+grant.status);
  if (grant.expiresAtMs!==undefined &&
    (!Number.isFinite(grant.expiresAtMs) || now>=grant.expiresAtMs))
    return denied("Playback authorization has expired.");
  if (grant.transport==="none" || !source.transports.includes(grant.transport))
    return denied("No supported authorized playback transport.");
  if (grant.transport==="embed" && !source.video)
    return denied("Embedded video is not supported.");
  if (grant.transport!=="embed" && !source.audio && !source.video)
    return denied("This provider cannot deliver playable media.");
  return {allowed:true,reason:"Playback capability confirmed",transport:grant.transport};
}
export interface OfflineGrant extends PlaybackGrant {
  /** Exact media-resource entitlement, not provider search metadata. */
  offlineAuthorized: boolean;
  /** DRM or self-owned media must be bound to the correct identity. */
  licenseId: string;
}
export function canSaveOffline(
  source: SourceCapabilities, grant: OfflineGrant,
  userId: string | null, now=Date.now(),
): PlaybackDecision {
  const allowed=canStartPlayback(source,grant,userId,now);
  if (!allowed.allowed) return allowed;
  if (!source.offline || !grant.offlineAuthorized ||
      grant.transport==="embed" || !grant.licenseId)
    return {allowed:false,reason:"Offline media is not licensed for this source.",transport:null};
  if (!userId || grant.userId!==userId)
    return {allowed:false,reason:"Offline grants must be bound to a user.",transport:null};
  return {allowed:true,reason:"Offline media right confirmed",transport:allowed.transport};
}
