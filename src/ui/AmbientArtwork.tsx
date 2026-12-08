import { useEffect, useState } from "react";
import { webpArtworkVariants } from "../domain/artworkFormats";
import { artworkTint, type ArtworkTint } from "../domain/artworkTint";

/** Decode a bounded rendition of the next cover before fading it in. */
export function AmbientArtwork({src, full = false}: {src: string; full?: boolean}) {
  const [layers, setLayers] = useState<string[]>([]);
  const [tint, setTint] = useState<ArtworkTint | null>(null);
  useEffect(() => {
    let current = true;
    const cover = new Image();
    cover.referrerPolicy = "no-referrer";
    cover.decoding = "async";
    if (full) cover.crossOrigin = "anonymous";
    setTint(null);
    const variants = webpArtworkVariants(src);
    const preferred = variants.find(({ width }) => !width || width >= 256)?.url ?? variants.at(-1)?.url ?? src;
    let selected = preferred;
    cover.onerror = () => {
      if (!current) return;
      if (cover.crossOrigin === "anonymous") {
        cover.removeAttribute("crossorigin");
        cover.src = selected;
      } else if (selected !== src) {
        selected = src;
        cover.src = src;
      } else {
        setLayers([]);
      }
    };
    cover.onload = async () => {
      const loaded = selected;
      try { await cover.decode(); } catch { /* Already loaded on older WebViews. */ }
      if (current && selected === loaded && cover.naturalWidth > 0) {
        setLayers(old => old[0] === loaded ? old : [loaded,...old.slice(0,1)]);
        if (full && cover.crossOrigin === "anonymous") {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 24;
            const context = canvas.getContext("2d", {willReadFrequently:true});
            if (context) {
              context.drawImage(cover,0,0,24,24);
              setTint(artworkTint(context.getImageData(0,0,24,24).data,24,24));
            }
          } catch { /* Keep the existing blurred cover when pixels are unavailable. */ }
        }
      }
    };
    cover.src = preferred;
    return () => { current = false; cover.onload = null; cover.onerror = null; };
  }, [src, full]);
  const images = layers.map((url,index) => <img key={url} src={url} alt="" decoding="async" referrerPolicy="no-referrer"
    className={index === 0 ? "visible" : ""}/>);
  return <div className={full ? "art-ambient art-ambient-full" : "art-ambient"} aria-hidden="true">
    {full ? <div className="art-ambient-field">{images}{tint && <div key={tint.join("|")} className="art-ambient-tint" style={{background:`linear-gradient(180deg,rgba(${tint[0]},.5) 0%,rgba(${tint[1]},.3) 50%,#101015 100%)`}}/>}</div> : images}
  </div>;
}
