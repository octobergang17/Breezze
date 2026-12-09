import {useMemo,useState} from "react";
import {EQ_PRESETS,equalizerFrequencies,resizeEqualizerBands,matchingPreset,normalizeEqualizer,type EqualizerSettings,type EqualizerPreset} from "../player/equalizer";

const key=(profileId:string)=>"breezze.eq.v1."+encodeURIComponent(profileId);
function load(profileId:string):EqualizerSettings{
  try{return normalizeEqualizer(JSON.parse(localStorage.getItem(key(profileId))??"null"));}
  catch{return normalizeEqualizer(null);}
}
export function useEqualizerPreferences(profileId:string){
  const [edits,setEdits]=useState<Record<string,EqualizerSettings>>({});
  const settings=useMemo(()=>Object.hasOwn(edits,profileId)?edits[profileId]:load(profileId),[edits,profileId]);
  function update(value:EqualizerSettings){
    const next=normalizeEqualizer(value);
    setEdits(previous=>({...previous,[profileId]:next}));
    try{localStorage.setItem(key(profileId),JSON.stringify(next));}catch{/* local storage unavailable */}
  }
  return {settings,update};
}
export function EqualizerPreferences({settings,update}:{settings:EqualizerSettings;update:(value:EqualizerSettings)=>void}){
  const preset=matchingPreset(settings.bands);
  return <section className="setting-group" aria-label="Audio equalizer">
    <h3>Equalizer</h3>
    <p>Shape the sound of your next local audio recording. Remote catalog streams remain unchanged. Settings are saved on this device for this profile.</p>
    <label className="setting-row"><span>Enable equalizer</span><input type="checkbox" checked={settings.enabled} onChange={event=>update({...settings,enabled:event.target.checked})}/></label>
    <label className="setting-row"><span>Frequency bands</span><select aria-label="Equalizer frequency bands" value={settings.bands.length} disabled={!settings.enabled} onChange={event=>update({...settings,bands:resizeEqualizerBands(settings.bands,event.target.value==="10"?10:7)})}><option value={7}>7 bands (classic)</option><option value={10}>10 bands (advanced)</option></select></label>
    <label className="setting-row"><span>Equalizer preset</span><select value={preset} disabled={!settings.enabled} onChange={event=>{
      const name=event.target.value as EqualizerPreset;
      if(Object.hasOwn(EQ_PRESETS,name))update({...settings,bands:resizeEqualizerBands(EQ_PRESETS[name],settings.bands.length===10?10:7)});
    }}>
      <option value="Custom" disabled>Custom</option>
      {Object.keys(EQ_PRESETS).map(name=><option key={name} value={name}>{name}</option>)}
    </select></label>
    <div className="eq-bands">
      {equalizerFrequencies(settings.bands).map((hz,i)=>{
        const label=hz>=1000?hz/1000+" kHz":hz+" Hz";
        return <label key={hz} className="setting-row"><span>{label}<small>{settings.bands[i]>0?"+":""}{settings.bands[i]} dB</small></span>
          <input type="range" min={-12} max={12} step={.5} aria-label={label+" equalizer gain"} disabled={!settings.enabled}
            value={settings.bands[i]} onChange={event=>update({...settings,bands:settings.bands.map((value,j)=>i===j?Number(event.target.value):value)})}/></label>;
      })}
    </div>
    <button className="action" type="button" disabled={!settings.enabled} onClick={()=>update({...settings,bands:settings.bands.map(()=>0)})}>Reset equalizer</button>
    <small>Boosted curves use automatic gain attenuation to preserve headroom.</small>
  </section>;
}
