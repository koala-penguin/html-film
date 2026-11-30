/* EXAMPLE ONLY: the complete scenes.js of "One Light", a film about Fernwick Computers, a FICTIONAL computer
   repair and refurbishing company in an invented island country. The company, its founder, its stores, quotes, every figure,
   and the country itself (its map, towns and regions) are invented for this example (fact sheet format in example-sources.md); any resemblance to a real business is coincidental.
   Borrow recipes, light settings, camera moves and sound ideas from it. Never borrow its facts.
   Search for the scene id to find a recipe.

   Scene id     What it shows and which recipe to borrow
   (shared)     A night main street: facades with lit rooms (m 2), shop windows (m 6), wet asphalt (wet, mirror),
                sodium lamps picked nearest the camera in envAt, 3 spot shadows, haze cones (spots), parked and
                moving cars (vehicles.js, move), power poles and sagging wires (span helper), lit shop signs with
                R.text on both faces, bins, benches, a bus shelter, a phone booth, litter
   street       Night exterior, camera walks the street, one upstairs window lights up at 11.2 s (e on time)
   room         Dim interior diorama: irradiance probes (gi), box reflection probe (refl), desk lamp with a spot
                shadow (shadowLights), floor tape grid as boxes, numbered tiles with R.text
   coast        Sunset coast: coast terrain, FFT ocean (water.js), coastal bush (foliage.js), glowing routes as
                points with pulse, low sun, volumetric clouds
   warehouse    Bright warehouse interior: racks of cartons (m 3), polished floor (m 1 w 3), skylight beams,
                gi + refl, overhead lights, a sign with R.text
   timeline     A giant receipt as a road (m 7 paper), store photos as images standing at each year (R.image),
                night city lights on the horizon
   logistics    Huge warehouse from above: rack aisles, 18 workers in hi-vis walking loops (people speed/path),
                a 12 m2 floor marking for scale
   build        Dark hall of workbenches with LED strips (m 4)
   repair       Macro shot of a repair bench (near: 0.01, shallow dof)
   classroom    Bright classrooms to the horizon: desks and laptops as boxes, physical sky, gi
   nation       Night relief map of the invented country (map.js: W.map(LAND), its land() mesh and lights())
   concert      Town hall concert: 1,300 people (lod 1) with phones and cheering, band on stage (lod 0, glasses on
                the singer), instruments (props.js), coloured beams, spot shadows, beat-synced poses and sound
   trees        Tree planting on rolling hills: GPU grass + meadow terrain + spray spots, 1,000 saplings growing in
                (t0), 70 mature trees, plastic tree guards (props.js), 28 volunteers digging and planting
   home         Back to the first street from above (time: 40 so every light is already on)
   finale       All the store beacons lit over the night map, logo, motto, receipt total and tear
*/
'use strict';
/* The film. Each scene: geometry (build), light (env/envAt), camera (cam), draw,
   on-screen words (say), receipt lines (print) and score (sound).
   In a real film every figure on screen comes from a source listed in SOURCES.md (here they are invented). */
