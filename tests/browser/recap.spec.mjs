import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
// Deterministic QA fixtures only. No listening is seeded by production code.
const year = new Date().getFullYear();
const art = "https://fixtures.breezze.invalid/recap.svg";
const tracks = [
  {
    id: "abcdefghijk",
    title: "Night Drive",
    artist: "The Current",
    artwork: art,
    genres: ["Jazz"],
    releaseYear: 1998,
    album: { id: "album-one", title: "After Hours" },
  },
  {
    id: "bcdefghijkl",
    title: "Open Skies",
    artist: "Northbound",
    artwork: art,
    genres: ["Soul"],
    releaseYear: 2012,
    album: { id: "album-two", title: "Open Water" },
  },
  {
    id: "cdefghijklm",
    title: "Slow Motion",
    artist: "The Current",
    artwork: art,
    genres: ["Jazz"],
    releaseYear: 1998,
  },
  {
    id: "defghijklmn",
    title: "Morning Light",
    artist: "Daybreak",
    artwork: art,
    genres: ["Pop"],
    releaseYear: 2020,
  },
];
const rows = tracks.flatMap((track, i) =>
  [0, 2, 5].map((month) => ({
    track,
    day: `${year}-${String(month + 1).padStart(2, "0")}-04`,
    seconds: (4 - i) * 240,
    plays: 4 - i,
    firstAt: new Date(year, month, 4, 12).getTime(),
    lastAt: new Date(year, month, 4, 13).getTime(),
    playlist: { id: "qa-playlist", name: "Late-night rotation" },
    mode: i === 2 ? "video" : "audio",
  })),
);
const profile = {
  id: "recap-qa",
  name: "Recap QA",
  onboarded: true,
  recap: rows,
  preferences: { historyEnabled: true, reduceMotion: true },
};
async function setup(page, populated = true) {
  page.on("pageerror", (error) =>
    console.log("Recap page error:", error.message),
  );
  page.on("console", (message) => {
    if (message.type() === "error")
      console.log("Recap browser error:", message.text());
  });
  await page.route("http://127.0.0.1:5173/api/**", (route) =>
    route.fulfill({ contentType: "application/json", body: "[]" }),
  );
  await page.route("https://fixtures.breezze.invalid/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#222"/><circle cx="150" cy="150" r="90" fill="#999"/><circle cx="150" cy="150" r="35" fill="#111"/></svg>',
    }),
  );
  await page.addInitScript(
    ({ profile, populated }) => {
      localStorage.setItem(
        "breezze.v8.local-accounts",
        JSON.stringify({
          version: 2,
          activeId: profile.id,
          profiles: [{ ...profile, recap: populated ? profile.recap : [] }],
        }),
      );
    },
    { profile, populated },
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: new RegExp(`Breezze Recap ${year}`) })
    .click();
  await expect(
    page.getByRole("region", { name: "Breezze Recap", exact: true }),
  ).toBeVisible();
}
async function noOverflow(page) {
  const overflowing = await page.evaluate(() =>
    [...document.querySelectorAll(".bz-recap *")].flatMap((el) => {
      const box = el.getBoundingClientRect();
      return box.right > document.documentElement.clientWidth + 2 &&
        box.width > 0
        ? [
            {
              tag: el.tagName,
              class: el.className,
              text: el.textContent?.slice(0, 60),
              right: box.right,
              width: box.width,
            },
          ]
        : [];
    }),
  );
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
    JSON.stringify(overflowing),
  ).toBeLessThanOrEqual(2);
}
for (const width of [320, 390, 768, 1440]) {
  test(`Recap hub and all stories stay usable at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await expect(
      page.getByRole("heading", { name: "Your year. On repeat." }),
    ).toBeVisible();
    await noOverflow(page);
    expect(
      await page
        .locator(".bz-recap-head")
        .evaluate((header) => header.scrollWidth - header.clientWidth),
      "Recap header controls must fit inside the content area",
    ).toBeLessThanOrEqual(2);
    await page.screenshot({
      path: info.outputPath(`recap-hub-${width}.png`),
      fullPage: false,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Play your Recap" }).click();
    await expect(page.locator(".bz-recap-story")).toContainText(String(year));
    if (width <= 760) await expect(page.locator(".bottom-nav")).toBeHidden();
    const buttons = page.locator(".bz-recap-progress button");
    for (let i = 0; i < (await buttons.count()); i++) {
      await buttons.nth(i).click();
      await expect(page.locator(".bz-recap-story")).toBeVisible();
      await noOverflow(page);
    }
    await page.screenshot({
      path: info.outputPath(`recap-summary-${width}.png`),
      fullPage: false,
      animations: "disabled",
    });
    await page.locator(".bz-recap-story").press("ArrowLeft");
    await expect(page.locator(".bz-recap-story")).not.toHaveAttribute(
      "data-story",
      "summary",
    );
  });
}
test("quiz, monthly receipts, PNG share download and ranked playlist persistence", async ({
  page,
}) => {
  await setup(page);
  await page
    .locator(".bz-recap-chapters button")
    .filter({ hasText: "You know this one." })
    .click();
  await page
    .locator(".bz-recap-quiz button")
    .filter({ hasText: "Night Drive" })
    .click();
  await expect(page.locator(".bz-recap-quiz")).toContainText("You called it.");
  await page
    .getByRole("button", { name: /Chapter \d+: Your heavy rotation/ })
    .click();
  await page.getByRole("button", { name: "View listening receipts" }).click();
  await page.locator(".bz-recap-receipt summary").first().click();
  await expect(page.locator(".bz-recap-receipt-body").first()).toContainText(
    "12 credited plays",
  );
  await expect(
    page.getByRole("img", { name: /Night Drive listening by month/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to story" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download image" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`Breezze-Recap-${year}-songs.png`);
  const png = readFileSync(await file.path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1920);
  await page.getByRole("button", { name: "All chapters" }).click();
  await page
    .getByRole("button", { name: "Save playlist", exact: true })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Your top songs playlist is saved" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("breezze.v8.local-accounts"))
            .profiles[0].playlists[0]?.trackIds,
      ),
    )
    .toEqual(tracks.map((t) => t.id));
  await page
    .getByRole("button", { name: "Save playlist", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("breezze.v8.local-accounts"))
            .profiles[0].playlists.length,
      ),
    )
    .toBe(1);
});
test("party cards are explicit, validate imports and compare only shared lists", async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel("Party nickname").fill("Metro");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export my party card" }).click();
  const file = await download,
    card = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(card.name).toBe("Metro");
  expect(card.songs).toHaveLength(4);
  expect(card.recap).toBeUndefined();
  card.name = "Friend";
  await page.locator('.bz-recap-party input[type="file"]').setInputFiles({
    name: "friend.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(card)),
  });
  await expect(page.locator(".bz-recap-party-results")).toContainText(
    "Friend · 100% overlap",
  );
  await page.getByRole("button", { name: "Metro", exact: true }).click();
  await expect(page.locator(".bz-recap-party-results")).toContainText(
    "led with",
  );
  await page.getByRole("button", { name: "Clear party" }).click();
  await expect(page.locator(".bz-recap-party-results")).toHaveCount(0);
});
test("fresh profiles have an honest empty state and no fabricated recap", async ({
  page,
}) => {
  await setup(page, false);
  await expect(
    page.getByRole("heading", { name: "Good music. Great memories." }),
  ).toBeVisible();
  await expect(page.locator(".bz-recap-stats")).toHaveCount(0);
  await page.getByRole("button", { name: "Find your next favorite" }).click();
  await expect(page.locator(".bz-recap")).toHaveCount(0);
});
