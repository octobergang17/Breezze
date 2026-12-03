import { describe, expect, it, beforeEach } from "vitest";
import { loadSpatialMode, saveSpatialMode, spatialAudioSupported } from "./spatialAudio";

describe("spatialAudio preferences", () => {
  beforeEach(() => {
    try { localStorage.removeItem("breezze.spatialMode"); } catch { /* */ }
  });

  it("defaults to off", () => {
    expect(loadSpatialMode()).toBe("off");
  });

  it("persists wide and orbit modes", () => {
    saveSpatialMode("wide");
    expect(loadSpatialMode()).toBe("wide");
    saveSpatialMode("orbit");
    expect(loadSpatialMode()).toBe("orbit");
    saveSpatialMode("off");
    expect(loadSpatialMode()).toBe("off");
  });

  it("ignores invalid stored values", () => {
    try { localStorage.setItem("breezze.spatialMode", "dolby-atmos"); } catch { /* */ }
    expect(loadSpatialMode()).toBe("off");
  });

  it("reports Web Audio support as a boolean", () => {
    expect(typeof spatialAudioSupported()).toBe("boolean");
  });
});
