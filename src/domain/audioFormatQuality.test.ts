import {test} from "node:test";
import assert from "node:assert/strict";
import {declaredAudioQuality} from "./audioFormatQuality.ts";
test("explicit codec evidence is distinguished from container names",()=>{
  for(const mime of ["audio/flac","audio/x-flac",'audio/mp4; codecs="alac"',"audio/wav; codecs=1","audio/ogg; codecs=flac"])assert.equal(declaredAudioQuality(mime),"lossless-format",mime);
  for(const mime of ["audio/mpeg","audio/ogg; codecs=opus","audio/mp4; codecs=mp4a.40.2"])assert.equal(declaredAudioQuality(mime),"lossy-format",mime);
  for(const mime of ["audio/mp4","audio/wav","audio/ogg","audio/webm","audio/mp4; codecs=",'audio/mp4; codecs="alac,mp4a.40.2"',"audio/mp4; codecs=alac; codecs=aac","audio/mpeg; codecs=flac","video/flac","Lossless 24-bit"])assert.equal(declaredAudioQuality(mime),"unknown",mime);
});
