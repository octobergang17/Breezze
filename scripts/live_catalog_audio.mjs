/** Run against a running Breezze web app and its real gateway with Playwright installed. */
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const engines = { chromium, firefox, webkit };
const engine = engines[process.env.BREEZZE_BROWSER || "chromium"];
assert.ok(engine, "Choose chromium, firefox or webkit");
const browser = await engine.launch({
  ...(process.env.BREEZZE_BROWSER_PATH ? {executablePath:process.env.BREEZZE_BROWSER_PATH} : {}),
  ...(engine === chromium ? {ignoreDefaultArgs:["--mute-audio"]} : {}),
});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.addInitScript(() => {
    // Keep the end event across the normal automatic transition to the next track.
    window.catalogAudioCheck = {progress:0, seek:false, end:null};
    for (const type of ["timeupdate","seeking","ended"]) {
      document.addEventListener(type, event => {
        const media = event.target;
        if (!(media instanceof HTMLAudioElement) || !media.currentSrc ||
            new URL(media.currentSrc).hostname !== "incompetech.com") return;
        if (type === "timeupdate" && !media.muted && media.volume > 0 && media.playbackRate === 1)
          window.catalogAudioCheck.progress = Math.max(window.catalogAudioCheck.progress,media.currentTime);
        if (type === "seeking") window.catalogAudioCheck.seek = true;
        if (type === "ended") window.catalogAudioCheck.end = {time:media.currentTime,duration:media.duration};
      },true);
    }
  });
  await page.goto(process.env.BREEZZE_WEB_URL || "http://127.0.0.1:5173",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("Kevin MacLeod Monkeys Spinning Monkeys");
  const publisher=page.getByRole("region",{name:"Publisher-authorized recordings"});
  const song = publisher.getByRole("button",{name:"Play Monkeys Spinning Monkeys by Kevin MacLeod",exact:true});
  await song.click({timeout:45000});
  await page.getByRole("link",{name:"Recording license"}).waitFor();
  // Some engines require a second real gesture after asynchronous selection.
  await page.waitForFunction(() => window.catalogAudioCheck.progress > 0.1,undefined,{timeout:4000})
    .catch(async () => {
      const play = page.getByRole("button",{name:"Play",exact:true});
      if (await play.isVisible()) await play.click();
    });
  await page.waitForFunction(() => window.catalogAudioCheck.end !== null,undefined,{timeout:180000});
  const result = await page.evaluate(() => window.catalogAudioCheck);
  assert.equal(result.seek,false);
  assert.ok(result.progress > 123 && result.end.duration > 124 && result.end.duration < 127);
  assert.ok(Math.abs(result.end.time-result.end.duration) < 0.6);
  console.log("Catalog audio reached its natural end at normal speed:",result.end);
} finally {
  await browser.close();
}
