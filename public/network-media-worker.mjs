// A narrow, client-owned media bridge. No network URLs or credentials reach this worker.
import {MEDIA_PREFIX,mediaResponse} from "./network-media-range.mjs";
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(MEDIA_PREFIX))return;
  event.respondWith(handle(event,url).catch(()=>new Response(null,{status:502,headers:{"Cache-Control":"no-store"}})));
});
async function handle(event,url){
  const request=event.request,token=url.pathname.slice(MEDIA_PREFIX.length);
  if(!event.clientId||url.search||! /^[a-f0-9-]{36}$/.test(token)||request.mode==="navigate")
    return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
  const client=await self.clients.get(event.clientId);
  if(!client)return new Response(null,{status:404});
  const channel=new MessageChannel(),port=channel.port1;
  let pending=null,closed=false;
  const close=()=>{
    if(closed)return;closed=true;
    if(pending){clearTimeout(pending.timer);pending.reject(new Error("Media bridge closed"));pending=null;}
    try{port.postMessage({type:"close"});}catch{}
    port.close();
  };
  function receive(send){
    if(closed||pending)return Promise.reject(new Error("Media bridge unavailable"));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>close(),30000);
      pending={resolve,reject,timer};
      try{send();}catch{close();}
    });
  }
  port.onmessage=event=>{
    if(!pending)return;
    const waiter=pending;pending=null;clearTimeout(waiter.timer);
    if(event.data?.type==="error")waiter.reject(new Error("Remote media unavailable"));
    else waiter.resolve(event.data);
  };
  port.onmessageerror=close;
  try{
    const info=await receive(()=>client.postMessage({type:"breezze-network-media",token},[channel.port2]));
    if(info?.type!=="descriptor"){close();return new Response(null,{status:404});}
    return mediaResponse(request.method,request.headers.get("Range"),info,
      async(offset,length)=>{
        const reply=await receive(()=>port.postMessage({type:"read",offset,length}));
        if(reply?.type!=="bytes"||!(reply.bytes instanceof ArrayBuffer))throw new Error("Invalid remote read");
        return new Uint8Array(reply.bytes);
      },close);
  }catch{close();return new Response(null,{status:502,headers:{"Cache-Control":"no-store"}});}
}
