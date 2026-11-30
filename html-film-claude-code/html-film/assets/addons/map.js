'use strict';
/* Add-on: a map of any land, real or invented, for map scenes (night lights, routes, a country reveal).
   Load after world.js. No map data ships with it: the film passes its own outline.

   const map = W.map({
     land:   [[[a, b], ...], ...],     coastline polygons, one per island (closed implicitly)
     lonlat: false,                    true: points are [lon, lat] in degrees, projected round the land's centre
                                       (equirectangular, fine for one country); false: points are map units [x, z]
     km:     10,                       km per map unit when lonlat is true (pick it so the land spans about 80 to 200 units)
     towns:  [[a, b, people], ...],    where people live, population in thousands (more lights, spread wider)
     ridges: [{ line: [[a, b], ...], h: 1, w: 2 }],   mountain chains: height and half-width in map units
     peaks:  [[a, b, h, r], ...],      single mountains or volcanic cones
     snow:   0.8,                      height where snow starts (map units), or false
     simplify: 0.15,                   drop outline detail finer than this (map units); keeps big outlines fast
     colours: { low, forest, high, rock, snow, sand, bed },   linear RGB overrides for the relief
   });

   North is -z. Map heights are exaggerated (about 1 unit for high mountains) so relief reads from the air.
   map.xz(a, b)              a point given like the outline, in map units [x, z]
   map.inside(x, z)          on land?
   map.polys, map.bounds     outlines in map units, [x0, z0, x1, z1]
   map.lights(n, seed, o)    n night lights by population (points list for F.points); o: { from: [x, z] where they
                             switch on first, speed (s per unit, 0.085), rural (share outside towns, 0.22), warm, cool }
   map.coast(o)              dots along every coast; o: { step 0.45, size 0.32, colour }
   map.land(o)               relief mesh { mesh, H(x, z) } (ground height, sea level 0); o: { cell } grid step in units.
                             Draw with R.mesh(land.mesh, { clip: 0 }) over a night ocean (env.ocean: 1).
   Real outlines: Natural Earth (naturalearthdata.com, public domain) has every country; download it while building,
   keep only the polygons you need, and paste them into scenes.js so the film stays offline. */
