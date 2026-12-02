// Lightweight Web Audio soundscape. The noise buffer is generated once per session.
export function createPatangAudio() {
  let ctx, master, noise, wind, phase, start, lastBeat = -1;
  let enabled = true;
  try { enabled = localStorage.getItem("patang.sound") !== "off"; } catch {}
  const audible = () => enabled && !document.hidden && ctx?.state === "running";
  function unlock() {
    if (!enabled || document.hidden) return;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({latencyHint:"interactive"});
        master = ctx.createGain(); master.gain.value = .68; master.connect(ctx.destination);
        noise = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
        const samples=noise.getChannelData(0);
        for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
        ctx.onstatechange = sync;
      }
      if(ctx.state !== "running") ctx.resume().then(sync).catch(()=>{});
      else sync();
    } catch {}
  }
  function tone(from,to,length,level,delay=0,type="sine") {
    if(!audible()) return;
    const osc=ctx.createOscillator(), gain=ctx.createGain(), t=ctx.currentTime+delay;
    osc.type=type; osc.frequency.setValueAtTime(from,t); osc.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(level,t+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    osc.connect(gain);gain.connect(master);osc.start(t);osc.stop(t+length+.01);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  function gust(from,to,length,level,delay=0) {
    if(!audible())return;
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),t=ctx.currentTime+delay;
    src.buffer=noise;filter.type="bandpass";filter.Q.value=.85;
    filter.frequency.setValueAtTime(from,t);filter.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(level,t+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    src.connect(filter);filter.connect(gain);gain.connect(master);
    src.start(t);src.stop(t+length);src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect();};
  }
  function play(name) {
    if(name==="tap")tone(480,320,.045,.09);
    if(name==="bet"){tone(540,670,.09,.08);tone(760,840,.12,.075,.066);}
    if(name==="cancel")tone(430,260,.12,.09);
    if(name==="cash"){tone(660,880,.14,.11);tone(990,1320,.21,.08,.09);}
    if(name==="flying"){gust(550,2100,.62,.32);tone(320,670,.38,.04);}
    if(name==="cut"){tone(1450,320,.18,.22,0,"triangle");tone(172,78,.22,.24,.08,"triangle");gust(4200,720,.065,.9);tone(1150,220,.1,.14,0,"triangle");gust(1800,210,.83,.48,.065);}
    if(name==="error")tone(200,140,.10,.06);
  }
  function stopWind(){
    if(!wind)return;
    const {src,filter,gain}=wind;wind=null;
    gain.gain.setTargetAtTime(.0001,ctx.currentTime,.035);
    src.stop(ctx.currentTime+.22);
    src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect();};
  }
  function sync(){
    if(!audible() || phase!=="flying"){stopWind();return;}
    if(!wind){
      const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      src.buffer=noise;src.loop=true;filter.type="bandpass";filter.Q.value=.62;gain.gain.value=.0001;
      src.connect(filter);filter.connect(gain);gain.connect(master);src.start();wind={src,filter,gain};
    }
    const beat = Math.floor(Math.max(0, performance.now() - start) / 680);
    if (beat !== lastBeat) {
      lastBeat = beat;
      tone(beat % 4 === 0 ? 165 : 220, 78, .12, .15, 0, "triangle");
      if (beat % 4 === 2) tone(740, 925, .19, .08, .12);
    }
    const age=Math.max(0,(performance.now()-start)/1000);
    const sweep=age<8.37 ? age/8.37 : (1+Math.cos((age-8.37)*Math.PI/4))/2;
    wind.filter.frequency.setTargetAtTime(610+810*sweep+75*Math.sin(age*3.7),ctx.currentTime,.32);
    wind.gain.gain.setTargetAtTime(.20+.12*sweep,ctx.currentTime,.25);
  }
  function round(next,elapsedMs,changed){
    if (next !== phase) lastBeat = -1;
    phase=next;start=performance.now()-elapsedMs;sync();if(changed)play(next);
  }
  function toggle(){
    enabled=!enabled;
    try{localStorage.setItem("patang.sound",enabled?"on":"off");}catch{}
    if(enabled){if(master)master.gain.value=.68;unlock();play("tap");}
    else{if(master)master.gain.value=0;stopWind();}
    return enabled;
  }
  function close(){
    stopWind();if(ctx){ctx.onstatechange=null;ctx.close().catch(()=>{});}ctx=master=noise=null;phase=null;
  }
  return {get enabled(){return enabled;},unlock,toggle,play,round,sync,close};
}
