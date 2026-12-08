import { useEffect, useState } from "react";
import { webpArtworkVariants } from "../domain/artworkFormats";

/** Decode a bounded rendition of the next cover before fading it in. */
export function AmbientArtwork({src, full = false}: {src: string; full?: boolean}) {
  const [layers, setLayers] = useState<string[]>([]);
  // Keep the previous decoded layer underneath until the new one is opaque.
  useEffect(()=>{
    if(layers.length<2)return;
    const timer=window.setTimeout(()=>setLayers(old=>old[0]===layers[0]?old.slice(0,1):old),1000);
    return ()=>window.clearTimeout(timer);
  },[layers]);
  useEffect(() => {
    let current = true;
    const cover = new Image();
    cover.referrerPolicy = "no-referrer";
    cover.decoding = "async";
    const variants = webpArtworkVariants(src);
    const preferred = variants.find(({ width }) => !width || width >= 256)?.url ?? variants.at(-1)?.url ?? src;
    let selected = preferred;
    cover.onerror = () => {
      if (!current) return;
      if (selected !== src) {
        selected = src;
        cover.src = src;
      } else {
        setLayers([]);
      }
    };
    cover.onload = async () => {
      const loaded = selected;
      try { await cover.decode(); } catch { /* Already loaded on older WebViews. */ }
      if (current && selected === loaded && cover.naturalWidth > 0)
        setLayers(old => old[0] === loaded ? old : [loaded,...old.slice(0,1)]);
    };
    cover.src = preferred;
    return () => { current = false; cover.onload = null; cover.onerror = null; };
  }, [src]);
  const images = layers.map((url,index) => <img key={url} src={url} alt="" decoding="async" referrerPolicy="no-referrer"
    className={index === 0 ? "visible" : "previous-layer"}/>);
  return <div className={full ? "art-ambient art-ambient-full" : "art-ambient"} aria-hidden="true">
    {full ? <div className="art-ambient-field">{images}</div> : images}
  </div>;
}
