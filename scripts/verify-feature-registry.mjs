import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const spec = JSON.parse(readFileSync("docs/product/FEATURE_REGISTRY.json", "utf8"));
assert.equal(spec.project, "Breezze", "Wrong product contract");
assert.equal(spec.sourcePolicy.includes("ytmusicapi"), true);
assert.ok(Array.isArray(spec.features) && spec.features.length >= 70, "Feature contract incomplete");
const ids = new Set();
const categories = new Set(["playback", "lyrics", "discovery", "library", "social", "mobile-design", "desktop-design", "ui-common", "platform"]);
const feasibility = new Set(["feasible", "conditional", "blocked", "out-of-scope"]);
const statuses = new Set(["planned", "in_progress", "verified", "blocked"]);
for (const feature of spec.features) {
  assert.match(feature.id, /^[a-z]{2,5}-\d{2}$/, "Invalid feature ID");
  assert.ok(!ids.has(feature.id), "Duplicate feature ID: " + feature.id);
  ids.add(feature.id);
  assert.ok(categories.has(feature.domain), "Invalid domain: " + feature.id);
  assert.ok(feasibility.has(feature.feasibility), "Invalid feasibility: " + feature.id);
  assert.ok(statuses.has(feature.implementation_status), "Invalid status: " + feature.id);
  assert.ok(typeof feature.title === "string" && feature.title.length >= 12);
  assert.ok(typeof feature.notes === "string" && feature.notes.length >= 15);
  assert.match(feature.phase, /^P[1-4]$/);
}
for (const category of categories) assert.ok(spec.features.some(f => f.domain === category), "Missing domain: " + category);
for (const essential of ["aud-01", "ui-01", "ui-03", "plat-04", "plat-05"]) {
  assert.ok(ids.has(essential), "Missing critical requirement " + essential);
}
console.log("Validated Breezze V8 registry:", spec.features.length, "unique features in", categories.size, "domains");
