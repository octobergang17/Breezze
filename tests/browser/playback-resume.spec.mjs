import { test, expect } from "@playwright/test";

function tone(){
  const rate=16000,samples=rate*18,wav=Buffer.alloc(44+samples*2);
  wav.write("RIFF");wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(4000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  return wav;
}
test("a real local recording keeps its queue and position, but never autoplays on reopen",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("**/api/ready",route=>route.fulfill({json:{ready:true}}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const nav=page.getByRole("navigation",{name:"Mobile navigation"});
  await nav.getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs").getByRole("button",{name:"Offline files",exact:true}).click();
  for(const name of ["Resume fixture.wav","Queue fixture.wav"])
    await page.getByLabel("Choose your own audio or video file").setInputFiles({name,mimeType:"audio/wav",buffer:tone()});
  await expect(page.locator(".offline-library-row")).toHaveCount(2);
  await page.locator(".offline-library-row").filter({hasText:"Resume fixture"})
    .getByRole("button",{name:"Play in Breezze"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect.poll(()=>audio.evaluate(media=>media.readyState)).toBeGreaterThanOrEqual(1);
  const transport=page.locator(".play-toggle");
  if(await transport.getAttribute("aria-label")==="Play")await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await audio.evaluate(media=>{media.currentTime=7;});
  await expect.poll(()=>audio.evaluate(media=>media.currentTime)).toBeGreaterThan(7);
  await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: paused");
  const saved=await page.evaluate(()=>{
    const key=Object.keys(localStorage).find(k=>k.startsWith("breezze.v1.resume."));
    return key ? JSON.parse(localStorage.getItem(key)) : null;
  });
  expect(saved.track.title).toBe("Resume fixture");
  expect(saved.positionSeconds).toBeGreaterThanOrEqual(7);
  expect(saved.queue.map(track=>track.title)).toContain("Queue fixture");
  expect(JSON.stringify(saved)).not.toContain("blob:");
  await page.reload();
  const cta=page.getByRole("button",{name:/Resume Resume fixture at 0:0[7-9]/});
  await expect(cta).toBeVisible();
  await expect(audio).toHaveCount(0);
  await cta.click();
  await expect.poll(()=>audio.evaluate(media=>media.currentTime)).toBeGreaterThanOrEqual(7);
  await page.getByRole("button",{name:"Show queue"}).click();
  await expect(page.getByRole("dialog",{name:"Now Playing queue"})).toContainText("Queue fixture");
  await page.getByRole("button",{name:"Close queue"}).click();
  if(await transport.getAttribute("aria-label")==="Pause")await transport.click();
  await expect(page.locator(".player-status")).toContainText("Playback: paused");
  await page.getByRole("button",{name:"Minimize Now Playing",exact:true}).first().click();
  await nav.getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs").getByRole("button",{name:"Offline files",exact:true}).click();
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Delete local file Resume fixture"}).click();
  await expect(page.locator(".offline-library-row")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("button",{name:/Resume Resume fixture at/})).toHaveCount(0);

});
