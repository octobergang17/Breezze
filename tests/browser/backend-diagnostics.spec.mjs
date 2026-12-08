import { test, expect } from "@playwright/test";

test("backend status differentiates saturated gateway from ready gateway without promising playback",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({
    status:200,contentType:"application/json",body:"[]",
  }));
  let checks=0, saturated=true;
  await page.route("**/api/v1/catalog-status",route=>route.fulfill({json:{addonConfigured:false,audioEngine:"compatible"}}));
  await page.route("**/api/ready",route=>{
    checks++;
    return route.fulfill(saturated ? {
      status:503,contentType:"application/json",
      headers:{"Retry-After":"1"},
      body:JSON.stringify({ready:false,reason:"upstream_slots_full",providerVerified:false}),
    } : {
      status:200,contentType:"application/json",
      body:JSON.stringify({
        ready:true,source:"ytmusicapi",authentication:"public-only",
        providerVerified:false,mediaStored:false,
      }),
    });
  });
  await page.goto("/");
  const onboarding=page.getByRole("button",{name:"Explore everything"});
  await onboarding.click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Diagnostics",exact:true}).click();
  const section=page.getByRole("region",{name:"Music connection"});
  // The backend's 503 must never masquerade as an empty music catalog.
  await expect(section.getByText("Couldn’t connect")).toBeVisible();
  await expect(section).toContainText("busy");
  // React StrictMode may mount effects twice. State, not request count,
  // controls the deterministic simulated provider recovery.
  saturated=false;
  await section.getByRole("button",{name:"Check again"}).click();
  await expect(section.getByText("Connected",{exact:true})).toBeVisible();
  await expect(section.getByText("No external music source configured")).toBeVisible();
  await expect(section.getByText("Compatibility audio mode")).toBeVisible();
  await expect(section).toContainText("does not confirm that every recording is playable");
  await expect(section).not.toContainText(/gateway|ytmusicapi|backend/i);
  expect(checks).toBeGreaterThanOrEqual(2);
});
