import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
const output=execFileSync("git",["ls-tree","-r","-z","HEAD"],{encoding:"utf8",maxBuffer:16*1024*1024});
const rows=output.split("\0").filter(Boolean).map(line=>{
  const tab=line.indexOf("\t");
  const [mode,type,hash]=line.slice(0,tab).split(" ");
  return {mode,type,hash,path:line.slice(tab+1)};
}).filter(row=>row.type==="blob");
const groups=new Map();
for(const row of rows){
  if(!groups.has(row.hash))groups.set(row.hash,[]);
  groups.get(row.hash).push(row.path);
}
const duplicates=[...groups.values()].filter(paths=>paths.length>1);
const upstream=path=>path.startsWith("upstream/");
const active=duplicates.filter(paths=>paths.some(path=>!upstream(path)));
const knownRemoved=[
 "tools/third_party/convx/network_storage_fixture.py",
 "tools/third_party/convx/LICENSE",
 "tools/third_party/convx/NOTICE",
 "third_party/convx-cupertino-motion/CupertinoTween.kt",
 "third_party/convx-cupertino-motion/LICENSE"
];
const tracked=new Set(rows.map(row=>row.path));
for(const path of knownRemoved)assert.ok(!tracked.has(path),"Duplicate reintroduced: "+path);
for(const path of ["upstream/convx/tools/network_storage_fixture.py","upstream/convx/LICENSE","upstream/convx/NOTICE","upstream/convx/core/hig/LICENSE","upstream/convx/core/hig/src/commonMain/kotlin/zone/ien/hig/CupertinoTween.kt"])assert.ok(tracked.has(path),"Canonical source missing: "+path);
console.log(JSON.stringify({trackedFiles:rows.length,duplicateGroups:duplicates.length,redundantPaths:duplicates.reduce((n,g)=>n+g.length-1,0),groupsTouchingActiveTree:active,upstreamOnlyGroups:duplicates.filter(g=>g.every(upstream)),note:"Identical Git blobs are stored once; paths may be required for independent builds, licenses and platform resources. No automatic deletion."},null,2));
