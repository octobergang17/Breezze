import {expect,test} from "@playwright/test";

test("automatic Data Saver prioritizes Home, downsizes artwork, and still opens Explore", async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    const connection = Object.assign(new EventTarget(),{effectiveType:"2g",saveData:false});
    Object.defineProperty(navigator,"connection",{ configurable:true,value:connection });
  });
  const called=[];
  const artwork="https://lh3.googleusercontent.com/breezze-data-saver-fixture=w960-h480-rj";
  const track={videoId:"NPdgPZ0u3zQ",title:"Data Saver Fixture",
    artists:[{name:"Fixture artist"}],thumbnails:[{url:artwork,width:960,height:480}]};
  await page.route("https://lh3.googleusercontent.com/**",route=>route.fulfill({contentType:"image/webp",
    body:Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==","base64")}));
  await page.route("**/api/ready",route=>route.fulfill({json:{ready:true}}));
  await page.route("**/api/v1/**",route=>{
    const path=new URL(route.request().url()).pathname;
    called.push(path);
    return route.fulfill({json:path.endsWith("/home")
      ? [{title:"QA Home",contents:[track]}] : path.endsWith("/explore")
        ? {top_songs:{items:[track]}} : {}});
  });

  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const cover=page.locator("img.feature-cover");
  await expect(cover).toHaveAttribute("srcset",/w256-h128-rw 256w/);
  await expect(cover).not.toHaveAttribute("srcset",/w384|w640|w960/);
  await expect.poll(()=>cover.evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
  expect(called.filter(path=>/\/(?:explore|charts)$/.test(path))).toEqual([]);

  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Explore",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Explore",exact:true})).toBeVisible();
  await expect.poll(()=>called.filter(path=>/\/(?:explore|charts)$/.test(path)).length).toBe(2);

  const profile=page.getByRole("button",{name:"Open profile and settings"});
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Network",exact:true}).click();
  const picker=page.getByRole("combobox",{name:"Data Saver",exact:true});
  await expect(picker).toHaveValue("auto");
  await picker.selectOption("on");
  await expect(picker).toHaveValue("on");
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("breezze.v8.data-saver"))).toBe("on");
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("breezze.v8.local-accounts")||"null")
    ?.profiles.some(profile=>profile.onboarded))).toBe(true);
  await page.reload();
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Network",exact:true}).click();
  await expect(picker).toHaveValue("on");
});

test("failed Home refresh keeps the last good feed and explicit retry replaces it", async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem("breezze.v8.data-saver","on"));
  let homeRequests=0;
  await page.route("**/api/ready",route=>route.fulfill({json:{ready:true}}));
  await page.route("**/api/v1/**",route=>{
    if (!new URL(route.request().url()).pathname.endsWith("/home")) return route.fulfill({json:[]});
    const request=++homeRequests;
    if (request===2) return route.fulfill({status:503,json:{error:"Provider unavailable"}});
    const track={videoId:request===1?"NPdgPZ0u3zQ":"RgKAFK5djSk",
      title:request===1?"Last Good Feed":"Recovered Feed",artists:[{name:"Fixture artist"}]};
    return route.fulfill({json:[{title:"QA Home",contents:[track]}]});
  });

  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const featured=page.getByRole("region",{name:"Featured music"});
  await expect(featured).toContainText("Last Good Feed");
  await page.getByRole("button",{name:"Refresh music recommendations"}).click();
  const retry=page.getByRole("button",{name:"Retry discovery"});
  await expect(retry).toBeVisible();
  await expect(featured).toContainText("Last Good Feed");
  await retry.click();
  await expect(featured).toContainText("Recovered Feed");
  await expect(retry).toBeHidden();
  expect(homeRequests).toBe(3);
});
