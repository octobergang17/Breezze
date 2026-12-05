/** Opaque, provider-qualified track IDs; never treat an ID as an URL. */
const YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const ARCHIVE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export function isArchiveTrackId(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("archive:")) return false;
  const identifier = value.slice(8);
  return ARCHIVE.test(identifier) && !identifier.includes("..");
}
export function isCommonsTrackId(value:unknown):value is string {
  return typeof value==="string" && /^commons:[1-9][0-9]{0,11}$/.test(value);
}
export function isAudiusTrackId(value:unknown):value is string {
  return typeof value==="string" && /^audius:[A-Za-z0-9]{1,32}$/.test(value);
}
export function audiusIdentifier(value:string):string|null {
  return isAudiusTrackId(value) ? value.slice(7) : null;
}
export function isIndependentAudioRecording(value:unknown) {
  return isOpenRecording(value) || isAudiusTrackId(value);
}
export function isOpenRecording(value:unknown) { return isArchiveTrackId(value) || isCommonsTrackId(value); }
export function isCatalogTrackId(value: unknown): value is string {
  return typeof value === "string" && (YOUTUBE.test(value) || isIndependentAudioRecording(value));
}
export function archiveIdentifier(value: string): string | null {
  return isArchiveTrackId(value) ? value.slice(8) : null;
}
