import { test, expect } from "@playwright/test";

/** Provider-control contract: use a synthetic IFrame API, not a claim that
 * YouTube served this fixture, and never fake commercial media bytes.
 * The UI must wait for actual player states and recover in-app when blocked.
 */
const SONG_ID="dQw4w9WgXcQ";
const OTHER_ID="RgKAFK5djSk";
const catalog=[
  {videoId:SONG_ID,title:"Original QA Playback",artists:[{name:"QA Composer"}]},
  {videoId:OTHER_ID,title:"Alternative QA Recording",artists:[{name:"QA Composer"}]},
];
const fakeIFrameAPI=`
(function(){
  class FakePlayer {
    constructor(el,config){
      this.config=config;
      this.duration=184;
      this.currentTime=0;
      this.node=document.createElement("iframe");
      el.replaceWith(this.node);
      this.node.dataset.mockIframeMounted="true";
      this.node.dataset.videoId=config.videoId;
      window.__breezzeTestPlayer=this;
      queueMicrotask(()=>config.events.onReady({target:this}));
    }
    setVolume(v){this.volume=v;}
    playVideo(){this.config.events.onStateChange({target:this,data:1});}
    pauseVideo(){this.config.events.onStateChange({target:this,data:2});}
    seekTo(s){this.currentTime=s;}
    getCurrentTime(){return this.currentTime;}
    getDuration(){return this.duration;}
    destroy(){this.node.remove();this.destroyed=true;}
    triggerPlaying(){this.config.events.onStateChange({target:this,data:1});}
    triggerError(code){this.config.events.onError({target:this,data:code});}
  }
  window.YT={Player:FakePlayer};
  window.onYouTubeIframeAPIReady?.();
})();
`;
async function installHarness(page,paired=false){
  await page.route("https://www.youtube.com/iframe_api",route=>route.fulfill({
    status:200,contentType:"application/javascript",body:fakeIFrameAPI,
  }));
  await page.route("**/api/v1/**",route=>{
    const url=new URL(route.request().url());
    const path=url.pathname.replace(/^\/api/,"");
    let payload=[];
    if(path==="/v1/home") payload=[{title:"QA music",contents:catalog}];
    else if(path.startsWith("/v1/search")){
      payload=url.searchParams.get("filter")==="videos"?catalog:catalog;
    }
    else if(path.startsWith("/v1/playback/"))payload={videoId:path.split("/").pop(),mode:"unavailable",status:"NO_AUDIO"};
    else if(path.startsWith("/v1/queue/"))payload={tracks:catalog.map((song,index)=>paired && index===0 ? {...song,counterpart:{...catalog[1],videoType:"MUSIC_VIDEO_TYPE_OMV"}} : song)};
    else if(path.startsWith("/v1/lyrics/"))payload={};
    return route.fulfill({status:200,contentType:"application/json",
      body:JSON.stringify(payload)});
  });
}
async function playQA(page,paired=false){
  await page.setViewportSize({width:390,height:844});
  await installHarness(page,paired);
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Original QA Playback");
  await page.getByRole("button",{name:"Play Original QA Playback by QA Composer"})
    .first().click();
  await expect(page.getByRole("region",{name:"In-app playback recovery"})).toBeVisible();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toHaveCount(0);
  await page.getByRole("group",{name:"Recording format"}).getByRole("button",{name:"Video",exact:true}).click();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toBeVisible();
}

test("iframe READY does not count as full-song PLAYING; actual player state does",async({page})=>{
  await playQA(page);
  await expect(page.locator(".player-status")).toContainText("Playback: ready");
  await expect(page.locator(".player-status")).not.toContainText("Playback: playing");
  await page.evaluate(()=>window.__breezzeTestPlayer.triggerPlaying());
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect(page.locator(".track-row .track-availability").first()).toHaveText("Video available");
  await page.getByRole("button",{name:"Pause",exact:true}).click();
  await expect(page.locator(".player-status")).toContainText("Playback: paused");
  await page.getByRole("button",{name:"Play",exact:true}).click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
});

test("YouTube embedding restriction stays inside Breezze and offers alternatives",async({page})=>{
  await playQA(page);
  await page.evaluate(()=>window.__breezzeTestPlayer.triggerError(150));
  await expect(page.getByRole("region",{name:"In-app playback recovery"}))
    .toBeVisible();
  await expect(page.locator(".player-status"))
    .toContainText(/Playback: error|Playback: blocked/);
  await expect(page.getByRole("button",{name:"Try Alternative QA Recording inside Breezze"}))
    .toBeVisible();
  await expect(page.locator(".track-row .track-availability").first()).toHaveText("Unavailable");
  expect(page.url()).not.toContain("youtube.com");
  await page.getByRole("button",{name:"Try Alternative QA Recording inside Breezze"}).click();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toHaveAttribute("data-video-id",OTHER_ID);
  await expect(page.locator(".player-status")).not.toContainText("Playback: playing");
});

test("public SoundCloud track links open and close inside Search",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("https://w.soundcloud.com/player/**",route=>route.fulfill({body:"Widget contract fixture"}));
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("https://soundcloud.com/artist/recording?utm_source=test");
  await page.getByRole("button",{name:"Open SoundCloud player"}).click();
  await expect(page.getByTitle("SoundCloud player")).toHaveAttribute("src",
    "https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Frecording");
  await page.getByRole("button",{name:"Close SoundCloud player"}).click();
  await expect(page.getByTitle("SoundCloud player")).toHaveCount(0);
});

