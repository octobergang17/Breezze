import {test,expect} from "@playwright/test";

test("BitChord equalizer curve changes an actual rendered signal",async({page})=>{
  await page.goto("/");
  const result=await page.evaluate(async()=>{
    const {createEqualizerChain,EQ_PRESETS}=await import("/src/player/equalizer.ts");
    const rate=48000,ctx=new OfflineAudioContext(1,rate,rate);
    const chain=createEqualizerChain(ctx,{enabled:true,bands:[...EQ_PRESETS["Bass boost"]]});
    const buffer=ctx.createBuffer(1,rate,rate),samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=.1*(Math.sin(2*Math.PI*30*i/rate)+Math.sin(2*Math.PI*1000*i/rate));
    const source=ctx.createBufferSource();source.buffer=buffer;source.connect(chain.input);chain.output.connect(ctx.destination);source.start();
    const output=(await ctx.startRendering()).getChannelData(0);
    const amplitude=(hz)=>{let x=0,y=0;for(let i=rate/2;i<rate;i++){x+=output[i]*Math.cos(2*Math.PI*hz*i/rate);y+=output[i]*Math.sin(2*Math.PI*hz*i/rate);}return 4*Math.hypot(x,y)/rate;};
    return {ratio:amplitude(30)/amplitude(1000),headroom:chain.output.gain.value,filters:chain.nodes.length};
  });
  expect(result.filters).toBe(7);
  expect(result.ratio).toBeGreaterThan(1.4);
  expect(result.headroom).toBeLessThan(1);
});

test("local player uses one graph with selected EQ and profile settings persist",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    localStorage.setItem("breezze.spatialMode","off");
    window.eqGraphCount=0;
    window.eqNodes=[];
    const createSource=AudioContext.prototype.createMediaElementSource;
    const createFilter=AudioContext.prototype.createBiquadFilter;
    AudioContext.prototype.createMediaElementSource=function(element){window.eqGraphCount++;return createSource.call(this,element);};
    AudioContext.prototype.createBiquadFilter=function(){const node=createFilter.call(this);window.eqNodes.push(node);return node;};
  });
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Music preferences",exact:true}).click();
  await page.getByLabel("Enable equalizer").check();
  await page.getByLabel("Equalizer preset").selectOption("Bass boost");
  await expect(page.getByLabel("60 Hz equalizer gain")).toHaveValue("6");
  await page.reload();
  await page.getByRole("button",{name:"Open profile and settings"}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Music preferences",exact:true}).click();
  await expect(page.getByLabel("Equalizer preset")).toHaveValue("Bass boost");
  await page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("button",{name:"Library",exact:true}).click();
  await page.locator(".platform-library-tabs").getByRole("button",{name:"Offline files",exact:true}).click();
  const rate=8000,frames=rate*3,wav=Buffer.alloc(44+frames*2);
  wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)wav.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*220*i/rate)),44+i*2);
  await page.getByLabel("Choose your own audio or video file").setInputFiles({name:"EQ tone.wav",mimeType:"audio/wav",buffer:wav});
  await page.locator(".offline-library-row").getByRole("button",{name:"Play in Breezze"}).click();
  const audio=page.locator(".breezze-native-surface audio");
  await expect.poll(()=>audio.evaluate(element=>element.currentTime)).toBeGreaterThan(.15);
  const graph=await page.evaluate(()=>({count:window.eqGraphCount,gains:window.eqNodes.map(node=>node.gain.value)}));
  expect(graph.count).toBe(1);expect(graph.gains).toEqual([6,4,1.5,0,0,0,0]);
});

test("advanced ten-band EQ renders ten real filter nodes",async({page})=>{
  await page.goto("/");
  const result=await page.evaluate(async()=>{
    const {createEqualizerChain,resizeEqualizerBands,EQ_PRESETS}=await import("/src/player/equalizer.ts");
    const ctx=new OfflineAudioContext(1,4800,48000);
    const bands=resizeEqualizerBands(EQ_PRESETS["Bass boost"],10);
    const chain=createEqualizerChain(ctx,{enabled:true,bands});
    const source=ctx.createOscillator();source.frequency.value=62;
    source.connect(chain.input);chain.output.connect(ctx.destination);source.start();
    const output=(await ctx.startRendering()).getChannelData(0);
    return {filters:chain.nodes.length,finite:output.every(Number.isFinite),nonzero:output.some(x=>Math.abs(x)>.01)};
  });
  expect(result).toEqual({filters:10,finite:true,nonzero:true});
});

test("advanced equalizer selection survives reload",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const settings=async()=>{
    await page.getByRole("button",{name:"Open profile and settings"}).click();
    await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Music preferences",exact:true}).click();
  };
  await settings();
  await page.getByLabel("Enable equalizer").check();
  await page.getByLabel("Equalizer frequency bands").selectOption("10");
  await page.getByLabel("Equalizer preset").selectOption("Bass boost");
  await expect(page.getByLabel("31 Hz equalizer gain")).toHaveValue("6");
  await page.reload();await settings();
  await expect(page.getByLabel("Equalizer frequency bands")).toHaveValue("10");
  await expect(page.getByLabel("Equalizer preset")).toHaveValue("Bass boost");
});
