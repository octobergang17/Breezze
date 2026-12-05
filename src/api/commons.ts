import type { PublisherAudio, Track } from "./ytmusic";
import { isCommonsTrackId } from "../domain/providerTrackId.ts";

interface Recording {
  id: string;
  title: string;
  artist: string;
  url: string;
  mime: string;
  size: number;
}

interface FileInfo {
  url?: unknown;
  mime?: unknown;
  mediatype?: unknown;
  size?: unknown;
  extmetadata?: { LicenseUrl?: { value?: unknown }; Artist?: { value?: unknown } };
}

const cc0License = "https://creativecommons.org/publicdomain/zero/1.0/";
const audioFormats = new Set(["audio/ogg", "audio/mpeg", "audio/flac", "audio/wav"]);

export type CommonsCursor = {offset:number; token:string};
async function recordingPage(selector: Record<string, string>, signal?: AbortSignal): Promise<{rows:Recording[];nextCursor:CommonsCursor|null}> {
  const params = new URLSearchParams({
    ...selector, action: "query", prop: "imageinfo", iiprop: "url|mime|mediatype|size|extmetadata",
    iiextmetadatafilter: "LicenseUrl|Artist", origin: "*", format: "json",
  });
  const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params, { signal, credentials: "omit" });
  if (!response.ok) throw new Error("Wikimedia Commons could not load recordings.");
  const data = await response.json();
  if (data.error) throw new Error("Wikimedia Commons could not complete this request.");

  const result: Recording[] = [];
  const pages: Record<string, {title?: string; imageinfo?: FileInfo[]}> = data.query?.pages ?? {};
  for (const [number, page] of Object.entries(pages)) {
    const info = page?.imageinfo?.[0];
    const id = "commons:" + number;
    if (!isCommonsTrackId(id) || !page?.title?.startsWith("File:") || !info) continue;
    // Commons also serves Ogg audio and video using a shared container MIME.
    const mime = info.mime === "application/ogg" && info.mediatype === "AUDIO" ? "audio/ogg" : info.mime;
    const license = info.extmetadata?.LicenseUrl?.value;
    if (typeof mime !== "string" || !audioFormats.has(mime) ||
        typeof info.url !== "string" || !info.url.startsWith("https://upload.wikimedia.org/") ||
        typeof info.size !== "number" || !Number.isSafeInteger(info.size) || info.size <= 0 ||
        typeof license !== "string" || !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0(?:\/deed\.[a-z]{2,3}(?:[-_][a-zA-Z]{2,8})?)?\/?$/.test(license)) continue;

    const credit = info.extmetadata?.Artist?.value;
    const artist = typeof credit === "string" ? credit.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "";
    result.push({ id, artist: artist || "Unknown artist", title: page.title.slice(5), url: info.url, mime, size: info.size });
  }
  const offset=data.continue?.gsroffset, token=data.continue?.continue;
  const previous=Number(selector.gsroffset??0);
  const nextCursor=Number.isSafeInteger(offset)&&offset>previous&&offset<=10000&&
    typeof token==="string"&&token.length<=200
    ? {offset:Number(offset),token} : null;
  return {rows:result,nextCursor};
}
async function recordings(selector: Record<string,string>,signal?:AbortSignal):Promise<Recording[]> {
  return (await recordingPage(selector,signal)).rows;
}

export async function searchCommonsRecordings(query: string, signal?: AbortSignal) {
  const term = query.trim();
  if (!term || term.length > 120) return [];
  // Search the structured CC0 license first, then validate the license again per file.
  return recordings({ generator: "search", gsrnamespace: "6", gsrsearch: term + " filetype:audio haswbstatement:P275=Q6938433", gsrlimit: "50" }, signal);
}

export async function searchCommonsTracksPage(query:string,cursor:CommonsCursor|null,signal?:AbortSignal):
  Promise<{items:Track[];nextCursor:CommonsCursor|null}> {
  const term=query.trim();
  if(!term||term.length>120)return {items:[],nextCursor:null};
  const selector:Record<string,string>={generator:"search",gsrnamespace:"6",
    gsrsearch:term+" filetype:audio haswbstatement:P275=Q6938433",gsrlimit:"50"};
  if(cursor){
    if(!Number.isSafeInteger(cursor.offset)||cursor.offset<=0||cursor.offset>10000||
       typeof cursor.token!=="string"||cursor.token.length>200)throw new Error("Invalid catalog continuation.");
    selector.gsroffset=String(cursor.offset);selector.continue=cursor.token;
  }
  const page=await recordingPage(selector,signal);
  return {items:page.rows.map(({id,title,artist})=>({id,title,artist,artwork:null,
    source:"wikimedia_commons"})),nextCursor:page.nextCursor};
}

export async function searchCommonsTracks(query: string, signal?: AbortSignal): Promise<Track[]> {
  return (await searchCommonsRecordings(query, signal)).map(({id, title, artist}) => ({
    id, title, artist, artwork: null, source: "wikimedia_commons",
  }));
}

export async function resolveCommonsTrack(id: string, signal?: AbortSignal) {
  if (!isCommonsTrackId(id)) throw new Error("Invalid Commons recording.");
  const pageId = id.slice(8);
  const row = (await recordings({pageids: pageId}, signal)).find(recording => recording.id === id);
  if (!row) throw new Error("This Commons recording is unavailable.");
  const publisherAudio: PublisherAudio = {
    url: row.url, mimeType: row.mime, bitrate: 0, credit: row.title + " · Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/?curid=" + pageId, licenseUrl: cc0License, sourceProvider: "wikimedia_commons",
  };
  return {mode: "publisher_audio", publisherAudio};
}
