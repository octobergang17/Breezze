import { createContext, useContext, useMemo, useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { webpArtworkSrcSet } from "../domain/artworkFormats";

const DataSaver = createContext(false);

export function ArtworkDataSaver({ enabled, children }: {enabled:boolean; children:ReactNode}) {
  return <DataSaver.Provider value={enabled}>{children}</DataSaver.Provider>;
}

export const useArtworkDataSaver = () => useContext(DataSaver);

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"srcSet"> & {src:string};

/** Choose a smaller WebP when the provider supports it, with the original as fallback. */
export function ArtworkImage(props: Props) {
  return <ArtworkRequest key={props.src} {...props}/>;
}

function ArtworkRequest({ src, alt="", loading="lazy", decoding="async", onError, ...rest }: Props) {
  const [useOriginal, setUseOriginal] = useState(false);
  const compact = useArtworkDataSaver();
  const variants = useMemo(() => webpArtworkSrcSet(src, compact ? 256 : undefined), [src,compact]);
  const srcSet = useOriginal ? undefined : variants;
  return <img {...rest} src={src} srcSet={srcSet} alt={alt} loading={loading}
    decoding={decoding} referrerPolicy="no-referrer"
    onError={event => { if (srcSet) setUseOriginal(true); else onError?.(event); }}/>;
}
