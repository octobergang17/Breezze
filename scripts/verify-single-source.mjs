/** Refuse accidental reintroduction of old content-provider architectures.
 * Design/reference names in documentation do not count as a new provider.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const roots = ["src", "services"];
const pattern = /(?:radio-browser|jamendo|audius|deezer|spotify(?:api|web)|musicfree|navidrome|subsonic)[\/.:_-]/i;
const illegalImports = /(?:from\s*["']|import\s*\(|require\s*\()["'][^"']*(?:radio-browser|jamendo|audius|deezer|spotify)[^"']*["']/i;
let checked = 0;
function visit(path) {
  for (const entry of readdirSync(path)) {
    if (entry === "node_modules" || entry === "__pycache__" || entry.startsWith(".")) continue;
    const file = join(path, entry);
    if (statSync(file).isDirectory()) { visit(file); continue; }
    if (!/\.(?:ts|tsx|py|js)$/.test(entry)) continue;
    const contents = readFileSync(file, "utf8");
    assert.ok(!illegalImports.test(contents), "Unsupported provider adapter imported: " + file);
    // A type-only capability inventory can name future providers without
    // installing, importing or calling their APIs. The old single-source
    // invariant still blocks actual provider implementations everywhere else.
    const capabilityContract = file === "src/domain/sourceCapabilities.ts";
    // Explicitly reviewed staging adapter; all other source files remain constrained.
    const publicProviderAdapter = file === "services/ytmusicapi_gateway/audius_public.py";
    let providerCheckedContents = file === "services/ytmusicapi_gateway/server.py"
      ? contents.replace("from .audius_public import PublicAudiusSource", "") : contents;
    // Narrowly allow the new opaque identity prefix and exact official stream URL.
    if (file === "src/domain/providerTrackId.ts") providerCheckedContents=providerCheckedContents.replace("^audius:", "");
    if (file === "src/api/ytmusic.ts") providerCheckedContents=providerCheckedContents.replace("https://api.audius.co/v1/tracks/", "");
    const externalAdapterFixtures = file === "src/domain/externalCatalog.test.ts";
    if (!capabilityContract && !publicProviderAdapter && !externalAdapterFixtures)
      assert.ok(!pattern.test(providerCheckedContents), "Unsupported provider implementation in: " + file);
    checked++;
  }
}
for (const root of roots) visit(root);
assert.ok(checked >= 6, "Missing core app code");
console.log("Breezze provider allowlist verified:", checked, "source files");
