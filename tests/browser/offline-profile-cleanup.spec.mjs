import {test,expect} from "@playwright/test";

test("removing a profile atomically deletes its imported media but preserves another profile",async({page})=>{
  await page.goto("/");
  const result=await page.evaluate(async()=>{
    const {importLocalMedia,listLocalMedia,openLocalMedia,removeProfileLocalMedia}=await import("/src/offline/offlineMedia.ts");
    const first=await importLocalMedia(new File(["audio"],"first.mp3",{type:"audio/mpeg"}),"offline-profile-a");
    const second=await importLocalMedia(new File(["video"],"second.mp4",{type:"video/mp4"}),"offline-profile-a");
    const keep=await importLocalMedia(new File(["keep"],"keep.mp3",{type:"audio/mpeg"}),"offline-profile-b");
    await removeProfileLocalMedia("offline-profile-a");
    await removeProfileLocalMedia("offline-profile-a");
    const remaining=await listLocalMedia("offline-profile-a");
    const other=await listLocalMedia("offline-profile-b");
    const saved=await openLocalMedia(keep.id,"offline-profile-b");
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open("breezze.v8.offline-media",1);
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    try{
      const keys=await new Promise((resolve,reject)=>{
        const request=db.transaction("media","readonly").objectStore("media").getAllKeys();
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      return {remaining:remaining.length,other:other.map(x=>x.id),keep:keep.id,bytes:await saved.blob.text(),
        deleted:!keys.includes(first.id)&&!keys.includes(second.id),preserved:keys.includes(keep.id)};
    }finally{db.close();}
  });
  expect(result).toEqual({remaining:0,other:[result.keep],keep:result.keep,bytes:"keep",deleted:true,preserved:true});
});
