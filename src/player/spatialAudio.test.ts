import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocalSpatialAudioSource, loadSpatialMode, saveSpatialMode, spatialAudioSupported } from "./spatialAudio.ts";

test("spatial audio preferences default off, persist, and ignore invalid values", () => {
  let stored: string | null = null;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { stored = value; },
  } });
  try {
    assert.equal(loadSpatialMode(), "off");
    for (const mode of ["wide", "orbit", "off"] as const) {
      saveSpatialMode(mode);
      assert.equal(loadSpatialMode(), mode);
    }
    stored = "dolby-atmos";
    assert.equal(loadSpatialMode(), "off");
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("only local blob recordings can enter Web Audio", () => {
  const origin = "https://breezze.example";
  assert.equal(isLocalSpatialAudioSource("blob:https://breezze.example/local", origin), true);
  for (const source of [
    "https://provider.example/song", "https://breezze.example/redirecting-track",
    "/api/media/track", "blob:https://provider.example/song", "blob:null/song",
    "data:audio/wav;base64,AAA", "invalid",
  ]) assert.equal(isLocalSpatialAudioSource(source, origin), false, source);
  assert.equal(isLocalSpatialAudioSource("blob:null/song", "null"), false);
});

test("reports unsupported Web Audio outside a browser", () => {
  assert.equal(spatialAudioSupported(), false);
});
