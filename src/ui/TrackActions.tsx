import {createContext,useContext} from "react";
import type {Track} from "../api/ytmusic";
import {iconUrl} from "./icons";
export const TrackActionsContext=createContext<((track:Track)=>void)|null>(null);
export function TrackActionsButton({track,className=""}:{track:Track;className?:string}){
  const open=useContext(TrackActionsContext);
  return open?<button type="button" className={"icon-plain track-more "+className}
    aria-label={"More options for "+track.title} aria-haspopup="dialog" onClick={()=>open(track)}>
    <img className="nav-symbol" src={iconUrl("ellipsis")} alt=""/>
  </button>:null;
}
