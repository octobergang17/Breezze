import {test} from "node:test";
import assert from "node:assert/strict";
import {EQ_FREQUENCIES,EQ_PRESETS,normalizeEqualizer,matchingPreset,equalizerActive,migrateEqualizerBands} from "../player/equalizer.ts";
test("ten octave-spaced bands and all existing preset names are retained",()=>{
  assert.deepEqual(EQ_FREQUENCIES,[31,62,125,250,500,1000,2000,4000,8000,16000]);
  assert.equal(Object.keys(EQ_PRESETS).length,16);
  for(const [name,bands] of Object.entries(EQ_PRESETS)){
    assert.equal(bands.length,10);assert.equal(matchingPreset(bands),name);
    assert.ok(bands.every(v=>Math.abs(v)<=12));
  }
  assert.equal(matchingPreset(Array(10).fill(7)),"Custom");
});
test("legacy settings migrate instead of silently resetting",()=>{
  const migrated=normalizeEqualizer({enabled:true,bands:[6,4,1.5,0,0,0,0]});
  assert.equal(migrated.enabled,true);
  assert.equal(matchingPreset(migrated.bands),"Bass boost");
  assert.equal(migrated.bands[0],6);
  assert.equal(migrated.bands[9],0);
  assert.deepEqual(normalizeEqualizer(migrated),migrated);
  assert.deepEqual(migrateEqualizerBands([1,2]),Array(10).fill(0));
});
test("invalid values are bounded and flat/off never attach an unnecessary graph",()=>{
  assert.deepEqual(normalizeEqualizer(null),{enabled:false,bands:Array(10).fill(0)});
  assert.deepEqual(normalizeEqualizer({enabled:true,bands:[99,-99,NaN,Infinity,1.3,"4",0,0,0,0]}),
    {enabled:true,bands:[12,-12,0,0,1.5,0,0,0,0,0]});
  assert.equal(equalizerActive(normalizeEqualizer({enabled:true,bands:Array(10).fill(0)})),false);
  assert.equal(equalizerActive(normalizeEqualizer({enabled:false,bands:EQ_PRESETS.Rock})),false);
  assert.equal(equalizerActive(normalizeEqualizer({enabled:true,bands:EQ_PRESETS.Rock})),true);
});
