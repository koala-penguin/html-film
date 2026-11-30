'use strict';
/* Builders shared by scenes: simple box figures and saplings (fallbacks when a module is missing), curves.
   A map of any land (night lights, coasts, relief) is the optional add-on map.js. */
const W = (window.W = {});
(() => {
  const hex = F.hex;
  W.push = (L, p, s, c, o = {}) => { L.push({ p, s, c, e: o.e, a: o.a, m: o.m }); return L; };
  W.mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  W.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Offset (dx, dz) rotated the same way the box shader rotates instances.
  const rot = (x, z, dx, dz, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + c * dx - s * dz, z + s * dx + c * dz]; };
  W.rot = rot;

  // Simple standing figure, feet at y. o: {k scale, top colour, legs, skin, a anim, arms:'up'}
  W.person = (L, x, y, z, ry, top, o = {}) => {
    const k = o.k || 1, legs = o.legs || hex('#1f2228'), skin = o.skin || hex('#7a5a46'), a = o.a;
    const part = (dx, dy, dz, sx, sy, sz, c) => { const [px, pz] = rot(x, z, dx * k, dz * k, ry); L.push({ p: [px, y + dy * k, pz], s: [sx * k, sy * k, sz * k], c, a: a ? [a[0], a[1], ry, a[3]] : [0, 0, ry, 0] }); };
    part(-0.08, 0, 0, 0.13, 0.82, 0.16, legs); part(0.08, 0, 0, 0.13, 0.82, 0.16, legs);
    part(0, 0.8, 0, 0.42, 0.6, 0.24, top);
    if (o.arms === 'up') { part(-0.27, 1.25, 0, 0.1, 0.55, 0.12, top); part(0.27, 1.25, 0, 0.1, 0.55, 0.12, top); }
    else { part(-0.27, 0.86, 0, 0.1, 0.55, 0.12, top); part(0.27, 0.86, 0, 0.1, 0.55, 0.12, top); }
    part(0, 1.42, 0, 0.2, 0.25, 0.22, skin);
  };

  // Low-poly sapling: trunk + two crossed crown blocks. Scales in at t0.
  W.tree = (L, x, y, z, s, t0, col) => {
    const a = [t0, 1.1, 0, 3];
    L.push({ p: [x, y, z], s: [0.07 * s, 0.55 * s, 0.07 * s], c: hex('#4a3524'), a });
    L.push({ p: [x, y + 0.35 * s, z], s: [0.42 * s, 0.55 * s, 0.42 * s], c: col, a: [t0 + 0.15, 1.1, 0.4, 3], m: [5] });
    L.push({ p: [x, y + 0.6 * s, z], s: [0.3 * s, 0.45 * s, 0.3 * s], c: W.mul(col, 1.15), a: [t0 + 0.25, 1.1, 1.2, 3], m: [5] });
  };

  // Points along a quadratic Bezier, roughly every `step` units.
  W.curve = (a, c, b, step) => {
    const pts = [], q = u => [0, 1, 2].map(i => (1 - u) * (1 - u) * a[i] + 2 * (1 - u) * u * c[i] + u * u * b[i]);
    let prev = a, d = 0; const N = 400;
    let acc = 0;
    pts.push({ p: a, d: 0, u: 0 });
    for (let i = 1; i <= N; i++) { const u = i / N, p = q(u); const l = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]); d += l; acc += l; prev = p; if (acc >= step) { pts.push({ p, d, u }); acc = 0; } }
    return { pts, len: d };
  };

})();
