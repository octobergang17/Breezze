import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyLibrary,toggleFavorite,currentProfile } from "./localLibrary.ts";
import {
  validateCloudConfig,cloudLibraryDocument,readCloudLibraryDocument,
  uploadCloudLibrary,downloadCloudLibrary,deleteCloudLibrary,
} from "../cloud/cloudLibrary.ts";

const publicKey="sb_publishable_abcdefghijklmnopqrstuvwxyz";
test("cloud configuration permits HTTPS public keys but rejects service-role secrets",()=>{
  assert.deepEqual(validateCloudConfig("https://breezze.supabase.co",publicKey),{
    url:"https://breezze.supabase.co",publishableKey:publicKey,
  });
  assert.equal(validateCloudConfig("http://breezze.supabase.co",publicKey),null);
  assert.equal(validateCloudConfig("https://user@breezze.supabase.co",publicKey),null);
  assert.equal(validateCloudConfig("https://breezze.supabase.co/?x=1",publicKey),null);
  assert.equal(validateCloudConfig("https://breezze.supabase.co",
    "sb_secret_abcdefghijklmnopqrstuvwxyz"),null);
  const encode=(role:string)=>{
    const header=btoa(JSON.stringify({alg:"HS256"}));
    const payload=btoa(JSON.stringify({role}));
    return header+"."+payload+".sig";
  };
  assert.ok(validateCloudConfig("https://breezze.supabase.co",encode("anon")));
  assert.equal(validateCloudConfig("https://breezze.supabase.co",encode("service_role")),null);
});
test("cloud snapshot is a V8 library only, never personal service credentials",()=>{
  const track={id:"dQw4w9WgXcQ",title:"Real song",artist:"Real artist",artwork:null};
  const library=toggleFavorite(emptyLibrary(),track);
  const document=cloudLibraryDocument(library);
  assert.deepEqual(currentProfile(document).favorites.map(x=>x.title),["Real song"]);
  assert.equal(JSON.stringify(document).includes("service_role"),false);
  assert.deepEqual(readCloudLibraryDocument(document),document);
});
test("cloud restore refuses corrupt/wrong-version/oversized snapshots",()=>{
  for(const invalid of [null,{},[],{version:1,profiles:[]},
    {version:2,profiles:[],activeId:"someone"},
    {version:2,profiles:[{id:"abc",name:"x"}],activeId:"wrong"},
    {version:2,profiles:[{id:"abc",name:"x"},{id:"abc",name:"duplicate"}],activeId:"abc"}]){
    assert.throws(()=>readCloudLibraryDocument(invalid),
      /Cloud|profile/i);
  }
});
test("sync uses Auth-verified owner id, one private row and never sends audio data",async()=>{
  const library=emptyLibrary();
  const calls:{user_id?:string;document?:unknown;updated_at?:string}[]=[];
  const owner="b64d9c7a-0930-4d20-9d8c-84b4fe4b5b31";
  const client={
    auth:{getUser:async()=>({data:{user:{id:owner}},error:null})},
    from:(table:string)=>{
      assert.equal(table,"breezze_library_snapshots");
      return {
        upsert:async(row:typeof calls[number],options:{onConflict:string})=>{
          assert.equal(options.onConflict,"user_id");
          calls.push(row);return {error:null};
        },
        select:(field:string)=>{
          assert.equal(field,"document");
          return {eq:(key:string,id:string)=>{
            assert.equal(key,"user_id");
            assert.equal(id,owner);
            return {maybeSingle:async()=>({
              data:{document:library},error:null,
            })};
          }};
        },
      };
    },
  } as unknown as SupabaseClient;
  await uploadCloudLibrary(client,library);
  assert.equal(calls.length,1);
  assert.equal(calls[0].user_id,owner);
  assert.deepEqual(calls[0].document,cloudLibraryDocument(library));
  assert.deepEqual(await downloadCloudLibrary(client),library);
});
test("cloud operations reject unauthenticated users before modifying snapshots",async()=>{
  const client={auth:{getUser:async()=>({data:{user:null},error:null})}} as unknown as SupabaseClient;
  await assert.rejects(uploadCloudLibrary(client,emptyLibrary()),/Sign in/i);
  await assert.rejects(downloadCloudLibrary(client),/Sign in/i);
});


test("cloud projection strips arbitrary imported provider fields from every track list",()=>{
  const library=emptyLibrary();
  const row={id:"abcdefghijk",title:"Recording",artist:"Artist",artwork:null,duration:"2:05",streamUrl:"https://private.example/stream",authHeaders:{cookie:"not-metadata"}};
  const profile=library.profiles[0];profile.favorites=[row];profile.history=[row];profile.savedTracks=[row];
  const document=cloudLibraryDocument(library);
  assert.equal(document.profiles[0].favorites[0].duration,"2:05");
  assert.doesNotMatch(JSON.stringify(document),/authHeaders|streamUrl|not-metadata|private.example/);
});

test("cloud restore rejects invalid profile identifiers instead of replacing profiles with Guest",()=>{
  const valid=emptyLibrary(),profile=currentProfile(valid);
  for(const id of ["   ","x".repeat(151)]){
    assert.throws(()=>readCloudLibraryDocument({...valid,activeId:id,profiles:[{...profile,id}]}),/Cloud profile data is invalid/);
    assert.throws(()=>readCloudLibraryDocument({...valid,profiles:[profile,{...profile,id}]}),/Cloud profile data is invalid/);
  }
  assert.deepEqual(readCloudLibraryDocument(valid),valid);
});
test("cloud actions cannot operate on a different account than the one confirmed by the user",async()=>{
  let calls=0;
  const client={auth:{getUser:async()=>({data:{user:{id:"different-account"}},error:null})},
    from:()=>{calls++;throw Error("unexpected database access");}} as unknown as SupabaseClient;
  await assert.rejects(uploadCloudLibrary(client,emptyLibrary(),"original-account"),/cloud account changed/i);
  await assert.rejects(downloadCloudLibrary(client,"original-account"),/cloud account changed/i);
  await assert.rejects(deleteCloudLibrary(client,"original-account"),/cloud account changed/i);
  assert.equal(calls,0);
});
