import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";

const root=process.cwd();
const source=(p)=>readFileSync(root+"/"+p,"utf8");
const tauri=JSON.parse(source("src-tauri/tauri.conf.json"));
assert.equal(tauri.productName,"Breezze");
assert.equal(tauri.identifier,"com.breezze.app");
assert.equal(tauri.build.frontendDist,"../dist");
assert.equal(tauri.bundle.active,false,"Never ship binaries during release freeze");
assert.equal(tauri.app.windows[0].minWidth<=375,true);
for(const value of ["frame-src https://www.youtube.com",
  "media-src 'self' https: blob:","connect-src 'self' https:"]){
  assert.ok(tauri.app.security.csp.includes(value),"Tauri CSP missing "+value);
}
assert.ok(!tauri.app.security.csp.includes("'unsafe-eval'"),
  "Do not permit arbitrary JavaScript evaluation in Tauri");
const capacitor=source("capacitor.config.ts");
assert.ok(capacitor.includes('appId: "com.breezze.app"'));
assert.ok(capacitor.includes('appName: "Breezze"'));
assert.ok(capacitor.includes('webDir: "dist"'));
const shell=source("src/platform-shells.css");
for(const value of ['[data-shell="desktop"]','[data-shell="mobile"]',
  "env(safe-area-inset-bottom)"]){
  assert.ok(shell.includes(value),"Platform layout missing "+value);
}
for(const path of ["src/offline/offlineMedia.ts","src/cloud/CloudAccountPanel.tsx",
  "src/player/YouTubePlayer.tsx","src/player/YTMusicStreamPlayer.tsx"]){
  assert.ok(existsSync(root+"/"+path),"Cross-platform app feature absent: "+path);
}
console.log("Breezze native shell/source configuration: passed (compile/device QA still required)");
