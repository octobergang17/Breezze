/** Convx ExpandableText.kt, GPL-3.0-only; adapted for Breezze web collections.
 * Actual measured overflow, accessible control, no fabricated descriptions.
 */
import {useId,useLayoutEffect,useRef,useState} from "react";

export function ExpandableDescription({text}:{text:string}) {
  return <Description key={text} text={text}/>;
}
function Description({text}:{text:string}) {
  const id=useId();
  const paragraph=useRef<HTMLParagraphElement>(null);
  const [expanded,setExpanded]=useState(false);
  const [overflow,setOverflow]=useState(false);
  useLayoutEffect(()=>{
    const node=paragraph.current;
    if(!node)return;
    const measure=()=>{
      const lineHeight=parseFloat(getComputedStyle(node).lineHeight);
      if(Number.isFinite(lineHeight))setOverflow(node.scrollHeight>lineHeight*3+2);
    };
    measure();
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(measure):null;
    observer?.observe(node);
    window.addEventListener("resize",measure);
    return ()=>{observer?.disconnect();window.removeEventListener("resize",measure);};
  },[expanded,text]);
  return <div className="expandable-description">
    <p ref={paragraph} id={id} className={"playlist-description"+(expanded?" is-expanded":"")}>{text}</p>
    {overflow&&<button type="button" className="action description-toggle" aria-expanded={expanded} aria-controls={id}
      onClick={()=>setExpanded(value=>!value)}>{expanded?"Show less":"Show more"}</button>}
  </div>;
}
