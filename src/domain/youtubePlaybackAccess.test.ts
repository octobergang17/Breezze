import assert from "node:assert/strict";
import test from "node:test";
import { explainYoutubeEmbedError, youtubeMusicWatchUrl } from "./youtubePlaybackAccess.ts";

test("error 150 and 101 are explicit embedding restrictions, not login errors", () => {
  for (const code of [101, 150]) {
    const message = explainYoutubeEmbedError(code);
    assert.match(message, /owner does not allow/i);
    assert.doesNotMatch(message, /login|required authentication/i);
  }
});

test("error 153 describes client identification/referrer problem", () => {
  assert.match(explainYoutubeEmbedError(153), /identify Breezze/i);
});

test("unavailable and HTML5 errors are not claimed as playable", () => {
  assert.match(explainYoutubeEmbedError(100), /unavailable/i);
  assert.match(explainYoutubeEmbedError(5), /cannot play/i);
  assert.match(explainYoutubeEmbedError(2), /unavailable/i);
  assert.match(explainYoutubeEmbedError(undefined), /could not play/i);
});

test("external fallback uses only validated YouTube IDs", () => {
  assert.equal(youtubeMusicWatchUrl("dQw4w9WgXcQ"), "https://music.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(youtubeMusicWatchUrl("bad"), null);
  assert.equal(youtubeMusicWatchUrl("abcdefghijk?redirect=https://evil.invalid"), null);
  assert.equal(youtubeMusicWatchUrl(null), null);
});
