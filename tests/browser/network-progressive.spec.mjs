import {test,expect} from "@playwright/test";

test("authenticated WebDAV audio with split properties above 16 MiB uses bounded ranges via the private worker",async({page})=>{
  const size=18*1024*1024;
  const header=Buffer.alloc(44);
  header.write("RIFF",0);header.writeUInt32LE(size-8,4);header.write("WAVEfmt ",8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
  header.writeUInt32LE(8000,24);header.writeUInt32LE(16000,28);
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write("data",36);
  header.writeUInt32LE(size-44,40);
  const ranges=[];let fullGets=0;
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin==="http://127.0.0.1:5173"){
      if(url.pathname.startsWith("/api/"))return route.fulfill({json:{}});
      return route.continue();
    }
    return route.abort();
  });
  await page.route("https://nas.example/**",async route=>{
    const request=route.request();
    const cors={"Access-Control-Allow-Origin":"http://127.0.0.1:5173",
      "Access-Control-Allow-Methods":"GET, PROPFIND, OPTIONS",
      "Access-Control-Allow-Headers":"authorization, depth, content-type, range",
      "Access-Control-Expose-Headers":"Content-Range, Content-Length"};
    if(request.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    expect(request.headers().authorization).toBe("Basic dXNlcjpwYXNz");
    if(request.method()==="PROPFIND")return route.fulfill({status:207,headers:{...cors,"Content-Type":"application/xml"},body:
      '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/music/Long.wav</d:href><d:propstat><d:prop><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat><d:propstat><d:prop><d:getcontentlength>1</d:getcontentlength></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat><d:propstat><d:prop><d:getcontentlength>'+size+'</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>'});
    const match=/^bytes=(\d+)-(\d+)$/.exec(request.headers().range??"");
    if(!match){fullGets++;return route.fulfill({status:400,headers:cors});}
    const start=Number(match[1]),end=Number(match[2]);
    expect(end-start+1).toBeLessThanOrEqual(256*1024);
    expect(end).toBeLessThan(size);
    ranges.push([start,end]);
    const data=Buffer.alloc(end-start+1);
    if(start<header.length)header.copy(data,0,start,Math.min(header.length,end+1));
    return route.fulfill({status:206,headers:{...cors,"Content-Type":"audio/wav",
      "Content-Range":"bytes "+start+"-"+end+"/"+size,"Content-Length":String(data.length)},body:data});
  });
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("button",{name:"Network",exact:true}).click();
  await page.getByRole("textbox",{name:"WebDAV folder (HTTPS)"}).fill("https://nas.example/music/");
  await page.getByRole("textbox",{name:"Username (optional)"}).fill("user");
  await page.getByLabel("Password (optional)").fill("pass");
  await page.getByRole("button",{name:"Scan WebDAV"}).click();
  await page.getByRole("button",{name:"Open Long in network player"}).click();
  const audio=page.locator('audio[aria-label="Network audio: Long"]');
  await expect(audio).toBeVisible();
  expect(await audio.getAttribute("src")).toMatch(/\/.breezze-network-media\/[a-f0-9-]{36}$/);
  await expect.poll(()=>audio.evaluate(element=>element.readyState)).toBeGreaterThanOrEqual(2);
  await audio.evaluate(element=>element.play());
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(0.1);
  expect(ranges.length).toBeGreaterThan(1);
  expect(fullGets).toBe(0);
  await page.getByRole("button",{name:"All settings"}).click();
  await expect(audio).toHaveCount(0);
});
