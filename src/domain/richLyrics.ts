// SPDX-License-Identifier: GPL-3.0-only
// Adapted from Convx TimedLyricsParser.kt, revision 00377fe3b6ff63dfaa8abb385c6035eb137a596f.
// Copyright Convx contributors. Modified 2026-12-07: TypeScript, bounded input,
// per-row rich/standard detection, strict timestamp validation and lossless text.
export interface LyricWord {text:string;startMs:number;endMs?:number}
export interface TimedLyricLine {text:string;startMs:number;endMs?:number;words?:LyricWord[];agent?:string;isBackground?:boolean}
const MAX_TIME=86400000;
const LINE=/^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]\s*/;
const TAG=/<(\d{1,3}):(\d{2})\.(\d{1,3})(?:\|(\d{1,3}):(\d{2})\.(\d{1,3}))?>/g;
function timestamp(m:string,s:string,f=""):number|null{
  const value=Number(m)*60000+Number(s)*1000+Number(f.padEnd(3,"0"));
  return Number(s)<60&&Number.isSafeInteger(value)&&value>=0&&value<=MAX_TIME?value:null;
}
function decode(text:string):string{
  return text.replace(/&(?:#x[0-9a-fA-F]+|#\d+|apos|quot|lt|gt|nbsp|amp);/g,entity=>{
    const named:Record<string,string>={"&apos;":"'","&quot;":'"',"&lt;":"<","&gt;":">","&nbsp;":" ","&amp;":"&"};
    if(!entity.startsWith("&#"))return named[entity]??entity;
    const n=entity.startsWith("&#x")?Number.parseInt(entity.slice(3,-1),16):Number(entity.slice(2,-1));
    return Number.isSafeInteger(n)&&n>=0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):entity;
  });
}
function vocalMarkers(text:string){
  const agent=/^\{agent:([^}]{1,80})\}\s*/.exec(text);
  if(agent)text=text.slice(agent[0].length);
  const background=/^\{bg\}\s*/.exec(text);
  if(background)text=text.slice(background[0].length);
  return {text,...(agent?{agent:agent[1]}:{}),...(background?{isBackground:true}:{})};
}
type RawWord={text:string;startMs:number;endMs?:number};
function validWords(words:RawWord[],lineStart:number,text:string,nextLine?:number):LyricWord[]|undefined{
  if(!words.length||words.length>200||words.map(w=>w.text).join("").trim()!==text.trim())return undefined;
  let last=-1;
  const result:LyricWord[]=[];
  for(let i=0;i<words.length;i++){
    const word=words[i],next=words[i+1]?.startMs??nextLine;
    if(!Number.isSafeInteger(word.startMs)||word.startMs<lineStart||word.startMs<last||word.startMs>MAX_TIME)return undefined;
    if(word.endMs!==undefined&&(!Number.isSafeInteger(word.endMs)||word.endMs<=word.startMs||word.endMs>MAX_TIME))return undefined;
    const bound=next!==undefined&&next>word.startMs?next:undefined;
    const end=word.endMs===undefined?bound:bound===undefined?word.endMs:Math.min(word.endMs,bound);
    result.push({...word,...(end!==undefined?{endMs:end}:{})});last=word.startMs;
  }
  return result;
}
function richWords(content:string):{text:string;words:RawWord[]}|null{
  const matches=[...content.matchAll(TAG)];
  if(!matches.length)return null;
  const words:RawWord[]=[];
  const plain=content.replace(TAG,"").trim();
  if(content.slice(0,matches[0].index).trim())return {text:plain,words:[]};
  for(let i=0;i<matches.length;i++){
    const m=matches[i],start=timestamp(m[1],m[2],m[3]);
    const end=m[4]!==undefined?timestamp(m[4],m[5],m[6]):undefined;
    if(start===null||end===null)return {text:plain,words:[]};
    const text=content.slice(m.index!+m[0].length,matches[i+1]?.index??content.length);
    if(text)words.push({text,startMs:start,...(end!==undefined?{endMs:end}:{})});
  }
  return {text:plain,words};
}
function companionWords(row:string):RawWord[]|undefined{
  if(!row.startsWith("<")||!row.endsWith(">")||row.length>20000)return undefined;
  const chunks=row.slice(1,-1).split("|"),words:RawWord[]=[];
  if(chunks.length>200)return undefined;
  for(const chunk of chunks){
    const m=/^(.+):(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(chunk);
    if(!m)return undefined;
    words.push({text:m[1],startMs:Math.round(Number(m[2])*1000),endMs:Math.round(Number(m[3])*1000)});
  }
  // Convx's separate word rows can omit spaces between tokens.
  return words.map((word,i)=>({...word,text:word.text+(i<words.length-1?" ":"")}));
}
/** Accept only source-provided timestamps. Unsupported text stays plain at the API boundary. */
export function parseTimedLyrics(input:string):TimedLyricLine[]{
  if(typeof input!=="string"||input.length>200000)return [];
  const rows=decode(input).split(/\r?\n/).map(row=>row.trim()).filter(Boolean).slice(0,800);
  const parsed:{line:TimedLyricLine;words?:RawWord[]}[]=[];
  for(let i=0;i<rows.length&&parsed.length<400;i++){
    let remaining=rows[i],match:RegExpExecArray|null;
    const times:number[]=[];
    while((match=LINE.exec(remaining))&&times.length<50){
      const time=timestamp(match[1],match[2],match[3]);
      if(time!==null)times.push(time);
      remaining=remaining.slice(match[0].length);
    }
    if(!times.length)continue;
    const markers=vocalMarkers(remaining),rich=richWords(markers.text);
    const text=(rich?.text??markers.text).trim();
    if(!text||text.length>400)continue;
    const words=times.length===1?(rich?.words??companionWords(rows[i+1]??"")):undefined;
    for(const startMs of times){
      if(parsed.length>=400)break;
      parsed.push({line:{text,startMs,...(markers.agent?{agent:markers.agent}:{}),...(markers.isBackground?{isBackground:true}:{})},words});
    }
  }
  parsed.sort((a,b)=>a.line.startMs-b.line.startMs);
  return parsed.map(({line,words},i)=>{
    const next=parsed.slice(i+1).find(row=>row.line.startMs>line.startMs)?.line.startMs;
    const timing=words&&validWords(words,line.startMs,line.text,next);
    return {...line,...(timing?{words:timing}:{})};
  });
}
export function wordProgress(word:LyricWord,positionMs:number):number{
  if(!Number.isFinite(positionMs)||positionMs<word.startMs)return 0;
  if(word.endMs===undefined)return 1;
  return Math.max(0,Math.min(1,(positionMs-word.startMs)/(word.endMs-word.startMs)));
}
