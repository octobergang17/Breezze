import type { PublisherAudio, Track } from "./ytmusic";
import { isCommonsTrackId } from "../domain/providerTrackId.ts";

interface Recording {
  id: string;
  title: string;
  artist: string;
  url: string;
  mime: string;
  size: number;
  licenseUrl: string;
}

interface FileInfo {
  url?: unknown;
  mime?: unknown;
  mediatype?: unknown;
  size?: unknown;
  extmetadata?: { LicenseUrl?: { value?: unknown }; Artist?: { value?: unknown } };
}

const cc0License = "https://creativecommons.org/publicdomain/zero/1.0/";
const byLicense = "https://creativecommons.org/licenses/by/4.0/";
function acceptedLicense(value:unknown):string|null {
  if(typeof value!=="string")return null;
  const match=value.match(/^https?:\/\/creativecommons\.org\/(publicdomain\/zero\/1\.0|licenses\/by\/4\.0)(?:\/deed\.[a-z]{2,3}(?:[-_][a-zA-Z]{2,8})?)?\/?$/);
  return match ? (match[1]==="licenses/by/4.0"?byLicense:cc0License) : null;
}
const audioFormats = new Set(["audio/ogg", "audio/mpeg", "audio/flac", "audio/wav"]);

type PageCursor = {offset:number;token:string};
const licenseCategories = ["Q6938433","Q20007257"] as const;
type LicenseCategory = typeof licenseCategories[number];
export type CommonsCursor = Record<LicenseCategory,PageCursor|null>;

async function recordingPage(selector: Record<string, string>, signal?: AbortSignal): Promise<{rows:Recording[];nextCursor:PageCursor|null}> {
  const params = new URLSearchParams({
    ...selector, action: "query", prop: "imageinfo", iiprop: "url|mime|mediatype|size|extmetadata",
    iiextmetadatafilter: "LicenseUrl|Artist", origin: "*", format: "json",
  });
  const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params, { signal, credentials: "omit",redirect:"error",referrerPolicy:"no-referrer" });
  if (!response.ok) throw new Error("Wikimedia Commons could not load recordings.");
  const data = await response.json();
  if (!data || typeof data!=="object" || Array.isArray(data) || data.error) throw new Error("Wikimedia Commons could not complete this request.");

  const result: Recording[] = [];
  const pages: Record<string, {title?: string; imageinfo?: FileInfo[]}> = data.query?.pages ?? {};
  for (const [number, page] of Object.entries(pages)) {
    const info = page?.imageinfo?.[0];
    const id = "commons:" + number;
    if (!isCommonsTrackId(id) || typeof page?.title!=="string" || !page.title.startsWith("File:") || !info || typeof info!=="object") continue;
    // Commons also serves Ogg audio and video using a shared container MIME.
    const mime = info.mime === "application/ogg" && info.mediatype === "AUDIO" ? "audio/ogg" : info.mime;
    const license = acceptedLicense(info.extmetadata?.LicenseUrl?.value);
    if (typeof mime !== "string" || !audioFormats.has(mime) ||
        typeof info.url !== "string" || !info.url.startsWith("https://upload.wikimedia.org/") || /[\s\\]/.test(info.url) ||
        typeof info.size !== "number" || !Number.isSafeInteger(info.size) || info.size <= 0 ||
        !license) continue;

    const credit = info.extmetadata?.Artist?.value;
    const artist = typeof credit === "string" ? credit.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "";
    if(license===byLicense&&!artist)continue;
    result.push({ id, artist: artist || "Unknown artist", title: page.title.slice(5), url: info.url, mime, size: info.size, licenseUrl:license });
  }
  const offset=data.continue?.gsroffset,token=data.continue?.continue;
  const previous=Number(selector.gsroffset??0);
  const nextCursor=Number.isSafeInteger(offset)&&offset>previous&&offset<=10000&&
    typeof token==="string"&&token.length>0&&token.length<=200
    ? {offset:Number(offset),token} : null;
  return {rows:result,nextCursor};
}

async function recordings(selector:Record<string,string>,signal?:AbortSignal):Promise<Recording[]> {
  return (await recordingPage(selector,signal)).rows;
}

