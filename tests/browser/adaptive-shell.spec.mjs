import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// These are fixtures used ONLY for deterministic layout/route smoke testing.
// They are not returned by the app's real provider gateway or shipped as songs.
const art="https://fixtures.breezze.invalid/art.svg";
const song=(id,title,artist="Breezze QA Artist")=>({
  videoId:id,title,artists:[{name:artist}],
  thumbnails:[{url:art+"?v="+encodeURIComponent(id)}],
  duration:"3:41",
});
const tracks=[
  song("dQw4w9WgXcQ","Rivers of Sound"),
  song("RgKAFK5djSk","Night Signals"),
  song("jNQXAC9IVRw","Morning Rhythm"),
];
const artists=[{browseId:"UCqaArtist00001",title:"Breezze QA Artist",
  resultType:"artist",thumbnails:[{url:art}]}];
const albums=[{browseId:"MPREbQADemoAlbum0001",title:"Discovery Sessions",
  resultType:"album",artists:[{name:"Breezze QA Artist"}],
  thumbnails:[{url:art}]}];
const list=[{playlistId:"PLqaDemoPlaylist123",title:"Tracks for Today",
  resultType:"playlist",thumbnails:[{url:art}]}];

async function installMockCatalog(page){
  // Layout fixtures must not include real external results in the queue.
  await page.route("https://commons.wikimedia.org/**",route=>route.fulfill({json:{query:{pages:{}}}}));
  await page.route("https://fixtures.breezze.invalid/**",route=>route.fulfill({
    status:200,contentType:"image/svg+xml",
    body:`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#101015"/><stop offset=".55" stop-color="#66616d"/><stop offset="1" stop-color="#dfdce3"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="290" cy="300" r="140" stroke="#fff" stroke-width="34" stroke-opacity=".7" fill="none"/><path d="M370 230v185" stroke="#fff" stroke-width="26" stroke-linecap="round"/></svg>`,
  }));
  await page.route("**/api/v1/**",async route=>{
    const request=new URL(route.request().url());
    const path=request.pathname.replace(/^\/api/,"");
    let body=[];
    if(path==="/v1/home") body=[
      {title:"New and noteworthy",contents:tracks},
      {title:"Meet the artists",contents:artists},
      {title:"For you",contents:[tracks[2],tracks[0]]},
    ];
    else if(path==="/v1/explore") body={
      top_songs:{items:tracks},trending:{items:tracks.slice(1)},
      new_videos:tracks.slice(0,2),new_releases:albums,
    };
    else if(path==="/v1/charts") body={};
    else if(path==="/v1/moods") body={
      "Genres":[{title:"Dance & Electronic",params:"ggMPOg1uXzVLbmZnaWI4STNs"}],
    };
    else if(path.startsWith("/v1/moods/")) body=list;
    else if(path.startsWith("/v1/radio/")) body={tracks};
    else if(path.startsWith("/v1/search")){
      const filter=request.searchParams.get("filter")||"songs";
      body=filter==="artists"?artists:filter==="albums"?albums:
        filter==="playlists"?list:filter==="videos"?tracks.slice(0,2):tracks;
    }
    else if(path.startsWith("/v1/artist-releases/")){
      const kind=request.searchParams.get("kind");
      body={kind,results:["songs","videos"].includes(kind)?tracks:albums};
    }
    else if(path.startsWith("/v1/artist/"))body={
      name:"Breezze QA Artist",
      songs:{browseId:"VLPLMpM3Z0118S42R1npOhcjoakLIv1aqnS1",results:tracks.slice(0,1)},
      videos:{browseId:"VLPLMpM3Z0118S5xuNckw1HUcj1D021AnMEB",results:tracks.slice(0,1)},
      albums:{browseId:"UCqaArtist00001",params:"6gPTAUNwc0JDbndLYlFBQV",results:albums},
      singles:{browseId:"UCqaArtist00001",params:"6gPTAUNwc0JDbndLYlFBQV",results:albums},
      related:{results:artists},
    };
    else if(path.startsWith("/v1/album/"))body={title:"Discovery Sessions",tracks};
    else if(path.startsWith("/v1/playlist/"))body={
      title:"Tracks for Today",author:"QA",tracks,
    };
    else if(path.startsWith("/v1/queue/"))body={tracks};
    else if(path.startsWith("/v1/playback/"))body={
      mode:"embedded_video_attempt",status:"GUEST_PUBLIC_UNVERIFIED",
      videoId:path.split("/").at(-1),
      embedUrl:"https://www.youtube.com/embed/"+path.split("/").at(-1)+"?enablejsapi=1",
      streamVerified:false,
    };
    else if(path.startsWith("/v1/lyrics/"))body={};
    await route.fulfill({
      status:200,contentType:"application/json",body:JSON.stringify(body),
    });
  });
}
async function capture(page,testInfo,name){
  const output=testInfo.outputPath(name+".png");
  mkdirSync(dirname(output),{recursive:true});
  await page.screenshot({path:output,fullPage:false,animations:"disabled"});
  await testInfo.attach(name,{path:output,contentType:"image/png"});
}
async function assertNoDocumentOverflow(page){
  const dimensions=await page.evaluate(()=>({
    document:document.documentElement.scrollWidth,
    viewport:document.documentElement.clientWidth,
  }));
  expect(dimensions.document,
    "Unexpected horizontal page overflow; inspect responsive screenshot")
    .toBeLessThanOrEqual(dimensions.viewport+3);
}

