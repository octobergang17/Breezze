/**
 * Offline playback of media the USER selects from their own device.
 *
 * This store never fetches ytmusicapi, YouTube, Spotify, Deezer, third-party
 * streams or DRM media. Audio/video bytes stay in this device's IndexedDB;
 * cloud sync includes library metadata only, never these files.
 */
export interface OfflineMediaEntry {
  id: string;
  ownerProfileId: string;
  title: string;
  artist: string;
  mimeType: string;
  kind: "audio" | "video";
  sizeBytes: number;
  importedAt: number;
}
const STORE = "breezze.v8.offline-media";
const ENTRY_STORE = "entries";
const BLOB_STORE = "media";
export const MAX_LOCAL_FILE_BYTES = 150 * 1024 * 1024;
const ID = /^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIMES = new Set([
  "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/ogg",
  "audio/webm", "audio/wav", "audio/x-wav", "audio/flac",
  "video/mp4", "video/webm",
]);
// The iOS Files and Android documents pickers may supply an empty or generic
// MIME even for local recordings. Infer only a small list of safe media
// extensions in that case; actual decoding still uses canPlayType() + events.
const BY_EXTENSION: Readonly<Record<string,string>> = {
  mp3:"audio/mpeg",m4a:"audio/mp4",wav:"audio/wav",
  ogg:"audio/ogg",oga:"audio/ogg",flac:"audio/flac",
  webm:"video/webm",mp4:"video/mp4",
};
export function isOfflineMediaId(id: string): boolean {return ID.test(id)}
export function validateOfflineFile(file: Pick<File,"size"|"type"|"name">):{
  kind:"audio"|"video";mimeType:string;title:string;
} {
  if (!file || !Number.isSafeInteger(file.size) ||
      file.size <= 0 || file.size > MAX_LOCAL_FILE_BYTES)
    throw new Error("Select an audio/video file between 1 byte and 150 MB.");
  const declared=file.type.toLowerCase().split(";")[0].trim();
  const extension=file.name.split(".").pop()?.toLowerCase()??"";
  const mimeType=(declared===""||declared==="application/octet-stream")
    ? (Object.hasOwn(BY_EXTENSION,extension)?BY_EXTENSION[extension]:declared) : declared;
  if (!MIMES.has(mimeType))
    throw new Error("Unsupported audio/video format. Use MP3, M4A, WAV, OGG, FLAC, MP4 or WebM.");
  const title=file.name.replace(/\.[^./\\]+$/,"").trim().slice(0,150);
  if(!title)throw new Error("File must have a descriptive name.");
  return {kind:mimeType.startsWith("video/")?"video":"audio",mimeType,title};
}
function openDatabase(): Promise<IDBDatabase> {
  if(typeof indexedDB==="undefined")
    return Promise.reject(new Error("Offline storage is unavailable in this browser or device."));
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(STORE,1);
    let blocked=false;
    request.onerror=()=>reject(new Error("Cannot open on-device media storage."));
    request.onblocked=()=>{blocked=true;reject(new Error("Offline database upgrade blocked. Close other Breezze tabs."));};
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(ENTRY_STORE))
        db.createObjectStore(ENTRY_STORE,{keyPath:"id"});
      if(!db.objectStoreNames.contains(BLOB_STORE))
        db.createObjectStore(BLOB_STORE);
    };
    request.onsuccess=()=>{const db=request.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
  });
}
function entryFromValue(value:unknown):OfflineMediaEntry|null {
  if(!value||typeof value!=="object")return null;
  const v=value as Partial<OfflineMediaEntry>;
  if(typeof v.id!=="string"||!isOfflineMediaId(v.id)||
     typeof v.ownerProfileId!=="string"||
     typeof v.title!=="string"||typeof v.artist!=="string"||
     typeof v.mimeType!=="string"||!MIMES.has(v.mimeType)||
     (v.kind!=="audio"&&v.kind!=="video")||v.kind!==v.mimeType.split("/")[0]||
     typeof v.sizeBytes!=="number"||!Number.isSafeInteger(v.sizeBytes)||
     v.sizeBytes<=0||v.sizeBytes>MAX_LOCAL_FILE_BYTES||
     typeof v.importedAt!=="number"||!Number.isFinite(v.importedAt))return null;
  return v as OfflineMediaEntry;
}
async function inDatabase<T>(run:(db:IDBDatabase)=>Promise<T>):Promise<T>{
  const db=await openDatabase();
  try{return await run(db)}finally{db.close()}
}
function requestValue<T>(request:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Device storage failed."));
  });
}
export async function importLocalMedia(file:File,ownerProfileId:string):
Promise<OfflineMediaEntry> {
  if(!ownerProfileId||ownerProfileId.length>150)
    throw new Error("Choose a valid local profile first.");
  const validated=validateOfflineFile(file);
  const entry:OfflineMediaEntry={
    id:"local:"+crypto.randomUUID(),ownerProfileId,
    title:validated.title,artist:"Local file",
    mimeType:validated.mimeType,kind:validated.kind,
    sizeBytes:file.size,importedAt:Date.now(),
  };
  await inDatabase(async db=>{
    const storeMedia=(content:Blob|ArrayBuffer)=>new Promise<void>((resolve,reject)=>{
      const tx=db.transaction([ENTRY_STORE,BLOB_STORE],"readwrite");
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error || new Error("Couldn’t save this file on your device."));
      try {
        tx.objectStore(BLOB_STORE).put(content,entry.id);
        tx.objectStore(ENTRY_STORE).put(entry);
      } catch(error) {tx.abort();reject(error);}
    });
    try {await storeMedia(file);}
    catch(error) {
      // Some WebKit stores reject File/Blob serialization but support the same bytes as an ArrayBuffer.
      if(!(error instanceof DOMException) || !(error.name==="DataCloneError" ||
        (error.name==="UnknownError" && /blob|file data/i.test(error.message)))) throw error;
      await storeMedia(await file.arrayBuffer());
    }
  });
  return entry;
}
export async function listLocalMedia(ownerProfileId:string):Promise<OfflineMediaEntry[]>{
  return inDatabase(async db=>{
    const values=await requestValue(db.transaction(ENTRY_STORE,"readonly")
      .objectStore(ENTRY_STORE).getAll());
    return values.map(entryFromValue).filter((entry):entry is OfflineMediaEntry=>
      !!entry&&entry.ownerProfileId===ownerProfileId)
      .sort((a,b)=>b.importedAt-a.importedAt);
  });
}
export async function openLocalMedia(id:string,ownerProfileId:string):
Promise<{entry:OfflineMediaEntry;blob:Blob}>{
  if(!isOfflineMediaId(id))throw new Error("Invalid offline track ID.");
  return inDatabase(async db=>{
    const tx=db.transaction([ENTRY_STORE,BLOB_STORE],"readonly");
    const [value,content]=await Promise.all([
      requestValue(tx.objectStore(ENTRY_STORE).get(id)),
      requestValue(tx.objectStore(BLOB_STORE).get(id)),
    ]);
    const entry=entryFromValue(value);
    if(!entry||entry.ownerProfileId!==ownerProfileId)
      throw new Error("Offline file is not available in this profile.");
    const blob=content instanceof ArrayBuffer ? new Blob([content],{type:entry.mimeType}) : content;
    if(!(blob instanceof Blob)||blob.size!==entry.sizeBytes)
      throw new Error("Offline file is missing or incomplete. Import it again.");
    return {entry,blob:blob.type===entry.mimeType ? blob : blob.slice(0,blob.size,entry.mimeType)};
  });
}
export async function removeLocalMedia(id:string,ownerProfileId:string):Promise<void>{
  if(!isOfflineMediaId(id))return;
  await inDatabase(async db=>{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction([ENTRY_STORE,BLOB_STORE],"readwrite");
      const entries=tx.objectStore(ENTRY_STORE);
      const read=entries.get(id);
      read.onsuccess=()=>{
        const entry=entryFromValue(read.result);
        if(!entry||entry.ownerProfileId!==ownerProfileId){
          reject(new Error("Cannot remove another profile's offline file."));tx.abort();return;
        }
        entries.delete(id);tx.objectStore(BLOB_STORE).delete(id);
      };
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error||new Error("Offline delete failed."));
      tx.onabort=()=>reject(tx.error||new Error("Offline delete failed."));
    });
  });
}

/** Delete a profile's local media and metadata together, without loading media bytes. */
export async function removeProfileLocalMedia(ownerProfileId:string):Promise<void>{
  if(!ownerProfileId)throw new Error("Choose a valid local profile first.");
  await inDatabase(async db=>{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction([ENTRY_STORE,BLOB_STORE],"readwrite");
      const entries=tx.objectStore(ENTRY_STORE);
      const media=tx.objectStore(BLOB_STORE);
      const request=entries.openCursor();
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error||new Error("Could not remove profile media."));
      request.onsuccess=()=>{
        const cursor=request.result;
        if(!cursor)return;
        const value=cursor.value;
        if(value&&typeof value==="object"&&value.ownerProfileId===ownerProfileId){
          media.delete(cursor.primaryKey);
          cursor.delete();
        }
        cursor.continue();
      };
    });
  });
}
