import {test} from "node:test";
import assert from "node:assert/strict";
import {EQ_FREQUENCIES,EQ_TEN_FREQUENCIES,EQ_PRESETS,resizeEqualizerBands,normalizeEqualizer,matchingPreset,equalizerActive} from "../player/equalizer.ts";
test("BitChord preset curves retain the original seven centres and gains",()=>{
  assert.deepEqual(EQ_FREQUENCIES,[60,150,400,1000,2500,6000,14000]);
  assert.equal(Object.keys(EQ_PRESETS).length,16);
  for(const [name,bands] of Object.entries(EQ_PRESETS)){
    assert.equal(bands.length,7);assert.equal(matchingPreset(bands),name);
    assert.ok(bands.every(v=>Math.abs(v)<=12));
  }
  assert.equal(matchingPreset([7,7,7,7,7,7,7]),"Custom");
});
test("malformed settings are bounded and flat/off never attach an unnecessary graph",()=>{
  assert.deepEqual(normalizeEqualizer(null),{enabled:false,bands:[0,0,0,0,0,0,0]});
  assert.deepEqual(normalizeEqualizer({enabled:true,bands:[99,-99,NaN,Infinity,1.3,"4",0]}),
    {enabled:true,bands:[12,-12,0,0,1.5,0,0]});
  assert.equal(equalizerActive(normalizeEqualizer({enabled:true,bands:[0,0,0,0,0,0,0]})),false);
  assert.equal(equalizerActive(normalizeEqualizer({enabled:false,bands:EQ_PRESETS.Rock})),false);
  assert.equal(equalizerActive(normalizeEqualizer({enabled:true,bands:EQ_PRESETS.Rock})),true);
});

test("advanced EQ preserves classic profiles and supports all ten controls",()=>{
  assert.equal(EQ_TEN_FREQUENCIES.length,10);
  for(const [name,curve] of Object.entries(EQ_PRESETS)){
    const bands=resizeEqualizerBands(curve,10);
    assert.equal(bands.length,10);
    assert.equal(matchingPreset(bands),name);
    assert.deepEqual(normalizeEqualizer({enabled:true,bands}).bands,bands);
  }
  const flat=resizeEqualizerBands(EQ_PRESETS.Flat,10);
  assert.equal(equalizerActive({enabled:true,bands:flat}),false);
  assert.deepEqual(resizeEqualizerBands(flat,7),[...EQ_PRESETS.Flat]);
  assert.equal(normalizeEqualizer({enabled:true,bands:[99,-99,0,0,0,0,0,0,0,0]}).bands[0],12);
});