for(const width of [320,375,768,1024,1600]){
  test(`Home, Explore, Samples, Search, Library at ${width}px`,async({page},testInfo)=>{
    await page.setViewportSize({width,height:850});
    await installMockCatalog(page);
    await page.goto("/");
    const onboard=page.getByRole("button",{name:"Explore everything"});
    await onboard.click();

    const mobile=width<=920;
    await expect(page.locator(".app")).toHaveAttribute(
      "data-shell",mobile?"mobile":"desktop");
    const nav=mobile
      ?page.getByRole("navigation",{name:"Mobile navigation"})
      :page.getByRole("navigation",{name:"Primary"});
    await expect(nav).toBeVisible();
    if(mobile){
      await expect(page.locator(".sidebar")).toBeHidden();
      await expect(page.locator(".bottom-nav")).toBeVisible();
    }else{
      await expect(page.locator(".sidebar")).toBeVisible();
      await expect(page.locator(".desktop-library-panel")).toBeVisible();
    }
    await expect(page.getByRole("heading",{name:"Listen now"})).toBeVisible();
    await expect(page.locator(".premium-featured-hero")).toBeVisible();
    await capture(page,testInfo,`home-${width}`);
    await assertNoDocumentOverflow(page);

    await nav.getByRole("button",{name:mobile?"Explore":"Discover",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Explore"})).toBeVisible();
    await expect(page.locator(".platform-samples-tile")).toBeVisible();
    await capture(page,testInfo,`explore-${width}`);
    await expect(page.locator(".provider-mood-grid")).toBeVisible();
    await page.getByRole("button",{name:/Dance & Electronic/}).click();
    await expect(page.locator(".provider-mood-results"))
      .toContainText("Tracks for Today");
    await expect(page.locator(".provider-mood-results .catalog-card"))
      .toHaveCount(1);
    await page.getByRole("button",{name:"All moods & genres"}).click();
    await assertNoDocumentOverflow(page);

    await (mobile ? nav.getByRole("button",{name:"Samples",exact:true}) : page.locator(".platform-samples-tile")).click();
    await expect(page.getByRole("heading",{name:"Samples",level:2})).toBeVisible();
    await expect(page.locator(".sample-story")).toBeVisible();
    await capture(page,testInfo,`samples-${width}`);
    await assertNoDocumentOverflow(page);

    await (mobile ? page.getByRole("button",{name:"Search songs, artists and albums"}) : nav.getByRole("button",{name:"Search",exact:true})).click();
    const input=page.locator("#music-search");
    await expect(input).toBeVisible();
    await input.fill("Rivers");
    await expect(page.getByRole("button",{
      name:"Play Rivers of Sound by Breezze QA Artist",
    }).first()).toBeVisible();
    await capture(page,testInfo,`search-${width}`);
    await assertNoDocumentOverflow(page);

    await nav.getByRole("button",{
      name:mobile?"Library":"Your Library",exact:true,
    }).click();
    await expect(page.getByRole("heading",{name:"Your Library",level:1})).toBeVisible();
    await expect(page.locator(".platform-library-tabs").getByRole("button",{name:"Liked songs",exact:true})).toBeVisible();
    await capture(page,testInfo,`library-${width}`);
    await assertNoDocumentOverflow(page);
  });
}

test("real radio API adds provider tracks to Up Next without inventing playback",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await installMockCatalog(page);
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Rivers");
  await page.getByRole("button",{name:"Play Rivers of Sound by Breezze QA Artist"}).first().click();
  const radio=page.getByRole("button",{name:"Start song radio"});
  await expect(radio).toBeVisible();
  await radio.click();
  await expect(page.getByRole("dialog",{name:"Now Playing queue"})).toBeVisible();
  const drawer=page.getByRole("dialog",{name:"Now Playing queue"});
  await expect(drawer).toContainText("Night Signals");
  await expect(drawer).toContainText("Morning Rhythm");
  await expect(drawer).toContainText("Rivers of Sound");
  await expect(drawer.locator(".drawer-list>li")).toHaveCount(3);
});

test("a mood playlist opens real provider song IDs before playback",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.goto("/");
  const onboard=page.getByRole("button",{name:"Explore everything"});
  await onboard.click();
  await page.getByRole("navigation",{name:"Mobile navigation"})
    .getByRole("button",{name:"Explore",exact:true}).click();
  await page.getByRole("button",{name:/Dance & Electronic/}).click();
  await page.locator(".provider-mood-results")
    .getByRole("button",{name:/Tracks for Today/}).click();
  await expect(page.getByRole("heading",{name:"Tracks for Today",level:1})).toBeVisible();
  await expect(page.getByRole("button",{
    name:"Play Rivers of Sound by Breezze QA Artist",
  }).first()).toBeVisible();
  await page.getByRole("button",{name:"Back",exact:true}).click();
  await expect(page.locator(".provider-mood-results")).toContainText("Tracks for Today");
});

