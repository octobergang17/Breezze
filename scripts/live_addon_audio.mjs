/** Real configured catalog acceptance. No mocked responses or synthetic media.
 * Start Breezze and its gateway with an approved catalog before running.
 * Required: BREEZZE_LIVE_ADDON_QUERY, BREEZZE_LIVE_ADDON_ID,
 * BREEZZE_LIVE_ADDON_TITLE, BREEZZE_LIVE_ADDON_ARTIST,
 * BREEZZE_LIVE_ADDON_DURATION_SECONDS (independently documented duration).
 * Optional: BREEZZE_WEB_URL, BREEZZE_BROWSER (chromium/firefox/webkit).
 * Run: node scripts/live_addon_audio.mjs
 */
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const required = name => {
  const value = process.env[name]?.trim();
  assert.ok(value, "Missing " + name);
  return value;
};
const query = required("BREEZZE_LIVE_ADDON_QUERY");
const id = required("BREEZZE_LIVE_ADDON_ID");
const title = required("BREEZZE_LIVE_ADDON_TITLE");
const artist = required("BREEZZE_LIVE_ADDON_ARTIST");
const duration = Number(required("BREEZZE_LIVE_ADDON_DURATION_SECONDS"));
assert.match(id, /^addon:[a-z][a-z0-9-]{0,19}:[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/);
assert.ok(!id.includes(".."));
assert.ok(Number.isFinite(duration) && duration >= 30 && duration <= 900,
  "Supply a documented full recording duration of 30–900 seconds");
const base = new URL(process.env.BREEZZE_WEB_URL || "http://127.0.0.1:5173");
assert.ok(base.protocol === "https:" || (base.protocol === "http:" && ["127.0.0.1","localhost"].includes(base.hostname)));
assert.ok(!base.username && !base.password && !base.search && !base.hash);
const engine = {chromium,firefox,webkit}[process.env.BREEZZE_BROWSER || "chromium"];
assert.ok(engine, "Unsupported browser");
const browser = await engine.launch(engine === chromium ? {ignoreDefaultArgs:["--mute-audio"]} : {});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.addInitScript(() => {
    const records = Object.create(null);
    window.addonLiveProof = records;
    for (const type of ["playing","timeupdate","seeking","ratechange","volumechange","ended","waiting","stalled","pause","loadedmetadata","durationchange","error"]) {
      document.addEventListener(type,event => {
        const audio = event.target;
        if (!(audio instanceof HTMLAudioElement) || !audio.currentSrc) return;
        const record = records[audio.currentSrc] ||= {start:null,progress:0,seek:false,invalid:false,end:null,events:{}};
        record.events[type]=(record.events[type]||0)+1;
        // The app can unmount the element during its error handler. Capture
        // numeric browser diagnostics now, not only at the final timeout.
        if (type === "error") record.lastError={code:audio.error?.code||null,
          position:audio.currentTime,duration:Number.isFinite(audio.duration)?audio.duration:null,
          readyState:audio.readyState,networkState:audio.networkState};
        if (type === "playing" && record.start === null) {
          record.start = performance.now();
          if (audio.currentTime > 1) record.invalid = true;
        }
        if (type === "seeking") record.seek = true;
        if (record.start !== null && (audio.muted || audio.volume <= 0 || audio.playbackRate !== 1))
          record.invalid = true;
        if (type === "timeupdate" && record.start !== null)
          record.progress = Math.max(record.progress,audio.currentTime);
        if (type === "ended" && record.start !== null)
          record.end = {position:audio.currentTime,duration:audio.duration,elapsed:(performance.now()-record.start)/1000};
      },true);
    }
  });
  await page.goto(base.href,{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  // Pick the source before typing: a real autocomplete overlay can cover
  // the provider selector on a small WebKit viewport.
  await page.getByRole("button",{name:"Connected music source",exact:true}).click({timeout:45000});
  await page.getByLabel("Search music",{exact:true}).fill(query);
  await page.getByLabel("Search music",{exact:true}).press("Enter");
  const matchesExactId = response => {
    const u = new URL(response.url());
    return u.origin === base.origin && response.request().method() === "GET" &&
      decodeURIComponent(u.pathname) === "/api/v1/external-tracks/" + id && response.status() === 200;
  };
  const [response] = await Promise.all([
    page.waitForResponse(matchesExactId,{timeout:45000}),
    page.getByRole("button",{name:"Play "+title+" by "+artist,exact:true}).click({timeout:45000})
  ]);
  const descriptor = await response.json();
  assert.equal(descriptor.provider,"addon");
  assert.equal(descriptor.videoId,id);
  assert.equal(descriptor.mode,"publisher_audio");
  const media = descriptor.publisherAudio;
  assert.ok(media && typeof media.url === "string" && typeof media.mimeType === "string");
  const alternatives = [media,...(descriptor.publisherAudioOptions||[])];
  const playbackUrls = alternatives.map(candidate=>{
    assert.equal(typeof candidate.mimeType,"string");
    const source=new URL(candidate.url);
    assert.equal(source.protocol,"https:");
    assert.ok(!source.username&&!source.password);
    return source.href;
  });
  if(process.env.BREEZZE_REQUIRE_LIVE_MIRROR==="1"){
    assert.ok(alternatives.some(candidate=>candidate.mimeType==="audio/mpeg"),"Expected reviewed MP3 rendition");
    assert.ok(alternatives.some(candidate=>candidate.mimeType==="audio/ogg"),"Expected reviewed Ogg fallback");
  }
  await page.getByRole("link",{name:"Recording license"}).waitFor();
  await page.waitForFunction(urls => urls.some(url=>(window.addonLiveProof[url]?.progress||0)>0.1),playbackUrls,{timeout:5000})
    .catch(async () => {
      const play = page.getByRole("button",{name:"Play",exact:true});
      if (await play.isVisible()) await play.click();
    });
  try {
    await page.waitForFunction(urls => urls.some(url=>!!window.addonLiveProof[url]?.end),playbackUrls,{timeout:(duration+90)*1000});
  } catch (error) {
    // Failure evidence only: never expose signed stream URLs or request headers.
    const diagnostic = await page.evaluate(urls => ({
      exactSources:urls.map(url=>window.addonLiveProof[url]||null),
      audio:Array.from(document.querySelectorAll("audio"),audio=>({
        exactSource:urls.includes(audio.currentSrc),paused:audio.paused,ended:audio.ended,
        currentTime:audio.currentTime,duration:audio.duration,readyState:audio.readyState,
        networkState:audio.networkState,errorCode:audio.error?.code||null,
        muted:audio.muted,volume:audio.volume,rate:audio.playbackRate,
      })),
    }),playbackUrls).catch(()=>null);
    console.error("Live audio failure state:",JSON.stringify(diagnostic));
    throw error;
  }
  const proof = await page.evaluate(urls=>{
    const index=urls.findIndex(url=>window.addonLiveProof[url]?.end);
    return {index,record:window.addonLiveProof[urls[index]]};
  },playbackUrls);
  const record=proof.record;
  assert.ok(record,"No approved recording reached its natural end");
  assert.equal(record.seek,false,"Playback sought rather than reaching its natural end");
  assert.equal(record.invalid,false,"Playback was muted, accelerated or started late");
  const tolerance = Math.max(2,duration*0.015);
  assert.ok(Math.abs(record.end.duration-duration) <= tolerance,"Media duration differs from documented recording");
  assert.ok(Math.abs(record.end.position-record.end.duration) < 0.6,"Media did not reach its natural end");
  assert.ok(record.progress >= record.end.duration-1.5,"Insufficient decoded playback progress");
  assert.ok(record.end.elapsed >= record.end.duration-2,"Playback elapsed time too short");
  console.log("Live exact-ID catalog audio passed:",{duration:record.end.duration,elapsed:record.end.elapsed,mimeType:alternatives[proof.index].mimeType});
} finally {
  await browser.close();
}
