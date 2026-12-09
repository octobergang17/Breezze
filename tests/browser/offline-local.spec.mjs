import { test, expect } from "@playwright/test";
import {readFile} from "node:fs/promises";

/** Original non-silent PCM WAV created only for this test. This checks
 * actual decoder timing and playback, not copyrighted catalog streaming. */
function ownToneWav(){
  const sampleRate=16000,samples=sampleRate*6;
  const buffer=Buffer.alloc(44+samples*2);
  buffer.write("RIFF",0);
  buffer.writeUInt32LE(buffer.length-8,4);
  buffer.write("WAVEfmt ",8);
  buffer.writeUInt32LE(16,16);
  buffer.writeUInt16LE(1,20);
  buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(sampleRate,24);
  buffer.writeUInt32LE(sampleRate*2,28);
  buffer.writeUInt16LE(2,32);
  buffer.writeUInt16LE(16,34);
  buffer.write("data",36);
  buffer.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++){
    buffer.writeInt16LE(Math.round(5000*Math.sin(2*Math.PI*440*i/sampleRate)),44+i*2);
  }
  if(buffer.readInt16LE(46)===0)throw new Error("Fixture unexpectedly silent");
  return buffer;
}
async function openOfflineLibrary(page,firstLaunch=true){
  if(firstLaunch) await page.getByRole("button",{name:"Explore everything"}).click();
  const mobile=page.getByRole("navigation",{name:"Mobile navigation"});
  await mobile.getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs").getByRole("button",{
    name:"Offline files",exact:true,
  }).click();
}
test("own audio file persists offline and plays only inside Breezze",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.route("**/api/v1/**",route=>route.fulfill({
    status:200,contentType:"application/json",body:"[]",
  }));
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Choose your own audio or video file").setInputFiles({
    name:"My Original Recording.wav",
    mimeType:"audio/wav",
    buffer:ownToneWav(),
  });
  const row=page.locator(".offline-library-row");
  await expect(row).toHaveCount(1);
  await expect(row.getByText("My Original Recording")).toBeVisible();
  // Export reproduces the USER'S imported bytes, not third-party songs.
  const saving=page.waitForEvent("download");
  await row.getByRole("button",{name:"Export local copy of My Original Recording"}).click();
  const download=await saving;
  expect(download.suggestedFilename()).toBe("My Original Recording.wav");
  expect(await readFile(await download.path())).toEqual(ownToneWav());

  await page.reload();
  await openOfflineLibrary(page,false);
  await expect(row).toHaveCount(1);
  await row.getByRole("button",{name:"Play in Breezze"}).click();
  await expect(page.locator(".breezze-native-surface.audio-only")).toBeVisible();
  await expect(page.locator(".breezze-native-surface audio")).toHaveAttribute(
    "src",/^blob:/);
  await expect(page.locator(".media-mode-toolbar"))
    .toContainText("Local file");
  await expect(page.locator(".player-status")).not.toContainText("Public YouTube video");

  // A blob: URL alone is NOT proof of audible media. Verify genuine decoder
  // READY and PLAYING events, time progression, pause, seek and natural end.
  const audio=page.locator(".breezze-native-surface audio");
  await expect.poll(()=>audio.evaluate(element=>element.readyState)).toBeGreaterThanOrEqual(1);
  const duration=await audio.evaluate(element=>element.duration);
  expect(duration).toBeGreaterThan(5.9);
  expect(duration).toBeLessThan(6.1);
  const transport=page.locator(".play-toggle");
  if(await transport.getAttribute("aria-label")!=="Pause")await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.12);
  await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: paused");
  const held=await audio.evaluate(element=>element.currentTime);
  await page.waitForTimeout(300);
  expect(await audio.evaluate(element=>element.currentTime)).toBeLessThan(held+0.08);
  const rewind=page.getByRole("button",{name:"Rewind 10 seconds"});
  await rewind.click();
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeLessThan(0.1);
  const lyricsButton=page.getByRole("button",{name:"Show lyrics"});
  await lyricsButton.click();
  await expect(page.getByRole("button",{name:"Close lyrics"})).toBeFocused();
  const lyrics=page.getByRole("dialog",{name:/^Lyrics for /});
  await expect(lyrics.locator(".lyrics-fullscreen")).toBeVisible();
  await expect(lyrics.getByRole("button",{name:"Previous song in lyrics"})).toBeVisible();
  await expect(lyrics.getByRole("button",{name:"Next song in lyrics"})).toBeVisible();
  await lyrics.getByRole("button",{name:"Minimize lyrics"}).click();
  await expect(lyrics.locator(".lyrics-fullscreen")).toHaveCount(0);
  await lyrics.getByRole("button",{name:"Expand lyrics"}).click();
  await expect(lyrics.locator(".lyrics-fullscreen")).toBeVisible();
  await lyrics.getByRole("button",{name:"Play in lyrics"}).click();
  await expect.poll(()=>audio.evaluate(element=>element.paused)).toBe(false);
  await lyrics.getByRole("button",{name:"Pause in lyrics"}).click();
  await expect.poll(()=>audio.evaluate(element=>element.paused)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(lyricsButton).toBeFocused();
  await expect(page.getByRole("button",{name:"Minimize Now Playing",exact:true})).toBeVisible();
  await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  const repeat=page.getByRole("button",{name:/^Repeat: /});
  await expect(repeat).toHaveAccessibleName("Repeat: off");
  await repeat.click();
  await expect(repeat).toHaveAccessibleName("Repeat: all");
  await repeat.click();
  await expect(repeat).toHaveAccessibleName("Repeat: one");
  await audio.evaluate(element=>{element.currentTime=element.duration-0.35;});
  await expect.poll(()=>audio.evaluate(element=>!element.paused && element.currentTime<2)).toBe(true);
  await repeat.click();
  await audio.evaluate(element=>{element.currentTime=element.duration-0.7;});
  await expect(page.locator(".player-status")).toContainText("Playback: ended",{timeout:6000});
  expect(await audio.evaluate(element=>element.ended)).toBe(true);

  // Device library remains editable even after the player has been opened.
  await page.getByRole("button",{name:"Minimize Now Playing"}).first().click();
  const nav=page.getByRole("navigation",{name:"Mobile navigation"});
  await nav.getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs").getByRole("button",{
    name:"Offline files",exact:true,
  }).click();
  page.once("dialog",dialog=>dialog.accept());
  await row.getByRole("button",{name:/Delete local file/}).click();
  await expect(row).toHaveCount(0);
});