test("artist See all song and album actions use provider IDs",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.goto("/");
  const onboard=page.getByRole("button",{name:"Explore everything"});
  await onboard.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Breezze");
  await page.getByRole("group",{name:"Result types"})
    .getByRole("button",{name:"Artists"}).click();
  await page.locator(".catalog-card").first().click();
  await expect(page.getByRole("heading",{name:"Breezze QA Artist"}).first()).toBeVisible();
  await page.getByRole("button",{name:"See all songs"}).click();
  await expect(page.getByRole("heading",{name:"All songs"})).toBeVisible();
  await expect(page.locator(".artist-more-results")).toContainText("Night Signals");
  await page.getByRole("button",{name:"See all albums"}).click();
  await expect(page.locator(".artist-more-results")).toContainText("Discovery Sessions");
});

test("slow queue metadata must never disable manual playback controls",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  let releaseQueue=()=>{};
  await page.route("**/api/v1/queue/**",async route=>{
    await new Promise(resolve=>{releaseQueue=resolve;});
    await route.fulfill({status:200,contentType:"application/json",
      body:JSON.stringify({tracks})});
  });
  await page.goto("/");
  const onboard=page.getByRole("button",{name:"Explore everything"});
  await onboard.click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Rivers");
  const queueStarted=page.waitForRequest(request=>
    request.url().includes("/v1/queue/") && request.method()==="GET");
  await page.getByRole("button",{
    name:"Play Rivers of Sound by Breezze QA Artist",
  }).first().click();
  await queueStarted;
  // A delayed recommendations request must not strand a user whose browser
  // requires a manual Play gesture. No real YouTube audio is mocked or claimed.
  await expect(page.locator(".player .play-toggle")).toBeEnabled();
  releaseQueue();
});

test("onboarding, saved albums, activity and account switching follow the active listener",async({page})=>{
  await page.setViewportSize({width:1024,height:850});
  await installMockCatalog(page);
  await page.goto("/");
  const onboarding=page.getByRole("dialog",{name:"What do you like to hear?"});
  await onboarding.getByLabel(/Profile name/).fill("Mika");
  await onboarding.getByRole("button",{name:"Jazz",exact:true}).click();
  await onboarding.getByRole("button",{name:"Relax",exact:true}).click();
  const home=page.locator(".premium-featured-hero");
  await home.getByRole("button",{name:/^Like /}).click();
  await page.getByRole("button",{name:/unread activity/}).click();
  const row=page.locator(".activity-row.unread").first();
  await expect(row).toContainText("Liked Songs");
  await row.click();
  await expect(page.locator(".activity-row.unread")).toHaveCount(0);
  const follow=page.locator(".suggested-follow button").filter({hasText:/^Follow$/}).first();
  await follow.click();
  await expect(page.locator(".suggested-follow button[aria-pressed=true]")).toContainText("Following");
  await page.getByRole("button",{name:"Mark all read"}).click();
  await page.getByRole("button",{name:"Clear",exact:true}).click();
  await expect(page.locator(".activity-row")).toHaveCount(0);

  const nav=page.getByRole("navigation",{name:"Primary"});
  await nav.getByRole("button",{name:"Home",exact:true}).click();
  await page.getByRole("button",{name:"Open album Discovery Sessions"}).click();
  await page.getByRole("button",{name:"Save album",exact:true}).click();
  await page.reload();
  await expect(onboarding).toHaveCount(0);
  await nav.getByRole("button",{name:"Your Library"}).click();
  const tabs=page.getByRole("group",{name:"Library subsections"});
  await tabs.getByRole("button",{name:"Albums",exact:true}).click();
  await expect(page.getByRole("button",{name:/Discovery Sessions/})).toBeVisible();

  const profile=page.getByRole("button",{name:"Open profile and settings"});
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Local profiles",exact:true}).click();
  await page.getByLabel("New local profile (up to 5)").fill("Nia");
  await page.getByRole("button",{name:"Add",exact:true}).click();
  await onboarding.getByRole("button",{name:"Explore everything"}).click();
  await nav.getByRole("button",{name:"Your Library"}).click();
  await tabs.getByRole("button",{name:"Albums",exact:true}).click();
  await expect(page.getByRole("button",{name:"Find albums"})).toBeVisible();
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Local profiles",exact:true}).click();
  await page.getByRole("button",{name:"Mika",exact:true}).click();
  await expect(onboarding).toHaveCount(0);
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Music preferences",exact:true}).click();
  await page.getByRole("button",{name:"Choose my music preferences again"}).click();
  await expect(onboarding.getByRole("button",{name:"Jazz",exact:true})).toHaveAttribute("aria-pressed","false");
  await onboarding.getByRole("button",{name:"Explore everything"}).click();
  await nav.getByRole("button",{name:"Your Library"}).click();
  await tabs.getByRole("button",{name:"Songs",exact:true}).click();
  await expect(page.locator(".vertical-results .track-row")).toHaveCount(1);
  await tabs.getByRole("button",{name:"Albums",exact:true}).click();
  await page.getByRole("button",{name:/Discovery Sessions/}).click();
  await expect(page.getByRole("button",{name:"Saved album"})).toHaveAttribute("aria-pressed","true");
});

