import { useState, type ImgHTMLAttributes } from "react";
import { webpArtworkSrcSet } from "../domain/artworkFormats";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"srcSet"> & {src:string};

/** Choose a smaller WebP when the provider supports it, with the original as fallback. */
export function ArtworkImage(props: Props) {
  return <ArtworkRequest key={props.src} {...props}/>;
}

function ArtworkRequest({ src, alt="", loading="lazy", decoding="async", onError, ...rest }: Props) {
  const [useOriginal, setUseOriginal] = useState(false);
  const srcSet = useOriginal ? undefined : webpArtworkSrcSet(src);
  return <img {...rest} src={src} srcSet={srcSet} alt={alt} loading={loading}
    decoding={decoding} referrerPolicy="no-referrer"
    onError={event => { if (srcSet) setUseOriginal(true); else onError?.(event); }}/>;
}