const SCENES = (() => {
  const hex = F.hex, P = W.push, mul = W.mul, mix = W.mix, smooth = F.smooth, ease = F.ease;
  const PENT = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93];
  const CH = {
    D: [50, 57, 62, 66, 69], A: [45, 52, 57, 61, 64], Bm: [47, 54, 59, 62, 66], G: [43, 50, 55, 59, 62],
    Em: [40, 47, 52, 55, 59], Dadd9: [50, 57, 62, 64, 69], Gmaj7: [43, 50, 55, 59, 66], Hi: [62, 69, 74, 78, 81],
  };
  const WARM = hex('#ffad5c'), SODIUM = hex('#ff9338'), TAPE = hex('#ffcc2e'), COOLW = hex('#dfe8ff');
  const near = (lights, cam, n) => lights.map(l => [l, (l[0] - cam[0]) ** 2 + (l[1] - cam[1]) ** 2 + (l[2] - cam[2]) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, n).map(a => a[0]);
  /* Add-on modules (people.js, foliage.js, props.js, vehicles.js, water.js) when loaded; boxes otherwise. */
  const HAS = k => typeof F[k] === 'function';
  const pick = (r, a) => a[(r() * a.length) | 0];
  const SKIN = ['#f3d6c0', '#e8bc9a', '#d6a27c', '#bf855c', '#9a6442', '#6e4630', '#4e3122', '#f0c8a8', '#c99468'].map(c => hex(c));
  const HAIR = ['#0d0b0a', '#0d0b0a', '#1a1310', '#1a1310', '#2c1f17', '#2c1f17', '#47311f', '#6b4a2e', '#94704a', '#b89a70', '#77746f'].map(c => hex(c));
  const TOPS = ['#141518', '#1c2028', '#2a313e', '#3b3836', '#5a1c1d', '#d8d3c9', '#243f68', '#4a4d54', '#6a5736', '#1e392b', '#792e44', '#8b8b8b', '#b5532c', '#e2ddd2'].map(c => hex(c));
  const BOTTOMS = ['#1a2333', '#202329', '#2d3a55', '#3a3a3e', '#4a3b2e', '#2b4a6e', '#5b5547'].map(c => hex(c));
  const SHOES = ['#101010', '#1d1a17', '#3a2a1e', '#d9d6cf', '#5a5148'].map(c => hex(c));
  // one person for F.people (see references/modules.md); o overrides any field
  const folk = (r, p, ry, pose, o = {}) => {
    const outfit = { top: o.top || pick(r, TOPS), bottom: o.bottom || pick(r, BOTTOMS), shoes: o.shoes || pick(r, SHOES), skin: o.skin || pick(r, SKIN), hair: o.hair || pick(r, HAIR),
      hairStyle: o.hairStyle !== undefined ? o.hairStyle : pick(r, [0, 0, 0, 0, 1, 1, 1, 2, 3, 4, 4]), vest: o.vest || 0, sleeves: o.sleeves !== undefined ? o.sleeves : r() < 0.6 ? 1 : 0 };
    if (o.vestColor) outfit.vestColor = o.vestColor;
    const fem = o.fem !== undefined ? o.fem : r() < 0.5 ? 0.8 + r() * 0.2 : r() * 0.15;
    return { p, ry, pose, ph: r(), h: o.h || (fem > 0.5 ? 1.56 + r() * 0.18 : 1.68 + r() * 0.2), outfit, hairStyle: outfit.hairStyle, vest: outfit.vest, sleeves: outfit.sleeves, build: o.build !== undefined ? o.build : r(), fem, glasses: o.glasses || 0 };
  };
  // where a player's guitar hangs: 1.0 m up, 0.15 m in front (local forward is +Z)
  const hip = (p, ry, up = 1.0, fwd = 0.15) => [p[0] - Math.sin(ry) * fwd, p[1] + up, p[2] + Math.cos(ry) * fwd];
  const nightSky = { zen: hex('#02040b'), hor: hex('#0f1729'), gndSky: hex('#030405'), stars: 0.7, clouds: 0.45, cloudCol: hex('#1a2234', 0.5), cloudH: 500 };

  /* ===== shared street (scene 1 and the return in scene 14) ===== */
  const street = (() => {
    const r = F.rng(7), L = [], lamps = [], slots = [];
    P(L, [0, -0.1, -40], [12, 0.1, 280], hex('#17181c'), { m: [1] });
    for (const sx of [-1, 1]) {
      P(L, [sx * 7.55, -0.1, -40], [3, 0.25, 280], hex('#38383d'), { m: [1, 1.2, 0.3] });
      P(L, [sx * 6.05, -0.1, -40], [0.16, 0.27, 280], hex('#55555b'));
    }
    for (let z = 80; z > -180; z -= 9) P(L, [0, 0, z], [0.14, 0.012, 4], hex('#b9b4a6'), { m: [1] });
    const fac = ['#5b4a3e', '#4a4a4f', '#6b5a48', '#3f4650', '#5d5148', '#47423d', '#6a4b3c', '#4d5359'].map(c => hex(c));
    const building = (sx, z0, z1, h, col, lit) => {
      const w = z0 - z1, zc = (z0 + z1) / 2;
      P(L, [sx * 15, 0, zc], [12, h, w - 0.12], col, { m: [2, lit, 3.3, 2.3], e: [1.8, 1.7, 1.6, -1] });
      P(L, [sx * 9.1, h - 0.45, zc], [0.35, 0.45, w - 0.12], mul(col, 0.7));
      P(L, [sx * 7.65, 3.05, zc], [2.9, 0.22, w - 0.2], hex('#26262a'));
      P(L, [sx * 6.35, 0, zc + w / 2 - 0.5], [0.1, 3.05, 0.1], hex('#2c2c30'));
      const shop = r();
      P(L, [sx * 8.97, 0.15, zc], [0.06, 2.55, w - 1.3], hex('#0b0d10'), { m: [6, 6, 0.15, 1], e: shop < 0.3 ? [...mul(shop < 0.14 ? WARM : COOLW, 0.15 + r() * 0.2), -1] : [0, 0, 0, -1] });
      slots.push({ sx, zc, w, h });
    };
    for (const sx of [-1, 1]) {
      const segs = sx === 1 ? [[90, 5], [-5, -190]] : [[90, -190]];
      for (const [a, b] of segs) {
        let z = a;
        while (z > b + 4) { const w = Math.min(7 + r() * 6, z - b); building(sx, z, z - w, r() < 0.25 ? 4.8 : 6.5 + r() * 2.5, fac[(r() * fac.length) | 0], 0.12); z -= w; }
      }
    }
    // the building: the first room, upstairs
    const brick = hex('#6b4636');
    P(L, [15, 0, 0], [12, 7.6, 9.9], brick, { m: [1, 0, 0, 1] });
    P(L, [9.1, 7.15, 0], [0.35, 0.45, 9.9], mul(brick, 0.7));
    P(L, [7.65, 3.05, 0], [2.9, 0.22, 9.8], hex('#26262a'));
    P(L, [8.97, 0.15, 0], [0.06, 2.55, 8.6], hex('#0b0d10'), { m: [6, 6, 0.15, 1] });
    for (const z of [-3, 3]) P(L, [8.97, 4.3, z], [0.06, 1.4, 1.5], hex('#0c0e12'), { m: [6, 4, 0.9, 0] });
    P(L, [8.97, 4.3, 0], [0.06, 1.4, 1.6], hex('#0c0e12'), { m: [6, 4, 0.9, 0], e: [...mul(WARM, 7), 11.2] });
    P(L, [8.93, 4.3, 0], [0.04, 1.4, 0.06], hex('#2a1d16')); P(L, [8.93, 4.97, 0], [0.04, 0.06, 1.6], hex('#2a1d16'));
    P(L, [8.85, 4.22, 0], [0.25, 0.08, 1.8], hex('#3a2a20'));
    for (let z = 60, i = 0; z > -170; z -= 22, i++) {
      const sx = i % 2 ? 1 : -1;
      P(L, [sx * 6.6, 0, z], [0.14, 6.8, 0.14], hex('#2a2b2f'));
      P(L, [sx * 5.95, 6.7, z], [1.45, 0.1, 0.12], hex('#2a2b2f'));
      P(L, [sx * 5.3, 6.55, z], [0.5, 0.14, 0.26], hex('#202022'), { e: [...mul(SODIUM, 9), -1] });
      lamps.push([sx * 5.3, 6.3, z]);
    }
    // street dressing: power poles with sagging lines on the far side, service lines across the street, lit
    // under-veranda shop signs (generic words), bins, benches, a bus shelter, a lit phone booth, parking meters, litter
    const wireC = hex('#121212'), steel = hex('#3a3c40'), signs = [];
    const span = (x0, z0, x1, z1, y0, y1, sag) => {   // one line between two points (along x or along z) as short boxes
      const alongZ = Math.abs(z1 - z0) > Math.abs(x1 - x0), L0 = Math.abs(alongZ ? z1 - z0 : x1 - x0), n = Math.max(4, Math.round(L0 / 1.2), Math.round((Math.abs(y1 - y0) + 2 * sag) / 0.014));
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 1) / n, ya = y0 + (y1 - y0) * u0 - sag * 4 * u0 * (1 - u0), yb = y0 + (y1 - y0) * u1 - sag * 4 * u1 * (1 - u1);
        const um = (u0 + u1) / 2, len = L0 / n + 0.004, th = Math.abs(yb - ya) + 0.013;
        P(L, [x0 + (x1 - x0) * um, Math.min(ya, yb) - 0.0065, z0 + (z1 - z0) * um], alongZ ? [0.013, th, len] : [len, th, 0.013], wireC);
      }
    };
    const PZ = [40, 0, -40, -80, -120], PX = -6.45, PY = 9.75, ARM = [-0.75, -0.28, 0.28, 0.75];
    for (const z of PZ) {
      P(L, [PX, 0.15, z], [0.27, PY - 0.15, 0.27], hex('#6f675c'), { m: [1] });
      P(L, [PX, PY - 0.6, z], [1.75, 0.11, 0.11], hex('#4a4038'));
      for (const dx of ARM) P(L, [PX + dx, PY - 0.49, z], [0.05, 0.11, 0.05], hex('#c9c4b8'), { m: [0, 0.3, 0.06] });
      P(L, [PX + 0.16, 7.1, z], [0.16, 0.12, 0.12], hex('#2f2f2f'));
      span(PX + 0.75, z + 0.35, 8.95, z + 0.35, PY - 0.42, 6.3, 0.45);
    }
    for (let i = 0; i < PZ.length - 1; i++) { for (const dx of ARM) span(PX + dx, PZ[i], PX + dx, PZ[i + 1], PY - 0.42, PY - 0.42, 0.55 + 0.06 * Math.abs(dx)); span(PX + 0.2, PZ[i], PX + 0.2, PZ[i + 1], 7.16, 7.16, 0.38); }
    // under-veranda signs, lit from inside, hung across the veranda so they read along the street
    const WORDS = [['BAKERY', '#b3241c', [2.4, 2.3, 2.1]], ['BOOKS', '#1f3a6b', [2.2, 2.1, 1.8]], ['VIDEO HIRE', '#e8e2cf', [0.02, 0.02, 0.03]], ['TAKEAWAYS', '#d9b21f', [0.03, 0.02, 0.01]], ['SHOE REPAIRS', '#2a5a3a', [2.1, 2.1, 1.9]], ['HAIRDRESSER', '#e9e6dc', [0.25, 0.02, 0.04]]];
    const SIGNZ = [[1, 30.5], [-1, 21], [1, -13], [-1, -24.5], [1, -33.5], [-1, -58]];
    SIGNZ.forEach(([sx, z], i) => {
      const [word, col, ink] = WORDS[i], c = hex(col);
      P(L, [sx * 7.75, 2.42, z], [1.55, 0.44, 0.07], c, { e: [...mul(c, 0.35), -1] });
      P(L, [sx * 7.75, 2.86, z], [0.03, 0.19, 0.03], steel); P(L, [sx * 7.2, 2.86, z], [0.03, 0.19, 0.03], steel);
      for (const f of [-1, 1]) signs.push({ word, ink, p: [sx * 7.75, 2.64, z + f * 0.037], ry: f < 0 ? Math.PI : 0 });
    });
    // bins, benches, the bus shelter, the phone booth, parking meters
    for (const [x, z] of [[6.55, 31], [6.5, -8.5], [-6.55, -25], [-6.6, 13]]) { P(L, [x, 0.15, z], [0.5, 0.82, 0.5], hex('#1f3a2a'), { m: [0, 0.5, 0.04] }); P(L, [x, 0.97, z], [0.54, 0.06, 0.54], hex('#2a4a36')); }
    const bench = (x, z, sx) => {
      for (let k = 0; k < 3; k++) P(L, [x + sx * (k * 0.13 - 0.13), 0.58, z], [0.1, 0.035, 1.8], hex('#6b4a30'), { m: [1, 0, 0, 2] });
      for (let k = 0; k < 2; k++) P(L, [x + sx * 0.25, 0.75 + k * 0.17, z], [0.035, 0.1, 1.8], hex('#6b4a30'), { m: [1, 0, 0, 2] });
      for (const dz of [-0.75, 0.75]) { P(L, [x, 0.15, z + dz], [0.5, 0.43, 0.05], steel); P(L, [x + sx * 0.25, 0.6, z + dz], [0.04, 0.45, 0.05], steel); }
    };
    bench(8.35, -15.5, 1); bench(-8.35, -36, -1);
    { const x = -8.25, z = -53; // bus shelter
      P(L, [x - 0.62, 0.15, z], [0.05, 2.2, 3.6], hex('#0d1012'), { m: [0, 0.05, 0.04] });
      for (const dz of [-1.8, 1.8]) { P(L, [x, 0.15, z + dz], [1.3, 2.2, 0.04], hex('#0d1012'), { m: [0, 0.05, 0.04] }); P(L, [x + 0.62, 0.15, z + dz], [0.06, 2.3, 0.06], steel); P(L, [x - 0.62, 0.15, z + dz], [0.06, 2.3, 0.06], steel); }
      P(L, [x, 2.4, z], [1.5, 0.08, 3.8], hex('#2c2e31'));
      P(L, [x - 0.4, 0.55, z], [0.35, 0.05, 2.6], steel);
      P(L, [x + 0.75, 0.15, z - 2.3], [0.06, 2.5, 0.06], steel); P(L, [x + 0.75, 2.35, z - 2.3], [0.04, 0.38, 0.5], hex('#e6e3d8'), { e: [0.12, 0.12, 0.11, -1] }); }
    { const x = 8.25, z = -31; // phone booth, lit inside
      for (const [dx, dz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) P(L, [x + dx, 0.15, z + dz], [0.07, 2.3, 0.07], hex('#c8c4b8'));
      for (const [dx, dz, sx, sz] of [[0, -0.45, 0.86, 0.02], [0, 0.45, 0.86, 0.02], [-0.45, 0, 0.02, 0.86]]) P(L, [x + dx, 0.45, z + dz], [sx, 1.7, sz], hex('#0e1215'), { m: [0, 0.05, 0.04] });
      P(L, [x, 2.45, z], [1.0, 0.16, 1.0], hex('#d6d2c6'), { e: [1.1, 1.05, 0.9, -1] });
      P(L, [x + 0.38, 1.1, z], [0.08, 0.42, 0.24], hex('#2a2c30')); }
    for (let z = -63; z < 26; z += 6.5) if (Math.abs(z + 6) > 1.5 && Math.abs(z + 50) > 1.5 && Math.abs(z - 38) > 1.5) { P(L, [6.3, 0.15, z], [0.06, 1.05, 0.06], steel); P(L, [6.3, 1.2, z], [0.13, 0.24, 0.1], hex('#4a4c50'), { m: [0, 0.35, 0.3] }); }
    for (let i = 0; i < 18; i++) { const sx = r() < 0.5 ? -1 : 1, x = sx * (6.2 + r() * (r() < 0.5 ? 0.15 : 2.6)), z = -70 + r() * 100; P(L, [x, x * sx < 6.4 ? 0.0 : 0.15, z], [0.08 + r() * 0.1, 0.006, 0.06 + r() * 0.1], mul(hex('#cfc9b8'), 0.5 + r() * 0.5)); }
    const cars = [], KINDS = ['sedan', 'hatch', 'wagon', 'sedan', 'hatch'], PAINT = ['#5a1a1f', '#1e3b2e', '#c9c8c2', '#83878c', '#1d2a4a'];
    for (const [x, z, c] of [[-4.6, 12, '#3b2f2f'], [4.6, -18, '#2d3640'], [-4.6, -30, '#4a4a4a'], [4.6, 24, '#3a3f35'], [-4.6, -62, '#2f2f36']]) {
      if (HAS('vehicles')) { const i = cars.length; cars.push({ p: [x, 0, z], ry: x > 0 ? 0 : Math.PI, kind: KINDS[i], paint: hex(PAINT[i]), lights: { head: 0, tail: i === 1 ? 0.8 : 0 }, wet: 0.8, dirt: 0.2, seed: 11 + i }); continue; }
      P(L, [x, 0.3, z], [1.8, 0.62, 4.3], hex(c), { m: [0, 0.2, 0.05] }); P(L, [x, 0.92, z + 0.25], [1.62, 0.5, 2.3], hex('#07080a'), { m: [0, 0.04, 0.04] }); P(L, [x, 1.4, z + 0.25], [1.56, 0.05, 2.1], hex(c), { m: [0, 0.2, 0.05] });
      for (const dx of [-0.82, 0.82]) for (const dz of [-1.38, 1.42]) P(L, [x + dx, 0, z + dz], [0.24, 0.64, 0.64], hex('#0e0f11'), { m: [0, 0.75] });
      for (const dx of [-0.62, 0.62]) { P(L, [x + dx, 0.72, z - 2.16], [0.34, 0.12, 0.04], hex('#2a0504'), { e: [...hex('#ff2a12', 0.35), -1] }); P(L, [x + dx, 0.66, z + 2.16], [0.3, 0.12, 0.04], hex('#9a9ea4'), { m: [0, 0.1] }); }
    }
    return { L, lamps, slots, cars, signs, signTex: null, mesh: null, glow: null, cones: null, carMesh: null, mover: null, moverGlow: null };
  })();
  // a car driving off down the left lane with its headlights on (scene 1 only): 10 m/s from z = -70 at t = 0
  const MOVER = { x: 2.2, z0: -70, v: 10, half: 1.975 }, HEAD = hex('#ffe2b8');
  const moverZ = t => MOVER.z0 + MOVER.v * t;
  // the shop signs' lettering (textures made in build, once the fonts are in)
  const drawSigns = R => { if (street.signTex) street.signs.forEach((g, i) => R.text(street.signTex[i], { p: g.p, ry: g.ry, h: F.textH(street.signTex[i], 0.2), color: g.ink })); };
  const streetEnv = { ...nightSky, hor: hex('#2b2131'), stars: 0.2, cloudCol: hex('#3a2c33', 0.6), sunDir: [-0.3, 0.6, -0.7], sunCol: [0.03, 0.04, 0.07], sky: [0.012, 0.016, 0.03], gnd: [0.008, 0.008, 0.01], fog: hex('#1d1722'), fogDen: 0.012, fogH: 0.03, exp: 1.45, bloom: 1.2, thr: 1, vig: 0.55, grain: 0.05, wet: 0.85, aoR: 0.7, streak: 0.4, key: 0.026, ae: 0.45,
    atmo: 1, night: 1, mie: 1.5, skyK: 0.5, fogSky: 0.45, moon: 2.8, stars: 0.22, city: mul(SODIUM, 0.03), cityDir: [1, -0.6], cloudCov: 0.34, cloudBase: 1.2, cloudTop: 2.7, cloudSh: 0, cloudSteps: 40,
    volDen: 0.008, volH: 0.1, volG: 0.6, volNoise: 0.6, volSun: 0, volAmb: 0.6, volFar: 70, volPL: 0.15,
    gi: { min: [-8.5, 0.4, -70], max: [8.5, 7, 30], n: [4, 2, 12], t: 22 }, refl: { p: [0, 2.2, -20], min: [-9, -0.2, -190], max: [9, 12, 90], t: 22 }, mirror: 0 };
  const streetLights = (cam, winOn) => [...near(street.lamps, cam, 6).map(l => [l[0], l[1], l[2], 18, ...mul(SODIUM, 7)]), [8.4, 4.4, 0, 12, ...mul(WARM, 6 * winOn)]];
  // the sodium lamps shine down: cones in the rain mist, and the 3 nearest cast shadows
  const LAMPSH = [0, 1, 2].map(i => [i, 0, -1, 0, 130]);
  const streetSpots = cam => near(street.lamps, cam, 8).map(l => [l[0], l[1] + 0.2, l[2], 0, -1, 0, 0.45, 13, ...mul(SODIUM, 6)]);

  /* ===== nation lights (scene 10 and the finale) ===== */
  const nation = { lights: null, coast: null, first: null };

  const S = [];

  /* 1. Old Quay, 1991 */
  S.push({
    id: 'street', dur: 26, trans: null,
    build() {
      street.mesh = F.boxes(street.L);
      street.signTex = street.signs.map(g => F.textTex(g.word, { size: 96, weight: 700, letter: 4 }));
      if (street.cars.length) street.carMesh = F.vehicles(street.cars);
      if (HAS('vehicles')) {
        const { x, z0, half } = MOVER;
        street.mover = F.vehicles([{ p: [x, 0, z0], ry: 0, kind: 'hatch', paint: hex('#8c9198'), lights: { head: 1, tail: 0.8 }, wet: 0.8, dirt: 0.1, seed: 31, move: [MOVER.v, 0] }]);
        street.moverGlow = F.points([-1, 1].map(s => ({ p: [x + s * 0.58, 0.78, z0 - half - 0.02], c: mul(hex('#ff1e0c'), 1.1), s: 0.22 })));   // tail lights (it drives away from the camera)
      }
      street.glow = F.points([...street.lamps.map(p => ({ p: [p[0], p[1] + 0.15, p[2]], c: mul(SODIUM, 3), s: 0.45 })), { p: [8.8, 4.95, 0], c: mul(WARM, 1.2), s: 1.4, t: 11.2 }]);
      street.cones = F.beams(street.lamps.map(l => ({ a: [l[0], 6.45, l[2]], b: [l[0], 0, l[2]], w: [0.22, 3.4], c: mul(SODIUM, 0.05) })));
    },
    env: streetEnv,
    envAt(t, e) {
      const cp = this.cam(t).p; e.lights = streetLights(cp, smooth(11.2, 11.6, t)); e.spots = streetSpots(cp); e.shadowLights = LAMPSH; e.fade = 1 - smooth(0, 3, t);
      if (street.mover) {
        // the moving car: its headlight pool on the wet road, and two beams in the rain mist
        const z = moverZ(t) + MOVER.half;
        e.lights = [...e.lights.slice(0, 7), [MOVER.x, 0.8, z + 6, 16, ...mul(HEAD, 5)]];
        e.spots = [...e.spots, ...[-1, 1].map(s => [MOVER.x + s * 0.55, 0.64, z, 0, -0.08, 1, 0.94, 30, ...mul(HEAD, 0.7)])];
      }
    },
    cam: F.track([[0, [-2.5, 1.6, -44], [1, 2.6, 0], 40], [10, [-1.2, 2.2, -27], [4, 3.8, 0], 38], [18, [1.4, 3.3, -15], [8, 4.6, 0], 34], [26, [4.6, 4.5, -5.5], [9, 4.4, 0], 30]]),
    draw(t, R) {
      R.boxes(street.mesh); if (street.carMesh) R.vehicles(street.carMesh, {}); if (street.mover) R.vehicles(street.mover, {});
      R.points(street.glow, { mirror: 0, mirrorK: 0.45 }); R.points(street.glow); drawSigns(R);
      if (street.moverGlow) { const d = [0, 0, MOVER.v]; R.points(street.moverGlow, { drift: d, mirror: 0, mirrorK: 0.45 }); R.points(street.moverGlow, { drift: d }); }
    },
    say: [[2, 'Port Calder, 1991.', 'place bl'], [6.5, 'A main street in Old Quay.', 'line bl'], [11.4, 'Upstairs, a light comes on.', 'line bl'], [17, 'Twelve square metres.', 'big c']],
    print: [],
    sound(S) {
      S.bed('brown', 0, 26, { f: 240, g: 0.16, fi: 3, fo: 3 }); S.bed('pink', 0, 26, { type: 'bandpass', f: 1800, q: 0.5, g: 0.018 });
      S.whoosh(4, 3.5, { g: 0.05, f1: 900, p0: -0.9, p1: 0.9 }); S.whoosh(13, 4, { g: 0.04, f1: 800, p0: 0.9, p1: -0.9 });
      S.piano(59, 2.2); S.piano(66, 4.6, { g: 0.05 }); S.piano(64, 7.4, { g: 0.05 }); S.piano(62, 9.6, { g: 0.05 });
      S.click(11.25, { f: 900, g: 0.03, pan: 0.4 }); S.hum(11.3, 14, { f: 100, g: 0.004, pan: 0.4 });
      S.chord(CH.Dadd9, 11.2, 15, { g: 0.03, atk: 4, cut: 900 });
      S.boom(17, { g: 0.25 }); S.bell(74, 17.1, { g: 0.04 }); S.bell(81, 17.5, { g: 0.03 });
    },
  });

  /* 2. The room */
  const room = { L: [], nums: [] };
  S.push({
    id: 'room', dur: 30, trans: { mode: 'flash', dur: 2.4, flash: [1, 0.72, 0.42] },
    build() {
      const L = room.L, r = F.rng(3), wood = hex('#7d5c40'), paint = hex('#cfc5b4'), beige = hex('#c9bfa6');
      P(L, [-0.5, -0.12, 0], [4, 0.12, 3], wood, { m: [1, 0, 0, 2] });
      P(L, [-0.5, -0.12, -1.55], [4.2, 2.75, 0.1], paint); P(L, [-2.55, -0.12, 0.05], [0.1, 2.75, 3.2], paint);
      P(L, [0.75, 0.95, -1.49], [1.3, 1.05, 0.03], hex('#0b1220'), { e: [...hex('#2b3f78', 0.55), -1] });
      P(L, [0.75, 0.92, -1.47], [1.42, 0.05, 0.06], hex('#e9e3d6')); P(L, [0.75, 2.0, -1.47], [1.42, 0.05, 0.06], hex('#e9e3d6'));
      P(L, [0.75, 0.95, -1.465], [0.04, 1.05, 0.04], hex('#e9e3d6'));
      // bench
      P(L, [-0.6, 0.86, -1.1], [2.5, 0.06, 0.75], hex('#6b4b31'));
      for (const [x, z] of [[-1.8, -1.4], [0.6, -1.4], [-1.8, -0.8], [0.6, -0.8]]) P(L, [x, 0, z], [0.06, 0.86, 0.06], hex('#3a2b1f'));
      P(L, [-1.25, 0.92, -1.18], [0.44, 0.4, 0.42], beige, { m: [4, 0, 0.1], e: [...hex('#3fae7a', 0.9), -1] });
      P(L, [-1.25, 0.92, -0.86], [0.46, 0.03, 0.15], beige);
      P(L, [-0.25, 0.92, -1.15], [0.21, 0.44, 0.46], beige);
      P(L, [0.12, 0.92, -0.98], [0.02, 0.42, 0.44], beige, { a: [0, 0, 0.35, 0] });
      P(L, [0.42, 0.925, -1.18], [0.3, 0.012, 0.25], hex('#1e5a36'));
      for (let i = 0; i < 6; i++) P(L, [0.33 + r() * 0.18, 0.937, -1.26 + r() * 0.16], [0.04, 0.01, 0.03], hex('#151515'));
      P(L, [-0.6, 0.92, -0.92], [0.2, 0.08, 0.22], hex('#8c2b25'));
      P(L, [0.72, 0.92, -1.28], [0.13, 0.02, 0.13], hex('#202020')); P(L, [0.72, 0.94, -1.28], [0.02, 0.48, 0.02], hex('#202020'));
      P(L, [0.6, 1.37, -1.16], [0.15, 0.08, 0.15], hex('#1e1e1e'));
      P(L, [0.6, 1.355, -1.16], [0.1, 0.02, 0.1], hex('#000'), { e: [...mul(WARM, 9), -1] });
      // chair
      P(L, [-0.65, 0.45, -0.45], [0.46, 0.05, 0.44], hex('#2c2f36')); P(L, [-0.65, 0.5, -0.22], [0.46, 0.5, 0.05], hex('#2c2f36'));
      P(L, [-0.65, 0, -0.45], [0.06, 0.45, 0.06], hex('#1a1a1a'));
      // shelf + parts boxes
      for (const y of [1.25, 1.75]) {
        P(L, [-2.32, y, -0.2], [0.36, 0.03, 1.7], hex('#6b4b31'));
        let z = -0.95; while (z < 0.5) { const w = 0.18 + r() * 0.22; P(L, [-2.32, y + 0.03, z + w / 2], [0.3, 0.12 + r() * 0.2, w - 0.02], hex('#a87c4f'), { m: [3] }); z += w; }
      }
      // stacked stock in the corner
      let k = 0;
      for (const [x, z] of [[0.95, 0.95], [1.2, 0.45], [0.7, 0.4]]) { let y = 0; for (let j = 0; j < 2 + ((r() * 2) | 0); j++) { const s = 0.38 + r() * 0.2; P(L, [x + (r() - 0.5) * 0.06, y, z], [s, s * 0.8, s], hex('#a98053'), { m: [3], a: [0, 0, r() * 0.3, 0] }); y += s * 0.8; k++; } }
      // tape grid: 12 squares of one square metre
      for (let i = 0; i <= 4; i++) P(L, [-2.5 + i, 0.001, 0], [0.035, 0.005, 3.0], TAPE, { e: [...mul(TAPE, 0.35), -1], a: [2.6 + i * 0.12, 0.8, 0, 3] });
      for (let j = 0; j <= 3; j++) P(L, [-0.5, 0.001, -1.5 + j], [4.0, 0.005, 0.035], TAPE, { e: [...mul(TAPE, 0.35), -1], a: [2.6 + j * 0.15, 0.8, 0, 3] });
      room.mesh = F.boxes(L);
      for (let i = 0; i < 12; i++) room.nums.push(F.textTex(String(i + 1), { family: 'IBM Plex Mono', weight: 600, size: 96 }));
      room.glow = F.points([{ p: [0.6, 1.33, -1.16], c: mul(WARM, 2), s: 0.35 }, { p: [-1.25, 1.12, -0.95], c: hex('#3fae7a', 0.5), s: 0.4 }]);
      room.motes = F.points(Array.from({ length: 160 }, () => ({ p: [0.1 + r() * 1.2, 0.95 + r() * 0.6, -1.4 + r() * 0.7], c: mul(WARM, 0.25), s: 0.006, ph: r() * 6 })));
    },
    env: { zen: [0, 0, 0], hor: [0.004, 0.004, 0.006], gndSky: [0, 0, 0], sunDir: [0.35, 1, 0.6], sunCol: [0.42, 0.32, 0.22], sky: [0.035, 0.04, 0.06], gnd: [0.02, 0.016, 0.012], fog: [0.003, 0.003, 0.005], fogDen: 0.015, fogH: 0, shadow: { c: [0, 1, 0], r: 4 }, shBias: 0.0004, exp: 1.35, bloom: 1, vig: 0.5, dof: 0.85, focY: 0.5, focW: 0.32, aoR: 0.18, key: 0.042, ae: 0.3,
      volDen: 0.05, volG: 0.6, volNoise: 0.4, volSun: 0, volAmb: 0.05, volFar: 10, volPL: 0.2, gi: { min: [-2.2, 0.25, -1.25], max: [1.3, 2.4, 1.4], n: [4, 3, 3], t: 26 }, refl: { p: [-0.5, 1.3, 0], min: [-2.5, -0.1, -1.5], max: [1.5, 2.7, 1.5], t: 26 }, spots: [[0.6, 1.33, -1.16, 0, -1, 0.12, 0.6, 2.4, ...mul(WARM, 2.2)]],
      shadowLights: [[0, 0, -1, 0.1, 120]], lights: [[0.6, 1.25, -1.1, 3.4, ...mul(WARM, 5)], [0.75, 1.4, -1.2, 2.6, 0.12, 0.18, 0.42], [-1.25, 1.1, -0.8, 1.2, 0.06, 0.25, 0.14], [0, 2.4, 0.4, 5, 0.5, 0.4, 0.3]] },
    envAt(t, e) { e.dof = 0.85 - smooth(16, 28, t) * 0.4; },
    cam: F.track([[0, [-3.6, 6.4, 5.6], [0, 0, 0], 38], [10, [-1.0, 5.2, 5.0], [0, 0.2, -0.2], 36], [19, [1.7, 3.5, 3.8], [-0.2, 0.6, -0.6], 34], [30, [1.35, 1.85, 1.45], [-0.45, 0.98, -1.05], 32]]),
    draw(t, R) {
      R.boxes(room.mesh);
      for (let i = 0; i < 12; i++) {
        const x = -2.5 + (i % 4) + 0.5, z = -1.5 + Math.floor(i / 4) + 0.5, a = smooth(4 + i * 0.4, 4.5 + i * 0.4, t);
        R.text(room.nums[i], { p: [x, 0.004, z], rx: -Math.PI / 2, h: 0.42, color: mul(TAPE, 1.4), opacity: a });
      }
      R.points(room.glow); R.points(room.motes, { twinkle: 1 });
    },
    say: [[2.2, 'Fernwick began here.', 'line bl'], [10.6, 'Mara Quinn had spent five years fixing radios on fishing boats.', 'line bl'], [16, 'Back on shore, there was no radio work.', 'line bl'], [20.4, 'So she started her own business, with $12,000 of savings.', 'line bl'], [25, '“I fixed what people brought in, and I listened.”|Mara Quinn, founder', 'quote bl']],
    print: [[0.8, { logo: 'logoInk', head: ['THE STORY SO FAR', 'JOB TICKET No. 1991'] }], [4, 'PORT CALDER', '1991'], [10, 'FLOOR AREA', '12 m²'], [21, 'START-UP SAVINGS', '$12,000'], [25.6, 'FOUNDER', 'MARA QUINN']],
    sound(S) {
      S.bed('brown', 0, 30, { f: 150, g: 0.07 }); S.hum(0, 30, { f: 120, g: 0.003 });
      for (let i = 0; i < 12; i++) S.bell(PENT[i % PENT.length], 4 + i * 0.4, { g: 0.032, dec: 1.6 });
      S.chord(CH.G, 0, 9, { g: 0.024 }); S.chord(CH.D, 8, 9, { g: 0.026 }); S.chord(CH.A, 16, 8, { g: 0.026 }); S.chord(CH.Bm, 23, 8, { g: 0.026 });
      S.piano(74, 25.2, { g: 0.04 }); S.piano(71, 26, { g: 0.035 }); S.piano(69, 26.8, { g: 0.035 });
    },
  });

  /* 3. The parts exchange, 1994 */
  // coast: land to the west (negative x) rising gently inland, sea level y = 0, a wavy shoreline with bays
  const gb = {}, GBT = { amp: 3.2, freq: 0.03, tilt: [-0.13, 0], off: -4.6 };
  const gbH = (x, z) => F.H(x, z, GBT);
  S.push({
    id: 'coast', dur: 30, trans: { mode: 'dissolve', dur: 2.6, flash: [1, 0.6, 0.25] },
    build() {
      const r = F.rng(11), L = [];
      const city = [], shops = [];
      // town lights only on land
      for (let i = 0; i < 1400 && city.length < 700; i++) { const x = -130 + r() * 95, z = -90 + r() * 180, y = gbH(x, z); if (y > 0.6) city.push({ p: [x, y + 0.2, z], c: mul(WARM, 0.35 + r() * 0.5), s: 0.18 + r() * 0.2, ph: r() * 6 }); }
      // the hub: just off the shore at z = 0
      let cx = -70; while (cx < 20 && gbH(cx, 0) > 0) cx += 0.5;
      const M = [cx + 6, 1.6, 0];
      for (let i = 0; i < 200 && shops.length < 14; i++) { const x = -80 + r() * 44, z = -36 + r() * 72, y = gbH(x, z); if (y > 1.2) shops.push([x, y, z]); }
      shops.sort((a, b) => Math.hypot(a[0] - M[0], a[2] - M[2]) - Math.hypot(b[0] - M[0], b[2] - M[2]));
      const out = [], back = [];
      const FAR = [700, 1.6, -420];
      const trunk = W.curve(M, [200, 1.6, -60], FAR, 0.8);
      trunk.pts.forEach(q => { const k = Math.exp(-q.d / 380); out.push({ p: q.p, c: mul(hex('#ffd9a0'), 4.5 * k + 0.2), s: 0.35 + q.d * 0.004, t: 12.6 + q.u * 4, ph: q.d }); back.push({ p: q.p, c: mul(hex('#9fd4ff'), 0.4 * k), s: 0.5 + q.d * 0.004, t: 19.4, ph: trunk.len - q.d }); });
      shops.forEach((s, i) => {
        const st = 3 + i * 0.65;
        P(L, [s[0], s[1] - 0.3, s[2]], [1.3, 1.3, 1.3], hex('#141414'), { e: [...mul(WARM, 1.2), st - 0.4] });
        city.push({ p: [s[0], s[1] + 1.3, s[2]], c: mul(WARM, 5), s: 0.9, t: st - 0.4 });
        const mid = [(s[0] + M[0]) / 2 + (r() - 0.5) * 10, 1, (s[2] + M[2]) / 2 + (r() - 0.5) * 10];
        const cv = W.curve(s, mid, M, 0.45);
        cv.pts.forEach(q => { q.p = [q.p[0], Math.max(gbH(q.p[0], q.p[2]), 0) + 0.9, q.p[2]]; });
        cv.pts.forEach(q => { out.push({ p: q.p, c: mul(SODIUM, 2.2), s: 0.28, t: st + q.u * 1.3, ph: q.d }); back.push({ p: q.p, c: mul(hex('#9fd4ff'), 0.35), s: 0.32, t: 19.4, ph: trunk.len + (cv.len - q.d) }); });
      });
      gb.mesh = F.boxes(L); gb.city = F.points(city); gb.out = F.points(out); gb.back = F.points(back);
      gb.sea = F.ocean ? F.ocean({ y: 0, radius: 2500 }) : null;
      if (HAS('foliage')) {
        // coastal bush: spreading trees along the shore, strap plants and shrubs on the slopes behind
        const bush = [];
        for (let i = 0; i < 4000 && bush.length < 420; i++) {
          const x = -95 + r() * 75, z = -110 + r() * 220, y = gbH(x, z);
          if (y < 0.5 || y > 9) continue;
          const near = y < 3.2, kind = near ? (r() < 0.55 ? 'tree' : 'strap') : r() < 0.5 ? 'shrub' : r() < 0.5 ? 'strap' : 'tuft';
          bush.push({ p: [x, y - 0.1, z], kind, h: kind === 'tree' ? 6 + r() * 6 : kind === 'tuft' ? 3 + r() * 3 : 1 + r() * 1.4, ry: r() * 6.28, seed: 300 + i });
        }
        gb.bush = F.foliage(bush, { variants: 6 });
      }
    },
    env: { zen: hex('#08112a'), hor: hex('#a8593a'), gndSky: hex('#06080c'), sunDir: [0.85, 0.035, -0.5], sunCol: mul(hex('#ff9a5a'), 1.6), sunSize: 0.0009, glow: 1.4, stars: 0.25, clouds: 0.5, cloudCol: hex('#3b2a33', 0.8), cloudH: 900, ocean: 1, water: hex('#02060c'),
      sky: [0.04, 0.045, 0.08], gnd: [0.015, 0.015, 0.02], fog: hex('#3a2630'), fogDen: 0.0014, fogH: 0.01, exp: 0.32, bloom: 1.2, thr: 0.9, vig: 0.45, rays: 0.25, aoR: 2, key: 0.09, ae: 0.5, sat: 1.12, vib: 0.3, tone: 0.25,
      atmo: 1, mie: 1.0, fogSky: 0.4, sunScale: 2.2, mirror: 0, cloudCov: 0.42, cloudBase: 1.6, cloudTop: 3.6, cloudType: 0.8, cloudSh: 0 },
    cam: F.track([[0, [-96, 38, 56], [-40, 0, -5], 42], [12, [-80, 30, 40], [-25, 0, -8], 42], [22, [-62, 26, 34], [10, 0, -30], 44], [30, [-50, 22, 28], [40, 0, -45], 44]]),
    draw(t, R) {
      R.terrain({ o: [-280, -300], s: [420, 600], ...GBT, coast: 1, colA: hex('#1c2414'), colB: hex('#2a2c1a') });
      R.boxes(gb.mesh);
      if (gb.bush) R.foliage(gb.bush, { wind: 0.5 });
      if (gb.sea) R.ocean(gb.sea, { amp: 0.7, chop: 0.75, wind: [-0.85, 0.35], swell: 0.5, foam: 0.35, shore: 1, glitter: 1.2 });
      R.points(gb.city, { twinkle: 0.4 });
      R.points(gb.out, { pulse: smooth(15, 17, t) * 0.8, pulseDir: 0.22 });
      if (t > 19) R.points(gb.back, { pulse: 10, pulseDir: 0.3, fade: smooth(19.4, 20.5, t) });
    },
    say: [[2, 'Spare parts took months to arrive.', 'line bl'], [6.5, 'So Mara asked every repair bench in town what it had spare.', 'line bl'], [12, 'Their spares came to her. Her fixed machines went back out.', 'line bl'], [19, '1994. The parts exchange.', 'big l'], [24.5, 'Nothing useful was thrown away.', 'line bl']],
    print: [[19.3, 'PARTS EXCHANGE', '1994'], [24.8, 'THROWN AWAY', 'NOTHING']],
    sound(S) {
      S.bed('pink', 0, 30, { f: 520, lfo: 0.09, lfoAmt: 320, g: 0.08, fi: 3, fo: 3, wet: 0.3 }); S.bed('brown', 0, 30, { f: 120, g: 0.1 });
      S.chord(CH.Bm, 0, 8, { g: 0.026 }); S.chord(CH.G, 7.5, 8, { g: 0.026 }); S.chord(CH.D, 15, 8, { g: 0.03, cut: 1500 }); S.chord(CH.A, 22.5, 8, { g: 0.03, cut: 1500 });
      for (let i = 0; i < 14; i++) S.bell(PENT[(i + 2) % PENT.length], 3 + i * 0.65, { g: 0.028, dec: 2 });
      S.whoosh(12.4, 4.2, { g: 0.1, f0: 200, f1: 1800, f2: 300, p0: -0.7, p1: 0.7 });
      S.boom(19, { g: 0.35 }); S.bell(74, 19.05); S.bell(78, 19.1); S.bell(81, 19.2);
      for (let k = 0; k < 10; k++) S.bell(PENT[k % 6] + 12, 20 + k * 0.45, { g: 0.016, dec: 1.2 });
    },
  });

  /* 4. The first warehouse, Harbourside */
  const pen = {};
  S.push({
    id: 'warehouse', dur: 24, trans: { mode: 'feed', dur: 1.8 },
    build() {
      const r = F.rng(21), L = [], wall = hex('#b9b2a4'), blue = hex('#2a5caa'), orange = hex('#e0702a');
      P(L, [0, -0.1, -10], [24, 0.1, 42], hex('#8f8a80'), { m: [1, 2, 0.35, 3] });
      const wins = [-26, -21, -16, -11, -6, -1];
      P(L, [-12.1, 0, -10], [0.3, 4.2, 40], wall); P(L, [-12.1, 6.2, -10], [0.3, 1.8, 40], wall);
      let z = -30; for (const wz of wins) { P(L, [-12.1, 4.2, (z + wz - 1.3) / 2], [0.3, 2.0, wz - 1.3 - z], wall); z = wz + 1.3; }
      P(L, [-12.1, 4.2, (z + 10) / 2], [0.3, 2.0, 10 - z], wall);
      P(L, [12.1, 0, -10], [0.3, 8, 40], wall); P(L, [0, 0, -30.1], [24.5, 8, 0.3], wall);
      P(L, [0, 8, -10], [24.6, 0.3, 40.6], hex('#6d6a64'));
      for (const rx of [-6, -1.5, 3, 7.5]) {
        for (let k = 0; k <= 8; k++) for (const dx of [-0.5, 0.5]) P(L, [rx + dx, 0, -28 + k * 2.75], [0.09, 5.4, 0.09], blue);
        for (const y of [1.6, 3.2, 4.8]) { for (const dx of [-0.5, 0.5]) P(L, [rx + dx, y - 0.12, -17], [0.08, 0.12, 22], orange); P(L, [rx, y, -17], [1.0, 0.04, 22], hex('#77787c')); }
        for (const y of [0.0, 1.64, 3.24, 4.84]) for (let k = 0; k < 8; k++) {
          let zz = -28 + k * 2.75 + 0.15;
          while (zz < -28 + (k + 1) * 2.75 - 0.5) { const w = 0.4 + r() * 0.55, h = 0.3 + r() * 0.75; if (r() < 0.85) P(L, [rx + (r() - 0.5) * 0.1, y + 0.01, zz + w / 2], [0.7 + r() * 0.2, Math.min(h, 1.4), w - 0.05], mix(hex('#b0874f'), hex('#8c6a40'), r()), { m: [3], a: [1 + r() * 13, 0.5, (r() - 0.5) * 0.15, 2] }); zz += w; }
        }
      }
      P(L, [0, 0, 5], [6, 1.05, 0.9], hex('#d9d6cf')); P(L, [0, 1.05, 5], [6.2, 0.05, 1.0], hex('#2a2a2a'));
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { P(L, [sx * 8.5, 0, 2 + k * 2.2], [1.2, 1.6, 1.8], hex('#e7e4dd')); for (let j = 0; j < 5; j++) P(L, [sx * 8.5 + (r() - 0.5) * 0.6, 1.6, 1.3 + k * 2.2 + j * 0.33], [0.25, 0.2 + r() * 0.2, 0.25], mix(hex('#2b6cb0'), hex('#d24b2a'), r())); }
      P(L, [0, 5.0, 1.5], [8, 1.6, 0.12], hex('#13233f'));
      for (const x of [-3.75, 0.75, 5.25, 9.75]) for (let zz = 4; zz > -30; zz -= 6) P(L, [x, 7.72, zz], [0.4, 0.06, 3], hex('#ddd'), { e: [...mul(COOLW, 2.5), -1] });
      pen.mesh = F.boxes(L);
      pen.t1 = F.textTex('FERNWICK COMPUTERS', { size: 140, weight: 700, letter: 6 });
      pen.t2 = F.textTex('HARBOURSIDE · PORT CALDER', { size: 90, weight: 500, letter: 10 });
      const sd = F.V.norm([-0.7, 0.6, 0.25]);
      pen.beams = F.beams(wins.map(wz => ({ a: [-12, 5.2, wz], b: [-12 + -sd[0] * 14, 5.2 - sd[1] * 14, wz - sd[2] * 14], w: [0.9, 2.2], c: mul(hex('#ffdcab'), 0.32) })));
      pen.motes = F.points(Array.from({ length: 500 }, () => ({ p: [-11 + r() * 9, 0.4 + r() * 5.5, -29 + r() * 29], c: mul(hex('#ffe2b8'), 0.5), s: 0.018, ph: r() * 6 })));
    },
    env: { zen: hex('#6f9fd8'), hor: hex('#e9eef3'), gndSky: hex('#cfc8b8'), sunDir: [-0.7, 0.6, 0.25], sunCol: [3.4, 2.9, 2.2], sky: [0.2, 0.2, 0.2], gnd: [0.1, 0.09, 0.08], fog: hex('#3b3631'), fogDen: 0.004, fogH: 0,
      shadow: { n: 3, far: 55, ext: 20 }, exp: 1.05, bloom: 0.8, vig: 0.4, dof: 0.55, focY: 0.52, focW: 0.35, envK: 0.35, aoR: 0.6, key: 0.106, ae: 0.6, atmo: 1, fogSky: 0.25, cloudCov: 0.3, cloudSh: 0,
      volDen: 0.08, volG: 0.6, volNoise: 0.5, volSun: 1, volAmb: 0.05, volFar: 45, volPL: 0.05, gi: { min: [-11, 0.6, -29], max: [11, 7.4, 8], n: [6, 3, 9], t: 12 }, refl: { p: [0, 2.5, -10], min: [-12, -0.1, -30], max: [12, 8, 10], t: 12 },
      lights: [[0.75, 7, -2, 12, 3, 2.9, 2.7], [0.75, 7, -12, 12, 3, 2.9, 2.7], [5.25, 7, -2, 12, 3, 2.9, 2.7], [5.25, 7, -12, 12, 3, 2.9, 2.7], [-3.75, 7, -6, 12, 3, 2.9, 2.7], [0.75, 7, -22, 12, 3, 2.9, 2.7], [5.25, 7, -22, 12, 3, 2.9, 2.7], [0, 6, 6, 12, 3, 2.9, 2.7]] },
    cam: F.track([[0, [0.3, 2.3, 13], [0, 3.4, -10], 50], [11, [1.4, 2.0, 4.2], [1, 2.4, -20], 46], [24, [2.0, 2.4, -6], [-2, 1.8, -28], 44]]),
    draw(t, R) {
      R.boxes(pen.mesh);
      R.text(pen.t1, { p: [0, 6.0, 1.57], h: F.textH(pen.t1, 0.55), color: [2.2, 2.2, 2.2] });
      R.text(pen.t2, { p: [0, 5.42, 1.57], h: F.textH(pen.t2, 0.26), color: mul(TAPE, 1.6) });
      R.points(pen.motes, { twinkle: 1, drift: [0.03, -0.01, 0] });
    },
    say: [[2, '1996: a bigger place, in Harbourside.', 'line bl'], [8.5, 'Shop in front. Warehouse behind.', 'line bl'], [15, 'Fernwick’s first head office.', 'line bl']],
    print: [[15.3, 'HEAD OFFICE No. 1', 'HARBOURSIDE']],
    sound(S) {
      S.bed('brown', 0, 24, { f: 200, g: 0.08 }); S.bed('pink', 0, 24, { type: 'highpass', f: 3000, g: 0.006 });
      for (let i = 0; i < 22; i++) S.thud(1 + (i / 22) * 13 + Math.random() * 0.4, { g: 0.05 + Math.random() * 0.04 });
      S.chord(CH.D, 0, 8, { g: 0.026 }); S.chord(CH.G, 7.5, 8, { g: 0.026 }); S.chord(CH.A, 15, 9, { g: 0.028 });
      [74, 76, 78, 81, 78, 76].forEach((m, i) => S.piano(m, 15.3 + i * 0.42, { g: 0.035 }));
    },
  });

  /* 5. Every store, on the receipt road. Years: the year each store opened (in a real film: sources and method
     in SOURCES.md). Photos: today's store, from photos the client supplied (F.img.photos, packed by make-assets.py). */
  const STORES = [
    { key: null, name: 'Old Quay', place: 'Where it began', year: 1991, x: -3, z: 28.4, w: 120 },
    { key: 'harbourside', name: 'Harbourside', place: 'Port Calder', year: 1996, x: -0.8, z: 28.9, w: 120 },
    { key: 'wrenlow', name: 'Wrenlow', place: 'The Plains', year: 2000, x: -15, z: 22, w: 30 },
    { key: 'pellow-bay', name: 'Pellow Bay', place: 'The East Coast', year: 2003, x: 31, z: 25.5, w: 15 },
    { key: 'marlstone', name: 'Marlstone', place: 'The South', year: 2005, x: -24, z: 45, w: 110 },
    { key: 'calder-hill', name: 'Calder Hill', place: 'Port Calder', year: 2007, x: -5.4, z: 27.2, w: 120 },
    { key: 'kestrel-point', name: 'Kestrel Point', place: 'The North', year: 2009, x: 9, z: -33, w: 200 },
    { key: 'tavisbrook', name: 'Tavisbrook', place: 'The West', year: 2011, x: -28, z: -8, w: 40 },
    { key: 'gullhaven', name: 'Gullhaven', place: 'Gull Bay', year: 2013, x: 29.5, z: -2, w: 130 },
    { key: 'osterby', name: 'Osterby', place: 'The West Coast', year: 2014, x: -41, z: 24, w: 50 },
    { key: 'carrowmede', name: 'Carrowmede', place: 'The North', year: 2016, x: -14, z: -17, w: 160 },
    { key: 'ravensey', name: 'Ravensey', place: 'Gull Bay', year: 2017, x: 38, z: 9, w: 90 },
    { key: 'brindle-harbour', name: 'Brindle Harbour', place: 'The North', year: 2018, x: 27, z: -28.5, w: 900 },
    { key: 'lowmarsh', name: 'Lowmarsh', place: 'The Far South', year: 2019, x: -28, z: 50, w: 50 },
    { key: 'ambry-falls', name: 'Ambry Falls', place: 'The Uplands', year: 2020, x: 5, z: 2, w: 55 },
    { key: 'ardle', name: 'Ardle', place: 'The Capes', year: 2021, x: -29, z: -48, w: 35 },
    { key: 'highfold', name: 'Highfold', place: 'The Mountains', year: 2023, x: -18, z: 9, w: 20 },
    { key: 'easthithe', name: 'Easthithe', place: 'East Cape', year: 2024, x: 46, z: 17, w: 25 },
  ];
  /* The invented country, for map.js (map units, 1 unit = 10 km, north is -z): a coastline per island, towns weighted
     by population (thousands) for the night lights, a mountain spine from the south-west to the north, and two volcanic cones.
     A film about a real country passes its real outline instead (lonlat: true; see the header of map.js). */
  const LAND = {
    land: [
      [[-31, -56], [-27, -52], [-24, -45], [-20, -38], [-14, -33], [-6, -34], [2, -38], [9, -37], [15, -31], [22, -30], [30, -33], [38, -29], [44, -22], [47, -14], [43, -9], [36, -8], [31, -3], [33, 4], [40, 6], [46, 10], [49, 18], [45, 25], [37, 28], [28, 27], [20, 30], [12, 34], [5, 33], [0, 30.5], [-4, 31.5], [-8, 34], [-12, 38], [-17, 43], [-22, 49], [-28, 53], [-34, 51], [-38, 45], [-41, 37], [-44, 28], [-46, 18], [-45, 8], [-42, 0], [-40, -8], [-37, -15], [-34, -22], [-30, -27], [-27, -30], [-29, -36], [-33, -42], [-35, -49], [-34, -54]],
      [[17, 41], [21, 39.5], [24.5, 41], [24, 44.5], [20, 46], [16.5, 44]],
      [[53, -4], [55.5, -5], [57, -2], [55, 0.5], [52.5, -0.5]],
    ],
    towns: [...STORES.map(st => [st.x, st.z, st.w]), [-36, 35, 12], [10, 30, 20], [18, 28, 10], [-8, -30, 15], [40, -20, 25], [-38, -2, 8], [20, 8, 12], [-20, 34, 10], [0, -22, 8], [36, -24, 18], [-25, -38, 6], [21, 42.5, 3]],
    ridges: [{ line: [[-36, 42], [-26, 30], [-18, 14], [-10, 0], [2, -14], [16, -22]], h: 1.3, w: 2.2 }, { line: [[37, 18], [41, 0], [43, -16]], h: 0.5, w: 1.4 }],
    peaks: [[12, -6, 0.8, 1.6], [-22, 22, 0.6, 1.4]],
  };
  const TL = { Y0: 1991, Y1: 2024, PER: 9, RUN: 26, SPEED: 5.4, LIFT: 9 };
  const yS = y => TL.RUN + (y - TL.Y0) * TL.PER;
  const road = s => [6 * Math.sin(s / 48) + 2.5 * Math.sin(s / 19), -s];
  const roadDir = s => { const a = road(s - 0.5), b = road(s + 0.5), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
  const camS = t => TL.SPEED * (t < 2 ? (t * t) / 4 : t - 1);
  const tAt = s => (s <= TL.SPEED ? 2 * Math.sqrt(s / TL.SPEED) : s / TL.SPEED + 1);
  const S_END = yS(TL.Y1) + 10, T_END = tAt(S_END);
  STORES.forEach((st, i) => {
    const same = STORES.filter((q, j) => j < i && q.year === st.year).length;
    st.s = yS(st.year) + same * 4.5 + 2;
    st.side = i % 2 ? 1 : -1;
    st.t = tAt(st.s - 9);            // moment the card is right in front of the camera
  });
  const tl = { cards: [] };
  const INK = [0.012, 0.011, 0.01], ACC = hex('#38b48b');
  function storeCard(st) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 664;
    const x = c.getContext('2d');
    x.fillStyle = '#f6f3ec'; x.fillRect(0, 0, 1024, 664);
    if (st.key) x.drawImage(F.img.photos[st.key], 32, 32, 960, 386);
    else {
      x.fillStyle = '#1b1e26'; x.fillRect(32, 32, 960, 386);
      x.strokeStyle = '#ffcc2e'; x.lineWidth = 5;
      const cw = 110, ox = 512 - cw * 2, oy = 225 - cw * 1.5;
      for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(ox + i * cw, oy); x.lineTo(ox + i * cw, oy + cw * 3); x.stroke(); }
      for (let j = 0; j <= 3; j++) { x.beginPath(); x.moveTo(ox, oy + j * cw); x.lineTo(ox + cw * 4, oy + j * cw); x.stroke(); }
      x.fillStyle = '#ffcc2e'; x.font = '600 54px "IBM Plex Mono"'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('12 m²', 512, 225); x.textAlign = 'left';
    }
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#2e9e78'; x.font = '800 156px Fraunces'; x.fillText(String(st.year), 30, 604);
    const left = 30 + x.measureText(String(st.year)).width + 40, room = 1024 - left - 34;
    let fs = 70; x.font = `700 ${fs}px "IBM Plex Sans Condensed"`;
    while (x.measureText(st.name.toUpperCase()).width > room && fs > 30) { fs -= 2; x.font = `700 ${fs}px "IBM Plex Sans Condensed"`; }
    x.fillStyle = '#1d1a16'; x.fillText(st.name.toUpperCase(), left, 540);
    x.fillStyle = '#6b665c'; x.font = '500 32px "IBM Plex Mono"'; x.letterSpacing = '4px'; x.fillText(st.place.toUpperCase(), left + 2, 596);
    return F.canvasTex(c);
  }
  S.push({
    id: 'timeline', dur: T_END + 13, trans: { mode: 'feed', dur: 2 },
    build() {
      const r = F.rng(131), L = [], paper = hex('#d6cebd');
      P(L, [0, -0.2, -170], [500, 0.2, 520], hex('#0b0d12'), { m: [1] });
      for (let s = -14; s < S_END + 60; s += 1.2) { const [x, z] = road(s), d = roadDir(s); P(L, [x, 0, z], [7, 0.03, 1.26], paper, { m: [7], a: [0, 0, Math.atan2(-d[0], d[1]), 0], e: [0.004, 0.0037, 0.003, -1] }); }
      for (let y = TL.Y0; y <= TL.Y1; y++) { const s = yS(y), [x, z] = road(s), d = roadDir(s); P(L, [x, 0.032, z], [6.4, 0.004, 0.05], INK, { a: [0, 0, Math.atan2(-d[0], d[1]), 0] }); }
      tl.posts = [];
      STORES.forEach(st => {
        const d = roadDir(st.s), n = [-d[1], d[0]], [x, z] = road(st.s);
        const px = x + n[0] * st.side * 6.6, pz = z + n[1] * st.side * 6.6;
        const f = F.V.norm([-d[0] * 0.8 - n[0] * st.side * 0.6, 0, -d[1] * 0.8 - n[1] * st.side * 0.6]);
        st.pos = [px, 2.75, pz]; st.ry = Math.atan2(f[0], f[2]); st.face = f;
        const bry = Math.atan2(-f[0], f[2]), w = 5.4, h = w / (1024 / 664);
        P(L, [px - f[0] * 0.08, 2.75 - h / 2 - 0.1, pz - f[2] * 0.08], [w + 0.2, h + 0.2, 0.1], hex('#16181d'), { a: [0, 0, bry, 0] });
        for (const k of [-1, 1]) P(L, [px - f[0] * 0.1 + f[2] * k * w * 0.35, 0, pz - f[2] * 0.1 - f[0] * k * w * 0.35], [0.1, 2.75 - h / 2, 0.1], hex('#2a2c31'), { a: [0, 0, bry, 0] });
        st.tex = storeCard(st);
        if (st.key) {
          const dots = 20 - st.name.length - 4;
          st.row = F.textTex(`${st.name.toUpperCase()} ${'·'.repeat(Math.max(2, dots))} ${st.year}`, { family: 'IBM Plex Mono', weight: 600, size: 110 });
        }
      });
      tl.years = [];
      for (let y = TL.Y0; y <= TL.Y1; y++) tl.years.push({ y, tx: F.textTex(String(y), { family: 'IBM Plex Mono', weight: 600, size: 110 }) });
      tl.head = F.textTex('THE STORY SO FAR', { family: 'IBM Plex Mono', weight: 600, size: 110, letter: 18 });
      const lc = document.createElement('canvas'); lc.width = 2048; lc.height = Math.round(2048 * F.img.logoInk.naturalHeight / F.img.logoInk.naturalWidth);
      lc.getContext('2d').drawImage(F.img.logoInk, 0, 0, lc.width, lc.height); tl.logo = F.canvasTex(lc);
      tl.mesh = F.boxes(L);
      const far = [];
      for (let i = 0; i < 900; i++) { const a = -1.2 + r() * 2.4, d = 260 + r() * 200; far.push({ p: [Math.sin(a) * d, 0.5 + r() * 3, -150 - Math.cos(a) * d], c: mul(r() < 0.15 ? hex('#bcd6ff') : WARM, 0.5 + r()), s: 0.6 + r() * 0.8 }); }
      tl.far = F.points(far);
      tl.motes = F.points(Array.from({ length: 700 }, () => { const s = r() * S_END, [x, z] = road(s); return { p: [x + (r() - 0.5) * 30, 0.3 + r() * 7, z], c: mul(ACC, 0.25 + r() * 0.3), s: 0.03 + r() * 0.04, ph: r() * 6 }; }));
    },
    env: { zen: hex('#03050c'), hor: hex('#141a2c'), gndSky: hex('#05060a'), stars: 0.85, clouds: 0.3, cloudCol: hex('#1a2234', 0.5), cloudH: 500, sunDir: [0.25, 1, 0.5], sunCol: [0.1, 0.11, 0.15],
      sky: [0.018, 0.02, 0.03], gnd: [0.006, 0.006, 0.008], fog: hex('#0c111f'), fogDen: 0.008, fogH: 0.02, exp: 1.15, bloom: 1.1, thr: 1.1, con: 1.08, vig: 0.5, dof: 0.35, focY: 0.42, focW: 0.45, wet: 0.75, aoR: 0.5, streak: 0.45, key: 0.026, ae: 0.4, volDen: 0.004, volH: 0.08, volG: 0.6, volNoise: 0.5, volSun: 0, volAmb: 0.5, volFar: 100, mirror: 0,
      atmo: 1, night: 1, mie: 1.2, skyK: 0.5, fogSky: 0.4, city: mul(SODIUM, 0.012), cloudCov: 0.25, cloudSh: 0, cloudSteps: 40 },
    envAt(t, e) {
      const s = camS(Math.min(t, T_END));
      const [x, z] = road(s + 8);
      e.lights = [[x, 3.2, z, 18, ...mul(WARM, 1.1)]];
      const aerial = t > T_END - 1;
      for (const st of STORES) if ((aerial ? st.s > S_END - 95 : Math.abs(st.s - s) < 30) && e.lights.length < 8) e.lights.push([st.pos[0] + st.face[0] * 2, 2.5, st.pos[2] + st.face[2] * 2, 9, ...mul(hex('#dfe8ff'), 0.9 * smooth(st.s - 48, st.s - 16, s))]);
      e.dof = 0.35 * (1 - smooth(T_END, T_END + 4, t));
    },
    cam(t) {
      const s = camS(Math.min(t, T_END)), [x, z] = road(s), [ax, az] = road(s + 18);
      const k = F.ease(smooth(T_END - 0.8, T_END + 7, t));
      const p0 = [x + 0.6, 2.15, z], a0 = [ax, 1.6, az];
      const [bx, bz] = road(S_END - 92), [lx, lz] = road(S_END - 12);
      const p1 = [bx + 7, 17, bz], a1 = [lx, 1.2, lz];
      return { p: F.V.lerp(p0, p1, k), at: F.V.lerp(a0, a1, k), fov: 50 - 6 * k };
    },
    draw(t, R) {
      R.boxes(tl.mesh);
      const s = camS(Math.min(t, T_END)), [hx, hz] = road(11), dh = roadDir(11), hry = Math.atan2(-dh[0], -dh[1]);
      R.image(tl.logo, { p: [hx, 0.036, hz], rx: -Math.PI / 2, ry: hry, h: 1.25, color: [1, 1, 1] });
      { const [x, z] = road(16), d = roadDir(16); R.text(tl.head, { p: [x, 0.036, z], rx: -Math.PI / 2, ry: Math.atan2(-d[0], -d[1]), h: F.textH(tl.head, 0.42), color: INK }); }
      for (const q of tl.years) {
        const ys = yS(q.y); if (t < T_END && (ys < s - 30 || ys > s + 140)) continue;
        const d = roadDir(ys), n = [-d[1], d[0]], [x, z] = road(ys + 0.9);
        R.text(q.tx, { p: [x - n[0] * 2.3, 0.036, z - n[1] * 2.3], rx: -Math.PI / 2, ry: Math.atan2(-d[0], -d[1]), h: F.textH(q.tx, 0.5), color: INK });
      }
      for (const st of STORES) {
        if (st.s < s - 60 && t < T_END) continue;
        const dev = smooth(st.s - 48, st.s - 16, s);
        R.image(st.tex, { p: st.pos, ry: st.ry, h: 5.4 / (1024 / 664), color: [1.02, 1.02, 1.02], dev });
        if (st.row) { const ds = st.s - 5, d = roadDir(ds), [x, z] = road(ds); R.text(st.row, { p: [x, 0.036, z], rx: -Math.PI / 2, ry: Math.atan2(-d[0], -d[1]), h: F.textH(st.row, 0.42), color: INK, reveal: smooth(st.s - 60, st.s - 30, s) * 1.1 }); }
      }
      R.points(tl.far, { twinkle: 0.4 }); R.points(tl.motes, { twinkle: 1, drift: [0.05, 0.02, 0] });
    },
    say: [[1.6, 'Then came the stores.', 'line tl'], [tAt(yS(2001)) - 0.4, '2001: 18 people, and one branch, in Wrenlow.', 'line tl'], [tAt(yS(2009)), 'Kestrel Point, 2009: the first store north of the mountains.', 'line tl'],
      [tAt(yS(2016)) + 0.5, 'Then the openings came faster.', 'line tl'], [tAt(yS(2024)) + 2, 'Easthithe, 2024: the newest.', 'line tl'], [T_END + 1.5, '17 stores, from Ardle to Lowmarsh.', 'big l']],
    print: [[tAt(yS(2001)), 'STAFF IN 2001', '18'], ...STORES.filter(st => st.key).map(st => [st.t, st.name.toUpperCase(), String(st.year)]), [T_END + 1.6, 'STORES TODAY', '17']],
    sound(S) {
      const T = S.dur;
      S.bed('pink', 0, T, { f: 700, g: 0.03, fi: 3, fo: 4 }); S.bed('brown', 0, T, { f: 140, g: 0.07, fi: 3, fo: 4 });
      const prog = [CH.D, CH.Bm, CH.G, CH.A];
      for (let i = 0, t = 0; t < T; i++, t += 7) S.chord(prog[i % 4], t, 7.4, { g: 0.022 + 0.012 * Math.min(1, t / 55), atk: 2, cut: 900 + 900 * Math.min(1, t / 55) });
      for (let y = TL.Y0; y <= TL.Y1; y++) S.click(tAt(yS(y)), { f: 1800, g: 0.012, pan: -0.3 });
      STORES.forEach((st, i) => { S.bell(PENT[i % PENT.length], st.t - 1.2, { g: 0.03, dec: 2.2 }); S.whoosh(st.t - 1.6, 1.4, { g: 0.04, f1: 1600, p0: st.side * 0.2, p1: st.side * 0.9 }); });
      const beat = 60 / 112;
      for (let t = tAt(yS(2005)); t < T_END; t += beat * 2) S.kick(t, 0.14);
      for (let t = tAt(yS(2013)); t < T_END; t += beat) S.hat(t + beat / 2, 0.02);
      for (let t = tAt(yS(2017)); t < T_END; t += beat * 2) S.snare(t + beat, 0.07);
      S.boom(T_END + 0.6, { g: 0.35 }); S.chord(CH.Hi, T_END + 0.6, 9, { g: 0.03, cut: 2400, sub: false }); S.chord(CH.D, T_END + 0.6, 9, { g: 0.03 });
      S.applause(T_END + 1.2, 6, 0.025);
    },
  });

  /* 6. Brickfields */
  const mk = {};
  S.push({
    id: 'logistics', dur: 30, trans: { mode: 'dissolve', dur: 2.4, flash: [1, 0.8, 0.25] },
    build() {
      const r = F.rng(41), L = [], blue = hex('#2a5caa'), orange = hex('#e0702a');
      P(L, [0, -0.1, 0], [104, 0.1, 104], hex('#77756f'), { m: [1, 6, 0.25, 3] });
      for (const [x, z, w, d] of [[0, -52, 104, 0.6], [0, 52, 104, 0.6], [-52, 0, 0.6, 104], [52, 0, 0.6, 104]]) P(L, [x, 0, z], [w, 10, d], hex('#c2bdb2'));
      for (let rx = -45; rx <= 45; rx += 6) {
        if (Math.abs(rx) < 6) continue;
        for (const [z0, z1] of [[-46, -5], [5, 46]]) {
          const len = z1 - z0, bays = Math.round(len / 2.8), bl = len / bays;
          for (let k = 0; k <= bays; k++) for (const dx of [-0.55, 0.55]) P(L, [rx + dx, 0, z0 + k * bl], [0.1, 8, 0.1], blue);
          for (const y of [2, 4, 6]) for (const dx of [-0.55, 0.55]) P(L, [rx + dx, y - 0.14, (z0 + z1) / 2], [0.09, 0.14, len], orange);
          for (const y of [0, 2.02, 4.02, 6.02]) for (let k = 0; k < bays; k++) if (r() < 0.88) P(L, [rx, y, z0 + (k + 0.5) * bl], [1.0, 0.9 + r() * 0.8, bl - 0.3], mix(hex('#b0874f'), hex('#d1c7b8'), r() * 0.6), { m: [3] });
        }
      }
      for (let i = 0; i < 7; i++) { const x = (r() < 0.5 ? -1 : 1) * (8 + ((r() * 7) | 0) * 6 + 3), z = -40 + r() * 80; P(L, [x, 0, z], [1.1, 1.2, 2.2], hex('#f2b705')); P(L, [x, 1.2, z - 0.3], [1.0, 1.0, 1.0], hex('#2a2a2a')); }
      // the crew works in the aisles between the racks (racks stand at x = +-9, 15 ... 45): some walk the long aisles, some
      // carry cartons along the cross aisle, a few pick from the shelves
      const crew = [], AISLE = [-42, -36, -30, -24, -18, -12, 12, 18, 24, 30, 36, 42];
      for (let i = 0; i < 18; i++) {
        let p, ry, pose, speed = 0, path = 0;
        if (i < 8) { p = [pick(r, AISLE) + (r() - 0.5) * 0.8, 0, (r() < 0.5 ? -1 : 1) * 25.5]; ry = r() < 0.5 ? 0 : Math.PI; pose = r() < 0.5 ? 'carry' : 'walk'; speed = pose === 'carry' ? 1.05 : 1.35; path = 34; }
        else if (i < 13) { p = [(r() - 0.5) * 10, 0, (r() - 0.5) * 5]; ry = r() < 0.5 ? Math.PI / 2 : -Math.PI / 2; pose = r() < 0.6 ? 'carry' : 'walk'; speed = pose === 'carry' ? 1 : 1.3; path = 76; }
        else { const x = pick(r, AISLE), sd = r() < 0.5 ? -1 : 1; p = [x + sd * 1.7, 0, (r() < 0.5 ? -1 : 1) * (9 + r() * 34)]; ry = sd > 0 ? -Math.PI / 2 : Math.PI / 2; pose = 'stand'; }
        if (HAS('people')) crew.push({ ...folk(r, p, ry, pose, { top: pick(r, [hex('#1f2a3a'), hex('#2b2b2e'), hex('#3a4656')]), vest: 1, vestColor: hex('#ff6a10'), sleeves: 1 }), speed, path });
        else W.person(L, p[0], 0, p[2], ry, hex('#ff7a1a'), { k: 1 });
      }
      mk.crew = crew.length ? F.people(crew, { lod: 0 }) : null;
      // the original 12 m², then 660 more
      for (const [x, z, w, d] of [[0, -1.5, 4, 0.09], [0, 1.5, 4, 0.09], [-2, 0, 0.09, 3], [2, 0, 0.09, 3]]) P(L, [x, 0.001, z], [w, 0.006, d], TAPE, { e: [...mul(TAPE, 0.8), -1] });
      for (let i = -11; i < 11; i++) for (let j = -15; j < 15; j++) {
        const cx = i * 4 + 2, cz = j * 3 + 1.5; if (Math.abs(cx) < 2.5 && Math.abs(cz) < 2) continue;
        const t0 = 17.5 + Math.hypot(cx, cz) * 0.075;
        P(L, [cx, 0.001, cz - 1.5], [4, 0.004, 0.16], TAPE, { e: [...mul(TAPE, 2.2), t0], a: [t0, 0.5, 0, 3] });
        P(L, [cx - 2, 0.001, cz], [0.16, 0.004, 3], TAPE, { e: [...mul(TAPE, 2.2), t0], a: [t0, 0.5, 0, 3] });
      }
      mk.mesh = F.boxes(L);
      mk.label = F.textTex('12 m²', { family: 'IBM Plex Mono', size: 120, weight: 600 });
    },
    env: { zen: hex('#6d9bd6'), hor: hex('#dfe6ee'), gndSky: hex('#a9a59c'), sunDir: [0.3, 1, 0.45], sunCol: [2.6, 2.4, 2.1], sky: [0.26, 0.28, 0.33], gnd: [0.1, 0.09, 0.08], fog: hex('#c8ccd2'), fogDen: 0.0016, fogH: 0.002,
      shadow: { n: 3, far: 190, ext: 30 }, shBias: 0.0005, exp: 0.88, bloom: 0.7, vig: 0.4, dof: 0.75, focY: 0.5, focW: 0.3, con: 1.12, fogDen: 0.0008, aoR: 1.6, ao: 1.2, key: 0.356, ae: 0.6, gi: { min: [-48, 0.8, -48], max: [48, 9, 48], n: [9, 2, 9], t: 14 }, refl: { p: [0, 5, 0], min: [-52, -0.1, -52], max: [52, 10, 52], t: 14 } },
    envAt(t, e) { e.dof = 0.4 + smooth(8, 22, t) * 0.4; },
    cam(t) {
      const c = F.track([[0, [0, 7, 0.01], [0, 0, 0], 40], [5, [0, 16, 2], [0, 0, 0], 42], [12, [10, 45, 30], [0, 0, -2], 44], [22, [55, 75, 80], [0, 0, -5], 42], [30, [70, 85, 95], [0, 0, -5], 40]])(t);
      c.up = [0, 0, -1]; return c;
    },
    draw(t, R) { R.boxes(mk.mesh); if (mk.crew) R.people(mk.crew, {}); R.text(mk.label, { p: [0, 0.006, 0], rx: -Math.PI / 2, h: F.textH(mk.label, 0.9), color: mul(TAPE, 1.3) }); },
    say: [[5.5, 'Brickfields.', 'big l'], [10.5, 'Head office, a workshop and a warehouse of 8,000 m².', 'line bl'], [18, 'The first room would fit inside it more than 660 times.', 'line bl']],
    print: [[6, 'HEAD OFFICE', 'BRICKFIELDS'], [11, 'WAREHOUSE', '8,000 m²']],
    sound(S) {
      S.bed('brown', 0, 30, { f: 160, g: 0.08 }); S.whoosh(3, 9, { g: 0.09, f0: 200, f1: 1200, f2: 600, p0: 0, p1: 0, wet: 0.5 });
      S.boom(5.5, { g: 0.32 });
      S.chord(CH.Gmaj7, 0, 10, { g: 0.026, cut: 700 }); S.chord(CH.D, 9.5, 10, { g: 0.03, cut: 1400 }); S.chord(CH.A, 19, 11, { g: 0.03, cut: 1500 });
      for (let i = 0; i < 46; i++) S.bell(PENT[(Math.random() * PENT.length) | 0], 17.5 + i * 0.18 + Math.random() * 0.1, { g: 0.012, dec: 1.4 });
    },
  });

  /* 7. Rebuilt here */
  const bd = {};
  S.push({
    id: 'build', dur: 26, trans: { mode: 'luma', dur: 2.2 },
    build() {
      const r = F.rng(51), L = [];
      P(L, [0, -0.1, -30], [80, 0.1, 90], hex('#1a1c21'), { m: [1, 0, 0, 3] });
      const cols = [hex('#4fb3ff'), hex('#4fb3ff'), hex('#ff4fd2'), hex('#ffe6c4'), hex('#7cff9a')];
      for (let row = 0; row < 28; row++) {
        const z = -2 - row * 2.2;
        P(L, [0, 0.86, z], [52, 0.05, 0.8], hex('#2b2d33'));
        P(L, [0, 3.2, z], [50, 0.04, 0.12], hex('#111'), { e: [...mul(hex('#ffe9c7'), 0.1), -1] });
        for (let x = -24; x <= 24.01; x += 0.6) {
          const on = 2 + row * 0.38 + Math.abs(x) * 0.025 + r() * 0.5;
          P(L, [x, 0.91, z], [0.22, 0.46, 0.44], hex('#26282e'), { m: [4, 1], e: [...mul(cols[(r() * cols.length) | 0], 2.6), on] });
        }
      }
      bd.mesh = F.boxes(L);
    },
    env: { zen: [0, 0, 0], hor: [0.004, 0.005, 0.01], gndSky: [0, 0, 0], sunDir: [0.2, 1, 0.5], sunCol: [0.32, 0.3, 0.28], sky: [0.06, 0.065, 0.085], gnd: [0.02, 0.02, 0.025], fog: [0.008, 0.01, 0.018], fogDen: 0.02, fogH: 0,
      exp: 1.3, bloom: 1.2, thr: 0.9, vig: 0.5, dof: 0.3, focY: 0.45, aoR: 0.5, streak: 0.5, key: 0.0078, ae: 0.4 },
    cam: F.track([[0, [-20, 1.38, 0.3], [-10, 1.1, -3], 42], [9, [-4, 1.6, 0.5], [6, 1.1, -6], 44], [16, [4, 6, 6], [4, 0.8, -14], 46], [26, [10, 26, 22], [0, 0, -30], 46]]),
    draw(t, R) { R.boxes(bd.mesh); },
    say: [[2.5, 'Rebuilt here.', 'big c'], [8, '4,000 used laptops a month, wiped, repaired and tested by hand.', 'line bl'], [16.5, 'Each one gets a second life.', 'big l']],
    print: [[8.3, 'REBUILT A MONTH', '4,000'], [16.8, 'SECOND LIFE', 'EVERY ONE']],
    sound(S) {
      for (let k = 0; k < 96; k++) S.click(2 + k * 0.125, { f: 1500 + Math.random() * 2500, g: 0.01 });
      for (let t = 4; t < 25.5; t += 0.5) S.kick(t, 0.22);
      for (let t = 12.5; t < 25.5; t += 1) S.snare(t, 0.08);
      for (let t = 8.25; t < 25.5; t += 0.5) S.hat(t, 0.03);
      [[CH.Bm, 0], [CH.G, 8], [CH.D, 16], [CH.A, 20]].forEach(([c, t], i) => { const d = i < 2 ? 8 : 6; S.chord(c, t, d, { g: 0.024 }); for (let k = 0; k < d * 2; k++) S.bass(c[0], t + k * 0.5, 0.35, { g: 0.08 }); });
      S.boom(16.5, { g: 0.3 });
    },
  });

  /* 8. It still fixes things */
  const rp = { parts: [] };
  S.push({
    id: 'repair', dur: 22, trans: { mode: 'dip', dur: 1.6 },
    build() {
      const r = F.rng(61), L = [], dark = hex('#2b2d31');
      P(L, [0, -0.08, 0], [3, 0.08, 1.6], hex('#3a2a1f'), { m: [1, 0, 0, 2] });
      P(L, [0.55, 0, -0.45], [0.12, 0.012, 0.12], hex('#1b1b1b')); P(L, [0.55, 0.012, -0.45], [0.015, 0.8, 0.015], hex('#1b1b1b'));
      P(L, [0.45, 0.8, -0.35], [0.13, 0.07, 0.13], hex('#1b1b1b')); P(L, [0.45, 0.795, -0.35], [0.09, 0.008, 0.09], hex('#000'), { e: [...mul(WARM, 3), -1] });
      for (let i = 0; i < 6; i++) P(L, [-0.6 + r() * 0.3, 0, 0.2 + r() * 0.3], [0.006, 0.006, 0.006], hex('#9a9a9a'));
      rp.static = F.boxes(L);
      const parts = [
        [[0, 0, 0], [0.32, 0.008, 0.22], dark], [[0, 0.008, 0.05], [0.26, 0.006, 0.07], hex('#15161a')],
        [[0, 0.008, -0.04], [0.27, 0.003, 0.1], hex('#1f5c3a')], [[0.04, 0.011, -0.05], [0.03, 0.003, 0.03], hex('#666')],
        [[-0.07, 0.011, -0.04], [0.06, 0.002, 0.025], hex('#1a3d2a')], [[0.09, 0.011, 0], [0.05, 0.002, 0.02], hex('#222')],
        [[-0.11, 0.011, -0.06], [0.05, 0.008, 0.05], hex('#333')], [[0, 0.014, 0], [0.32, 0.004, 0.22], hex('#3a3d42')],
      ];
      for (let j = 0; j < 5; j++) for (let i = 0; i < 12; i++) parts.push([[-0.137 + i * 0.025, 0.018, -0.045 + j * 0.022], [0.019, 0.003, 0.017], hex('#1c1d20')]);
      parts.push([[0, 0.018, -0.112], [0.32, 0.21, 0.008], dark, 'screen']);
      parts.forEach(([p, s, c, kind], i) => {
        const dir = F.V.norm([p[0] + (r() - 0.5) * 0.2, 0.6 + r(), p[2] + (r() - 0.5) * 0.2]);
        const off = 0.12 + r() * 0.3, st = 2 + (i < 8 ? i * 0.45 : 3.6 + (i - 8) * 0.06) + (kind ? 2 : 0);
        rp.parts.push({ end: p, start: [p[0] + dir[0] * off, p[1] + 0.06 + dir[1] * off, p[2] + dir[2] * off], s, c, st, rot: (r() - 0.5) * 3, m: kind ? [4, 0, 0.04] : null, e: kind ? [...hex('#9fc1ff', 3), 14] : null });
      });
      rp.list = rp.parts.map(q => ({ p: q.start, s: q.s, c: q.c, m: q.m, e: q.e, a: [0, 0, q.rot, 0] }));
      rp.mesh = F.boxes(rp.list, true);
      rp.motes = F.points(Array.from({ length: 220 }, () => ({ p: [0.2 + r() * 0.5, 0.05 + r() * 0.45, -0.45 + r() * 0.4], c: mul(WARM, 0.18), s: 0.0025, ph: r() * 6 })));
      rp.beam = F.beams([{ a: [0.45, 0.78, -0.35], b: [0.05, -0.02, 0.02], w: [0.05, 0.4], c: mul(WARM, 0.06) }]);
    },
    env: { zen: [0, 0, 0], hor: [0.003, 0.003, 0.004], gndSky: [0, 0, 0], sunDir: [0.55, 1, -0.4], sunCol: [1.5, 1.15, 0.8], sky: [0.025, 0.028, 0.04], gnd: [0.01, 0.008, 0.006], fog: [0.002, 0.002, 0.003], fogDen: 0.25, fogH: 0,
      shadow: { c: [0, 0, 0], r: 0.7 }, shBias: 0.0006, near: 0.01, far: 40, exp: 1.3, bloom: 1.1, vig: 0.55, dof: 0.9, focY: 0.5, focW: 0.26, aoR: 0.04, key: 0.06, ae: 0.35,
      volDen: 0.15, volG: 0.6, volNoise: 0.3, volSun: 0, volAmb: 0.02, volFar: 2.5, volPL: 0.1, spots: [[0.45, 0.78, -0.35, -0.4, -0.8, 0.37, 0.8, 1.6, ...mul(WARM, 2.2)]],
      lights: [[0.45, 0.72, -0.3, 1.8, ...mul(WARM, 6)]] },
    envAt(t, e) { e.lights = [e.lights[0], [0, 0.12, -0.05, 0.6, ...hex('#9fc1ff', 1.2 * smooth(14, 15, t))]]; },
    cam: F.track([[0, [0.55, 0.45, 0.65], [0, 0.08, 0], 34], [11, [-0.2, 0.33, 0.6], [0, 0.06, 0], 30], [22, [-0.42, 0.2, 0.42], [0, 0.09, -0.06], 30]]),
    draw(t, R) {
      if (rp._t !== t) {
        rp._t = t;
        rp.parts.forEach((q, i) => { const k = F.easeOut((t - q.st) / 1.6); const it = rp.list[i]; it.p = F.V.lerp(q.start, q.end, k); it.a = [0, 0, q.rot * (1 - k), 0]; });
        F.updateBoxes(rp.mesh, rp.list);
      }
      R.boxes(rp.static); R.boxes(rp.mesh); R.points(rp.motes, { twinkle: 1, drift: [0.004, 0.002, 0] });
    },
    say: [[2, 'It began as a repair shop.', 'line bl'], [8.5, 'It still fixes things.', 'line bl'], [13.6, 'Fernwick repairs more than 30,000 devices a year.', 'line bl']],
    print: [[14, 'REPAIRS A YEAR', '30,000+']],
    sound(S) {
      S.bed('brown', 0, 22, { f: 140, g: 0.06 });
      rp.parts.forEach((q, i) => { if (i < 8 || i % 6 === 0) S.click(q.st + 1.6, { f: 1500 + Math.random() * 1500, g: 0.02 }); });
      S.chord(CH.Em, 0, 10, { g: 0.02, cut: 800 }); S.chord(CH.G, 9, 8, { g: 0.022 }); S.chord(CH.D, 15, 7, { g: 0.026 });
      [62, 69, 74, 78].forEach((m, i) => S.bell(m, 14 + i * 0.09, { g: 0.04, dec: 3 }));
    },
  });

  /* 9. Classrooms */
  const cl = {};
  S.push({
    id: 'classroom', dur: 26, trans: { mode: 'flash', dur: 2.2, flash: [0.8, 0.9, 1] },
    build() {
      const r = F.rng(71), L = [], wood = hex('#c8a87a');
      P(L, [0, -0.1, -50], [300, 0.1, 300], hex('#b99c74'), { m: [1, 0.15, 0.12] });
      const chairs = ['#2f6fb3', '#3a9a5b', '#d6573a', '#e0b13a'].map(c => hex(c));
      for (let z = 26; z > -132; z -= 2.2) for (let x = -7.5; x <= 7.51; x += 2.5) {
        P(L, [x, 0.72, z], [1.1, 0.04, 0.6], wood);
        for (const [dx, dz] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) P(L, [x + dx, 0, z + dz], [0.04, 0.72, 0.04], hex('#777'));
        const ch = chairs[(r() * 4) | 0];
        P(L, [x, 0.44, z + 0.62], [0.42, 0.04, 0.4], ch); P(L, [x, 0.46, z + 0.82], [0.42, 0.45, 0.04], ch); P(L, [x, 0, z + 0.62], [0.04, 0.44, 0.04], hex('#555'));
        const t0 = 2 + (26 - z) * 0.07 + r() * 0.4;
        P(L, [x, 0.76, z + 0.03], [0.32, 0.015, 0.22], hex('#9aa0a8'));
        P(L, [x, 0.775, z - 0.075], [0.32, 0.21, 0.01], hex('#80868e'), { m: [4, 0, 0.03], e: [...hex('#9cc4ff', 5), t0 + 0.35], a: [t0, 0.45, 0, 1] });
      }
      P(L, [9.0, 0.9, 22], [0.06, 1.25, 2.6], hex('#f4f4f1')); P(L, [9.0, 0.85, 22], [0.1, 0.05, 2.7], hex('#bbb'));
      for (const dz of [-1.2, 1.2]) P(L, [9.05, 0, 22 + dz], [0.06, 2.2, 0.06], hex('#999'));
      cl.mesh = F.boxes(L);
      cl.board = F.textTex('Good morning!', { family: 'Fraunces', italic: true, weight: 500, size: 130 });
      cl.board2 = F.textTex('Today: new devices', { family: 'Fraunces', italic: true, weight: 400, size: 90 });
    },
    env: { zen: hex('#5d97dd'), hor: hex('#eaf0f6'), gndSky: hex('#d9cfbf'), sunDir: [-0.55, 0.62, -0.25], sunCol: [3.0, 2.75, 2.35], sunSize: 0, glow: 0.6, clouds: 0.5, cloudCol: hex('#f4f6fa', 1.1), cloudH: 700,
      sky: [0.45, 0.5, 0.58], gnd: [0.25, 0.22, 0.18], fog: hex('#e7edf4'), fogDen: 0.0045, fogH: 0.0, shadow: { n: 3, far: 80, ext: 10 }, shBias: 0.0006, exp: 0.82, bloom: 0.7, vig: 0.35, dof: 0.45, focY: 0.45, focW: 0.3, sat: 1.05, con: 1.1, aoR: 0.4, key: 0.59, ae: 0.6,
      atmo: 1, mie: 1.1, fogSky: 0.8, cloudCov: 0.45, cloudBase: 1.4, cloudTop: 3.0, cloudSh: 0.4, gi: { min: [-10, 0.3, -60], max: [10, 3, 30], n: [5, 2, 10], t: 14 }, refl: { p: [0, 1.6, 15], t: 14 } },
    cam: F.track([[0, [6, 2.2, 30], [9.2, 1.45, 22], 44], [6, [3.5, 1.95, 28.5], [1, 0.9, 12], 48], [16, [1.2, 1.75, 24.6], [0, 0.85, -10], 50], [26, [0.3, 1.6, 19.2], [0, 0.85, -40], 50]]),
    draw(t, R) {
      R.boxes(cl.mesh);
      R.text(cl.board, { p: [8.96, 1.75, 22], ry: -Math.PI / 2, h: F.textH(cl.board, 0.32), color: hex('#1f3c8a', 0.9), reveal: smooth(0.5, 2.5, t) * 1.1, fog: 0 });
      R.text(cl.board2, { p: [8.96, 1.3, 22], ry: -Math.PI / 2, h: F.textH(cl.board2, 0.2), color: hex('#7a2b2b', 0.9), reveal: smooth(2, 3.6, t) * 1.1, fog: 0 });
    },
    say: [[2, 'More than 600 schools.', 'line tl'], [9, 'Rebuilt laptops, at a third of the price of new ones.', 'line tl'], [17, 'And free repairs for three years.', 'line tl']],
    print: [[2.3, 'SCHOOLS', '600+'], [17.3, 'FREE REPAIRS', '3 YEARS']],
    sound(S) {
      for (let i = 0; i < 16; i++) S.chirp(Math.random() * 25, { g: 0.008 });
      S.bed('pink', 0, 26, { type: 'highpass', f: 2500, g: 0.005 });
      for (let i = 0; i < 36; i++) S.bell(PENT[Math.min(PENT.length - 1, (i / 3) | 0)], 2.3 + i * 0.3, { g: 0.014, dec: 1.4 });
      S.chord(CH.G, 0, 9, { g: 0.024, cut: 1500 }); S.chord(CH.D, 8.5, 9, { g: 0.024, cut: 1500 }); S.chord(CH.Em, 17, 9, { g: 0.024, cut: 1500 });
      [71, 74, 76, 74, 78].forEach((m, i) => S.piano(m, 17.2 + i * 0.5, { g: 0.03 }));
    },
  });

  /* 10. Everyone */
  S.push({
    id: 'nation', dur: 30, trans: { mode: 'luma', dur: 2.6 },
    build() {
      const origin = [STORES[0].x, STORES[0].z];
      nation.map = W.map(LAND);
      nation.land = nation.map.land();
      const gh = (x, z) => Math.max(nation.land.H(x, z), 0);
      const lights = nation.map.lights(80000, 99, { from: origin });
      lights.forEach(q => { q.p = [q.p[0], gh(q.p[0], q.p[2]) + 0.03, q.p[2]]; });
      nation.lights = F.points(lights);
      const [fx, fz] = origin;
      nation.first = F.points([{ p: [fx, gh(fx, fz) + 0.08, fz], c: mul(WARM, 4), s: 0.16, t: 0.3 }]);
    },
    env: { zen: hex('#01030a'), hor: hex('#0a1124'), gndSky: hex('#020306'), stars: 0.9, ocean: 1, water: [0.001, 0.003, 0.007], sunDir: [-0.45, 0.32, -0.83], sunCol: [0.2, 0.23, 0.34], glow: 0.4,
      sky: [0.012, 0.014, 0.024], gnd: [0, 0, 0], fog: hex('#050812'), fogDen: 0.0005, atmo: 1, night: 1, alt: 3, skyK: 0.12, fogSky: 0.3, exp: 1.25, bloom: 1.6, thr: 0.7, vig: 0.5, near: 0.5, far: 4000, ao: 0, streak: 0.12 },
    envAt(t, e) { e.exp = 0.75 + 0.5 * smooth(1, 12, t); },
    cam: F.track([[0, [-0.5, 14, 44.4], [-3, 0, 28.4], 42], [10, [-6, 55, 80], [-8, 0, 14], 44], [20, [-8, 110, 92], [-14, 0, -4], 42], [30, [-12, 150, 130], [-14, 0, 4], 40]]),
    draw(t, R) { R.mesh(nation.land.mesh, { rough: 0.85, detail: 1.6, bump: 0.03, clip: 0 }); R.points(nation.lights, { minPx: 0.9 }); R.points(nation.first, { twinkle: 0.3 }); },
    say: [[3, 'Half a million devices, kept out of landfill.', 'big l'], [10, 'From Ardle to Lowmarsh.', 'line bl'], [16.5, 'Repaired, rebuilt, and back in use.', 'line bl'], [23.5, 'Owned by the people who work here.', 'big l']],
    print: [[3.3, 'DEVICES SAVED', '500,000+'], [23.8, 'OWNERSHIP', 'STAFF']],
    sound(S) {
      S.chord(CH.D, 0, 10, { g: 0.03, cut: 1000 }); S.chord(CH.Bm, 9.5, 8, { g: 0.03 }); S.chord(CH.G, 17, 7, { g: 0.03 }); S.chord(CH.A, 23, 8, { g: 0.034, cut: 1600 });
      for (let i = 0; i < 60; i++) S.bell(PENT[(Math.random() * PENT.length) | 0] + 12, 1 + Math.random() * 13, { g: 0.01, dec: 1.4 });
      S.boom(23.5, { g: 0.3 });
    },
  });

  /* 12. A free concert, every December */
  const cc = {}, BEAT = 0.625, SONG = 3;
  const MEL = [[0, 66, 1], [1, 69, 1], [2, 74, 1.5], [3.5, 73, 0.5], [4, 71, 1], [5, 69, 1], [6, 64, 2], [8, 74, 1], [9, 73, 0.5], [9.5, 71, 0.5], [10, 66, 2], [12, 67, 1], [13, 69, 1], [14, 71, 1], [15, 69, 1],
    [16, 66, 1], [17, 69, 1], [18, 74, 1.5], [19.5, 76, 0.5], [20, 78, 1], [21, 76, 1], [22, 73, 2], [24, 74, 1], [25, 71, 1], [26, 69, 1], [27, 66, 1], [28, 67, 1], [29, 71, 1], [30, 69, 2]];
  const PROG = [CH.D, CH.A, CH.Bm, CH.G, CH.D, CH.A, CH.Bm, CH.G];
  S.push({
    id: 'concert', dur: 32, trans: { mode: 'dip', dur: 2.0 },
    build() {
      const r = F.rng(91), L = [], gold = hex('#b8914e'), wood = hex('#3b2618');
      P(L, [0, -0.1, 15], [32, 0.1, 64], hex('#2a1d16'), { m: [1, 0, 0, 2] });
      P(L, [0, 0, -4], [24, 1.2, 8], wood);
      P(L, [0, 0, -11], [26, 14, 1], hex('#2a1c14'));
      for (let i = -20; i <= 20; i++) { const h = 3 + (20 - Math.abs(i)) * 0.42 + (i % 2 ? 0.8 : 0); P(L, [i * 0.42, 3.5, -10.2], [0.3, h, 0.3], gold); }
      for (const sx of [-1, 1]) {
        P(L, [sx * 16, 0, 15], [0.6, 16, 64], hex('#3a2a20'));
        P(L, [sx * 13.8, 6, 18], [3.6, 0.3, 44], hex('#3a2a20')); P(L, [sx * 12.1, 6.3, 18], [0.12, 0.9, 44], gold);
        for (let z = -6; z < 44; z += 5) P(L, [sx * 15.4, 0, z], [0.8, 16, 0.8], hex('#4a3626'));
      }
      P(L, [0, 1.2, -6], [3, 0.6, 2], hex('#222'));
      const band = [
        { p: [0, 1.2, -1.6], ry: 0, pose: 'sing', o: { top: hex('#d8d2c8'), bottom: hex('#1f2228'), shoes: hex('#141414'), hair: hex('#121010'), skin: hex('#e3b894'), hairStyle: 0, sleeves: 1, fem: 0, h: 1.72, build: 0.45, glasses: 1 } },
        { p: [-3.2, 1.2, -3], ry: 0.25, pose: 'guitar', o: { top: hex('#1d1f26'), fem: 0 }, inst: 'guitar' },
        { p: [3.2, 1.2, -3], ry: -0.25, pose: 'guitar', o: { top: hex('#2a2d33'), fem: 0.9 }, inst: 'bass' },
        { p: [-5.6, 1.2, -4.5], ry: 0.4, pose: 'keys', o: { top: hex('#1d1f26') } },
        { p: [0, 1.8, -6.55], ry: 0, pose: 'drum', o: { top: hex('#26272c'), sleeves: 0 } },
      ];
      if (HAS('people')) cc.band = F.people(band.map(b => folk(r, b.p, b.ry, b.pose, b.o)), { lod: 0 });
      else {
        W.person(L, 0, 1.2, -1.6, 0, hex('#d8d2c8'), { k: 1.05 });
        W.person(L, -3.2, 1.2, -3, 0.25, hex('#1d1f26')); W.person(L, 3.2, 1.2, -3, -0.25, hex('#1d1f26')); W.person(L, -5.6, 1.2, -4.5, 0.4, hex('#1d1f26'));
        W.person(L, 0, 1.6, -6.4, 0, hex('#1d1f26'), { k: 0.8 });
      }
      if (HAS('props')) {
        const kit = [{ p: [0, 1.2, -1.15], ry: 0, kind: 'micstand' }, { p: [-5.6, 1.2, -3.85], ry: 0.4, kind: 'keyboard' }, { p: [0, 1.8, -5.95], ry: 0, kind: 'drumkit' },
          { p: [-4.4, 1.2, -4.7], ry: 0.15, kind: 'amp' }, { p: [4.4, 1.2, -4.7], ry: -0.15, kind: 'amp' }, { p: [-2.4, 1.2, -0.45], ry: Math.PI, kind: 'wedge' }, { p: [2.4, 1.2, -0.45], ry: Math.PI, kind: 'wedge' }, { p: [0, 1.2, -0.35], ry: Math.PI, kind: 'wedge' }];
        band.forEach((b, i) => { if (b.inst) kit.push({ p: hip(b.p, b.ry), ry: b.ry, kind: b.inst, seed: i }); });
        cc.kit = F.props(kit);
      } else {
        P(L, [0, 1.2, -1.15], [0.03, 1.45, 0.03], hex('#222')); P(L, [0, 2.6, -1.2], [0.06, 0.08, 0.06], hex('#111'));
        P(L, [-5.6, 1.2, -3.8], [1.4, 0.9, 0.5], hex('#111'));
        for (const [x, s] of [[-0.9, 0.55], [0.9, 0.55], [0.4, 0.4], [-0.4, 0.4]]) P(L, [x, 1.8, -5.6], [s, s * 0.6, s], hex('#3b3b40'));
      }
      const crowd = [], phones = [], audience = [];
      for (let z = 6; z < 42; z += 1.1) P(L, [0, 0, z + 0.55], [26, (z - 6) * 0.06 + 0.001, 1.1], hex('#24180f'));
      for (let z = 6; z < 42; z += 1.1) for (let x = -13; x <= 13; x += 0.6) {
        if (r() < 0.1) continue;
        const y = (z - 6) * 0.06, c = mix(hex('#15161a'), hex('#3a3430'), r()), up = r() < 0.06, phone = r() < 0.025, px = x + (r() - 0.5) * 0.2;
        if (HAS('people')) audience.push(folk(r, [px, y, z], Math.PI + (r() - 0.5) * 0.4, phone ? 'phone' : up ? 'cheer' : r() < 0.07 ? 'clap' : 'sway'));
        else W.person(crowd, px, y, z, Math.PI + (r() - 0.5) * 0.4, c, { k: 0.95 + r() * 0.12, arms: up ? 'up' : null });
        if (phone) phones.push({ p: [px, y + 1.78, z - 0.3], c: hex('#e8f0ff', 1.5), s: 0.05, ph: r() * 6 });
      }
      cc.mesh = F.boxes(L); cc.crowd = F.boxes(crowd); cc.phones = F.points(phones);
      cc.folk = audience.length ? F.people(audience, { lod: 1 }) : null;
      const bA = [], bB = [], cols = [hex('#ffb070'), hex('#ff5fae'), hex('#6fb6ff')];
      for (let k = -5; k <= 5; k++) { const c = cols[(k + 5) % 3]; (k % 2 ? bA : bB).push({ a: [k * 1.9, 11, -3], b: [k * 0.55, 1.2, -2.5 + (k % 3)], w: [0.18, 1.7], c: mul(c, 0.22) }); }
      bA.push({ a: [0, 12, 8], b: [0, 1.5, -1.6], w: [0.25, 1.4], c: mul(hex('#fff2dd'), 0.3) });
      cc.bA = F.beams(bA); cc.bB = F.beams(bB);
      // the same beams as spot lights in the stage haze (group A pulses with the beat, B against it)
      cc.spots = [...bA.map(q => [q, 1]), ...bB.map(q => [q, 0])].map(([q, g]) => { const d = F.V.sub(q.b, q.a); return { a: q.a, d, r: F.V.len(d) * 1.4, c: q.c, g }; });
      cc.haze = F.points(Array.from({ length: 900 }, () => ({ p: [(r() - 0.5) * 26, 1 + r() * 11, -8 + r() * 30], c: mul(hex('#ffd6b0'), 0.12), s: 0.04, ph: r() * 6 })));
    },
    env: { zen: [0, 0, 0], hor: [0.006, 0.004, 0.008], gndSky: [0, 0, 0], sunDir: [0, 1, 0.5], sunCol: [0.05, 0.04, 0.05], sky: [0.02, 0.018, 0.026], gnd: [0.01, 0.008, 0.008], fog: hex('#120c14'), fogDen: 0.018, fogH: 0,
      exp: 1.2, bloom: 1.6, thr: 0.8, vig: 0.5, sat: 1.1, aoR: 0.6, streak: 0.5, key: 0.0096, ae: 0.4,
      volDen: 0.04, volH: 0.02, volG: 0.35, volNoise: 0.7, volSun: 0, volAmb: 0.25, volFar: 70, volPL: 0.15, refl: { p: [0, 3, 8], min: [-16, -0.1, -11], max: [16, 16, 47], t: 20 } },
    envAt(t, e) {
      const b = (t - SONG) / BEAT, pulse = t > SONG && t < SONG + 32 * BEAT ? Math.pow(1 - (b - Math.floor(b)), 3) : 0;
      e.lights = [[0, 6, -2, 14, ...mul(hex('#ffcf9a'), 4 + pulse * 2)], [-6, 6, -3, 12, ...hex('#ff5fae', 2.5)], [6, 6, -3, 12, ...hex('#6fb6ff', 2.5)], [0, 3, -9, 10, ...mul(hex('#ffcf7a'), 3)], [0, 8, 12, 16, 0.25, 0.2, 0.22]];
      this._pulse = pulse;
      e.shadowLights = [[0, 0, -1, 0.25, 100]];
      if (cc.spots) e.spots = cc.spots.map(q => [...q.a, ...q.d, 0.993, q.r, ...mul(q.c, 40 * (q.g ? 0.55 + 0.45 * pulse : 1 - 0.45 * pulse))]);
    },
    cam: F.track([[0, [0, 7, 44], [0, 3, -4], 40], [16, [-3, 5.5, 26], [0, 3, -5], 38], [23, [-1.6, 4.3, 15], [0, 3.2, -4], 34], [32, [-0.6, 2.95, 4.4], [0, 2.78, -1.6], 30]]),
    draw(t, R) {
      R.boxes(cc.mesh); R.boxes(cc.crowd);
      const p = this._pulse || 0;
      if (cc.band) R.people(cc.band, { beat: p }); if (cc.folk) R.people(cc.folk, { beat: p }); if (cc.kit) R.props(cc.kit, { beat: p });
      R.beams(cc.bA, { fade: (0.55 + 0.45 * p) * 0.25 }); R.beams(cc.bB, { fade: (0.55 + 0.45 * (1 - p)) * 0.25 });
      R.points(cc.haze, { twinkle: 1, drift: [0.02, 0.01, 0] }); R.points(cc.phones, { twinkle: 0.5 });
    },
    say: [[2, 'Every December, a free concert.', 'big l'], [8.5, 'Since 2001, in the town hall.', 'line bl'], [15, 'On stage, a different school band each year.', 'line bl'], [23, '“We had never played to more than our parents.”|Student drummer, 2019', 'quote bl']],
    print: [[2.3, 'FREE CONCERTS', '24'], [8.8, 'SINCE', '2001'], [9.4, 'TICKETS', 'FREE']],
    sound(S) {
      S.bed('pink', 0, 6, { type: 'bandpass', f: 500, q: 0.5, g: 0.04, fi: 1, fo: 2 });
      const bar = 4 * BEAT;
      PROG.forEach((c, i) => { const t = SONG + i * bar; S.chord(c, t, bar + 0.2, { g: 0.03, atk: 0.4, rel: 1, cut: 1800 }); for (let k = 0; k < 4; k++) S.bass(c[0], t + k * BEAT, BEAT * 0.8, { g: 0.1 }); });
      for (let k = 0; k < 32; k++) { const t = SONG + k * BEAT; if (k % 2 === 0) S.kick(t, 0.3); else if (k >= 4) S.snare(t, 0.1); if (k >= 8) { S.hat(t + BEAT / 2, 0.03); S.hat(t, 0.02); } }
      MEL.forEach(([b, m, d]) => S.lead(m, SONG + b * BEAT, d * BEAT * 0.95, { g: 0.03 }));
      MEL.forEach(([b, m]) => S.bell(m + 12, SONG + b * BEAT, { g: 0.008, dec: 1 }));
      const end = SONG + 32 * BEAT;
      S.chord(CH.Hi, end, 6, { g: 0.04, atk: 0.2, cut: 2200 }); S.boom(end, { g: 0.3 });
      S.applause(end + 0.3, 8, 0.05);
    },
  });

  /* 13. Giving back */
  const tr = {}, TER = { amp: 4, freq: 0.035, tilt: [0, -0.12] }, GRA = hex('#3f6b2a'), GRB = hex('#6b8a3a'), WIND = [0.8, -0.6];
  S.push({
    id: 'trees', dur: 26, trans: { mode: 'flash', dur: 2.4, flash: [1, 0.85, 0.6] },
    build() {
      const r = F.rng(101), L = [], greens = ['#2e5a2a', '#3c6b2e', '#24502f', '#4a7a32'].map(c => hex(c));
      const start = [-25, -6];
      let n = 0;
      const plants = [], kit = [], crew = [], spots = [], KINDS = ['sapling', 'sapling', 'sapling', 'strap', 'shrub', 'tuft', 'strap', 'sapling', 'shrub'];
      while (n < 1000) {
        const x = -32 + r() * 64, z = -62 + r() * 60, y = F.H(x, z, TER);
        const t0 = 2 + Math.hypot(x - start[0], z - start[1]) * 0.17 + r() * 0.6;
        spots.push([x, z, 0.42 + ((n * 0.618034) % 1) * 0.18]);   // spot-sprayed circle, done weeks before planting day
        if (HAS('props')) kit.push({ p: [x, y, z], ry: r() * 6.28, kind: 'treeguard', t0: t0 - 0.7, seed: n });
        else P(L, [x + 0.12, y, z], [0.1, 0.45, 0.1], hex('#e9e4d6'), { a: [t0 - 0.7, 0.4, r(), 1] });
        if (HAS('foliage')) { const kind = pick(r, KINDS); plants.push({ p: [x, y, z], kind, h: kind === 'tuft' ? 1.1 + r() * 0.8 : kind === 'strap' ? 0.8 + r() * 0.6 : 0.7 + r() * 0.8, ry: r() * 6.28, seed: n, t0, tint: pick(r, greens) }); }
        else W.tree(L, x, y, z, 0.8 + r() * 0.7, t0, greens[(r() * 4) | 0]);
        n++;
      }
      if (HAS('foliage')) {
        // the bush already there: mature trees and tuft trees on the hills behind and beside the planting
        for (let i = 0; i < 70; i++) {
          const a = r(), x = a < 0.5 ? -90 + r() * 180 : (r() < 0.5 ? -1 : 1) * (40 + r() * 45), z = a < 0.5 ? -128 + r() * 60 : -110 + r() * 120;
          if (Math.abs(x) < 36 && z > -68) continue;
          const kind = r() < 0.7 ? 'tree' : 'tuft';
          plants.push({ p: [x, F.H(x, z, TER), z], kind, h: kind === 'tree' ? 7 + r() * 7 : 3 + r() * 3, ry: r() * 6.28, seed: 5000 + i });
        }
      }
      for (let i = 0; i < 28; i++) {
        const x = -28 + r() * 56, z = -50 + r() * 46, y = F.H(x, z, TER), ry = r() * 6, vc = r() < 0.5 ? hex('#ff7a1a') : hex('#e6e23a');
        if (!HAS('people')) { W.person(L, x, y, z, ry, vc, { k: 0.95 }); continue; }
        const pose = pick(r, ['dig', 'dig', 'plant', 'plant', 'carry', 'stand']);
        crew.push(folk(r, [x, y, z], ry, pose, { vest: 1, vestColor: vc, top: pick(r, [hex('#2b3442'), hex('#3d3d40'), hex('#55606e'), hex('#7a2f2f'), hex('#2f4a36')]), sleeves: 1 }));
        if (HAS('props')) {
          const side = [x + Math.cos(ry) * 0.55, z + Math.sin(ry) * 0.55];
          if (pose === 'plant') kit.push({ p: [side[0], F.H(side[0], side[1], TER), side[1]], ry: r() * 6.28, kind: 'planterbag', seed: 900 + i });
          if (pose === 'stand' || pose === 'dig') kit.push({ p: [side[0], F.H(side[0], side[1], TER), side[1]], ry: r() * 6.28, kind: 'spade', seed: 900 + i });
          if (r() < 0.25) { const cx = x - Math.cos(ry) * 0.9, cz = z - Math.sin(ry) * 0.9; kit.push({ p: [cx, F.H(cx, cz, TER), cz], ry: r() * 6.28, kind: 'seedlingcrate', seed: 950 + i }); }
        }
      }
      if (HAS('props')) for (const [x, z] of [[-18, -12], [9, -34]]) kit.push({ p: [x, F.H(x, z, TER), z], ry: r() * 6.28, kind: 'wheelbarrow' });
      tr.mesh = F.boxes(L);
      tr.plants = plants.length ? F.foliage(plants, { variants: 6, stalks: false }) : null;   // young plants in winter: no flower stalks
      tr.kit = kit.length ? F.props(kit) : null;
      tr.crew = crew.length ? F.people(crew, { lod: 0 }) : null;
      tr.grass = HAS('grass') ? F.grass({ area: [-90, -130, 90, 30], ter: TER, h: 0.32, colA: GRA, colB: GRB, windDir: WIND, spots }) : null;
    },
    env: { zen: hex('#5a8fd6'), hor: hex('#f3d9b4'), gndSky: hex('#8a9a6a'), sunDir: [0.75, 0.2, 0.35], sunCol: [3.2, 2.4, 1.5], sunSize: 0.0018, glow: 1.2, clouds: 0.35, cloudCol: hex('#f0e2d0', 1.0), cloudH: 800,
      sky: [0.28, 0.34, 0.46], gnd: [0.1, 0.1, 0.06], fog: hex('#e8d9c0'), fogDen: 0.007, fogH: 0.03, shadow: { n: 3, far: 170, ext: 30 }, shBias: 0.0006, exp: 0.92, bloom: 0.8, vig: 0.38, dof: 0.5, focY: 0.45, focW: 0.35, sat: 1.1, con: 1.08, aoR: 0.6, rays: 0.3, key: 0.28, ae: 0.6, volDen: 0.0025, volH: 0.02, volG: 0.75, volNoise: 0.35, volSun: 1, volAmb: 0.2, volFar: 120,
      atmo: 1, mie: 1.3, fogSky: 0.8, sunScale: 1.8, cloudCov: 0.4, cloudBase: 1.3, cloudTop: 3.0, cloudSh: 0.5 },
    cam: F.track([[0, [-14, 3, 14], [0, 2, -20], 42], [13, [0, 9, 10], [2, 3, -25], 44], [26, [12, 18, 8], [0, 4, -30], 46]]),
    draw(t, R) {
      if (tr.grass) R.grass(tr.grass, { wind: 0.6 });   // before the ground, so depth hides the ground behind the blades
      R.terrain({ o: [-240, -400], s: [480, 460], ...TER, colA: GRA, colB: GRB, meadow: tr.grass ? [4, 14] : null, mask: tr.grass && tr.grass.mask, windDir: WIND });
      R.boxes(tr.mesh);
      if (tr.plants) R.foliage(tr.plants, { wind: 0.6 });
      if (tr.kit) R.props(tr.kit, {});
      if (tr.crew) R.people(tr.crew, {});
    },
    say: [[2, 'Giving back.', 'big l'], [7.5, 'Every winter, the team plants trees along a farm stream.', 'line bl'], [16.5, 'Old laptops, rebuilt and given to schools that need them.', 'line bl']],
    print: [[8, 'TREES PLANTED', '4,000']],
    sound(S) {
      for (let i = 0; i < 30; i++) S.chirp(Math.random() * 25, { g: 0.01 });
      S.bed('pink', 0, 26, { type: 'highpass', f: 3000, g: 0.006 });
      const arp = [CH.D, CH.G, CH.A];
      arp.forEach((c, i) => { const t = i * 8.5; S.chord(c, t, 9, { g: 0.022, cut: 1300 }); for (let k = 0; k < 17; k++) S.pluck(c[1 + (k % 4)] + 12, t + 0.5 + k * 0.5, { g: 0.03 }); });
    },
  });

  /* 14. Back to the start */
  const hm = {};
  S.push({
    id: 'home', dur: 14, trans: { mode: 'dissolve', dur: 2.6, flash: [1, 0.7, 0.4] },
    build() {
      const r = F.rng(111), L = [];
      for (const s of street.slots) {
        const n = Math.max(1, Math.floor(s.w / 3.2));
        for (let k = 0; k < n; k++) { const z = s.zc - s.w / 2 + (k + 0.5) * (s.w / n), on = 1.5 + Math.abs(z) * 0.05 + r() * 1.5; if (s.h > 5) P(L, [s.sx * 8.96, 4.3, z], [0.06, 1.3, 1.4], hex('#0c0e12'), { m: [6, 4, 0.9, 2], e: [...mul(WARM, 3 + r() * 3), on] }); }
      }
      hm.mesh = F.boxes(L);
    },
    env: streetEnv,
    envAt(t, e) { const cp = this.cam(t).p; e.lights = streetLights(cp, 1); e.spots = streetSpots(cp); e.shadowLights = LAMPSH; },
    cam: F.track([[0, [5.2, 4.5, -3.8], [9, 4.4, 0], 30], [6, [2, 8, -14], [8, 4, 0], 38], [14, [-14, 34, -48], [6, 2, -6], 44]]),
    draw(t, R) { R.boxes(street.mesh, { time: 40 }); R.boxes(hm.mesh); if (street.carMesh) R.vehicles(street.carMesh, {}); R.points(street.glow, { time: 40, mirror: 0, mirrorK: 0.45 }); R.points(street.glow, { time: 40 }); drawSigns(R); },
    say: [[2, 'It started with twelve square metres', 'line c'], [6.6, 'and one light.', 'line c']],
    print: [],
    sound(S) {
      S.bed('brown', 0, 14, { f: 240, g: 0.12 });
      [59, 66, 64, 62].forEach((m, i) => S.piano(m, 1 + i * 1.6, { g: 0.05 }));
      S.chord(CH.Bm, 0, 7, { g: 0.026 }); S.chord(CH.G, 6.5, 8, { g: 0.028 });
      S.whoosh(5, 8, { g: 0.08, f0: 150, f1: 900, f2: 400, p0: 0, p1: 0, wet: 0.6 });
    },
  });

  /* 15. All the lights */
  S.push({
    id: 'finale', dur: 24, trans: { mode: 'luma', dur: 2.6 },
    build() {
      const b = [], p = [];
      STORES.filter(st => st.key).forEach((st, i) => {
        const x = st.x, z = st.z, t0 = 0.8 + i * 0.28, gy = Math.max(nation.land.H(x, z), 0);
        b.push({ a: [x, gy + 0.05, z], b: [x, gy + 20, z], w: [1.6, 0.2], c: mul(ACC, 1.3), t: t0 });
        p.push({ p: [x, gy + 0.12, z], c: mul(ACC, 6), s: 0.7, t: t0 });
      });
      this.beams = F.beams(b); this.pts = F.points(p);
    },
    env: { zen: hex('#01030a'), hor: hex('#0a1124'), gndSky: hex('#020306'), stars: 0.9, ocean: 1, water: [0.001, 0.003, 0.007], sunDir: [-0.45, 0.32, -0.83], sunCol: [0.2, 0.23, 0.34], glow: 0.4,
      sky: [0.012, 0.014, 0.024], gnd: [0, 0, 0], fog: hex('#050812'), fogDen: 0.0005, atmo: 1, night: 1, alt: 3, skyK: 0.12, fogSky: 0.3, exp: 1.3, bloom: 1.7, thr: 0.7, vig: 0.5, near: 0.5, far: 4000, ao: 0, streak: 0.14 },
    envAt(t, e) { e.fade = smooth(19.5, 23.8, t); },
    cam: F.track([[0, [-10, 156, 136], [-14, 0, 4], 40], [24, [-16, 146, 124], [-15, 0, 2], 38]]),
    draw(t, R) {
      R.mesh(nation.land.mesh, { rough: 0.85, detail: 1.6, bump: 0.03, clip: 0 }); R.points(nation.lights, { minPx: 0.9, time: t + 30 }); R.points(nation.first, { twinkle: 0.6, time: 10 });
      R.beams(this.beams); R.points(this.pts, { twinkle: 0.3 });
    },
    say: [[1.2, '17 stores. One country.', 'line cl', 7.4], [8, 'Fernwick', 'logo cl', 21.5], [12.6, 'Since 1991 · Owned by its staff', 'place cbl', 21.5]],
    print: [[9.5, { total: ['FIX IT FIRST', 'SINCE 1991'], thanks: 'THANK YOU · COME AGAIN' }], [18.2, { tear: 1 }]],
    sound(S) {
      S.chord(CH.D, 0, 8.5, { g: 0.03 }); S.chord(CH.A, 6, 3, { g: 0.03 });
      S.chord(CH.D, 8, 14, { g: 0.04, cut: 1800, rel: 5 }); S.chord(CH.Hi, 8, 14, { g: 0.018, cut: 2600, rel: 5, sub: false });
      S.boom(8, { g: 0.35 }); [62, 69, 74, 78, 81].forEach((m, i) => S.bell(m, 8.05 + i * 0.12, { g: 0.035, dec: 4 }));
    },
  });

  return S;
})();