test("one playlist has the same four covers on Home, in the sidebar, and in its editor",async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await installMockCatalog(page);
  const saved=[...tracks,song("M7lc1UVf-VE","Fourth song")].map(t=>({
    id:t.videoId,title:t.title,artist:t.artists[0].name,artwork:t.thumbnails[0].url
  }));
  await page.addInitScript(saved=>{
    if(localStorage.getItem("breezze.v8.local-accounts"))return;
    localStorage.setItem("breezze.v8.local-accounts",JSON.stringify({version:2,activeId:"listener",profiles:[{
      id:"listener",name:"Listener",onboarded:true,savedTracks:saved,
      playlists:[{id:"four",name:"Evening walk",trackIds:saved.map(t=>t.id),createdAt:1}]
    }]}));
  },saved);
  await page.goto("/");
  const rail=page.getByRole("button",{name:/Evening walk.*4 songs/});
  const home=page.getByRole("button",{name:"Open playlist Evening walk"});
  for(const artwork of [rail,home]){
    await expect(artwork.locator(".mosaic-tile img")).toHaveCount(4);
    expect(await artwork.locator(".mosaic-tile img").evaluateAll(images=>images.map(img=>img.src)))
      .toEqual(saved.map(t=>t.artwork));
  }
  await rail.click();
  const detail=page.locator(".playlist-large-cover");
  await expect(detail.locator(".mosaic-tile img")).toHaveCount(4);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
  await page.getByLabel("Upload a custom playlist cover").setInputFiles({name:"my-cover.png",mimeType:"image/png",buffer:png});
  await expect(detail.locator(".custom-art")).toBeVisible();
  await expect(rail.locator(".custom-art")).toBeVisible();
  await page.getByRole("button",{name:"Reset cover"}).click();
  await expect(detail.locator(".mosaic-tile img")).toHaveCount(4);
  await page.getByRole("button",{name:"Play Night Signals by Breezze QA Artist"}).click();
  const previous=page.getByRole("button",{name:"Previous track"});
  await expect(previous).toBeEnabled();
  await previous.click();
  await expect(page.locator(".player-title")).toContainText("Rivers of Sound");
});

test("desktop shelf arrows scroll records without moving the page sideways",async({page})=>{
  await installMockCatalog(page);
  const albums=Array.from({length:12},(_,i)=>({browseId:"MPREbShelf"+i,title:"Album "+i,thumbnails:[{url:art}]}));
  await page.route("**/api/v1/explore",route=>route.fulfill({json:{new_releases:albums}}));
  await page.setViewportSize({width:1024,height:768});
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const more=page.getByRole("button",{name:"Next in New albums & singles"});
  await more.click();
  const rail=page.locator(".shelf").filter({has:more}).locator(".catalog-rail");
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(10);
  await assertNoDocumentOverflow(page);
  await page.getByRole("button",{name:"Previous in New albums & singles"}).click();
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeLessThanOrEqual(3);
});

test("a landscape touch tablet retains mobile navigation and artwork",async({browser})=>{
  const tablet=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true});
  try {
    const page=await tablet.newPage();await installMockCatalog(page);await page.goto("/");
    await page.getByRole("button",{name:"Explore everything"}).click();
    await expect(page.locator(".app")).toHaveAttribute("data-shell","mobile");
    const nav=page.getByRole("navigation",{name:"Mobile navigation"});
    await nav.getByRole("button",{name:"Explore",exact:true}).click();
    await expect(page.getByRole("button",{name:"Explore Breezze QA Artist"})).toBeVisible();
    await assertNoDocumentOverflow(page);
  } finally {await tablet.close();}
});

test("first launch remains usable on WebViews without native modal dialogs",async({page})=>{
  await page.addInitScript(()=>{if(window.HTMLDialogElement)
    Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:undefined,configurable:true});});
  await installMockCatalog(page);await page.goto("/");
  const dialog=page.getByRole("dialog",{name:"What do you like to hear?"});
  await expect(dialog).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("aria-hidden","true");
  await dialog.getByRole("button",{name:"Explore everything"}).click();
  await expect(page.locator("main")).not.toHaveAttribute("aria-hidden","true");
  await expect(page.getByRole("heading",{name:"Listen now"})).toBeVisible();
});

