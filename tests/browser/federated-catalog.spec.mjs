import {test,expect} from "@playwright/test";
function tone(){
  const rate=16000,n=rate*4,w=Buffer.alloc(44+2*n);
  w.write("RIFF");w.writeUInt32LE(w.length-8,4);w.write("WAVEfmt ",8);
  w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);
  w.writeUInt32LE(rate,24);w.writeUInt32LE(rate*2,28);w.writeUInt16LE(2,32);
  w.writeUInt16LE(16,34);w.write("data",36);w.writeUInt32LE(2*n,40);
  for(let i=0;i<n;i++)w.writeInt16LE(Math.round(5000*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  return w;
}
test("default cross-catalog search doesn't wait for YouTube to play an open recording",async({page})=>{
  const id="archive:open-fixture", url="https://archive.org/download/open-fixture/sample.wav";
  let allow; const held=new Promise(resolve=>{allow=resolve;});
  let ytMedia=0;
  await page.setViewportSize({width:390,height:844});
  await page.route("https://commons.wikimedia.org/**",route=>route.fulfill({status:503,json:{error:"temporary"}}));
  await page.route(url,route=>route.fulfill({body:tone(),contentType:"audio/wav"}));
  await page.route("https://www.youtube.com/iframe_api",route=>{ytMedia++;return route.abort();});
  await page.route("**/api/v1/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/v1/open-tracks/search"))return route.fulfill({json:{
      page:1,pageSize:12,nextPage:null,results:[{id,title:"Open fixture",artist:"Fixture artist",source:"internet_archive"}],
    }});
    if(path.endsWith("/v1/open-tracks/open-fixture"))return route.fulfill({json:{videoId:id,mode:"publisher_audio",
      publisherAudio:{url,mimeType:"audio/wav",credit:"Fixture artist · Internet Archive",
        sourceUrl:"https://archive.org/details/open-fixture",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sourceProvider:"internet_archive"}}});
    if(path.endsWith("/v1/search"))await held;
    if(path.includes("/v1/playback/"))ytMedia++;
    try {await route.fulfill({json:[]});}catch{/* page can leave a held request */}
  });
  try {
    await page.goto("/");
    await page.getByRole("button",{name:"Explore everything"}).click();
    await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
    await expect(page.getByRole("button",{name:"All sources"})).toHaveAttribute("aria-pressed","true");
    await page.getByLabel("Search music",{exact:true}).fill("Open fixture");
    const section=page.getByRole("region",{name:"Catalog availability"});
    await expect(section.getByText(/Commons.*couldn’t be reached/)).toBeVisible();
    await expect(page.getByText("Searching YouTube Music…",{exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Songs · All sources"})).toBeVisible();
    await page.getByRole("button",{name:"Play Open fixture by Fixture artist"}).click();
    const audio=page.locator(".breezze-native-surface audio");
    await expect(audio).toHaveAttribute("src",url);
    await expect.poll(()=>audio.evaluate(e=>e.currentTime)).toBeGreaterThan(0.1);
    await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
    expect(ytMedia).toBe(0);
  }finally{allow();}
});

test("Breezze plays the same recording from an authorized mirror after the primary fails",async({page})=>{
  const id="abcdefghijk";
  const primary="https://publisher.example.org/recording.wav";
  const mirror="https://mirror.example.org/recording.wav";
  const track={videoId:id,title:"Same recording",artists:[{name:"Fixture artist"}],duration:"0:04"};
  const grants={mimeType:"audio/wav",licenseUrl:"https://creativecommons.org/licenses/by/4.0/"};
  const attempts=[];
  let resolutions=0;
  await page.setViewportSize({width:390,height:844});
  await page.route("https://commons.wikimedia.org/**",route=>route.fulfill({json:{}}));
  await page.route(primary,route=>{attempts.push(primary);return route.fulfill({status:503});});
  await page.route(mirror,route=>{
    attempts.push(mirror);return route.fulfill({body:tone(),contentType:"audio/wav"});
  });
  await page.route("**/api/v1/**",route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/v1/search"))
      return route.fulfill({json:{page:1,pageSize:12,nextPage:null,results:[track]}});
    if(url.pathname.endsWith("/v1/playback/"+id)){
      resolutions++;
      return route.fulfill({json:{
        videoId:id,mode:"publisher_audio",status:"PUBLISHER_AUTHORIZED",streamVerified:false,
        publisherAudio:{...grants,url:primary,credit:"Primary publisher",sourceUrl:"https://publisher.example.org/work"},
        publisherAudioOptions:[{...grants,url:mirror,credit:"Independent mirror",sourceUrl:"https://mirror.example.org/work"}],
      }});
    }
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill(track.title);
  await page.getByRole("button",{name:"Play Same recording by Fixture artist"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src",mirror);
  await expect.poll(()=>audio.evaluate(e=>e.currentTime)).toBeGreaterThan(0.1);
  await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
  expect(attempts[0]).toBe(primary);
  expect(attempts).toContain(mirror);
  expect(resolutions).toBe(1);
});


test("Archive pages remain available during a primary outage and preserve previous results",async({page})=>{
  const calls=[];
  await page.setViewportSize({width:390,height:844});
  await page.route("https://commons.wikimedia.org/**",route=>route.fulfill({status:503,json:{error:"temporary"}}));
  await page.route("**/api/v1/**",route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/v1/open-tracks/search")){
      const number=Number(url.searchParams.get("page"));
      calls.push(number);
      const row=(id,title)=>({id:"archive:"+id,title,artist:"Fixture artist",source:"internet_archive"});
      if(number===1)return route.fulfill({json:{page:1,pageSize:12,nextPage:2,results:[row("first","First open song")]}});
      if(calls.filter(n=>n===2).length===1)return route.fulfill({status:503,json:{error:"temporary"}});
      return route.fulfill({json:{page:2,pageSize:12,nextPage:null,results:[row("first","First open song"),row("second","Second open song")]}});
    }
    if(url.pathname.endsWith("/v1/search"))return route.fulfill({status:503,json:{error:"temporary"}});
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("Open song");
  await expect(page.getByRole("button",{name:"Play First open song by Fixture artist"})).toBeVisible();
  await page.getByRole("button",{name:"Load more open recordings"}).click();
  await expect(page.getByRole("button",{name:"Retry open recordings page"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play First open song by Fixture artist"})).toBeVisible();
  await page.getByRole("button",{name:"Retry open recordings page"}).click();
  await expect(page.getByRole("button",{name:"Play Second open song by Fixture artist"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play First open song by Fixture artist"})).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Load more open recordings"})).toHaveCount(0);
  expect(calls).toEqual([1,2,2]);
});


test("Commons pages and failed license branches retry independently during a primary outage",async({page})=>{
  const calls=[];
  const cc0="Q6938433",by="Q20007257";
  const file=(id,title,license)=>({title:"File:"+title,imageinfo:[{url:"https://upload.wikimedia.org/example/"+id+".ogg",mime:"audio/ogg",mediatype:"AUDIO",size:123456,extmetadata:{LicenseUrl:{value:license},Artist:{value:"Fixture artist"}}}]});
  await page.setViewportSize({width:390,height:844});
  await page.route("https://commons.wikimedia.org/**",route=>{
    const params=new URL(route.request().url()).searchParams;
    const category=params.get("gsrsearch")?.split("=").at(-1);
    const offset=params.get("gsroffset");
    calls.push([category,offset]);
    if(category===by&&calls.filter(([c])=>c===by).length===1)return route.fulfill({status:503});
    if(category===by)return route.fulfill({json:{query:{pages:{"103":file(103,"BY recording","https://creativecommons.org/licenses/by/4.0/")}}}});
    if(offset)return route.fulfill({json:{query:{pages:{"102":file(102,"Second Commons","https://creativecommons.org/publicdomain/zero/1.0/")}}}});
    return route.fulfill({json:{continue:{gsroffset:25,continue:"-||"},query:{pages:{"101":file(101,"First Commons","https://creativecommons.org/publicdomain/zero/1.0/")}}}});
  });
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/v1/search"))return route.fulfill({status:503});
    if(path.endsWith("/v1/open-tracks/search"))return route.fulfill({json:{page:1,pageSize:12,nextPage:null,results:[]}});
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("recording");
  await expect(page.getByRole("button",{name:"Play First Commons by Fixture artist"})).toBeVisible();
  await page.getByRole("button",{name:"Retry Commons recordings page"}).click();
  await expect(page.getByRole("button",{name:"Play Second Commons by Fixture artist"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play BY recording by Fixture artist"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play First Commons by Fixture artist"})).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Load more Commons recordings"})).toHaveCount(0);
  expect(calls.filter(([c])=>c===cc0).map(([,o])=>o)).toEqual([null,"25"]);
  expect(calls.filter(([c])=>c===by).map(([,o])=>o)).toEqual([null,null]);
});
