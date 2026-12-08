/** Adapted from BitChord's QueueTimeline.ts (GPL-3.0): preserve upcoming
 * manually queued tracks when changing context; manual tracks precede radio.
 * Breezze retains its unique recording IDs and bounded queue contract. */
type Track={id:string};
export function manualUpcoming<T extends Track>(queue:readonly T[],cursor:string|null,manual:ReadonlySet<string>):T[]{
  const index=queue.findIndex(t=>t.id===cursor);
  return index<0?[]:queue.slice(index+1).filter(t=>manual.has(t.id));
}
export function withManualQueue<T extends Track>(context:readonly T[],selected:T,manual:readonly T[],max=100):T[]{
  const limit=Number.isSafeInteger(max)&&max>0?max:100;
  const index=context.findIndex(t=>t.id===selected.id);
  const seen=new Set<string>([selected.id]),upcoming:T[]=[];
  for(const track of manual)if(!seen.has(track.id)&&upcoming.length<limit-1){seen.add(track.id);upcoming.push(track);}
  // Retain the most recent occurrence of each prior recording. Provider
  // refreshes can contain duplicates; history must not consume extra slots.
  const before:T[]=[], prior=new Set(seen);
  for(let i=index-1;i>=0;i--){
    const track=context[i];
    if(!prior.has(track.id)){prior.add(track.id);before.unshift(track);}
  }
  const after=(index<0?context:context.slice(index+1)).filter(t=>!seen.has(t.id));
  const earlier=before.slice(-Math.min(before.length,limit-1-upcoming.length));
  const history=limit-1-upcoming.length===0?[]:earlier;
  const result=[...history,selected,...upcoming],unique=new Set(result.map(t=>t.id));
  for(const track of after){if(result.length>=limit)break;if(!unique.has(track.id)){unique.add(track.id);result.push(track);}}
  return result;
}
export function insertManual<T extends Track>(queue:readonly T[],cursor:string|null,items:readonly T[],manual:ReadonlySet<string>,next:boolean,max=100):T[]{
  const index=queue.findIndex(t=>t.id===cursor);
  if(index<0)return [...queue];
  const result=[...queue],processed=new Set<string>();
  let at=index+1;
  if(!next)while(at<result.length&&manual.has(result[at].id))at++;
  for(const track of items){
    if(!track.id||processed.has(track.id))continue;
    processed.add(track.id);
    const existing=result.findIndex(t=>t.id===track.id);
    if(existing>=0){
      // Keep played history untouched and preserve the caller's batch order,
      // including a mix of already queued and newly added recordings.
      if(!next||existing<at)continue;
      if(existing!==at){result.splice(existing,1);result.splice(at,0,track);}
      at++;
      continue;
    }
    if(result.length>=max)continue;
    result.splice(at++,0,track);
  }
  return result;
}
export function shuffleContext<T extends Track>(queue:readonly T[],index:number,manual:ReadonlySet<string>,shuffle:(tracks:T[],index:number)=>T[]):T[]{
  if(!Number.isSafeInteger(index)||index<0||index>=queue.length)return [...queue];
  const head=queue.slice(0,index+1),tail=queue.slice(index+1);
  const hand=tail.filter(t=>manual.has(t.id)),rest=tail.filter(t=>!manual.has(t.id));
  return [...head,...hand,...shuffle([queue[index],...rest],0).slice(1)];
}
