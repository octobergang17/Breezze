import {test,expect} from "@playwright/test";
for (const mismatch of [false,true]) test(mismatch ? "add-on preview cannot masquerade as a full recording" : "configured BitChord-compatible source fetches a song and plays inside Breezze",async({page})=>{
  const id="addon:fixture:catalog:42",url="https://media.example/tone.wav";
  const samples=8000*5,b=Buffer.alloc(44+2*samples);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(1500*Math.sin(2*Math.PI*440*i/8000)),44+i*2);
  const calls=[];
  await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin==="http://127.0.0.1:5173"){
      if(!u.pathname.startsWith("/api/"))return route.continue();
      if(u.pathname==="/api/v1/catalog-status")return route.fulfill({json:{addonConfigured:true}});
      if(u.pathname==="/api/v1/external-tracks/search")return route.fulfill({json:{page:1,pageSize:24,nextPage:null,results:[{id,source:"addon",title:"Addon Tone",artist:"QA",duration:mismatch?"3:30":"0:05"}]}});
      if(u.pathname==="/api/v1/external-tracks/"+id){
        calls.push(u.pathname);
        return route.fulfill({json:{provider:"addon",videoId:id,mode:"publisher_audio",status:"APPROVED_ADDON_STREAM_ATTEMPT",publisherAudio:{url,mimeType:"audio/wav",credit:"QA",sourceUrl:"https://media.example/work",licenseUrl:"https://media.example/rights"}}});
      }
      if(u.pathname.startsWith("/api/v1/playback/"))calls.push(u.pathname);
      if(u.pathname==="/api/v1/search")return route.fulfill({status:502,json:{error:"Primary unavailable"}});
      return route.fulfill({json:[]});
    }
    if(u.href===url)return route.fulfill({contentType:"audio/wav",body:b});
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
});