test("a Home AutoMix opens as an editable Library playlist and plays its own queue",async({page})=>{
  await installMockCatalog(page);
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  if(await onboarding.isVisible()) await onboarding.click();
  await page.getByRole("button",{name:"Save playlist · Discover Mix",exact:true}).click();
  const detail=page.locator(".playlist-detail");
  await expect(detail.getByRole("heading",{name:"Discover Mix"})).toBeVisible();
  const rows=detail.locator(".playlist-track");
  const count=await rows.count();
  expect(count).toBeGreaterThan(1);
  await detail.getByRole("button",{name:"Play AutoMix"}).click();
  await page.getByRole("button",{name:"Show queue",exact:true}).click();
  await expect(page.getByRole("button",{name:"Next track",exact:true})).toBeEnabled();
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("breezze.v8.local-accounts"))
    .profiles[0].playlists.filter(p=>p.id==="breezze-mix-discover").length)).toBe(1);
});

test("song options add the selected song without playing it and named playlists persist",async({page})=>{
  await page.setViewportSize({width:1024,height:850});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open album Discovery Sessions"}).click();
  const row=page.getByRole("region",{name:"Album tracklist"}).locator(".track-row").first();
  await row.getByRole("button",{name:/More options for/}).click();
  const options=page.getByRole("dialog",{name:"Options for Rivers of Sound"});
  await expect(options.getByRole("button",{name:"Play next",exact:true})).toBeDisabled();
  await options.getByRole("button",{name:"Add to playlist",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"Add song to playlist"});
  await expect(picker).toContainText("Rivers of Sound");
  await picker.getByLabel("New playlist name").fill("QA song selection");
  await picker.getByRole("button",{name:"Create and add"}).click();
  await expect(page.locator(".player")).toHaveCount(0);
  await page.getByRole("navigation",{name:"Primary"}).getByRole("button",{name:"Your Library"}).click();
  await page.locator(".playlist-grid").getByRole("button",{name:/QA song selection/}).click();
  await expect(page.locator(".playlist-detail .track-row")).toContainText("Rivers of Sound");
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Privacy & activity"}).click();
  await expect(page.getByLabel("Save listening history",{exact:false})).toBeVisible();
});

test("profile photo upload, persistence and removal",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Profile",exact:true}).click();
  const data=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=c.height=32;const ctx=c.getContext("2d");ctx.fillStyle="#317bcb";ctx.fillRect(0,0,32,32);return c.toDataURL("image/png").split(",")[1];});
  await page.getByLabel("Upload profile photo").setInputFiles({name:"avatar.png",mimeType:"image/png",buffer:Buffer.from(data,"base64")});
  await expect(page.locator(".profile-custom-avatar")).toHaveAttribute("src",/^data:image\//);
  await page.reload();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await expect(page.locator(".profile-custom-avatar")).toBeVisible();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Profile",exact:true}).click();
  await page.getByRole("button",{name:"Remove photo"}).click();
  await expect(page.locator(".profile-custom-avatar")).toHaveCount(0);
});

test("playlist folders create, move, rename and delete without deleting playlists",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await page.getByRole("group",{name:"Library subsections"}).getByRole("button",{name:"Playlists",exact:true}).click();
  await page.getByLabel("New folder",{exact:true}).fill("Focus sessions");
  await page.getByRole("button",{name:"Create folder",exact:true}).click();
  await page.getByRole("group",{name:"Filter playlists by folder"}).getByRole("button",{name:/Focus sessions/}).click();
  await page.getByLabel("Create a playlist").fill("Deep work");
  await page.getByRole("button",{name:"Create",exact:true}).click();
  await page.locator(".playlist-grid").getByRole("button",{name:/Deep work/}).click();
  await expect(page.getByLabel("Folder",{exact:true}).locator("option:checked")).toHaveText("Focus sessions");
  await page.locator(".playlist-detail").getByRole("button",{name:"All playlists",exact:true}).click();
  await page.getByLabel("Rename folder",{exact:true}).fill("Study");
  await page.getByRole("button",{name:"Save folder name"}).click();
  await expect(page.getByRole("group",{name:"Filter playlists by folder"}).getByRole("button",{name:/Study/})).toBeVisible();
  await page.reload();
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await page.getByRole("group",{name:"Filter playlists by folder"}).getByRole("button",{name:/Study/}).click();
  await expect(page.locator(".playlist-grid").getByRole("button",{name:/Deep work/})).toBeVisible();
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Delete folder",exact:true}).click();
  await page.getByRole("group",{name:"Filter playlists by folder"}).getByRole("button",{name:"Unfiled",exact:true}).click();
  await expect(page.locator(".playlist-grid").getByRole("button",{name:/Deep work/})).toBeVisible();
});

