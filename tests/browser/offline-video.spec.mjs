import { test, expect } from "@playwright/test";

import { readFile } from "node:fs/promises";

// Original 2.5-second moving test patterns, encoded from the same frames.
// Decoding a user's file must also work on browsers without a video encoder.
test("original locally generated video decodes, visibly plays and completes in Breezze",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({
    status:200,contentType:"application/json",body:"[]",
  }));
  await page.goto("/");
  const mp4=await page.evaluate(()=>!!document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'));
  const extension=mp4?"mp4":"webm";
  const data=await readFile(new URL("../fixtures/moving-pattern."+extension,import.meta.url));
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("navigation",{name:"Mobile navigation"})
    .getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs")
    .getByRole("button",{name:"Offline files",exact:true}).click();
  await page.getByLabel("Choose your own audio or video file").setInputFiles({
    name:"My Original Moving Image."+extension,mimeType:"video/"+extension,buffer:data,
  });
  const row=page.locator(".offline-library-row");
  await expect(row).toHaveCount(1);
  await row.getByRole("button",{name:"Play in Breezze"}).click();
  const video=page.locator(".breezze-native-surface.video-mode video");
  await expect(video).toBeVisible();
  await expect(video).toHaveAttribute("src",/^blob:/);
  await expect.poll(()=>video.evaluate(element=>element.readyState)).toBeGreaterThanOrEqual(1);
  expect(await video.evaluate(element=>element.duration)).toBeGreaterThan(1);
  const transport=page.locator(".play-toggle");
  if(await transport.getAttribute("aria-label")!=="Pause")await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>video.evaluate(element=>element.currentTime)).toBeGreaterThan(0.1);
  await expect(page.locator(".player-status")).toContainText("Playback: ended",{timeout:6000});
  expect(await video.evaluate(element=>element.ended)).toBe(true);
});

test("pasted licensed Archive video plays the source file without a YouTube request",async({page})=>{
  const id="archive:licensed-video-fixture";
  let youtube=0, calls=0;
  await page.setViewportSize({width:390,height:844});
  await page.route("https://www.youtube.com/iframe_api",route=>{youtube++;return route.abort();});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  const mp4=await page.evaluate(()=>!!document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'));
  const extension=mp4?"mp4":"webm", mime="video/"+extension;
  const url="https://archive.org/download/licensed-video-fixture/clip."+extension;
  const data=await readFile(new URL("../fixtures/moving-pattern."+extension,import.meta.url));
  await page.route(url,route=>route.fulfill({body:data,contentType:mime}));
  await page.route("**/api/v1/open-tracks/licensed-video-fixture?*",route=>{
    calls++;
    expect(new URL(route.request().url()).searchParams.get("kind")).toBe("video");
    return route.fulfill({json:{videoId:id,mode:"publisher_video",status:"OPEN_LICENSED",
      recording:{title:"Linked video fixture",artist:"Archive contributor"},
      publisherVideo:{url,mimeType:mime,credit:"Archive contributor · Internet Archive",
        sourceUrl:"https://archive.org/details/licensed-video-fixture",
        licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sourceProvider:"internet_archive"}}});
  });
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("https://archive.org/details/licensed-video-fixture");
  await page.getByRole("button",{name:"Play linked video in Breezze"}).click();
  const video=page.locator(".breezze-native-surface.video-mode video");
  await expect(video).toHaveAttribute("src",url);
  await expect.poll(()=>video.evaluate(x=>x.currentTime)).toBeGreaterThan(0.1);
  await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
  expect({calls,youtube}).toEqual({calls:1,youtube:0});
});
