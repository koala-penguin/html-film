'use strict';
/* props.js: props for the film engine (API: references/modules.md in the html-film skill).
   F.props(list) builds each kind once from cylinders, lathes, rounded boxes and extruded outlines (with per-vertex
   colour and material: roughness, metalness, translucency, emission) and instances it. R.props(h, { time, beat })
   draws in 'shadow', 'z' and 'main'. Kinds: guitar, bass, drumkit, keyboard, micstand, amp, wedge, spade, treeguard,
   planterbag, seedlingcrate, wheelbarrow. list item: { p, ry, kind, scale, color, seed, t0 } (local forward +Z). */
(() => {
  const { gl, program, set, useLit, buf, attr, NOISE, LIGHT, Z_FS, DEPTH_FS } = F.ext;
  const R = F.R, hex = F.hex;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // material: [rough, metal, translucency, emission]
  const MAT = { lacquer: [0.12, 0, 0, 0], chrome: [0.12, 1, 0, 0], brass: [0.28, 1, 0, 0], plastic: [0.55, 0, 0, 0], rubber: [0.85, 0, 0, 0], wood: [0.6, 0, 0, 0],
    head: [0.7, 0, 0.2, 0], cloth: [0.95, 0, 0, 0], steel: [0.35, 1, 0, 0], soil: [0.95, 0, 0, 0], leaf: [0.55, 0, 0.4, 0], fluted: [0.5, 0, 0.55, 0], led: [0.3, 0, 0, 3] };

  function MB() { return { v: [], i: [] }; }
  function V(m, p, n, c, mt) { m.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], mt[0], mt[1], mt[2], mt[3]); return m.v.length / 13 - 1; }
  // lathe around axis from c along dir: profile [[along, radius], ...], segs; flat ends optional (caps)
  function lathe(m, c, dir, prof, segs, col, mt, caps = true) {
    const d = nrm(dir), ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = nrm(crs(d, ref)), w = crs(d, u), rows = [];
    for (let k = 0; k < prof.length; k++) {
      const [s, r] = prof[k], s0 = prof[Math.max(k - 1, 0)], s1 = prof[Math.min(k + 1, prof.length - 1)];
      const slope = (s1[1] - s0[1]) / Math.max(1e-6, s1[0] - s0[0]), row = [];
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * Math.PI * 2, o = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
        row.push(V(m, add(add(c, mul(d, s)), mul(o, r)), nrm(sub(o, mul(d, slope))), col, mt));
      }
      rows.push(row);
    }
    for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < segs; j++) { const a = rows[k][j], b = rows[k][j + 1], cc = rows[k + 1][j], dd = rows[k + 1][j + 1]; m.i.push(a, cc, b, b, cc, dd); }
    if (caps) for (const [k, sg] of [[0, -1], [prof.length - 1, 1]]) {
      const [s, r] = prof[k]; if (r <= 0) continue;
      const ctr = V(m, add(c, mul(d, s)), mul(d, sg), col, mt), ring = [];
      for (let j = 0; j <= segs; j++) { const a = (j / segs) * Math.PI * 2, o = add(mul(u, Math.cos(a)), mul(w, Math.sin(a))); ring.push(V(m, add(add(c, mul(d, s)), mul(o, r)), mul(d, sg), col, mt)); }
      for (let j = 0; j < segs; j++) m.i.push(ctr, ring[j], ring[j + 1]);
    }
  }
  const cyl = (m, c, dir, r, h, segs, col, mt, caps = true) => lathe(m, c, dir, [[0, r], [h, r]], segs, col, mt, caps);
  // box centred at c with size s, rotated by ry about Y and rx about X; bevel by splitting nothing (flat faces)
  function box(m, c, s, col, mt, ry = 0, rx = 0) {
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const rot = p => { const y1 = p[1] * cx - p[2] * sx, z1 = p[1] * sx + p[2] * cx; return [p[0] * cy + z1 * sy, y1, -p[0] * sy + z1 * cy]; };
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const a = Math.abs(n[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0], b = crs(n, a), q = [];
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) q.push(V(m, add(c, rot([0, 1, 2].map(i => (n[i] + a[i] * x + b[i] * y) * s[i] * 0.5))), rot(n), col, mt));
      m.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  // extrude a closed outline (x, y points, star-shaped about its centroid) along z by depth, centred at c
  function extrude(m, c, pts, depth, col, mt, sideCol) {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cyy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    for (const sg of [1, -1]) {
      const z = (sg * depth) / 2, ctr = V(m, add(c, [cx, cyy, z]), [0, 0, sg], col, mt), ring = pts.map(p => V(m, add(c, [p[0], p[1], z]), [0, 0, sg], col, mt));
      for (let k = 0; k < pts.length; k++) m.i.push(ctr, ring[k], ring[(k + 1) % pts.length]);
    }
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length], n = nrm([b[1] - a[1], -(b[0] - a[0]), 0]);
      const q = [[a, -1], [b, -1], [b, 1], [a, 1]].map(([p, s]) => V(m, add(c, [p[0], p[1], (s * depth) / 2]), n, sideCol || col, mt));
      m.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  const outline = (fn, n) => Array.from({ length: n }, (_, k) => fn((k / n) * Math.PI * 2));

  /* ---------- the kinds ---------- */
  function guitarBody(m, body, neckLen, bassy) {
    // double-cutaway body in the local XY plane (neck toward +x), facing +z
    const sh = a => { const x = Math.cos(a), y = Math.sin(a); let r = 0.2 * (1 + 0.18 * Math.cos(2 * a)) * (1 - 0.18 * Math.exp(-((a - 1.05) ** 2) * 18) - 0.22 * Math.exp(-((a - 5.25) ** 2) * 18)); if (x < 0) r *= 1.15; return [x * r * 1.25, y * r * 0.95]; };
    extrude(m, [0, 0, 0], outline(sh, 40), 0.045, body, MAT.lacquer, mul(body, 0.8));
    extrude(m, [0.02, -0.02, 0.0235], outline(a => [Math.cos(a) * 0.12 - 0.03, Math.sin(a) * 0.09], 24), 0.002, hex('#e8e4da'), MAT.plastic);
    for (const x of [-0.02, 0.06]) box(m, [x, 0.0, 0.026], [0.03, 0.075, 0.008], hex('#151515'), MAT.plastic);
    box(m, [-0.12, 0.0, 0.026], [0.02, 0.08, 0.006], hex('#bdbdbd'), MAT.chrome);
    box(m, [0.2 + neckLen / 2, 0.0, 0.01], [neckLen, bassy ? 0.05 : 0.046, 0.024], hex('#7a4a22'), MAT.wood);
    box(m, [0.2 + neckLen / 2, 0.0, 0.0235], [neckLen, bassy ? 0.044 : 0.04, 0.003], hex('#2a1a10'), MAT.wood);
    box(m, [0.2 + neckLen + 0.08, 0.012, 0.008], [0.17, 0.07, 0.018], body, MAT.lacquer);
    for (let k = 0; k < (bassy ? 4 : 6); k++) cyl(m, [0.2 + neckLen + 0.02 + k * 0.022, 0.05, 0.008], [0, 1, 0], 0.005, 0.025, 6, hex('#cfcfcf'), MAT.chrome);
    for (let k = 0; k < (bassy ? 4 : 6); k++) box(m, [0.04 + neckLen * 0.5, -0.012 + k * 0.006, 0.0255], [neckLen + 0.32, 0.0012, 0.0012], hex('#d8d8d8'), MAT.chrome);
  }
  function build(kind, seed) {
    const m = MB(), r = F.rng(seed * 31 + 7);
    if (kind === 'guitar' || kind === 'bass') {
      const g = MB(), col = kind === 'bass' ? hex(['#141414', '#e9e4d8', '#1d3c6e'][seed % 3]) : hex(['#9c1b1b', '#d8d2c4', '#1a1a1a', '#c76a1d'][seed % 4]);
      guitarBody(g, col, kind === 'bass' ? 0.82 : 0.6, kind === 'bass');
      // tilt the neck up 25 degrees, toward the player's left (+x)
      const a = 0.44, c = Math.cos(a), s = Math.sin(a);
      for (let k = 0; k < g.v.length; k += 13) {
        const x = g.v[k], y = g.v[k + 1], nx = g.v[k + 3], ny = g.v[k + 4];
        m.v.push(x * c - y * s, x * s + y * c, g.v[k + 2], nx * c - ny * s, nx * s + ny * c, ...g.v.slice(k + 5, k + 13));
      }
      m.i.push(...g.i);
      cyl(m, [-0.25, 0.0, -0.01], [1, 0.9, 0], 0.012, 0.95, 6, hex('#151515'), MAT.cloth, false);
    } else if (kind === 'micstand') {
      lathe(m, [0, 0, 0], [0, 1, 0], [[0, 0.15], [0.018, 0.14], [0.03, 0.02]], 20, hex('#1a1a1a'), MAT.plastic);
      cyl(m, [0, 0.02, 0], [0, 1, 0], 0.011, 1.38, 8, hex('#2a2a2a'), MAT.steel);
      cyl(m, [0, 1.4, 0], [0, 0.35, 1], 0.009, 0.2, 8, hex('#2a2a2a'), MAT.steel);
      lathe(m, [0, 1.46, 0.18], [0, 0.35, 1], [[0, 0.012], [0.09, 0.016], [0.1, 0.024], [0.16, 0.026], [0.18, 0.0]], 12, hex('#3a3a3a'), MAT.steel);
    } else if (kind === 'keyboard') {
      for (const s of [-1, 1]) { box(m, [0, 0.42, 0], [0.04, 0.95, 0.04], hex('#222'), MAT.steel, 0, s * 0.62); }
      box(m, [0, 0.82, 0], [1.25, 0.1, 0.34], hex('#141416'), MAT.plastic);
      box(m, [0, 0.872, 0.06], [1.18, 0.012, 0.16], hex('#e8e6e0'), MAT.plastic);
      for (let k = 0; k < 36; k++) { const o = k % 7; if (o === 2 || o === 6) continue; box(m, [-0.57 + k * 0.0328 + 0.016, 0.884, 0.035], [0.018, 0.014, 0.1], hex('#0c0c0c'), MAT.plastic); }
      box(m, [0.4, 0.875, -0.1], [0.3, 0.004, 0.06], hex('#0a1a2a'), MAT.led);
      for (let k = 0; k < 6; k++) cyl(m, [-0.5 + k * 0.05, 0.872, -0.1], [0, 1, 0], 0.01, 0.015, 8, hex('#888'), MAT.chrome);
    } else if (kind === 'drumkit') {
      const shell = hex(['#7a1015', '#10203a', '#1b1b1b'][seed % 3]), hoop = hex('#c8c8c8'), headC = hex('#e8e4da');
      const drum = (c, dir, rad, depth) => {
        cyl(m, c, dir, rad, depth, 24, shell, MAT.lacquer, false);
        const d = nrm(dir);
        for (const s of [0, depth]) { lathe(m, add(c, mul(d, s - 0.008)), dir, [[0, rad + 0.006], [0.016, rad + 0.006]], 24, hoop, MAT.chrome, false); }
        lathe(m, c, dir, [[0, 0], [0.0005, rad]], 24, headC, MAT.head, false);
        lathe(m, add(c, mul(d, depth)), dir, [[0, 0], [0.0005, rad]], 24, headC, MAT.head, false);
      };
      const stand = (base, top) => { cyl(m, base, sub(top, base), 0.012, Math.hypot(...sub(top, base)), 6, hoop, MAT.chrome, false); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283; cyl(m, base, [Math.cos(a), -0.6, Math.sin(a)], 0.008, 0.32, 5, hoop, MAT.chrome, false); } };
      const cymbal = (c, rad, tilt) => lathe(m, c, [Math.sin(tilt), 1, 0], [[0, 0], [0.004, 0.05], [0.012, 0.06], [0.0, rad]], 28, hex('#b08a3a'), MAT.brass, false);
      drum([0, 0.3, -0.25], [0, 0, 1], 0.28, 0.45);
      drum([0.08, 0.55, 0.36], [0.15, 1, 0.3], 0.18, 0.13); stand([0.08, 0.26, 0.4], [0.08, 0.55, 0.36]);
      drum([-0.18, 0.82, 0.02], [-0.2, 1, 0.35], 0.14, 0.2); drum([0.2, 0.84, 0.02], [0.2, 1, 0.35], 0.16, 0.22);
      drum([-0.48, 0.25, 0.3], [0, 1, 0], 0.2, 0.38); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; cyl(m, [-0.48 + Math.cos(a) * 0.21, 0.0, 0.3 + Math.sin(a) * 0.21], [0, 1, 0], 0.008, 0.3, 5, hoop, MAT.chrome, false); }
      stand([0.45, 0.55, 0.45], [0.45, 1.0, 0.45]); cymbal([0.45, 1.0, 0.45], 0.18, 0); cymbal([0.45, 0.975, 0.45], 0.18, 0);
      stand([0.55, 0.6, 0.1], [0.55, 1.42, 0.1]); cymbal([0.55, 1.42, 0.1], 0.23, -0.3);
      stand([-0.55, 0.6, -0.05], [-0.55, 1.25, -0.05]); cymbal([-0.55, 1.25, -0.05], 0.26, 0.25);
      lathe(m, [0, 0, 0.75], [0, 1, 0], [[0, 0.16], [0.03, 0.03], [0.45, 0.03], [0.47, 0.17], [0.55, 0.17], [0.56, 0]], 16, hex('#151515'), MAT.rubber);
    } else if (kind === 'amp') {
      box(m, [0, 0.27, 0], [0.62, 0.54, 0.3], hex('#151515'), MAT.rubber);
      box(m, [0, 0.24, 0.151], [0.56, 0.36, 0.004], hex('#3a3632'), MAT.cloth);
      box(m, [0, 0.47, 0.151], [0.56, 0.06, 0.004], hex('#202020'), MAT.plastic);
      for (let k = 0; k < 6; k++) cyl(m, [-0.2 + k * 0.06, 0.47, 0.152], [0, 0, 1], 0.009, 0.012, 8, hex('#ddd'), MAT.chrome);
      box(m, [0.24, 0.47, 0.153], [0.012, 0.012, 0.004], hex('#ff2a10'), MAT.led);
      box(m, [0, 0.545, 0], [0.18, 0.02, 0.03], hex('#111'), MAT.rubber);
    } else if (kind === 'wedge') {
      extrude(m, [0, 0, 0], [[-0.25, 0], [0.25, 0], [0.2, 0.34], [-0.05, 0.34]].map(p => [p[0], p[1]]), 0.55, hex('#141414'), MAT.rubber);
      // turn it so the angled grille faces local +z (the performer, once placed with ry = PI at the stage front)
      for (let k = 0; k < m.v.length; k += 13) { const x = m.v[k], z = m.v[k + 2], nx = m.v[k + 3], nz = m.v[k + 5]; m.v[k] = -z; m.v[k + 2] = x; m.v[k + 3] = -nz; m.v[k + 5] = nx; }
      box(m, [0, 0.2, 0.14], [0.5, 0.26, 0.004], hex('#2c2a28'), MAT.cloth, 0, -0.95);
    } else if (kind === 'spade') {
      const lean = 0.18;
      const dir = [0, 1, Math.sin(lean)];
      cyl(m, [0, -0.05, 0], dir, 0.017, 0.82, 8, hex('#9a7048'), MAT.wood);
      const top = add([0, -0.05, 0], mul(nrm(dir), 0.82));
      box(m, add(top, [0, 0.07, 0.012]), [0.13, 0.03, 0.03], hex('#222'), MAT.plastic, 0, -lean);
      for (const s of [-1, 1]) box(m, add(top, [s * 0.055, 0.035, 0.006]), [0.02, 0.08, 0.025], hex('#222'), MAT.plastic, 0, -lean);
      box(m, [0, -0.08, -0.012], [0.19, 0.27, 0.006], hex('#7d8186'), MAT.steel, 0, -lean);
    } else if (kind === 'treeguard') {
      // corrugated plastic sleeve: one 600 mm sheet folded into a triangle round 3 rounded corners, 3.5 mm walls with a top edge,
      // a slight lean; 3 bamboo stakes inside the corners. The material slot w carries -(1 + arc length) so the shader
      // can draw the flutes (MAT.fluted translucency, see the FS)
      const side = 0.2, H = 0.45 + r() * 0.13, t = 0.0035, rc = 0.009, lean = [(r() - 0.5) * 0.08, (r() - 0.5) * 0.08];
      const col = hex(['#c9cdc2', '#ccd2c6', '#c4c9c0'][seed % 3]), R0 = side / Math.sqrt(3), path = [];
      for (let k = 0; k < 3; k++) {
        // corner k at angle a, the fold an arc of 120 degrees round a centre pulled in by rc
        const a = (k / 3) * Math.PI * 2 + 0.3, cc = [Math.cos(a) * (R0 - 2 * rc), Math.sin(a) * (R0 - 2 * rc)];
        for (let j = 0; j <= 4; j++) { const b = a - Math.PI / 3 + (j / 4) * (2 * Math.PI / 3); path.push([cc[0] + Math.cos(b) * rc, cc[1] + Math.sin(b) * rc, Math.cos(b), Math.sin(b)]); }
      }
      path.push(path[0]);
      let u = 0;
      const top = (x, z) => [x + lean[0] * H, H, z + lean[1] * H], rows = [];
      for (let k = 0; k < path.length; k++) {
        const [x, z, nx, nz] = path[k];
        if (k) u += Math.hypot(x - path[k - 1][0], z - path[k - 1][1]);
        const mt = [0.5, 0, 0.6, -1 - u], o = t / 2;
        rows.push([V(m, [x + nx * o, -0.02, z + nz * o], [nx, 0, nz], col, mt), V(m, top(x + nx * o, z + nz * o), [nx, 0, nz], col, mt),
          V(m, [x - nx * o, -0.02, z - nz * o], [-nx, 0, -nz], mul(col, 0.8), mt), V(m, top(x - nx * o, z - nz * o), [-nx, 0, -nz], mul(col, 0.8), mt),
          V(m, top(x + nx * o, z + nz * o), [0, 1, 0], col, [0.6, 0, 0.3, 0]), V(m, top(x - nx * o, z - nz * o), [0, 1, 0], col, [0.6, 0, 0.3, 0])]);
      }
      for (let k = 0; k < rows.length - 1; k++) {
        const A = rows[k], B = rows[k + 1];
        m.i.push(A[0], B[0], A[1], A[1], B[0], B[1], A[2], A[3], B[2], A[3], B[3], B[2], A[4], B[4], A[5], A[5], B[4], B[5]);
      }
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.3, x = Math.cos(a) * (R0 - 2.4 * rc), z = Math.sin(a) * (R0 - 2.4 * rc), L = 0.8 + r() * 0.2;
        const dir = [lean[0] * 0.8 + (r() - 0.5) * 0.03, 1, lean[1] * 0.8 + (r() - 0.5) * 0.03], bam = mul(hex('#b39a5c'), 0.85 + r() * 0.3);
        lathe(m, [x, -0.15, z], dir, [[0, 0.0065], [L * 0.5, 0.006], [L, 0.0048]], 6, bam, MAT.wood, true);
        for (let n = 1; n < 4; n++) lathe(m, add([x, -0.15, z], mul(nrm(dir), (L * n) / 4)), dir, [[0, 0.0072 - n * 0.0005], [0.012, 0.0072 - n * 0.0005]], 6, mul(bam, 0.8), MAT.wood, false);
      }
    } else if (kind === 'planterbag') {
      lathe(m, [0, 0, 0], [0, 1, 0], [[0, 0.0], [0.005, 0.1], [0.05, 0.108], [0.1, 0.1], [0.14, 0.11], [0.18, 0.105], [0.19, 0.095]], 14, hex('#121212'), MAT.plastic, false);
      lathe(m, [0, 0.17, 0], [0, 1, 0], [[0, 0], [0.002, 0.095]], 14, hex('#3a2616'), MAT.soil, false);
      for (let k = 0; k < 7; k++) { const a = r() * 6.28; box(m, [Math.cos(a) * 0.03, 0.24, Math.sin(a) * 0.03], [0.07, 0.006, 0.025], hex('#2f5a22'), MAT.leaf, a, 0.7 + r() * 0.4); }
    } else if (kind === 'seedlingcrate') {
      box(m, [0, 0.012, 0], [0.46, 0.024, 0.34], hex('#161616'), MAT.plastic);
      for (const [x, z, w, d] of [[0, 0.165, 0.46, 0.012], [0, -0.165, 0.46, 0.012], [0.225, 0, 0.012, 0.34], [-0.225, 0, 0.012, 0.34]]) box(m, [x, 0.06, z], [w, 0.12, d], hex('#161616'), MAT.plastic);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const x = -0.165 + i * 0.11, z = -0.1 + j * 0.1;
        cyl(m, [x, 0.02, z], [0, 1, 0], 0.045, 0.09, 8, hex('#0e0e0e'), MAT.plastic);
        for (let k = 0; k < 5; k++) { const a = r() * 6.28; box(m, [x + Math.cos(a) * 0.02, 0.15, z + Math.sin(a) * 0.02], [0.05, 0.005, 0.02], hex('#3d6b28'), MAT.leaf, a, 0.6 + r() * 0.6); }
      }
    } else if (kind === 'wheelbarrow') {
      const tray = hex(['#2e6a3a', '#c8501c'][seed % 2]);
      lathe(m, [0, 0.42, 0.05], [0, 1, 0], [[0, 0.2], [0.24, 0.36]], 16, tray, [0.4, 0.6, 0, 0], false);
      cyl(m, [0, 0.2, 0.62], [1, 0, 0], 0.2, 0.08, 16, hex('#151515'), MAT.rubber);
      cyl(m, [-0.04, 0.2, 0.62], [1, 0, 0], 0.08, 0.085, 10, hex('#9a9a9a'), MAT.steel);
      for (const s of [-1, 1]) { cyl(m, [s * 0.22, 0.38, -0.75], [-s * 0.15, 0.1, 1.4], 0.016, 1.4, 6, hex('#555'), MAT.steel, false); cyl(m, [s * 0.2, 0.0, -0.2], [0, 1, 0.1], 0.012, 0.42, 6, hex('#555'), MAT.steel, false); }
      for (const s of [-1, 1]) box(m, [s * 0.25, 0.42, -0.78], [0.035, 0.035, 0.14], hex('#141414'), MAT.rubber);
    }
    return { v: new Float32Array(m.v), i: m.v.length / 13 > 65535 ? new Uint32Array(m.i) : new Uint16Array(m.i), big: m.v.length / 13 > 65535 };
  }

  /* ---------- shaders ---------- */
  const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec4 aM;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB;
