import { test, expect } from "@playwright/test";

test("a late playlist selection keeps its actual Next and Previous tracks", async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.route("**/api/ready",route=>route.fulfill({json:{ready:true}}));
  await page.addInitScript(()=>{
    const tracks=Array.from({length:125},(_,index)=>({
      id:"p"+String(index).padStart(10,"0"),title:"Playlist track "+index,artist:"Fixture",artwork:null,
    }));
    localStorage.setItem("breezze.v8.local-accounts",JSON.stringify({
      version:2,activeId:"fixture",profiles:[{id:"fixture",name:"Guest",onboarded:true,
        savedTracks:tracks,playlists:[{id:"long",name:"Long playlist",trackIds:tracks.map(track=>track.id)}],
      }],
    }));
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await page.getByRole("button",{name:/Long playlist/}).click();
  await page.locator(".playlist-track").getByRole("button",{name:/^Play Playlist track 110\b/}).click();
  await page.getByRole("button",{name:"Show queue"}).click();
  const queue=page.getByRole("dialog",{name:"Now Playing queue"});
  const current=queue.locator("li").filter({has:page.locator('[aria-current="true"]')});
  await expect(current).toContainText("Playlist track 110");
  await expect(current.locator("xpath=preceding-sibling::li[1]")).toContainText("Playlist track 109");
  await expect(current.locator("xpath=following-sibling::li[1]")).toContainText("Playlist track 111");
  await expect(queue.locator("li")).toHaveCount(100);
  await queue.getByRole("button",{name:"Close queue"}).click();
  const player=page.locator('section.player[aria-label="Breezze in-app Now Playing"]');
  const previous=player.getByRole("button",{name:"Previous track",exact:true});
  await expect(previous).toBeVisible();
  await expect(previous).toBeEnabled();
  await player.getByRole("button",{name:"Minimize Now Playing",exact:true}).click();
  await expect(previous).toBeVisible();
  await previous.click();
  await expect(player.locator(".player-title")).toContainText("Playlist track 109");
  await player.getByRole("button",{name:"Next track",exact:true}).click();
  await expect(player.locator(".player-title")).toContainText("Playlist track 110");
});
