'use strict';
/* Timeline, on-screen words, the receipt, and the render loop.
   Debug-only URL params: ?at=scene:seconds  ?still  ?speed=4  ?q=0.75  ?hud  ?mute  ?clean */
(async () => {
  const qs = F.qs, $ = s => document.querySelector(s);
  const ui = { words: $('#words'), receipt: $('#receipt'), lines: $('#receipt .lines'), live: $('#live'), hud: $('#hud') };
  if (!F.ok) { document.body.classList.add('nogl'); return; }

  const fonts = ['500 64px "IBM Plex Sans Condensed"', '700 64px "IBM Plex Sans Condensed"', '400 64px "IBM Plex Mono"', '500 64px "IBM Plex Mono"', '600 64px "IBM Plex Mono"', '400 64px Fraunces', '600 64px Fraunces', '800 64px Fraunces', 'italic 400 64px Fraunces', 'italic 500 64px Fraunces'];
  await Promise.all(fonts.map(f => document.fonts.load(f, 'Aā1²').catch(() => null)));
  F.img = await F.loadImages(window.__IMG);
  for (const s of SCENES) s.build();
  if (F.prepare) F.prepare(SCENES);

  /* ---------- timeline: each scene overlaps the previous by its transition ---------- */
  let acc = 0;
  SCENES.forEach((s, i) => { if (i > 0) acc -= s.trans.dur; s.start = acc; acc += s.dur; });
  const TOTAL = acc;
  const active = T => {
    let i = SCENES.length - 1; while (i > 0 && SCENES[i].start > T) i--;
    const cur = SCENES[i], prev = SCENES[i - 1];
    if (prev && T < prev.start + prev.dur) return { A: prev, tA: T - prev.start, B: cur, tB: T - cur.start, p: (T - cur.start) / cur.trans.dur, trans: cur.trans, idx: i };
    return { A: cur, tA: T - cur.start, idx: i };
  };

  /* ---------- words ---------- */
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const shown = new Map();
  const wanted = T => {
    const out = [];
    SCENES.forEach((s, si) => {
      const lt = T - s.start; if (lt < 0 || lt > s.dur) return;
      const next = SCENES[si + 1], cap = s.dur - (next ? next.trans.dur * 0.7 : 1.2);
      s.say.forEach((w, wi) => {
        const end = Math.min(w[3] !== undefined ? w[3] : s.say[wi + 1] ? s.say[wi + 1][0] - 0.2 : cap, cap);
        if (lt >= w[0] && lt < end) out.push({ key: si + ':' + wi, w });
      });
    });
    return out;
  };
  const makeWord = w => {
    const [, text, cls] = w, [main, by] = text.split('|'), el = document.createElement('div');
    el.className = 'w ' + cls.split(' ').map((c, i) => (i ? 'pos-' : 't-') + c).join(' ');
    if (cls.startsWith('logo')) { el.innerHTML = `<div class="tx"><img src="${window.__IMG.logo}" alt="${esc(main)}"></div>`; return { el, say: main }; }
    let i = 0;
    const html = main.split(' ').map(word => '<span class="wd">' + [...word].map(ch => `<span class="l" style="--i:${i++}">${esc(ch)}</span>`).join('') + '</span>').join(' ');
    el.innerHTML = `<div class="tx">${html}</div>` + (by ? `<div class="by">${esc(by)}</div>` : '');
    return { el, say: by ? `${main} ${by}.` : main };
  };
  const syncWords = (T, instant) => {
    const want = wanted(T), keys = new Set(want.map(w => w.key));
    for (const [k, el] of shown) if (!keys.has(k)) { shown.delete(k); if (instant) el.remove(); else { el.classList.add('out'); setTimeout(() => el.remove(), 1000); } }
    for (const { key, w } of want) if (!shown.has(key)) {
      const { el, say } = makeWord(w);
      if (instant) el.classList.add('now');
      ui.words.appendChild(el); shown.set(key, el);
      ui.live.textContent = say;
    }
  };

  /* ---------- the receipt ---------- */
  const PRINTS = [];
  SCENES.forEach(s => s.print.forEach(p => PRINTS.push({ at: s.start + p[0], p })));
  PRINTS.sort((a, b) => a.at - b.at);
  let printed = 0;
  const barcode = (() => {
    const r = F.rng(4217), stops = []; let x = 0;
    while (x < 100) { const w = 0.4 + r() * 1.6, g = 0.4 + r() * 1.4; stops.push(`#1d1a16 ${x.toFixed(2)}% ${(x + w).toFixed(2)}%`, `transparent ${(x + w).toFixed(2)}% ${Math.min(100, x + w + g).toFixed(2)}%`); x += w + g; }
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  })();
  const add = (html, cls, instant, chars) => {
    const d = document.createElement('div'); d.className = cls + (instant ? '' : ' new'); d.innerHTML = html; ui.lines.appendChild(d);
    if (!instant) A.print(chars || 12);
    return d;
  };
  const addPrint = (p, instant) => {
    const v = p[1];
    if (v && v.head) {
      ui.receipt.classList.add('on');
      const logo = v.logo && window.__IMG && window.__IMG[v.logo] ? `<img class="logo" src="${window.__IMG[v.logo]}" alt="">` : '';
      add(logo + v.head.map((s, i) => (i ? `<span>${esc(s)}</span>` : `<b>${esc(s)}</b>`)).join(''), 'head', instant, 30);
      add('', 'rule', instant, 1);
    } else if (v && v.total) {
      add('', 'rule', instant, 1);
      add(v.total.map(esc).join('<br>'), 'motto', instant, 28);
      add('', 'bar', instant, 20).style.backgroundImage = barcode;
      if (v.thanks) add(esc(v.thanks), 'thanks', instant, 20);
    } else if (v && v.tear) {
      ui.receipt.classList.add('tear'); if (!instant) A.tear();
    } else {
      add(`<span class="k">${esc(p[1])}</span><span class="d"></span><span class="v">${esc(p[2])}</span>`, 'row', instant, p[1].length + p[2].length);
      ui.live.textContent = `${p[1]}: ${p[2]}`;
    }
  };
  const syncReceipt = (T, instant) => {
    let n = 0; while (n < PRINTS.length && PRINTS[n].at <= T) n++;
    if (n < printed) { ui.lines.innerHTML = ''; ui.receipt.className = ''; printed = 0; }
    const burst = n - printed > 1;
    while (printed < n) { addPrint(PRINTS[printed].p, instant || burst); printed++; }
  };

  /* ---------- dev contact sheet: ?sheet=street:5,room:12,... (canvas only, no words) ---------- */
  if (qs.has('sheet')) {
    const shots = qs.get('sheet').split(','), cols = 3, tw = 480, th = 270;
    const sheet = document.createElement('canvas'); sheet.width = cols * tw; sheet.height = Math.ceil(shots.length / cols) * th;
    const x2 = sheet.getContext('2d'); x2.font = '14px monospace';
    shots.forEach((s, i) => {
      const [id, sec] = s.split(':'), sc = SCENES.find(q => q.id === id), T = sc.start + (+sec || 0), a = active(T);
      for (let k = 0; k < F.settle; k++) F.render(a.A, a.tA, a.B, a.tB, a.p, a.trans, 1);
      x2.drawImage(document.getElementById('gl'), (i % cols) * tw, Math.floor(i / cols) * th, tw, th);
      x2.fillStyle = '#000a'; x2.fillRect((i % cols) * tw, Math.floor(i / cols) * th, 150, 20); x2.fillStyle = '#7f7'; x2.fillText(s, (i % cols) * tw + 5, Math.floor(i / cols) * th + 15);
    });
    document.body.innerHTML = ''; document.body.style.cursor = 'auto'; sheet.style.cssText = 'width:100%;display:block'; document.body.appendChild(sheet); document.body.style.overflow = 'auto';
    window.ready = true; return;
  }

  /* ---------- loop ---------- */
  let T = 0;
  const at = qs.get('at');
  if (at) { const [id, sec] = at.includes(':') ? at.split(':') : [null, at]; const sc = id && SCENES.find(s => s.id === id); T = (sc ? sc.start : 0) + (+sec || 0); }
  // dev: ?look=x,y,z,tx,ty,tz[,fov] fixes the camera of the ?at scene
  if (at && qs.has('look')) { const v = qs.get('look').split(',').map(Number), sc = SCENES.find(s => s.id === at.split(':')[0]); if (sc) sc.cam = () => ({ p: v.slice(0, 3), at: v.slice(3, 6), fov: v[6] || 50 }); }
  // dev: ?env=key:value,key:v1|v2|v3 overrides env settings of the ?at scene (numbers, or arrays joined by |)
  if (at && qs.has('env')) { const sc = SCENES.find(s => s.id === at.split(':')[0]); if (sc) { sc.env = { ...sc.env }; qs.get('env').split(',').forEach(kv => { const [k, v] = kv.split(':'); sc.env[k] = v.includes('|') ? v.split('|').map(Number) : +v; }); } }
  const still = qs.has('still');
  // dev: ?clean hides words, receipt and controls (render only, for QA frames)
  if (qs.has('clean')) for (const s of ['#ui', '#ctl']) $(s).style.visibility = 'hidden';
  let speed = +qs.get('speed') || 1;
  let last = performance.now(), idx = -1, clock = 0, frames = 0;
  A.init(() => { if (idx >= 0) A.enter(SCENES[idx], T - SCENES[idx].start); });

  /* ---------- controls: sound, speed, time left. Shown on mouse/touch/key, hidden after 3 s ---------- */
  const ctl = $('#ctl'), snd = $('#snd'), sndLabel = $('#snd span'), left = $('#left'), spdBtns = [...ctl.querySelectorAll('[data-s]')];
  let hideT = 0, lastSnd = null, lastLeft = -1;
  const showCtl = (ms = 3000) => {
    document.body.classList.add('ctl-on'); clearTimeout(hideT);
    hideT = setTimeout(() => (ctl.matches(':hover') ? showCtl(1500) : document.body.classList.remove('ctl-on')), ms);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown']) addEventListener(ev, () => showCtl(), { passive: true });
  snd.addEventListener('click', () => (A.on ? A.setMuted(!A.muted) : A.resume()));
  if (!A.ok()) { snd.disabled = true; sndLabel.textContent = 'No sound'; }
  const setSpeed = v => {
    speed = v; A.speed = v;
    spdBtns.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.s === v)));
    if (A.on && idx >= 0) { A.cut(); A.enter(SCENES[idx], T - SCENES[idx].start); }
  };
  spdBtns.forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.s)));
  setSpeed(speed);
  showCtl(6000);
  const syncCtl = () => {
    const on = A.on && !A.muted;
    if (on !== lastSnd && A.ok()) { lastSnd = on; snd.classList.toggle('off', !on); snd.setAttribute('aria-pressed', String(on)); sndLabel.textContent = on ? 'Sound on' : 'Sound off'; }
    const s = Math.max(0, Math.ceil((TOTAL - T) / speed));
    if (s !== lastLeft) { lastLeft = s; left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`; }
  };
  const keepAwake = () => { try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* not available */ } };
  keepAwake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

  function frame(now) {
    const dtMs = now - last; last = now;
    const dt = Math.min(dtMs / 1000, 0.1);
    if (!still) { T += dt * speed; if (T >= TOTAL) T -= TOTAL; }
    clock += dt;
    const a = active(T);
    if (a.idx !== idx) { idx = a.idx; const s = SCENES[idx]; A.enter(s, T - s.start); }
    try { F.render(a.A, a.tA, a.B, a.tB, a.p, a.trans, clock); }
    catch (e) { console.error(e); ui.hud.hidden = false; ui.hud.textContent = String(e.stack || e); return; }
    syncWords(T, still); syncReceipt(T, still); syncCtl();
    if (frames++ > 30) F.perf(dtMs, now);
    if (qs.has('hud')) { const st = F.stats(); ui.hud.hidden = false; ui.hud.textContent = `${T.toFixed(1)} / ${TOTAL.toFixed(0)}s  ${a.A.id} ${a.tA.toFixed(1)}${a.B ? ' > ' + a.B.id + ' ' + a.p.toFixed(2) : ''}\n${st.W}x${st.H} q${st.q} ${st.ft}ms hdr:${st.hdr} ${st.aa} gpu:${st.gpu}ms sound:${A.on}`; }
    if (frames === 3) window.ready = true;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