(() => {
  const hex = F.hex;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0; return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  const lineD = (x, z, L) => { let m = L.length === 1 ? Math.hypot(x - L[0][0], z - L[0][1]) : 1e9; for (let i = 0; i < L.length - 1; i++) m = Math.min(m, segD(x, z, L[i], L[i + 1])); return m; };
  const inPoly = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  // Douglas-Peucker on a closed ring
  const simplify = (P, tol) => {
    if (!(tol > 0) || P.length < 8) return P;
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
    const st = [[0, P.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let m = -1, md = tol;
      for (let i = a + 1; i < b; i++) { const d = segD(P[i][0], P[i][1], P[a], P[b]); if (d > md) { md = d; m = i; } }
      if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
    }
    const out = P.filter((_, i) => keep[i]);
    return out.length >= 3 ? out : P;
  };
  // value noise for the relief (JS twin of the shader noise, deterministic)
  const hs = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hs(xi, yi), b = hs(xi + 1, yi), c = hs(xi, yi + 1), d = hs(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y) => { let s = 0, a = 0.5; for (let o = 0; o < 5; o++) { s += a * vn(x, y); x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; a *= 0.5; } return s; };
  const ridged = (x, y) => { let s = 0, a = 0.5; for (let o = 0; o < 5; o++) { s += a * (1 - Math.abs(vn(x, y) * 2 - 1)); x = x * 2.1 + 3.1; y = y * 2.1 + 7.7; a *= 0.5; } return s; };

  W.map = spec => {
    const raw = spec.land || [];
    let xz = (a, b) => [a, b];
    if (spec.lonlat) {
      let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9;
      for (const P of raw) for (const [lo, la] of P) { lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); la0 = Math.min(la0, la); la1 = Math.max(la1, la); }
      const [cLo, cLa] = spec.centre || [(lo0 + lo1) / 2, (la0 + la1) / 2], km = spec.km || 10;
      const kx = (111.32 * Math.cos((cLa * Math.PI) / 180)) / km, kz = 110.57 / km;
      xz = (lo, la) => [(lo - cLo) * kx, -(la - cLa) * kz];
    }
    const polys = raw.map(P => simplify(P.map(([a, b]) => xz(a, b)), spec.simplify === undefined ? 0.15 : spec.simplify));
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const P of polys) for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const inside = (x, z) => polys.some(P => inPoly(x, z, P));
    const spread = 10 / (spec.km || 10), towns = (spec.towns || []).map(([a, b, w]) => ({ xz: xz(a, b), w: w || 1, s: 0.075 * Math.sqrt(w || 1) * spread }));
    const ridges = (spec.ridges || []).map(r => ({ line: r.line.map(([a, b]) => xz(a, b)), h: r.h === undefined ? 1 : r.h, w: r.w || 2 }));
    const peaks = (spec.peaks || []).map(([a, b, h, r]) => [...xz(a, b), h, r]);
    const M = { xz, inside, polys, bounds: [x0, z0, x1, z1] };

    // night lights: warm homes and cooler businesses, clustered round the towns, a share scattered in the country
    M.lights = (n, seed, o = {}) => {
      const r = F.rng(seed), total = towns.reduce((a, b) => a + b.w, 0);
      const from = o.from || [(x0 + x1) / 2, (z0 + z1) / 2], speed = o.speed === undefined ? 0.085 : o.speed, rural = towns.length ? (o.rural === undefined ? 0.22 : o.rural) : 1;
      const warm = o.warm || hex('#ffb26b'), cool = o.cool || hex('#bcd6ff');
      const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
      const out = [];
      for (let tries = 0; out.length < n && tries < n * 20; tries++) {
        let x, z;
        if (r() < rural) { x = x0 + r() * (x1 - x0); z = z0 + r() * (z1 - z0); }
        else { let pick = r() * total, t = towns[0]; for (const tw of towns) { pick -= tw.w; if (pick <= 0) { t = tw; break; } } x = t.xz[0] + gauss() * t.s; z = t.xz[1] + gauss() * t.s; }
        if (!inside(x, z)) continue;
        const biz = r() < 0.09, k = 0.6 + r() * 1.8, d = Math.hypot(x - from[0], z - from[1]);
        out.push({ p: [x, 0.05, z], c: W.mul(biz ? cool : warm, k * (biz ? 1.4 : 0.9)), s: 0.07 + r() * 0.09, t: 0.8 + d * speed + r() * 1.4, ph: r() * 6.28 });
      }
      return out;
    };
    M.coast = (o = {}) => {
      const out = [], c = o.colour || hex('#5a7cb0', 0.8), step = o.step || 0.45, s = o.size || 0.32;
      for (const P of polys) for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(L / step);
        for (let j = 0; j < k; j++) { const u = j / k; out.push({ p: [a[0] + (b[0] - a[0]) * u, 0.04, a[1] + (b[1] - a[1]) * u], c, s, t: -1 }); }
      }
      return out;
    };

    // relief: a heightfield over the land (pasture, forest, tussock, rock, snow, sand), sea floor dropping offshore
    M.land = (o = {}) => {
      const pad = 8, X0 = x0 - pad, X1 = x1 + pad, Z0 = z0 - pad, Z1 = z1 + pad;
      const S = o.cell || Math.max(X1 - X0, Z1 - Z0) / 360;
      const nx = Math.round((X1 - X0) / S) + 1, nz = Math.round((Z1 - Z0) / S) + 1, N = nx * nz;
      const ins = new Uint8Array(N), dist = new Float32Array(N).fill(1e9), hgt = new Float32Array(N);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) ins[j * nx + i] = inside(X0 + i * S, Z0 + j * S) ? 1 : 0;
      // distance to the shore in cells (two-pass chamfer), inland and offshore
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, v = ins[k];
        if ((i > 0 && ins[k - 1] !== v) || (i < nx - 1 && ins[k + 1] !== v) || (j > 0 && ins[k - nx] !== v) || (j < nz - 1 && ins[k + nx] !== v)) dist[k] = 0.5;
      }
      const D2 = Math.SQRT2;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; let d = dist[k];
        if (i > 0) d = Math.min(d, dist[k - 1] + 1);
        if (j > 0) { d = Math.min(d, dist[k - nx] + 1); if (i > 0) d = Math.min(d, dist[k - nx - 1] + D2); if (i < nx - 1) d = Math.min(d, dist[k - nx + 1] + D2); }
        dist[k] = d;
      }
      for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i; let d = dist[k];
        if (i < nx - 1) d = Math.min(d, dist[k + 1] + 1);
        if (j < nz - 1) { d = Math.min(d, dist[k + nx] + 1); if (i < nx - 1) d = Math.min(d, dist[k + nx + 1] + D2); if (i > 0) d = Math.min(d, dist[k + nx - 1] + D2); }
        dist[k] = d;
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = X0 + i * S, z = Z0 + j * S, d = dist[k] * S;
        if (!ins[k]) { hgt[k] = -(0.03 + 0.3 * sm(0, 9, d)); continue; }
        const coast = sm(0, 2.4, d);
        let h = 0.02 + 0.06 * coast + 0.2 * coast * fbm(x * 0.12, z * 0.12);
        ridges.forEach((rg, q) => { const dr = lineD(x, z, rg.line); h += coast * rg.h * Math.exp(-(dr * dr) / (2 * rg.w * rg.w)) * (0.25 + 0.8 * ridged(x * 0.3 + q * 5, z * 0.3)) * (0.75 + 0.5 * vn(x * 0.09, z * 0.09)); });
        for (const [cx, cz, ch, cr] of peaks) { const q = Math.hypot(x - cx, z - cz) / cr; h += ch * Math.exp(-q * q * 1.6); }
        hgt[k] = h;
      }
      const at = (i, j) => hgt[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
      const C = spec.colours || {}, snow = spec.snow === undefined ? 0.8 : spec.snow;
      const LOW = C.low || hex('#3d5230', 0.55), FOREST = C.forest || hex('#1d3320', 0.55), HIGH = C.high || hex('#7a6c45', 0.5), ROCK = C.rock || hex('#5a5652', 0.5);
      const SNOW = C.snow || hex('#e8ecf2', 0.85), SAND = C.sand || hex('#b5a07a', 0.5), BED = C.bed || hex('#1c2a30', 0.6);
      const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const p = new Float32Array(N * 3), n = new Float32Array(N * 3), c = new Float32Array(N * 3);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = X0 + i * S, z = Z0 + j * S, h = hgt[k];
        const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * S), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * S), l = Math.hypot(gx, 1, gz);
        p.set([x, h, z], k * 3); n.set([-gx / l, 1 / l, -gz / l], k * 3);
        const slope = 1 - 1 / l;
        let col;
        if (!ins[k]) col = BED;
        else {
          col = mix3(LOW, FOREST, sm(0.45, 0.6, fbm(x * 0.3 + 4, z * 0.3)) * 0.8 + sm(0.1, 0.35, slope) * 0.2);
          col = mix3(col, HIGH, sm(0.35, 0.6, h));
          col = mix3(col, ROCK, sm(0.25, 0.55, slope) * sm(0.3, 0.6, h));
          if (snow !== false) col = mix3(col, SNOW, sm(snow - 0.02 + 0.25 * vn(x * 0.7, z * 0.7), snow + 0.28, h) * (1 - sm(0.5, 0.8, slope) * 0.6));
          col = mix3(col, SAND, 1 - sm(0.2, 0.7, dist[k] * S));
        }
        c.set(col, k * 3);
      }
      const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
      let q = 0;
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, cc = a + nx, dd = cc + 1; idx[q++] = a; idx[q++] = cc; idx[q++] = b; idx[q++] = b; idx[q++] = cc; idx[q++] = dd; }
      const H = (x, z) => {
        const fx = (x - X0) / S, fz = (z - Z0) / S, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return 0;
        return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
      };
      return { mesh: F.mesh({ p, n, c, idx }), H };
    };
    return M;
  };
})();
