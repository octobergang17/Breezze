import { useEffect, useState } from "react";

/** Decode the next cover before fading between the two most recent covers. */
export function AmbientArtwork({src}: {src: string}) {
  const [layers, setLayers] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    const cover = new Image();
    cover.referrerPolicy = "no-referrer";
    cover.onload = async () => {
      try { await cover.decode(); } catch { /* Already loaded on older WebViews. */ }
      if (current) setLayers(old => old[0] === src ? old : [src,...old.slice(0,1)]);
    };
    cover.src = src;
    return () => { current = false; cover.onload = null; };
  }, [src]);
  return <div className="art-ambient" aria-hidden="true">
    {layers.map((url,index) => <img key={url} src={url} alt="" referrerPolicy="no-referrer"
      className={index === 0 ? "visible" : ""}/>)}
  </div>;
}
