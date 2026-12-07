import {networkAudioMime,MAX_READ_BYTES,type NetworkStorageAdapter} from "./networkStorage.ts";
import type {NetworkTrack} from "./networkLibrary.ts";

export interface NetworkMediaResource {url:string;dispose:()=>void}
const PREFIX="/.breezze-network-media/";
const WORKER="/network-media-worker.mjs";
export function supportsNetworkBridge():boolean{
  return typeof window!=="undefined"&&window.isSecureContext&&
    /^https?:$/.test(window.location.protocol)&&"serviceWorker" in navigator;
}
async function controllerFor(signal:AbortSignal):Promise<ServiceWorker>{
  signal.throwIfAborted();
  if(!supportsNetworkBridge())throw new Error("Progressive playback unavailable");
  const sw=navigator.serviceWorker,script=new URL(WORKER,location.origin).href;
  const existing=await sw.getRegistration();
  signal.throwIfAborted();
  // Never replace another application's/service worker's registration.
  if(existing&&[existing.active,existing.waiting,existing.installing].some(w=>w&&w.scriptURL!==script))
    throw new Error("Existing service worker prevents private media bridge");
  if(sw.controller&&sw.controller.scriptURL!==script)throw new Error("Unexpected service worker");
  if(!existing)await sw.register(script,{scope:"/",type:"module"});
  signal.throwIfAborted();
  if(sw.controller?.scriptURL===script)return sw.controller;
  return new Promise((resolve,reject)=>{
    const finish=(error?:Error)=>{
      clearTimeout(timer);sw.removeEventListener("controllerchange",check);signal.removeEventListener("abort",abort);
      if(error)reject(error);
      else if(sw.controller?.scriptURL===script)resolve(sw.controller);
      else reject(new Error("Private media bridge unavailable"));
    };
    const check=()=>{if(sw.controller?.scriptURL===script)finish();};
    const abort=()=>finish(new Error("Playback canceled"));
    const timer=setTimeout(()=>finish(new Error("Media bridge activation timed out")),8000);
    sw.addEventListener("controllerchange",check);signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted)abort();else check();
  });
}
/** A URL that carries only a random token. The page owns all source credentials.
 * The worker requests bounded byte reads from this same controlled client. */
export async function openProgressiveNetworkAudio(adapter:NetworkStorageAdapter,track:NetworkTrack,signal:AbortSignal):Promise<NetworkMediaResource>{
  const size=track.size,mime=networkAudioMime(track.path);
  if(adapter.protocol!=="webdav"||typeof size!=="number"||!Number.isSafeInteger(size)||size<=0||!mime)
    throw new Error("Progressive playback requires a known-size WebDAV audio file");
  const total:number=size;
  const worker=await controllerFor(signal);
  signal.throwIfAborted();
  // Probe a single byte and verify the advertised total before publishing the URL.
  const probe=await adapter.read(track.path,0,1,signal,total);
  if(probe.byteLength!==1)throw new Error("Remote range support unavailable");
  signal.throwIfAborted();
  const token=crypto.randomUUID(),sw=navigator.serviceWorker;
  const ports=new Set<()=>void>();
  let disposed=false;
  function receive(event:MessageEvent){
    if(event.source!==worker||event.data?.type!=="breezze-network-media"||event.data.token!==token)return;
    const port=event.ports[0];if(!port)return;
    if(disposed||ports.size>=6){port.postMessage({type:"error"});port.close();return;}
    const controller=new AbortController();
    let reading=false,closed=false;
    let timer:ReturnType<typeof setTimeout>;
    const close=()=>{
      if(closed)return;
      closed=true;clearTimeout(timer);controller.abort();ports.delete(close);port.close();
    };
    const touch=()=>{clearTimeout(timer);timer=setTimeout(close,120000);};
    ports.add(close);touch();
    port.onmessageerror=close;
    port.onmessage=async message=>{
      const data=message.data;
      if(data?.type==="close"){close();return;}
      if(closed||reading||data?.type!=="read"||!Number.isSafeInteger(data.offset)||
         !Number.isSafeInteger(data.length)||data.offset<0||data.length<1||
         data.length>MAX_READ_BYTES||data.offset>total-data.length){
        try{port.postMessage({type:"error"});}finally{close();}return;
      }
      reading=true;touch();
      try{
        const bytes=await adapter.read(track.path,data.offset,data.length,controller.signal,total);
        if(closed)return;
        if(bytes.byteLength!==data.length)throw new Error("Incomplete media");
        const payload=bytes.slice().buffer;
        port.postMessage({type:"bytes",bytes:payload},[payload]);
      }catch{
        if(!closed){try{port.postMessage({type:"error"});}finally{close();}}
      }finally{reading=false;}
    };
    port.postMessage({type:"descriptor",size:total,mime});
  }
  sw.addEventListener("message",receive);
  return {url:new URL(PREFIX+token,location.origin).href,dispose(){
    if(disposed)return;disposed=true;sw.removeEventListener("message",receive);
    for(const close of ports)close();
  }};
}