test("opt-in spatial audio keeps a single graph for a local recording", async ({page}) => {
  await page.setViewportSize({width:375,height:812});
  await page.addInitScript(() => {
    localStorage.setItem("breezze.spatialMode", "wide");
    window.breezzeMediaGraphCount = 0;
    const createSource = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function(element) {
      window.breezzeMediaGraphCount++;
      return createSource.call(this, element);
    };
  });
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Choose your own audio or video file").setInputFiles({
    name:"Spatial Regression.wav", mimeType:"audio/wav", buffer:ownToneWav(),
  });
  await page.locator(".offline-library-row").getByRole("button",{name:"Play in Breezze"}).click();
  const audio = page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeGreaterThan(0.15);
  expect(await page.evaluate(() => window.breezzeMediaGraphCount)).toBe(1);
});

test("Commons admits the CC0 recording and plays the saved bytes",async({page})=>{
  const bytes=ownToneWav();
  const media="https://upload.wikimedia.org/example.wav";
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("https://commons.wikimedia.org/w/api.php?**",route=>route.fulfill({json:{query:{pages:{
    1:{title:"File:Original tone.wav",imageinfo:[{url:media,mime:"audio/wav",size:bytes.length,
      extmetadata:{LicenseUrl:{value:"https://creativecommons.org/publicdomain/zero/1.0/"}}}]},
    2:{title:"File:Unknown rights.wav",imageinfo:[{url:media,mime:"audio/wav",size:bytes.length}]}
  }}}}));
  await page.route(media,route=>route.fulfill({body:bytes,contentType:"audio/wav"}));
  await page.setViewportSize({width:375,height:812});
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Search Wikimedia Commons audio").fill("Original tone");
  await page.getByRole("button",{name:"Search Commons"}).click();
  await expect(page.getByRole("button",{name:"Save offline"})).toHaveCount(1);
  await page.getByRole("button",{name:"Save offline"}).click();
  const row=page.locator(".offline-library-row").filter({hasText:"Original tone"});
  await row.getByRole("button",{name:"Play in Breezze"}).click();
  await expect.poll(()=>page.locator("audio").evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
});

test("a song search streams playable audio without mounting a video",async({page})=>{
  const id="dQw4w9WgXcQ";
  const url="https://qa.googlevideo.com/test-tone.wav";
  let iframeRequests=0;
  await page.route("https://www.youtube.com/iframe_api",route=>{
    iframeRequests++;
    return route.abort();
  });
  await page.route(url,route=>route.fulfill({contentType:"audio/wav",body:ownToneWav()}));
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    const payload=path.endsWith("/search")?[{videoId:id,title:"Test Tone",artists:[{name:"QA"}]}]:
      path.endsWith("/playback/"+id)?{videoId:id,mode:"ytmusicapi_direct",status:"OK",
        audio:{url,mimeType:"audio/wav",bitrate:256000}}:[];
    return route.fulfill({json:payload});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Test Tone");
  await page.getByRole("button",{name:"Play Test Tone by QA"}).first().click();
  await expect.poll(()=>page.locator(".player audio").evaluate(el=>el.currentTime)).toBeGreaterThan(0.5);
  await expect(page.locator(".player video, .player iframe")).toHaveCount(0);
  expect(iframeRequests).toBe(0);
});

test("Commons Search rechecks CC0 and streams the selected page inside Breezze",async({page})=>{
  const bytes=ownToneWav(),url="https://upload.wikimedia.org/example.wav";
  let resolutions=0;
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("https://commons.wikimedia.org/w/api.php?**",route=>{
    const id=new URL(route.request().url()).searchParams.get("pageids");
    if(id){expect(id).toBe("231");resolutions++;}
    return route.fulfill({json:{query:{pages:{231:{title:"File:Evening.wav",imageinfo:[{
      url,mime:"audio/wav",size:bytes.length,extmetadata:{Artist:{value:"Fixture Artist"},
        LicenseUrl:{value:"http://creativecommons.org/publicdomain/zero/1.0/deed.en"}}}]}}}}});
  });
  await page.route(url,route=>route.fulfill({body:bytes,contentType:"audio/wav"}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("navigation",{name:"Primary",exact:true}).getByRole("button",{name:"Search",exact:true}).click();
  await page.getByRole("button",{name:"Commons · open license"}).click();
  await page.locator("#music-search").fill("Evening");
  await page.getByRole("button",{name:"Play Evening.wav by Fixture Artist"}).click();
  await expect.poll(()=>page.locator(".player audio").evaluate(e=>e.currentTime)).toBeGreaterThan(.1);
  expect(resolutions).toBe(1);
  await expect(page.getByRole("link",{name:"Recording license"})).toHaveAttribute("href","https://creativecommons.org/publicdomain/zero/1.0/");
});

test("sleep timer pauses a real local recording on deadline and permits manual resume",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.route("**/api/v1/**",route=>route.fulfill({status:200,contentType:"application/json",body:"[]"}));
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Choose your own audio or video file").setInputFiles({name:"Timer tone.wav",mimeType:"audio/wav",buffer:ownToneWav()});
  await page.locator(".offline-library-row").getByRole("button",{name:"Play in Breezze"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  const transport=page.locator(".play-toggle");
  await expect(audio).toBeAttached();
  if(await transport.getAttribute("aria-label")!=="Pause")await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  const now=new Date();
  await page.clock.setFixedTime(now);
  const timer=page.getByRole("button",{name:/^Sleep timer/});
  await timer.click();
  await page.getByRole("button",{name:"5 minutes",exact:true}).click();
  await expect(timer).toHaveAttribute("aria-pressed","true");
  await page.clock.setFixedTime(new Date(now.getTime()+301000));
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(()=>audio.evaluate(el=>el.paused)).toBe(true);
  await expect(timer).toHaveAttribute("aria-pressed","false");
  await expect(page.locator(".player-status")).toContainText("Playback: paused");
  await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await timer.click();
  await page.getByRole("button",{name:"10 minutes",exact:true}).click();
  await timer.click();
  await page.getByRole("button",{name:"Cancel timer",exact:true}).click();
  await expect(timer).toHaveAttribute("aria-pressed","false");
});

test("BitChord-inspired Data Saver chooses lower bitrate for the actual player",async({page})=>{
  const id="dQw4w9WgXcQ",high="https://qa.googlevideo.com/high-tone.wav",low="https://qa.googlevideo.com/low-tone.wav";
  const served=[];
  await page.addInitScript(()=>localStorage.setItem("breezze.v8.data-saver","on"));
  await page.route("https://qa.googlevideo.com/*-tone.wav",route=>{
    served.push(route.request().url());
    return route.fulfill({contentType:"audio/wav",body:ownToneWav()});
  });
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    const payload=path.endsWith("/search")?[{videoId:id,title:"Quality Tone",artists:[{name:"QA"}]}]:
      path.endsWith("/playback/"+id)?{videoId:id,mode:"ytmusicapi_direct",status:"OK",
        audio:{url:high,mimeType:"audio/wav",bitrate:320000},
        audioOptions:[{url:high,mimeType:"audio/wav",bitrate:320000},{url:low,mimeType:"audio/wav",bitrate:96000}]}:[];
    return route.fulfill({json:payload});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Quality Tone");
  await page.getByRole("button",{name:"Play Quality Tone by QA"}).first().click();
  await expect.poll(()=>page.locator(".player audio").evaluate(el=>el.currentTime)).toBeGreaterThan(0.5);
  expect(served[0]).toBe(low);
  expect(served).not.toContain(high);
});

test("prefer lossless selects explicit PCM over an unknown WAV container in actual playback",async({page})=>{
  const id="dQw4w9WgXcQ",unknown="https://qa.googlevideo.com/unknown-tone.wav",pcm="https://qa.googlevideo.com/pcm-tone.wav";
  const served=[];
  await page.addInitScript(()=>{localStorage.setItem("breezze.v8.data-saver","off");localStorage.setItem("breezze.v1.prefer-lossless","true");});
  await page.route("https://qa.googlevideo.com/*-tone.wav",route=>{
    served.push(route.request().url());return route.fulfill({contentType:"audio/wav",body:ownToneWav()});
  });
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    const payload=path.endsWith("/search")?[{videoId:id,title:"Lossless Tone",artists:[{name:"QA"}]}]:
      path.endsWith("/playback/"+id)?{videoId:id,mode:"ytmusicapi_direct",status:"OK",
        audio:{url:unknown,mimeType:"audio/wav",bitrate:256000},
        audioOptions:[{url:unknown,mimeType:"audio/wav",bitrate:256000},{url:pcm,mimeType:'audio/wav; codecs="1"',bitrate:256000}]}:[];
    return route.fulfill({json:payload});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Lossless Tone");
  await page.getByRole("button",{name:"Play Lossless Tone by QA"}).first().click();
  await expect.poll(()=>page.locator(".player audio").evaluate(el=>el.currentTime)).toBeGreaterThan(.5);
  expect(served[0]).toBe(pcm);expect(served).not.toContain(unknown);
});


test("saved local audio plays with the browser network disconnected",async({page,context})=>{
  await page.setViewportSize({width:375,height:812});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Choose your own audio or video file").setInputFiles({name:"Offline network proof.wav",mimeType:"audio/wav",buffer:ownToneWav()});
  const row=page.locator(".offline-library-row");
  await expect(row).toHaveCount(1);
  await context.setOffline(true);
  try{
    await row.getByRole("button",{name:"Play in Breezze"}).click();
    const audio=page.locator(".breezze-native-surface audio");
    await expect(audio).toHaveAttribute("src",/^blob:/);
    // The library Play action already requests playback. A second toggle
    // based on a transient accessible label can pause a newly started decoder.
    await expect.poll(()=>audio.evaluate(el=>el.readyState)).toBeGreaterThanOrEqual(1);
    await expect(page.locator(".player-status")).toContainText("Playback: playing");
    await expect.poll(()=>audio.evaluate(el=>el.currentTime)).toBeGreaterThan(0.2);
    await expect.poll(()=>audio.evaluate(el=>el.ended),{timeout:10000}).toBe(true);
  }finally{await context.setOffline(false);}
});


test("offline import rejects a license changed after search without fetching audio",async({page})=>{
  const bytes=ownToneWav(),media="https://upload.wikimedia.org/license-change.wav";
  let mediaRequests=0,resolutions=0;
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("https://commons.wikimedia.org/w/api.php?**",route=>{
    const id=new URL(route.request().url()).searchParams.get("pageids");
    if(id)resolutions++;
    return route.fulfill({json:{query:{pages:{19:{title:"File:Changing license.wav",imageinfo:[{
      url:media,mime:"audio/wav",size:bytes.length,extmetadata:{
        Artist:{value:"Fixture Artist"},LicenseUrl:{value:id?"https://creativecommons.org/licenses/by/4.0/":"https://creativecommons.org/publicdomain/zero/1.0/"}
      }}]}}}}});
  });
  await page.route(media,route=>{mediaRequests++;return route.fulfill({body:bytes,contentType:"audio/wav"});});
  await page.setViewportSize({width:375,height:812});
  await page.goto("/");
  await openOfflineLibrary(page);
  await page.getByLabel("Search Wikimedia Commons audio").fill("Changing license");
  await page.getByRole("button",{name:"Search Commons"}).click();
  await page.getByRole("button",{name:"Save offline"}).click();
  await expect(page.getByText("Commons could not complete the request. Try again.")).toBeVisible();
  await expect(page.locator(".offline-library-row")).toHaveCount(0);
  expect(resolutions).toBe(1);
  expect(mediaRequests).toBe(0);
});
