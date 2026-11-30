'use strict';
/* Builders shared by scenes: simple box figures and saplings (fallbacks when a module is missing), curves, and small
   round props as one lit mesh (W.meshB, W.ell, W.cup, W.shade, W.toMesh).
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

  /* ---------- small round props as one lit mesh ----------
     Boxes read as boxes within 1 to 2 m of the camera: mugs, lamp shades, fruit, stones, knobs and other small round
     things go into one mesh instead. In build():
       const M = W.meshB();
       W.cup(M, [x, y, z], 0.042, 0.095, hex('#e8e2d6'), hex('#3a2416'), 0.6);
       W.ell(M, [x, y, z], [0.04, 0.03, 0.04], hex('#c0392b'));
       mesh = W.toMesh(M);
     In draw() (every pass, so they cast shadows): R.mesh(mesh, { rough: 0.32, detail: 0, bump: 0 }).
     Positions are world space in metres, colours linear (F.hex). rotY follows the box convention (W.rot): local +z
     turns to (-sin rotY, 0, cos rotY). */
  W.meshB = () => ({ p: [], n: [], c: [], idx: [] });
  const vtx = (M, p, n, c) => { const l = Math.hypot(n[0], n[1], n[2]) || 1; M.p.push(p[0], p[1], p[2]); M.n.push(n[0] / l, n[1] / l, n[2] / l); M.c.push(c[0], c[1], c[2]); };
  const grid = (M, ni, nj, wrapJ, fn) => {   // fn(i, j) -> [position, normal, colour]; rows i, columns j (wrapping if wrapJ)
    const base = M.p.length / 3, nc = wrapJ ? nj : nj + 1;
    for (let i = 0; i <= ni; i++) for (let j = 0; j < nc; j++) { const [p, n, c] = fn(i, j); vtx(M, p, n, c); }
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const a = base + i * nc + j, b = base + i * nc + ((j + 1) % nc), c = a + nc, d = b + nc;
      M.idx.push(a, c, b, b, c, d);
    }
  };
  // surface of revolution round a vertical axis through c. pts: [[radius, y], ...] walked with the solid on the left
  // (anticlockwise in the radius-y plane), so normals face out of the solid. sg -1 mirrors it upside down.
  const rev = (M, c, pts, col, segs, sg = 1) => {
    const N = pts.map((q, i) => {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)], dr = b[0] - a[0], dy = b[1] - a[1];
      return [dy, -dr];
    });
    grid(M, pts.length - 1, segs, true, (i, j) => {
      const an = (j / segs) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), [r, y] = pts[i], [nr, ny] = N[i];
      return [[c[0] + ca * r, c[1] + sg * y, c[2] + sa * r], [ca * nr, sg * ny, sa * nr], col];
    });
  };
  const arc = (cx, cy, rad, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; });

  // ellipsoid at c with radii [rx, ry, rz], turned by rotY: fruit, stones, a bun, a knob, a moth's body
  W.ell = (M, c, r, col, nu = 16, nv = 10, rotY = 0) => {
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    grid(M, nv, nu, true, (i, j) => {
      const ph = (i / nv) * Math.PI, th = (j / nu) * Math.PI * 2, s = Math.sin(ph);
      const x = Math.cos(th) * s, y = -Math.cos(ph), z = Math.sin(th) * s;
      const n = [x / r[0], y / r[1], z / r[2]];
      return [[c[0] + cy * x * r[0] - sy * z * r[2], c[1] + y * r[1], c[2] + sy * x * r[0] + cy * z * r[2]], [cy * n[0] - sy * n[2], n[1], sy * n[0] + cy * n[2]], col];
    });
  };

  // a mug: outer wall (a little narrower at the foot), rounded rim, inner wall, the drink (or an empty floor when
  // drink is null) and a handle on the side handleRotY points to (null: no handle, for a glass, a pot or a bowl).
  // b = centre of the base on the table.
  W.cup = (M, b, r, h, col, drink, handleRotY = 0) => {
    const wall = Math.max(0.0035, r * 0.09), rb = r * 0.9, ri = r - wall, lip = wall / 2, seg = 28;
    const level = drink ? h * 0.82 : h * 0.07;
    rev(M, b, [[0, 0], [rb * 0.97, 0], [rb, 0.002]], col, seg);
    rev(M, b, [[rb, 0.002], [r, h], ...arc(r - lip, h, lip, 0, Math.PI, 6).slice(1), [ri, h * 0.98], [ri - (r - rb) * 0.3, level]], col, seg);
    rev(M, b, [[ri - (r - rb) * 0.3, level], [0, level]], drink || col, seg);
    if (handleRotY === null) return;
    // handle: a tube along a D-shaped curve that leaves the wall low, swings out and joins it again near the rim;
    // its ends sit inside the wall's thickness and thin out there
    const d = [-Math.sin(handleRotY), Math.cos(handleRotY)], tr = Math.max(0.0035, r * 0.11), out = h * 0.3, half = h * 0.27, ym = h * 0.5;
    const curve = th => { const y = ym + half * Math.sin(th); return [rb + ((r - rb) * y) / h - wall / 2 + out * Math.cos(th), y]; };   // [distance from the axis, height]
    const NU = 18, NV = 8, side = [-d[1], 0, d[0]];
    grid(M, NU, NV, true, (i, j) => {
      const th = -Math.PI / 2 + (i / NU) * Math.PI, [q, y] = curve(th), e = 0.001, [q2, y2] = curve(th + e), [q1, y1] = curve(th - e), rr = tr * (0.55 + 0.45 * Math.cos(th));
      const t = [(q2 - q1) * d[0], y2 - y1, (q2 - q1) * d[1]], tl = Math.hypot(t[0], t[1], t[2]);
      const T = [t[0] / tl, t[1] / tl, t[2] / tl], N2 = [T[1] * side[2] - T[2] * side[1], T[2] * side[0] - T[0] * side[2], T[0] * side[1] - T[1] * side[0]];
      const a = (j / NV) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), n = [side[0] * ca + N2[0] * sa, side[1] * ca + N2[1] * sa, side[2] * ca + N2[2] * sa];
      return [[b[0] + d[0] * q + n[0] * rr, b[1] + y + n[1] * rr, b[2] + d[1] * q + n[2] * rr], n, col];
    });
  };

  // a lamp shade: a cone opening at o (radius rB) and rising by h (radius rT at the top, closed there), an inner wall
  // 3 mm inside the outer one (any closer and the two flicker), a rolled rim joining them at the opening.
  // A negative h opens upward (an uplighter).
  W.shade = (M, o, rB, rT, h, col, inside, seg = 36) => {
    const sg = h < 0 ? -1 : 1, H = Math.abs(h), l = Math.hypot(H, rB - rT), nr = H / l, ny = (rB - rT) / l, k = 0.003;
    const iB = [rB - k * nr, -k * ny], iT = [rT - k * nr, H - k * ny];
    rev(M, o, [[rB, 0], [rT, H], [rT * 0.98, H + k * 0.3], [0, H + k * 0.3]], col, seg, sg);
    rev(M, o, [[0, H - k], [iT[0] * 0.98, H - k], iT, iB], inside, seg, sg);
    const ao = Math.atan2(ny, nr);   // from the inner edge round under the opening to the outer edge
    rev(M, o, arc((rB + iB[0]) / 2, iB[1] / 2, k / 2, ao + Math.PI, ao + Math.PI * 2, 5), col, seg, sg);
  };

  W.toMesh = M => F.mesh({ p: new Float32Array(M.p), n: new Float32Array(M.n), c: new Float32Array(M.c), idx: new Uint32Array(M.idx) });

})();
