import { test, expect } from "@playwright/test";

/** Synthetic, original PCM recording verifies actual HTML audio decoder events. */
function sampleWav() {
  const rate=16000, samples=rate*4;
  const data=Buffer.alloc(44+samples*2);
  data.write("RIFF",0);data.writeUInt32LE(data.length-8,4);
  data.write("WAVEfmt ",8);data.writeUInt32LE(16,16);
  data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);
  data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);
  data.write("data",36);data.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)
    data.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  return data;
}

test("open licensed catalog uses native Archive ID, direct audio and Next",async({page})=>{
  const first="archive:qa-original-one", second="archive:qa-original-two";
  const ids=[first,second];
  const urls=ids.map(id=>"https://archive.org/download/"+id.slice(8)+"/sample.wav");
  let youtubeMediaRequests=0;
  await page.addInitScript(() => {
    localStorage.setItem("breezze.spatialMode", "wide");
    window.breezzeMediaGraphCount = 0;
    const createSource = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function(element) {
      window.breezzeMediaGraphCount++;
      return createSource.call(this, element);
    };
  });
  await page.route("https://www.youtube.com/iframe_api",route=>{
    youtubeMediaRequests++;return route.abort();
  });
  for(const url of urls)
    await page.route(url,route=>route.fulfill({
      body:sampleWav(),contentType:"audio/wav",
    }));
  await page.route("**/api/v1/**",route=>{
    const pathname=new URL(route.request().url()).pathname;
    if(pathname.endsWith("/v1/open-tracks/search"))
      return route.fulfill({json:ids.map((id,i)=>({
        id,source:"internet_archive",
        title:i===0?"Original One":"Original Two",artist:"QA Composer",
      }))});
    if(pathname.includes("/v1/open-tracks/")){
      const id="archive:"+pathname.split("/").pop();
      const index=ids.indexOf(id);
      if(index<0) return route.fulfill({status:404,json:{error:"Not available"}});
      return route.fulfill({json:{videoId:id,mode:"publisher_audio",
        status:"OPEN_LICENSED",streamVerified:false,publisherAudio:{
          url:urls[index],mimeType:"audio/wav",credit:"QA Composer · Internet Archive",
          sourceUrl:"https://archive.org/details/"+id.slice(8),
          licenseUrl:"https://creativecommons.org/licenses/by/4.0",
          sourceProvider:"internet_archive",
        }}});
    }
    if(pathname.includes("/v1/playback/")){
      youtubeMediaRequests++;
      return route.fulfill({status:400,json:{error:"Wrong provider path"}});
    }
    return route.fulfill({json:[]});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByRole("button",{name:"Open music · no login"}).click();
  await page.locator("#music-search").fill("Original");
  await page.getByRole("button",{name:"Play Original One by QA Composer"}).first().click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src",urls[0]);
  await expect(page.locator(".media-mode-toolbar")).toContainText("Internet Archive");
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.15);
  await expect(page.getByRole("group",{name:"Recording format"})).toHaveCount(0);
  await page.getByRole("button",{name:"Next track"}).click();
  await expect(audio).toHaveAttribute("src",urls[1]);
  // Next starts playback asynchronously. Toggling a transient Play label can
  // race the provider's playing event and pause the track we intend to verify.
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.15);
  expect(youtubeMediaRequests).toBe(0);
  expect(await page.evaluate(() => window.breezzeMediaGraphCount)).toBe(0);
});
