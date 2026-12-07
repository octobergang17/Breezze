// SPDX-License-Identifier: GPL-3.0-only
// Adapted from BitChord CrossfadeController.kt, 06b658585891248bb7dafa117000b22540a96673.
// Copyright BitChord contributors. Modified 2026-12-07 for browser gain and volume bounds.
const clamp=(value:number)=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
export function crossfadeHeadroom(incoming:number,outgoing:number):number {
  const sum=clamp(incoming)+clamp(outgoing);
  return sum<=1?1:1/sum;
}
export function crossfadeGains(progress:number,volume:number){
  const p=clamp(progress),level=clamp(volume);
  const incoming=Math.sin(p*Math.PI/2)*level;
  const outgoing=Math.cos(p*Math.PI/2)*level;
  const trim=crossfadeHeadroom(incoming,outgoing);
  return {incoming:incoming*trim,outgoing:outgoing*trim};
}
