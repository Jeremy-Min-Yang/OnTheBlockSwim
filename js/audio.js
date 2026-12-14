/* Audio: Web Audio graph, synthesized crowd and effects, the start signal, and the two recorded sounds
   (sounds/crowd.mp3, sounds/marks.mp3). The AudioContext is created on the first race start (needs a user gesture).

   Graph:  sources -> bus -> muffle (lowpass, closes underwater) -> master (mute) -> speakers
           sources -> revIn -> convolver reverb -> muffle
           announcer -> paIn (PA speaker EQ) -> bus */

let AC = null, master, bus, muffle, revIn, paIn, crowdG, crowdFileG, bedA, noiseBuf;
let muted = false, crowdLevel = 0, crowdTarget = 0.9; // crowdTarget: how loud / excited the crowd should be
try {
  muted = localStorage.getItem('otb-muted') === '1';
} catch (e) {}

const SLOTS = ['crowd', 'marks']; // loaded from sounds/<name>.mp3
const raw = {}, bufs = {}; // raw = fetched bytes, bufs = decoded AudioBuffers
let PARTS = null; // {tone, call, beep} time spans inside marks.mp3, see findParts()
let crowdSrc = null, crowdG2 = null, crowdLead = 0;

// synthetic reverb impulse response: decaying stereo noise
function ir(sec) {
  const r = AC.sampleRate, n = Math.floor(r * sec), b = AC.createBuffer(2, n, r);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.4) * (i < r * 0.015 ? i / (r * 0.015) : 1);
    }
  }
  return b;
}

function initAudio() {
  if (AC) return;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  try {
    AC = new C();
  } catch (e) {
    AC = null;
    return;
  }
  master = AC.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(AC.destination);

  muffle = AC.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 20000;
  muffle.Q.value = 0.6;
  muffle.connect(master);

  bus = AC.createGain();
  bus.connect(muffle);

  const rev = AC.createConvolver();
  rev.buffer = ir(3.6);
  revIn = AC.createGain();
  revIn.gain.value = 0.5;
  revIn.connect(rev);
  rev.connect(muffle);

  // 4 s of looping white noise, the raw material for most synthesized sounds
  noiseBuf = AC.createBuffer(2, AC.sampleRate * 4, AC.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = noiseBuf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // recorded crowd
  crowdFileG = AC.createGain();
  crowdFileG.gain.value = 0;
  crowdFileG.connect(bus);
  {
    const s = AC.createGain();
    s.gain.value = 0.15;
    crowdFileG.connect(s);
    s.connect(revIn);
  }

  // PA speaker colouring for the announcer
  {
    const hp = AC.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 200;
    const pk = AC.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 2600;
    pk.gain.value = 4;
    pk.Q.value = 0.8;
    hp.connect(pk);
    pk.connect(bus);
    paIn = hp;
  }

  // synthesized crowd: filtered noise layers plus random voices (used only if crowd.mp3 is missing)
  crowdG = AC.createGain();
  crowdG.gain.value = 0;
  crowdG.connect(bus);
  const cs = AC.createGain();
  cs.gain.value = 0.3;
  crowdG.connect(cs);
  cs.connect(revIn);
  const layer = (type, f, q, g) => {
    const s = AC.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const fl = AC.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    const gn = AC.createGain();
    gn.gain.value = g;
    s.connect(fl);
    fl.connect(gn);
    gn.connect(crowdG);
    s.start(0, Math.random() * 3);
    return gn;
  };
  bedA = layer('bandpass', 650, 0.6, 0.6);
  layer('lowpass', 360, 0.7, 0.75);
  layer('highpass', 3200, 0.5, 0.035);
  layer('bandpass', 1500, 1.3, 0.2);

  setInterval(audioTick, 60);
  for (const id of SLOTS) if (raw[id]) decodeSlot(id);
}

/* ---------------- synthesized sounds ---------------- */

function nz() {
  const s = AC.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  return s;
}

function panner() {
  if (AC.createStereoPanner) {
    const p = AC.createStereoPanner();
    p.pan.value = rand(-0.9, 0.9);
    return p;
  }
  return AC.createGain();
}

// one murmuring voice in the crowd
function voice() {
  const t = AC.currentTime, d = rand(0.12, 0.45), s = nz();
  const f1 = AC.createBiquadFilter(), f2 = AC.createBiquadFilter();
  f1.type = f2.type = 'bandpass';
  const a = rand(300, 800), b = rand(1000, 2400);
  f1.frequency.setValueAtTime(a, t);
  f1.frequency.linearRampToValueAtTime(a * rand(0.8, 1.25), t + d);
  f2.frequency.value = b;
  f1.Q.value = 6;
  f2.Q.value = 8;
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(rand(0.6, 1.4), t + 0.04);
  g.gain.setTargetAtTime(0, t + d * 0.6, d * 0.3);
  const p = panner();
  s.connect(f1);
  s.connect(f2);
  f1.connect(g);
  f2.connect(g);
  g.connect(p);
  p.connect(crowdG);
  s.start(t, rand(0, 3.5));
  s.stop(t + d + 0.6);
}

// one rising "woo" from the crowd
function cheer(level) {
  const t = AC.currentTime, d = rand(0.7, 1.5), o = AC.createOscillator();
  o.type = 'sawtooth';
  const f0 = rand(220, 480);
  o.frequency.setValueAtTime(f0, t);
  o.frequency.linearRampToValueAtTime(f0 * rand(1.25, 1.5), t + d * 0.35);
  o.frequency.linearRampToValueAtTime(f0 * rand(0.9, 1.1), t + d);
  const vib = AC.createOscillator();
  vib.frequency.value = rand(4, 7);
  const vg = AC.createGain();
  vg.gain.value = f0 * 0.03;
  vib.connect(vg);
  vg.connect(o.frequency);
  const bp = AC.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = rand(700, 1300);
  bp.Q.value = 1.4;
  const lp = AC.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.022 * level, t + 0.12);
  g.gain.setTargetAtTime(0, t + d * 0.6, d * 0.25);
  const p = panner();
  o.connect(bp);
  bp.connect(lp);
  lp.connect(g);
  g.connect(p);
  p.connect(bus);
  const s2 = AC.createGain();
  s2.gain.value = 0.5;
  g.connect(s2);
  s2.connect(revIn);
  o.start(t);
  vib.start(t);
  o.stop(t + d + 0.5);
  vib.stop(t + d + 0.5);
}

