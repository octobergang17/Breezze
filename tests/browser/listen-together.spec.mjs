import {test,expect} from "@playwright/test";
test.skip(process.env.BREEZZE_LISTEN_TOGETHER_E2E!=="1","Requires isolated local Convx worker");
const id="dQw4w9WgXcQ",url="https://qa.googlevideo.com/room-tone.wav";
function tone(){
  const rate=8000,samples=rate*30,b=Buffer.alloc(44+samples*2);
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(1200*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  return b;
}
test("two Breezze clients create, approve and follow a real local Convx room",async({browser})=>{
  const hostContext=await browser.newContext(),guestContext=await browser.newContext();
  try{
    const host=await hostContext.newPage(),guest=await guestContext.newPage();
    const bytes=tone();
    for(const page of [host,guest]){
      await page.setViewportSize({width:1024,height:850});
      await page.route("**/api/v1/**",route=>{
        const path=new URL(route.request().url()).pathname;
        const payload=path.endsWith("/search")?[{videoId:id,title:"Room Tone",artists:[{name:"QA"}]}]:
          path.endsWith("/playback/"+id)?{videoId:id,mode:"ytmusicapi_direct",status:"OK",audio:{url,mimeType:"audio/wav",bitrate:128000}}:[];
        return route.fulfill({json:payload});
      });
      await page.route(url,route=>{
        const range=/^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range??"");
        const headers={"Content-Type":"audio/wav","Accept-Ranges":"bytes","Access-Control-Allow-Origin":"*"};
        if(!range)return route.fulfill({status:200,headers:{...headers,"Content-Length":String(bytes.length)},body:bytes});
        const start=Number(range[1]),end=Math.min(range[2]?Number(range[2]):bytes.length-1,bytes.length-1);
        if(start>end)return route.fulfill({status:416,headers:{...headers,"Content-Range":"bytes */"+bytes.length}});
        return route.fulfill({status:206,headers:{...headers,"Content-Range":"bytes "+start+"-"+end+"/"+bytes.length},body:bytes.subarray(start,end+1)});
      });
      await page.goto("/");
      await page.getByRole("button",{name:"Explore everything"}).click();
    }
    await host.getByRole("navigation",{name:"Primary"}).getByRole("button",{name:"Search",exact:true}).click();
    await host.locator("#music-search").fill("Room Tone");
    await host.getByRole("button",{name:"Play Room Tone by QA"}).first().click();
    const hostAudio=host.locator(".player audio");
    await expect.poll(()=>hostAudio.evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
    await host.getByRole("button",{name:"Minimize Now Playing",exact:true}).click();
    for(const page of [host,guest]){
      await page.getByRole("button",{name:"Open profile and settings"}).click();
      await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Listen Together",exact:true}).click();
    }
    await host.getByLabel("Room display name").fill("Host QA");
    await host.getByRole("button",{name:"Create listening room"}).click();
    const panel=host.getByRole("region",{name:"Listen Together"});
    await expect(panel.getByRole("status")).toContainText("Hosting");
    const code=(await panel.locator("p").filter({hasText:"Room code:"}).locator("strong").innerText()).trim();
    await guest.getByLabel("Room display name").fill("Guest QA");
    await guest.getByLabel("Room code", {exact:true}).fill(code);
    await guest.getByRole("button",{name:"Join listening room"}).click();
    await host.getByRole("button",{name:"Approve Guest QA"}).click();
    await expect(guest.getByRole("region",{name:"Listen Together"}).getByRole("status")).toContainText("Joined");
    await host.getByRole("button",{name:"Share current playback"}).click();
    await expect(guest.getByText("Room Tone — QA",{exact:true})).toBeVisible();
    await guest.getByRole("button",{name:"Follow host playback"}).click();
    const guestAudio=guest.locator(".player audio");
    await expect.poll(()=>guestAudio.evaluate(el=>el.currentTime)).toBeGreaterThan(0.1);
    await hostAudio.evaluate(el=>el.pause());
    await expect.poll(()=>guestAudio.evaluate(el=>el.paused)).toBe(true);
    await guest.getByRole("button",{name:"Leave room"}).click();
    await expect(guest.getByRole("button",{name:"Join listening room"})).toBeVisible();
    await expect(host.getByRole("list",{name:"Room members"})).not.toContainText("Guest QA");
  }finally{await hostContext.close();await guestContext.close();}
});
