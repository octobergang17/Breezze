import { test, expect } from "@playwright/test";

// Original PCM tone; actual HTML media player, no third-party stream.
function toneWav() {
  const rate=16000, samples=rate*4;
  const bytes=Buffer.alloc(44+samples*2);
  bytes.write("RIFF",0);
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write("WAVEfmt ",8);
  bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(rate,24);
  bytes.writeUInt32LE(rate*2,28);
  bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);
  bytes.write("data",36);
  bytes.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++) bytes.writeInt16LE(Math.round(5000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  return bytes;
}

test("real local player start updates anonymous stats only until reload", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("**/api/ready",route=>route.fulfill({json:{ready:true}}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const settings=page.getByRole("button",{name:"Open profile and settings"});
  const diagnostics=page.getByRole("region",{name:"Playback diagnostics"});
  await settings.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Diagnostics",exact:true}).click();
  await expect(diagnostics).toContainText("No playback measurements yet.");

  await page.getByRole("navigation",{name:"Mobile navigation"})
    .getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs")
    .getByRole("button",{name:"Offline files",exact:true}).click();
  const title="Private Diagnostic Fixture";
  await page.getByLabel("Choose your own audio or video file").setInputFiles({
    name:title+".wav", mimeType:"audio/wav", buffer:toneWav(),
  });
  await page.locator(".offline-library-row").getByRole("button",{name:"Play in Breezze"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.05);
  await page.getByRole("button",{name:"Minimize Now Playing",exact:true}).first().click();
  await settings.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Diagnostics",exact:true}).click();

  const stats=diagnostics.getByRole("list",{name:"Playback statistics by source"});
  await expect(stats).toContainText("Device file");
  await expect(stats).toContainText("Player starts: 1");
  await expect(stats).toContainText(/Tap to start average: \d+ ms \(1 starts\)/);
  await expect(diagnostics).toContainText("Runtime: web.");
  await expect(diagnostics).not.toContainText(title);
  await expect(diagnostics).not.toContainText("blob:");

  await page.reload();
  await settings.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Diagnostics",exact:true}).click();
  await expect(diagnostics).toContainText("No playback measurements yet.");
  await expect(stats).toHaveCount(0);
});
