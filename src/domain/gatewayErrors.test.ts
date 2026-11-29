import assert from "node:assert/strict";
import {test} from "node:test";
import {gatewayErrorMessage} from "./gatewayErrors.ts";

test("distinct gateway saturation and provider outage errors",()=>{
  assert.match(gatewayErrorMessage(503,"Music gateway is busy. Retry shortly."),/busy/);
  assert.match(gatewayErrorMessage(503,"Music provider is temporarily unavailable."),/temporarily unavailable/);
  assert.match(gatewayErrorMessage(429,"ignore"),/Too many requests/);
  assert.match(gatewayErrorMessage(504,null),/timed out/);
});
test("unknown provider body cannot leak signed media URLs, cookies or PII",()=>{
  const secret="https://rr.googlevideo.com/path?token=super-secret";
  assert.equal(gatewayErrorMessage(502,secret).includes(secret),false);
  assert.equal(gatewayErrorMessage(503,secret).includes(secret),false);
  assert.match(gatewayErrorMessage(401,secret),/current access/);
});
