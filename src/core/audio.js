/* Apex Formula GP v1.5.0 · src/core/audio.js — V6 Turbo-Hybrid, Doppler Passing, Trackside & Crowd Audio */
(function (root) {
 'use strict';

 function _clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
 }

 function _num(v, fallback) {
  if (fallback === undefined) fallback = 0;
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
 }

 function _isDocHidden() {
  return typeof document !== 'undefined' && !!document.hidden;
 }

 const UP_THRESH = [70, 120, 170, 225, 280, 335, 395, 520];
 const C_SOUND_MPS = 343;
 const POOL_SIZE = 4;
 const MAX_DIST_ENTER = 480; // 96 m (1 unit = 0.2 m)
 const MAX_DIST_EXIT = 550;  // 110 m hysteresis exit
 const VOICE_COOLDOWN = 0.6;

 class Sfx {
  constructor() {
   this.ev = 0.7;
   this.sv = 0.7;
   this.mu = false;
   this.mus = true;
   this.mode = 'v8';
   this.bgm = null;
   this.A = null;

   this._wantTheme = 'off';
   this.theme = 'off';
   this.mOn = false;
   this._mp3Err = false;
   this._bf = null;
   this.mInt = null;
   this.mg = null;
   this.mlp = null;
   this.mo = null;
   this.mStep = 0;

   this._nodesReady = false;
   this._loopSources = [];
   this._passPool = [];
   this._lastResumeMs = 0;
   this._lastEngAt = 0;
   this._lastShiftAt = -10;
   this._lastGear = null;
   this._turboSpool = 0;
   this._prevThr = 0;
   this._blowOffUntil = -1;
   this._burbleBoostUntil = -1;
   this._curSpd = 0;
   this._curBrk = 0;
   this._hasCarTelemetry = false;
   this._crowdExcite = 0;
   this._lastPos = null;
   this._lastGantryIdx = -1;
   this._lastGantryAt = -10;
   this._lastPassCheckIdx = -1;
  }

  _getAudioCtor() {
   if (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
    return window.AudioContext || window.webkitAudioContext;
   }
   if (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext)) {
    return globalThis.AudioContext || globalThis.webkitAudioContext;
   }
   return null;
  }

  _resume(force) {
   const A = this.A;
   if (!A) return;
   const st = A.state;
   if (st !== 'suspended' && st !== 'interrupted') return;
   const now = Date.now();
   if (!force && now - this._lastResumeMs < 250) return;
   this._lastResumeMs = now;
   try {
    if (typeof A.resume === 'function') {
     const p = A.resume();
     if (p && typeof p.catch === 'function') p.catch(() => {});
    }
   } catch (e) {}
  }

  _paramSet(param, val, t, tau) {
   if (!param || !Number.isFinite(val)) return;
   try {
    const time = Number.isFinite(t) ? t : (this.A ? _num(this.A.currentTime, 0) : 0);
    if (tau > 0 && typeof param.setTargetAtTime === 'function') {
     param.setTargetAtTime(val, time, tau);
    } else if (typeof param.setValueAtTime === 'function') {
     param.setValueAtTime(val, time);
    } else {
     param.value = val;
    }
   } catch (e) {}
  }

  _rampZero(gainNode, t, dur) {
   if (!gainNode || !gainNode.gain) return;
   try {
    const g = gainNode.gain;
    const time = Number.isFinite(t) ? t : 0;
    const d = _num(dur, 0.035);
    if (typeof g.cancelScheduledValues === 'function') g.cancelScheduledValues(time);
    if (typeof g.setValueAtTime === 'function') g.setValueAtTime(_num(g.value, 0), time);
    if (typeof g.linearRampToValueAtTime === 'function') {
     g.linearRampToValueAtTime(0, time + d);
    } else {
     g.value = 0;
    }
   } catch (e) {}
  }

  _createPanner(A) {
   try {
    if (typeof A.createStereoPanner === 'function') {
     const sp = A.createStereoPanner();
     return {
      nodeInput: sp,
      nodeOutput: sp,
      setPan: (pan, t) => {
       const p = _clamp(_num(pan, 0), -1, 1);
       if (sp.pan) this._paramSet(sp.pan, p, t, 0.025);
      }
     };
    }
   } catch (e) {}

   try {
    if (typeof A.createPanner === 'function') {
     const pn = A.createPanner();
     try { pn.panningModel = 'equalpower'; } catch (e) {}
     return {
      nodeInput: pn,
      nodeOutput: pn,
      setPan: (pan, t) => {
       const p = _clamp(_num(pan, 0), -1, 1);
       const z = Math.sqrt(Math.max(0.01, 1 - p * p));
       try {
        if (pn.positionX && typeof pn.positionX.setTargetAtTime === 'function') {
         pn.positionX.setTargetAtTime(p, t, 0.025);
         if (pn.positionY) pn.positionY.setTargetAtTime(0, t, 0.025);
         if (pn.positionZ) pn.positionZ.setTargetAtTime(z, t, 0.025);
        } else if (typeof pn.setPosition === 'function') {
         pn.setPosition(p, 0, z);
        }
       } catch (err) {}
      }
     };
    }
   } catch (e) {}

   try {
    if (typeof A.createChannelMerger === 'function') {
     const inG = A.createGain();
     const gL = A.createGain();
     const gR = A.createGain();
     const merger = A.createChannelMerger(2);
     inG.connect(gL);
     inG.connect(gR);
     gL.connect(merger, 0, 0);
     gR.connect(merger, 0, 1);
     return {
      nodeInput: inG,
      nodeOutput: merger,
      setPan: (pan, t) => {
       const p = _clamp(_num(pan, 0), -1, 1);
       const ang = (p + 1) * Math.PI * 0.25;
       this._paramSet(gL.gain, Math.cos(ang), t, 0.025);
       this._paramSet(gR.gain, Math.sin(ang), t, 0.025);
      }
     };
    }
   } catch (e) {}

   const pass = A.createGain();
   return {
    nodeInput: pass,
    nodeOutput: pass,
    setPan: () => {}
   };
  }

  _mkOsc(A, type, freq) {
   const o = A.createOscillator();
   o.type = type;
   if (freq !== undefined && o.frequency) o.frequency.value = freq;
   o.start();
   this._loopSources.push(o);
   return o;
  }

  _mkNoiseLoop(A, buf) {
   const s = A.createBufferSource();
   s.buffer = buf;
   s.loop = true;
   s.start();
   this._loopSources.push(s);
   return s;
  }

  _mkFilter(A, type, freq, q, gainDb) {
   const flt = A.createBiquadFilter();
   flt.type = type;
   if (freq !== undefined && flt.frequency) flt.frequency.value = freq;
   if (q !== undefined && flt.Q) flt.Q.value = q;
   if (gainDb !== undefined && flt.gain) flt.gain.value = gainDb;
   return flt;
  }

  _mkGain(A, val) {
   const g = A.createGain();
   if (g.gain) g.gain.value = val;
   return g;
  }

  init() {
   try {
    if (this.A && this.A.state === 'closed') {
     this.A = null;
     this._nodesReady = false;
    }
    if (this.A && this._nodesReady) {
     this._resume(true);
     return true;
    }

    const AC = this._getAudioCtor();
    if (!AC) {
     this.A = null;
     return false;
    }

    const A = this.A || (this.A = new AC());
    this._resume(true);
    this._loopSources = [];
    this._passPool = [];

    // Master dynamics compressor & volume sub-buses
    let master;
    if (typeof A.createDynamicsCompressor === 'function') {
     master = A.createDynamicsCompressor();
     try {
      if (master.threshold) master.threshold.value = -14;
      if (master.knee) master.knee.value = 12;
      if (master.ratio) master.ratio.value = 4;
      if (master.attack) master.attack.value = 0.003;
      if (master.release) master.release.value = 0.12;
     } catch (e) {}
    } else {
     master = this._mkGain(A, 1);
    }
    master.connect(A.destination);
    this.raceMaster = master;

    this.engBus = this._mkGain(A, this.mu ? 0 : _clamp(this.ev, 0, 1));
    this.fxBus = this._mkGain(A, this.mu ? 0 : _clamp(this.sv, 0, 1));
    this.engBus.connect(master);
    this.fxBus.connect(master);

    // 1.6L V6 Turbo-Hybrid harmonic stack (LEEtU0os8h4 profile)
    this.oSub = this._mkOsc(A, 'sawtooth', 34);
    this.o1 = this._mkOsc(A, 'sawtooth', 68);
    this.o15 = this._mkOsc(A, 'triangle', 102);
    this.o2 = this._mkOsc(A, 'triangle', 136);
    this.o3 = this._mkOsc(A, 'sine', 204);

    this.gSub = this._mkGain(A, 0.42);
    this.g1 = this._mkGain(A, 0.80);
    this.g15 = this._mkGain(A, 0.24);
    this.g2 = this._mkGain(A, 0.18);
    this.tg = this._mkGain(A, 0);

    this.preShaper = this._mkGain(A, 1.0);
    this.lfoChop = this._mkOsc(A, 'sine', 16);
    this.lfoChopGain = this._mkGain(A, 0);
    this.lfoChop.connect(this.lfoChopGain);
    if (this.preShaper.gain) {
     try { this.lfoChopGain.connect(this.preShaper.gain); } catch (e) {}
    }

    let shaper;
    if (typeof A.createWaveShaper === 'function') {
     shaper = A.createWaveShaper();
     const cv = new Float32Array(256);
     for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 255 - 1;
      cv[i] = Math.tanh(x * 2.2);
     }
     shaper.curve = cv;
     shaper.oversample = '2x';
    } else {
     shaper = this._mkGain(A, 1);
    }
    this.shaper = shaper;

    this.body = this._mkFilter(A, 'peaking', 280, 1.6, 5.5);
    this.f = this._mkFilter(A, 'lowpass', 680, 1.1);
    this.hc = this._mkFilter(A, 'highshelf', 1850, undefined, -16);
    this.engDipGain = this._mkGain(A, 1.0);
    this.g = this._mkGain(A, 0);

    this.oSub.connect(this.gSub); this.gSub.connect(this.preShaper);
    this.o1.connect(this.g1);     this.g1.connect(this.preShaper);
    this.o15.connect(this.g15);   this.g15.connect(this.preShaper);
    this.o2.connect(this.g2);     this.g2.connect(this.preShaper);
    this.o3.connect(this.tg);     this.tg.connect(this.preShaper);

    this.preShaper.connect(shaper);
    shaper.connect(this.body);
    this.body.connect(this.f);
    this.f.connect(this.hc);
    this.hc.connect(this.engDipGain);
    this.engDipGain.connect(this.g);
    this.g.connect(this.engBus);

    // Shared white noise buffer
    const sr = _num(A.sampleRate, 44100);
    const buf = A.createBuffer(1, sr, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    this.nb = buf;

    // Turbo compressor whine + idle flutter / lift blow-off
    this.oTurbo = this._mkOsc(A, 'sine', 2500);
    this.turboGain = this._mkGain(A, 0);
    this.oTurbo.connect(this.turboGain);
    this.turboGain.connect(this.engBus);

    const turbAirSrc = this._mkNoiseLoop(A, buf);
    this.bpTurbo = this._mkFilter(A, 'bandpass', 3200, 4.5);
    this.turboAirG = this._mkGain(A, 0);
    turbAirSrc.connect(this.bpTurbo);
    this.bpTurbo.connect(this.turboAirG);
    this.turboAirG.connect(this.engBus);

    // MGU-K electric motor whine
    this.oMguk = this._mkOsc(A, 'sine', 900);
    this.bpMguk = this._mkFilter(A, 'bandpass', 900, 6.0);
    this.mgukG = this._mkGain(A, 0);
    this.oMguk.connect(this.bpMguk);
    this.bpMguk.connect(this.mgukG);
    this.mgukG.connect(this.engBus);

    // High-speed aerodynamic wind rush
    const windSrc = this._mkNoiseLoop(A, buf);
    this.bpWind = this._mkFilter(A, 'bandpass', 380, 0.7);
    this.windG = this._mkGain(A, 0);
    windSrc.connect(this.bpWind);
    this.bpWind.connect(this.windG);
    this.windG.connect(this.fxBus);

    // Exhaust overrun burble
    const burSrc = this._mkNoiseLoop(A, buf);
    this.bpBur = this._mkFilter(A, 'bandpass', 230, 2.0);
    this.burG = this._mkGain(A, 0);
    burSrc.connect(this.bpBur);
    this.bpBur.connect(this.burG);
    this.burG.connect(this.engBus);

    // Scrubbed tyre screech
    const scrSrc = this._mkNoiseLoop(A, buf);
    this.bpScreech = this._mkFilter(A, 'bandpass', 1750, 1.6);
    this.sg = this._mkGain(A, 0);
    scrSrc.connect(this.bpScreech);
    this.bpScreech.connect(this.sg);
    this.sg.connect(this.fxBus);

    // Carbon brake squeal
    const brkSrc = this._mkNoiseLoop(A, buf);
    this.bpBrake = this._mkFilter(A, 'bandpass', 2850, 3.2);
    this.bg = this._mkGain(A, 0);
    brkSrc.connect(this.bpBrake);
    this.bpBrake.connect(this.bg);
    this.bg.connect(this.fxBus);

    // Pooled Doppler passing voices (POOL_SIZE = 4) — warm waveshaped F1 exhaust + chesty aero flyby whoosh (zero mosquito buzz)
    for (let i = 0; i < POOL_SIZE; i++) {
     const vSub = this._mkOsc(A, 'sawtooth', 48);
     const vOsc1 = this._mkOsc(A, 'sawtooth', 96);
     const vOsc2 = this._mkOsc(A, 'triangle', 144);
     const vGSub = this._mkGain(A, 0.55);
     const vG1 = this._mkGain(A, 0.90);
     const vG2 = this._mkGain(A, 0.48);
     const vShape = typeof A.createWaveShaper === 'function' ? A.createWaveShaper() : this._mkGain(A, 1);
     if (vShape.curve !== undefined && this.shaper && this.shaper.curve) { vShape.curve = this.shaper.curve; vShape.oversample = '2x'; }
     const vLP = this._mkFilter(A, 'lowpass', 680, 1.1);
     const vEngGain = this._mkGain(A, 0);

     const vWhooshSrc = this._mkNoiseLoop(A, buf);
     const vWhooshBP = this._mkFilter(A, 'bandpass', 380, 0.85);
     const vWhooshGain = this._mkGain(A, 0);

     const panner = this._createPanner(A);
     vSub.connect(vGSub); vGSub.connect(vShape);
     vOsc1.connect(vG1); vG1.connect(vShape);
     vOsc2.connect(vG2); vG2.connect(vShape);
     vShape.connect(vLP);
     vLP.connect(vEngGain);
     vEngGain.connect(panner.nodeInput);

     vWhooshSrc.connect(vWhooshBP);
     vWhooshBP.connect(vWhooshGain);
     vWhooshGain.connect(panner.nodeInput);

     panner.nodeOutput.connect(this.fxBus);

     this._passPool.push({
      oscSub: vSub,
      osc1: vOsc1,
      osc2: vOsc2,
      engLP: vLP,
      engGain: vEngGain,
      whooshBP: vWhooshBP,
      whooshGain: vWhooshGain,
      panner,
      carRef: null,
      cooldownUntil: -1,
      active: false
     });
    }

    // Trackside barrier/wall/tunnel 16 ms reflection slap + canyon air whoosh
    this.wallDelay = typeof A.createDelay === 'function' ? A.createDelay(0.1) : this._mkGain(A, 1);
    if (this.wallDelay.delayTime) this.wallDelay.delayTime.value = 0.016;
    this.wallBP = this._mkFilter(A, 'bandpass', 720, 1.2);
    this.wallPan = this._createPanner(A);
    this.wallG = this._mkGain(A, 0);
    this.g.connect(this.wallDelay);
    this.wallDelay.connect(this.wallBP);
    this.wallBP.connect(this.wallPan.nodeInput);
    this.wallPan.nodeOutput.connect(this.wallG);
    this.wallG.connect(this.fxBus);

    const wallWhooshSrc = this._mkNoiseLoop(A, buf);
    this.wallWhooshBP = this._mkFilter(A, 'bandpass', 550, 0.9);
    this.wallWhooshG = this._mkGain(A, 0);
    wallWhooshSrc.connect(this.wallWhooshBP);
    this.wallWhooshBP.connect(this.wallWhooshG);
    this.wallWhooshG.connect(this.fxBus);

    // Dynamic crowd ambience (dual parallel formants)
    const crowdSrc = this._mkNoiseLoop(A, buf);
    this.crowdF1 = this._mkFilter(A, 'bandpass', 420, 1.3);
    this.crowdF2 = this._mkFilter(A, 'bandpass', 980, 1.8);
    this.crowdG = this._mkGain(A, 0);
    crowdSrc.connect(this.crowdF1);
    crowdSrc.connect(this.crowdF2);
    this.crowdF1.connect(this.crowdG);
    this.crowdF2.connect(this.crowdG);
    this.crowdG.connect(this.fxBus);

    this._lastEngAt = _num(A.currentTime, 0);
    this._lastShiftAt = -10;
    this._lastGantryAt = -10;
    this._lastGantryIdx = -1;
    this._blowOffUntil = -1;
    this._burbleBoostUntil = -1;
    this._nodesReady = true;

    if (this._wantTheme && this._wantTheme !== 'off') {
     this.playTheme(this._wantTheme);
    }
    return true;
   } catch (e) {
    this.A = null;
    this._nodesReady = false;
    return false;
   }
  }

  setVol(v, sv) {
   if (v && typeof v === 'object') {
    if (v.ev !== undefined) this.ev = _clamp(_num(v.ev, this.ev), 0, 1);
    if (v.sv !== undefined) this.sv = _clamp(_num(v.sv, this.sv), 0, 1);
    if (v.mu !== undefined) this.mu = !!v.mu;
    if (v.mus !== undefined) this.mus = !!v.mus;
   } else if (v !== undefined) {
    const n1 = _clamp(_num(v, this.ev), 0, 1);
    if (sv === undefined) {
     this.ev = n1;
     this.sv = n1;
    } else {
     this.ev = n1;
     this.sv = _clamp(_num(sv, this.sv), 0, 1);
    }
   }

   const evTarget = this.mu ? 0 : this.ev;
   const svTarget = this.mu ? 0 : this.sv;
   if (this.A) {
    const t = _num(this.A.currentTime, 0);
    if (this.engBus && this.engBus.gain) this._paramSet(this.engBus.gain, evTarget, t, 0.03);
    if (this.fxBus && this.fxBus.gain) this._paramSet(this.fxBus.gain, svTarget, t, 0.03);
    if (this.mg && this.mg.gain && this.mOn) {
     const mTgt = this.mu || !this.mus ? 0 : (this.theme === 'outro' ? 0.20 : 0.16) * this.sv;
     this._paramSet(this.mg.gain, mTgt, t, 0.05);
    }
   }
   if (this.bgm) {
    try {
     this.bgm.volume = (this.mu || !this.mus) ? 0 : _clamp(0.48 * this.sv, 0, 1);
    } catch (e) {}
   }
  }

  engine(r, th, v, ers, dt) {
   if (!this.A || !this._nodesReady) return;
   r = _clamp(_num(r, 0.3), 0, 1.25);
   th = _clamp(_num(th, 0), 0, 1);
   v = _clamp(_num(v, 0), 0, 1.5);
   ers = !!ers;

   try {
    const t = _num(this.A.currentTime, 0);
    const stepDt = dt !== undefined ? _clamp(_num(dt, 1 / 60), 0.001, 0.2) : _clamp(t - this._lastEngAt, 0.001, 0.1);
    this._lastEngAt = t;

    const effV = this.mu ? 0 : v;
    const rNorm = _clamp((r - 0.30) / 0.70, 0, 1);
    const rpm = r < 0.30 ? 3550 + (r / 0.30) * 250 : 3800 + rNorm * 9700;
    // Warm, deep authentic F1 exhaust firing fundamental (66 Hz throaty idle -> 262 Hz full-load scream, zero synth mosquito buzz)
    const fFire = 66 + Math.pow(rNorm, 1.08) * 196;

    const spd = this._hasCarTelemetry ? this._curSpd : rNorm * 450;
    const brk = this._hasCarTelemetry ? this._curBrk : 0;
    this._hasCarTelemetry = false;
    const spdNorm = _clamp(spd / 500, 0, 1.1);

    // Asymmetric turbo spool lag
    const spoolTarget = _clamp(0.45 * rNorm + 0.45 * th + (ers ? 0.15 : 0), 0, 1);
    const tau = spoolTarget > this._turboSpool ? 0.10 : 0.22;
    this._turboSpool += (spoolTarget - this._turboSpool) * (1 - Math.exp(-stepDt / tau));

    if (th < 0.12 && this._prevThr >= 0.25 && this._turboSpool > 0.45) {
     this._blowOffUntil = t + 0.16;
    }
    this._prevThr = th;

    // Harmonic stack (throaty sub-bass + twin firing harmonics + warm mid bark)
    this._paramSet(this.oSub.frequency, fFire * 0.501, t, 0.022);
    this._paramSet(this.o1.frequency, fFire, t, 0.020);
    this._paramSet(this.o15.frequency, fFire * 1.498, t, 0.022);
    this._paramSet(this.o2.frequency, fFire * 2.004, t, 0.022);
    this._paramSet(this.o3.frequency, fFire * 2.996, t, 0.025);

    this._paramSet(this.g15.gain, 0.42 * (0.55 + 0.45 * th), t, 0.03);
    this._paramSet(this.g2.gain, 0.26 * (0.35 + 0.65 * rNorm), t, 0.03);
    this._paramSet(this.tg.gain, effV * 0.10 * rNorm * (0.4 + 0.6 * th), t, 0.03);

    // Idle rough combustion chop LFO (strongest at 3,800-4,200 RPM idle)
    const chopDepth = (effV > 0 ? 1 : 0) * 0.14 * (1 - _clamp(rNorm / 0.18, 0, 1)) * (1 - th);
    this._paramSet(this.lfoChop.frequency, 16 + 6 * rNorm, t, 0.04);
    this._paramSet(this.lfoChopGain.gain, chopDepth, t, 0.04);

    // Exhaust formant & filter sweep (kept warm below 1900 Hz so zero piercing metallic harshness)
    this._paramSet(this.preShaper.gain, 0.92 + 0.35 * th, t, 0.03);
    this._paramSet(this.body.frequency, 195 + rNorm * 320 + th * 75, t, 0.04);
    this._paramSet(this.f.frequency, 360 + th * 880 + rNorm * 780 + (ers ? 180 : 0), t, 0.035);

    const engMaster = effV * (0.105 + th * 0.092 + (ers ? 0.014 : 0));
    this._paramSet(this.g.gain, engMaster, t, 0.03);

    // Keep bus volumes synced with ev/sv/mu
    this._paramSet(this.engBus.gain, this.mu ? 0 : _clamp(this.ev, 0, 1), t, 0.03);
    this._paramSet(this.fxBus.gain, this.mu ? 0 : _clamp(this.sv, 0, 1), t, 0.03);

    // Subtle turbo breath (no harsh piercing sine whistle)
    this._paramSet(this.oTurbo.frequency, 1350 + this._turboSpool * 1350, t, 0.04);
    this._paramSet(this.turboGain.gain, 0.004 * this._turboSpool * (0.3 + 0.7 * th) * effV, t, 0.04);

    let turboAirGain = 0;
    let turboAirFreq = 1800 + this._turboSpool * 1400;
    if (rpm <= 4300 && th < 0.12) {
     const flutter = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 10.5);
     turboAirFreq = 1100 + 350 * flutter;
     turboAirGain = 0.005 * flutter * effV;
    } else if (t < this._blowOffUntil) {
     const rem = _clamp((this._blowOffUntil - t) / 0.16, 0, 1);
     turboAirFreq = 1700 + 1100 * rem;
     turboAirGain = 0.022 * this._turboSpool * rem * effV;
    }
    this._paramSet(this.bpTurbo.frequency, turboAirFreq, t, 0.025);
    this._paramSet(this.turboAirG.gain, turboAirGain, t, 0.02);

    // Subtle MGU-K electric hum (only noticeable on ERS boost or heavy regen braking)
    const mgukFreq = 620 + spdNorm * 1100 + (ers ? 240 : 0);
    const mgukDrive = (ers ? 0.008 : 0) + (brk > 0.25 && spd > 70 ? 0.007 * brk : 0);
    this._paramSet(this.oMguk.frequency, mgukFreq, t, 0.03);
    this._paramSet(this.bpMguk.frequency, mgukFreq, t, 0.03);
    this._paramSet(this.mgukG.gain, effV * mgukDrive, t, 0.03);

    // Speed-squared aerodynamic wind rush
    this._paramSet(this.bpWind.frequency, 380 + spdNorm * spdNorm * 950, t, 0.04);
    this._paramSet(this.windG.gain, 0.075 * spdNorm * spdNorm * effV, t, 0.04);

    // Off-throttle overrun burble + downshift crackle sustain
    let burble = (effV > 0 && th < 0.10 && r > 0.40) ? (0.042 + 0.024 * Math.sin(t * 58)) * (r - 0.35) : 0;
    if (t < this._burbleBoostUntil && effV > 0) {
     burble = Math.max(burble, 0.065 * _clamp((this._burbleBoostUntil - t) / 0.14, 0, 1));
    }
    this._paramSet(this.burG.gain, burble, t, 0.025);
   } catch (e) {}
  }

  update(car, dt) {
   if (!this.A || !this._nodesReady) return;
   if (!car || typeof car !== 'object') {
    this._hasCarTelemetry = true;
    this._curSpd = 0;
    this._curBrk = 0;
    this.engine(0.3, 0, 0, false, dt);
    this.brake(0);
    this.screech(0);
    return;
   }

   const vx = _num(car.vx, 0);
   const vy = _num(car.vy, 0);
   const spd = Math.max(0, _num(car.spd, Math.hypot(vx, vy)));
   const thr = _clamp(_num(car.thr, 0), 0, 1);
   const brk = _clamp(_num(car.brk, 0), 0, 1);
   const slip = Math.max(0, _num(car.slip, 0));
   const rpm = car.rpm != null ? _clamp(_num(car.rpm, 0.3), 0, 1.25) : _clamp(0.28 + (spd / 450) * 0.72, 0.28, 1.0);
   const ers = !!(car.ersOn && (car.ers === undefined || _num(car.ers, 0) > 0));

   let gear = car.gear != null ? Math.round(_num(car.gear, 1)) : 1;
   if (car.gear == null) {
    let g = 0;
    while (g < 7 && spd > UP_THRESH[g]) g++;
    gear = g + 1;
   }
   gear = _clamp(gear, 1, 8);

   if (this._lastGear !== null && gear !== this._lastGear && spd > 35 && !car.dnf) {
    this.shift(gear > this._lastGear);
   }
   this._lastGear = gear;

   this._hasCarTelemetry = true;
   this._curSpd = spd;
   this._curBrk = brk;

   this.engine(rpm, thr, car.dnf ? 0 : 1, ers, dt);
   this.brake(brk > 0.25 && spd > 60 && !car.dnf ? brk * Math.min(1, spd / 240) : 0);
   this.screech(car.dnf ? 0 : _clamp((slip - 46) / 95, 0, 1));
  }

  shift(up) {
   if (!this.A || !this._nodesReady || this.mu) return;
   this._resume(false);
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    if (t - this._lastShiftAt < 0.055) return;
    this._lastShiftAt = t;

    if (up) {
     // Ignition-cut torque dip (~45 ms)
     if (this.engDipGain && this.engDipGain.gain) {
      const dg = this.engDipGain.gain;
      if (typeof dg.cancelScheduledValues === 'function') dg.cancelScheduledValues(t);
      if (typeof dg.setValueAtTime === 'function') dg.setValueAtTime(1.0, t);
      if (typeof dg.linearRampToValueAtTime === 'function') {
       dg.linearRampToValueAtTime(0.12, t + 0.008);
       dg.setValueAtTime(0.12, t + 0.030);
       dg.linearRampToValueAtTime(1.0, t + 0.048);
      }
     }
     // Exhaust upshift pop
     if (this.nb) {
      const n = A.createBufferSource();
      n.buffer = this.nb;
      const bp = this._mkFilter(A, 'bandpass', 320, 1.4);
      const g = this._mkGain(A, 0.22);
      if (g.gain && typeof g.gain.exponentialRampToValueAtTime === 'function') {
       g.gain.setValueAtTime(0.22, t);
       g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      }
      n.connect(bp); bp.connect(g); g.connect(this.fxBus || A.destination);
      n.start(t); n.stop(t + 0.06);
     }
     // Pneumatic actuator sub-thump
     const thump = A.createOscillator();
     const tg = this._mkGain(A, 0.18);
     thump.type = 'sine';
     if (thump.frequency) {
      if (typeof thump.frequency.setValueAtTime === 'function') thump.frequency.setValueAtTime(140, t);
      if (typeof thump.frequency.exponentialRampToValueAtTime === 'function') thump.frequency.exponentialRampToValueAtTime(65, t + 0.04);
     }
     if (tg.gain && typeof tg.gain.exponentialRampToValueAtTime === 'function') {
      tg.gain.setValueAtTime(0.18, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
     }
     thump.connect(tg); tg.connect(this.fxBus || A.destination);
     thump.start(t); thump.stop(t + 0.05);
    } else {
     // Downshift throttle-blip pitch kick (warm lowpass-filtered F1 exhaust bark)
     const fBase = this.o1 && this.o1.frequency ? _num(this.o1.frequency.value, 160) : 160;
     const blip = A.createOscillator();
     const blipLP = this._mkFilter(A, 'lowpass', 920, 1.3);
     const bg = this._mkGain(A, 0.13);
     blip.type = 'sawtooth';
     if (blip.frequency && typeof blip.frequency.setValueAtTime === 'function') {
      blip.frequency.setValueAtTime(fBase, t);
      if (typeof blip.frequency.linearRampToValueAtTime === 'function') {
       blip.frequency.linearRampToValueAtTime(fBase * 1.24, t + 0.032);
       blip.frequency.linearRampToValueAtTime(fBase * 1.04, t + 0.085);
      }
     }
     if (bg.gain && typeof bg.gain.exponentialRampToValueAtTime === 'function') {
      bg.gain.setValueAtTime(0.13, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
     }
     blip.connect(blipLP); blipLP.connect(bg); bg.connect(this.engBus || A.destination);
     blip.start(t); blip.stop(t + 0.10);

     this._burbleBoostUntil = t + 0.14;

     // Staggered overrun crackle pops
     if (this.nb) {
      for (let k = 0; k < 3; k++) {
       const dtPop = 0.015 + k * 0.028;
       const n = A.createBufferSource();
       n.buffer = this.nb;
       const bp = this._mkFilter(A, 'bandpass', 360 + k * 145, 2.1);
       const peak = Math.max(0.001, 0.16 - k * 0.025);
       const g = this._mkGain(A, peak);
       if (g.gain && typeof g.gain.exponentialRampToValueAtTime === 'function') {
        g.gain.setValueAtTime(peak, t + dtPop);
        g.gain.exponentialRampToValueAtTime(0.001, t + dtPop + 0.028);
       }
       n.connect(bp); bp.connect(g); g.connect(this.fxBus || A.destination);
       n.start(t + dtPop); n.stop(t + dtPop + 0.032);
      }
     }
    }
   } catch (e) {}
  }

  brake(v) {
   if (!this.A || !this.bg) return;
   try {
    const val = this.mu ? 0 : _clamp(_num(v, 0), 0, 1);
    const t = _num(this.A.currentTime, 0);
    if (this.bpBrake) this._paramSet(this.bpBrake.frequency, 2600 + val * 800, t, 0.04);
    this._paramSet(this.bg.gain, val * 0.055, t, 0.04);
   } catch (e) {}
  }

  screech(v) {
   if (!this.A || !this.sg) return;
   try {
    const val = this.mu ? 0 : _clamp(_num(v, 0), 0, 1);
    const t = _num(this.A.currentTime, 0);
    if (this.bpScreech) this._paramSet(this.bpScreech.frequency, 1550 + val * 520, t, 0.045);
    this._paramSet(this.sg.gain, val * 0.12, t, 0.05);
   } catch (e) {}
  }

  crash(v, severity) {
   if (!this.A || this.mu) return;
   this._resume(false);
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const vel = _clamp(_num(v, 0.5), 0, 1);
    const sev = _clamp(_num(severity, vel), 0.08, 1);
    const dst = this.fxBus || A.destination;

    // Layer 1: Sub-bass chassis thud (90 -> 42 Hz)
    const sub = A.createOscillator();
    const subG = this._mkGain(A, 0.45 * sev);
    sub.type = 'sine';
    if (sub.frequency) {
     if (typeof sub.frequency.setValueAtTime === 'function') sub.frequency.setValueAtTime(90, t);
     if (typeof sub.frequency.exponentialRampToValueAtTime === 'function') sub.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    }
    if (subG.gain && typeof subG.gain.exponentialRampToValueAtTime === 'function') {
     subG.gain.setValueAtTime(Math.max(0.001, 0.45 * sev), t);
     subG.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    }
    sub.connect(subG); subG.connect(dst);
    sub.start(t); sub.stop(t + 0.22);

    if (!this.nb) return;

    // Layer 2: Carbon/metallic crunch burst
    const cr = A.createBufferSource();
    cr.buffer = this.nb;
    const crBp = this._mkFilter(A, 'bandpass', 850 + sev * 550, 1.1);
    const crHp = this._mkFilter(A, 'highpass', 1800, 0.7);
    const crG = this._mkGain(A, 0.38 * sev);
    if (crG.gain && typeof crG.gain.exponentialRampToValueAtTime === 'function') {
     crG.gain.setValueAtTime(Math.max(0.001, 0.38 * sev), t);
     crG.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    }
    cr.connect(crBp); crBp.connect(crG);
    cr.connect(crHp); crHp.connect(crG);
    crG.connect(dst);
    cr.start(t); cr.stop(t + 0.30);

    // Layer 3: Staggered debris scatter grains
    const grains = 4 + Math.round(sev * 4);
    for (let i = 0; i < grains; i++) {
     const delay = 0.04 + (i / grains) * 0.32 + Math.random() * 0.03;
     const dn = A.createBufferSource();
     dn.buffer = this.nb;
     const dbp = this._mkFilter(A, 'bandpass', 1600 + Math.random() * 2600, 3.5);
     const dg = this._mkGain(A, 0.14 * sev);
     if (dg.gain && typeof dg.gain.exponentialRampToValueAtTime === 'function') {
      dg.gain.setValueAtTime(Math.max(0.001, 0.14 * sev * (1 - i / (grains + 2))), t + delay);
      dg.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.065);
     }
     dn.connect(dbp); dbp.connect(dg); dg.connect(dst);
     dn.start(t + delay); dn.stop(t + delay + 0.075);
    }

    // Layer 4: Post-impact tyre screech decay
    if (sev > 0.2) {
     const sc = A.createBufferSource();
     sc.buffer = this.nb;
     const sbp = this._mkFilter(A, 'bandpass', 1650, 2.0);
     const sg = this._mkGain(A, 0.001);
     if (sg.gain) {
      if (typeof sg.gain.setValueAtTime === 'function') sg.gain.setValueAtTime(0.001, t + 0.05);
      if (typeof sg.gain.linearRampToValueAtTime === 'function') sg.gain.linearRampToValueAtTime(0.16 * sev, t + 0.09);
      if (typeof sg.gain.exponentialRampToValueAtTime === 'function') sg.gain.exponentialRampToValueAtTime(0.001, t + 0.50);
     }
     sc.connect(sbp); sbp.connect(sg); sg.connect(dst);
     sc.start(t + 0.05); sc.stop(t + 0.52);
    }
   } catch (e) {}
  }

  gun() {
   if (!this.A || this.mu) return;
   this._resume(false);
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const o = A.createOscillator();
    const g = this._mkGain(A, 0.16);
    o.type = 'sawtooth';
    if (o.frequency) {
     if (typeof o.frequency.setValueAtTime === 'function') o.frequency.setValueAtTime(620, t);
     if (typeof o.frequency.exponentialRampToValueAtTime === 'function') {
      o.frequency.exponentialRampToValueAtTime(1180, t + 0.09);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.22);
     }
    }
    if (g.gain && typeof g.gain.exponentialRampToValueAtTime === 'function') {
     g.gain.setValueAtTime(0.16, t);
     g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    }
    o.connect(g); g.connect(this.fxBus || A.destination);
    o.start(t); o.stop(t + 0.24);
   } catch (e) {}
  }

  beep(fOrHi, d, v) {
   if (!this.A || this.mu) return;
   this._resume(false);
   try {
    let freq, dur, vol;
    if (typeof fOrHi === 'boolean') {
     freq = fOrHi ? 1200 : 660;
     dur = fOrHi ? 0.45 : 0.15;
     vol = fOrHi ? 0.85 : 0.68;
    } else {
     freq = _clamp(_num(fOrHi, 660), 40, 12000);
     dur = _clamp(_num(d, 0.15), 0.02, 2.0);
     vol = _clamp(_num(v, 0.5), 0, 1.5);
    }
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const o = A.createOscillator();
    const g = this._mkGain(A, Math.max(0.001, vol * 0.3));
    o.type = 'square';
    if (o.frequency) o.frequency.value = freq;
    if (g.gain && typeof g.gain.exponentialRampToValueAtTime === 'function') {
     g.gain.setValueAtTime(Math.max(0.001, vol * 0.3), t);
     g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    }
    o.connect(g); g.connect(this.fxBus || A.destination);
    o.start(t); o.stop(t + dur + 0.01);
   } catch (e) {}
  }

  fanfare() {
   if (!this.A || this.mu) return;
   this._resume(false);
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const notes = [261.63, 329.63, 392.0, 523.25];
    for (let i = 0; i < notes.length; i++) {
     const o = A.createOscillator();
     const g = this._mkGain(A, 0.001);
     o.type = 'triangle';
     if (o.frequency) o.frequency.value = notes[i];
     if (g.gain) {
      if (typeof g.gain.setValueAtTime === 'function') g.gain.setValueAtTime(0.001, t + i * 0.08);
      if (typeof g.gain.linearRampToValueAtTime === 'function') g.gain.linearRampToValueAtTime(0.14, t + i * 0.08 + 0.06);
      if (typeof g.gain.exponentialRampToValueAtTime === 'function') g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 1.6);
     }
     o.connect(g); g.connect(this.fxBus || A.destination);
     o.start(t + i * 0.08); o.stop(t + i * 0.08 + 1.7);
    }
   } catch (e) {}
  }

  firework() {
   if (!this.A || this.mu || !this.nb || _isDocHidden() || !(_num(this.sv, 0) > 0.01)) return;
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const n = A.createBufferSource();
    n.buffer = this.nb;
    const bp = this._mkFilter(A, 'bandpass', 950 + Math.random() * 900, 1.1);
    const g = this._mkGain(A, 0.001);
    if (g.gain) {
     if (typeof g.gain.setValueAtTime === 'function') g.gain.setValueAtTime(0.001, t);
     if (typeof g.gain.linearRampToValueAtTime === 'function') g.gain.linearRampToValueAtTime(0.11, t + 0.018);
     if (typeof g.gain.exponentialRampToValueAtTime === 'function') g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
    }
    n.connect(bp); bp.connect(g); g.connect(this.fxBus || A.destination);
    n.start(t); n.stop(t + 0.45);
   } catch (e) {}
  }

  _fadeMp3(target, ms, pauseAtEnd) {
   const el = this.bgm;
   if (!el) return;
   if (this._bf) {
    clearInterval(this._bf);
    this._bf = null;
   }
   const start = _num(el.volume, 0);
   const steps = Math.max(1, Math.round(_num(ms, 400) / 25));
   let k = 0;
   this._bf = setInterval(() => {
    k++;
    const u = Math.min(1, k / steps);
    try { el.volume = _clamp(start + (target - start) * u, 0, 1); } catch (e) {}
    if (k >= steps) {
     clearInterval(this._bf);
     this._bf = null;
     if (pauseAtEnd && target <= 0.002) {
      try { el.pause(); } catch (e) {}
     }
    }
   }, 25);
  }

  playTheme(mode) {
   const prev = this._wantTheme || 'off';
   this._wantTheme = mode || 'off';
   const wantOn = this._wantTheme !== 'off' && !this.mu && this.mus !== false && !_isDocHidden();
   const vol = _clamp(0.48 * _num(this.sv, 0.7), 0, 1);

   if (!this._mp3Err && typeof Audio !== 'undefined') {
    try {
     if (!this.bgm) {
      const a = this.bgm = new Audio('assets/music/theme.mp3');
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      if (typeof a.setAttribute === 'function') {
       a.setAttribute('playsinline', '');
       a.setAttribute('webkit-playsinline', '');
      }
      a.onerror = () => {
       this._mp3Err = true;
       this.bgm = null;
       if (this._wantTheme !== 'off') this._playSynth(this._wantTheme);
      };
     }
     const a = this.bgm;
     if (wantOn) {
      if (this._wantTheme === 'outro' && prev !== 'outro') {
       try { a.currentTime = 96; } catch (e) {}
      } else if (this._wantTheme === 'intro' && prev === 'off' && a.paused) {
       try { if (a.currentTime > 90) a.currentTime = 0; } catch (e) {}
      }
      if (typeof a.play === 'function') {
       const p = a.play();
       if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      this._fadeMp3(vol, 380, false);
      this._playSynth('off');
      this.theme = this._wantTheme;
      this.mOn = true;
      return;
     } else {
      this._fadeMp3(0, 420, true);
      this._playSynth('off');
      this.theme = 'off';
      this.mOn = false;
      return;
     }
    } catch (e) {
     this._mp3Err = true;
    }
   }
   this._playSynth(this._wantTheme);
  }

  _playSynth(mode) {
   try {
    if (!this.A) return;
    this._resume(false);
    if (!this.mg) {
     const A = this.A;
     this.mg = this._mkGain(A, 0);
     this.mlp = this._mkFilter(A, 'lowpass', 1050);
     this.mg.connect(this.mlp);
     this.mlp.connect(A.destination);
     this.mo = [];
     const base = [110, 164.81, 220, 277.18];
     for (let i = 0; i < base.length; i++) {
      const o = A.createOscillator();
      const g = this._mkGain(A, i < 2 ? 0.18 : 0.1);
      o.type = i % 2 ? 'triangle' : 'sine';
      if (o.frequency) o.frequency.value = base[i];
      o.connect(g);
      g.connect(this.mg);
      o.start();
      this.mo.push(o);
     }
     this.mStep = 0;
     this.mInt = setInterval(() => {
      if (!this.A || _isDocHidden() || this.theme === 'off' || this.mu || this.mus === false || !(_num(this.sv, 0) > 0.005) || (!this._mp3Err && this.bgm)) return;
      const isOut = this.theme === 'outro';
      const pk = Math.max(0.002, (isOut ? 0.075 : 0.05) * _num(this.sv, 0.7));
      const seq = isOut ? [261.63, 329.63, 392.0, 523.25, 659.25, 523.25, 392.0, 523.25] : [220, 277.18, 329.63, 440, 329.63, 277.18, 246.94, 329.63];
      const fr = seq[this.mStep++ % seq.length];
      const o = this.A.createOscillator();
      const g = this._mkGain(this.A, 0.0001);
      const t = _num(this.A.currentTime, 0);
      o.type = isOut ? 'triangle' : 'sine';
      if (o.frequency) o.frequency.value = fr;
      if (g.gain) {
       if (typeof g.gain.setValueAtTime === 'function') g.gain.setValueAtTime(0.0001, t);
       if (typeof g.gain.linearRampToValueAtTime === 'function') g.gain.linearRampToValueAtTime(pk, t + 0.018);
       if (typeof g.gain.exponentialRampToValueAtTime === 'function') g.gain.exponentialRampToValueAtTime(0.0005, t + (isOut ? 0.48 : 0.42));
      }
      o.connect(g); g.connect(this.mg);
      o.start(t); o.stop(t + 0.5);
     }, 440);
    }

    this.theme = mode || 'off';
    const on = this.theme !== 'off' && !this.mu && this.mus !== false;
    const t = _num(this.A.currentTime, 0);
    const freqs = this.theme === 'outro' ? [130.81, 196.0, 261.63, 329.63] : [110, 164.81, 220, 277.18];
    if (this.mo) {
     for (let i = 0; i < this.mo.length; i++) {
      this._paramSet(this.mo[i].frequency, freqs[i], t, 0.25);
     }
    }
    if (this.mlp) this._paramSet(this.mlp.frequency, this.theme === 'outro' ? 1550 : 980, t, 0.25);
    const tgt = on ? (this.theme === 'outro' ? 0.20 : 0.16) * _num(this.sv, 0.7) : 0;
    if (this.mg && this.mg.gain) {
     if (typeof this.mg.gain.cancelScheduledValues === 'function') this.mg.gain.cancelScheduledValues(t);
     if (typeof this.mg.gain.setValueAtTime === 'function') this.mg.gain.setValueAtTime(_num(this.mg.gain.value, 0), t);
     if (typeof this.mg.gain.linearRampToValueAtTime === 'function') {
      this.mg.gain.linearRampToValueAtTime(tgt, t + (on ? 0.38 : 0.25));
     } else {
      this.mg.gain.value = tgt;
     }
    }
    this.mOn = on;
   } catch (e) {}
  }

  music(on) {
   this.playTheme(on ? 'intro' : 'off');
  }

  _triggerGantryWhoosh(spdNorm) {
   if (!this.A || this.mu || !this.nb) return;
   try {
    const A = this.A;
    const t = _num(A.currentTime, 0);
    const n = A.createBufferSource();
    n.buffer = this.nb;
    const bp = this._mkFilter(A, 'bandpass', 920, 1.6);
    if (bp.frequency && typeof bp.frequency.exponentialRampToValueAtTime === 'function') {
     bp.frequency.setValueAtTime(920, t);
     bp.frequency.exponentialRampToValueAtTime(260, t + 0.16);
    }
    const g = this._mkGain(A, 0.09 * spdNorm);
    if (g.gain && typeof g.gain.exponentialRampToValueAtTime === 'function') {
     g.gain.setValueAtTime(Math.max(0.001, 0.09 * spdNorm), t);
     g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    }
    n.connect(bp); bp.connect(g); g.connect(this.fxBus || A.destination);
    n.start(t); n.stop(t + 0.17);
   } catch (e) {}
  }

  updatePassing(playerCar, allCars, track, dt) {
   if (!this.A || !this._nodesReady) return;
   const t = _num(this.A.currentTime, 0);
   const stepDt = _clamp(_num(dt, 1 / 60), 0.001, 0.25);

   if (this.mu || !playerCar || typeof playerCar !== 'object' || playerCar.dnf) {
    for (const v of this._passPool) {
     this._rampZero(v.engGain, t, 0.035);
     this._rampZero(v.whooshGain, t, 0.035);
     v.carRef = null;
     v.active = false;
    }
    this._rampZero(this.wallG, t, 0.035);
    this._rampZero(this.wallWhooshG, t, 0.035);
    this._rampZero(this.crowdG, t, 0.035);
    return;
   }

   try {
    const px = _num(playerCar.x, 0);
    const py = _num(playerCar.y, 0);
    const pa = _num(playerCar.a, 0);
    const pSpd = Math.max(0, _num(playerCar.spd, Math.hypot(_num(playerCar.vx, 0), _num(playerCar.vy, 0))));
    const pvx = _num(playerCar.vx, Math.cos(pa) * pSpd);
    const pvy = _num(playerCar.vy, Math.sin(pa) * pSpd);
    const rx = -Math.sin(pa);
    const ry = Math.cos(pa);

    // 1. Pooled Doppler passing cars
    const candidates = [];
    let nearestDistM = 9999;

    if (Array.isArray(allCars)) {
     for (let i = 0; i < allCars.length; i++) {
      const c = allCars[i];
      if (!c || c === playerCar || c.dnf || c.hold) continue;
      const cx = _num(c.x, NaN);
      const cy = _num(c.y, NaN);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;

      const dx = cx - px;
      const dy = cy - py;
      const dist = Math.hypot(dx, dy);
      if (!Number.isFinite(dist)) continue;

      const distM = dist * 0.2;
      if (distM < nearestDistM) nearestDistM = distM;

      let assigned = false;
      for (let vIdx = 0; vIdx < this._passPool.length; vIdx++) {
       if (this._passPool[vIdx].carRef === c) {
        assigned = true;
        break;
       }
      }

      const maxD = assigned ? MAX_DIST_EXIT : MAX_DIST_ENTER;
      if (dist > maxD) continue;

      candidates.push({
       car: c,
       dx,
       dy,
       dist,
       assigned,
       score: dist * (assigned ? 0.85 : 1.0)
      });
     }
    }

    candidates.sort((a, b) => a.score - b.score);
    const selected = candidates.slice(0, POOL_SIZE);
    const selectedCars = new Set(selected.map((s) => s.car));

    // Release voices no longer in top N
    for (const v of this._passPool) {
     if (v.carRef && !selectedCars.has(v.carRef)) {
      this._paramSet(v.engGain.gain, 0, t, 0.04);
      this._paramSet(v.whooshGain.gain, 0, t, 0.04);
      v.carRef = null;
      v.active = false;
      v.cooldownUntil = t + VOICE_COOLDOWN;
     }
    }

    // Assign selected cars to voices (preserving existing assignments)
    for (const cand of selected) {
     let voice = null;
     for (const v of this._passPool) {
      if (v.carRef === cand.car) {
       voice = v;
       break;
      }
     }
     if (!voice) {
      for (const v of this._passPool) {
       if (!v.carRef && t >= v.cooldownUntil) {
        voice = v;
        break;
       }
      }
      if (!voice) {
       for (const v of this._passPool) {
        if (!v.carRef) {
         voice = v;
         break;
        }
       }
      }
      if (voice) {
       voice.carRef = cand.car;
       voice.active = true;
      }
     }
     if (!voice) continue;

     const c = cand.car;
     const ca = _num(c.a, 0);
     const cSpd = Math.max(0, _num(c.spd, Math.hypot(_num(c.vx, 0), _num(c.vy, 0))));
     const cvx = _num(c.vx, Math.cos(ca) * cSpd);
     const cvy = _num(c.vy, Math.sin(ca) * cSpd);

     const safeDist = Math.max(cand.dist, 0.01);
     const ux = cand.dx / safeDist;
     const uy = cand.dy / safeDist;

     // Relative radial velocity (m/s): < 0 approaching, > 0 receding
     const vRadial = ((cvx - pvx) * ux + (cvy - pvy) * uy) * 0.2;
     const doppler = _clamp(C_SOUND_MPS / _clamp(C_SOUND_MPS + vRadial, C_SOUND_MPS * 0.65, C_SOUND_MPS * 1.45), 0.74, 1.32);

     const cRpm = c.rpm != null ? _clamp(_num(c.rpm, 0.5), 0.25, 1.15) : _clamp(0.3 + cSpd / 480, 0.3, 1.0);
     const rNorm = _clamp((cRpm - 0.3) / 0.7, 0, 1);
     // Deep authentic F1 exhaust flyby fundamental (78-268 Hz, Y8bVf5SNmzY style — rich punchy pass, zero mosquito buzz)
     const fEmit = 78 + Math.pow(rNorm, 1.02) * 190;

     if (voice.oscSub) this._paramSet(voice.oscSub.frequency, fEmit * 0.502 * doppler, t, 0.022);
     this._paramSet(voice.osc1.frequency, fEmit * doppler, t, 0.022);
     this._paramSet(voice.osc2.frequency, fEmit * 1.498 * doppler, t, 0.022);

     // Stereo pan using player right vector (-sin a, cos a)
     const pan = _clamp((cand.dx * rx + cand.dy * ry) / Math.max(cand.dist, 18), -1, 1);
     voice.panner.setPan(pan, t);

     // Clear audible proximity rolloff + dynamic flyby filter sweep (cuts clearly through player engine on overtakes)
     const distM = cand.dist * 0.2;
     const distGain = (1 / (1 + Math.pow(distM / 18, 1.55))) * _clamp(1 - distM / 115, 0, 1);
     const spdFactor = _clamp(cSpd / 100, 0.25, 1.05);
     const vRelMps = Math.hypot(cvx - pvx, cvy - pvy) * 0.2;
     const passBoost = _clamp(0.48 + (vRelMps / 22) * 0.82, 0.48, 1.45);

     const lpCut = _clamp(420 + distGain * 1080 + (vRadial < 0 ? 220 : -110), 280, 1620);
     this._paramSet(voice.engLP.frequency, lpCut, t, 0.025);
     this._paramSet(voice.engGain.gain, 0.29 * distGain * spdFactor * passBoost, t, 0.025);

     // Deep chesty F1 flyby air-displacement WHOOSH (240-760 Hz sweep on fast pass)
     const proxWhoosh = Math.exp(-Math.pow(distM / 10.5, 2)) * _clamp((vRelMps - 2.5) / 24, 0, 1.65);
     const whooshFreq = _clamp(450 - vRadial * 4.5, 230, 780);
     this._paramSet(voice.whooshBP.frequency, whooshFreq, t, 0.022);
     this._paramSet(voice.whooshGain.gain, 0.42 * proxWhoosh * Math.max(distGain, 0.35), t, 0.022);
    }

    // 2. Trackside wall/barrier/tunnel reflections, overhead gantries & crowd ambience
    const spdNorm = _clamp(pSpd / 500, 0, 1.1);
    let standFactor = 0.20;

    if (track && Number.isFinite(_num(track.N, NaN)) && track.N > 0) {
     const N = Math.floor(track.N);
     const idx = ((Math.floor(_num(playerCar.idx, 0)) % N) + N) % N;
     const d = _num(playerCar.d, 0);

     let clrL = 12;
     let clrR = 12;
     if (typeof track.bwAt === 'function') {
      clrL = (_num(track.bwAt(idx, -1), 60) + d) * 0.2;
      clrR = (_num(track.bwAt(idx, 1), 60) - d) * 0.2;
     }
     const minClr = Math.min(clrL, clrR);
     let wallProx = _clamp(1 - minClr / 14, 0, 1);

     const t0 = Array.isArray(track.tun) && track.tun.length >= 2 ? ((Math.floor(_num(track.tun[0], 0)) % N) + N) % N : 0;
     const tLen = Array.isArray(track.tun) && track.tun.length >= 2 ? _num(track.tun[1], 0) : 0;
     const inTun = !!(tLen > 0 && (((idx - t0) % N) + N) % N < tLen);
     const inPitZone = !!(typeof track.pitOff === 'function' && track.pitOff(idx) != null);
     if (inTun) wallProx = Math.max(wallProx, 0.88);
     else if (inPitZone) wallProx = Math.max(wallProx, 0.55);

     this._paramSet(this.wallBP.frequency, inTun ? 520 : 720, t, 0.04);
     this.wallPan.setPan(_clamp((clrL - clrR) / 10, -1, 1), t);
     this._paramSet(this.wallG.gain, wallProx * spdNorm * 0.16, t, 0.04);

     this._paramSet(this.wallWhooshBP.frequency, 480 + spdNorm * 700, t, 0.04);
     this._paramSet(this.wallWhooshG.gain, wallProx * spdNorm * spdNorm * 0.08, t, 0.04);

     // Overhead gantries / bridges
     let gantries;
     if (track.acousticZones && Array.isArray(track.acousticZones.gantries)) {
      gantries = track.acousticZones.gantries;
     } else {
      gantries = [0];
      if (Array.isArray(track.dz)) {
       for (let i = 0; i < track.dz.length; i++) {
        const z = track.dz[i];
        if (Array.isArray(z) && z.length >= 2) {
         gantries.push(Math.floor((_num(z[0], 0) + _num(z[1], 0)) / 2) % N);
        }
       }
      }
     }

     if (pSpd > 140) {
      for (let i = 0; i < gantries.length; i++) {
       const gIdx = ((Math.floor(_num(gantries[i], 0)) % N) + N) % N;
       const segDiff = Math.min(Math.abs(idx - gIdx), N - Math.abs(idx - gIdx));
       if (segDiff <= 2 && (this._lastGantryIdx !== gIdx || t - this._lastGantryAt > 1.2) && t - this._lastGantryAt > 0.55) {
        this._lastGantryIdx = gIdx;
        this._lastGantryAt = t;
        this._triggerGantryWhoosh(spdNorm);
        break;
       }
      }
     }

     // Grandstand proximity
     if (track.acousticZones && Array.isArray(track.acousticZones.stands)) {
      let nearStand = false;
      for (let i = 0; i < track.acousticZones.stands.length; i++) {
       const st = track.acousticZones.stands[i];
       if (Array.isArray(st) && st.length >= 2) {
        const rawStart = _num(st[0], 0);
        const rawEnd = _num(st[1], 0);
        if (rawEnd - rawStart >= N) {
         nearStand = true;
         break;
        }
        const s0 = ((Math.floor(rawStart) % N) + N) % N;
        const len = ((Math.floor(rawEnd - rawStart) % N) + N) % N;
        const dist = (((idx - s0) % N) + N) % N;
        if (dist <= len) {
         nearStand = true;
         break;
        }
       } else {
        const rawS = _num(st, NaN);
        if (Number.isFinite(rawS)) {
         const sIdx = ((Math.floor(rawS) % N) + N) % N;
         const diff = Math.min(Math.abs(idx - sIdx), N - Math.abs(idx - sIdx));
         if (diff <= 18) {
          nearStand = true;
          break;
         }
        }
       }
      }
      standFactor = nearStand ? 0.90 : 0.18;
     } else if (idx < 45 || idx > N - 45 || inPitZone) {
      standFactor = 0.85;
     } else if (Array.isArray(track.vl) && _num(track.vl[idx], 999) < 240) {
      standFactor = 0.55;
     } else {
      standFactor = 0.18;
     }
    } else {
     this._paramSet(this.wallG.gain, 0, t, 0.04);
     this._paramSet(this.wallWhooshG.gain, 0, t, 0.04);
    }

    // 3. Crowd excitement & ambience bed
    this._crowdExcite *= Math.exp(-stepDt * 0.45);
    if (playerCar.pos != null) {
     const pos = _num(playerCar.pos, this._lastPos);
     if (this._lastPos !== null && pos < this._lastPos) {
      this._crowdExcite = Math.min(1.0, this._crowdExcite + 0.5);
     }
     this._lastPos = pos;
    }
    if (nearestDistM < 12) {
     this._crowdExcite = Math.min(1.0, this._crowdExcite + 0.65 * stepDt);
    }

    const swell = 0.82 + 0.18 * Math.sin(t * Math.PI * 2 * 0.32);
    const crowdActive = (pSpd > 15 || this._crowdExcite > 0.1) && !playerCar.inPit;
    const crowdTarget = crowdActive ? _clamp(0.018 + 0.045 * standFactor + 0.055 * this._crowdExcite, 0, 0.12) * swell : 0;
    this._paramSet(this.crowdG.gain, crowdTarget, t, 0.08);
   } catch (e) {}
  }

  silenceRace() {
   try {
    const t = this.A ? _num(this.A.currentTime, 0) : 0;
    if (this.A) {
     const raceGains = [
      this.g,
      this.tg,
      this.turboGain,
      this.turboAirG,
      this.mgukG,
      this.windG,
      this.burG,
      this.sg,
      this.bg,
      this.wallG,
      this.wallWhooshG,
      this.crowdG
     ];
     for (let i = 0; i < raceGains.length; i++) {
      this._rampZero(raceGains[i], t, 0.035);
     }
    }
    for (let i = 0; i < this._passPool.length; i++) {
     const v = this._passPool[i];
     if (this.A) {
      this._rampZero(v.engGain, t, 0.035);
      this._rampZero(v.whooshGain, t, 0.035);
     }
     v.carRef = null;
     v.active = false;
     v.cooldownUntil = -1;
    }
    this._lastGear = null;
    this._turboSpool = 0;
    this._prevThr = 0;
    this._blowOffUntil = -1;
    this._burbleBoostUntil = -1;
    this._crowdExcite = 0;
    this._lastPos = null;
    this._lastShiftAt = -10;
    this._lastGantryAt = -10;
    this._lastGantryIdx = -1;
   } catch (e) {}
  }

  stop() {
   this.silenceRace();
   this._lastShiftAt = -10;
   this._lastGantryAt = -10;
   this._lastGantryIdx = -1;
   if (this._bf) {
    clearInterval(this._bf);
    this._bf = null;
   }
   if (this.mInt) {
    clearInterval(this.mInt);
    this.mInt = null;
   }
   if (this.bgm) {
    try { this.bgm.pause(); } catch (e) {}
   }
   this._wantTheme = 'off';
   this.theme = 'off';
   this.mOn = false;

   if (this.mo) {
    for (let i = 0; i < this.mo.length; i++) {
     const o = this.mo[i];
     try { if (typeof o.stop === 'function') o.stop(); } catch (e) {}
     try { if (typeof o.disconnect === 'function') o.disconnect(); } catch (e) {}
    }
    this.mo = null;
   }
   if (this.mg) {
    try { if (typeof this.mg.disconnect === 'function') this.mg.disconnect(); } catch (e) {}
    this.mg = null;
   }
   if (this.mlp) {
    try { if (typeof this.mlp.disconnect === 'function') this.mlp.disconnect(); } catch (e) {}
    this.mlp = null;
   }

   for (let i = 0; i < this._loopSources.length; i++) {
    const src = this._loopSources[i];
    try { if (typeof src.stop === 'function') src.stop(); } catch (e) {}
    try { if (typeof src.disconnect === 'function') src.disconnect(); } catch (e) {}
   }
   this._loopSources = [];
   this._passPool = [];
   this._nodesReady = false;
  }
 }

 if (typeof window !== 'undefined') window.Sfx = Sfx;
 if (typeof module !== 'undefined' && module.exports) module.exports = Sfx;
})(typeof globalThis !== 'undefined' ? globalThis : this);
