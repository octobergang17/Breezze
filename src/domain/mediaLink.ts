import {isArchiveTrackId} from "./providerTrackId.ts";

type SourceLink =
  | {provider:"youtube";id:string;startSeconds:number}
  | {provider:"internet_archive";id:string}
  | {provider:"soundcloud";url:string};
const youtubeHosts=new Set(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","www.youtube-nocookie.com","youtube-nocookie.com"]);
const videoId=/^[A-Za-z0-9_-]{11}$/;

export function looksLikeMediaLink(text:string) {
  return /^(?:[a-z][a-z0-9+.-]*:\/\/|https?:|file:|data:|javascript:|ftp:|www\.)/i.test(text.trim());
}
function startSeconds(value:string|null):number {
  if(value===null)return 0;
  const match=/^(?:(\d{1,2})h)?(?:(\d{1,4})m)?(?:(\d{1,5})s)?$/.exec(value);
  const seconds=/^\d{1,5}$/.test(value)?Number(value):match
    ? Number(match[1]??0)*3600+Number(match[2]??0)*60+Number(match[3]??0):0;
  return seconds>=0&&seconds<=86_400?seconds:0;
}

/** Allowlisted share links only. Never fetch or embed a user-supplied raw URL. */
export function parseMediaLink(text:string):SourceLink|null {
  const input=text.trim();
  if(input.length>2048||/[\s\\\u0000-\u001f]/.test(input)||/(?:\/\.\.?(?:\/|[?#]|$)|%2e)/i.test(input))return null;
  let url:URL;
  try{url=new URL(input);}catch{return null;}
  if(url.protocol!=="https:"||url.username||url.password||url.port)return null;
  const host=url.hostname;
  const path=url.pathname.replace(/\/$/,"");
  let id:string|undefined;
  if(host==="youtu.be")id=/^\/([A-Za-z0-9_-]{11})$/.exec(path)?.[1];
  else if(youtubeHosts.has(host)){
    if(path==="/watch"&&host!=="youtube-nocookie.com"&&host!=="www.youtube-nocookie.com"){
      const values=url.searchParams.getAll("v");
      if(values.length===1)id=values[0];
    }else {
      const entry=/^\/(shorts|embed|live)\/([A-Za-z0-9_-]{11})$/.exec(path);
      if(entry&&(!host.endsWith("youtube-nocookie.com")||entry[1]==="embed"))id=entry[2];
    }
  }else if(host==="archive.org"||host==="www.archive.org"){
    const item=/^\/details\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})$/.exec(path)?.[1];
    if(item&&isArchiveTrackId("archive:"+item))return {provider:"internet_archive",id:"archive:"+item};
  }else if(host==="soundcloud.com"||host==="www.soundcloud.com"){
    const track=/^\/([a-z0-9_-]+\/[a-z0-9_-]+)$/i.exec(path)?.[1];
    if(track&&!/\/sets$/i.test(track))return {provider:"soundcloud",url:"https://soundcloud.com/"+track};
  }
  return id&&videoId.test(id)
    ? {provider:"youtube",id,startSeconds:startSeconds(url.searchParams.get("t")??url.searchParams.get("start"))}:null;
}
