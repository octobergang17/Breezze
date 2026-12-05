import {test,expect} from "@playwright/test";
function tone(){
  const rate=16000,n=rate*5,w=Buffer.alloc(44+2*n);
  w.write("RIFF");w.writeUInt32LE(w.length-8,4);w.write("WAVEfmt ",8);
  w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);
  w.writeUInt32LE(rate,24);w.writeUInt32LE(rate*2,28);w.writeUInt16LE(2,32);
  w.writeUInt16LE(16,34);w.write("data",36);w.writeUInt32LE(2*n,40);
  for(let i=0;i<n;i++)w.writeInt16LE(Math.round(4000*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  return w;
}
const endpoint=id=>"https://api.audius.co/v1/tracks/"+id+"/stream?app_name=Breezze";
const row=(id,title)=>({id:"audius:"+id,title,artist:"Fixture artist",source:"audius",durationSeconds:5});
test("opt-in external catalog pages and in-app playback survive a primary outage",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  let primaryPlayback=0;
  const media=[];
  await page.route("https://commons.wikimedia.org/**",route=>route.fulfill({status:503,json:{error:"temporary"}}));
  await page.route("https://api.audius.co/v1/tracks/**",route=>{
    media.push(route.request().url());
    return route.fulfill({body:tone(),contentType:"audio/wav"});
  });
  await page.route("**/api/v1/**",route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/external-tracks/search")){
      const number=Number(url.searchParams.get("page"));
      return route.fulfill({json:{page:number,pageSize:12,nextPage:number===1?2:null,
        results:number===1?[row("first","First external song")]:[row("second","Second external song")]}});
    }
    if(url.pathname.includes("/external-tracks/")){
      const id=url.pathname.split("/").pop();
      return route.fulfill({json:{provider:"audius",videoId:"audius:"+id,mode:"public_provider_audio",
        status:"PUBLIC_STREAM_ATTEMPT",streamVerified:false,offlineAuthorized:false,
        audio:{url:endpoint(id),mimeType:"audio/mpeg",bitrate:0}}});
    }
    if(url.pathname.includes("/playback/"))primaryPlayback++;
    if(url.pathname.endsWith("/v1/search"))return route.fulfill({status:503,json:{error:"temporary"}});
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("External song");
  await expect(page.getByRole("button",{name:"Play First external song by Fixture artist"})).toBeVisible();
  await page.getByRole("button",{name:"Load more Audius recordings"}).click();
  await expect(page.getByRole("button",{name:"Play Second external song by Fixture artist"})).toBeVisible();
  await page.getByRole("button",{name:"Play First external song by Fixture artist"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src",endpoint("first"));
  await expect.poll(()=>audio.evaluate(e=>e.currentTime)).toBeGreaterThan(.1);
  await expect(page.locator(".media-mode-toolbar")).toContainText("Audius");
  await expect(page.getByRole("group",{name:"Recording format"})).toHaveCount(0);
  await page.getByRole("button",{name:"Next track"}).click();
  await expect(audio).toHaveAttribute("src",endpoint("second"));
  await expect.poll(()=>audio.evaluate(e=>e.currentTime)).toBeGreaterThan(.1);
  expect(primaryPlayback).toBe(0);
  expect(media).toContain(endpoint("first"));
  expect(media).toContain(endpoint("second"));
});
