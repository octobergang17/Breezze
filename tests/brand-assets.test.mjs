import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";

/** SHA-256 from the user's canonical breezze-brand-assets.zip (29 Nov 2026). */
const originalHashes = {
  "breezze-app-icon.svg": "418f20db5ae0e752bdb9561b874eaaa9f10011bf3c124a658ee400f0f5363572",
  "breezze-symbol-white.svg": "f3640110afb01c83b511363ba6f1d5d1338358addadad91998efbc4f82065291",
  "breezze-symbol-black.svg": "a830991ad00e61d742816a4531d96305ef76d7601ea775877bd0bed310d659ea",
  "breezze-logo-white.svg": "6ed94fcad312cd3ecc4143806baa36cc571644ce681cbcac3143ed9b3f0f4001",
  "breezze-logo-black.svg": "51e5dc93d7227db6b921beffa704d896ae5a9970479807869b04aba26b707292",
};
const approved = Object.keys(originalHashes).sort();

test("every official Breezze brand vector matches exact user-uploaded bytes", () => {
  for (const [file, expected] of Object.entries(originalHashes)) {
    const path = "public/brand/" + file;
    assert.ok(existsSync(path), "Missing authoritative brand file " + path);
    const input = readFileSync(path);
    const actual = createHash("sha256").update(input).digest("hex");
    assert.equal(actual, expected, "Noncanonical Breezze brand asset: " + file);
  }
});

test("no fabricated B-note, glossy or cropped logo variants remain", () => {
  const actual = readdirSync("public/brand").filter(name => name.endsWith(".svg")).sort();
  assert.deepEqual(actual, approved);
  for (const name of [
    "b-note-mark.svg",
    "breezze-mark-monochrome-bnote.svg",
    "breezze-icon-app-glossy.svg",
    "breezze-lockup-ui.svg",
  ]) {
    assert.ok(!existsSync("public/brand/" + name), "Noncanonical logo remains: " + name);
  }
});

test("transparent official symbols differ from the branded rounded app icon", () => {
  const white = readFileSync("public/brand/breezze-symbol-white.svg", "utf8");
  const dark = readFileSync("public/brand/breezze-symbol-black.svg", "utf8");
  const icon = readFileSync("public/brand/breezze-app-icon.svg", "utf8");
  assert.doesNotMatch(white + dark, /<rect/i);
  assert.match(icon, /<rect[^>]+rx="218"/);
  assert.match(white, /color="#ffffff"/);
  assert.match(dark, /color="#000000"/);
});

test("75 cross-platform rounded SVG navigation controls are present and safe", () => {
  const source = readFileSync("src/ui/icons.ts", "utf8");
  const match = source.match(/export const iconNames = (\[[\s\S]*?\]) as const;/);
  assert.ok(match, "TypeScript icon registry missing");
  const names = JSON.parse(match[1]);
  assert.equal(names.length, 75);
  assert.equal(new Set(names).size, names.length);
  const actual = readdirSync("public/icons").filter(name => name.endsWith(".svg")).sort();
  assert.deepEqual(actual, names.map(name => name + ".svg").sort());
  for (const name of names) {
    const svg = readFileSync("public/icons/" + name + ".svg", "utf8");
    assert.match(svg, /^<svg\s/);
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /stroke="#FFFFFF"/);
    assert.match(svg, /width="24" height="24"/);
    assert.match(svg, /stroke-linecap="round"/);
    assert.match(svg, /stroke-linejoin="round"/);
    assert.doesNotMatch(svg, /<script|onload\s*=|javascript:|<foreignObject|<image|(?:xlink:href|href)=["\u0027]https?:/i,
      "Unsafe or provider-specific icon: " + name);
  }
});

test("main navigation, player and library subsection icon inventory is complete", () => {
  const mustHave = ["home", "new", "explore", "search", "library", "songs", "albums",
    "artists", "playlists", "podcasts", "liked", "history", "activity", "notifications",
    "settings", "profile", "queue", "lyrics", "video", "audio", "play", "pause",
    "skip-next", "skip-previous", "shuffle", "repeat", "volume", "downloads",
    "samples", "airplay", "cast", "picture-in-picture", "sleep"];
  for (const name of mustHave) assert.ok(existsSync("public/icons/" + name + ".svg"), name);
});

test("React uses official branding and image-backed icons with no Apple-only dependencies", () => {
  const app = readFileSync("src/App.tsx", "utf8");
  const css = readFileSync("src/styles.css", "utf8");
  const html = readFileSync("index.html", "utf8");
  assert.match(app, /\/brand\/breezze-logo-white\.svg/);
  assert.match(app, /\/brand\/breezze-symbol-white\.svg/);
  assert.match(app, /function Glyph/);
  assert.match(app, /<img className=\{"nav-symbol "/);
  assert.match(app, /\/icons\/skip-previous\.svg/);
  assert.match(app, /\/icons\/skip-next\.svg/);
  assert.doesNotMatch(app + html, /breezze-lockup-ui|b-note-mark|breezze-icon-app-glossy|monochrome-bnote/);
  assert.match(html, /\/brand\/breezze-app-icon\.svg/);
  assert.match(css, /Platform-neutral icon rendering/);
  assert.doesNotMatch(app, /(?:from|import|require)\s*\(?["\u0027][^"\u0027]*(?:SF-Symbols|SwiftUI|SFSymbols)/i);
});

test("PWA manifest uses the single approved app icon and OLED theme", () => {
  const meta = JSON.parse(readFileSync("public/site.webmanifest", "utf8"));
  assert.equal(meta.name, "Breezze");
  assert.equal(meta.background_color, "#000000");
  assert.equal(meta.theme_color, "#000000");
  assert.deepEqual(meta.icons.map(icon => icon.src), ["/brand/breezze-app-icon.svg"]);
  assert.ok(meta.icons.every(icon => existsSync("public" + icon.src)));
});

test("previous and next are separate directional vector assets; rewind is distinct",()=>{
  const previous=readFileSync("public/icons/skip-previous.svg","utf8");
  const next=readFileSync("public/icons/skip-next.svg","utf8");
  const rewind=readFileSync("public/icons/rewind-ten.svg","utf8");
  assert.notEqual(previous,next);
  assert.notEqual(rewind,previous);
  const app=readFileSync("src/App.tsx","utf8");
  assert.match(app,/aria-label="Previous track"/);
  assert.match(app,/aria-label="Next track"/);
  assert.match(app,/name="rewind-ten"/);
  assert.match(app,/name="chevron-up"/);
});

test("responsive branding uses the original symbol in compact desktop rails and local Roboto", () => {
  const css = readFileSync("src/brand-typography.css", "utf8");
  const app = readFileSync("src/App.tsx", "utf8");
  const main = readFileSync("src/main.tsx", "utf8");
  assert.match(app, /<source media="\(max-width: 610px\)" srcSet="\/brand\/breezze-symbol-white\.svg"\/>/);
  assert.match(css, /font-family: "Roboto"/);
  assert.match(css, /font-weight: 100 900/);
  assert.match(css, /object-fit: contain/);
  assert.doesNotMatch(css, /object-fit:\s*cover|https?:\/\//);
  assert.ok(main.indexOf('import "./brand-typography.css"') > main.indexOf('import "./cupertino-motion.css"'));
  const font = readFileSync("public/fonts/roboto/Roboto-variable.ttf");
  assert.equal(font.readUInt32BE(0), 0x00010000);
  assert.match(readFileSync("public/fonts/roboto/OFL.txt", "utf8"), /SIL Open Font License, Version 1\.1/);
});