export async function searchCommonsRecordings(query: string, signal?: AbortSignal) {
  const term = query.trim();
  if (!term || term.length > 120) return [];
  // Search both structured license categories independently and revalidate
  // each file. A failed branch cannot erase the other branch's results.
  const results=await Promise.allSettled(["Q6938433","Q20007257"].map(license=>
    recordings({generator:"search",gsrnamespace:"6",gsrsearch:term+" filetype:audio haswbstatement:P275="+license,gsrlimit:"25"},signal)));
  signal?.throwIfAborted();
  const successful=results.filter(row=>row.status==="fulfilled");
  if(!successful.length)throw new Error("Wikimedia Commons could not load recordings.");
  return [...new Map(successful.flatMap(row=>row.value).map(row=>[row.id,row])).values()];
}

/** The device store currently does not retain CC BY attribution, so the
 * offline import policy is deliberately narrower than streaming. */
export async function searchCommonsDownloads(query:string,signal?:AbortSignal):Promise<Recording[]>{
  const term=query.trim();
  if(!term||term.length>120)return [];
  const rows=await recordings({generator:"search",gsrnamespace:"6",
    gsrsearch:term+" filetype:audio haswbstatement:P275=Q6938433",gsrlimit:"25"},signal);
  signal?.throwIfAborted();
  return [...new Map(rows.filter(row=>row.licenseUrl===cc0License).map(row=>[row.id,row])).values()];
}
export async function resolveCommonsDownload(id:string,signal?:AbortSignal):Promise<Recording>{
  if(!isCommonsTrackId(id))throw new Error("Invalid Commons recording.");
  const row=(await recordings({pageids:id.slice(8)},signal)).find(row=>row.id===id&&row.licenseUrl===cc0License);
  signal?.throwIfAborted();
  if(!row)throw new Error("This recording is no longer available for CC0 import.");
  return row;
}

export async function searchCommonsTracksPage(query:string,cursor:CommonsCursor|null,signal?:AbortSignal):
  Promise<{items:Track[];nextCursor:CommonsCursor|null;retryPending:boolean}> {
  const term=query.trim();
  if(!term||term.length>120)return {items:[],nextCursor:null,retryPending:false};
  const initial={offset:0,token:""};
  const state:CommonsCursor=cursor??{Q6938433:initial,Q20007257:initial};
  const active=licenseCategories.filter(license=>state[license]!==null);
  if(!active.length)return {items:[],nextCursor:null,retryPending:false};
  const results=await Promise.allSettled(active.map(async license=>{
    const position=state[license]!;
    if(!Number.isSafeInteger(position.offset)||position.offset<0||position.offset>10000||
      typeof position.token!=="string"||position.token.length>200||
      (position.offset===0?position.token!=="":position.token.length===0))
      throw new Error("Invalid catalog continuation.");
    const selector:Record<string,string>={generator:"search",gsrnamespace:"6",
      gsrsearch:term+" filetype:audio haswbstatement:P275="+license,gsrlimit:"25"};
    if(position.offset){selector.gsroffset=String(position.offset);selector.continue=position.token;}
    return recordingPage(selector,signal);
  }));
  signal?.throwIfAborted();
  const next={...state};
  const rows:Recording[]=[];
  let succeeded=0;
  results.forEach((result,index)=>{
    if(result.status==="fulfilled"){
      succeeded++;
      next[active[index]]=result.value.nextCursor;
      rows.push(...result.value.rows);
    }
  });
  if(!succeeded)throw new Error("Wikimedia Commons could not load recordings.");
  const items:Track[]=[...new Map(rows.map(row=>[row.id,row])).values()].map(({id,title,artist})=>({
    id,title,artist,artwork:null,source:"wikimedia_commons",
  }));
  return {items,nextCursor:licenseCategories.some(license=>next[license]!==null)?next:null,
    retryPending:succeeded<active.length};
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
    url: row.url, mimeType: row.mime, bitrate: 0, credit: row.title.slice(0,100) + " · " + row.artist.slice(0,100) + " · Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/?curid=" + pageId, licenseUrl: row.licenseUrl, sourceProvider: "wikimedia_commons",
  };
  return {mode: "publisher_audio", publisherAudio};
}