function clap(level) {
  const t = AC.currentTime, s = nz();
  const f = AC.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = rand(1200, 2600);
  f.Q.value = 1.2;
  const g = AC.createGain();
  g.gain.setValueAtTime(rand(0.15, 0.4) * level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  const p = panner();
  s.connect(f);
  f.connect(g);
  g.connect(p);
  p.connect(bus);
  s.start(t, rand(0, 3));
  s.stop(t + 0.08);
}

function cough() {
  const t = AC.currentTime, s = nz();
  const f = AC.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = rand(350, 700);
  f.Q.value = 2;
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.12, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  const p = panner();
  s.connect(f);
  f.connect(g);
  g.connect(p);
  p.connect(bus);
  const r = AC.createGain();
  r.gain.value = 0.6;
  g.connect(r);
  r.connect(revIn);
  s.start(t, rand(0, 3));
  s.stop(t + 0.3);
}

// runs every 60 ms: eases the crowd level toward crowdTarget and fires random crowd sounds
function audioTick() {
  if (!AC) return;
  const t = AC.currentTime;
  crowdLevel += (crowdTarget - crowdLevel) * 0.08;
  const file = !!bufs.crowd;
  crowdG.gain.setTargetAtTime(file ? 0 : crowdLevel * 0.3, t, 0.25);
  if (!file) {
    bedA.gain.setTargetAtTime(rand(0.4, 0.8), t, 0.3);
    if (Math.random() < crowdLevel * 0.85) voice();
    if (Math.random() < crowdLevel * 0.5) voice();
    if (crowdLevel > 0.95 && Math.random() < (crowdLevel - 0.8) * 1.4) cheer(crowdLevel);
    if ((state === 'menu' || state === 'prep') && Math.random() < 0.35 * crowdLevel) clap(crowdLevel);
  }
  if (crowdLevel < 0.2 && Math.random() < 0.012) cough();
}

// referee whistle, d seconds long
function whistle(d) {
  if (!AC) return;
  const t = AC.currentTime + 0.02, o = AC.createOscillator();
  o.frequency.value = 3150;
  const lfo = AC.createOscillator(); // the pea's warble
  lfo.frequency.value = 36;
  const lg = AC.createGain();
  lg.gain.value = 170;
  lfo.connect(lg);
  lg.connect(o.frequency);
  const am = AC.createGain();
  am.gain.value = 0.7;
  const lg2 = AC.createGain();
  lg2.gain.value = 0.3;
  lfo.connect(lg2);
  lg2.connect(am.gain);
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.2, t + 0.025);
  g.gain.setValueAtTime(0.2, t + d - 0.05);
  g.gain.linearRampToValueAtTime(0, t + d);
  o.connect(am);
  am.connect(g);
  g.connect(bus);
  g.connect(revIn);
  o.start(t);
  lfo.start(t);
  o.stop(t + d + 0.05);
  lfo.stop(t + d + 0.05);
}

