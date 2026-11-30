'use strict';
/* Starter film: three short scenes that use the main parts of the engine and the add-on modules.
   Replace them with your own story. Every engine option is in references/engine-api.md, the modules in
   references/modules.md, and references/example-scenes.js is a complete 14-scene film to borrow recipes from.
   Rules: geometry is made once in build(), every motion comes from the scene time t, randomness only from F.rng. */
const SCENES = (() => {
  const hex = F.hex, P = W.push, mul = W.mul, smooth = F.smooth;
  const WARM = hex('#ffad5c'), SODIUM = hex('#ff9338'), GOLD = hex('#ffcc2e'), HEAD = hex('#ffe2b8');
  const CH = { D: [50, 57, 62, 66, 69], G: [43, 50, 55, 59, 62], A: [45, 52, 57, 61, 64], Bm: [47, 54, 59, 62, 66] };
  const HAS = k => typeof F[k] === 'function';   // add-on module loaded? (the scenes still run without it)
  const near = (list, cam, n) => list.map(l => [l, (l[0] - cam[0]) ** 2 + (l[1] - cam[1]) ** 2 + (l[2] - cam[2]) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, n).map(a => a[0]);
  const S = [];

  /* 1. A meadow in late-afternoon sun: physical sky, volumetric clouds, GPU grass, trees, people walking */
  const md = {}, TER = { amp: 3, freq: 0.035, tilt: [0, -0.1] }, GA = hex('#3f6b2a'), GB = hex('#6b8a3a'), WIND = [0.8, -0.6];
  S.push({
    id: 'meadow', dur: 18, trans: null,
    build() {
      const r = F.rng(11), plants = [], crowd = [];
      for (let i = 0; i < 14; i++) { const x = -70 + r() * 140, z = -95 + r() * 40; plants.push({ p: [x, F.H(x, z, TER), z], kind: 'tree', h: 8 + r() * 5, ry: r() * 6.28, seed: 100 + i }); }
      for (let i = 0; i < 40; i++) { const x = -30 + r() * 60, z = -45 + r() * 35; plants.push({ p: [x, F.H(x, z, TER), z], kind: r() < 0.5 ? 'shrub' : 'strap', h: 0.9 + r() * 0.8, ry: r() * 6.28, seed: 200 + i }); }
      const TOP = ['#2a313e', '#792e44', '#d8d3c9', '#1e392b', '#b5532c', '#4a4d54'], SKIN = ['#e8bc9a', '#9a6442', '#d6a27c', '#6e4630', '#f3d6c0', '#bf855c'];
      for (let i = 0; i < 6; i++) {
        const x = -8 + i * 3, z = -14 - r() * 6;
        crowd.push({ p: [x, F.H(x, z, TER), z], ry: r() < 0.5 ? Math.PI / 2 : -Math.PI / 2, pose: 'walk', speed: 1.1 + r() * 0.3, path: 40, ph: r(), h: 1.6 + r() * 0.25,
          fem: r() < 0.5 ? 0.9 : 0.1, build: r(), hairStyle: [0, 1, 4, 2, 3, 0][i],
          outfit: { top: hex(TOP[i]), bottom: hex('#202329'), shoes: hex('#141414'), skin: hex(SKIN[i]), hair: hex('#1a1310') } });
      }
      md.plants = HAS('foliage') ? F.foliage(plants, { variants: 6 }) : null;
      md.grass = HAS('grass') ? F.grass({ area: [-90, -120, 90, 30], ter: TER, h: 0.3, colA: GA, colB: GB, windDir: WIND }) : null;
      md.crowd = HAS('people') ? F.people(crowd, { lod: 0 }) : null;
    },
    env: { zen: hex('#5a8fd6'), hor: hex('#f3d9b4'), gndSky: hex('#8a9a6a'), sunDir: [0.75, 0.2, 0.35], sunCol: [3.2, 2.4, 1.5], sky: [0.28, 0.34, 0.46], gnd: [0.1, 0.1, 0.06],
      fog: hex('#e8d9c0'), fogDen: 0.007, fogH: 0.03, shadow: { n: 3, far: 170, ext: 30 }, shBias: 0.0006, exp: 0.92, bloom: 0.8, vig: 0.38, dof: 0.4, focY: 0.45, focW: 0.4, sat: 1.1, con: 1.08,
      aoR: 0.6, key: 0.18, ae: 0.6, atmo: 1, mie: 1.3, fogSky: 0.8, sunScale: 1.8, cloudCov: 0.4, cloudBase: 1.3, cloudTop: 3.0, cloudSh: 0.5,
      volDen: 0.0025, volH: 0.02, volG: 0.75, volNoise: 0.35, volSun: 1, volAmb: 0.2, volFar: 120 },
    envAt(t, e) { e.fade = 1 - smooth(0, 2.5, t); },
    cam: F.track([[0, [-12, 2.6, 10], [2, 2, -20], 42], [18, [6, 4.5, 4], [-2, 2.2, -24], 40]]),
    draw(t, R) {
      if (md.grass) R.grass(md.grass, { wind: 0.6 });   // blades first: depth then hides the ground behind them
      R.terrain({ o: [-240, -400], s: [480, 460], ...TER, colA: GA, colB: GB, meadow: md.grass ? [4, 14] : null, windDir: WIND });
      if (md.plants) R.foliage(md.plants, { wind: 0.5 });
      if (md.crowd) R.people(md.crowd, {});
    },
    say: [[1.5, 'Somewhere, one afternoon.', 'place bl'], [5.5, 'Every story starts with a place.', 'line bl'], [11, 'Ours starts here.', 'big l']],
    print: [[2.5, { head: ['STARTER FILM', 'HTML-FILM TEMPLATE', 'No. 0001'] }], [7, 'SCENES', '3']],
    sound(S) {
      S.bed('pink', 0, 18, { type: 'highpass', f: 3000, g: 0.006 });
      for (let i = 0; i < 12; i++) S.chirp(1 + i * 1.4, { g: 0.01 });
      [CH.D, CH.G].forEach((c, i) => { S.chord(c, i * 9, 9.5, { g: 0.022, cut: 1300 }); for (let k = 0; k < 9; k++) S.pluck(c[1 + (k % 4)] + 12, i * 9 + 0.5 + k, { g: 0.03 }); });
    },
  });

  /* 2. A wet street at night: lit facades, sodium lamps with shadows and cones in the haze, a car driving off */
  const st = { lamps: [] };
  S.push({
    id: 'street', dur: 20, trans: { mode: 'dip', dur: 2 },
    build() {
      const L = [], r = F.rng(7);
      P(L, [0, -0.1, 50], [10, 0.1, 240], hex('#2c2d32'), { m: [1] });                                       // asphalt (wet: env.wet), long enough that no end shows
      for (const sx of [-1, 1]) {
        P(L, [sx * 6.5, -0.1, 50], [3, 0.25, 240], hex('#4a4a50'), { m: [1, 1.2, 0.3] });                     // pavement, 1.2 m slabs
        for (let z = 168; z > -68;) {
          const w = 7 + r() * 5, zc = z - w / 2, h = 6 + r() * 3;
          P(L, [sx * 14, 0, zc], [10, h, w - 0.12], hex(['#5b4a3e', '#4a4a4f', '#6b5a48', '#3f4650'][(r() * 4) | 0]), { m: [2, 0.25, 3.2, 2.3], e: [1.8, 1.7, 1.6, -1] });   // facade, rooms behind windows
          P(L, [sx * 8.97, 0.15, zc], [0.06, 2.55, w - 1.3], hex('#0b0d10'), { m: [6, 6, 0.15, 1], e: [...mul(WARM, 0.15 + r() * 0.2), -1] });                   // shop window
          z -= w;
        }
      }
      for (let z = 156, i = 0; z > -65; z -= 18, i++) {
        const sx = i % 2 ? 1 : -1;
        P(L, [sx * 5.4, 0.15, z], [0.14, 6.6, 0.14], hex('#2a2b2f'));
        P(L, [sx * 4.75, 6.65, z], [1.45, 0.1, 0.12], hex('#2a2b2f'));
        P(L, [sx * 4.1, 6.5, z], [0.5, 0.14, 0.26], hex('#202022'), { e: [...mul(SODIUM, 9), -1] });
        st.lamps.push([sx * 4.1, 6.3, z]);
      }
      st.mesh = F.boxes(L);
      st.glow = F.points(st.lamps.map(p => ({ p: [p[0], p[1] + 0.15, p[2]], c: mul(SODIUM, 3), s: 0.45 })));
      if (HAS('vehicles')) {
        st.parked = F.vehicles([{ p: [-3.6, 0, -6], ry: Math.PI, kind: 'sedan', paint: hex('#5a1a1f'), lights: { head: 0, tail: 0 }, wet: 0.8, dirt: 0.2, seed: 3 }]);
        st.mover = F.vehicles([{ p: [2.2, 0, -40], ry: 0, kind: 'hatch', paint: hex('#8c9198'), lights: { head: 1, tail: 0.8 }, wet: 0.8, seed: 5, move: [8, 0] }]);
        st.tail = F.points([-1, 1].map(s => ({ p: [2.2 + s * 0.58, 0.78, -40 - 1.995], c: mul(hex('#ff1e0c'), 1.1), s: 0.22 })));
      }
    },
    env: { zen: hex('#02040b'), hor: hex('#2b2131'), gndSky: hex('#030405'), sunDir: [-0.3, 0.6, -0.7], sunCol: [0.03, 0.04, 0.07], sky: [0.012, 0.016, 0.03], gnd: [0.008, 0.008, 0.01],
      fog: hex('#1d1722'), fogDen: 0.012, fogH: 0.03, exp: 1.45, bloom: 1.2, thr: 1, vig: 0.55, grain: 0.05, wet: 0.85, aoR: 0.7, streak: 0.4, key: 0.026, ae: 0.45,
      atmo: 1, night: 1, mie: 1.5, skyK: 0.5, fogSky: 0.45, moon: 2.8, stars: 0.22, city: mul(SODIUM, 0.03), cityDir: [1, -0.6], cloudCov: 0.34, cloudBase: 1.2, cloudTop: 2.7, cloudSh: 0, cloudSteps: 40,
      volDen: 0.008, volH: 0.1, volG: 0.6, volNoise: 0.6, volSun: 0, volAmb: 0.6, volFar: 70, volPL: 0.15, mirror: 0,
      gi: { min: [-8.5, 0.4, -60], max: [8.5, 7, 30], n: [4, 2, 10], t: 10 }, refl: { p: [0, 2.2, -15], min: [-9, -0.2, -66], max: [9, 12, 38], t: 10 } },
    envAt(t, e) {
      // the 7 lamps nearest the camera light the street (3 of them cast shadows, 8 show a cone in the haze), plus the
      // moving car's headlight pool and two headlight beams
      const cp = this.cam(t).p, carZ = -40 + 1.995 + 8 * t;
      e.lights = [...near(st.lamps, cp, 7).map(l => [l[0], l[1], l[2], 18, ...mul(SODIUM, 7)]), ...(st.mover ? [[2.2, 0.8, carZ + 6, 16, ...mul(HEAD, 5)]] : [])];
      e.shadowLights = [0, 1, 2].map(i => [i, 0, -1, 0, 130]);
      e.spots = [...near(st.lamps, cp, 8).map(l => [l[0], l[1] + 0.2, l[2], 0, -1, 0, 0.45, 13, ...mul(SODIUM, 6)]), ...(st.mover ? [-1, 1].map(s => [2.2 + s * 0.55, 0.64, carZ, 0, -0.08, 1, 0.94, 30, ...mul(HEAD, 0.7)]) : [])];
    },
    cam: F.track([[0, [-1.5, 1.6, -34], [1, 2.2, 0], 40], [20, [0.5, 3.2, -14], [4, 3.4, 20], 36]]),
    draw(t, R) {
      R.boxes(st.mesh);
      if (st.parked) { R.vehicles(st.parked, {}); R.vehicles(st.mover, {}); R.points(st.tail, { drift: [0, 0, 8], mirror: 0, mirrorK: 0.45 }); R.points(st.tail, { drift: [0, 0, 8] }); }
      R.points(st.glow, { mirror: 0, mirrorK: 0.45 }); R.points(st.glow);
    },
    say: [[2, 'Later, a street at night.', 'place bl'], [7, 'Light on a wet road sells the night.', 'line bl']],
    print: [[4, 'LAMPS', '13'], [9, 'CARS', '2']],
    sound(S) {
      S.bed('brown', 0, 20, { f: 240, g: 0.16, fi: 2, fo: 2 }); S.bed('pink', 0, 20, { type: 'bandpass', f: 1800, q: 0.5, g: 0.018 });
      S.whoosh(1, 4, { g: 0.05, f1: 900, p0: -0.6, p1: 0.6 }); S.piano(59, 3); S.piano(66, 6, { g: 0.05 }); S.chord(CH.Bm, 8, 12, { g: 0.025, atk: 3, cut: 900 });
    },
  });

  /* 3. A small room at night: irradiance probes and a reflection probe, a desk lamp with a shadow, boxes dropping in,
     then the ending (ledger total, tear, fade, loop) */
  const room = {};
  S.push({
    id: 'room', dur: 18, trans: { mode: 'flash', dur: 2.2, flash: [1, 0.72, 0.42] },
    build() {
      const L = [], paint = hex('#cfc5b4');
      P(L, [0, -0.12, 0], [5, 0.12, 3], hex('#7d5c40'), { m: [1, 0, 0, 2] });                                 // timber floor
      P(L, [0, -0.12, -1.55], [5.2, 2.75, 0.1], paint); P(L, [-2.55, -0.12, 0.05], [0.1, 2.75, 3.2], paint);
      P(L, [1.25, 0.95, -1.49], [1.3, 1.05, 0.03], hex('#0b1220'), { e: [...hex('#2b3f78', 0.55), -1] });      // night window
      P(L, [-0.6, 0.86, -1.1], [2.5, 0.06, 0.75], hex('#6b4b31'));                                             // bench
      for (const x of [-1.8, 0.6]) for (const z of [-1.4, -0.8]) P(L, [x, 0, z], [0.06, 0.86, 0.06], hex('#3a2b1f'));
      P(L, [-1.2, 0.92, -1.15], [0.44, 0.4, 0.42], hex('#c9bfa6'), { m: [4, 0, 0.1], e: [...hex('#3fae7a', 0.9), 2] });   // screen, on at 2 s
      P(L, [0.6, 0.92, -1.15], [0.05, 0.3, 0.05], hex('#2a2a2a')); P(L, [0.6, 1.22, -1.12], [0.2, 0.08, 0.16], hex('#2a2a2a'), { e: [...mul(WARM, 3), -1] });   // desk lamp
      for (let i = 0; i < 6; i++) P(L, [1.2 + (i % 3) * 0.45, 0, 0.6 + Math.floor(i / 3) * 0.5], [0.4, 0.35, 0.4], hex('#a98053'), { m: [3], a: [4 + i * 0.4, 0.5, 0, 2] });   // boxes drop in
      room.mesh = F.boxes(L);
      room.label = F.textTex('START HERE', { family: 'IBM Plex Mono', weight: 600, size: 96 });
    },
    env: { zen: [0, 0, 0], hor: [0.004, 0.004, 0.006], gndSky: [0, 0, 0], sunDir: [0.35, 1, 0.6], sunCol: [0.42, 0.32, 0.22], sky: [0.035, 0.04, 0.06], gnd: [0.02, 0.016, 0.012],
      fog: [0.003, 0.003, 0.005], fogDen: 0.015, fogH: 0, shadow: { c: [0, 1, 0], r: 4 }, shBias: 0.0004, exp: 1.35, bloom: 1, vig: 0.5, dof: 0.7, focY: 0.5, focW: 0.34, aoR: 0.18, key: 0.042, ae: 0.3,
      volDen: 0.05, volG: 0.6, volNoise: 0.4, volSun: 0, volAmb: 0.05, volFar: 10, volPL: 0.2,
      gi: { min: [-2.2, 0.25, -1.25], max: [2.3, 2.4, 1.4], n: [4, 3, 3], t: 12 }, refl: { p: [0, 1.3, 0], min: [-2.5, -0.1, -1.5], max: [2.5, 2.7, 1.5], t: 12 },
      spots: [[0.6, 1.2, -1.12, 0, -1, 0.12, 0.6, 2.4, ...mul(WARM, 2.2)]], shadowLights: [[0, 0, -1, 0.1, 120]],
      lights: [[0.6, 1.16, -1.1, 3.4, ...mul(WARM, 5)], [1.25, 1.4, -1.2, 2.6, 0.12, 0.18, 0.42], [0, 2.4, 0.4, 5, 0.5, 0.4, 0.3]] },
    envAt(t, e) { e.fade = smooth(14, 17.8, t); },
    cam: F.track([[0, [-3.6, 6.4, 5.6], [0, 0, 0], 38], [18, [1.4, 2.6, 3.0], [-0.4, 0.8, -0.8], 34]]),
    draw(t, R) {
      R.boxes(room.mesh);
      R.text(room.label, { p: [0, 0.004, 0.6], rx: -Math.PI / 2, h: F.textH(room.label, 0.3), color: mul(GOLD, 1.4), opacity: smooth(6, 7, t) });
    },
    say: [[2.5, 'And it ends back in a small room.', 'line bl'], [8.5, 'Your Name', 'brand c', 13.5], [10, 'Since 1999', 'place cb', 13.5]],
    print: [[5, 'BOXES', '6'], [10, { total: ['YOUR MOTTO', 'GOES HERE'], thanks: 'THANK YOU' }], [14, { tear: 1 }]],
    sound(S) {
      S.bed('brown', 0, 18, { f: 180, g: 0.08, fi: 2, fo: 3 }); S.hum(2, 14, { f: 100, g: 0.004 }); S.bell(74, 2, { g: 0.03 });
      for (let i = 0; i < 6; i++) S.thud(4.5 + i * 0.4, { f: 90, g: 0.12 });
      S.chord(CH.D, 8, 9, { g: 0.03, atk: 2, cut: 1100 }); S.boom(8.5, { g: 0.2 }); S.bell(81, 8.6, { g: 0.03 });
    },
  });

  return S;
})();
