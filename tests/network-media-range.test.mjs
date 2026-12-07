import {test} from "node:test";
import assert from "node:assert/strict";
import {byteRange,mediaResponse,CHUNK_BYTES} from "../public/network-media-range.mjs";

test("single ranges, suffixes, EOF and safe integer limits",()=>{
  assert.deepEqual(byteRange(null,100),{start:0,end:99,partial:false});
  assert.deepEqual(byteRange("bytes=10-",100),{start:10,end:99,partial:true});
  assert.deepEqual(byteRange("bytes=10-200",100),{start:10,end:99,partial:true});
  assert.deepEqual(byteRange("bytes=-20",100),{start:80,end:99,partial:true});
  for(const value of ["bytes=100-","bytes=9-8","bytes=-0","bytes=-","bytes=1-2,3-4","bytes=9007199254740992-"])assert.equal(byteRange(value,100),null);
});
test("large audio is read in bounded chunks on demand and disposed on cancel",async()=>{
  const size=32*1024*1024,calls=[];let closed=0;
  const response=mediaResponse("GET","bytes=10-",{size,mime:"audio/wav"},
    async(offset,length)=>{calls.push([offset,length]);return new Uint8Array(length);},()=>closed++);
  assert.equal(response.status,206);
  assert.equal(response.headers.get("Content-Range"),"bytes 10-"+(size-1)+"/"+size);
  assert.equal(calls.length,0);
  const reader=response.body.getReader();
  assert.equal((await reader.read()).value.length,CHUNK_BYTES);
  assert.deepEqual(calls,[[10,CHUNK_BYTES]]);
  await reader.cancel();
  assert.equal(closed,1);
});
test("HEAD and invalid ranges never read remote media",()=>{
  let closed=0;
  const read=()=>{throw new Error("unexpected read");};
  const info={size:100,mime:"audio/mpeg"};
  const head=mediaResponse("HEAD",null,info,read,()=>closed++);
  assert.equal(head.headers.get("Content-Length"),"100");
  const invalid=mediaResponse("GET","bytes=100-",info,read,()=>closed++);
  assert.equal(invalid.status,416);
  assert.equal(invalid.headers.get("Content-Range"),"bytes */100");
  assert.equal(closed,2);
});
test("exact ranges stop at EOF and short reads fail closed",async()=>{
  let closed=0;
  const info={size:100,mime:"audio/wav"};
  const response=mediaResponse("GET","bytes=98-",info,async()=>new Uint8Array([1,2]),()=>closed++);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[1,2]);
  const invalid=mediaResponse("GET","bytes=98-",info,async()=>new Uint8Array([1]),()=>closed++);
  await assert.rejects(invalid.arrayBuffer());
  assert.equal(closed,2);
});
