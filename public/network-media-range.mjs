// SPDX-License-Identifier: GPL-3.0-only
// Range bridge adapted from Convx NetworkMediaHttpServer.kt (00377fe).
// Copyright Convx contributors; modified for browser ReadableStream backpressure.
export const CHUNK_BYTES=256*1024;
export const MEDIA_PREFIX="/.breezze-network-media/";
export function byteRange(value,total){
  if(!Number.isSafeInteger(total)||total<=0)return null;
  if(value===null)return {start:0,end:total-1,partial:false};
  const match=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!match||(!match[1]&&!match[2]))return null;
  if(!match[1]){
    const suffix=Number(match[2]);
    if(!Number.isSafeInteger(suffix)||suffix<=0)return null;
    return {start:Math.max(0,total-suffix),end:total-1,partial:true};
  }
  const start=Number(match[1]),last=match[2]?Number(match[2]):total-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(last)||start>=total||last<start)return null;
  return {start,end:Math.min(last,total-1),partial:true};
}
export function mediaResponse(method,range,descriptor,read,close){
  const total=descriptor.size,mime=descriptor.mime;
  const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes"};
  if(!Number.isSafeInteger(total)||total<=0||typeof mime!=="string"||
      !/^audio\/(?:mpeg|mp4|aac|flac|ogg|wav|aiff|webm)$/.test(mime)){
    close();return new Response(null,{status:502,headers});
  }
  if(method!=="GET"&&method!=="HEAD"){close();return new Response(null,{status:405,headers:{...headers,Allow:"GET, HEAD"}});}
  const window=byteRange(method==="HEAD"?null:range,total);
  if(!window){close();return new Response(null,{status:416,headers:{...headers,"Content-Range":"bytes */"+total}});}
  const length=window.end-window.start+1;
  headers["Content-Type"]=mime;headers["Content-Length"]=String(length);
  if(window.partial)headers["Content-Range"]="bytes "+window.start+"-"+window.end+"/"+total;
  if(method==="HEAD"){close();return new Response(null,{status:200,headers});}
  let position=window.start,done=false;
  const finish=()=>{if(!done){done=true;close();}};
  const body=new ReadableStream({
    async pull(controller){
      if(done)return;
      const count=Math.min(CHUNK_BYTES,window.end-position+1);
      try{
        const bytes=await read(position,count);
        if(done)return;
        if(!(bytes instanceof Uint8Array)||bytes.byteLength!==count)throw new Error("Incomplete remote read");
        controller.enqueue(bytes);position+=count;
        if(position>window.end){controller.close();finish();}
      }catch(error){if(!done){controller.error(error);finish();}}
    },
    cancel(){finish();}
  },{highWaterMark:0});
  return new Response(body,{status:window.partial?206:200,headers});
}
