import { test, expect } from "@playwright/test";

/** Original browser-generated WebM frames; no YouTube video, network stream
 * extraction or third-party media is downloaded during this test.
 */
async function ownWebM(page){
  const bytes=await page.evaluate(async()=>{
    const canvas=document.createElement("canvas");
    canvas.width=192;canvas.height=108;
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("No canvas output available");
    if(!window.MediaRecorder || !MediaRecorder.isTypeSupported("video/webm;codecs=vp8"))
      throw new Error("Browser cannot encode local VP8 WebM test");
    const frames=canvas.captureStream(12);
    const recorder=new MediaRecorder(frames,{
      mimeType:"video/webm;codecs=vp8",videoBitsPerSecond:120_000,
    });
    const parts=[];
    recorder.ondataavailable=event=>{
      if(event.data.size)parts.push(event.data);
    };
    const completed=new Promise((resolve,reject)=>{
      recorder.onstop=resolve;recorder.onerror=reject;
    });
    let frame=0;
    const draw=()=>{
      ctx.fillStyle=frame%2===0?"#ffffff":"#333333";
      ctx.fillRect(0,0,192,108);
      ctx.fillStyle="#000000";
      ctx.fillRect(frame%150,36,32,32);
      frame++;
    };
    draw();
    recorder.start(100);
    const interval=setInterval(draw,80);
    await new Promise(resolve=>setTimeout(resolve,1800));
    clearInterval(interval);
    recorder.stop();
    await completed;
    frames.getTracks().forEach(track=>track.stop());
    const blob=new Blob(parts,{type:"video/webm"});
    if(blob.size<200)throw new Error("Synthetic WebM was empty");
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return Buffer.from(bytes);
}

test("original locally generated video decodes, visibly plays and completes in Breezze",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({
    status:200,contentType:"application/json",body:"[]",
  }));
  await page.goto("/");
  const data=await ownWebM(page);
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible())await onboarding.click();
  await page.getByRole("navigation",{name:"Mobile navigation"})
    .getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs")
    .getByRole("button",{name:"Offline files",exact:true}).click();
  await page.getByLabel("Choose your own audio or video file").setInputFiles({
    name:"My Original Moving Image.webm",mimeType:"video/webm",buffer:data,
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