test("playback preferences persist after reload and remain isolated per listener",async({page})=>{
  await page.setViewportSize({width:1024,height:850});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const profile=page.getByRole("button",{name:"Open profile and settings"});
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Playback & appearance",exact:true}).click();
  const repeat=page.getByRole("combobox",{name:"Repeat mode"});
  const speed=page.getByRole("combobox",{name:"Audio playback speed"});
  await speed.selectOption("1.5");
  await repeat.selectOption("all");
  const volume=page.getByRole("slider",{name:"Saved playback volume"});
  await volume.fill("42");
  await expect(volume).toHaveValue("42");
  await page.reload();
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Playback & appearance",exact:true}).click();
  await expect(repeat).toHaveValue("all");
  await expect(speed).toHaveValue("1.5");
  await expect(volume).toHaveValue("42");
  await page.getByRole("button",{name:"All settings",exact:true}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Local profiles",exact:true}).click();
  await page.getByLabel("New local profile (up to 5)").fill("Second listener");
  await page.getByRole("button",{name:"Add",exact:true}).click();
  await page.getByRole("button",{name:"Explore everything"}).click();
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Playback & appearance",exact:true}).click();
  await expect(repeat).toHaveValue("off");
  await expect(speed).toHaveValue("1");
  await expect(volume).toHaveValue("100");
});

test("playlist editing persists descriptions, reordering, filtering and independent duplication",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.addInitScript(()=>{
    if(localStorage.getItem("breezze.v8.local-accounts"))return;
    const tracks=[{id:"dQw4w9WgXcQ",title:"Rivers of Sound",artist:"QA",artwork:null},{id:"RgKAFK5djSk",title:"Night Signals",artist:"QA",artwork:null}];
    localStorage.setItem("breezze.v8.local-accounts",JSON.stringify({version:2,activeId:"fixture",profiles:[{id:"fixture",name:"Guest",onboarded:true,savedTracks:tracks,playlists:[{id:"edit-fixture",name:"Editable mix",trackIds:tracks.map(t=>t.id),createdAt:123}]}]}));
  });
  await page.goto("/");
  const library=page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true});
  await library.click();
  await page.locator(".playlist-grid").getByRole("button",{name:/Editable mix/}).click();
  const detail=page.locator(".playlist-detail");
  await detail.getByLabel("Description",{exact:true}).fill("A focused collection");
  await detail.getByRole("button",{name:"Save description"}).click();
  await expect(detail.locator(".playlist-description")).toHaveText("A focused collection");
  await detail.getByRole("button",{name:"More playlist options"}).click();
  await page.getByRole("dialog",{name:"Options for Editable mix"}).getByRole("button",{name:"Edit playlist tracks"}).click();
  await detail.getByRole("button",{name:"Move Night Signals earlier"}).click();
  await expect(detail.locator(".playlist-track").first()).toContainText("Night Signals");
  await detail.getByRole("button",{name:"Done editing"}).click();
  await detail.getByLabel("Find in this playlist").fill("Rivers");
  await expect(detail.locator(".playlist-track")).toHaveCount(1);
  await detail.getByRole("button",{name:"Duplicate playlist",exact:true}).click();
  await detail.getByRole("button",{name:"All playlists",exact:true}).click();
  await page.reload();
  await library.click();
  await page.locator(".playlist-grid").getByRole("button",{name:/Editable mix \(copy\)/}).click();
  await expect(detail.locator(".playlist-track").first()).toContainText("Night Signals");
  await expect(detail.locator(".playlist-description")).toHaveText("A focused collection");
});
test("album options expose real collection controls and persist a saved album",async({page})=>{
  await page.setViewportSize({width:1024,height:850});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open album Discovery Sessions"}).click();
  await page.getByRole("button",{name:"More album options"}).click();
  const menu=page.getByRole("dialog",{name:"Options for Discovery Sessions"});
  await expect(menu.getByRole("button",{name:"Play collection"})).toBeEnabled();
  await expect(menu.getByRole("button",{name:"Add collection to queue"})).toBeDisabled();
  await menu.getByRole("button",{name:"Save album",exact:true}).click();
  await expect(page.getByRole("button",{name:"Saved album",exact:true})).toHaveAttribute("aria-pressed","true");
});

