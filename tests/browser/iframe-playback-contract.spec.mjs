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
      this.node=el;
      this.node.dataset.mockIframeMounted="true";
      window.__breezzeTestPlayer=this;
      queueMicrotask(()=>config.events.onReady({target:this}));
    }
    setVolume(v){this.volume=v;}
    playVideo(){this.config.events.onStateChange({target:this,data:1});}
    pauseVideo(){this.config.events.onStateChange({target:this,data:2});}
    seekTo(s){this.currentTime=s;}
    getCurrentTime(){return this.currentTime;}
    getDuration(){return this.duration;}
    destroy(){this.destroyed=true;}
    triggerPlaying(){this.config.events.onStateChange({target:this,data:1});}
    triggerError(code){this.config.events.onError({target:this,data:code});}
  }
  window.YT={Player:FakePlayer};
  window.onYouTubeIframeAPIReady?.();
})();
`;
async function installHarness(page){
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
    else if(path.startsWith("/v1/queue/"))payload={tracks:catalog};
    else if(path.startsWith("/v1/lyrics/"))payload={};
    return route.fulfill({status:200,contentType:"application/json",
      body:JSON.stringify(payload)});
  });
}
async function playQA(page){
  await page.setViewportSize({width:390,height:844});
  await installHarness(page);
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible())await onboarding.click();
  await page.getByRole("navigation",{name:"Mobile navigation"})
    .getByRole("button",{name:"Search",exact:true}).click();
  await page.locator("#music-search").fill("Original QA Playback");
  await page.getByRole("button",{name:"Play Original QA Playback by QA Composer"})
    .first().click();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toBeVisible();
}

test("iframe READY does not count as full-song PLAYING; actual player state does",async({page})=>{
  await playQA(page);
  await expect(page.locator(".player-status")).toContainText("Playback: ready");
  await expect(page.locator(".player-status")).not.toContainText("Playback: playing");
  await page.evaluate(()=>window.__breezzeTestPlayer.triggerPlaying());
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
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
  expect(page.url()).not.toContain("youtube.com");
  await page.getByRole("button",{name:"Try Alternative QA Recording inside Breezze"}).click();
  await expect(page.locator("[data-mock-iframe-mounted=true]")).toBeVisible();
  await expect(page.locator(".player-status")).not.toContainText("Playback: playing");
});

test("public SoundCloud track links open and close inside Search",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("https://w.soundcloud.com/player/**",route=>route.fulfill({body:"Widget contract fixture"}));
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible())await onboarding.click();
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Search",exact:true}).click();
  await page.getByLabel("Search music",{exact:true}).fill("https://soundcloud.com/artist/recording?utm_source=test");
  await page.getByRole("button",{name:"Open SoundCloud player"}).click();
  await expect(page.getByTitle("SoundCloud player")).toHaveAttribute("src",
    "https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Frecording");
  await page.getByRole("button",{name:"Close SoundCloud player"}).click();
  await expect(page.getByTitle("SoundCloud player")).toHaveCount(0);
});
