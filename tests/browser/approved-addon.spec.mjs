import {test,expect} from "@playwright/test";
for (const scenario of ["play","preview","refresh"]) test({play:"configured BitChord-compatible source fetches a song and plays inside Breezze",preview:"add-on preview cannot masquerade as a full recording",refresh:"add-on network failure refreshes exact ID once and resumes audio"}[scenario],async({page})=>{
  const mismatch=scenario==="preview",refresh=scenario==="refresh";
  const id="addon:fixture:catalog:42",url="https://media.example/tone.wav";
  const refreshedUrl="https://media.example/refreshed.wav";
  const samples=8000*(refresh?20:5),b=Buffer.alloc(44+2*samples);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(1500*Math.sin(2*Math.PI*440*i/8000)),44+i*2);
  const calls=[];
  await page.addInitScript(()=>{
    window.refreshStarts=[];
    document.addEventListener("playing",event=>{
      if(event.target instanceof HTMLAudioElement&&event.target.currentSrc.includes("/refreshed.wav"))
        window.refreshStarts.push(event.target.currentTime);
    },true);
  });
  await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin==="http://127.0.0.1:5173"){
      if(!u.pathname.startsWith("/api/"))return route.continue();
      if(u.pathname==="/api/v1/catalog-status")return route.fulfill({json:{addonConfigured:true}});
      if(u.pathname==="/api/v1/external-tracks/search")return route.fulfill({json:{page:1,pageSize:24,nextPage:null,results:[{id,source:"addon",title:"Addon Tone",artist:"QA",duration:mismatch?"3:30":refresh?"0:20":"0:05"}]}});
      if(u.pathname==="/api/v1/external-tracks/"+id){
        calls.push(u.pathname);
        return route.fulfill({json:{provider:"addon",videoId:id,mode:"publisher_audio",status:"APPROVED_ADDON_STREAM_ATTEMPT",publisherAudio:{url:refresh&&calls.length>1?refreshedUrl:url,mimeType:"audio/wav",credit:"QA",sourceUrl:"https://media.example/work",licenseUrl:"https://media.example/rights"}}});
      }
      if(u.pathname.startsWith("/api/v1/playback/"))calls.push(u.pathname);
      if(u.pathname==="/api/v1/search")return route.fulfill({status:502,json:{error:"Primary unavailable"}});
      return route.fulfill({json:[]});
    }
    if(u.href===url||u.href===refreshedUrl){
      const range=/^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range??"");
      if(range){
        const start=Number(range[1]),end=Math.min(b.length-1,range[2]?Number(range[2]):b.length-1);
        if(start>end)return route.fulfill({status:416,headers:{"Content-Range":"bytes */"+b.length}});
        return route.fulfill({status:206,contentType:"audio/wav",headers:{"Accept-Ranges":"bytes","Content-Range":`bytes ${start}-${end}/${b.length}`},body:b.subarray(start,end+1)});
      }
      return route.fulfill({contentType:"audio/wav",headers:{"Accept-Ranges":"bytes"},body:b});
    }
    return route.abort();
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Addon Tone");
  await expect(page.getByRole("button",{name:"Connected music source",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Play Addon Tone by QA"}).first().click();
  if(mismatch){
    await expect(page.getByText("Playback: error",{exact:false})).toBeVisible();
    await expect(page.getByRole("region",{name:"In-app playback recovery"}).getByText("This source returned a recording with an unexpected duration.",{exact:false})).toBeVisible();
    expect(calls).toEqual(["/api/v1/external-tracks/"+id]);
    return;
  }
  await expect.poll(()=>page.locator(".player audio").evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
  expect(calls).toEqual(["/api/v1/external-tracks/"+id]);
  await expect(page.getByRole("link",{name:"Recording license"})).toBeVisible();
  if(refresh){
    const audio=page.locator(".player audio");
    await expect.poll(()=>audio.evaluate(el=>el.currentTime)).toBeGreaterThan(2);
    // Inject only the browser MediaError boundary after real fixture decoding.
    // The player must request a fresh exact-ID descriptor and decode it.
    const networkError=()=>audio.evaluate(el=>{
      Object.defineProperty(el,"error",{configurable:true,value:{code:2}});
      el.dispatchEvent(new Event("error"));
    });
    const failedAt=await audio.evaluate(el=>el.currentTime);
    await networkError();
    await expect.poll(()=>calls.length).toBe(2);
    await expect.poll(()=>audio.evaluate(el=>el.currentSrc)).toBe(refreshedUrl);
    // The refreshed element must seek to the previous position before playback,
    // not simply play from zero until this assertion becomes true.
    await expect.poll(()=>page.evaluate(()=>window.refreshStarts.length)).toBeGreaterThan(0);
    const firstStart=await page.evaluate(()=>window.refreshStarts[0]);
    expect(firstStart).toBeGreaterThanOrEqual(failedAt-0.25);
    await expect.poll(()=>audio.evaluate(el=>el.paused)).toBe(false);
    expect(calls).toEqual(["/api/v1/external-tracks/"+id,"/api/v1/external-tracks/"+id]);
    await networkError();
    await expect(page.getByText("Playback: error",{exact:false})).toBeVisible();
    expect(calls).toHaveLength(2);
  }
});