// Schedule the start beep at AudioContext time t. Returns {cancel} so a false start can silence it.
function beepAt(t) {
  const out = AC.createGain();
  out.connect(bus);
  const r = AC.createGain();
  r.gain.value = 0.8;
  out.connect(r);
  r.connect(revIn);
  const env = AC.createGain();
  let os;
  if (PARTS) {
    // the recording: start it so its first beep sample lands exactly on t
    const B = PARTS.beep, pre = 0.004, src = AC.createBufferSource();
    src.buffer = bufs.marks;
    env.gain.value = 0.9;
    src.connect(env);
    src.start(t - pre, B.s - pre, B.e - B.s + pre + 0.06);
    os = [src];
  } else {
    // synthesized 1 kHz beep
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.3, t + 0.003);
    env.gain.setValueAtTime(0.3, t + 0.3);
    env.gain.linearRampToValueAtTime(0, t + 0.32);
    const lp = AC.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;
    lp.connect(env);
    os = [['square', 1000, 1], ['sine', 2000, 0.35], ['sine', 3000, 0.12]].map(([ty, f, gv]) => {
      const o = AC.createOscillator();
      o.type = ty;
      o.frequency.value = f;
      const g = AC.createGain();
      g.gain.value = gv;
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + 0.35);
      return o;
    });
  }
  env.connect(out);
  // Every block has its own speaker: yours is dry and right under you, the others arrive a few ms later.
  for (let k = 1; k <= 5; k++) {
    for (const sg of [-1, 1]) {
      const lane = ME + sg * k;
      if (lane < 0 || lane > 9) continue;
      const dl = AC.createDelay(0.1);
      dl.delayTime.value = Math.hypot(2.5 * k, 1) / 343;
      const g = AC.createGain();
      g.gain.value = 0.45 / k;
      env.connect(dl);
      dl.connect(g);
      g.connect(out);
    }
  }
  return {
    cancel() {
      try {
        env.gain.cancelScheduledValues(0);
        env.gain.value = 0;
        os.forEach((o) => o.stop());
      } catch (e) {}
    },
  };
}

// long tone telling swimmers to step up (from the recording, else a long whistle)
function stepUpSignal() {
  if (AC && PARTS) {
    const T = PARTS.tone;
    playBuf('marks', { offset: Math.max(0, T.s - 0.01), dur: T.e - T.s + 0.08, gain: 1, rev: 0.5 });
    return;
  }
  whistle(1.15);
}

// false start buzzer
function buzzer() {
  if (!AC) return;
  const t = AC.currentTime + 0.01, g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.18, t + 0.02);
  g.gain.setValueAtTime(0.18, t + 0.7);
  g.gain.linearRampToValueAtTime(0, t + 0.75);
  const lp = AC.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;
  lp.connect(g);
  g.connect(bus);
  g.connect(revIn);
  for (const f of [140, 147]) {
    const o = AC.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    o.start(t);
    o.stop(t + 0.8);
  }
}

