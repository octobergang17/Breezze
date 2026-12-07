import {test,expect} from "@playwright/test";

test("saved speed changes the actual audio decoder without remounting the track",async({page})=>{
  const id="dQw4w9WgXcQ",url="https://qa.googlevideo.com/speed-tone.wav";
  const rate=8000,samples=rate*25,b=Buffer.alloc(44+samples*2);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(1500*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  await page.route(url,route=>route.fulfill({contentType:"audio/wav",body:b}));
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    const payload=path.endsWith("/search")?[{videoId:id,title:"Speed Tone",artists:[{name:"QA"}]}]:
      path.endsWith("/playback/"+id)?{videoId:id,mode:"ytmusicapi_direct",status:"OK",audio:{url,mimeType:"audio/wav",bitrate:128000}}:[];
    return route.fulfill({json:payload});
  });
  await page.setViewportSize({width:1024,height:850});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("navigation",{name:"Primary"}).getByRole("button",{name:"Search",exact:true}).click();
  await page.locator("#music-search").fill("Speed Tone");
  await page.getByRole("button",{name:"Play Speed Tone by QA"}).first().click();
  const audio=page.locator(".player audio");
  await expect.poll(()=>audio.evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
  await audio.evaluate(el=>{el.dataset.speedTest="original";});
  const player=page.getByRole("dialog",{name:"Breezze in-app Now Playing"});
  if(await player.isVisible())await page.getByRole("button",{name:"Minimize player"}).click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Playback & appearance",exact:true}).click();
  const speed=page.getByRole("combobox",{name:"Audio playback speed"});
  await speed.selectOption("1.5");
  await expect.poll(()=>audio.evaluate(el=>el.playbackRate)).toBe(1.5);
  await expect(audio).toHaveAttribute("data-speed-test","original");
  expect(await audio.evaluate(el=>el.preservesPitch)).toBe(true);
  await speed.selectOption("0.5");
  await expect.poll(()=>audio.evaluate(el=>el.playbackRate)).toBe(0.5);
  await speed.selectOption("1");
  await expect.poll(()=>audio.evaluate(el=>el.playbackRate)).toBe(1);
});
