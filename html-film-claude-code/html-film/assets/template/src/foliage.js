'use strict';
/* foliage.js: real plants and grass for the film engine (API: references/modules.md in the html-film skill).
   F.foliage(list, { variants, stalks }) builds plants of 5 kinds: sapling, shrub, strap (a fan of sword leaves), tuft (a thin
   trunk with a crown of long leaves), tree (spreading broadleaf). Wood is tapered, bending tubes with procedural bark; leaves are alpha-tested cards cut from a leaf
   atlas painted on a canvas at load (several leaf shapes, veins, colour variation); strap and tuft leaves are
   creased, drooping strap meshes. Crown normals bend toward a sphere for soft, volumetric crowns, with inner occlusion,
   translucency toward the sun, wind sway and leaf flutter, and a grow-in from t0.
   R.foliage(h, { time, wind }) draws in 'shadow', 'z' (alpha-tested, so shadows are dappled) and 'main'.
   F.grass({ area, ter, h, colA, colB, windDir }) makes procedural blade clumps in rings round the camera (built on the GPU,
   no vertex data); R.grass(h, { wind }) draws them in 'main' only. Pair with R.terrain({ meadow }) for the far field.
   list item: { p, kind, h, ry, seed, t0, tint } */
(() => {
  const { gl, program, set, useLit, buf, attr, NOISE, MEADOW, LIGHT } = F.ext;
  const R = F.R;
  const KINDS = ['sapling', 'shrub', 'strap', 'tuft', 'tree'];
  const NOMINAL = { sapling: 1, shrub: 1.5, strap: 1.4, tuft: 4, tree: 10 };

  /* ---------- leaf atlas: 2 x 2 cells of 512 px (0 glossy small leaves, 1 fine needle-like leaves, 2 broadleaf, 3 strap-plant flowers) ---------- */
  let atlas = null;
  function makeAtlas() {
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), r = F.rng(4242);
    const leaf = (cx, cy, ang, len, wid, col, vein) => {
      x.save(); x.translate(cx, cy); x.rotate(ang);
      x.beginPath(); x.moveTo(0, 0);
      x.bezierCurveTo(len * 0.25, -wid, len * 0.75, -wid * 0.9, len, 0);
      x.bezierCurveTo(len * 0.75, wid * 0.9, len * 0.25, wid, 0, 0);
      const g = x.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
      x.fillStyle = g; x.fill();
      x.strokeStyle = vein; x.lineWidth = Math.max(1, wid * 0.12); x.beginPath(); x.moveTo(0, 0); x.lineTo(len * 0.92, 0); x.stroke();
      x.restore();
    };
    const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
    const cluster = (ox, oy, n, lenR, widR, hue, sat, lit) => {
      // twigs from the middle, leaves along them
      x.strokeStyle = 'rgba(70,52,35,1)';
      for (let k = 0; k < 7; k++) {
        const a = r() * Math.PI * 2, L = 90 + r() * 70;
        x.lineWidth = 3; x.beginPath(); x.moveTo(ox + 256, oy + 256); x.lineTo(ox + 256 + Math.cos(a) * L, oy + 256 + Math.sin(a) * L); x.stroke();
      }
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, d = 10 + Math.pow(r(), 0.8) * 150, cx = ox + 256 + Math.cos(a) * d, cy = oy + 256 + Math.sin(a) * d;
        const len = (lenR[0] + r() * (lenR[1] - lenR[0])) * (1 - d / 400), wid = (widR[0] + r() * (widR[1] - widR[0])) * (1 - d / 500);
        const h = hue + (r() - 0.5) * 18, l = lit + (r() - 0.5) * 14;
        leaf(cx, cy, a + (r() - 0.5) * 1.6, len, wid, [hsl(h, sat, l - 8), hsl(h + 6, sat - 5, l + 9)], hsl(h + 10, sat - 20, l + 14));
      }
    };
    x.clearRect(0, 0, S, S);
    cluster(0, 0, 70, [44, 70], [14, 22], 112, 42, 30);       // glossy small leaves
    cluster(512, 0, 260, [16, 26], [3, 5], 96, 30, 30);       // fine needle-like leaves
    cluster(0, 512, 72, [58, 92], [20, 30], 104, 26, 28);    // broadleaf, grey-green, dense
    // strap-plant flowers: short stalks from the middle, curved dull-red tubes and a few dark seed pods along them
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.2, L = 110 + r() * 110, ox = 768, oy = 768;
      x.strokeStyle = 'rgb(60,45,30)'; x.lineWidth = 5; x.beginPath(); x.moveTo(ox, oy + 120); x.lineTo(ox + Math.cos(a) * L, oy + 120 + Math.sin(a) * L); x.stroke();
      for (let f = 0; f < 7; f++) {
        const u = 0.35 + (f / 7) * 0.65, px = ox + Math.cos(a) * L * u, py = oy + 120 + Math.sin(a) * L * u, b = a + (r() - 0.5) * 1.6 + (f % 2 ? 0.7 : -0.7);
        x.save(); x.translate(px, py); x.rotate(b);
        if (r() < 0.2) { x.fillStyle = 'rgb(28,22,18)'; x.fillRect(0, -5, 34, 10); }
        else { const g = x.createLinearGradient(0, 0, 40, 0); g.addColorStop(0, 'hsl(5,55%,22%)'); g.addColorStop(1, 'hsl(14,70%,38%)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, -4); x.quadraticCurveTo(22, -9, 42, -2); x.lineTo(42, 3); x.quadraticCurveTo(22, 2, 0, 4); x.fill(); }
        x.restore();
      }
    }
    atlas = F.canvasTex(c);
  }
  const atlasTex = () => { if (!atlas) makeAtlas(); return atlas.tex; };
  const CELL = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]];   // uv origin of each cell (canvas rows, v down), size 0.5; 3 = strap-plant flowers

  /* ---------- geometry helpers ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // vertex: pos, normal, uv, [type 0 bark / 1 card / 2 strap, height fraction, occlusion, random]
  function MB(H) { return { v: [], i: [], H }; }
  function V(m, p, n, uv, type, ao, rnd) { m.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], type, Math.max(0, p[1] / m.H), ao, rnd); return m.v.length / 12 - 1; }
  function tube(m, pts, rad, sides, ao = 0.85) {
    let vlen = 0; const rows = [];
    for (let k = 0; k < pts.length; k++) {
      const d = nrm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]));
      const ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = nrm(crs(d, ref)), w = crs(d, u);
      if (k > 0) vlen += Math.hypot(...sub(pts[k], pts[k - 1]));
      const row = [];
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, o = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
        row.push(V(m, add(pts[k], mul(o, rad[k])), o, [s / sides, vlen * 3], 0, ao, 0));
      }
      rows.push(row);
    }
    for (let k = 0; k < rows.length - 1; k++) for (let s = 0; s < sides; s++) { const a = rows[k][s], b = rows[k][s + 1], c = rows[k + 1][s], d = rows[k + 1][s + 1]; m.i.push(a, c, b, b, c, d); }
  }
  // a bending branch from p0 along dir: returns its points
  function branch(p0, dir, len, segs, bend, r) {
    const pts = [p0]; let p = p0, d = nrm(dir);
    for (let k = 1; k <= segs; k++) {
      d = nrm(add(d, [(r() - 0.5) * bend, (r() - 0.35) * bend * 0.6, (r() - 0.5) * bend]));
      p = add(p, mul(d, len / segs)); pts.push(p);
    }
    return pts;
  }
  // a leaf card centred at c, facing roughly `face`, size s; crown centre cc / radius cr for the blended normal and occlusion
  // (aoK scales the occlusion; with a crown centre cc2 the normal also leans away from it, for lobed crowns)
  function card(m, c, face, s, cell, cc, cr, r, aoK = 1, cc2 = null, type = 1) {
    const f = nrm(add(face, [(r() - 0.5) * 1.2, (r() - 0.5) * 1.2, (r() - 0.5) * 1.2]));
    const ref = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = nrm(crs(f, ref)), w = crs(f, u);
    const rot = r() * Math.PI * 2, cu = add(mul(u, Math.cos(rot)), mul(w, Math.sin(rot))), cw = add(mul(u, -Math.sin(rot)), mul(w, Math.cos(rot)));
    let sp = cc ? nrm(sub(c, cc)) : f;
    if (cc2) sp = nrm(add(mul(sp, 0.65), mul(nrm(sub(c, cc2)), 0.35)));
    const nb = nrm(add(mul(f, 0.3), mul(sp, 0.7)));
    const ao = (cc ? 0.4 + 0.6 * Math.min(1, Math.hypot(...sub(c, cc)) / cr) : 0.9) * aoK, rnd = r(), [ou, ov] = CELL[cell], e = 0.004;
    const q = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) q.push(V(m, add(c, add(mul(cu, a * s * 0.5), mul(cw, b * s * 0.5))), nb, [ou + e + (a * 0.5 + 0.5) * (0.5 - 2 * e), ov + e + (b * 0.5 + 0.5) * (0.5 - 2 * e)], type, ao, rnd));
    m.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  // a creased strap leaf (strap and tuft kinds) from base p0 in direction dir: length len, width wid, droop
  function strap(m, p0, dir, len, wid, droop, segs, r, ao = 0.8) {
    const d = nrm(dir), side = nrm(crs(d, [0, 1, 0])[0] || crs(d, [0, 1, 0])[2] ? crs(d, [0, 1, 0]) : [1, 0, 0]);
    const up = nrm(crs(side, d)), rnd = r(), rows = [];
    for (let k = 0; k <= segs; k++) {
      const u = k / segs, w = wid * (u < 0.1 ? 0.6 + 4 * u : 1 - Math.pow(u, 2.2)) * 0.5;
      const c = add(add(p0, mul(d, len * u)), [0, -droop * len * u * u, 0]);
      const t = nrm(add(d, [0, -2 * droop * u, 0])), n = nrm(crs(side, t));
      const crease = mul(n, -w * 0.35);
      rows.push([V(m, add(add(c, mul(side, -w)), crease), nrm(add(n, mul(side, -0.5))), [0, u], 2, ao, rnd), V(m, c, n, [0.5, u], 2, ao, rnd), V(m, add(add(c, mul(side, w)), crease), nrm(add(n, mul(side, 0.5))), [1, u], 2, ao, rnd)]);
    }
    for (let k = 0; k < segs; k++) for (let s = 0; s < 2; s++) { const a = rows[k][s], b = rows[k][s + 1], c = rows[k + 1][s], dd = rows[k + 1][s + 1]; m.i.push(a, c, b, b, c, dd); }
    void up;
  }

  /* ---------- one plant of each kind at its nominal size ---------- */
  function plant(kind, seed, stalks) {
    const r = F.rng(seed * 7919 + 13), H = NOMINAL[kind], m = MB(H);
    if (kind === 'sapling') {
      const top = [(r() - 0.5) * 0.08, H, (r() - 0.5) * 0.08], stem = branch([0, 0, 0], [top[0], 1, top[2]], H, 6, 0.15, r);
      tube(m, stem, stem.map((_, k) => 0.012 * (1 - k / 8)), 5);
      const cell = r() < 0.5 ? 0 : 1, tips = [stem[stem.length - 1]];
      const nb = 3 + ((r() * 3) | 0);
      for (let b = 0; b < nb; b++) {
        const k = 2 + ((r() * 3) | 0), a = r() * Math.PI * 2, pts = branch(stem[k], [Math.cos(a), 0.7, Math.sin(a)], 0.18 + r() * 0.2, 3, 0.4, r);
        tube(m, pts, pts.map((_, j) => 0.007 * (1 - j / 4)), 4); tips.push(pts[pts.length - 1], pts[1]);
      }
      const cc = [0, H * 0.7, 0];
      for (const tp of tips) for (let k = 0; k < 3; k++) card(m, add(tp, [(r() - 0.5) * 0.1, (r() - 0.3) * 0.1, (r() - 0.5) * 0.1]), sub(tp, [0, H * 0.4, 0]), 0.17 + r() * 0.1, cell, cc, H * 0.45, r);
    } else if (kind === 'shrub') {
      const cc = [0, H * 0.55, 0], cr = H * 0.55, cell = r() < 0.6 ? 0 : 2;
      for (let s = 0; s < 6; s++) { const a = r() * Math.PI * 2, pts = branch([0, 0, 0], [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], H * 0.7, 4, 0.3, r); tube(m, pts, pts.map((_, j) => 0.018 * (1 - j / 5)), 5); }
      for (let k = 0; k < 40; k++) {
        const a = r() * Math.PI * 2, e = Math.acos(1 - r() * 1.15), rr = cr * (0.75 + 0.3 * r());
        const c = [Math.cos(a) * Math.sin(e) * rr * 1.1, cc[1] + Math.cos(e) * rr * 0.85, Math.sin(a) * Math.sin(e) * rr * 1.1];
        card(m, c, sub(c, cc), 0.42 + r() * 0.22, cell, cc, cr, r);
      }
    } else if (kind === 'strap') {
      const n = 13 + ((r() * 5) | 0);
      for (let k = 0; k < n; k++) {
        const a = (r() - 0.5) * 2.6 + (k % 2 ? Math.PI : 0), tilt = 0.12 + r() * 0.55, len = H * (0.75 + r() * 0.45);
        strap(m, [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.05], [Math.cos(a) * tilt, 1, Math.sin(a) * tilt * 0.6], len, 0.055 + r() * 0.03, 0.12 + tilt * 0.5, 8, r, 0.7 + 0.3 * r());
      }
      // a couple of flower stalks (mature plants in flowering season only)
      if (stalks) for (let k = 0; k < 2; k++) {
        const pts = branch([0, 0, 0], [(r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3], H * (1.3 + r() * 0.4), 6, 0.12, r);
        tube(m, pts, pts.map((_, j) => 0.012 - j * 0.0012), 5, 0.9);
        for (let j = 3; j <= 6; j++) for (let b = 0; b < 2; b++) {
          const a = r() * Math.PI * 2, tw = branch(pts[j], [Math.cos(a), 0.9, Math.sin(a)], H * (0.1 + r() * 0.08), 2, 0.3, r);
          tube(m, tw, tw.map(() => 0.004), 3, 0.9);
          card(m, tw[2], [Math.cos(a), 0.3, Math.sin(a)], H * (0.13 + r() * 0.05), 3, null, 0, r, 1, null, 4);
        }
      }
    } else if (kind === 'tuft') {
      const th = H * (0.55 + r() * 0.15), stem = branch([0, 0, 0], [(r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2], th, 6, 0.12, r);
      tube(m, stem, stem.map((_, k) => 0.09 * (1 - k / 9)), 7);
      const top = stem[stem.length - 1];
      for (let k = 0; k < 64; k++) {
        const a = r() * Math.PI * 2, el = -0.35 + r() * 1.3, d = [Math.cos(a) * Math.cos(el), Math.sin(el) + 0.25, Math.sin(a) * Math.cos(el)];
        strap(m, add(top, [0, -0.05, 0]), d, 0.55 + r() * 0.4, 0.035, 0.35 * (1 - Math.max(0, d[1])), 6, r, 0.55 + 0.45 * Math.max(0, d[1]));
      }
    } else {
      // mature spreading broadleaf: 2 to 4 short thick trunks leaning out, limbs growing into 8 to 12 crown lobes
      // (sub-spheres over a broad dome, plus a top lobe), each lobe a dense shell of leaf-cluster cards facing outward
      const cc = [0, H * 0.53, 0], cr = H * 0.5, lobes = [], tops = [];
      const nt = 2 + ((r() * 3) | 0);
      for (let t = 0; t < nt; t++) {
        const a = (t / nt) * Math.PI * 2 + r() * 0.8, lean = 0.35 + r() * 0.35;
        const tr = branch([(r() - 0.5) * H * 0.04, 0, (r() - 0.5) * H * 0.04], [Math.cos(a) * lean, 1, Math.sin(a) * lean], H * (0.24 + r() * 0.08), 4, 0.15, r);
        tube(m, tr, tr.map((_, k) => H * (0.052 - k * 0.006)), 8, 0.7);
        tops.push(tr[tr.length - 1]);
      }
      const nl = 8 + ((r() * 5) | 0);
      for (let k = 0; k < nl; k++) {
        const a = (k / nl) * Math.PI * 2 + (r() - 0.5) * 0.7, el = (-0.12 + r() * 0.75) * Math.PI / 2, d = cr * (0.62 + r() * 0.3);
        lobes.push({ c: add(cc, [Math.cos(a) * Math.cos(el) * d * 1.3, Math.sin(el) * d * 0.7 - cr * 0.05, Math.sin(a) * Math.cos(el) * d * 1.3]), r: cr * (0.36 + r() * 0.16) });
      }
      lobes.push({ c: add(cc, [(r() - 0.5) * cr * 0.3, cr * 0.42, (r() - 0.5) * cr * 0.3]), r: cr * 0.5 });
      for (const L of lobes) {
        // a limb from the nearest trunk top into the lobe, forking near the end
        let tp = tops[0]; for (const q of tops) if (Math.hypot(...sub(q, L.c)) < Math.hypot(...sub(tp, L.c))) tp = q;
        const lm = branch(tp, sub(L.c, tp), Math.hypot(...sub(L.c, tp)) * 0.9, 4, 0.25, r);
        tube(m, lm, lm.map((_, k) => H * (0.024 - k * 0.0045)), 6, 0.6);
        for (let f = 0; f < 2; f++) { const tw = branch(lm[3], add(sub(L.c, lm[3]), [(r() - 0.5) * L.r, (r() - 0.3) * L.r, (r() - 0.5) * L.r]), L.r * 0.8, 2, 0.4, r); tube(m, tw, tw.map(() => H * 0.004), 4, 0.5); }
        // leaf cards: a shell biased to the outside of the crown, sparser inside; darker underneath
        const out = nrm(sub(L.c, cc)), n = Math.round(110 * (L.r / (cr * 0.45)) ** 2);
        for (let k = 0; k < n; k++) {
          const u = nrm(add([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1], mul(out, 0.7))), depth = 0.5 + 0.55 * Math.sqrt(r());
          const c = add(L.c, mul(u, L.r * depth));
          const low = Math.min(1, Math.max(0, (c[1] - (cc[1] - cr * 0.55)) / (cr * 1.2)));
          card(m, c, u, H * (0.1 + r() * 0.06), 2, L.c, L.r, r, 0.55 + 0.45 * low, cc);
        }
      }
    }
    return { v: new Float32Array(m.v), i: m.v.length / 12 > 65535 ? new Uint32Array(m.i) : new Uint16Array(m.i), big: m.v.length / 12 > 65535 };
  }

  /* ---------- shaders ---------- */
  const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aA;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec3 iC;
uniform mat4 uVP; uniform float uTime, uWind;
out vec3 vW, vN, vTint; out vec2 vUv; out vec4 vA;
void main(){
  float k = 1.;
  if(iB.y >= 0.){ float u = clamp((uTime - iB.y)/1.2, 0., 1.), q = u - 1.; k = u <= 0. ? 0. : 1. + 2.7*q*q*q + 1.7*q*q; }
  vec3 p = aP*iB.x*k;
  // wind: whole-plant sway growing with height, plus leaf flutter
  float hf = aA.y*aA.y, ph = iB.z;
  float sway = (sin(uTime*1.3 + ph) + .4*sin(uTime*2.9 + ph*1.7))*uWind;
  p.x += sway*hf*iB.w; p.z += sway*hf*iB.w*.7;
  if(aA.x > .5) p += aN*sin(uTime*7.5 + aA.w*40. + ph)*.012*uWind*iB.x;
  float c = cos(iA.w), s = sin(iA.w);
  vec3 w = iA.xyz + vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z);
  vN = vec3(c*aN.x - s*aN.z, aN.y, s*aN.x + c*aN.z);
  vW = w; vUv = aUV; vA = aA; vTint = iC;
  gl_Position = k <= 0. ? vec4(2., 2., 2., 1.) : uVP*vec4(w, 1.);
}`;
  const FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vTint; in vec2 vUv; in vec4 vA; out vec4 o;
uniform sampler2D uLeaf;
void main(){
  float px = max(length(fwidth(vW)), 1e-4);
  vec4 tx = texture(uLeaf, vUv);
  vec3 bk = fbmd(vec2(vUv.x*9., vUv.y*2.2), px*9.);
  float dist = length(vW - uCam);
  int type = int(vA.x + .5);
  vec3 g = normalize(vN), V = normalize(uCam - vW);
  vec3 alb; float rough = .55, sss = .4, ao = vA.z;
  if(type == 1){
    if(tx.a < .5) discard;
    alb = pow(tx.rgb/max(tx.a, 1e-3), vec3(2.2))*vTint*(.85 + .3*vA.w)*(.45 + .55*ao);
  } else if(type == 4){
    // flower cards: the atlas colours as painted (dull red flowers, dark pods)
    if(tx.a < .5) discard;
    alb = pow(tx.rgb/max(tx.a, 1e-3), vec3(2.2))*(.85 + .3*vA.w); rough = .5; sss = .25;
  } else if(type == 2){
    if(dot(g, V) < 0.) g = -g;
    float edge = smoothstep(.36, .5, abs(vUv.x - .5)), mid = 1. - smoothstep(0., .05, abs(vUv.x - .5));
    alb = vTint*mix(.55, 1.1, vUv.y)*(.85 + .3*vA.w);
    alb = mix(alb, alb*vec3(1.7, .8, .45), edge*.5);
    alb *= 1. - .25*mid;
    rough = .42; sss = .35;
  } else {
    alb = vec3(.16, .11, .075)*(.6 + .5*bk.x)*(.85 + .3*vn(vec2(vUv.x*30., vUv.y*4.), px*30.));
    g = normalize(g + vec3(bk.y, 0., bk.z)*.04);
    rough = .85; sss = 0.;
  }
  vec3 col = shadeP(alb, vW, g, g, ao, rough, .035, sss);
  o = vec4(fogF(col, vW), 0.);
}`;
  // shadow and z passes: alpha-tested leaf cards
  const FS_D = (z) => `
in vec2 vUv; in vec4 vA; out vec4 o; uniform sampler2D uLeaf;
void main(){
  float a = texture(uLeaf, vUv).a;
  if(((vA.x > .5 && vA.x < 1.5) || vA.x > 3.5) && a < .5) discard;
  o = ${z ? 'vec4(1./gl_FragCoord.w, 0., 0., 1.)' : 'vec4(1.)'};
}`;

  let Pm = null, Pd = null, Pz = null;
  const proto = {};
  F.foliage = (list, opts = {}) => {
    if (!atlas) makeAtlas();
    if (!Pm) { Pm = program(VS, FS); Pd = program(VS, FS_D(false)); Pz = program(VS, FS_D(true)); }
    const nv = opts.variants || 4, groups = new Map();
    list.forEach((q, i) => {
      const kind = KINDS.includes(q.kind) ? q.kind : 'sapling', seed = q.seed === undefined ? i : q.seed, vr = Math.abs(seed | 0) % nv, key = kind + vr;
      if (!groups.has(key)) groups.set(key, { kind, vr, items: [] });
      groups.get(key).items.push(q);
    });
    const draws = [];
    for (const g of groups.values()) {
      const st = g.kind === 'strap' && opts.stalks !== false, pk = g.kind + g.vr + (st ? 's' : '');
      if (!proto[pk]) proto[pk] = plant(g.kind, g.vr + 1, st);
      const M = proto[pk], vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      buf(M.v); attr(0, 3, 48, 0); attr(1, 3, 48, 12); attr(2, 2, 48, 24); attr(3, 4, 48, 32);
      const inst = new Float32Array(g.items.length * 11);
      g.items.forEach((q, j) => {
        const o = j * 11, strapKind = g.kind === 'strap' || g.kind === 'tuft', h = q.h || NOMINAL[g.kind];
        // cards: a gentle hue shift of the painted leaves; straps: the leaf albedo itself (linear)
        let tint;
        if (strapKind) tint = q.tint || (g.kind === 'strap' ? F.hex('#4a5a2a') : F.hex('#6b7a3a'));
        else { const t = q.tint || [1, 1, 1], l = Math.max(0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2], 0.01); tint = t.map(v => 1 + (Math.min(2.2, v / l) - 1) * 0.3); }
        inst.set([q.p[0], q.p[1], q.p[2], q.ry || 0, h / NOMINAL[g.kind], q.t0 === undefined ? -1 : q.t0, ((q.seed || j) * 1.37) % 6.28, h * 0.02, tint[0], tint[1], tint[2]], o);
      });
      buf(inst); attr(4, 4, 44, 0, 1); attr(5, 4, 44, 16, 1); attr(6, 3, 44, 32, 1);
      buf(M.i, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      draws.push({ vao, count: M.i.length, type: M.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, n: g.items.length });
    }
    return { draws };
  };
  R.foliage = (h, o = {}) => {
    if (!h) return;
    const Pg = R.pass === 'shadow' ? Pd : R.pass === 'z' ? Pz : Pm;
    if (R.pass === 'main') useLit(Pg); else { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); set(Pg, 'uTime', R.t); }
    if (o.time !== undefined) set(Pg, 'uTime', o.time);
    set(Pg, 'uWind', o.wind === undefined ? 0.6 : o.wind);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas.tex); set(Pg, 'uLeaf', 0);
    for (const d of h.draws) { gl.bindVertexArray(d.vao); gl.drawElementsInstanced(gl.TRIANGLES, d.count, d.type, 0, d.n); }
    gl.bindVertexArray(null);
    if (R.pass === 'main' && o.time !== undefined) set(Pg, 'uTime', R.t);
  };

  /* ---------- grass: procedural blade clumps in rings round the camera ----------
     No vertex data. Each instance is one clump on a world grid (cell size per ring), so clumps keep their place while the
     camera moves; gl_VertexID picks the blade and the point along it. A blade is a tapered arc of constant length with a
     rounded normal, leaning out of its clump and bent downwind by sway and rolling gust fronts. Rings get coarser with
     distance and are dithered into each other; clumps outside the view are culled in the vertex shader. Colour patches,
     height patches and gusts come from F.ext.MEADOW, the same functions as the terrain's meadow shade
     (R.terrain({ meadow })), so the blades melt into the far field. Main pass only (no shadow or z cost). */
  const RINGS = [
    { cell: 0.13, r0: -1, r1: 12, blades: 7, segs: 5, w: 1 },
    { cell: 0.21, r0: 10, r1: 30, blades: 5, segs: 3, w: 1.4 },
    { cell: 0.45, r0: 26, r1: 84, blades: 4, segs: 2, w: 2.1 },
  ];
  const GVS = `
${NOISE}${MEADOW}
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime, uWind;
uniform vec4 uRing;   // cell size, inner radius, outer radius, inner dither band
uniform vec4 uRing2;  // blades per clump, segments per blade, width scale, outer dither band
uniform vec4 uGrid;   // first cell index x, z; step x, z (rows near the camera draw first)
uniform vec4 uArea;   // x0, z0, x1, z1
uniform vec4 uTer;    // terrain amp, freq, tilt x, tilt z (same as the engine terrain)
uniform float uN, uTerOff, uH, uMinW;
uniform vec3 uColA, uColB; uniform vec2 uWindDir;
uniform sampler2D uMask; uniform vec4 uMaskA; uniform float uMaskOn;   // spray spots (R) over area x0 z0 x1 z1
out vec3 vW, vN, vC; out vec2 vS;
float terH(vec2 p){ vec2 q = p*uTer.y;
  return uTer.x*(.55*sin(q.x*.9+1.3)*cos(q.y*.7+.4) + .3*sin(q.x*1.9+q.y*1.3+2.1) + .15*sin(q.x*3.7-q.y*3.1+.7)) + uTer.z*p.x + uTer.w*p.y + uTerOff; }
void main(){
  int ns = int(uRing2.y), vpb = 2*ns + 1, n = int(uN);
  int b = gl_VertexID/vpb, j = gl_VertexID - b*vpb;
  int iz = gl_InstanceID/n, ix = gl_InstanceID - iz*n;
  vec2 cid = uGrid.xy + vec2(float(ix), float(iz))*uGrid.zw;
  float h1 = h21(cid*.7311 + 17.3), h2 = h21(cid*1.371 + 3.1), h3 = h21(cid*.5133 + 9.7);
  vec2 root = (cid + vec2(h1, h2))*uRing.x;
  float d = length(root - uCam.xz);
  // this ring's band, dithered into its neighbours (their densities add up to one across the seam)
  float keep = min(clamp((d - uRing.y)/uRing.w, 0., 1.), clamp((uRing.z - d)/uRing2.w, 0., 1.));
  bool cull = h3 >= keep || root.x < uArea.x || root.y < uArea.y || root.x > uArea.z || root.y > uArea.w;
  float y0 = terH(root), rad = uH*1.4 + uRing.x;
  vec4 cc = uVP*vec4(root.x, y0 + uH*.5, root.y, 1.);
  cull = cull || cc.w < -rad || abs(cc.x) > cc.w*1.02 + rad*3. || abs(cc.y) > cc.w*1.02 + rad*3.;
  if(cull){ gl_Position = vec4(2., 2., 2., 1.); vW = vec3(0.); vN = vec3(0., 1., 0.); vC = vec3(0.); vS = vec2(0.); return; }
  float fb = float(b);
  float hb = h21(cid + fb*7.31), hb2 = h21(cid*1.73 + fb*3.17), hb3 = h21(cid*2.31 + fb*5.11);
  float dead = uMaskOn > .5 ? textureLod(uMask, (root - uMaskA.xy)/(uMaskA.zw - uMaskA.xy), 0.).r : 0.;
  if(dead > .82 + .18*hb){ gl_Position = vec4(2., 2., 2., 1.); vW = vec3(0.); vN = vec3(0., 1., 0.); vC = vec3(0.); vS = vec2(0.); return; }
  float ang = (fb + hb*.9)*6.2832/uRing2.x + h1*6.2832;
  vec2 dir = vec2(cos(ang), sin(ang)), base = root + dir*uRing.x*.45*hb2;
  float L = uH*meadowH(root)*(.4 + 1.2*hb3*hb3)*mix(1., .4, dead);
  // bend: a lean out of the clump plus wind (slow sway and gust fronts) along the wind direction
  float gu = gust(root, uTime, uWindDir), sw = sin(uTime*1.7 + h1*6.28 + dot(root, uWindDir)*.35)*.5 + .5;
  vec2 B = dir*(.35 + 1.5*hb*hb + 1.3*dead) + uWindDir*uWind*(.15 + .25*sw + 1.1*gu)*(.7 + .6*hb2);
  float beta = max(length(B), 1e-3); vec2 bd = B/beta; beta = min(beta, 2.3);
  int row = j >> 1;
  bool tip = j == vpb - 1;
  float s = tip ? 1. : float(row)/float(ns), sd = tip ? 0. : float(j & 1)*2. - 1., a = beta*s;
  vec3 T = vec3(bd.x*sin(a), cos(a), bd.y*sin(a));
  vec3 P = vec3(base.x, terH(base) - .03, base.y) + vec3(bd.x*(1. - cos(a)), sin(a), bd.y*(1. - cos(a)))*(L/beta);
  // width across the bend, twisted a little along the blade; never thinner than about a pixel
  float tw = (hb2 - .5)*1.4 + s*(hb - .5)*1.2;
  vec2 sx = vec2(-bd.y, bd.x)*cos(tw) + bd*sin(tw);
  vec3 S = vec3(sx.x, 0., sx.y);
  float W = max(.009*uRing2.z*(.7 + .6*hb), length(P - uCam)*uMinW);
  P += S*(W*(1. - pow(s, 2.2))*.5*sd);
  vN = normalize(normalize(cross(S, T)) + S*sd*.55);
  vec3 c = meadowCol(root, uColA, uColB)*(.72 + .56*hb2);
  c = mix(c, c*vec3(1.55, 1.3, .55), step(.92, hb3)*.75);
  c = mix(c, STRAW*(.75 + .5*hb2), smoothstep(.1, .5, dead));
  vC = c*(1. + .15*gu); vW = P; vS = vec2(s, sd);
  gl_Position = uVP*vec4(P, 1.);
}`;
  const GFS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vC; in vec2 vS; out vec4 o;
