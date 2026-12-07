import {test,expect} from "@playwright/test";

test("private mounted audio opens, decodes, plays and closes without a library import",async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin==="http://127.0.0.1:5173"){
      if(url.pathname.startsWith("/api/"))return route.fulfill({json:{}});
      return route.continue();
    }
    return route.abort();
  });
  await page.addInitScript(()=>{
    const sampleRate=8000,seconds=5,samples=sampleRate*seconds;
    const buffer=new ArrayBuffer(44+samples*2),view=new DataView(buffer);
    function ascii(offset,value){for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));}
    ascii(0,"RIFF");view.setUint32(4,buffer.byteLength-8,true);ascii(8,"WAVE");
    ascii(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);
    view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);
    view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    ascii(36,"data");view.setUint32(40,samples*2,true);
    for(let i=0;i<samples;i++)view.setInt16(44+i*2,Math.round(2000*Math.sin(2*Math.PI*440*i/sampleRate)),true);
    const file=new File([buffer],"Tone.wav",{type:"audio/wav"});
    const second=new File([buffer],"Track Two.wav",{type:"audio/wav"});
    const handle={kind:"file",name:file.name,getFile:async()=>file};
    const secondHandle={kind:"file",name:second.name,getFile:async()=>second};
    const directory={kind:"directory",name:"Fixture",
      async *entries(){yield [file.name,handle];yield [second.name,secondHandle];},
      async getDirectoryHandle(){throw new Error("No child folder");},
      async getFileHandle(name){if(name===file.name)return handle;if(name===second.name)return secondHandle;throw new Error("Missing");}
    };
    Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:async()=>directory});
  });
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible())await onboarding.click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("button",{name:"Network",exact:true}).click();
  await page.getByRole("button",{name:"Choose mounted network folder"}).click();
  await page.getByRole("button",{name:"Open Tone in network player"}).click();
  const audio=page.locator('audio[aria-label="Network audio: Tone"]');
  await expect(audio).toBeVisible();
  await expect.poll(()=>audio.evaluate(element=>element.readyState)).toBeGreaterThanOrEqual(2);
  await audio.evaluate(element=>element.play());
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.1);
  const url=await audio.getAttribute("src");
  expect(url).toMatch(/^blob:/);
  await expect(page.getByRole("button",{name:"Previous network track"})).toBeDisabled();
  await page.getByRole("button",{name:"Next network track"}).click();
  const secondAudio=page.locator('audio[aria-label="Network audio: Track Two"]');
  await expect(secondAudio).toBeVisible();
  await expect(page.getByRole("button",{name:"Next network track"})).toBeDisabled();
  await expect(audio).toHaveCount(0);
  expect(await page.evaluate(async value=>{try{await fetch(value);return false;}catch{return true;}},url)).toBe(true);
  const secondUrl=await secondAudio.getAttribute("src");
  await page.getByRole("button",{name:"All settings"}).click();
  await expect(secondAudio).toHaveCount(0);
  expect(await page.evaluate(async value=>{try{await fetch(value);return false;}catch{return true;}},secondUrl)).toBe(true);
  await expect(audio).toHaveCount(0);
  expect(await page.evaluate(async value=>{try{await fetch(value);return false;}catch{return true;}},url)).toBe(true);
});