// water entry: falling noise sweep plus a low thump
function splash(v = 1) {
  if (!AC) return;
  const t = AC.currentTime, s = nz();
  const f = AC.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(5000, t);
  f.frequency.exponentialRampToValueAtTime(300, t + 0.8);
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.7 * v, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  s.connect(f);
  f.connect(g);
  g.connect(bus);
  g.connect(revIn);
  s.start(t, rand(0, 3));
  s.stop(t + 1);

  const o = AC.createOscillator();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.2);
  const og = AC.createGain();
  og.gain.setValueAtTime(0.5 * v, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(og);
  og.connect(bus);
  o.start(t);
  o.stop(t + 0.3);
}

// the crowd's disappointed "ooh" after a false start
function ooh() {
  if (!AC) return;
  const t = AC.currentTime, s = nz();
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.5, t + 0.3);
  g.gain.linearRampToValueAtTime(0, t + 1.7);
  for (const [a, b, q] of [[700, 430, 5], [1150, 820, 6]]) {
    const f = AC.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(a, t);
    f.frequency.linearRampToValueAtTime(b, t + 1.5);
    f.Q.value = q;
    s.connect(f);
    f.connect(g);
  }
  g.connect(bus);
  g.connect(revIn);
  s.start(t, rand(0, 2));
  s.stop(t + 1.8);
}

// underwater: close the lowpass
function setMuffle(on) {
  if (AC) muffle.frequency.setTargetAtTime(on ? 420 : 20000, AC.currentTime, 0.06);
}

/* ---------------- "Take your marks" ---------------- */

// best available English text-to-speech voice (fallback when marks.mp3 is missing)
function pickVoice() {
  const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
  const prefs = [/Ryan.*Natural/i, /Thomas.*Natural/i, /Guy.*Natural/i, /Christopher.*Natural/i, /Eric.*Natural/i,
    /Natural.*English/i, /Google UK English Male/i, /Daniel/i, /Google US English/i, /Arthur|George|Mark|David/i];
  for (const re of prefs) {
    const v = vs.find((x) => re.test(x.name) && /^en/i.test(x.lang));
    if (v) return v;
  }
  return vs.find((x) => /^en/i.test(x.lang)) || null;
}
if (window.speechSynthesis) speechSynthesis.getVoices(); // start loading the voice list early

// speak text, then call cb (also called after a timeout, in case speech never ends)
function say(text, cb) {
  let done = false;
  const fin = () => {
    if (!done) {
      done = true;
      cb();
    }
  };
  const S = window.speechSynthesis;
  if (muted || !S || !window.SpeechSynthesisUtterance) {
    setTimeout(fin, 1300);
    return;
  }
  try {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else u.lang = 'en-GB';
    const good = v && /Natural|Google|Daniel/i.test(v.name);
    u.rate = good ? 0.92 : 0.82;
    u.pitch = good ? 0.95 : 0.75;
    u.volume = 1;
    u.onend = fin;
    u.onerror = fin;
    S.cancel();
    S.speak(u);
    setTimeout(fin, 3200);
  } catch (e) {
    setTimeout(fin, 1300);
  }
}

// the starter's call; cb runs when it has finished
function starterCall(cb) {
  if (AC && PARTS) {
    const C = PARTS.call, d = C.e - C.s + 0.15;
    playBuf('marks', { offset: Math.max(0, C.s - 0.03), dur: d + 0.03, dest: paIn, gain: 1, rev: 0.55 });
    setTimeout(cb, d * 1000 + 60);
    return;
  }
  if (AC && bufs.marks) {
    // marks.mp3 loaded but its parts weren't found: play it whole
    let done = false;
    const fin = () => {
      if (!done) {
        done = true;
        cb();
      }
    };
    const n = playBuf('marks', { dest: paIn, gain: 1, rev: 0.75 });
    n.src.onended = fin;
    setTimeout(fin, bufs.marks.duration * 1000 + 600);
    return;
  }
  say('Take your marks', cb);
}

/* ---------------- sound files ---------------- */

async function loadSounds() {
  for (const id of SLOTS) {
    try {
      const r = await fetch('sounds/' + id + '.mp3');
      if (r.ok && /audio|octet-stream/i.test(r.headers.get('content-type') || '')) {
        raw[id] = await r.arrayBuffer();
        if (AC) await decodeSlot(id);
      }
    } catch (e) {}
  }
}

