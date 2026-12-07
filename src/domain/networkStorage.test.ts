import {test} from "node:test";
import assert from "node:assert/strict";
import {createWebDavAdapter,createMountedShareAdapter,remoteUrl,listingChild,pathSegments,validateRead,MAX_READ_BYTES,MAX_WEBDAV_AUDIO_BYTES,networkAudioMime,type MountedDirectory,type MountedFile} from "./networkStorage.ts";
const root="https://nas.example/music/";
test("remote paths preserve Unicode and reject traversal, credentials and foreign listing entries",()=>{
  assert.equal(remoteUrl(root,"A/B é.mp3").href,root+"A/B%20%C3%A9.mp3");
  for(const path of ["../private","a/../b","/a","a//b","a\\b",".","a/\u0000"])assert.throws(()=>pathSegments(path));
  assert.throws(()=>remoteUrl("http://nas.example/music/","a"));
  assert.throws(()=>remoteUrl("https://user:pass@nas.example/music/","a"));
  assert.equal(listingChild(root,"A","/music/A/B%20%C3%A9.mp3"),"A/B é.mp3");
  for(const href of ["/music/A/","/music/A/sub/file","/music/other","https://else.example/music/A/x","/music/A/%2F","/music/A/%5C","/music/A/x?q=secret"])assert.equal(listingChild(root,"A",href),null,href);
});
test("bounded reads require an exact byte range and avoid redirecting credentials",async()=>{
  let options:RequestInit|undefined;
  const adapter=createWebDavAdapter(root,"Basic test",async(url,init)=>{
    assert.equal(String(url),root+"sample.mp3");options=init;
    return new Response(new Uint8Array([3,4,5]),{status:206,headers:{"Content-Range":"bytes 2-4/5","Content-Length":"3"}});
  });
  assert.deepEqual([...await adapter.read("sample.mp3",2,8)],[3,4,5]);
  assert.equal(new Headers(options?.headers).get("Range"),"bytes=2-9");
  assert.equal(new Headers(options?.headers).get("Authorization"),"Basic test");
  assert.equal(options?.redirect,"error");assert.equal(options?.credentials,"omit");
});
test("range failures, ignored ranges and oversized bodies fail closed",async()=>{
  for(const [status,range,body] of [[200,"",new Uint8Array(3)],[206,"bytes 0-2/10",new Uint8Array(3)],[206,"bytes 2-4/10",new Uint8Array(4)],[206,"bytes 2-4/10",new Uint8Array(2)]] as const){
    const adapter=createWebDavAdapter(root,undefined,async()=>new Response(body,{status,headers:{"Content-Range":range}}));
    await assert.rejects(adapter.read("x.mp3",2,3));
  }
  assert.throws(()=>validateRead(0,MAX_READ_BYTES+1));
  assert.throws(()=>validateRead(Number.MAX_SAFE_INTEGER,1));
});
test("pre-aborted requests do not contact WebDAV",async()=>{
  const controller=new AbortController();controller.abort();
  let calls=0;
  const adapter=createWebDavAdapter(root,undefined,async()=>{calls++;return new Response()});
  await assert.rejects(adapter.read("x.mp3",0,1,controller.signal),{name:"AbortError"});
  assert.equal(calls,0);
});
test("mounted share reads only through the selected directory and bounded file slices",async()=>{
  const file:MountedFile={kind:"file",name:"track.mp3",getFile:async()=>new Blob([new Uint8Array([1,2,3,4])])};
  const directory:MountedDirectory={kind:"directory",name:"Music",
    async *entries(){yield ["track.mp3",file];},
    async getDirectoryHandle(){throw new Error("Missing folder");},
    async getFileHandle(name){assert.equal(name,file.name);return file;}
  };
  const adapter=createMountedShareAdapter(directory);
  assert.deepEqual(await adapter.list(""),[{path:"track.mp3",name:"track.mp3",directory:false,size:null}]);
  assert.deepEqual([...await adapter.read("track.mp3",1,2)],[2,3]);
  assert.deepEqual([...await adapter.read("track.mp3",3,5)],[4]);
  assert.deepEqual([...await adapter.read("track.mp3",4,5)],[]);
  await assert.rejects(adapter.read("../track.mp3",0,1));
  await assert.rejects(adapter.read("track.mp3",5,1));
});

test("WebDAV audio is authenticated, size-bound and returns only a session Blob",async()=>{
  let calls=0;
  const adapter=createWebDavAdapter(root,"Basic test",async(url,init)=>{
    calls++;assert.equal(String(url),root+"track.mp3");
    assert.equal(init?.method,"GET");
    assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init?.headers).get("Authorization"),"Basic test");
    return new Response(new Uint8Array([1,2,3]),{status:200,headers:{"Content-Length":"3"}});
  });
  const blob=await adapter.openAudio("track.mp3",3);
  assert.equal(blob.type,"audio/mpeg");
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[1,2,3]);
  for(const size of [null,0,MAX_WEBDAV_AUDIO_BYTES+1])await assert.rejects(adapter.openAudio("track.mp3",size));
  await assert.rejects(adapter.openAudio("track.html",3));
  assert.equal(calls,1);
  await assert.rejects(adapter.openAudio("track.mp3",2));
  await assert.rejects(adapter.openAudio("track.mp3",4));
  assert.equal(networkAudioMime("file.constructor"),null);
});
test("mounted audio opens a file-backed Blob with a media MIME",async()=>{
  const file:MountedFile={name:"song.flac",kind:"file",getFile:async()=>new Blob([new Uint8Array([1,2,3])])};
  const directory:MountedDirectory={name:"Music",kind:"directory",
    async *entries(){yield ["song.flac",file];},
    async getDirectoryHandle(){throw new Error("No child");},
    async getFileHandle(name){assert.equal(name,"song.flac");return file;}
  };
  const adapter=createMountedShareAdapter(directory);
  const blob=await adapter.openAudio("song.flac",null);
  assert.equal(blob.type,"audio/flac");assert.equal(blob.size,3);
  await assert.rejects(adapter.openAudio("../song.flac",null));
  const controller=new AbortController();controller.abort();
  await assert.rejects(adapter.openAudio("song.flac",null,controller.signal),{name:"AbortError"});
});

test("progressive ranges reject a changed remote file size",async()=>{
  const adapter=createWebDavAdapter(root,undefined,async()=>new Response(new Uint8Array([1]),{status:206,headers:{"Content-Range":"bytes 0-0/9"}}));
  await assert.rejects(adapter.read("song.mp3",0,1,undefined,8));
  assert.deepEqual([...await adapter.read("song.mp3",0,1,undefined,9)],[1]);
});
