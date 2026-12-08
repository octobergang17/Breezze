import assert from "node:assert/strict";
import { test } from "node:test";
import { isOfflineMediaId,validateOfflineFile,MAX_LOCAL_FILE_BYTES }
  from "../offline/offlineMedia.ts";

test("only UUID-backed local IDs can enter device media playback",()=>{
  assert.equal(isOfflineMediaId("local:03b40d7b-994e-4425-8e9d-157f0d5a8c11"),true);
  assert.equal(isOfflineMediaId("dQw4w9WgXcQ"),false);
  assert.equal(isOfflineMediaId("local:../secrets"),false);
  assert.equal(isOfflineMediaId("local:abc"),false);
});
test("device imports accept common audio and video files with exact MIME types",()=>{
  assert.deepEqual(validateOfflineFile({
    name:"My own recording.mp3",size:1034,type:"audio/mpeg",
  }),{kind:"audio",mimeType:"audio/mpeg",title:"My own recording"});
  assert.deepEqual(validateOfflineFile({
    name:"My live video.mp4",size:9000,type:"video/mp4",
  }),{kind:"video",mimeType:"video/mp4",title:"My live video"});
});
test("native Files picker generic MIME is resolved only for supported local extensions",()=>{
  assert.deepEqual(validateOfflineFile({
    name:"Field recording.m4a",size:4096,type:"",
  }),{kind:"audio",mimeType:"audio/mp4",title:"Field recording"});
  assert.deepEqual(validateOfflineFile({
    name:"Phone clip.mp4",size:9000,type:"application/octet-stream",
  }),{kind:"video",mimeType:"video/mp4",title:"Phone clip"});
  assert.deepEqual(validateOfflineFile({
    name:"Voice message.mp3",size:1000,type:"application/octet-stream",
  }),{kind:"audio",mimeType:"audio/mpeg",title:"Voice message"});
  assert.throws(()=>validateOfflineFile({
    name:"not-music.exe",size:1200,type:"application/octet-stream",
  }),/Unsupported/);
  assert.throws(()=>validateOfflineFile({
    name:"song.mp3",size:1200,type:"text/html",
  }),/Unsupported/);
});
test("offline import rejects remote links, unsupported MIME and oversized files",()=>{
  for(const invalid of [
    {name:"music.txt",size:1000,type:"text/plain"},
    {name:"media.mp3",size:0,type:"audio/mpeg"},
    {name:"media.mp3",size:MAX_LOCAL_FILE_BYTES+1,type:"audio/mpeg"},
    {name:"script.html",size:300,type:"text/html"},
    {name:".mp3",size:300,type:"audio/mpeg"},
  ]) assert.throws(()=>validateOfflineFile(invalid),/Unsupported|Select|descriptive/);
});


test("generic local file extension must belong to the explicit media allowlist",()=>{
  for(const extension of ["constructor","__proto__","toString"])assert.throws(()=>validateOfflineFile({name:"file."+extension,size:1024,type:"application/octet-stream"}),/Unsupported/);
});
