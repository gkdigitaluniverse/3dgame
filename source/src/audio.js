/* ============================================================
   AUDIO — 100% procedural Web Audio. No samples downloaded.
   Engine = detuned saw stack + sub square through a soft-clip
   waveshaper and a tracking low-pass, plus intake noise.
   ============================================================ */
const SFX = (() => {
  let ctx = null, master = null, bus = null, noiseBuf = null;
  let eng = null, skidN = null, windN = null, nitroN = null, boostOsc = null, kerbN = null, gravelN = null, rainN = null;
  let rivalN = null;
  let muted = false, started = false;

  function makeNoise(seconds = 2) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;      // slightly pink
      d[i] = w * 0.7 + last * 3;
    }
    return b;
  }

  function noiseSource(loop = true) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = loop;
    return s;
  }

  function distortion(k = 22) {
    const ws = ctx.createWaveShaper();
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    ws.curve = curve; ws.oversample = '2x';
    return ws;
  }

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }

    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 22;
    comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    comp.connect(master); master.connect(ctx.destination);
    bus = comp;
    noiseBuf = makeNoise(2);

    /* ---- engine ---- */
    const eGain = ctx.createGain(); eGain.gain.value = 0;
    const eLP = ctx.createBiquadFilter(); eLP.type = 'lowpass';
    eLP.frequency.value = 700; eLP.Q.value = 5.5;
    const shaper = distortion(14);
    shaper.connect(eLP); eLP.connect(eGain); eGain.connect(bus);

    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 60;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 90; o2.detune.value = 9;
    const o3 = ctx.createOscillator(); o3.type = 'square';   o3.frequency.value = 30;
    const g1 = ctx.createGain(); g1.gain.value = 0.55;
    const g2 = ctx.createGain(); g2.gain.value = 0.34;
    const g3 = ctx.createGain(); g3.gain.value = 0.22;
    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(shaper); g2.connect(shaper); g3.connect(shaper);
    o1.start(); o2.start(); o3.start();

    const intake = noiseSource(); const iBP = ctx.createBiquadFilter();
    iBP.type = 'bandpass'; iBP.frequency.value = 1400; iBP.Q.value = 0.9;
    const iG = ctx.createGain(); iG.gain.value = 0.0;
    intake.connect(iBP); iBP.connect(iG); iG.connect(eGain);
    intake.start();

    eng = { o1, o2, o3, eGain, eLP, iG };

    /* ---- tyre skid ---- */
    const sk = noiseSource(); const skBP = ctx.createBiquadFilter();
    skBP.type = 'bandpass'; skBP.frequency.value = 2100; skBP.Q.value = 2.6;
    const skG = ctx.createGain(); skG.gain.value = 0;
    sk.connect(skBP); skBP.connect(skG); skG.connect(bus); sk.start();
    skidN = { g: skG, f: skBP };

    /* ---- kerb / rumble strip ----
       a strip is a ribbed ridge, so it sounds like a fast low chatter with
       a gritty top layer, not like tyre squeal. Two band-passed slices of
       the same noise loop, both driven by how much of the car is on it. */
    const kb = noiseSource();
    const kbA = ctx.createBiquadFilter(); kbA.type = 'bandpass'; kbA.frequency.value = 300; kbA.Q.value = 1.1;
    const kbB = ctx.createBiquadFilter(); kbB.type = 'bandpass'; kbB.frequency.value = 1500; kbB.Q.value = 3.0;
    const kbGA = ctx.createGain(); kbGA.gain.value = 0.80;
    const kbGB = ctx.createGain(); kbGB.gain.value = 0.32;
    const kbG = ctx.createGain(); kbG.gain.value = 0;
    kb.connect(kbA); kbA.connect(kbGA); kbGA.connect(kbG);
    kb.connect(kbB); kbB.connect(kbGB); kbGB.connect(kbG);
    kbG.connect(bus); kb.start();
    kerbN = { g: kbG, f: kbA, f2: kbB };

    /* ---- off-road surface: gravel / grass / sand ----
       Sealed tarmac only makes a skid; loose ground is thousands of small
       impacts, so it needs its own bed: a low thump band plus a mid grit
       band, with a slow amplitude flutter on top. Without this, leaving the
       road was silent — the tyres lost grip and the car looked wrong, but
       nothing in the mix told you why. */
    const gv = noiseSource();
    const gvLow = ctx.createBiquadFilter(); gvLow.type = 'lowpass';
    gvLow.frequency.value = 420; gvLow.Q.value = 0.8;
    const gvMid = ctx.createBiquadFilter(); gvMid.type = 'bandpass';
    gvMid.frequency.value = 1500; gvMid.Q.value = 0.7;
    const gvGLow = ctx.createGain(); gvGLow.gain.value = 0.85;
    const gvGMid = ctx.createGain(); gvGMid.gain.value = 0.55;
    const gvBase = ctx.createGain(); gvBase.gain.value = 0;
    const gvMod = ctx.createGain(); gvMod.gain.value = 1;
    const gvLfo = ctx.createOscillator(); gvLfo.type = 'sine'; gvLfo.frequency.value = 13;
    const gvLfoG = ctx.createGain(); gvLfoG.gain.value = 0.45;
    gv.connect(gvLow); gvLow.connect(gvGLow); gvGLow.connect(gvBase);
    gv.connect(gvMid); gvMid.connect(gvGMid); gvGMid.connect(gvBase);
    gvBase.connect(gvMod); gvMod.connect(bus);
    gvLfo.connect(gvLfoG); gvLfoG.connect(gvMod.gain);
    gv.start(); gvLfo.start();
    gravelN = { g: gvBase, f: gvMid, f2: gvLow, lfo: gvLfo };

    /* ---- wind ---- */
    const wn = noiseSource(); const wnLP = ctx.createBiquadFilter();
    wnLP.type = 'lowpass'; wnLP.frequency.value = 760;
    const wnG = ctx.createGain(); wnG.gain.value = 0;
    wn.connect(wnLP); wnLP.connect(wnG); wnG.connect(bus); wn.start();
    windN = { g: wnG, f: wnLP };

    /* ---- rain bed (wet circuits only) ----
       The wind layer is a low rush, so rain needs its own top end: a high
       band of the same noise loop, above the engine and the tyres, with a
       slow fade so it swells in with the weather instead of switching on. */
    const rn = noiseSource();
    const rnHP = ctx.createBiquadFilter(); rnHP.type = 'highpass'; rnHP.frequency.value = 1400;
    const rnBP = ctx.createBiquadFilter(); rnBP.type = 'bandpass'; rnBP.frequency.value = 4200; rnBP.Q.value = 0.5;
    const rnG = ctx.createGain(); rnG.gain.value = 0;
    rn.connect(rnHP); rnHP.connect(rnBP); rnBP.connect(rnG); rnG.connect(bus); rn.start();
    rainN = { g: rnG, f: rnBP };

    /* ---- rival car, the one you are racing ----
       Until now an opponent was silent: it arrived in your mirror as a
       shape and a tail lamp and nothing else, which is exactly the thing
       your ear is best at noticing. This is a small engine of its own —
       two detuned saws and an intake hiss through a tracking low-pass —
       panned across the stereo field and pitched by a Doppler factor, so
       a car closing on your flank rises in pitch and volume, then drops
       as it goes past. One bed only: two rivals' engines fighting each
       other in the mix just sounds like mush. */
    const rvO1 = ctx.createOscillator(); rvO1.type = 'sawtooth'; rvO1.frequency.value = 120;
    const rvO2 = ctx.createOscillator(); rvO2.type = 'sawtooth'; rvO2.frequency.value = 180;
    rvO2.detune.value = 8;
    const rvG1 = ctx.createGain(); rvG1.gain.value = 0.55;
    const rvG2 = ctx.createGain(); rvG2.gain.value = 0.30;
    const rvLP = ctx.createBiquadFilter(); rvLP.type = 'lowpass';
    rvLP.frequency.value = 1200; rvLP.Q.value = 2.2;
    const rvHiss = noiseSource();
    const rvBP = ctx.createBiquadFilter(); rvBP.type = 'bandpass';
    rvBP.frequency.value = 2200; rvBP.Q.value = 0.8;
    const rvHG = ctx.createGain(); rvHG.gain.value = 0.18;
    const rvG = ctx.createGain(); rvG.gain.value = 0;
    let rvPan = null;
    try { if (ctx.createStereoPanner) rvPan = ctx.createStereoPanner(); } catch (e) { rvPan = null; }
    rvO1.connect(rvG1); rvG1.connect(rvLP);
    rvO2.connect(rvG2); rvG2.connect(rvLP);
    rvLP.connect(rvG);
    rvHiss.connect(rvBP); rvBP.connect(rvHG); rvHG.connect(rvG);
    if (rvPan) { rvG.connect(rvPan); rvPan.connect(bus); } else { rvG.connect(bus); }
    rvO1.start(); rvO2.start(); rvHiss.start();
    rivalN = { o1: rvO1, o2: rvO2, lp: rvLP, g: rvG, pan: rvPan, hiss: rvHG };

    /* ---- nitro ---- */
    const nn = noiseSource(); const nnHP = ctx.createBiquadFilter();
    nnHP.type = 'highpass'; nnHP.frequency.value = 900;
    const nnG = ctx.createGain(); nnG.gain.value = 0;
    nn.connect(nnHP); nnHP.connect(nnG); nnG.connect(bus); nn.start();
    const bo = ctx.createOscillator(); bo.type = 'triangle'; bo.frequency.value = 180;
    const boG = ctx.createGain(); boG.gain.value = 0;
    bo.connect(boG); boG.connect(bus); bo.start();
    nitroN = { g: nnG, f: nnHP }; boostOsc = { o: bo, g: boG };

    started = true;
    return true;
  }

  function resume() {
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
  }
  function isMuted() { return muted; }

  /* live engine update: rpm 0..1, load 0..1, speed 0..1 */
  function engine(rpm, load, speed) {
    if (!eng || !ctx) return;
    const t = ctx.currentTime;
    const f = 46 + rpm * 232;
    eng.o1.frequency.setTargetAtTime(f, t, 0.045);
    eng.o2.frequency.setTargetAtTime(f * 1.503, t, 0.045);
    eng.o3.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    eng.eLP.frequency.setTargetAtTime(420 + rpm * 2600 + load * 900, t, 0.06);
    eng.eGain.gain.setTargetAtTime(0.055 + load * 0.10 + speed * 0.05, t, 0.07);
    eng.iG.gain.setTargetAtTime(0.012 + load * 0.05, t, 0.08);
  }
  function engineOff() {
    if (!eng || !ctx) return;
    eng.eGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    if (skidN) skidN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (windN) windN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (kerbN) kerbN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (gravelN) gravelN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (rainN) rainN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (rivalN) rivalN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
  function skid(a) {
    if (!skidN || !ctx) return;
    skidN.g.gain.setTargetAtTime(Math.min(0.14, a * 0.14), ctx.currentTime, 0.05);
    skidN.f.frequency.setTargetAtTime(1700 + a * 1400, ctx.currentTime, 0.1);
  }
  /* kerb(a): a = 0…1, how hard the car is riding the rumble strip */
  function kerb(a) {
    if (!kerbN || !ctx) return;
    const t = ctx.currentTime;
    kerbN.g.gain.setTargetAtTime(Math.min(0.11, a * 0.11), t, 0.04);
    kerbN.f.frequency.setTargetAtTime(240 + a * 260, t, 0.08);
    kerbN.f2.frequency.setTargetAtTime(1150 + a * 1400, t, 0.08);
  }
  /* gravel(a, speed, surface): a = 0…1 how much of the car is off the seal,
     speed = 0…1 road-speed ratio (denser and brighter the faster you go),
     surface = theme groundTex ('grass' | 'dirt' | 'sand' | 'asphalt') */
  function gravel(a, speed = 0.5, surface = 'dirt') {
    if (!gravelN || !ctx) return;
    const t = ctx.currentTime;
    const amt = Math.min(1, Math.max(0, a));
    const sp = Math.min(1, Math.max(0, speed));
    const sand = surface === 'sand';
    const dull = sand ? 0.65 : 1;                 /* sand swallows the top end */
    gravelN.g.gain.setTargetAtTime(amt * (0.055 + sp * 0.080) * dull, t, 0.06);
    gravelN.f.frequency.setTargetAtTime((sand ? 900 : 1300) + sp * 1500, t, 0.09);
    gravelN.f2.frequency.setTargetAtTime((sand ? 300 : 380) + sp * 430, t, 0.12);
    gravelN.lfo.frequency.setTargetAtTime(9 + sp * 26, t, 0.15);
  }
  function wind(s) {
    if (!windN || !ctx) return;
    windN.g.gain.setTargetAtTime(Math.min(0.09, s * 0.09), ctx.currentTime, 0.15);
    windN.f.frequency.setTargetAtTime(500 + s * 900, ctx.currentTime, 0.2);
  }
  /* rain(a): a = 0…1 — 1 on a wet circuit, 0 everywhere else. Slow time
     constants, so the bed fades in and out with the weather. */
  function rain(a) {
    if (!rainN || !ctx) return;
    const amt = Math.min(1, Math.max(0, a));
    rainN.g.gain.setTargetAtTime(amt * 0.05, ctx.currentTime, 0.4);
    rainN.f.frequency.setTargetAtTime(3800 + amt * 900, ctx.currentTime, 0.5);
  }
  /* rival(dist, closing, pan, revs) — the nearest rival's engine bed
       dist    metres to that car (0 = alongside)
       closing m/s the gap is shrinking (negative = it is pulling away)
       pan     -1 hard left … +1 hard right, from the player's own right axis
       revs    0…1, its pace, which sets both note and brightness */
  function rival(dist, closing, pan, revs) {
    if (!rivalN || !ctx) return;
    const t = ctx.currentTime;
    const d = Math.max(0, dist);
    if (d > 55) { rivalN.g.gain.setTargetAtTime(0, t, 0.12); return; }
    const rv = Math.min(1, Math.max(0, revs));
    /* inverse falloff with a floor, so a car alongside reads as "there"
       and not as a jet going past your ear */
    const near = 1 / (1 + d * 0.16);
    rivalN.g.gain.setTargetAtTime(Math.min(0.15, near * 0.15 * (0.5 + rv * 0.7)), t, 0.08);
    /* Doppler: c / (c - v_toward_listener). Clamped, because a frame hitch
       or a respawn can hand us an absurd relative speed. */
    const C = 343;
    const v = Math.min(70, Math.max(-70, closing));
    const dop = C / (C - v);
    const base = 96 + rv * 74;
    rivalN.o1.frequency.setTargetAtTime(base * dop, t, 0.05);
    rivalN.o2.frequency.setTargetAtTime(base * 1.5 * dop, t, 0.05);
    rivalN.lp.frequency.setTargetAtTime(650 + rv * 1500 + near * 900, t, 0.09);
    rivalN.hiss.gain.setTargetAtTime(0.10 + rv * 0.16, t, 0.1);
    if (rivalN.pan) {
      rivalN.pan.pan.setTargetAtTime(Math.min(1, Math.max(-1, pan)), t, 0.06);
    }
  }
  function rivalOff() {
    if (!rivalN || !ctx) return;
    rivalN.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
  /* rivalPass — the swoosh of a car going by close: one band of noise whose
     centre falls from bright to dull, panned to the side it went past on */
  function rivalPass(side = 0, power = 1) {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { _rivalPass(side, power); } catch (e) { }
  }
  function _rivalPass(side, power) {
    const t = ctx.currentTime;
    const s = noiseSource(false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.exponentialRampToValueAtTime(480, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.19 * power, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    s.connect(bp); bp.connect(g);
    let pan = null;
    try { if (ctx.createStereoPanner) pan = ctx.createStereoPanner(); } catch (e) { pan = null; }
    if (pan) { pan.pan.value = Math.min(1, Math.max(-1, side)); g.connect(pan); pan.connect(bus); }
    else { g.connect(bus); }
    s.start(t); s.stop(t + 0.66);
  }
  function nitro(on, strength = 1) {
    if (!nitroN || !ctx) return;
    const t = ctx.currentTime;
    nitroN.g.gain.setTargetAtTime(on ? 0.11 * strength : 0, t, on ? 0.06 : 0.18);
    nitroN.f.frequency.setTargetAtTime(on ? 1500 : 900, t, 0.1);
    boostOsc.g.gain.setTargetAtTime(on ? 0.05 : 0, t, on ? 0.08 : 0.2);
    boostOsc.o.frequency.setTargetAtTime(on ? 240 : 150, t, 0.2);
  }

  /* one-shots */
  /* gearshift clack — a short filtered noise burst plus a low thump, so an
     upshift is heard as a mechanical event and not just a pitch drop */
  function shift(up = 1) {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { _shift(up); } catch (e) { }
  }
  function _shift(up) {
    const t = ctx.currentTime;
    const s = noiseSource(false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = up > 0 ? 1500 : 1150; bp.Q.value = 1.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.075, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    s.connect(bp); bp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + 0.11);
    blip(up > 0 ? 150 : 118, 0.06, 'square', 0.05, up > 0 ? 105 : 82);
  }

  /* exhaust afterfire — one soft pop when the throttle closes at speed */
  function pop() {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { _pop(); } catch (e) { }
  }
  function _pop() {
    const t = ctx.currentTime;
    const s = noiseSource(false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700 + Math.random() * 520, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(lp); lp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + 0.18);
    blip(96 + Math.random() * 26, 0.1, 'sine', 0.09, 62);
  }

  function blip(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
  }
  function coin() {
    if (!ctx || muted || ctx.state !== 'running') return;
    try {
      blip(1180, 0.07, 'triangle', 0.13);
      setTimeout(() => blip(1760, 0.1, 'triangle', 0.10), 55);
    } catch (e) { }
  }
  function crash(power = 1) {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { _crash(power); } catch (e) { }
  }
  function _crash(power = 1) {
    const t = ctx.currentTime;
    const s = noiseSource(false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600 * power + 400, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.36 * power, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    s.connect(lp); lp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + 0.55);
    blip(70, 0.25, 'square', 0.18 * power, 40);
  }
  function beep(high = false) { blip(high ? 1040 : 620, high ? 0.4 : 0.16, 'square', 0.14); }
  function click() { blip(1500, 0.03, 'square', 0.06, 900); }
  function whoosh() {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { _whoosh(); } catch (e) { }
  }
  function _whoosh() {
    const t = ctx.currentTime;
    const s = noiseSource(false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    s.connect(bp); bp.connect(g); g.connect(bus); s.start(t); s.stop(t + 0.5);
  }
  function levelUp() {
    try {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.16, 'triangle', 0.12), i * 85));
    } catch (e) { }
  }

  return {
    init, resume, setMuted, isMuted, engine, engineOff, skid, wind, rain, kerb, gravel, nitro,
    rival, rivalOff, rivalPass,
    coin, crash, beep, click, whoosh, levelUp, shift, pop,
    get ready() { return started; }
  };
})();
