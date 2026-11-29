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
test("mobile uses Home Samples Search Library; Explore is a Search subsection",()=>{
  assert.deepEqual(MOBILE_PAGES.map(x=>x.id),["home","samples","search","library"]);
  const pages:AppPage[]=["new","artist","album","providerPlaylist"];
  for(const page of pages) assert.equal(activeMobileNavigation(page),"search");
  assert.equal(activeMobileNavigation("samples"),"samples");
  assert.equal(activeMobileNavigation("library"),"library");
  assert.equal(activeMobileNavigation("home"),"home");
  assert.equal(activeMobileNavigation("profile"),"home");
});
test("library subsections use explicit labels and no imaginary downloads feed",()=>{
  assert.deepEqual(["all","playlists","liked","history","artists"].map(
    x=>libraryViewLabel(x as Parameters<typeof libraryViewLabel>[0])),
    ["All","Playlists","Liked songs","Recently played","Artists"]);
});
