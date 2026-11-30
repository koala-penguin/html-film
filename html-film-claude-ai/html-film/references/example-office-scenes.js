/* EXAMPLE ONLY (recipes, no facts): an open-plan office on one floor of a tower, a meeting room, a stand-up board,
   a night desk, and a data centre aisle. It has no story, no words on screen and no ledger rows: every name, ticket,
   line of code and chat message on its screens is filler written for this file. It runs as a complete scenes.js
   (copy it over src/scenes.js to look at it), but it is a set of recipes to borrow, never a film to re-word.
   Search for a part's id to find it. Each scene's light starts from a recipe in craft.md section 5; its `exp` was then
   tuned on its own frames and its `key` measured there with F.meter(), so both differ a little from the recipe.

   Part (id)        What it shows and which recipe to borrow
   (shared office)  One office built once (office.make) and relit by the scenes below: floor plate, window wall with
                    mullions, blinds, ceiling light panels, a core wall, the meeting room, 32 desks in clusters. The
                    tower's own facade above and below the office storey (m 2, slabs no bigger than the facade) and
                    the city across the street (facades, street, lamps, traffic as drifting points), for outside shots
                    and for what the windows show.
   (desks)          Two angled monitors per desk (box turned by -ry, its screen image by ry), keyboards with real keys,
                    a mouse (W.ell), mugs (W.cup), sticky notes on the bezels, chairs, privacy screens.
   (screens)        App screens drawn on canvases at the glass's shape (1280 x 740 for a 0.56 x 0.34 m monitor):
                    code editor (syntax colours, highlighted line, AI ghost text, terminal panel), issue tracker,
                    pull request diff, chat toast. Crossfaded with opacity; brightness set by hand (unlit images).
   dawn             Outside at blue hour, from over the roofs across the street: the tower with the lit office storey,
                    the street and its traffic, the glow behind the tower. Recipe: blue-hour city (sun 2 degrees below
                    the horizon, sunDir y -0.04).
   morning          Over the shoulder of a worker typing (lod 0), editor crossfading to the diff, a chat toast; a
                    colleague walks past from A to B (walk path recipe). Recipe: day office.
   standup          A stand-up at noon: board with sticky notes and an ink layer over them, one note moving to DONE
                    (dynamic boxes), five people standing (lod 0), seated workers behind at lod 1.
   blinds           Afternoon sun striped by blinds across desks and people. Recipe: day office with blinds.
   meeting          Meeting room whiteboard written on layer by layer (reveal), people sitting at the table.
   golden           Golden hour, low sun to the back wall; the worker's pose swaps from typing to a call while the
                    camera looks out of the window (pose swap recipe).
   night            Night desk lamp (W.shade) with a spot shadow and a cone in the haze, a weak blue screen light,
                    a moth circling the shade as a camera-facing sprite flapping through 3 canvases. Recipe: night lamp.
   dc               Data centre aisle: racks, server LEDs as twinkling points, a wave of green rack by rack, polished
                    tiles with a reflection probe. Recipe: data centre.
*/
'use strict';
const SCENES = (() => {
  const hex = F.hex, P = W.push, mul = W.mul, smooth = F.smooth;
  const HAS = k => typeof F[k] === 'function';
  const pick = (r, a) => a[(r() * a.length) | 0];
  // facing: the ry that turns local +z toward a target (people and boxes); an image faces the camera with the
  // opposite sign (imgRy), and a box carrying an image is turned by -imgRy
  const face = (p, q) => Math.atan2(-(q[0] - p[0]), q[2] - p[2]);
  const imgRy = (p, q) => Math.atan2(q[0] - p[0], q[2] - p[2]);
  const COOL = hex('#e4ecff'), WARM = hex('#ffad5c'), SODIUM = hex('#ff9a4a');
  const G = -21.6;   // street level: the office floor (y 0) is the 7th storey of a 3.6 m storey tower

  /* ---------- people ---------- */
  const SKIN = ['#f3d6c0', '#e8bc9a', '#d6a27c', '#bf855c', '#9a6442', '#6e4630', '#4e3122', '#c99468'].map(c => hex(c));
  const HAIR = ['#0d0b0a', '#1a1310', '#2c1f17', '#47311f', '#6b4a2e', '#94704a', '#77746f'].map(c => hex(c));
  const TOPS = ['#1c2028', '#2a313e', '#3b3836', '#d8d3c9', '#243f68', '#4a4d54', '#6a5736', '#1e392b', '#792e44', '#8b8b8b', '#e2ddd2', '#5a6b7c'].map(c => hex(c));
  const BOTTOMS = ['#1a2333', '#202329', '#2d3a55', '#3a3a3e', '#4a3b2e', '#5b5547'].map(c => hex(c));
  const folk = (r, p, ry, pose, o = {}) => {
    const fem = o.fem !== undefined ? o.fem : r() < 0.5 ? 0.85 + r() * 0.15 : r() * 0.15;
    return { p, ry, pose, ph: o.ph !== undefined ? o.ph : r(), h: fem > 0.5 ? 1.58 + r() * 0.14 : 1.7 + r() * 0.16, fem, build: r(), glasses: r() < 0.25 ? 1 : 0,
      hairStyle: o.hs !== undefined ? o.hs : pick(r, [0, 0, 1, 1, 2, 3, 4]), sleeves: 1, speed: o.speed, path: o.path,
      outfit: { top: o.top || pick(r, TOPS), bottom: pick(r, BOTTOMS), shoes: hex('#141414'), skin: o.skin || pick(r, SKIN), hair: pick(r, HAIR) } };
  };

  /* ---------- canvases: app screens, ink, the moth ---------- */
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return F.canvasTex(c); };
  const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
  const MONO = s => `${s}px "IBM Plex Mono"`, SANS = (s, w = 500) => `${w} ${s}px "IBM Plex Sans Condensed"`;
  // code editor: syntax colours, the current line highlighted, AI ghost text after the cursor, a terminal panel
  const C = { kw: '#c792ea', fn: '#82aaff', str: '#a5d6a7', num: '#f78c6c', com: '#6c7393', id: '#d6d9df', pn: '#89ddff' };
  const CODE = [
    [['// retry a failed job with backoff', 'com']],
    [['export ', 'kw'], ['async function ', 'kw'], ['retryJob', 'fn'], ['(job, limit = ', 'id'], ['3', 'num'], [') {', 'id']],
    [['  let ', 'kw'], ['wait = ', 'id'], ['250', 'num'], [';', 'pn']],
    [['  for ', 'kw'], ['(let i = ', 'id'], ['0', 'num'], ['; i < limit; i++) {', 'id']],
    [['    const ', 'kw'], ['res = ', 'id'], ['await ', 'kw'], ['run', 'fn'], ['(job);', 'id']],
    [['    if ', 'kw'], ['(res.ok) ', 'id'], ['return ', 'kw'], ['res;', 'id']],
    [['    await ', 'kw'], ['sleep', 'fn'], ['(wait);', 'id']],
    [['    wait *= ', 'id'], ['2', 'num'], [';', 'pn']],
    [['  }', 'id']],
    [['  ', 'id'], ['throw new ', 'kw'], ['Error', 'fn'], ['(', 'id'], ["'gave up'", 'str'], [');', 'id']],
    [['}', 'id']],
  ];
  const editor = (lineHi, ghost) => canvas(1280, 740, (x, w, h) => {
    x.fillStyle = '#1b1e24'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#15171c'; x.fillRect(0, 0, w, 38); x.fillRect(0, 38, 200, h);
    x.fillStyle = '#23272f'; x.fillRect(200, 38, 220, 40); x.font = SANS(22); x.fillStyle = '#c8ccd4'; x.fillText('jobs.js', 224, 66);
    x.fillStyle = '#7d8590'; x.font = SANS(20); ['src', '  jobs.js', '  queue.js', '  api.js', 'test', '  jobs.test.js'].forEach((s, i) => x.fillText(s, 22, 110 + i * 34));
    x.font = MONO(23);
    CODE.forEach((ln, i) => {
      const y = 120 + i * 34;
      if (i === lineHi) { x.fillStyle = '#2a303b'; x.fillRect(200, y - 25, w - 200, 34); }
      x.fillStyle = '#5a606b'; x.fillText(String(i + 1).padStart(2), 214, y);
      let cx = 268; for (const [s, k] of ln) { x.fillStyle = C[k]; x.fillText(s, cx, y); cx += x.measureText(s).width; }
      if (i === lineHi) { x.fillStyle = '#e6e6e6'; x.fillRect(cx + 2, y - 22, 3, 28); if (ghost) { x.fillStyle = '#6b7180'; x.font = `italic ${MONO(23)}`; x.fillText(ghost, cx + 10, y); x.font = MONO(23); } }
    });
    x.fillStyle = '#121418'; x.fillRect(200, 520, w - 200, h - 520); x.fillStyle = '#2a2e36'; x.fillRect(200, 520, w - 200, 2);
    x.font = MONO(21); [['$ npm test', '#5ee38a'], ['  jobs   12 passed', '#c8ccd4'], ['  queue   8 passed', '#c8ccd4'], ['  done in 2.4s', '#7d8590']].forEach(([s, c], i) => { x.fillStyle = c; x.fillText(s, 222, 560 + i * 32); });
  });
  const tracker = () => canvas(1280, 740, (x, w, h) => {
    x.fillStyle = '#f3f4f6'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, 60);
    x.fillStyle = '#1f2937'; x.font = SANS(28, 700); x.fillText('Sprint board', 30, 40);
    const COLS = [['To do', ['Retry failed uploads', 'Settings: dark mode', 'Docs for the queue']], ['In progress', ['Flaky checkout test', 'Faster search index']], ['Done', ['Login rate limit', 'New onboarding', 'Fix export crash']]];
    const TAG = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
    COLS.forEach(([name, cards], ci) => {
      const X = 30 + ci * 410; x.fillStyle = '#6b7280'; x.font = SANS(22, 700); x.fillText(name.toUpperCase(), X, 100);
      cards.forEach((s, k) => {
        const Y = 120 + k * 150; x.fillStyle = '#ffffff'; rr(x, X, Y, 380, 130, 12); x.fillStyle = TAG[(ci * 3 + k) % 5]; rr(x, X + 18, Y + 18, 70, 14, 7);
        x.fillStyle = '#111827'; x.font = SANS(25); x.fillText(s, X + 18, Y + 66); x.fillStyle = '#d1d5db'; rr(x, X + 18, Y + 88, 200, 10, 5);
        x.fillStyle = '#9ca3af'; x.beginPath(); x.arc(X + 350, Y + 104, 13, 0, 7); x.fill();
      });
    });
  });
  const diff = () => canvas(1280, 740, (x, w, h) => {
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e6edf3'; x.font = SANS(30, 700); x.fillText('Retry jobs with backoff', 30, 52);
    x.fillStyle = '#238636'; rr(x, 30, 72, 96, 32, 16); x.fillStyle = '#fff'; x.font = SANS(20, 700); x.fillText('Open', 52, 95);
    x.fillStyle = '#7d8590'; x.font = SANS(21); x.fillText('src/jobs.js   +18  -6', 150, 95);
    const L = [[' ', 'export async function retryJob(job, limit = 3) {'], ['-', '  const res = await run(job);'], ['-', '  if (!res.ok) throw new Error(res.msg);'], ['+', '  let wait = 250;'], ['+', '  for (let i = 0; i < limit; i++) {'], ['+', '    const res = await run(job);'], ['+', '    if (res.ok) return res;'], ['+', '    await sleep(wait);'], ['+', '    wait *= 2;'], ['+', '  }'], [' ', "  throw new Error('gave up');"], [' ', '}']];
    x.font = MONO(22);
    L.forEach(([k, s], i) => {
      const y = 140 + i * 40;
      x.fillStyle = k === '+' ? '#12261e' : k === '-' ? '#2d1517' : '#0d1117'; x.fillRect(20, y, w - 40, 40);
      x.fillStyle = k === '+' ? '#3fb950' : k === '-' ? '#f85149' : '#6e7681'; x.fillText(k, 36, y + 28);
      x.fillStyle = '#e6edf3'; x.fillText(s, 70, y + 28);
    });
  });
  const toast = () => canvas(560, 150, (x, w, h) => {
    x.fillStyle = '#2b2f37'; rr(x, 0, 0, w, h, 22); x.fillStyle = '#e8a33c'; x.beginPath(); x.arc(64, 75, 34, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = SANS(28, 700); x.fillText('Sam', 120, 62); x.fillStyle = '#c8ccd4'; x.font = SANS(25); x.fillText('Tests are green. Merging after lunch.', 120, 102);
  });
  // ink only (transparent canvas, dark marker strokes): drawn 3 mm above a lit white box, so the board stays lit
  const ink = (w, h, draw) => canvas(w, h, (x, W2, H2) => { x.lineCap = 'round'; x.lineJoin = 'round'; draw(x, W2, H2); });
  const MARK = '#1d3c8a', RED = '#b3302a', HAND = s => `italic 500 ${s}px Fraunces`;
  const arrow = (x, a, b) => { x.beginPath(); x.moveTo(a[0], a[1]); x.quadraticCurveTo((a[0] + b[0]) / 2, a[1] - 30, b[0], b[1]); x.stroke(); const an = Math.atan2(b[1] - a[1] + 20, b[0] - a[0]); x.beginPath(); x.moveTo(b[0], b[1]); x.lineTo(b[0] - 26 * Math.cos(an - 0.45), b[1] - 26 * Math.sin(an - 0.45)); x.moveTo(b[0], b[1]); x.lineTo(b[0] - 26 * Math.cos(an + 0.45), b[1] - 26 * Math.sin(an + 0.45)); x.stroke(); };
  // the moth: body and wings at three wing angles; switching them flaps the wings
  const moth = k => canvas(256, 256, (x) => {
    x.translate(128, 128); const a = [0.95, 0.35, -0.25][k];
    for (const s of [-1, 1]) { x.save(); x.scale(s, 1); x.rotate(-a * 0.5); x.fillStyle = '#7a6a55'; x.beginPath(); x.ellipse(52, -8, 58, 34 * (0.55 + 0.45 * Math.cos(a)), -0.35, 0, 7); x.fill(); x.fillStyle = '#5c4f3f'; x.beginPath(); x.ellipse(40, 26, 36, 22 * (0.6 + 0.4 * Math.cos(a)), 0.4, 0, 7); x.fill(); x.restore(); }
    x.fillStyle = '#3b3128'; x.beginPath(); x.ellipse(0, 6, 13, 46, 0, 0, 7); x.fill();
    x.strokeStyle = '#3b3128'; x.lineWidth = 3; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(0, -36); x.quadraticCurveTo(s * 18, -70, s * 34, -78); x.stroke(); }
  });

  /* ---------- the shared office (made once, relit by every interior scene) ---------- */
  const office = {
    made: false, D: [], hero: null,
    make() {
      if (this.made) return; this.made = true;
      const r = F.rng(5), L = [], M = W.meshB();
      // slabs: never bigger than the facade (24 x 16), or they stick out in outside shots
      P(L, [0, -0.3, 0], [24, 0.3, 16], hex('#9a9690'), { m: [1, 0, 0, 3] });
      P(L, [0, 2.9, 0], [24, 0.7, 16], hex('#d9d6d0'));
      P(L, [0, 0, -7.9], [24, 2.9, 0.2], hex('#cfc8bb'));                                    // core wall
      // window wall (+z) and the two ends: floor-to-ceiling glazing as mullions every 1.5 m, a slab edge band
      for (let x = -12; x <= 12.01; x += 1.5) P(L, [x, 0, 7.94], [0.06, 2.9, 0.12], hex('#3a3d42'), { m: [0, 0.35, 0.3] });
      for (const sx of [-1, 1]) for (let z = -7.5; z <= 8.01; z += 1.5) P(L, [sx * 11.94, 0, z], [0.12, 2.9, 0.06], hex('#3a3d42'), { m: [0, 0.35, 0.3] });
      for (const y of [0, 2.84]) P(L, [0, y, 7.94], [24, 0.06, 0.12], hex('#3a3d42'));
      // ceiling light panels (emissive; a second mesh draws them switched off)
      const panels = [];
      for (let x = -9; x <= 9.01; x += 3) for (let z = -5; z <= 7; z += 3) panels.push([x, z]);
      this.panelsOn = F.boxes(panels.map(([x, z]) => ({ p: [x, 2.875, z], s: [1.2, 0.025, 0.6], c: hex('#f4f6fa'), e: [...hex('#eef3ff', 2.2), -1] })));
      this.panelsOff = F.boxes(panels.map(([x, z]) => ({ p: [x, 2.875, z], s: [1.2, 0.025, 0.6], c: hex('#c9ccd2') })));
      // blinds (afternoon): slats every 8 cm from 0.9 m to the head, 3 cm gaps that stripe the sun
      const B = []; for (let y = 0.9; y < 2.84; y += 0.08) B.push({ p: [0, y, 7.84], s: [24, 0.05, 0.04], c: hex('#e9e6df') });
      this.blinds = F.boxes(B);
      // meeting room: glass partition frames, table, whiteboard on the core wall
      for (let x = -12; x <= -6.49; x += 1.1) P(L, [x, 0, -3.5], [0.05, 2.9, 0.05], hex('#4a4d52'));
      for (let z = -7.8; z <= -3.49; z += 1.1) P(L, [-6.5, 0, z], [0.05, 2.9, 0.05], hex('#4a4d52'));
      for (const y of [0, 1.05, 2.85]) { P(L, [-9.25, y, -3.5], [5.5, 0.05, 0.05], hex('#4a4d52')); P(L, [-6.5, y, -5.65], [0.05, 0.05, 4.3], hex('#4a4d52')); }
      P(L, [-9.25, 0.7, -5.6], [2.6, 0.03, 1.1], hex('#5b4632'), { m: [1, 0, 0, 2] });
      P(L, [-9.25, 0, -5.6], [0.5, 0.7, 0.5], hex('#2a2b2e'));
      // an office chair under a seated person at s (the person's p), facing f (+1: +z): seat top 0.46 m
      const chair = (x, sz, f) => {
        const cz = sz - f * 0.04, ch = hex('#2c2f36');
        P(L, [x, 0.39, cz], [0.48, 0.07, 0.46], ch); P(L, [x, 0.56, sz - f * 0.3], [0.46, 0.5, 0.05], ch);
        P(L, [x, 0.05, cz], [0.05, 0.34, 0.05], hex('#8a8d92'), { m: [0, 0.3, 0.5] });
        for (let k = 0; k < 5; k++) P(L, [x, 0.03, cz], [0.62, 0.03, 0.04], hex('#1d1e21'), { a: [0, 0, (k / 5) * Math.PI, 0] });
      };
      this.meetSeats = [[-10.2, 1], [-9.25, 1], [-8.3, 1], [-10.2, -1], [-8.3, -1]].map(([x, s]) => ({ p: [x, 0, -5.6 + s * 0.87], ry: s > 0 ? Math.PI : 0, f: -s }));
      for (const q of this.meetSeats) chair(q.p[0], q.p[2], q.f);
      P(L, [-9.25, 0.95, -7.8], [2.4, 1.2, 0.02], hex('#f4f4f1'), { m: [0, 0.2, 0.06] });
      P(L, [-9.25, 0.92, -7.79], [2.42, 0.03, 0.06], hex('#9aa0a6'));
      // stand-up board on the core wall
      P(L, [3.5, 0.85, -7.8], [3.2, 1.5, 0.03], hex('#eef0f2'));
      for (const dx of [-0.53, 0.53]) P(L, [3.5 + dx, 0.95, -7.77], [0.012, 1.3, 0.004], hex('#b8bcc2'));
      // desks: clusters of four (two facing two), monitors back to back over a privacy screen
      for (const xc of [-3.2, 0.6, 4.4, 8.2]) for (const zc of [-0.5, 4.2]) for (const sx of [-1, 1]) for (const f of [1, -1]) this.D.push({ x: xc + sx * 0.7, z: zc - f * 0.4, f });
      this.hero = this.D.find(d => Math.abs(d.x + 0.1) < 0.01 && Math.abs(d.z - 3.8) < 0.01 && d.f === 1);
      this.mon = [];
      const NOTE = ['#ffe066', '#ff9ec7', '#9ad7ff', '#b4f0a0'].map(c => hex(c));
      for (const d of this.D) {
        const { x, z, f } = d, seat = [x, 0, z - f * 0.72], eye = [x, 1.25, z - f * 0.66];
        d.seat = seat;
        P(L, [x, 0.7, z], [1.4, 0.03, 0.8], hex('#d8cbb3'), { m: [1, 0, 0, 2] });
        for (const sx of [-1, 1]) P(L, [x + sx * 0.67, 0, z], [0.03, 0.7, 0.74], hex('#55585e'));
        if (f > 0) P(L, [x, 0.73, z + 0.4], [1.4, 0.38, 0.03], hex('#5d6b78'));                // privacy screen (fabric), one per pair
        // two monitors at the far edge, each turned to the seat
        for (const sx of [-1, 1]) {
          const m = [x + sx * 0.29, 1.05, z + f * 0.2], ry = imgRy(m, eye), n = [Math.sin(ry), 0, Math.cos(ry)];
          P(L, [m[0], m[1] - 0.17, m[2]], [0.56, 0.34, 0.025], hex('#18191c'), { a: [0, 0, -ry, 0], m: [0, 0.3, 0.05] });
          P(L, [m[0] - n[0] * 0.03, 0.73, m[2] - n[2] * 0.03], [0.045, 0.2, 0.03], hex('#2a2b2f'), { a: [0, 0, -ry, 0] });
          P(L, [m[0] - n[0] * 0.03, 0.73, m[2] - n[2] * 0.03], [0.22, 0.012, 0.17], hex('#2a2b2f'), { a: [0, 0, -ry, 0] });
          this.mon.push({ d, p: [m[0] + n[0] * 0.0155, m[1], m[2] + n[2] * 0.0155], ry, side: sx });
          if (r() < 0.45) {   // a sticky note on the bezel corner, 3 mm in front of the screen image (closer and the two flicker)
            const k = r() < 0.5 ? -1 : 1, off = [Math.cos(ry) * 0.22 * k, -0.15, -Math.sin(ry) * 0.22 * k];
            P(L, [m[0] + off[0] + n[0] * 0.0185, m[1] + off[1] - 0.03, m[2] + off[2] + n[2] * 0.0185], [0.055, 0.055, 0.002], pick(r, NOTE), { a: [0, 0, -ry, 0] });
          }
        }
        // keyboard with real keys, 0.26 m in from the desk centre toward the seat (where the 'type' hands land)
        const kz = z - f * 0.26;
        P(L, [x, 0.73, kz], [0.44, 0.012, 0.15], hex('#1c1d20'), { m: [0, 0.4, 0.05] });
        for (let row = 0; row < 5; row++) for (let col = 0; col < 15; col++) {   // row 0 farthest from the seat, row 4 the space bar
          const kr = kz + f * (0.056 - row * 0.028);
          if (row === 4 && col > 3 && col < 11) { if (col === 4) P(L, [x, 0.742, kr], [0.19, 0.008, 0.022], hex('#2b2c30'), { m: [0, 0.45, 0.04] }); continue; }
          P(L, [x - 0.196 + col * 0.028, 0.742, kr], [0.023, 0.008, 0.022], hex('#2b2c30'), { m: [0, 0.45, 0.04] });
        }
        // mouse, mug (the worker's desk gets the lamp instead), chair
        W.ell(M, [x - f * 0.33, 0.745, kz], [0.03, 0.017, 0.05], hex('#202124'), 14, 8);
        if (d !== this.hero && r() < 0.8) W.cup(M, [x + f * (0.42 + r() * 0.1), 0.73, z - f * (0.1 + r() * 0.15)], 0.04, 0.092, pick(r, ['#ece7dc', '#2f5d8c', '#c0392b', '#e0b13a', '#2c3e50'].map(c => hex(c))), r() < 0.8 ? hex('#3a2416') : null, r() * 6.28);
        chair(x, seat[2], f);
      }
      W.cup(M, [this.hero.x - 0.5, 0.73, this.hero.z - 0.12], 0.042, 0.095, hex('#ece7dc'), hex('#3a2416'), 2.6);
      // a few plants by the windows: foliage.js shrubs in pots (W.cup with soil for the drink and no handle)
      const plants = [];
      for (const x of [-10.5, -5.4, 2.5, 10.5]) { plants.push({ p: [x, 0.33, 7.2], kind: 'shrub', h: 1.0, ry: r() * 6.28, seed: 40 + x }); W.cup(M, [x, 0, 7.2], 0.2, 0.4, hex('#e6e1d6'), hex('#2b1d12'), null); }
      this.plants = HAS('foliage') ? F.foliage(plants, { variants: 4, stalks: false }) : null;
      this.mesh = F.boxes(L);
      this.props = W.toMesh(M);
      this.outDay = this.outside(0.15, 0.6); this.outNight = this.outside(0.55, 2.4);
      this.traffic();
      // screens
      this.tex = { edit: editor(5, ''), ghost: editor(6, '  wait = Math.min(wait * 2, 4000);'), track: tracker(), diff: diff(), toast: toast() };
      // people: lod 0 near the worker's desk, lod 1 further than about 4 m
      const near = [], far = [];
      for (const d of this.D) {
        if (d === this.hero || r() < 0.3) continue;
        const q = folk(r, d.seat, d.f > 0 ? 0 : Math.PI, r() < 0.7 ? 'type' : 'sit');
        (Math.hypot(d.x - this.hero.x, d.z - this.hero.z) < 4 ? near : far).push(q);
      }
      const heroLook = { fem: 0.9, hs: 1, top: hex('#5a6b7c'), skin: SKIN[2], ph: 0.3 };
      this.ppl = HAS('people') ? {
        near: F.people(near, { lod: 0 }), far: F.people(far, { lod: 1 }),
        // one handle per pose for the recurring worker (same look and phase in each)
        type: F.people([folk(F.rng(77), this.hero.seat, 0, 'type', heroLook)], { lod: 0 }),
        call: F.people([folk(F.rng(77), [this.hero.x + 0.55, 0, this.hero.seat[2] + 0.1], -2.2, 'call', heroLook)], { lod: 0 }),
      } : null;
    },
    // the tower's facade above and below the office storey, neighbours, the street and the city across it
    outside(lit, glow) {
      const r = F.rng(9), L = [];
      const fac = (x, z, w, d, y0, h, col) => P(L, [x, y0, z], [w, h, d], col, { m: [2, lit, 3.6, 1.5], e: [glow, glow * 0.95, glow * 0.85, -1] });
      fac(0, 0, 24, 16, G, -0.3 - G, hex('#8e9399'));            // storeys below (ends under the floor slab)
      fac(0, 0, 24, 16, 3.6, 28.8, hex('#8e9399'));               // storeys above
      for (const sx of [-1, 1]) { fac(sx * 25, 1, 22, 18, G, 34 + r() * 20, hex(pick(r, ['#6d6a66', '#5b636d', '#857a6c']))); }
      // street: footpaths and road below, buildings across it
      P(L, [0, G - 0.2, 18], [400, 0.2, 20], hex('#2c2d32'), { m: [1] });
      for (const z of [10, 26]) P(L, [0, G - 0.05, z], [400, 0.17, 4], hex('#6b6a66'), { m: [1, 1.2, 0.3] });
      // the row across the street stays lower than the office floor (21.6 m up), or it blocks a low sun; rows further
      // back rise to a skyline (a flat ground plane to the horizon reads as a desert from 20 m up)
      const FAC = ['#7b756d', '#5e6670', '#8c8172', '#4f555c', '#9a958c'].map(c => hex(c));
      for (let x = -150; x < 150; x += 14 + r() * 8) { const w = 10 + r() * 6, h = 8 + r() * 16; fac(x + w / 2, 40 + r() * 3, w, 18, G, h, pick(r, FAC)); }
      for (const [z0, hMax] of [[75, 40], [120, 70], [175, 110], [240, 150]]) for (let x = -260; x < 260; x += 18 + r() * 14) { const w = 12 + r() * 10; fac(x + w / 2, z0 + r() * 15, w, 22, G, 12 + r() * hMax, pick(r, FAC)); }
      P(L, [0, G - 0.3, 0], [400, 0.1, 400], hex('#3a3a3c'), { m: [1] });
      return F.boxes(L);
    },
    // traffic as drifting points: each lane is periodic (3 copies 150 m apart) so drawing with time = t mod period loops cleanly
    traffic() {
      const r = F.rng(13), A = [], B = [], lamps = [];
      for (let i = 0; i < 9; i++) {
        const x0 = -225 + r() * 150;
        for (let k = 0; k < 3; k++) {
          const x = x0 + k * 150;
          for (const s of [-1, 1]) {   // lane toward +x: white heads at the front, red tails 4 m behind
            A.push({ p: [x, G + 0.7, 17 + s * 0.7], c: hex('#fff2d8', 2.2), s: 0.35 }, { p: [x - 4.1, G + 0.8, 17 + s * 0.7], c: hex('#ff2a10', 1.4), s: 0.3 });
            B.push({ p: [-x, G + 0.7, 21 + s * 0.7], c: hex('#fff2d8', 2.2), s: 0.35 }, { p: [-x + 4.1, G + 0.8, 21 + s * 0.7], c: hex('#ff2a10', 1.4), s: 0.3 });
          }
        }
      }
      for (let x = -150; x < 150; x += 25) for (const z of [9, 27]) lamps.push({ p: [x + (z > 20 ? 12 : 0), G + 7, z], c: mul(SODIUM, 2.2), s: 0.7 });
      this.laneA = F.points(A); this.laneB = F.points(B); this.lamps = F.points(lamps);
    },
    drawTraffic(t, R) {
      const v = 11, per = 150 / v, tt = t % per;
      R.points(this.laneA, { drift: [v, 0, 0], time: tt, minPx: 1.5 }); R.points(this.laneB, { drift: [-v, 0, 0], time: tt, minPx: 1.5 });
      R.points(this.lamps, { minPx: 1.2 });
    },
    // screens: unlit images, so their brightness is set by hand (1.5 to 1.8 by day, about 1.0 at night)
    drawScreens(R, k, pickTex, hero) {
      for (const m of this.mon) {
        const isHero = m.d === this.hero, tex = isHero && hero ? null : pickTex(m);
        if (tex) R.image(tex, { p: m.p, ry: m.ry, h: 0.312, color: [k, k, k], fog: 0 });
      }
      if (hero) hero(this.mon.filter(m => m.d === this.hero));
    },
    draw(R, o = {}) {
      R.boxes(this.mesh); R.boxes(o.panels === false ? this.panelsOff : this.panelsOn); R.boxes(o.night ? this.outNight : this.outDay);
      if (o.blinds) R.boxes(this.blinds);
      R.mesh(this.props, { rough: 0.32, detail: 0, bump: 0 });
      if (this.plants) R.foliage(this.plants, { wind: 0 });
    },
  };
  // monitors other than the worker's: a mix of apps (fixed per monitor)
  const otherApp = m => { const T = office.tex, i = office.mon.indexOf(m); return [T.edit, T.track, T.diff, T.edit, T.track][i % 5]; };

  /* ---------- light recipes ---------- */
  const OFFICE = (sun, sunCol, extra = {}) => ({
    atmo: 1, mie: 1.2, fogSky: 0.6, sunDir: sun, sunCol, fog: hex('#dfe6ee'), fogDen: 0.004, fogH: 0.01,
    shadow: { n: 3, far: 40, ext: 30 }, shBias: 0.0005, exp: 1.0, bloom: 0.6, vig: 0.3, dof: 0, aoR: 0.3, con: 1.06, ae: 0.4,
    gi: { min: [-11.5, 0.3, -7.5], max: [11.5, 2.6, 7.5], n: [8, 3, 5], t: 5 }, refl: { p: [0, 1.5, 2], min: [-12, 0, -8], max: [12, 2.9, 8], t: 5 },
    lights: [[-6, 2.7, 2, 6, ...mul(COOL, 0.7)], [0, 2.7, 2, 6, ...mul(COOL, 0.7)], [6, 2.7, 2, 6, ...mul(COOL, 0.7)]],
    volDen: 0.008, volG: 0.7, volNoise: 0.3, volSun: 1, volAmb: 0.15, volPL: 0.3, volFar: 30,
    ...extra,
  });
  const ROOMTONE = (S, dur) => { S.bed('brown', 0, dur, { f: 180, g: 0.05 }); S.bed('pink', 0, dur, { type: 'bandpass', f: 1200, q: 0.4, g: 0.006 }); };
  const keys = (S, t0, t1, g = 0.008) => { for (let t = t0; t < t1; t += 0.09 + Math.random() * 0.12) S.click(t, { f: 2400 + Math.random() * 900, g, pan: 0.2 }); };

  const S = [];

  /* 1. dawn: the tower at blue hour, the office storey lit */
  S.push({
    id: 'dawn', dur: 12, trans: null,
    build() { office.make(); },
    // the sun 2 degrees below the horizon behind the tower, so its glow sits behind the silhouette
    env: { atmo: 1, mie: 1.3, fogSky: 0.9, sunDir: [0.3, -0.04, -0.95], sunCol: [0.06, 0.06, 0.07], sky: [0.03, 0.035, 0.05], gnd: [0.01, 0.01, 0.012], stars: 0.1,
      fog: hex('#4a5878'), fogDen: 0.003, fogH: 0.005, exp: 1.1, bloom: 1.0, vig: 0.4, dof: 0.15, focY: 0.5, focW: 0.4, key: 0.061, ae: 0.4, aoR: 0.6,
      lights: [[-6, 2.7, 2, 6, ...mul(COOL, 0.7)], [0, 2.7, 2, 6, ...mul(COOL, 0.7)], [6, 2.7, 2, 6, ...mul(COOL, 0.7)]],
      gi: { min: [-11.5, 0.3, -7.5], max: [11.5, 2.6, 7.5], n: [6, 2, 4], t: 5 } },
    envAt(t, e) { e.fade = 1 - smooth(0, 2.5, t); },
    // from over the roofs across the street: the roofs, the street with its traffic, the tower and the lit storey
    cam: F.track([[0, [-16, 6, 54], [0, -9, 8], 58], [12, [-11, 5, 50], [0, -8, 8], 54]]),
    draw(t, R) {
      office.draw(R, { night: true });
      office.drawScreens(R, 1.0, otherApp, null);
      if (office.ppl) { R.people(office.ppl.near); R.people(office.ppl.far); R.people(office.ppl.type); }
      office.drawTraffic(t, R);
    },
    say: [], print: [],
    sound(S) { S.bed('brown', 0, 12, { f: 120, g: 0.08, fi: 2 }); S.bed('pink', 0, 12, { type: 'lowpass', f: 700, g: 0.02 }); },
  });

  /* 2. morning: over the shoulder of the worker typing; editor, ghost text, diff, a toast; a colleague walks past */
  const walk = { A: [-10.5, 0, 6.6], dir: [1, 0, 0], speed: 1.25, path: 20, t0: 1.5 };
  S.push({
    id: 'morning', dur: 14, trans: { mode: 'flash', dur: 2, flash: [0.9, 0.85, 0.75] },
    build() {
      office.make();
      // walking from A along +x: p = A + forward * path / 2, ph 0, drawn with time t - t0 (modules.md, walking)
      const p = [walk.A[0] + walk.dir[0] * walk.path / 2, 0, walk.A[2] + walk.dir[2] * walk.path / 2];
      walk.h = HAS('people') ? F.people([folk(F.rng(31), p, -Math.PI / 2, 'walk', { ph: 0, speed: walk.speed, path: walk.path })], { lod: 0 }) : null;
    },
    env: OFFICE([0.28, 0.32, 0.9], [2.6, 2.3, 1.9], { key: 0.087, exp: 1.15 }),
    envAt(t, e) { e.fade = 0; },
    // over the shoulder: 0.42 m to the worker's right and behind, never straight behind the head (it hides the screen)
    cam: F.track([[0, [-0.56, 1.44, 2.42], [0.05, 1.02, 4.1], 42], [14, [-0.48, 1.4, 2.62], [0.1, 1.03, 4.1], 38]]),
    draw(t, R) {
      office.draw(R);
      const T = office.tex, a = smooth(6, 7.2, t), ghost = smooth(2.5, 2.8, t) * (1 - smooth(4.2, 4.4, t));
      office.drawScreens(R, 1.6, otherApp, ms => {
        for (const m of ms) {
          if (m.side > 0) { R.image(T.edit, { p: m.p, ry: m.ry, h: 0.312, color: [1.6, 1.6, 1.6], fog: 0 }); if (ghost > 0) R.image(T.ghost, { p: m.p, ry: m.ry, h: 0.312, color: [1.6, 1.6, 1.6], opacity: ghost, fog: 0 }); }
          else {
            // crossfade: draw the old screen, then the new one over it with opacity (same plane, depth test passes)
            R.image(T.track, { p: m.p, ry: m.ry, h: 0.312, color: [1.6, 1.6, 1.6], fog: 0 });
            if (a > 0) R.image(T.diff, { p: m.p, ry: m.ry, h: 0.312, color: [1.6, 1.6, 1.6], opacity: a, fog: 0 });
            const k = smooth(9, 9.4, t) * (1 - smooth(12.6, 13, t));
            if (k > 0) { const n = [Math.sin(m.ry), Math.cos(m.ry)], c = [Math.cos(m.ry), -Math.sin(m.ry)]; R.image(T.toast, { p: [m.p[0] + c[0] * 0.12 + n[0] * 0.001, m.p[1] - 0.105 + 0.01 * (1 - k), m.p[2] + c[1] * 0.12 + n[1] * 0.001], ry: m.ry, h: 0.06, color: [1.6, 1.6, 1.6], opacity: k, fog: 0 }); }
          }
        }
      });
      if (office.ppl) {
        R.people(office.ppl.near); R.people(office.ppl.far); R.people(office.ppl.type);
        // stop drawing the walker before the path loops or reaches the wall
        if (walk.h && t > walk.t0 && t - walk.t0 < walk.path / walk.speed - 0.5) R.people(walk.h, { time: t - walk.t0 });
      }
    },
    say: [], print: [],
    sound(S) { ROOMTONE(S, 14); keys(S, 0.5, 6); keys(S, 7.5, 13); S.bell(81, 9.05, { g: 0.012 }); },
  });

  /* 3. standup: the board at noon, one note moving to DONE, five people standing */
  const su = { note: [] };
  const BOARD = { x: 3.5, z: -7.765, cols: [2.43, 3.5, 4.57] };   // board 3.2 m wide, three columns
  S.push({
    id: 'standup', dur: 13, trans: { mode: 'dip', dur: 1.6 },
    build() {
      office.make();
      const r = F.rng(21), NOTE = ['#ffe066', '#ff9ec7', '#9ad7ff', '#b4f0a0'].map(c => hex(c)), L = [], spots = [];
      BOARD.cols.forEach((cx, ci) => { const n = [6, 3, 5][ci]; for (let i = 0; i < n; i++) { const p = [cx - 0.18 + (i % 3) * 0.17 + (r() - 0.5) * 0.02, 1.9 - Math.floor(i / 3) * 0.2 + (r() - 0.5) * 0.02, BOARD.z]; P(L, p, [0.12, 0.12, 0.004], pick(r, NOTE)); spots.push(p); } });
      su.notes = F.boxes(L);
      // the moving note: a dynamic mesh of one box, updated once per frame in draw
      // the moving note (DOING row 2 to the free spot in DONE): a dynamic mesh of one box, updated once per frame
      su.from = [BOARD.cols[1] - 0.24 + 0.06, 1.7]; su.to = [BOARD.cols[2] + 0.1 + 0.06, 1.7];
      su.note = [{ p: [su.from[0], su.from[1], BOARD.z], s: [0.12, 0.12, 0.004], c: hex('#ff9ec7') }];
      su.noteMesh = F.boxes(su.note, true);
      // one ink layer for every note and the headings (drawn about 2.5 mm in front of the notes)
      su.ink = ink(1600, 750, (x) => {
        x.fillStyle = '#20252b'; x.font = '700 46px "IBM Plex Sans Condensed"'; ['TO DO', 'DOING', 'DONE'].forEach((s, i) => x.fillText(s, 70 + i * 530, 80));
        x.strokeStyle = '#2b2f35'; x.lineWidth = 4;
        for (const p of spots) { const u = (p[0] - (BOARD.x - 1.6)) / 3.2 * 1600, v = (2.35 - p[1] - 0.06) / 1.5 * 750; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(u - 22, v - 14 + k * 12); x.lineTo(u + 2 + r() * 20, v - 14 + k * 12 + (r() - 0.5) * 3); x.stroke(); } }
      });
      su.noteInk = ink(128, 128, (x) => { x.strokeStyle = '#2b2f35'; x.lineWidth = 7; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(22, 40 + k * 22); x.lineTo(80 + k * 9, 42 + k * 22); x.stroke(); } });
      const tgt = [BOARD.x, 0, BOARD.z], ring = [[2.3, -5.9], [3.0, -5.5], [3.8, -5.45], [4.55, -5.75], [5.0, -6.35]];
      su.ppl = HAS('people') ? F.people(ring.map(([x, z], i) => folk(r, [x, 0, z], face([x, 0, z], tgt), i === 4 ? 'call' : 'stand')), { lod: 0 }) : null;
    },
    env: OFFICE([0.15, 0.95, 0.28], [2.9, 2.75, 2.5], { key: 0.079, exp: 1.15, gi: { min: [-11.5, 0.3, -7.5], max: [11.5, 2.6, 7.5], n: [8, 3, 5], t: 2 }, refl: { p: [3.5, 1.5, -5], min: [-12, 0, -8], max: [12, 2.9, 8], t: 2 } }),
    cam: F.track([[0, [5.9, 1.62, -3.3], [3.4, 1.4, -7.6], 44], [13, [5.2, 1.58, -3.75], [3.4, 1.45, -7.6], 40]]),
    draw(t, R) {
      office.draw(R);
      // dynamic boxes: update once per frame (draw runs once per pass), lifted off the board while it moves
      if (this._t !== t) { this._t = t; const k = F.ease(smooth(6, 8.2, t)), up = Math.sin(k * Math.PI); su.note[0].p = [su.from[0] + (su.to[0] - su.from[0]) * k, su.from[1] + 0.05 * up, BOARD.z + 0.03 * up]; F.updateBoxes(su.noteMesh, su.note); }
      R.boxes(su.notes); R.boxes(su.noteMesh);
      R.image(su.ink, { p: [BOARD.x, 1.6, BOARD.z + 0.0045], h: 1.5, color: [1, 1, 1], fog: 0 });
      const np = su.note[0].p; R.image(su.noteInk, { p: [np[0], np[1] + 0.06, np[2] + 0.0045], h: 0.12, color: [1, 1, 1], fog: 0 });
      if (su.ppl) R.people(su.ppl);
      if (office.ppl) R.people(office.ppl.far);
    },
    say: [], print: [],
    sound(S) { ROOMTONE(S, 13); S.thud(8.2, { f: 300, g: 0.03 }); },
  });

  /* 4. blinds: afternoon sun striped across desks and people */
  S.push({
    id: 'blinds', dur: 12, trans: { mode: 'fade', dur: 1.8 },
    build() { office.make(); },
    env: OFFICE([-0.42, 0.3, 0.86], [3.0, 2.5, 1.9], { key: 0.15, exp: 0.8, volDen: 0.01 }),
    cam: F.track([[0, [-9.2, 1.55, 6.3], [2, 0.75, 2.6], 46], [12, [-7.4, 1.45, 6.1], [3, 0.8, 2.2], 44]]),
    draw(t, R) {
      office.draw(R, { blinds: true });
      office.drawScreens(R, 1.5, otherApp, null);
      if (office.ppl) { R.people(office.ppl.near); R.people(office.ppl.far); R.people(office.ppl.type); }
    },
    say: [], print: [],
    sound(S) { ROOMTONE(S, 12); keys(S, 1, 11, 0.005); },
  });

  /* 5. meeting: the whiteboard written on layer by layer */
  const mt = {};
  S.push({
    id: 'meeting', dur: 14, trans: { mode: 'dip', dur: 1.6 },
    build() {
      office.make();
      const W2 = 1600, H2 = 800;
      mt.layers = [
        ink(W2, H2, x => { x.strokeStyle = MARK; x.fillStyle = MARK; x.lineWidth = 9; x.font = HAND(84); [['build', 120], ['test', 660], ['ship', 1180]].forEach(([s, X]) => { x.strokeRect(X, 300, 300, 170); x.fillText(s, X + 70, 410); }); }),
        ink(W2, H2, x => { x.strokeStyle = MARK; x.lineWidth = 8; arrow(x, [440, 380], [640, 380]); arrow(x, [980, 380], [1160, 380]); }),
        ink(W2, H2, x => { x.strokeStyle = RED; x.lineWidth = 9; x.beginPath(); x.ellipse(1330, 385, 210, 130, -0.05, 0, 7); x.stroke(); x.fillStyle = RED; x.font = HAND(64); x.fillText('every day?', 1110, 610); }),
        ink(W2, H2, x => { x.fillStyle = MARK; x.font = HAND(56); x.fillText('1. one small change', 140, 600); x.fillText('2. tests before merge', 140, 690); }),
      ];
      // seated round the table: each p is 0.72 m from a point 0.4 m in from the table edge, facing the table
      const r = F.rng(41);
      mt.ppl = HAS('people') ? F.people([...office.meetSeats.map(q => folk(r, q.p, q.ry, 'sit')), folk(r, [-10.55, 0, -7.1], face([-10.55, 0, -7.1], [-8.6, 0, -5.2]), 'stand')], { lod: 0 }) : null;
    },
    env: OFFICE([-0.3, 0.55, 0.78], [2.4, 2.2, 1.9], { key: 0.31, exp: 0.64, lights: [[-9.25, 2.7, -5.6, 5, ...mul(COOL, 0.9)], [0, 2.7, 2, 6, ...mul(COOL, 0.6)], [6, 2.7, 2, 6, ...mul(COOL, 0.6)]], gi: { min: [-11.8, 0.3, -7.7], max: [-6.7, 2.6, -3.7], n: [4, 3, 3], t: 5 }, refl: { p: [-9.25, 1.5, -5.6], min: [-12, 0, -8], max: [-6.5, 2.9, -3.5], t: 5 } }),
    // behind the row facing the board, over their shoulders (never across the faces of seated people)
    cam: F.track([[0, [-8.0, 1.5, -3.75], [-9.3, 1.45, -7.8], 44], [14, [-8.5, 1.42, -4.05], [-9.3, 1.5, -7.8], 38]]),
    draw(t, R) {
      office.draw(R);
      // each layer writes on from left to right after the one before (reveal 0 to 1.1)
      mt.layers.forEach((tex, i) => { const rv = smooth(1 + i * 3, 3.2 + i * 3, t) * 1.1; if (rv > 0) R.image(tex, { p: [-9.25, 1.55, -7.787], h: 1.2, color: [1, 1, 1], reveal: rv, fog: 0 }); });
      if (mt.ppl) R.people(mt.ppl);
      if (office.ppl) R.people(office.ppl.far);
    },
    say: [], print: [],
    sound(S) { ROOMTONE(S, 14); for (let i = 0; i < 4; i++) S.bed('white', 1 + i * 3, 2.2, { type: 'bandpass', f: 3500, q: 2, g: 0.01 }); },
  });

  /* 6. golden: low sun to the back wall; the pose swap happens while the camera looks out of the window */
  S.push({
    id: 'golden', dur: 14, trans: { mode: 'flash', dur: 2.2, flash: [1, 0.75, 0.45] },
    build() { office.make(); },
    env: OFFICE([0.55, 0.12, 0.83], [3.2, 1.75, 0.8], { key: 0.234, exp: 0.94, mie: 1.5, tone: 0.45, volDen: 0.012,
      lights: [[-6, 2.7, 2, 6, ...mul(COOL, 0.35)], [0, 2.7, 2, 6, ...mul(COOL, 0.35)], [6, 2.7, 2, 6, ...mul(COOL, 0.35)]] }),
    cam: F.track([[0, [1.6, 1.5, 1.4], [-0.1, 1.0, 3.6], 44], [5, [1.5, 1.55, 1.6], [0.2, 1.1, 4.2], 44], [8, [1.4, 1.6, 2.0], [5.5, 1.5, 9], 46], [10, [1.4, 1.6, 2.1], [5, 1.5, 9], 46], [14, [1.7, 1.55, 1.5], [0.2, 1.1, 3.6], 42]]),
    draw(t, R) {
      office.draw(R);
      office.drawScreens(R, 1.6, otherApp, null);
      if (office.ppl) {
        R.people(office.ppl.near); R.people(office.ppl.far);
        // swap handles between 7 and 11 s, while the camera looks out of the window (a pose swap pops if seen)
        R.people(t < 9 ? office.ppl.type : office.ppl.call);
      }
    },
    say: [], print: [],
    sound(S) { ROOMTONE(S, 14); keys(S, 0.5, 6, 0.006); S.bed('pink', 6, 6, { type: 'lowpass', f: 500, g: 0.02, fi: 1.5, fo: 1.5 }); },
  });

  /* 7. night: the desk lamp, its spot shadow and haze cone, a weak blue screen light, a moth at the shade */
  const nt = {}, LAMP = [0.52, 1.1, 3.66];   // on the worker's desk, left of the keyboard, clear of the left monitor
  S.push({
    id: 'night', dur: 14, trans: { mode: 'luma', dur: 2.4 },
    build() {
      office.make();
      const M = W.meshB(), [lx, , lz] = LAMP, dark = hex('#1d1f22');
      W.ell(M, [lx, 0.736, lz + 0.12], [0.075, 0.012, 0.075], dark, 18, 6);                         // base
      W.shade(M, [lx, 1.08, lz], 0.09, 0.045, 0.12, dark, hex('#e8e2d6'));                          // shade, opening down
      nt.mesh = W.toMesh(M);
      const L = []; P(L, [lx, 0.74, lz + 0.12], [0.018, 0.48, 0.018], dark); P(L, [lx, 1.19, lz + 0.06], [0.018, 0.018, 0.14], dark);
      nt.arm = F.boxes(L);
      nt.glow = F.points([{ p: [lx, 1.105, lz], c: mul(WARM, 3), s: 0.07 }]);
      nt.moth = [0, 1, 2].map(moth);
    },
    env: { atmo: 1, night: 1, sunDir: [-0.3, 0.45, 0.84], sunCol: [0.025, 0.03, 0.05], stars: 0.4, city: hex('#ff9a4a', 0.4), cityDir: [0, 1], fog: [0.004, 0.005, 0.008], fogDen: 0.01, fogH: 0,
      sky: [0.01, 0.012, 0.02], gnd: [0.004, 0.004, 0.005], shadow: { c: [-0.1, 0.9, 3.6], r: 3 }, shBias: 0.0005, exp: 1.1, bloom: 1.1, vig: 0.45, dof: 0.35, focY: 0.5, focW: 0.3,
      key: 0.062, ae: 0.35, aoR: 0.2,
      // the lamp (index 0) casts the spot shadow and lights a cone in the haze; the screens add a weak blue light
      lights: [[...LAMP, 3.2, ...mul(WARM, 3.2)], [-0.1, 1.05, 3.85, 1.6, 0.05, 0.08, 0.16]], shadowLights: [[0, 0, -1, 0, 115]],
      spots: [[...LAMP, 0, -1, 0, 0.62, 1.4, ...mul(WARM, 1.4)]],
      volDen: 0.05, volG: 0.65, volNoise: 0.4, volSun: 0, volAmb: 0.03, volPL: 0.25, volFar: 8,
      gi: { min: [-2, 0.3, 2], max: [2, 2.4, 6], n: [4, 3, 3], t: 5 }, refl: { p: [0, 1.3, 3.6], min: [-12, 0, -8], max: [12, 2.9, 8], t: 5 } },
    cam: F.track([[0, [0.42, 1.42, 2.45], [0.2, 1.02, 4.05], 40], [14, [0.5, 1.36, 2.7], [0.3, 1.05, 4.05], 36]]),
    draw(t, R) {
      office.draw(R, { night: true, panels: false });
      R.mesh(nt.mesh, { rough: 0.32, detail: 0, bump: 0 }); R.boxes(nt.arm); R.points(nt.glow);
      office.drawScreens(R, 1.0, otherApp, ms => { for (const m of ms) R.image(m.side > 0 ? office.tex.edit : office.tex.diff, { p: m.p, ry: m.ry, h: 0.312, color: [1, 1, 1], fog: 0 }); });
      if (office.ppl) R.people(office.ppl.type);
      office.drawTraffic(t, R);
      // the moth: a sprite turned to the camera each frame (main pass only), circling the shade, flapping via 3 canvases
      if (R.pass === 'main' && R.cam) {
        const a = t * 2.3, p = [LAMP[0] + Math.cos(a) * 0.17, LAMP[1] + 0.01 + 0.04 * Math.sin(a * 2.7), LAMP[2] + Math.sin(a) * 0.13];
        const f = [0, 1, 2, 1][Math.floor(t * 34) % 4];
        R.image(nt.moth[f], { p, ry: Math.atan2(R.cam[0] - p[0], R.cam[2] - p[2]), h: 0.04, color: [0.9, 0.78, 0.6], fog: 0 });
      }
    },
    say: [], print: [],
    sound(S) { S.bed('brown', 0, 14, { f: 90, g: 0.05 }); S.hum(0, 14, { f: 100, g: 0.003 }); keys(S, 2, 12, 0.004); },
  });

  /* 8. dc: the data centre aisle, LEDs twinkling, a wave of green rack by rack */
  const dc = {};
  S.push({
    id: 'dc', dur: 14, trans: { mode: 'dip', dur: 1.8 },
    build() {
      const r = F.rng(61), L = [], leds = [], wave = [], N = 28;
      P(L, [0, -0.1, 0], [8, 0.1, 24], hex('#b8bcc0'), { m: [1, 0.6, 0.35, 3] });                    // polished raised-floor tiles
      P(L, [0, 3.2, 0], [8, 0.1, 24], hex('#121316'));
      for (const sx of [-1, 1]) { P(L, [sx * 3.2, 0, 0], [0.1, 3.2, 24], hex('#1a1c20')); P(L, [0, 0, sx * 12], [8, 3.2, 0.1], hex('#1a1c20')); }
      for (const sx of [-1, 1]) for (let i = 0; i < N; i++) {
        const z = -9 + i * 0.62, x = sx * 1.5;
        P(L, [x, 0, z], [1.1, 2.1, 0.6], hex('#121316'), { m: [0, 0.5, 0.06] });
        for (let u = 0; u < 12; u++) {   // servers: front panels inset a little, LEDs a few mm in front of them
          const y = 0.12 + u * 0.16, hU = 0.13, fx = x - sx * 0.551;
          P(L, [fx, y, z], [0.004, hU, 0.56], hex(pick(r, ['#24262b', '#2c2f35', '#1b1d21'])), { m: [0, 0.4, 0.2] });
          for (let k = 0; k < 3; k++) if (r() < 0.8) leds.push({ p: [fx - sx * 0.006, y + 0.04 + r() * 0.05, z - 0.24 + k * 0.03 + r() * 0.01], c: hex(pick(r, ['#2bff6a', '#2bff6a', '#3aa0ff', '#ffb02e']), 1.6), s: 0.012, ph: r() * 6 });
        }
        for (let u = 0; u < 12; u++) wave.push({ p: [x - sx * 0.558, 0.2 + u * 0.16, z + 0.24], c: hex('#2bff6a', 2.2), s: 0.016, t: 2 + i * 0.35 });
        P(L, [x, 2.5, z], [0.3, 0.06, 0.6], hex('#c9a23a'));                                           // cable tray
      }
      for (let k = 0; k < 4; k++) P(L, [0, 3.05, -7.5 + k * 5], [0.18, 0.04, 3.6], hex('#f4f6fa'), { e: [...hex('#e8f0ff', 3), -1] });
      dc.mesh = F.boxes(L); dc.leds = F.points(leds); dc.wave = F.points(wave);
    },
    env: { zen: [0, 0, 0], hor: [0, 0, 0], gndSky: [0, 0, 0], sunDir: [0.2, 1, 0.3], sunCol: [0.05, 0.05, 0.06], sky: [0.02, 0.022, 0.03], gnd: [0.01, 0.01, 0.012], fog: [0.005, 0.007, 0.01], fogDen: 0.01, fogH: 0,
      exp: 1.45, bloom: 1.2, vig: 0.45, dof: 0.3, focY: 0.5, focW: 0.4, key: 0.051, ae: 0.4, aoR: 0.25, streak: 0.4,
      lights: [0, 1, 2, 3].map(k => [0, 2.9, -7.5 + k * 5, 6, ...hex('#e8f0ff', 1.6)]), shadowLights: [[1, 0, -1, 0, 120], [2, 0, -1, 0, 120]],
      gi: { min: [-0.8, 0.3, -9.5], max: [0.8, 2.6, 9.5], n: [2, 2, 8], t: 10 }, refl: { p: [0, 1.4, 0], min: [-0.95, 0, -12], max: [0.95, 3.2, 12], t: 10 } },
    envAt(t, e) { e.fade = smooth(10, 13.8, t); },
    cam: F.track([[0, [0.25, 1.5, -11.5], [0, 1.2, 2], 44], [14, [-0.15, 1.35, -5.5], [0, 1.15, 8], 40]]),
    draw(t, R) { R.boxes(dc.mesh); R.points(dc.leds, { twinkle: 0.9, minPx: 1.1 }); R.points(dc.wave, { minPx: 1.1 }); },
    say: [], print: [],
    sound(S) { S.bed('pink', 0, 14, { type: 'lowpass', f: 900, g: 0.05 }); S.hum(0, 14, { f: 120, g: 0.004 }); for (let i = 0; i < 16; i++) S.bell(74 + (i % 5) * 2, 2 + i * 0.35, { g: 0.006, dec: 0.6 }); },
  });

  return S;
})();
