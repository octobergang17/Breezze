import { test, expect } from "@playwright/test";

const first={videoId:"dQw4w9WgXcQ",title:"First fixture song",artists:[{name:"Fixture Artist"}]};
const next={videoId:"RgKAFK5djSk",title:"Next fixture song",artists:[{name:"Fixture Artist"}]};
const artist={browseId:"UC23456789abcdefghijklmn",artist:"Fixture Artist",resultType:"artist"};
const envelope=(results,page=1,nextPage=null)=>({results,page,pageSize:12,nextPage});
const gate=()=>{let release;const waiting=new Promise(resolve=>{release=resolve;});return {waiting,release};};

async function openSearch(page,handler) {
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",async route=>{
    const url=new URL(route.request().url());
    const payload=await handler(url);
    try { await route.fulfill({json:payload??[]}); }
    catch { /* The client's cancellation can legitimately close a held response. */ }
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.getByRole("button",{name:"YouTube Music",exact:true}).click();
  return page.getByRole("combobox",{name:"Search music"});
}

test("debounces autocomplete and commits a keyboard selection only once",async({page})=>{
  const suggestions=[],searches=[];
  const box=await openSearch(page,url=>{
    const q=url.searchParams.get("q");
    if(url.pathname.endsWith("/suggestions")){
      suggestions.push(q);
      return ["Final recording"];
    }
    if(url.pathname.endsWith("/search")&&url.searchParams.has("page")&&q){
      searches.push(q);
      return envelope([first]);
    }
  });
  // A fixed clock makes keystroke and timer assertions independent of runner speed.
  await page.clock.install({time:new Date(2026,0,1)});
  await page.clock.pauseAt(new Date(2026,0,1,0,0,10));
  for(const input of ["Fi","Fin","Final"])await box.fill(input);
  await page.clock.runFor(175);
  expect(suggestions).toEqual([]);
  expect(searches).toEqual([]);
  await page.clock.runFor(10);
  await expect(page.getByRole("option",{name:"Final recording"})).toBeVisible();
  expect(suggestions).toEqual(["Final"]);
  expect(searches).toEqual([]);
  await box.press("ArrowDown");
  await expect(page.getByRole("option",{name:"Final recording"})).toHaveAttribute("aria-selected","true");
  await box.press("Enter");
  await expect(box).toHaveValue("Final recording");
  await expect(page.getByRole("button",{name:"Play First fixture song by Fixture Artist"})).toBeVisible();
  await box.press("Enter");
  await page.clock.runFor(750);
  expect(searches).toEqual(["Final recording"]);
  await expect(box).toHaveAttribute("aria-expanded","false");
});

test("paginated results deduplicate recordings and stay usable while supplementary artists are pending",async({page})=>{
  const primaryGate=gate(),artistsGate=gate();
  const pages=[];
  const box=await openSearch(page,async url=>{
    if(!url.pathname.endsWith("/search"))return [];
    if(url.searchParams.get("q")!=="fixture")return [];
    if(url.searchParams.get("filter")==="artists"){
      await artistsGate.waiting;
      return [artist];
    }
    const number=Number(url.searchParams.get("page"));
    pages.push(number);
    if(number===1){
      await primaryGate.waiting;
      return envelope([first],1,2);
    }
    return envelope([first,next],2);
  });
  try {
    await box.fill("fixture");
    await box.press("Enter");
    await expect(page.getByRole("status",{name:"Searching live music results"})).toBeVisible();
    primaryGate.release();
    await expect(page.getByRole("button",{name:"Play First fixture song by Fixture Artist"})).toHaveCount(1);
    await expect(page.getByRole("status",{name:"Searching live music results"})).toHaveCount(0);
    await page.getByRole("button",{name:"Load more results"}).click();
    await expect(page.getByRole("button",{name:"Play Next fixture song by Fixture Artist"})).toHaveCount(1);
    await expect(page.getByRole("button",{name:"Play First fixture song by Fixture Artist"})).toHaveCount(1);
    await expect(page.getByRole("button",{name:"Load more results"})).toHaveCount(0);
    expect(pages).toEqual([1,2]);
  }finally{primaryGate.release();artistsGate.release();}
});

test("a previous query cannot overwrite a newer result",async({page})=>{
  const oldGate=gate();
  const box=await openSearch(page,async url=>{
    if(!url.pathname.endsWith("/search")||!url.searchParams.has("page"))return [];
    if(url.searchParams.get("q")==="older"){
      await oldGate.waiting;
      return envelope([first]);
    }
    return envelope([next]);
  });
  try {
    await box.fill("older");
    const older=page.waitForRequest(req=>new URL(req.url()).searchParams.get("q")==="older"&&
      new URL(req.url()).searchParams.has("page"));
    await box.press("Enter");
    await older;
    await box.fill("newer");await box.press("Enter");
    await expect(page.getByRole("button",{name:"Play Next fixture song by Fixture Artist"})).toBeVisible();
    oldGate.release();
    await expect(page.getByRole("button",{name:"Play First fixture song by Fixture Artist"})).toHaveCount(0);
    await expect(page.getByRole("status",{name:"Searching live music results"})).toHaveCount(0);
  }finally{oldGate.release();}
});