void main(){
  vec3 v = normalize(uCam - vW), n = normalize(vN);
  if(dot(n, v) < 0.) n = -n;
  float s = vS.x, dist = length(uCam - vW);
  n = normalize(mix(n, vec3(0., 1., 0.), .25 + .45*smoothstep(10., 50., dist)));
  // dark roots, lighter yellower tips; lower blade shaded by its neighbours, and reached by a low sun only through gaps
  // (far away, seen from above, the blades stand for the canopy top: less of that darkening)
  float fk = smoothstep(8., 30., dist);
  vec3 alb = vC*mix(mix(.45, .9, fk), 1., smoothstep(0., .6, s))*(1. + .25*fk);
  alb = mix(alb, alb*vec3(1.3, 1.18, .62), smoothstep(.6, 1., s)*.55);
  float ao = mix(mix(.3, .85, fk), 1., smoothstep(0., .85, s)), self = mix(mix(.25, .85, fk), 1., smoothstep(.15, .95, s));
  float sh = shadowF(vW + vec3(0., .06, 0.), vec3(0., 1., 0.))*cloudSh(vW)*self;
  float NoL = dot(n, uSunDir), NoV = max(dot(n, v), 1e-3), rough = mix(.38, .6, smoothstep(5., 40., dist));
  vec3 amb = (uGIMin.w > 0. ? giL(vW + vec3(0., .1, 0.), n)*uGIMin.w : mix(uGndCol, uSkyCol, n.y*.5 + .5))*ao*aoS();
  vec3 sun = uSunCol*sh;
  // light through the thin blade: from behind it, strongest looking toward the sun
  vec3 tr = sun*(max(-NoL, 0.)*.55 + .9*pow(max(dot(-v, uSunDir), 0.), 5.))*vec3(1., 1.08, .6);
  float Fr = .04 + .96*pow(1. - NoV, 5.);
  vec3 col = alb*(amb + sun*max(NoL, 0.) + tr)*(1. - Fr*.5) + ggx(n, v, uSunDir, rough*rough, .04)*sun + envR(reflect(-v, n), rough)*Fr*.6*ao*uEnvK;
  o = vec4(fogF(col, vW), 0.);
}`;
  let Pgr = null;
  // spray-spot mask: a canvas over the spots' bounds, R = how dead the grass is (soft, slightly irregular circles)
  function spotMask(spots) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [x, z, r] of spots) { x0 = Math.min(x0, x - r - 1); z0 = Math.min(z0, z - r - 1); x1 = Math.max(x1, x + r + 1); z1 = Math.max(z1, z + r + 1); }
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), sx = S / (x1 - x0), sz = S / (z1 - z0), rr = F.rng(77);
    x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'lighten';
    const blob = (px, pz, r) => {
      const g = x.createRadialGradient(px, pz, 0, px, pz, r);
      g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#fff'); g.addColorStop(0.55, '#aaa'); g.addColorStop(0.8, '#444'); g.addColorStop(1, '#000');
      x.fillStyle = g; x.beginPath(); x.arc(px, pz, r, 0, 6.2832); x.fill();
    };
    for (const [wx, wz, r] of spots) {
      const px = (wx - x0) * sx, pz = (wz - z0) * sz;
      blob(px, pz, r * sx);
      for (let k = 0; k < 3; k++) { const a = rr() * 6.2832, d = r * (0.15 + rr() * 0.2) * sx; blob(px + Math.cos(a) * d, pz + Math.sin(a) * d, r * (0.55 + rr() * 0.3) * sx); }
    }
    return { tex: F.canvasTex(c).tex, area: [x0, z0, x1, z1] };
  }
  // o: { area: [x0, z0, x1, z1], ter: { amp, freq, tilt, off } (the scene's terrain), h (blade length, m), colA, colB, windDir,
  //      spots: [[x, z, radius], ...] spot-sprayed circles (dead grass; the result's .mask also goes to R.terrain) }
  F.grass = (o = {}) => {
    if (!Pgr) Pgr = program(GVS, GFS);
    const rings = RINGS.map((g, k) => {
      const vpb = 2 * g.segs + 1, idx = [];
      for (let b = 0; b < g.blades; b++) for (let s = 0; s < g.segs; s++) { const a = b * vpb + 2 * s; if (s < g.segs - 1) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 1, a + 2); }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buf(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
      const inner = k ? RINGS[k - 1].r1 - g.r0 : 1, outer = k < RINGS.length - 1 ? g.r1 - RINGS[k + 1].r0 : g.r1 * 0.45;
      return { ...g, vao, count: idx.length, inner, outer };
    });
    const t = o.ter || {}, wd = o.windDir || [0.8, -0.6], wl = Math.hypot(wd[0], wd[1]) || 1;
    return { rings, area: o.area || [-50, -50, 50, 50], ter: [t.amp || 0, t.freq || 0, (t.tilt || [0, 0])[0], (t.tilt || [0, 0])[1]], off: t.off || 0,
      h: o.h || 0.3, colA: o.colA || [0.12, 0.2, 0.05], colB: o.colB || [0.25, 0.32, 0.1], windDir: [wd[0] / wl, wd[1] / wl],
      mask: o.spots && o.spots.length ? spotMask(o.spots) : null };
  };
  R.grass = (h, o = {}) => {
    if (!h || R.pass !== 'main') return;
    const Pg = Pgr; useLit(Pg);
    if (o.time !== undefined) set(Pg, 'uTime', o.time);
    set(Pg, 'uWind', o.wind === undefined ? 0.6 : o.wind); set(Pg, 'uArea', h.area); set(Pg, 'uTer', h.ter); set(Pg, 'uTerOff', h.off);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, h.mask ? h.mask.tex : atlasTex()); set(Pg, 'uMask', 0); set(Pg, 'uMaskOn', h.mask ? 1 : 0);
    if (h.mask) set(Pg, 'uMaskA', h.mask.area);
    set(Pg, 'uH', h.h); set(Pg, 'uMinW', 0.8 / R.pxScale); set(Pg, 'uColA', h.colA); set(Pg, 'uColB', h.colB); set(Pg, 'uWindDir', h.windDir);
    const c = R.cam, f = R.camF || [0, 0, -1], fl = Math.hypot(f[0], f[2]);
    for (const g of h.rings) {
      // an axis-aligned grid pushed forward along the view, big enough for the frustum within the ring
      const fwd = fl > 0.2, hs = (fwd ? 0.75 : 1) * g.r1, sh = fwd ? 0.38 * g.r1 / fl : 0;
      const cx = c[0] + f[0] * sh, cz = c[2] + f[2] * sh, n = Math.ceil((2 * hs) / g.cell);
      const x0 = Math.floor((cx - hs) / g.cell), z0 = Math.floor((cz - hs) / g.cell);
      set(Pg, 'uRing', [g.cell, g.r0, g.r1, g.inner]); set(Pg, 'uRing2', [g.blades, g.segs, g.w, g.outer]); set(Pg, 'uN', n);
      set(Pg, 'uGrid', [f[0] >= 0 ? x0 : x0 + n - 1, f[2] >= 0 ? z0 : z0 + n - 1, f[0] >= 0 ? 1 : -1, f[2] >= 0 ? 1 : -1]);
      gl.bindVertexArray(g.vao); gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, n * n);
    }
    gl.bindVertexArray(null);
    if (o.time !== undefined) set(Pg, 'uTime', R.t);
  };
})();
