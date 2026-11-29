import {useEffect,useRef,useState} from "react";
import {getMoodShelves,type MusicMoodCategory,type Shelf} from "../api/ytmusic";
import {ArtworkImage} from "./ArtworkImage";
import {iconUrl} from "./icons";

export function ExploreMoodGrid({categories,cache,onSelect}:{
  categories:MusicMoodCategory[];cache:Map<string,Shelf[]>;onSelect:(category:MusicMoodCategory)=>void;
}) {
  const grid=useRef<HTMLDivElement>(null);
  const [,refresh]=useState(0);
  useEffect(()=>{
    const root=grid.current;
    if(!root || !categories.length) return;
    const controller=new AbortController();
    const visible=new Set<HTMLElement>();
    let pending=0;
    // Only request artwork for tiles close to the viewport. Reserve capacity for playback and navigation.
    function loadVisible(){
      if(controller.signal.aborted) return;
      for(const tile of visible){
        if(pending>=2) break;
        visible.delete(tile);observer.unobserve(tile);
        const params=tile.dataset.mood;
        if(!params || cache.has(params)) continue;
        pending++;
        void getMoodShelves(params,controller.signal).then(shelves=>{
          if(!controller.signal.aborted){cache.set(params,shelves);refresh(value=>value+1);}
        }).catch(()=>{/* The category remains browsable when its artwork is unavailable. */})
          .finally(()=>{pending--;loadVisible();});
      }
    }
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const tile=entry.target as HTMLElement;
        if(entry.isIntersecting)visible.add(tile);else visible.delete(tile);
      }
      loadVisible();
    },{rootMargin:"80px"});
    root.querySelectorAll<HTMLElement>("[data-mood]").forEach(tile=>observer.observe(tile));
    return ()=>{controller.abort();observer.disconnect();};
  },[cache,categories]);
  return <div className="provider-mood-grid" ref={grid}>
    {categories.map(category=>{
      const cover=cache.get(category.params)?.flatMap(s=>s.cards??[]).find(card=>card.artwork)?.artwork;
      return <button type="button" key={category.params} data-mood={category.params}
        className="provider-mood-tile" onClick={()=>onSelect(category)}>
        {cover&&<ArtworkImage className="mood-photo" src={cover} sizes="240px" loading="lazy"/>}
        <span>{category.group}</span><strong>{category.title}</strong>
        <img className="nav-symbol" src={iconUrl("chevron-right")} alt=""/>
      </button>;
    })}
  </div>;
}
