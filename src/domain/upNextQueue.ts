/** Deterministic, non-mutating Up Next operations.
 * The selected media ID remains a stable logical cursor even after reorder.
 * Providers do not receive playlist modifications: this is an in-app queue.
 */
export function moveInQueue<T extends {id:string}>(
  items: readonly T[], sourceIndex:number, destinationIndex:number,
): T[] {
  if (!Number.isSafeInteger(sourceIndex) || !Number.isSafeInteger(destinationIndex) ||
      sourceIndex < 0 || destinationIndex < 0 ||
      sourceIndex >= items.length || destinationIndex >= items.length ||
      sourceIndex === destinationIndex) return [...items];
  const result=[...items];
  const [item]=result.splice(sourceIndex,1);
  result.splice(destinationIndex,0,item);
  return result;
}
export function removeFromUpNext<T extends {id:string}>(
  items:readonly T[],index:number,playingId:string|null,
): T[] {
  if (!Number.isSafeInteger(index) || index<0 || index>=items.length ||
      items[index].id===playingId) return [...items];
  return items.filter((_,i)=>i!==index);
}
