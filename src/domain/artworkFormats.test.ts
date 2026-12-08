import test from "node:test";
import assert from "node:assert/strict";
import {webpArtworkSrcSet, webpArtworkVariants} from "./artworkFormats.ts";

test("preserves aspect ratio and crop flags for responsive public Google artwork WebP", () => {
  const src = "https://lh3.googleusercontent.com/example=w480-h240-l90-rj";
  assert.deepEqual(webpArtworkVariants(src), [96, 160, 256, 384, 480].map(width => ({
    url: `https://lh3.googleusercontent.com/example=w${width}-h${width/2}-l90-rw`, width,
  })));
  assert.equal(webpArtworkSrcSet("https://yt3.ggpht.com/cover=s72-c-rw"),
    "https://yt3.ggpht.com/cover=s72-c-rw 72w");
});

test("chooses a WebP only for the known public YouTube thumbnail layout", () => {
  assert.equal(webpArtworkSrcSet("https://i.ytimg.com/vi/NPdgPZ0u3zQ/hqdefault.jpg"),
    "https://i.ytimg.com/vi_webp/NPdgPZ0u3zQ/hqdefault.webp 1x");
  assert.equal(webpArtworkSrcSet("https://i.ytimg.com/some-random.jpg"), undefined);
});

test("does not touch private, signed, unknown, malformed, SVG, or local images", () => {
  const inputs = [
    "https://lh3.googleusercontent.com/example=s120?token=private",
    "https://yt3.ggpht.com/example=s120#opaque",
    "https://yt3.ggpht.com/example=s120?",
    "https://yt3.ggpht.com/example=s120#",
    "https://yt3.ggpht.com/example=w0-h0",
    "https://lh3.googleusercontent.com.evil.test/example=s120",
    "https://user:secret@lh3.googleusercontent.com/example=s120",
    "http://lh3.googleusercontent.com/example=s120",
    "https://example.com/example=s120", "https://lh3.googleusercontent.com/x.svg",
    "/brand/breezze-symbol-white.svg", "blob:https://example.com/cover", "data:image/png;base64,A",
  ];
  for (const input of inputs) assert.equal(webpArtworkSrcSet(input), undefined, input);
});

test("Data Saver caps scalable artwork and requests the smaller public YouTube variant", () => {
  const src = "https://lh3.googleusercontent.com/example=w1000-h500-l90-rj";
  const variants = webpArtworkVariants(src, 256);
  assert.deepEqual(variants.map(({width})=>width), [96,160,256]);
  assert.equal(variants.at(-1)?.url, "https://lh3.googleusercontent.com/example=w256-h128-l90-rw");
  assert.equal(webpArtworkSrcSet("https://i.ytimg.com/vi/NPdgPZ0u3zQ/maxresdefault.jpg",256),
    "https://i.ytimg.com/vi_webp/NPdgPZ0u3zQ/mqdefault.webp 1x");
});

test("invalid responsive width never creates a malformed or oversized rendition",()=>{
  const src="https://lh3.googleusercontent.com/example=w480-h240";
  for(const width of [NaN,Infinity,-1,0,0.5])assert.deepEqual(webpArtworkVariants(src,width),[]);
  assert.deepEqual(webpArtworkVariants("https://lh3.googleusercontent.com\\example=s120"),[]);
});
