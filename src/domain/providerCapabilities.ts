/** Breezze media-source contracts — no content extraction or provider bypass.
 *
 * Provider metadata is NOT a playback license. The platform must bind media
 * operations to a user-specific, supported capability and native provider SDK
 * or an independently licensed/user-controlled source.
 */
export type ProviderId =
  | "ytmusic" | "spotify" | "deezer" | "apple-music"
  | "user-media" | "first-party-licensed";
export type ProviderTransport = "official-embed" | "provider-sdk" |
  "authorized-hls" | "authorized-dash" | "authorized-progressive" |
  "device-file";
export interface SourceCapabilities {
  provider: ProviderId;
  discovery: boolean;
  audio: boolean;
  video: boolean;
  download: boolean;
  playlists: boolean;
  lyrics: boolean;
  requiresUserAccount: boolean;
  transports: readonly ProviderTransport[];
  sourceOfTruth: "provider" | "user" | "breezze";
}
export interface UserMediaEntitlement {
  source: ProviderId;
  /** Permission for THIS user and THIS recording, not just metadata. */
  playbackAllowed: boolean;
  downloadAllowed: boolean;
  expiresAt?: number;
  regionAllowed: boolean;
  accountVerified: boolean;
  termsAccepted: boolean;
}
export interface PlaybackIntent {
  source: ProviderId;
  transport: ProviderTransport;
  mediaKind: "audio" | "video";
  operation: "play" | "download";
}
export interface CapabilityDecision {
  allowed: boolean;
  code: "READY" | "UNSUPPORTED_SOURCE" | "UNSUPPORTED_TRANSPORT" |
    "UNSUPPORTED_MEDIA_KIND" | "REGION_BLOCKED" | "AUTH_REQUIRED" |
    "RIGHTS_REQUIRED" | "DOWNLOAD_NOT_PERMITTED" | "EXPIRED";
  reason: string;
}

/** Technical SDK capability only. Rights and subscriptions are per-user. */
export const SOURCES: Readonly<Record<ProviderId, SourceCapabilities>> = {
  ytmusic: {
    provider:"ytmusic",discovery:true,audio:false,video:true,download:false,
    playlists:true,lyrics:true,requiresUserAccount:false,
    transports:["official-embed"],sourceOfTruth:"provider",
  },
  spotify: {
    provider:"spotify",discovery:true,audio:true,video:false,download:false,
    playlists:true,lyrics:false,requiresUserAccount:true,
    transports:["provider-sdk"],sourceOfTruth:"provider",
  },
  deezer: {
    provider:"deezer",discovery:true,audio:false,video:false,download:false,
    playlists:true,lyrics:false,requiresUserAccount:true,
    transports:[],sourceOfTruth:"provider",
  },
  "apple-music": {
    provider:"apple-music",discovery:true,audio:true,video:false,download:false,
    playlists:true,lyrics:true,requiresUserAccount:true,
    transports:["provider-sdk"],sourceOfTruth:"provider",
  },
  "user-media": {
    provider:"user-media",discovery:false,audio:true,video:true,download:true,
    playlists:true,lyrics:false,requiresUserAccount:false,
    transports:["device-file","authorized-progressive","authorized-hls",
      "authorized-dash"],sourceOfTruth:"user",
  },
  "first-party-licensed": {
    provider:"first-party-licensed",discovery:true,audio:true,video:true,download:true,
    playlists:true,lyrics:true,requiresUserAccount:true,
    transports:["authorized-progressive","authorized-hls","authorized-dash"],
    sourceOfTruth:"breezze",
  },
};

/** Every denied provider action is explicit. Never turn an API result into a
 * stream right. SDK-managed DRM/licenses stay inside provider-owned SDKs.
 */
export function decideMediaCapability(intent:PlaybackIntent,
  entitlement:UserMediaEntitlement | null,now=Date.now()):CapabilityDecision {
  const failed=(code:CapabilityDecision["code"],reason:string):CapabilityDecision =>
    ({allowed:false,code,reason});
  const source=SOURCES[intent.source];
  if(!source) return failed("UNSUPPORTED_SOURCE","This media source is not supported.");
  if(!source.transports.includes(intent.transport))
    return failed("UNSUPPORTED_TRANSPORT","This provider does not support that playback transport.");
  if(intent.mediaKind==="audio"&&!source.audio || intent.mediaKind==="video"&&!source.video)
    return failed("UNSUPPORTED_MEDIA_KIND","This media mode is unavailable from this provider.");
  if(intent.operation==="download"&&!source.download)
    return failed("DOWNLOAD_NOT_PERMITTED","This provider does not grant Breezze media downloads.");
  if(!entitlement || entitlement.source!==intent.source)
    return failed(source.requiresUserAccount ? "AUTH_REQUIRED":"RIGHTS_REQUIRED",
      "A valid, source-specific user entitlement is required.");
  if(!entitlement.regionAllowed)
    return failed("REGION_BLOCKED","This recording is not available in this region.");
  if(source.requiresUserAccount&&!entitlement.accountVerified)
    return failed("AUTH_REQUIRED","Sign in with the supported provider account.");
  if(!entitlement.termsAccepted || !entitlement.playbackAllowed)
    return failed("RIGHTS_REQUIRED","Playback permission for this recording is missing.");
  if(entitlement.expiresAt!==undefined && (
    !Number.isFinite(entitlement.expiresAt)||entitlement.expiresAt<=now))
    return failed("EXPIRED","Playback authorization has expired.");
  if(intent.operation==="download"&&!entitlement.downloadAllowed)
    return failed("DOWNLOAD_NOT_PERMITTED","Offline permission for this recording is missing.");
  return {allowed:true,code:"READY",reason:"Supported playback entitlement and transport."};
}
