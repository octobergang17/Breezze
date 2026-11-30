import type { ImgHTMLAttributes } from "react";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"srcSet"> & {src:string};

/** Use the same public cover at a size appropriate for its actual placement. */
export function ArtworkImage({src,alt="",...rest}: Props) {
  let srcSet: string | undefined;
  if (/^https:\/\/[a-z0-9-]+\.(?:googleusercontent\.com|ggpht\.com)\/[^?#]+=(?:w\d+-h\d+|s\d+)(?:-[\w-]+)?$/i.test(src)) {
    const sizes = [320,640,1000];
    srcSet = sizes.map(width=>src.replace(/=(?:w\d+-h\d+|s\d+)(?=-|$)/,
      match=>match.startsWith("=s")?"=s"+width:"=w"+width+"-h"+width)+" "+width+"w").join(", ");
  }
  return <img {...rest} src={src} srcSet={srcSet} alt={alt} referrerPolicy="no-referrer"
    onError={event=>{if(event.currentTarget.srcset) event.currentTarget.removeAttribute("srcset");}}/>;
}
