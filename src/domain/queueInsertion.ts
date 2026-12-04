type Item={id:string};
export function canInsert<T extends Item>(queue:readonly T[],cursorId:string|null,track:T,next:boolean,max=100):boolean {
  const cursor=queue.findIndex(t=>t.id===cursorId);
  const existing=queue.findIndex(t=>t.id===track.id);
  return cursor>=0&&(existing<0?queue.length<max:next&&existing>cursor+1);
}
export function insertTrack<T extends Item>(queue:readonly T[],cursorId:string|null,track:T,next:boolean,max=100):T[]{
  if(!canInsert(queue,cursorId,track,next,max))return [...queue];
  const items=[...queue];const existing=items.findIndex(t=>t.id===track.id);
  if(existing>=0)items.splice(existing,1);
  const cursor=items.findIndex(t=>t.id===cursorId);
  items.splice(next?cursor+1:items.length,0,track);
  return items;
}
