import { test, expect } from "@playwright/test";

/** A short, original silent PCM WAV constructed by the test — no copyrighted
 * music and no network provider calls. Used to test real IndexedDB Blob
 * persistence and the Breezze in-app HTML audio renderer.
 */
function ownSilentWav(){
  const sampleRate=8000,samples=8000;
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
  return buffer;
}
async function openOfflineLibrary(page){
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible())await onboarding.click();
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
    buffer:ownSilentWav(),
  });
  const row=page.locator(".offline-library-row");
  await expect(row).toHaveCount(1);
  await expect(row.getByText("My Original Recording")).toBeVisible();
  // Export reproduces the USER'S imported bytes, not third-party songs.
  const saving=page.waitForEvent("download");
  await row.getByRole("button",{name:"Export local copy of My Original Recording"}).click();
  const download=await saving;
  expect(download.suggestedFilename()).toBe("My Original Recording.wav");

  await page.reload();
  await openOfflineLibrary(page);
  await expect(row).toHaveCount(1);
  await row.getByRole("button",{name:"Play in Breezze"}).click();
  await expect(page.locator(".breezze-native-surface.audio-only")).toBeVisible();
  await expect(page.locator(".breezze-native-surface audio")).toHaveAttribute(
    "src",/^blob:/);
  await expect(page.locator(".media-mode-toolbar"))
    .toContainText("Local file");
  await expect(page.locator(".player-status")).not.toContainText("Public YouTube video");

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
