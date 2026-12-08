// Synthesized sound effects (Web Audio, no files).
import { rand } from './util';

// ---------- sound: everything is synthesized with Web Audio, no files ----------
export const SFX = (() => {
  let ac = null, master = null, amb = null, muted = false;
  try { muted = localStorage.getItem('cellCreator.mute') === '1'; } catch(e){}
  function init(){
    if(ac) return;
    try { ac = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch(e){ return; }
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination);
  }
  const ok = () => ac && !muted && ac.state === 'running';
  let noiseBuf = null;
  function noiseBuffer(){
    if(noiseBuf) return noiseBuf;
    noiseBuf = ac.createBuffer(1, ac.sampleRate*2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); let last = 0;
    for(let i=0;i<d.length;i++){ const w = Math.random()*2-1; last = (last + 0.02*w)/1.02; d[i] = last*3.5; } // brown-ish noise
    return noiseBuf;
  }
  function tone(f0, f1, dur, type='sine', vol=0.3, delay=0){
    if(!ok()) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20,f1), t+dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t+0.01); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
    o.connect(g).connect(master); o.start(t); o.stop(t+dur+0.02);
  }
  function noise(dur, freq, vol=0.3, type='bandpass', q=1, delay=0){
    if(!ok()) return;
    const t = ac.currentTime + delay, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuffer(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
    src.connect(f).connect(g).connect(master); src.start(t, Math.random()); src.stop(t+dur+0.02);
  }
  const S = {
    init,
    get muted(){ return muted; },
    toggle(){ muted = !muted; try { localStorage.setItem('cellCreator.mute', muted?'1':'0'); } catch(e){}
      if(master) master.gain.setTargetAtTime(muted?0:0.6, ac.currentTime, 0.05); return muted; },
    click(){ tone(1400, 1100, 0.04, 'sine', 0.08); },
    pop(){ tone(500, 1300, 0.09, 'sine', 0.3); noise(0.05, 2500, 0.08, 'highpass'); },
    remove(){ tone(700, 160, 0.2, 'sine', 0.22); noise(0.18, 900, 0.1, 'bandpass', 0.7); },
    boneAdd(){ tone(900, 1200, 0.05, 'triangle', 0.15); },
    boneDel(){ tone(700, 450, 0.06, 'triangle', 0.15); },
    eatPlant(){ tone(520, 900, 0.07, 'sine', 0.22); tone(760, 1250, 0.07, 'sine', 0.16, 0.06); },
    step(){ noise(0.07, 170, 0.14, 'lowpass', 1); },
    jump(){ tone(260, 420, 0.12, 'sine', 0.12); },
    slurp(){ noise(0.22, 260, 0.3, 'lowpass', 3); tone(260, 170, 0.2, 'sine', 0.12); },
    eatMeat(){ noise(0.14, 500, 0.35, 'bandpass', 2); tone(200, 90, 0.14, 'sine', 0.25); },
    hit(){ tone(240, 70, 0.13, 'triangle', 0.35); noise(0.08, 1400, 0.2, 'lowpass'); },
    hurt(){ tone(150, 55, 0.28, 'sawtooth', 0.18); noise(0.2, 600, 0.3, 'lowpass'); },
    gulp(){ tone(340, 110, 0.22, 'sine', 0.35); tone(160, 90, 0.12, 'sine', 0.2, 0.14); },
    kill(){ S.hit(); tone(660, 990, 0.12, 'sine', 0.15, 0.1); tone(990, 1480, 0.14, 'sine', 0.12, 0.18); },
    nope(){ tone(180, 150, 0.16, 'square', 0.06); },
    death(){ tone(420, 60, 0.9, 'sine', 0.3); noise(0.7, 300, 0.25, 'lowpass'); },
    // underwater bed: filtered noise whose level follows swimming speed, plus random bubbles
    ambStart(){
      if(!ac || amb) return;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noiseBuffer(); src.loop = true; f.type = 'lowpass'; f.frequency.value = 380; g.gain.value = 0.0001;
      src.connect(f).connect(g).connect(master); src.start();
      amb = {src, f, g, next:0};
    },
    ambStop(){ if(amb){ amb.g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.1); const a = amb; setTimeout(() => { try { a.src.stop(); } catch(e){} }, 400); amb = null; } },
    ambUpdate(speed, dt){
      if(!amb) return;
      amb.g.gain.setTargetAtTime(0.05 + speed*0.12, ac.currentTime, 0.15);
      amb.f.frequency.setTargetAtTime(320 + speed*500, ac.currentTime, 0.2);
      amb.next -= dt;
      if(amb.next <= 0){ amb.next = rand(0.4, 1.8); const f0 = rand(500, 1400); tone(f0, f0*1.8, rand(0.04,0.09), 'sine', rand(0.03,0.08)); }
    },
  };
  // browsers only allow audio after a user gesture
  const wake = () => { init(); if(ac && ac.state === 'suspended') ac.resume(); };
  addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true);
  return S;
})();
