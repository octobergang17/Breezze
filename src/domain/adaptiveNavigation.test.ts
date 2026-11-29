import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DESKTOP_PAGES,MOBILE_PAGES,activeMobileNavigation,libraryViewLabel,
  type AppPage,
} from "./adaptiveNavigation.ts";

test("desktop information architecture has four distinct working destinations",()=>{
  assert.deepEqual(DESKTOP_PAGES.map(x=>x.id),["home","search","new","library"]);
  assert.equal(new Set(DESKTOP_PAGES.map(x=>x.id)).size,4);
});
test("mobile retains the four Breezze Home Samples Explore Library destinations",()=>{
  assert.deepEqual(MOBILE_PAGES.map(x=>x.id),["home","samples","new","library"]);
  const pages:AppPage[]=["artist","album","providerPlaylist"];
  for(const page of pages) assert.equal(activeMobileNavigation(page),undefined);
  assert.equal(activeMobileNavigation("samples"),"samples");
  assert.equal(activeMobileNavigation("new"),"new");
  assert.equal(activeMobileNavigation("library"),"library");
  assert.equal(activeMobileNavigation("home"),"home");
  assert.equal(activeMobileNavigation("profile"),undefined);
});
test("library subsections use explicit labels and no imaginary downloads feed",()=>{
  assert.deepEqual(["all","playlists","liked","history","artists","downloads"].map(
    x=>libraryViewLabel(x as Parameters<typeof libraryViewLabel>[0])),
    ["All","Playlists","Liked songs","Recently played","Artists","Offline files"]);
});
