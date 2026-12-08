/** GPL-3.0-only. Convx AlbumGradient.kt design port (00377fe3b6ff63dfaa8abb385c6035eb137a596f).
 * Copyright Convx contributors. Browser pixel sampling is Breezze's implementation.
 * Caller supplies at most a 24×24 decoded image; never reads media audio.
 */
export type ArtworkTint = readonly [string,string];

export function artworkTint(pixels: ArrayLike<number>, width: number, height: number): ArtworkTint | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 24 || height > 24 || pixels.length !== width * height * 4) return null;
  const bands = [[0,0,0,0],[0,0,0,0]];
  for (let i=0;i<pixels.length;i+=4) {
    const [r,g,b,a]=[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]];
    if (![r,g,b,a].every(v=>Number.isFinite(v)&&v>=0&&v<=255) || a<128) continue;
    const max=Math.max(r,g,b),min=Math.min(r,g,b);
    if (max<24) continue;
    const weight=(0.2+(max-min)/255)*a/255;
    const band=bands[Math.floor(i/4/width)<height/2?0:1];
    band[0]+=r*weight;band[1]+=g*weight;band[2]+=b*weight;band[3]+=weight;
  }
  const color=(v:number[])=>v[3]>0?v.slice(0,3).map(x=>Math.round(x/v[3])).join(","):null;
  const top=color(bands[0]),bottom=color(bands[1]);
  if (!top&&!bottom) return null;
  return [top||bottom!,bottom||top!];
}
