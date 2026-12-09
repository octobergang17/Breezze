// SPDX-License-Identifier: GPL-3.0-only
// Seven-band layout and preset values adapted from BitChord EqualizerCurve.kt
// and EqualizerPreset.kt at 06b658585891248bb7dafa117000b22540a96673.
// Copyright BitChord contributors. Modified 2026-12-07 for Web Audio and
// conservative full-boost attenuation without claiming a native peak limiter.
const LEGACY_EQ_FREQUENCIES=[60,150,400,1000,2500,6000,14000] as const;
export const EQ_FREQUENCIES=[31,62,125,250,500,1000,2000,4000,8000,16000] as const;
const LEGACY_EQ_PRESETS={
  Flat:[0,0,0,0,0,0,0],
  Acoustic:[3,1.5,0,1.5,2.5,2,1],
  "Bass boost":[6,4,1.5,0,0,0,0],
  "Bass cut":[-6,-4,-1.5,0,0,0,0],
  Vocal:[-3,-1.5,1,3.5,3,1,-1],
  "Treble boost":[0,0,0,0,1.5,3.5,5],
  "Treble cut":[0,0,0,0,-1.5,-3.5,-5],
  Loudness:[6,3.5,0,-1.5,-1,2,5],
  "Spoken word":[-5,-2.5,1.5,4,3.5,1.5,-2],
  Electronic:[5,3,-1,0,1,3,4],
  Rock:[4,2.5,-1,-1.5,1,3,3.5],
  "Hip-hop":[6,4,.5,-1,.5,2,2.5],
  Jazz:[3,1.5,0,1,1.5,2,2.5],
  Classical:[3,2,0,0,1,2.5,3],
  "Small speakers":[5,4,2,.5,0,-1,-2],
  "Late night":[3,1,0,1.5,1,-1,-3],
} as const;
export type EqualizerPreset=keyof typeof LEGACY_EQ_PRESETS;
const boundedGain=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?Math.round(Math.max(-12,Math.min(12,v))*2)/2:0;
/** Migrate stored seven-band curves in log-frequency space. This approximates
 * the requested gain curve, not an exact transfer-function equivalence. */
export function migrateEqualizerBands(bands:readonly unknown[]):number[]{
  if(bands.length!==LEGACY_EQ_FREQUENCIES.length)return EQ_FREQUENCIES.map(()=>0);
  const values=bands.map(boundedGain);
  return EQ_FREQUENCIES.map(hz=>{
    const right=LEGACY_EQ_FREQUENCIES.findIndex(old=>old>=hz);
    if(right===0)return values[0];
    if(right<0)return values[values.length-1];
    const left=right-1;
    const fraction=Math.log(hz/LEGACY_EQ_FREQUENCIES[left])/Math.log(LEGACY_EQ_FREQUENCIES[right]/LEGACY_EQ_FREQUENCIES[left]);
    return boundedGain(values[left]+fraction*(values[right]-values[left]));
  });
}
export const EQ_PRESETS=Object.fromEntries(Object.entries(LEGACY_EQ_PRESETS)
  .map(([name,bands])=>[name,migrateEqualizerBands(bands)])) as Record<EqualizerPreset,number[]>;
export interface EqualizerSettings {enabled:boolean;bands:number[]}
export function normalizeEqualizer(value:unknown):EqualizerSettings{
  const row=value&&typeof value==="object"?value as Partial<EqualizerSettings>:{};
  const bands=Array.isArray(row.bands)?(row.bands.length===EQ_FREQUENCIES.length?row.bands.map(boundedGain):migrateEqualizerBands(row.bands)):[...EQ_PRESETS.Flat];
  return {enabled:row.enabled===true,bands};
}
export function matchingPreset(bands:readonly number[]):EqualizerPreset|"Custom"{
  return (Object.keys(EQ_PRESETS) as EqualizerPreset[]).find(name=>bands.length===EQ_FREQUENCIES.length&&EQ_PRESETS[name].every((v,i)=>Math.abs(v-bands[i])<.05))??"Custom";
}
export function equalizerActive(settings:EqualizerSettings):boolean{
  return settings.enabled&&settings.bands.some(v=>v!==0);
}
export function createEqualizerChain(context:BaseAudioContext,settings:EqualizerSettings){
  const normalized=normalizeEqualizer(settings);
  const nodes=EQ_FREQUENCIES.map((hz,i)=>{
    const filter=context.createBiquadFilter();
    filter.type=i===0?"lowshelf":i===EQ_FREQUENCIES.length-1?"highshelf":"peaking";
    filter.frequency.value=Math.min(hz,context.sampleRate*.45);
    filter.Q.value=1;
    filter.gain.value=normalized.enabled?normalized.bands[i]:0;
    return filter;
  });
  const output=context.createGain();
  // Sample the actual digital cascade, rather than treating overlapping bands
  // as independent. Full attenuation + 1 dB margin when boosting.
  const frequencies=Float32Array.from({length:128},(_,i)=>20*Math.pow(Math.min(20000,context.sampleRate*.49)/20,i/127));
  const sums=new Float64Array(frequencies.length);
  const magnitude=new Float32Array(frequencies.length),phase=new Float32Array(frequencies.length);
  for(const filter of nodes){
    filter.getFrequencyResponse(frequencies,magnitude,phase);
    for(let i=0;i<sums.length;i++)sums[i]+=20*Math.log10(Math.max(1e-12,magnitude[i]));
  }
  const peak=Math.max(0,...sums);
  const attenuation=Number.isFinite(peak)?(peak>.01?peak+1:0):normalized.bands.reduce((sum,v)=>sum+Math.max(0,v),0);
  output.gain.value=Math.pow(10,-attenuation/20);
  nodes.forEach((node,i)=>node.connect(nodes[i+1]??output));
  return {input:nodes[0],output,nodes,dispose(){for(const node of nodes)node.disconnect();output.disconnect();}};
}
