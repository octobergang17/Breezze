import {test,expect} from "@playwright/test";

function fixtureWav(){
  const rate=8000,samples=rate*5,b=Buffer.alloc(44+samples*2);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(1200*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  return b;
}
test("publisher catalog remains playable when YouTube discovery fails",async({page})=>{
  const id="MdzF0rFOC9Y",url="https://publisher.example/fixture.wav";
  const song={videoId:id,title:"Publisher Tone",artists:[{name:"QA"}],resultType:"song"};
  await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin==="http://127.0.0.1:5173"){
      if(!u.pathname.startsWith("/api/"))return route.continue();
      if(u.pathname==="/api/v1/publisher-tracks/search")return route.fulfill({json:{catalog:"publisher-authorized",recordings:[song]}});
      if(u.pathname==="/api/v1/search")return route.fulfill({status:502,json:{error:"Provider unavailable"}});
      if(u.pathname==="/api/v1/playback/"+id)return route.fulfill({json:{videoId:id,mode:"publisher_audio",status:"PUBLISHER_AUTHORIZED",publisherAudio:{url,mimeType:"audio/wav",credit:"QA",sourceUrl:"https://publisher.example/work",licenseUrl:"https://publisher.example/license"}}});
      return route.fulfill({json:[]});
    }
    if(u.href===url)return route.fulfill({contentType:"audio/wav",body:fixtureWav()});
    return route.abort();
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Publisher Tone");
  const region=page.getByRole("region",{name:"Publisher-authorized recordings"});
  await expect(region.getByRole("button",{name:"Play Publisher Tone by QA"})).toBeVisible();
  await expect(page.getByRole("alert").filter({hasText:"YouTube Music:"})).toBeVisible();
  await region.getByRole("button",{name:"Play Publisher Tone by QA"}).click();
  const media=page.locator(".player audio");
  await expect.poll(()=>media.evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
  await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
});
