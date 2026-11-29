import assert from "node:assert/strict";
import { test } from "node:test";
import { getHome } from "../api/ytmusic.ts";

test("gateway overload is visible and never silently becomes an empty Home feed",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    error:"Music gateway is busy. Retry shortly.",
  }),{status:503,headers:{"Content-Type":"application/json","Retry-After":"1"}});
  try {
    await assert.rejects(getHome(),/music is busy/i);
  } finally { globalThis.fetch=original; }
});
test("provider throttling and timeouts are actionable user errors",async()=>{
  const original=globalThis.fetch;
  try {
    for(const [code,expected] of [[429,/too many requests/i],[504,/timed out/i]] as const) {
      globalThis.fetch=async()=>new Response("{}",{status:code,
        headers:{"Content-Type":"application/json"}});
      await assert.rejects(getHome(),expected);
    }
  } finally { globalThis.fetch=original; }
});