test("dedicated settings show only the selected section and restore keyboard focus",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  const nav=page.getByRole("navigation",{name:"Settings sections"});
  const category=nav.getByRole("button",{name:"Playback & appearance",exact:true});
  await category.click();
  await expect(page.locator("#settings-section-heading")).toBeFocused();
  await expect(page.getByRole("slider",{name:"Saved playback volume"})).toBeVisible();
  await expect(page.getByLabel("Save listening history",{exact:false})).toBeHidden();
  await expect(nav).toBeHidden();
  await page.getByRole("button",{name:"All settings",exact:true}).click();
  await expect(category).toBeFocused();
  await nav.getByRole("button",{name:"Privacy & activity",exact:true}).click();
  await expect(page.getByLabel("Save listening history",{exact:false})).toBeVisible();
  await expect(page.getByRole("slider",{name:"Saved playback volume"})).toBeHidden();
  await page.getByRole("button",{name:"All settings",exact:true}).click();
  await nav.getByRole("button",{name:"Cloud account",exact:true}).click();
  await expect(page.locator("#profile-cloud")).toBeVisible();
  await expect(page.locator("#profile-network")).toBeHidden();
});


test("album and public playlist use the selected cover when detail artwork is missing", async ({page},info)=>{
  await page.setViewportSize({width:1440,height:900});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open album Discovery Sessions"}).click();
  await expect(page.getByRole("button",{name:"Play album"})).toBeVisible();
  await expect(page.locator(".detail-art img")).toHaveAttribute("src",art);
  await expect(page.locator("main .art-ambient-full img.visible")).toHaveAttribute("src",art);
  await capture(page,info,"album-artwork-accent-desktop");
  await page.getByRole("navigation",{name:"Primary"}).getByRole("button",{name:"Discover",exact:true}).click();
  await page.getByRole("button",{name:/Dance & Electronic/}).click();
  await page.locator(".provider-mood-results").getByRole("button",{name:/Tracks for Today/}).click();
  await expect(page.getByRole("button",{name:"Play playlist",exact:true})).toBeVisible();
  await expect(page.locator(".detail-art img")).toHaveAttribute("src",art);
  await expect(page.locator("main .art-ambient-full img.visible")).toHaveAttribute("src",art);
  await capture(page,info,"playlist-artwork-accent-desktop");
});

