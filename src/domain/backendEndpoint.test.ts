import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveGatewayBase } from "./backendEndpoint.ts";

test("desktop dev web uses Vite proxy; native has no false localhost fallback",()=>{
  assert.equal(resolveGatewayBase(undefined,false),"/api");
  assert.equal(resolveGatewayBase("/api",false),"/api");
  assert.throws(()=>resolveGatewayBase(undefined,true),/no remote music backend/);
  assert.throws(()=>resolveGatewayBase("/api",true),/HTTPS/);
});
test("approved HTTPS gateway works for native and web",()=>{
  assert.equal(resolveGatewayBase("https://music.example.org/api",true),
    "https://music.example.org/api");
  assert.equal(resolveGatewayBase("https://music.example.org:443/api/",false),
    "https://music.example.org/api");
  assert.equal(resolveGatewayBase("https://music.example.org",true),
    "https://music.example.org");
});
test("never send native music requests to arbitrary protocol, local HTTP or URLs with credentials",()=>{
  for(const input of [
    "http://127.0.0.1:8765","http://music.example.org/api",
    "https://user:pass@music.example.org/api",
    "javascript:alert(1)","file:///tmp/media",
    "https://music.example.org/api?key=secret",
    "https://music.example.org/api#private",
    "https://music.example.org:9090/api",
    "https://music.example.org/api/../secret",
  ]){
    assert.throws(()=>resolveGatewayBase(input,true),/HTTPS|unsafe|Invalid/,input);
  }
});

test("raw gateway spelling cannot be silently normalized into another endpoint",()=>{
  for(const value of ["https:music.example.org/api","https:/music.example.org/api","https://music.example.org\\api","https://music.example.org/a\\..\\secret","https://music.example.org/a\tb","https://music.example.org/api?","https://music.example.org/api#"]){
    assert.throws(()=>resolveGatewayBase(value,true),/HTTPS|unsafe|Invalid/,value);
  }
});
