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


test("open catalogs can page independently of a failed primary catalog",async({page})=>{
  const archivePages=[],commonsOffsets=[];
  const archive=(id,title)=>({id:"archive:"+id,title,artist:"Archive artist",source:"internet_archive"});
  const commons=(id,title)=>({title:"File:"+title,imageinfo:[{url:"https://upload.wikimedia.org/example/"+id+".ogg",mime:"audio/ogg",mediatype:"AUDIO",size:123456,extmetadata:{LicenseUrl:{value:"https://creativecommons.org/publicdomain/zero/1.0/"},Artist:{value:"Commons artist"}}}]});
  await page.setViewportSize({width:390,height:844});
  await page.route("https://commons.wikimedia.org/**",route=>{
    const offset=new URL(route.request().url()).searchParams.get("gsroffset");
    commonsOffsets.push(offset);
    return route.fulfill({json:offset?{query:{pages:{"102":commons(102,"Second Commons")}}}:
      {continue:{gsroffset:50,continue:"-||"},query:{pages:{"101":commons(101,"First Commons")}}}});
  });
  await page.route("**/api/v1/**",route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/v1/open-tracks/search")){
      const n=Number(url.searchParams.get("page"));
      archivePages.push(n);
      return route.fulfill({json:{page:n,pageSize:12,nextPage:n===1?2:null,
        results:n===1?[archive("one","First Archive")]:[archive("one","First Archive"),archive("two","Second Archive")]}});
    }
    if(url.pathname.endsWith("/v1/search"))return route.fulfill({status:503,json:{error:"Primary unavailable"}});
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByLabel("Search music",{exact:true}).fill("recording");
  await expect(page.getByRole("button",{name:"Play First Archive by Archive artist"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play First Commons by Commons artist"})).toBeVisible();
  await page.getByRole("button",{name:"Load more Internet Archive results"}).click();
  await expect(page.getByRole("button",{name:"Play Second Archive by Archive artist"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Play First Archive by Archive artist"})).toHaveCount(1);
  await page.getByRole("button",{name:"Load more Wikimedia Commons · CC0 results"}).click();
  await expect(page.getByRole("button",{name:"Play Second Commons by Commons artist"})).toBeVisible();
  expect(archivePages).toEqual([1,2]);
  expect(commonsOffsets).toEqual([null,"50"]);
});
