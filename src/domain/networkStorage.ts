/**
 * Client-side, read-only network media transport boundary.
 * Architecture reference: Convx network-storage modules (GPL-3.0).
 * Breezze transport implementation uses the GPL-3.0 Convx-derived ReadWindow.
 * No cloud proxy, persistent credentials, or public catalog identity changes.
 */
import {ReadWindow} from "./networkReadWindow.ts";

export interface NetworkEntry {path:string;name:string;directory:boolean;size:number|null}
export interface NetworkStorageAdapter {
  readonly protocol:"webdav"|"mounted-share";
  list(folder:string,signal?:AbortSignal):Promise<NetworkEntry[]>;
  read(path:string,offset:number,length:number,signal?:AbortSignal,expectedSize?:number):Promise<Uint8Array>;
  openAudio(path:string,size:number|null,signal?:AbortSignal):Promise<Blob>;
}
export const MAX_READ_BYTES=1024*1024;
/** The web fallback buffers one user-selected file in RAM, never IndexedDB. */
export const MAX_WEBDAV_AUDIO_BYTES=16*1024*1024;
const AUDIO_MIME:Readonly<Record<string,string>>={mp3:"audio/mpeg",m4a:"audio/mp4",aac:"audio/aac",flac:"audio/flac",ogg:"audio/ogg",oga:"audio/ogg",opus:"audio/ogg",wav:"audio/wav",aif:"audio/aiff",aiff:"audio/aiff",webm:"audio/webm"};
export function networkAudioMime(path:string):string|null{
  const name=pathSegments(path).at(-1);if(!name||!name.includes("."))return null;
  const extension=name.split(".").at(-1)!.toLowerCase();
  return Object.hasOwn(AUDIO_MIME,extension)?AUDIO_MIME[extension]:null;
}
const MAX_LIST_BYTES=2*1024*1024,MAX_ENTRIES=5000;
export function pathSegments(path:string):string[]{
  if(typeof path!=="string"||path.length>4096)throw new Error("Invalid remote path");
  if(path==="")return [];
  const parts=path.split("/");
  if(parts.some(p=>!p||p==="."||p===".."||p.length>255||/[\u0000-\u001f\u007f\\]/u.test(p)))
    throw new Error("Invalid remote path");
  return parts;
}
export function validateRead(offset:number,length:number){
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1||
    length>MAX_READ_BYTES||!Number.isSafeInteger(offset+length))
    throw new Error("Invalid read window");
}
function rootUrl(address:string):URL{
  const root=new URL(address);
  if(root.protocol!=="https:"||root.username||root.password||root.search||root.hash)
    throw new Error("Use an HTTPS WebDAV address without embedded credentials");
  if(!root.pathname.endsWith("/"))root.pathname+="/";
  return root;
}
export function remoteUrl(address:string,path:string,directory=false):URL{
  const root=rootUrl(address),parts=pathSegments(path);
  return new URL(parts.map(encodeURIComponent).join("/")+(directory&&parts.length?"/":""),root);
}
/** Accept only immediate children of the requested collection, never external links. */
export function listingChild(address:string,folder:string,href:string):string|null{
  try {
    const parent=remoteUrl(address,folder,true),target=new URL(href,parent);
    if(target.origin!==parent.origin||target.username||target.password||target.search||target.hash||
       !target.pathname.startsWith(parent.pathname))return null;
    const suffix=target.pathname.slice(parent.pathname.length).replace(/\/$/,"");
    if(!suffix||suffix.includes("/"))return null;
    const name=decodeURIComponent(suffix);
    if(pathSegments(name).length!==1)return null;
    // Reject decoded separators, dot segments and ambiguous noncanonical paths.
    const path=folder?folder+"/"+name:name;
    pathSegments(path);return path;
  } catch {return null;}
}
async function boundedBody(response:Response,max:number,signal?:AbortSignal):Promise<Uint8Array>{
  const declared=response.headers.get("Content-Length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max)){
    await response.body?.cancel();throw new Error("Remote response too large");
  }
  if(!response.body)throw new Error("Missing remote response");
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];
  let size=0;
  try {
    while(true){
      signal?.throwIfAborted();
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>max)throw new Error("Remote response too large");
      chunks.push(value);
    }
    signal?.throwIfAborted();
    const result=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
    return result;
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}
const DAV="DAV:";
const listingBody='<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>';
export function parseDavListing(address:string,folder:string,xml:string):NetworkEntry[]{
  if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml))throw new Error("Unsafe WebDAV XML");
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagNameNS("*","parsererror").length||
     doc.documentElement.namespaceURI!==DAV||doc.documentElement.localName!=="multistatus")
    throw new Error("Invalid WebDAV listing");
  const result=new Map<string,NetworkEntry>();
  const responses=doc.getElementsByTagNameNS(DAV,"response");
  if(responses.length>MAX_ENTRIES)throw new Error("Too many remote entries");
  for(const response of Array.from(responses)){
    const href=response.getElementsByTagNameNS(DAV,"href")[0]?.textContent?.trim();
    if(!href)continue;
    const path=listingChild(address,folder,href);if(!path)continue;
    // WebDAV permits properties in separate successful propstat blocks.
    // Failed properties must not override a successful property, and
    // conflicting successful values are not reliable enough for playback.
    let directory:boolean|undefined,size:number|null=null,conflict=false;
    for(const stat of Array.from(response.getElementsByTagNameNS(DAV,"propstat"))){
      const status=stat.getElementsByTagNameNS(DAV,"status")[0]?.textContent?.trim()??"";
      if(!/^HTTP\/\S+\s+2\d\d(?:\s|$)/.test(status))continue;
      const prop=stat.getElementsByTagNameNS(DAV,"prop")[0];if(!prop)continue;
      const resource=prop.getElementsByTagNameNS(DAV,"resourcetype")[0];
      if(resource){
        const collection=resource.getElementsByTagNameNS(DAV,"collection").length>0;
        if(directory!==undefined&&directory!==collection)conflict=true;
        directory=collection;
      }
      const raw=prop.getElementsByTagNameNS(DAV,"getcontentlength")[0]?.textContent?.trim()??"";
      if(/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))){
        const length=Number(raw);
        if(size!==null&&size!==length)conflict=true;
        size=length;
      }
    }
    if(directory!==undefined&&!conflict)
      result.set(path,{path,name:pathSegments(path).at(-1)!,directory,size:directory?null:size});
  }
  return [...result.values()].sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name));
}
export function createWebDavAdapter(address:string,authorization?:string,fetcher:typeof fetch=fetch):NetworkStorageAdapter{
  const root=rootUrl(address).href;
  const request=async(path:string,directory:boolean,init:RequestInit,signal?:AbortSignal)=>{
    signal?.throwIfAborted();
    const headers=new Headers(init.headers);
    if(authorization)headers.set("Authorization",authorization);
    const response=await fetcher(remoteUrl(root,path,directory),{...init,headers,signal,
      credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"});
    if(signal?.aborted){await response.body?.cancel();signal.throwIfAborted();}
    return response;
  };
  return {
    protocol:"webdav",
    async list(folder,signal){
      const response=await request(folder,true,{method:"PROPFIND",headers:{Depth:"1","Content-Type":"application/xml"},body:listingBody},signal);
      if(response.status!==207){await response.body?.cancel();throw new Error("WebDAV listing unavailable");}
      const body=await boundedBody(response,MAX_LIST_BYTES,signal);
      return parseDavListing(root,folder,new TextDecoder("utf-8",{fatal:true}).decode(body));
    },
    async openAudio(path,size,signal){
      const mime=networkAudioMime(path);
      if(!mime||typeof size!=="number"||!Number.isSafeInteger(size)||size<=0||size>MAX_WEBDAV_AUDIO_BYTES)
        throw new Error("WebDAV audio requires a supported file with a known size up to 16 MiB");
      const response=await request(path,false,{method:"GET"},signal);
      if(response.status!==200){await response.body?.cancel();throw new Error("Remote audio unavailable");}
      const bytes=await boundedBody(response,size,signal);
      if(bytes.byteLength!==size)throw new Error("Remote file changed; scan again");
      return new Blob([bytes.slice().buffer],{type:mime});
    },
    async read(path,offset,length,signal,expectedSize){
      validateRead(offset,length);
      if(!pathSegments(path).length)throw new Error("Select a remote file");
      const response=await request(path,false,{method:"GET",headers:{Range:"bytes="+offset+"-"+(offset+length-1)}},signal);
      const range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("Content-Range")??"");
      const start=Number(range?.[1]),end=Number(range?.[2]),total=Number(range?.[3]);
      if(response.status!==206||!range||![start,end,total].every(Number.isSafeInteger)||
         start!==offset||end<start||end>=total||(expectedSize!==undefined&&total!==expectedSize)){
        await response.body?.cancel();throw new Error("Server did not honor the requested byte range");
      }
      const window=new ReadWindow(offset,length,total);
      const expected=window.readLength(length);
      if(end-start+1!==expected){
        await response.body?.cancel();throw new Error("Server returned an incorrect byte range");
      }
      const bytes=await boundedBody(response,expected,signal);
      if(bytes.byteLength!==expected)throw new Error("Incomplete remote read");
      window.advance(bytes.byteLength);
      return bytes;
    }
  };
}

/** An OS-mounted SMB share is exposed through a user-selected directory.
 * The OS owns SMB negotiation, credentials and session recovery. This is not
 * an SMB wire-protocol implementation and must not accept arbitrary OS paths. */
export interface MountedFile {name:string;kind:"file";getFile():Promise<Blob>}
export interface MountedDirectory {
  name:string;kind:"directory";
  entries():AsyncIterableIterator<[string,MountedFile|MountedDirectory]>;
  getDirectoryHandle(name:string):Promise<MountedDirectory>;
  getFileHandle(name:string):Promise<MountedFile>;
}
export function createMountedShareAdapter(root:MountedDirectory):NetworkStorageAdapter{
  async function directory(parts:string[],signal?:AbortSignal){
    let current=root;
    for(const part of parts){signal?.throwIfAborted();current=await current.getDirectoryHandle(part);}
    signal?.throwIfAborted();return current;
  }
  return {
    protocol:"mounted-share",
    async list(folder,signal){
      signal?.throwIfAborted();
      const dir=await directory(pathSegments(folder),signal);
      const rows:NetworkEntry[]=[];
      for await(const [name,entry] of dir.entries()){
        signal?.throwIfAborted();
        if(rows.length>=MAX_ENTRIES)throw new Error("Too many remote entries");
        if(pathSegments(name).length!==1)throw new Error("Invalid remote entry");
        const path=folder?folder+"/"+name:name;
        rows.push({path,name,directory:entry.kind==="directory",size:null});
      }
      return rows.sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name));
    },
    async openAudio(path,_size,signal){
      const mime=networkAudioMime(path);
      if(!mime)throw new Error("Unsupported audio format");
      signal?.throwIfAborted();
      const parts=pathSegments(path),name=parts.pop()!;
      const dir=await directory(parts,signal),handle=await dir.getFileHandle(name);
      signal?.throwIfAborted();
      const file=await handle.getFile();
      signal?.throwIfAborted();
      if(file.size<=0)throw new Error("Empty audio file");
      return file.slice(0,file.size,mime);
    },
    async read(path,offset,length,signal,expectedSize){
      validateRead(offset,length);signal?.throwIfAborted();
      const parts=pathSegments(path),name=parts.pop();
      if(!name)throw new Error("Select a remote file");
      const dir=await directory(parts,signal),handle=await dir.getFileHandle(name);
      signal?.throwIfAborted();
      const blob=await handle.getFile();
      signal?.throwIfAborted();
      if(expectedSize!==undefined&&blob.size!==expectedSize)throw new Error("Remote file changed; scan again");
      const window=new ReadWindow(offset,length,blob.size);
      const expected=window.readLength(length);
      if(expected===0)return new Uint8Array(0);
      const bytes=new Uint8Array(await blob.slice(window.position,window.position+expected).arrayBuffer());
      signal?.throwIfAborted();
      if(bytes.byteLength!==expected)throw new Error("Incomplete remote read");
      window.advance(bytes.byteLength);return bytes;
    }
  };
}