test("Song and Video use the paired recording and return to the original song",async({page})=>{
  await playQA(page,true);
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toHaveAttribute("data-video-id",OTHER_ID);
  const format=page.getByRole("group",{name:"Recording format"});
  await expect(format.getByRole("button",{name:"Video"})).toHaveAttribute("aria-pressed","true");
  const lookup=page.waitForRequest(r=>new URL(r.url()).pathname==="/api/v1/playback/"+SONG_ID);
  await format.getByRole("button",{name:"Song"}).click();
  await lookup;
  await expect(format.getByRole("button",{name:"Song"})).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".player iframe")).toHaveCount(0);
});

test("Song never mounts YouTube; Video opens the YouTube player",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installHarness(page);
  await page.route("**/api/v1/playback/**",route=>route.fulfill({json:{
    videoId:SONG_ID, mode:"embedded_video",status:"OK",
    embedUrl:"https://www.youtube.com/embed/"+SONG_ID+"?enablejsapi=1"
  }}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("Original QA Playback");
  await page.getByRole("button",{name:"Play Original QA Playback by QA Composer"}).first().click();
  await expect(page.getByLabel("In-app playback recovery")).toBeVisible();
  await expect(page.locator(".player iframe")).toHaveCount(0);
  await expect(page.locator(".player")).toHaveAttribute("data-mode","audio");
  await page.getByRole("group",{name:"Recording format"}).getByRole("button",{name:"Video",exact:true}).click();
  await expect(page.getByLabel("Music video player").locator("iframe")).toBeVisible();
  await expect(page.locator(".player")).toHaveAttribute("data-mode","video");
});

test("an unreachable publisher master falls back once without mounting YouTube as audio",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installHarness(page);
  const requests=[];
  await page.route("https://label.example.org/full.mp3",route=>route.abort());
  await page.route("**/api/v1/playback/**",route=>{
    const catalog=new URL(route.request().url()).searchParams.has("catalog");
    requests.push(catalog);
    return route.fulfill({json:catalog?{
      videoId:SONG_ID,mode:"embedded_video",status:"OK",
      embedUrl:"https://www.youtube.com/embed/"+SONG_ID+"?enablejsapi=1"
    }:{
      videoId:SONG_ID,mode:"publisher_audio",status:"PUBLISHER_AUTHORIZED",publisherAudio:{
        url:"https://label.example.org/full.mp3",mimeType:"audio/mpeg",credit:"Composer",
        sourceUrl:"https://label.example.org/release",licenseUrl:"https://label.example.org/license"
      }
    }});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("Original QA Playback");
  await page.getByRole("button",{name:"Play Original QA Playback by QA Composer"}).first().click();
  await expect(page.getByLabel("In-app playback recovery")).toBeVisible();
  await expect(page.locator(".player iframe")).toHaveCount(0);
  await expect(page.locator(".player")).toHaveAttribute("data-mode","audio");
  expect(requests).toEqual([false,true]);
});

test("provider playback events persist Recap time while seek jumps and pauses do not", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await playQA(page);
  await page.evaluate(() => window.__breezzeTestPlayer.triggerPlaying());
  // Run the real component's polling timer against controlled provider position.
  for (let position = 0; position <= 31; position++) {
    await page.evaluate(value => { window.__breezzeTestPlayer.currentTime = value; }, position);
    await page.clock.runFor(1000);
  }
  const totals = () => page.evaluate(() => {
    const lib = JSON.parse(localStorage.getItem("breezze.v8.local-accounts"));
    const rows = lib.profiles.find(p => p.id === lib.activeId).recap;
    return { seconds: rows.reduce((n, row) => n + row.seconds, 0), plays: rows.reduce((n, row) => n + row.plays, 0) };
  });
  await page.clock.runFor(1200);
  const before = await totals();
  expect(before.seconds).toBeGreaterThanOrEqual(30); expect(before.seconds).toBeLessThanOrEqual(32); expect(before.plays).toBe(1);
  await page.evaluate(() => { window.__breezzeTestPlayer.currentTime = 160; });
  await page.clock.runFor(1000);
  await page.evaluate(() => window.__breezzeTestPlayer.pauseVideo());
  await page.clock.runFor(2000);
  expect(await totals()).toEqual(before);
});

test("pasted YouTube URLs use the visible player and never request a raw audio stream",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installHarness(page);
  const playbackRequests=[];
  page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/playback/"))playbackRequests.push(r.url());});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  const input=page.getByLabel("Search music",{exact:true});
  await input.fill("https://youtu.be/"+SONG_ID+"?t=14&si=tracking");
  await page.getByRole("button",{name:"Watch video in Breezze"}).click();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toHaveAttribute("data-video-id",SONG_ID);
  expect(await page.evaluate(()=>window.__breezzeTestPlayer.config.playerVars.start)).toBe(14);
  await page.evaluate(()=>window.__breezzeTestPlayer.triggerError(150));
  await expect(page.getByRole("region",{name:"In-app playback recovery"})).toBeVisible();
  expect(playbackRequests).toEqual([]);
});
