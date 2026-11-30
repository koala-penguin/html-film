'use strict';
/* Procedural score and sound design. Plays only when the browser allows sound
   without a click (kiosk launch flag). Otherwise everything here is a no-op. */
const A = (window.A = { on: false, muted: false, speed: 1 });
(() => {
  // Each scene's sounds go to their own bus so a speed change can cut them cleanly.
  let ctx, master, wet, sys, bus, live = [];
  const mkBus = () => { const dry = ctx.createGain(), send = ctx.createGain(); dry.connect(master); send.connect(wet); return { dry, send, end: Infinity }; };
  const noise = {};
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const R = Math.random;

  A.init = onStart => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || F.qs.has('mute')) return;
    try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { return; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    master = ctx.createGain(); master.gain.value = 0.85;
    master.connect(comp); comp.connect(ctx.destination);
    const rev = ctx.createConvolver(); rev.buffer = impulse(4.2, 2.4);
    wet = ctx.createGain(); wet.gain.value = 0.55; wet.connect(rev); rev.connect(master);
    sys = bus = mkBus();
    for (const k of ['white', 'pink', 'brown']) noise[k] = noiseBuf(k);
    const go = () => { const was = A.on; A.on = ctx.state === 'running'; if (A.on && !was && onStart) onStart(); };
    ctx.onstatechange = go;
    ctx.resume().then(go, go);
    go();
  };
  A.now = () => (ctx ? ctx.currentTime : 0);
  A.ok = () => !!ctx;
  // Called from a click: a user gesture lets the browser start sound.
  A.resume = () => { if (ctx) { A.setMuted(false); ctx.resume(); } };
  A.setMuted = m => { A.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.05); };
  A.cut = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const b of live) { b.dry.gain.setTargetAtTime(0, t, 0.05); b.send.gain.setTargetAtTime(0, t, 0.05); setTimeout(() => { b.dry.disconnect(); b.send.disconnect(); }, 600); }
    live = [];
  };

  function impulse(dur, decay) {
    const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 2400 ? i / 2400 : 1);
      for (let k = 0; k < 6; k++) d[Math.floor(R() * ctx.sampleRate * 0.08)] += (R() - 0.5) * 0.8;
    }
    return b;
  }
  function noiseBuf(kind) {
    const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = R() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') { b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056; d[i] = (b0 + b1 + b2 + w * 0.05) * 1.4; }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    }
    return b;
  }
  // route a node to the mix with pan, dry level and reverb send
  function out(node, o = {}) {
    const p = ctx.createStereoPanner(); p.pan.value = o.pan || 0;
    node.connect(p);
    const d = ctx.createGain(); d.gain.value = o.dry === undefined ? 1 : o.dry; p.connect(d); d.connect(bus.dry);
    const s = ctx.createGain(); s.gain.value = o.wet === undefined ? 0.3 : o.wet; p.connect(s); s.connect(bus.send);
    return p;
  }
  function gainEnv(t, peak, atk, hold, rel) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + atk + hold);
    g.gain.linearRampToValueAtTime(0, t + atk + hold + rel);
    return g;
  }
  function src(kind, t, dur) {
    const s = ctx.createBufferSource(); s.buffer = noise[kind]; s.loop = true;
    s.start(t, R() * 3); s.stop(t + dur + 0.1); return s;
  }
  function osc(type, f, t, dur, detune = 0) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
    o.start(t); o.stop(t + dur + 0.1); return o;
  }

  /* ---------- instruments (absolute times) ---------- */
  const I = {
    pad(notes, t, dur, o = {}) {
      const atk = o.atk ?? 2.5, rel = o.rel ?? 3, g = o.g ?? 0.035, len = Math.max(dur - atk, 0.1);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.value = o.cut ?? 1100;
      const lfo = osc('sine', 0.08 + R() * 0.05, t, dur + rel); const lg = ctx.createGain(); lg.gain.value = (o.cut ?? 1100) * 0.35; lfo.connect(lg); lg.connect(lp.frequency);
      const env = gainEnv(t, g, atk, len, rel); lp.connect(env); out(env, { wet: o.wet ?? 0.6, pan: o.pan || 0 });
      notes.forEach((m, i) => {
        const f = mtof(m);
        for (const dt of [-7, 6]) { const s = osc(o.wave || 'sawtooth', f, t, dur + rel, dt + (R() - 0.5) * 4); const sg = ctx.createGain(); sg.gain.value = 0.5 / Math.sqrt(notes.length); s.connect(sg); sg.connect(lp); }
        if (i === 0 && o.sub !== false) { const s = osc('sine', f / 2, t, dur + rel); const sg = ctx.createGain(); sg.gain.value = 0.9; s.connect(sg); sg.connect(lp); }
      });
    },
    bell(m, t, o = {}) {
      const f = mtof(m), dec = o.dec ?? 2.6, g = o.g ?? 0.05;
      const c = osc('sine', f, t, dec + 0.5), mod = osc('sine', f * (o.ratio ?? 3.5), t, dec + 0.5);
      const mg = ctx.createGain(); mg.gain.setValueAtTime(f * (o.idx ?? 1.6), t); mg.gain.exponentialRampToValueAtTime(1, t + dec * 0.6);
      mod.connect(mg); mg.connect(c.frequency);
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      c.connect(e); out(e, { wet: o.wet ?? 0.55, pan: o.pan ?? (R() - 0.5) * 0.8 });
    },
    piano(m, t, o = {}) {
      const f = mtof(m), dec = o.dec ?? 2.4, g = o.g ?? 0.07;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + dec);
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.005); e.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      for (const [type, mul, lv, dt] of [['triangle', 1, 1, 0], ['sine', 2, 0.35, 3], ['sine', 3, 0.12, -4], ['triangle', 1, 0.5, 5]]) {
        const s = osc(type, f * mul, t, dec, dt); const sg = ctx.createGain(); sg.gain.value = lv; s.connect(sg); sg.connect(lp);
      }
      lp.connect(e); out(e, { wet: o.wet ?? 0.45, pan: o.pan ?? (m - 62) / 40 });
    },
    pluck(m, t, o = {}) {
      const f = mtof(m), g = o.g ?? 0.05;
      const s = osc('sawtooth', f, t, 1.4), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
      lp.frequency.setValueAtTime(4500, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.35);
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      s.connect(lp); lp.connect(e); out(e, { wet: o.wet ?? 0.4, pan: o.pan ?? (R() - 0.5) * 0.6 });
    },
    lead(m, t, dur, o = {}) {
      const f = mtof(m), g = o.g ?? 0.03;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.Q.value = 1.2;
      const vib = osc('sine', 5.2, t, dur + 0.6); const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.4); vib.connect(vg);
      for (const dt of [-5, 5]) { const s = osc('sawtooth', f, t, dur + 0.6, dt); vg.connect(s.frequency); s.connect(lp); }
      const e = gainEnv(t, g, 0.05, Math.max(dur - 0.05, 0.05), 0.5); lp.connect(e); out(e, { wet: 0.6, pan: 0.05 });
    },
    bass(m, t, dur, o = {}) {
      const f = mtof(m), g = o.g ?? 0.12;
      const s = osc('triangle', f, t, dur + 0.3), s2 = osc('sine', f, t, dur + 0.3);
      const e = gainEnv(t, g, 0.01, Math.max(dur - 0.1, 0.05), 0.25); s.connect(e); s2.connect(e); out(e, { wet: 0.1 });
    },
    bed(kind, t, dur, o = {}) {
      const s = src(kind, t, dur), fl = ctx.createBiquadFilter(); fl.type = o.type || 'lowpass'; fl.frequency.value = o.f || 400; fl.Q.value = o.q ?? 0.7;
      if (o.lfo) { const l = osc('sine', o.lfo, t, dur); const lg = ctx.createGain(); lg.gain.value = o.lfoAmt ?? (o.f || 400) * 0.5; l.connect(lg); lg.connect(fl.frequency); }
      const fi = Math.min(o.fi ?? 2, dur / 2), fo = Math.min(o.fo ?? 2.5, dur / 2);
      const e = gainEnv(t, o.g ?? 0.1, fi, Math.max(dur - fi - fo, 0), fo);
      s.connect(fl); fl.connect(e); out(e, { wet: o.wet ?? 0.2, pan: o.pan || 0 });
    },
    whoosh(t, dur, o = {}) {
      const s = src('pink', t, dur), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q ?? 1.1;
      bp.frequency.setValueAtTime(o.f0 ?? 300, t); bp.frequency.exponentialRampToValueAtTime(o.f1 ?? 2400, t + dur * 0.55); bp.frequency.exponentialRampToValueAtTime(o.f2 ?? 400, t + dur);
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(o.g ?? 0.18, t + dur * 0.55); e.gain.linearRampToValueAtTime(0, t + dur);
      const p = ctx.createStereoPanner(); p.pan.setValueAtTime(o.p0 ?? -0.8, t); p.pan.linearRampToValueAtTime(o.p1 ?? 0.8, t + dur);
      s.connect(bp); bp.connect(e); e.connect(p); out(p, { wet: o.wet ?? 0.25 });
    },
    boom(t, o = {}) {
      const s = osc('sine', 95, t, 3); s.frequency.setValueAtTime(95, t); s.frequency.exponentialRampToValueAtTime(30, t + 1.2);
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(o.g ?? 0.5, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      s.connect(e); out(e, { wet: 0.35 });
      I.bed('brown', t, 1.2, { f: 160, g: (o.g ?? 0.5) * 0.6, fi: 0.01, fo: 1.1, wet: 0.5 });
    },
    kick(t, g = 0.3) {
      const s = osc('sine', 130, t, 0.5); s.frequency.setValueAtTime(130, t); s.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); s.connect(e); out(e, { wet: 0.08 });
    },
    hat(t, g = 0.04) {
      const s = src('white', t, 0.08), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
      const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); s.connect(hp); hp.connect(e); out(e, { wet: 0.15, pan: 0.25 });
    },
    snare(t, g = 0.12) {
      const s = src('white', t, 0.3), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.8;
      const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); s.connect(bp); bp.connect(e); out(e, { wet: 0.35 });
      const b = osc('triangle', 185, t, 0.15), be = ctx.createGain(); be.gain.setValueAtTime(g * 0.6, t); be.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); b.connect(be); out(be, { wet: 0.2 });
    },
    click(t, o = {}) {
      const s = osc('square', o.f ?? 2200, t, 0.02), e = ctx.createGain(); e.gain.setValueAtTime(o.g ?? 0.025, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
      s.connect(e); out(e, { wet: 0.25, pan: o.pan ?? (R() - 0.5) });
    },
    thud(t, o = {}) {
      const s = osc('sine', o.f ?? 70, t, 0.3); s.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      const e = ctx.createGain(); e.gain.setValueAtTime(o.g ?? 0.12, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); s.connect(e); out(e, { wet: 0.4, pan: o.pan ?? (R() - 0.5) });
      I.bed('pink', t, 0.12, { type: 'bandpass', f: 900, g: (o.g ?? 0.12) * 0.4, fi: 0.002, fo: 0.1, wet: 0.4, pan: o.pan });
    },
    hum(t, dur, o = {}) {
      const s = osc('sawtooth', o.f ?? 100, t, dur), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
      const e = gainEnv(t, o.g ?? 0.006, 0.05, Math.max(dur - 0.6, 0.05), 0.5); s.connect(lp); lp.connect(e); out(e, { wet: 0.2, pan: o.pan || 0 });
    },
    chirp(t, o = {}) {
      const base = o.f ?? 3200 + R() * 1600, n = 2 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const tt = t + i * (0.09 + R() * 0.05), s = osc('sine', base, tt, 0.12);
        s.frequency.setValueAtTime(base * (1 + R() * 0.1), tt); s.frequency.exponentialRampToValueAtTime(base * (1.3 + R() * 0.4), tt + 0.05); s.frequency.exponentialRampToValueAtTime(base * 0.9, tt + 0.09);
        const e = ctx.createGain(); e.gain.setValueAtTime(0, tt); e.gain.linearRampToValueAtTime(o.g ?? 0.012, tt + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, tt + 0.1);
        s.connect(e); out(e, { wet: 0.5, pan: o.pan ?? (R() - 0.5) * 1.6 });
      }
    },
    applause(t, dur, g = 0.05) {
      const n = Math.floor(dur * 90);
      for (let i = 0; i < n; i++) {
        const u = i / n, tt = t + u * dur + R() * 0.05, lv = g * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (0.4 + R() * 0.6);
        const s = src('white', tt, 0.04), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + R() * 2200; bp.Q.value = 1.2;
        const e = ctx.createGain(); e.gain.setValueAtTime(lv, tt); e.gain.exponentialRampToValueAtTime(0.0001, tt + 0.03);
        s.connect(bp); bp.connect(e); out(e, { wet: 0.5, pan: (R() - 0.5) * 1.8 });
      }
    },
  };

  /* ---------- receipt printer and tear (called live) ---------- */
  A.print = chars => {
    if (!A.on) return;
    const t = ctx.currentTime + 0.01, dur = Math.min(0.25 + chars * 0.022, 1.2);
    const s = src('white', t, dur), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.4;
    const am = ctx.createGain(); am.gain.value = 0;
    const lfo = osc('square', 85, t, dur); const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
    const e = gainEnv(t, 0.07, 0.01, dur - 0.05, 0.04);
    s.connect(bp); bp.connect(am); am.connect(e); out(e, { wet: 0.12, pan: 0.55 });
    I.hum(t, dur, { f: 118, g: 0.012, pan: 0.55 });
  };
  A.tear = () => {
    if (!A.on) return;
    const t = ctx.currentTime + 0.01;
    I.whoosh(t, 0.55, { f0: 700, f1: 3800, f2: 1800, g: 0.12, p0: 0.5, p1: 0.7, q: 0.7, wet: 0.1 });
    for (let i = 0; i < 30; i++) { const tt = t + R() * 0.5; I.click(tt, { f: 1200 + R() * 3000, g: 0.012 + R() * 0.02, pan: 0.6 }); }
  };

  /* ---------- per-scene scheduling (scene-relative times) ---------- */
  // Scene times are divided by A.speed so the score stays in step with the picture.
  A.enter = (sc, localT) => {
    if (!A.on || !sc.sound) return;
    const sp = A.speed, now = ctx.currentTime, from = localT - 0.02;
    const at = t => now + 0.06 + (t - localT) / sp;
    live = live.filter(b => { if (b.end < now) { b.dry.disconnect(); b.send.disconnect(); return false; } return true; });
    bus = mkBus(); bus.end = at(sc.dur) + 10; live.push(bus);
    const S = {
      chord: (notes, t, dur, o) => { if (t + dur < from) return; const st = Math.max(t, from); I.pad(notes, at(st), (t + dur - st) / sp, o); },
      bed: (kind, t, dur, o) => { if (t + dur < from) return; const st = Math.max(t, from); I.bed(kind, at(st), (t + dur - st) / sp, o); },
      hum: (t, dur, o) => { if (t + dur < from) return; const st = Math.max(t, from); I.hum(at(st), (t + dur - st) / sp, o); },
    };
    for (const k of ['bell', 'piano', 'pluck']) S[k] = (m, t, o) => { if (t >= from) I[k](m, at(t), o); };
    for (const k of ['lead', 'bass']) S[k] = (m, t, d, o) => { if (t >= from) I[k](m, at(t), d / sp, o); };
    for (const k of ['whoosh', 'applause']) S[k] = (t, d, o) => { if (t >= from) I[k](at(t), d / sp, o); };
    for (const k of ['boom', 'kick', 'hat', 'snare', 'click', 'thud', 'chirp']) S[k] = (t, o) => { if (t >= from) I[k](at(t), o); };
    S.dur = sc.dur;
    try { sc.sound(S); } catch (e) { console.warn('sound', sc.id, e); }
    bus = sys;
  };
})();