for (const [width,height] of [[320,640],[1440,900]]) {
  test(`full Now Playing keeps focus and drops broken cover colors at ${width}px`,async({page},info)=>{
    await page.setViewportSize({width,height});
    await installMockCatalog(page);
    const broken=art+"?v="+tracks[1].videoId;
    await page.route(broken,route=>route.fulfill({status:404}));
    await page.goto("/");
    await page.getByRole("button",{name:"Explore everything"}).click();
    if(width<850){
      await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
    }else{
      await page.getByRole("navigation",{name:"Primary"}).getByRole("button",{name:"Search",exact:true}).click();
    }
    await page.locator("#music-search").fill("Rivers");
    const trigger=page.getByRole("button",{name:"Play Rivers of Sound by Breezze QA Artist"}).first();
    await trigger.click();
    const player=page.getByRole("dialog",{name:"Breezze in-app Now Playing"});
    const close=player.getByRole("button",{name:"Minimize Now Playing"});
    await expect(close).toBeFocused();
    await expect(page.locator("main")).toHaveAttribute("inert","");
    await expect(player.locator(".art-ambient-full img.visible")).toHaveAttribute("src",art+"?v="+tracks[0].videoId);
    const invalidOverflow=await player.evaluate(el=>el.scrollWidth>el.clientWidth+2);
    expect(invalidOverflow).toBe(false);
    const status=await player.locator(".player-status").boundingBox();
    const title=await player.locator(".player-title").boundingBox();
    if(width<850) expect(status.y+status.height).toBeLessThanOrEqual(title.y);
    else expect(status.x+status.width).toBeLessThanOrEqual(title.x);
    await capture(page,info,`now-playing-unavailable-${width}`);
    const queueButton=player.getByRole("button",{name:"Show queue"});
    await queueButton.click();
    await expect(page.getByRole("dialog",{name:"Now Playing queue"})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(queueButton).toBeFocused();
    await player.getByRole("button",{name:"Next track"}).click();
    await expect(player.locator(".player-title")).toContainText("Night Signals");
    await expect(player.locator(".art-ambient-full img")).toHaveCount(0);
    await close.focus();
    await page.keyboard.press("Shift+Tab");
    await expect.poll(()=>player.evaluate(el=>el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(player).toHaveCount(0);
    await expect(page.locator("main")).not.toHaveAttribute("inert","");
    await expect(trigger).toBeFocused();
  });
}

test("a playing song has a large square cover and keeps playback when minimized", async ({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);
  const url="https://label.example.org/breezze-qa.wav", rate=16000, count=rate*12;
  const wav=Buffer.alloc(44+count*2);
  wav.write("RIFF");wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++)wav.writeInt16LE(Math.round(4000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);
  await page.route(url,route=>route.fulfill({body:wav,contentType:"audio/wav"}));
  await page.route("**/api/v1/playback/"+tracks[0].videoId,route=>route.fulfill({json:{
    videoId:tracks[0].videoId,mode:"publisher_audio",status:"PUBLISHER_AUTHORIZED",
    publisherAudio:{url,mimeType:"audio/wav",credit:"QA Composer",
      sourceUrl:"https://label.example.org/release",licenseUrl:"https://label.example.org/license"},
  }}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Rivers");
  await page.getByRole("button",{name:"Play Rivers of Sound by Breezze QA Artist"}).first().click();
  const player=page.getByRole("dialog",{name:"Breezze in-app Now Playing"});
  const media=page.locator(".player audio");
  await expect.poll(()=>media.evaluate(el=>el.currentTime)).toBeGreaterThan(.1);
  const cover=player.locator(".audio-visualization img.now-cover");
  await expect.poll(()=>cover.evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
  const box=await cover.boundingBox();
  expect(box.width).toBeGreaterThan(260);
  expect(Math.abs(box.width-box.height)).toBeLessThan(3);
  await capture(page,info,"now-playing-audio-390");
  const sameElement=await media.elementHandle();
  await player.getByRole("button",{name:"Minimize Now Playing"}).click();
  await expect(player).toHaveCount(0);
  expect(await media.evaluate((element,original)=>element===original&&!element.paused,sameElement)).toBe(true);
});

test("Convx Cupertino timing is active on real catalog artwork and respects reduced motion",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const image=page.locator(".music-card-main .artwork img, .catalog-art>img").first();
  await expect(image).toBeVisible();
  await expect(image).toHaveCSS("transition-duration","0.4s");
  await expect(image).toHaveCSS("transition-timing-function",/cubic-bezier\(0\.2833, 0\.99, 0\.31833, 0\.99\)/);
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect(image).toHaveCSS("transition-property","none");
  await assertNoDocumentOverflow(page);
});


test("fallback player panels retain keyboard focus and restore the trigger",async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:undefined,configurable:true}));
  await page.setViewportSize({width:390,height:844});
  await installMockCatalog(page);await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Search songs, artists and albums"}).click();
  await page.locator("#music-search").fill("Rivers");
  await page.getByRole("button",{name:"Play Rivers of Sound by Breezze QA Artist"}).first().click();
  const player=page.getByRole("dialog",{name:"Breezze in-app Now Playing"});
  const trigger=player.getByRole("button",{name:"Show queue"});
  await trigger.click();
  const queue=page.getByRole("dialog",{name:"Now Playing queue"});
  await expect(queue).toBeVisible();
  for(let i=0;i<12;i++){
    await page.keyboard.press(i<6?"Tab":"Shift+Tab");
    expect(await queue.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");await expect(queue).toHaveCount(0);await expect(trigger).toBeFocused();
});

test("playlist portability works within a 320px viewport and survives reload",async({page})=>{
  await page.setViewportSize({width:320,height:800});
  await installMockCatalog(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await expect(page.locator(".app")).toHaveAttribute("data-shell","mobile");
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Your Library",level:1})).toBeVisible();
  await assertNoDocumentOverflow(page);
  const picker=page.getByLabel("Import Breezze JSPF playlist");
  await picker.setInputFiles({name:"portable.jspf",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({playlist:{title:"Portable QA mix",track:[{identifier:["urn:breezze:track:commons:123"],title:"Portable recording",creator:"QA artist"}]}}))});
  const playlist=page.locator(".playlist-grid").getByRole("button",{name:/Portable QA mix/});
  await expect(playlist).toBeVisible();
  await page.reload();
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await playlist.click();
  await expect(page.locator(".playlist-detail .track-row")).toContainText("Portable recording");
  await assertNoDocumentOverflow(page);
  const downloaded=page.waitForEvent("download");
  await page.getByRole("button",{name:"Export JSPF",exact:true}).click();
  expect((await downloaded).suggestedFilename()).toBe("Portable QA mix.jspf");
});


test("AutoMix uses four distinct real track covers rather than four repeated album slots",async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await installMockCatalog(page);
  const ids=["dQw4w9WgXcQ","RgKAFK5djSk","jNQXAC9IVRw","M7lc1UVf-VE","aqz-KE-bpKQ"];
  const favorites=ids.map((id,i)=>({id,title:"Mix fixture "+i,artist:"QA artist",artwork:art+"?cover="+[0,0,1,2,3][i]}));
  await page.addInitScript(favorites=>{
    if(localStorage.getItem("breezze.v8.local-accounts"))return;
    localStorage.setItem("breezze.v8.local-accounts",JSON.stringify({version:2,activeId:"listener",profiles:[{
      id:"listener",name:"Listener",onboarded:true,favorites,savedTracks:favorites
    }]}));
  },favorites);
  await page.goto("/");
  const images=page.locator(".mix-likes .home-mix-art-tile img");
  await expect(images).toHaveCount(4);
  expect(await images.evaluateAll(items=>items.map(img=>img.src))).toEqual([0,1,2,3].map(i=>art+"?cover="+i));
  await expect(page.locator(".mix-likes .breezze-mix-badge")).toHaveText("Breezze AutoMix");
});
