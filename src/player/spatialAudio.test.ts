import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  loadSpatialMode,
  saveSpatialMode,
  spatialAudioSupported,
} from "./spatialAudio.ts";
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});
test("spatial preferences default off, persist valid modes and reject invalid ones", () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
    },
  });
  assert.equal(loadSpatialMode(), "off");
  for (const mode of ["wide", "orbit", "off"] as const) {
    saveSpatialMode(mode);
    assert.equal(loadSpatialMode(), mode);
  }
  values.set("breezze.spatialMode", "dolby-atmos");
  assert.equal(loadSpatialMode(), "off");
  assert.equal(typeof spatialAudioSupported(), "boolean");
});