uniform mat4 uVP; uniform float uTime, uBeat;
out vec3 vW, vN, vC, vL; out vec4 vM;
void main(){
  float k = iB.y < 0. ? 1. : clamp((uTime - iB.y)/.5, 0., 1.);
  vec3 p = aP*iB.x*k;
  p.y += uBeat*.004*sin(iB.z)*step(.5, aP.y);
  float c = cos(iA.w), s = sin(iA.w);
  vW = iA.xyz + vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z);
  vN = vec3(c*aN.x - s*aN.z, aN.y, s*aN.x + c*aN.z);
  vC = aC; vM = aM; vL = aP;
  gl_Position = k <= 0. ? vec4(2., 2., 2., 1.) : uVP*vec4(vW, 1.);
}`;
  const FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vC, vL; in vec4 vM; out vec4 o;
void main(){
  vec3 g = normalize(vN), V = normalize(uCam - vW);
  float px = max(length(fwidth(vW)), 1e-4), fu = max(fwidth(vM.w)*250., 1e-4);
  vec3 b = fbmd(vec2(vL.x*40. + vL.z*30., vL.y*40.), px*40.);
  if(dot(g, V) < 0. && vM.z > .3) g = -g;
  float rough = vM.x, metal = vM.y;
  vec3 alb = vC*(.92 + .12*b.x);
  if(metal > .5){
    // brushed metal: rings on cymbals, a soft streak elsewhere
    alb *= .85 + .2*sin(length(vL.xz)*900.);
  }
  vec3 n = normalize(g + vec3(b.y, 0., b.z)*.004*(1. - metal));
  float emi = vM.w;
  if(vM.w < -.5){
    // corrugated plastic: milky, the flute walls inside show as fine vertical lines (faded once smaller than a pixel or
    // two), the sheet ripples a little across the flutes, soil splashed up the bottom
    float u = -vM.w - 1., k = 1. - smoothstep(.35, .9, fu), w = u*1570.8;
    alb *= 1. - .14*k*(.5 + .5*cos(w));
    vec3 T = normalize(cross(vec3(0., 1., 0.), g) + 1e-4);
    n = normalize(n + T*.12*k*sin(w));
    alb *= mix(.45, 1., smoothstep(-.01, .1, vL.y + .03*(b.x - .5)));
    emi = 0.;
  }
  float f0 = mix(.04, .7, metal);
  vec3 col = shadeP(alb*(1. - .7*metal), vW, n, g, 1., rough, f0, vM.z) + vC*emi;
  float NoV = max(dot(n, V), 0.);
  float Fv = f0 + (max(1. - rough, f0) - f0)*pow(max(1. - NoV, 0.), 5.);
  o = vec4(fogF(col, vW), Fv*(1. - smoothstep(.04, .5, rough))*(1. - fogK(vW)));
}`;

  let Pm = null, Pd = null, Pz = null;
  const proto = {};
  F.props = list => {
    if (!Pm) { Pm = program(VS, FS); Pd = program(VS, DEPTH_FS); Pz = program(VS, Z_FS); }
    const groups = new Map();
    list.forEach((q, i) => {
      const seed = q.seed === undefined ? i : q.seed, vr = ['guitar', 'bass', 'drumkit', 'treeguard', 'wheelbarrow'].includes(q.kind) ? Math.abs(seed | 0) % 3 : 0, key = q.kind + vr;
      if (!groups.has(key)) groups.set(key, { kind: q.kind, vr, items: [] });
      groups.get(key).items.push(q);
    });
    const draws = [];
    for (const g of groups.values()) {
      const pk = g.kind + g.vr;
      if (!proto[pk]) proto[pk] = build(g.kind, g.vr);
      const M = proto[pk];
      if (!M.i.length) continue;
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      buf(M.v); attr(0, 3, 52, 0); attr(1, 3, 52, 12); attr(2, 3, 52, 24); attr(3, 4, 52, 36);
      const inst = new Float32Array(g.items.length * 8);
      g.items.forEach((q, j) => inst.set([q.p[0], q.p[1], q.p[2], q.ry || 0, q.scale || 1, q.t0 === undefined ? -1 : q.t0, j * 1.7, 0], j * 8));
      buf(inst); attr(4, 4, 32, 0, 1); attr(5, 4, 32, 16, 1);
      buf(M.i, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      draws.push({ vao, count: M.i.length, type: M.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, n: g.items.length });
    }
    return { draws };
  };
  R.props = (h, o = {}) => {
    if (!h) return;
    const Pg = R.pass === 'shadow' ? Pd : R.pass === 'z' ? Pz : Pm;
    if (R.pass === 'main') useLit(Pg); else { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); set(Pg, 'uTime', R.t); }
    if (o.time !== undefined) set(Pg, 'uTime', o.time);
    set(Pg, 'uBeat', o.beat || 0);
    for (const d of h.draws) { gl.bindVertexArray(d.vao); gl.drawElementsInstanced(gl.TRIANGLES, d.count, d.type, 0, d.n); }
    gl.bindVertexArray(null);
    if (R.pass === 'main' && o.time !== undefined) set(Pg, 'uTime', R.t);
  };
})();
