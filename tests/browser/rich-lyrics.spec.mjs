import {test,expect} from "@playwright/test";
function tone(){
  const rate=8000,samples=rate*8,b=Buffer.alloc(44+samples*2);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  return b;
}
test("Convx rich lyrics follow actual audio and seek backwards",async({page})=>{
  const id="dQw4w9WgXcQ",url="https://qa.googlevideo.com/lyrics-tone.wav";
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    let body=[];
    if(path.endsWith("/search"))body=[{videoId:id,title:"Lyric Tone",artists:[{name:"QA"}]}];
    else if(path.endsWith("/playback/"+id))body={videoId:id,mode:"ytmusicapi_direct",status:"OK",audio:{url,mimeType:"audio/wav",bitrate:128000}};
    else if(path.endsWith("/queue/"+id))body={tracks:[],lyrics:"MPLYtFixture123"};
    else if(path.endsWith("/lyrics/MPLYtFixture123"))body={source:"Original test fixture",lyrics:"[00:00.00]<00:00.00|00:01.00>First <00:01.00|00:03.00>second\n[00:04.00]Next line"};
    return route.fulfill({json:body});
  });
  await page.route(url,route=>route.fulfill({contentType:"audio/wav",body:tone()}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Lyric Tone");
  await page.getByRole("button",{name:"Play Lyric Tone by QA"}).first().click();
  const media=page.locator(".player audio");
  await expect.poll(()=>media.evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
  await page.getByRole("button",{name:"Show lyrics"}).click();
  const line=page.locator('[data-lyric-index="0"]');
  await expect(line).toContainText("First second");
  await media.evaluate(el=>{el.pause();el.currentTime=1.5;});
  await expect(line.locator(".lyric-word").nth(0)).toHaveAttribute("data-word-state","complete");
  await expect(line.locator(".lyric-word").nth(1)).toHaveAttribute("data-word-state","active");
  await media.evaluate(el=>{el.currentTime=0.5;});
  await expect(line.locator(".lyric-word").nth(0)).toHaveAttribute("data-word-state","active");
  await expect(line.locator(".lyric-word").nth(1)).toHaveAttribute("data-word-state","upcoming");
  await expect(page.getByText("Original test fixture",{exact:true})).toBeVisible();
});
