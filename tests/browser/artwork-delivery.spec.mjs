import {test, expect} from "@playwright/test";

const publisher = "https://lh3.googleusercontent.com";
const original = publisher + "/breezze-art-fixture=w640-h320-rj";
const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==","base64");
const fixtureSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="purple"/></svg>';

for (const variantAvailable of [true,false]) {
  test(`featured art ${variantAvailable ? "uses WebP without fetching the original" : "falls back to the original if WebP fails"}`, async ({page}) => {
    const requests = [];
    await page.route(publisher + "/**", route => {
      const url = route.request().url();
      requests.push(url);
      if (url.endsWith("-rw")) return variantAvailable
        ? route.fulfill({status:200, contentType:"image/webp", body:webp})
        : route.fulfill({status:404, body:""});
      return route.fulfill({status:200, contentType:"image/svg+xml", body:fixtureSvg});
    });
    await page.route("**/api/v1/**", route => {
      const url = new URL(route.request().url());
      const track = { videoId:"NPdgPZ0u3zQ",title:"Artwork delivery fixture",
        artists:[{name:"Fixture artist"}],thumbnails:[{url:original,width:640,height:320}] };
      return route.fulfill({json: url.pathname.endsWith("/home")
        ? [{title:"QA feature",contents:[track]}] : []});
    });
    await page.goto("/");
    await page.getByRole("button",{name:"Explore everything"}).click();
    const cover = page.locator("img.feature-cover");
    await expect(cover).toHaveAttribute("fetchpriority","high");
    await expect.poll(() => cover.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    const selected = await cover.evaluate(image => image.currentSrc);
    expect(requests.some(url => url.endsWith("-rw"))).toBe(true);
    if (variantAvailable) {
      expect(selected).toMatch(/-rw$/);
      expect(requests).not.toContain(original);
    } else {
      expect(selected).toBe(original);
      await expect(cover).not.toHaveAttribute("srcset");
    }
  });
}