async function decodeSlot(id) {
  if (raw[id]) {
    try {
      bufs[id] = await AC.decodeAudioData(raw[id].slice(0));
    } catch (e) {
      delete bufs[id];
    }
  } else delete bufs[id];
  if (id === 'marks') PARTS = bufs.marks ? findParts(bufs.marks) : null;
  if (id === 'crowd') {
    crowdFileG.gain.value = bufs.crowd ? 0.85 : 0;
    crowdLead = bufs.crowd ? soundStart(bufs.crowd, 0, 3, 0.02) : 0;
  }
}

/* sounds/marks.mp3 is the whole starter sequence: a long tone to step up, "Take your marks", then the start beep.
   Each part plays on its own cue, so the hold before the beep still varies from race to race. The parts are found
   in the decoded audio (decoders can shift an mp3 by a few ms), and the beep's first sample is what the
   reaction time is measured from. */

// {s, e} in seconds: first and last sample in [a, z) louder than rel x the peak of that window
function span(b, a, z, rel) {
  const sr = b.sampleRate, i0 = Math.floor(a * sr), i1 = Math.min(b.length, Math.floor(z * sr));
  const ch = [...Array(b.numberOfChannels)].map((_, c) => b.getChannelData(c));
  let pk = 0;
  for (let i = i0; i < i1; i++) for (const d of ch) pk = Math.max(pk, Math.abs(d[i]));
  if (pk < 0.01) return null;
  const th = pk * rel;
  let s = -1, e = -1;
  for (let i = i0; i < i1; i++) {
    let v = 0;
    for (const d of ch) v = Math.max(v, Math.abs(d[i]));
    if (v > th) {
      if (s < 0) s = i;
      e = i;
    }
  }
  return { s: s / sr, e: e / sr };
}

function soundStart(b, a, z, rel) {
  const r = span(b, a, z, rel);
  return r ? r.s : 0;
}

function findParts(b) {
  const tone = span(b, 0, 2, 0.02), call = span(b, 3.4, 6.6, 0.008), beep = span(b, 6.8, 8.6, 0.03);
  return tone && call && beep ? { tone, call, beep } : null;
}

// looping recorded crowd, started at the gun
function crowdOn() {
  if (!AC || !bufs.crowd) return;
  crowdOff(0);
  const t = AC.currentTime + 0.12, b = bufs.crowd;
  crowdG2 = AC.createGain();
  crowdG2.gain.value = 1;
  crowdG2.connect(crowdFileG);
  crowdSrc = AC.createBufferSource();
  crowdSrc.buffer = b;
  crowdSrc.loop = true;
  crowdSrc.loopStart = Math.min(b.duration - 1, crowdLead + 2.5);
  crowdSrc.loopEnd = b.duration - 0.05;
  crowdSrc.connect(crowdG2);
  crowdSrc.start(t, Math.max(0, crowdLead - 0.05));
}

function crowdOff(fade = 0.35) {
  if (!crowdSrc || !AC) return;
  const s = crowdSrc, g = crowdG2, t = AC.currentTime;
  crowdSrc = crowdG2 = null;
  if (fade) {
    g.gain.setTargetAtTime(0, t, fade / 3);
    try {
      s.stop(t + fade + 0.1);
    } catch (e) {}
  } else {
    try {
      s.stop();
    } catch (e) {}
  }
}

// play a decoded sound file (or a slice of it); returns {src, cancel} or null
function playBuf(id, { when = 0, offset = 0, dur, gain = 1, dest = bus, rev = 0.4 } = {}) {
  const b = bufs[id];
  if (!b || !AC) return null;
  const s = AC.createBufferSource();
  s.buffer = b;
  const g = AC.createGain();
  g.gain.value = gain;
  s.connect(g);
  g.connect(dest);
  if (rev) {
    const r = AC.createGain();
    r.gain.value = rev;
    g.connect(r);
    r.connect(revIn);
  }
  const t = when || AC.currentTime;
  if (dur !== undefined) {
    // short fade at the end of a slice to avoid a click
    g.gain.setValueAtTime(gain, t + Math.max(0, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, t + dur);
  }
  s.start(t, offset, dur);
  return {
    src: s,
    cancel() {
      try {
        g.gain.cancelScheduledValues(0);
        g.gain.value = 0;
        s.stop();
      } catch (e) {}
    },
  };
}
