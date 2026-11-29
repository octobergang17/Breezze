import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const brand = [
  "breezze-logo-white",
  "breezze-lockup-ui",
  "breezze-symbol-white",
  "breezze-app-icon",
  "breezze-mark-monochrome-bnote",
  "b-note-mark",
  "breezze-icon-app-glossy",
];
const navigation = ["home", "new", "search", "library", "play", "pause", "skip-next", "profile"];

test("approved Breezze brand assets exist as safe standalone SVGs", () => {
  for (const name of brand) {
    const path = "public/brand/" + name + ".svg";
    assert.ok(existsSync(path), "Missing original Breezze asset: " + path);
    const markup = readFileSync(path, "utf8");
    assert.match(markup, /^<svg\s/);
    assert.match(markup, /viewBox=/);
    assert.doesNotMatch(markup, /<script|onload\s*=|<foreignObject|javascript:|<image[^>]+href=/i);
    assert.ok(markup.length < 15000);
  }
});

test("transparent logo/mark is distinct from rounded app icon", () => {
  const logo = readFileSync("public/brand/breezze-logo-white.svg", "utf8");
  const symbol = readFileSync("public/brand/breezze-symbol-white.svg", "utf8");
  const appIcon = readFileSync("public/brand/breezze-app-icon.svg", "utf8");
  assert.match(logo, />Breezze<\/text>/);
  assert.match(logo, /#FFFFFF/);
  assert.doesNotMatch(logo, /<rect/);
  assert.doesNotMatch(symbol, /<rect/);
  assert.match(appIcon, /<rect[^>]+rx="218"/);
});

test("all responsive navigation and player control icons are present", () => {
  for (const name of navigation) {
    const path = "public/icons/" + name + ".svg";
    assert.ok(existsSync(path), "Missing navigation asset: " + path);
    const svg = readFileSync(path, "utf8");
    assert.match(svg, /^<svg\s/);
    assert.doesNotMatch(svg, /<script|onload\s*=|javascript:/i);
  }
});

test("React UI uses approved logo, branded fallback and original navigation assets", () => {
  const app = readFileSync("src/App.tsx", "utf8");
  const html = readFileSync("index.html", "utf8");
  assert.match(app, /\/brand\/breezze-lockup-ui\.svg/);
  assert.match(app, /\/brand\/breezze-mark-monochrome-bnote\.svg/);
  assert.match(app, /<NavIcon name=\{item\.icon\}/);
  assert.match(app, /previous-glyph/);
  assert.match(html, /\/brand\/breezze-app-icon\.svg/);
});

test("PWA manifest references restored app icons and OLED base", () => {
  const meta = JSON.parse(readFileSync("public/site.webmanifest", "utf8"));
  assert.equal(meta.name, "Breezze");
  assert.equal(meta.background_color, "#000000");
  assert.ok(meta.icons.every(icon => existsSync("public" + icon.src)));
});

test("B-note, monochrome and glossy variants share exact official pixel-B paths", () => {
  const getPaths = (filename) => {
    const markup = readFileSync("public/brand/" + filename + ".svg", "utf8");
    return [...markup.matchAll(/<path d="([^"]+)"[^>]*\/>/g)].map((match) => match[1]);
  };
  const official = getPaths("breezze-symbol-white");
  assert.equal(official.length, 2, "Official symbol must have exactly two pixel paths");
  for (const variant of ["b-note-mark", "breezze-mark-monochrome-bnote", "breezze-icon-app-glossy"]) {
    const paths = getPaths(variant);
    for (const pixelPath of official) {
      assert.ok(paths.includes(pixelPath), variant + " does not match official pixel-B geometry");
    }
  }
  const plain = readFileSync("public/brand/b-note-mark.svg", "utf8");
  const mono = readFileSync("public/brand/breezze-mark-monochrome-bnote.svg", "utf8");
  assert.doesNotMatch(plain + mono, /<rect|stroke-width|<circle|<ellipse/);
  assert.match(plain, /viewBox="0 0 512 512"/);
  assert.match(mono, /viewBox="0 0 512 512"/);
});
