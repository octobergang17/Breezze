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

async function recordings(selector: Record<string, string>, signal?: AbortSignal): Promise<Recording[]> {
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
    const license = acceptedLicense(info.extmetadata?.LicenseUrl?.value);
    if (typeof mime !== "string" || !audioFormats.has(mime) ||
        typeof info.url !== "string" || !info.url.startsWith("https://upload.wikimedia.org/") ||
        typeof info.size !== "number" || !Number.isSafeInteger(info.size) || info.size <= 0 ||
        !license) continue;

    const credit = info.extmetadata?.Artist?.value;
    const artist = typeof credit === "string" ? credit.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "";
    if(license===byLicense&&!artist)continue;
    result.push({ id, artist: artist || "Unknown artist", title: page.title.slice(5), url: info.url, mime, size: info.size, licenseUrl:license });
  }
  return result;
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
