// SPDX-License-Identifier: GPL-3.0-only
// Adapted from BitChord web/app/src/addons/format.ts, revision
// 06b658585891248bb7dafa117000b22540a96673. Copyright BitChord contributors.
// Modified 2026-12-07: classify only explicit MIME/codec evidence.
// A container name or marketing label never proves bit-exact audio.
export type DeclaredAudioQuality="lossless-format"|"lossy-format"|"unknown";
const LOSSLESS=new Set(["flac","alac","pcm","lpcm","1","pcm_s16le","pcm_s24le","pcm_s32le"]);
const LOSSY=new Set(["mp3","aac","opus","vorbis","mp4a.40.2","mp4a.40.5","mp4a.40.29","ac-3","ec-3"]);
export function declaredAudioQuality(mimeType:unknown):DeclaredAudioQuality{
  if(typeof mimeType!=="string"||mimeType.length>256)return "unknown";
  const mime=mimeType.trim().toLowerCase(),parts=mime.split(";");
  const base=parts.shift()?.trim();
  if(!base?.startsWith("audio/"))return "unknown";
  const codecParts=parts.map(part=>/^codecs\s*=\s*(?:"([^"]+)"|([^"\s]+))$/.exec(part.trim())).filter(Boolean);
  if(codecParts.length>1)return "unknown";
  if(codecParts.length===1){
    const m=codecParts[0]!,codecs=(m[1]??m[2]).split(",").map(c=>c.trim());
    if(codecs.length!==1)return "unknown";
    const codec=codecs[0];
    if(LOSSLESS.has(codec)&&(
      codec==="flac"&&["audio/flac","audio/x-flac","audio/ogg","audio/mp4"].includes(base)||
      codec==="alac"&&["audio/mp4","audio/x-m4a","audio/alac"].includes(base)||
      !["flac","alac"].includes(codec)&&["audio/wav","audio/x-wav","audio/wave","audio/aiff","audio/x-aiff","audio/l16","audio/l24"].includes(base)
    ))return "lossless-format";
    if(LOSSY.has(codec))return "lossy-format";
    return "unknown";
  }
  if(parts.some(part=>/^\s*codecs\b/i.test(part)))return "unknown";
  if(["audio/flac","audio/x-flac","audio/alac","audio/l16","audio/l24"].includes(base))return "lossless-format";
  if(["audio/mpeg","audio/mp3","audio/aac","audio/opus","audio/vorbis"].includes(base))return "lossy-format";
  return "unknown";
}
