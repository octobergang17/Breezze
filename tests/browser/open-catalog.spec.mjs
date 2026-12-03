import { test, expect } from "@playwright/test";

/** Synthetic, original PCM recording verifies actual HTML audio decoder events. */
function sampleWav(seconds=4) {
  const rate=16000, samples=rate*seconds;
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
  const firstRow=page.locator(".track-row").filter({hasText:"Original One"}).first();
  await expect(firstRow.locator(".track-availability")).toHaveCount(0);
  await page.getByRole("button",{name:"Check audio for Original One"}).click();
  await expect(firstRow.locator(".track-availability")).toHaveText("Audio source found");
  await expect(page.locator("audio")).toHaveCount(0);
  await page.getByRole("button",{name:"Play Original One by QA Composer"}).first().click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src",urls[0]);
  await expect(page.locator(".media-mode-toolbar")).toContainText("Internet Archive");
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.15);
  await expect(firstRow.locator(".track-availability")).toHaveText("Audio available");
  await expect(page.getByRole("group",{name:"Recording format"})).toHaveCount(0);
  await page.getByRole("button",{name:"Next track"}).click();
  await expect(audio).toHaveAttribute("src",urls[1]);
  // Next starts playback asynchronously. Toggling a transient Play label can
  // race the provider's playing event and pause the track we intend to verify.
  await expect(page.locator(".player-status")).toContainText("Playback: playing");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.15);
  const secondRow=page.locator(".track-row").filter({hasText:"Original Two"}).first();
  await expect(secondRow.locator(".track-availability")).toHaveText("Full audio", {timeout:10000});
  await expect(firstRow.locator(".track-availability")).toHaveText("Audio available");
  expect(youtubeMediaRequests).toBe(0);
  expect(await page.evaluate(() => window.breezzeMediaGraphCount)).toBe(0);
});

test("AutoMix overlaps two real audio elements and pausing stops both",async({page})=>{
  const tracks=["one","two"].map((title,i)=>({id:"archive:mix-"+title,title,artist:"Artist "+i,artwork:null}));
  await page.addInitScript(tracks=>{
    localStorage.setItem("breezze.v8.local-accounts",JSON.stringify({version:2,activeId:"fixture",
      profiles:[{id:"fixture",name:"Listener",onboarded:true,savedTracks:tracks,
        playlists:[{id:"mix-list",name:"Evening",createdAt:1,trackIds:tracks.map(t=>t.id)}]}]}));
    window.mixElements=[];
    document.addEventListener("playing",event=>{
      if(event.target instanceof HTMLAudioElement && !window.mixElements.includes(event.target))
        window.mixElements.push(event.target);
    },true);
  },tracks);
  await page.route("**/api/v1/**",route=>{
    const id=new URL(route.request().url()).pathname.split("/").pop();
    if(!id?.startsWith("mix-"))return route.fulfill({json:[]});
    return route.fulfill({json:{videoId:"archive:"+id,mode:"publisher_audio",publisherAudio:{
      url:"https://archive.org/download/"+id+"/sample.wav",mimeType:"audio/wav",credit:"QA",
      licenseUrl:"https://creativecommons.org/licenses/by/4.0",sourceUrl:"https://archive.org/details/"+id,sourceProvider:"internet_archive"}}});
  });
  await page.route("https://archive.org/download/**",route=>route.fulfill({body:sampleWav(10),contentType:"audio/wav"}));
  await page.goto("/");
  await page.locator(".home-playlist-card").filter({hasText:"Evening"}).click();
  await page.getByRole("button",{name:"Play AutoMix",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.mixElements.length)).toBe(1);
  await expect.poll(()=>page.evaluate(()=>window.mixElements.length===2 &&
    window.mixElements.every(e=>!e.paused && e.currentTime>0 && e.volume>0 && e.volume<1)),{timeout:18000}).toBe(true);
  await page.locator(".play-toggle").click();
  await expect.poll(()=>page.evaluate(()=>window.mixElements.every(e=>e.paused))).toBe(true);
});

test("pasted Archive item opens its licensed audio by exact ID and doesn't fetch unknown hosts",async({page})=>{
  const id="archive:linked-fixture", url="https://archive.org/download/linked-fixture/sample.wav";
  let arbitrary=0, resolve=0;
  const searchQueries=[];
  await page.setViewportSize({width:390,height:844});
  await page.route("https://example.org/**",route=>{arbitrary++;return route.abort();});
  await page.route(url,route=>route.fulfill({body:sampleWav(),contentType:"audio/wav"}));
  await page.route("**/api/v1/**",route=>{
    const requestUrl=new URL(route.request().url());
    const path=requestUrl.pathname;
    if(path.endsWith("/search"))searchQueries.push(requestUrl.searchParams.get("q")||"");
    if(path.endsWith("/open-tracks/linked-fixture")){
      resolve++;
      return route.fulfill({json:{videoId:id,mode:"publisher_audio",status:"OPEN_LICENSED",
        recording:{title:"Linked original",artist:"Fixture archive uploader"},publisherAudio:{
          url,mimeType:"audio/wav",credit:"Fixture archive uploader · Internet Archive",
          sourceUrl:"https://archive.org/details/linked-fixture",
          licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sourceProvider:"internet_archive",
        }}});
    }
    return route.fulfill({json:[]});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  const input=page.getByLabel("Search music",{exact:true});
  await input.fill("https://example.org/try.mp3");
  await expect(page.getByText("This link isn’t supported.",{exact:false})).toBeVisible();
  await input.fill("https://archive.org/details/linked-fixture");
  await page.getByRole("button",{name:"Play linked audio in Breezze"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect(audio).toHaveAttribute("src",url);
  await expect.poll(()=>audio.evaluate(e=>e.currentTime)).toBeGreaterThan(0.1);
  await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
  await expect(page.getByText("Linked original",{exact:true}).filter({visible:true}).first()).toBeVisible();
  expect({arbitrary,resolve}).toEqual({arbitrary:0,resolve:1});
  // Playback may seed artist discovery; pasted URLs must not become search terms.
  expect(searchQueries.filter(q=>/https?:|linked-fixture|example[.]org/i.test(q))).toEqual([]);
});
