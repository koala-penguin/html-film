'use strict';
/* people.js: believable people for the film engine (API: references/modules.md in the html-film skill).
   F.people(list, { lod }) builds one smooth, procedurally modelled adult body (head with nose, brow, ears and jaw; neck;
   shaped torso; arms, hands with fingers (lod 0); legs; shoes; 5 hair styles; hi-vis vest; phone; microphone), skinned
   to 17 bones with 2-bone blending at the joints, instanced per person. A bone pass computes each person's pose and
   bone matrices once per frame into a float texture (51 x people), so the 9 or so geometry passes only fetch 2 matrices. lod 0 is about 11.8k triangles (close-ups), lod 1 about 1.5k (crowds, anyone further than about 4 m).
   R.people(handle, { time, beat }) draws it in 'shadow', 'z' and 'main'. Pose angles are computed in the vertex shader
   from the pose, time, a per-person phase and the music beat, so nobody moves in sync.
   list item: { p, ry, h, pose, ph, outfit: { top, bottom, shoes, skin, hair, hairStyle, vest, vestColor, sleeves }, build, fem, t0 }
   poses: stand, walk, cheer, sway, phone, sing, guitar, keys, drum, dig, plant, carry, clap, type, sit, call. Local forward is +Z.
   type and sit are seated on a 0.46 m seat at a 0.73 m desk: put p 0.72 m behind the desk centre, facing the desk
   (the scene draws the chair and desk). call stands with a phone at the right ear, its screen toward the cheek. */
(() => {
  const { gl, program, set, useLit, buf, attr, NOISE, LIGHT, Z_FS, DEPTH_FS } = F.ext;
  const R = F.R;
  const POSES = { stand: 0, sway: 1, cheer: 2, phone: 3, clap: 4, sing: 5, guitar: 6, keys: 7, drum: 8, dig: 9, plant: 10, carry: 11, walk: 12, type: 13, sit: 14, call: 15 };
  // skeleton: rest joint positions for a 1.75 m adult (left = +x), parents
  const PAR = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
  const JR = [[0, 0.97, 0], [0, 1.08, -0.005], [0, 1.26, -0.01], [0, 1.47, -0.012], [0, 1.575, -0.01],
    [0.185, 1.43, -0.01], [0.212, 1.155, -0.012], [0.225, 0.905, 0.01], [-0.185, 1.43, -0.01], [-0.212, 1.155, -0.012], [-0.225, 0.905, 0.01],
    [0.095, 0.93, 0], [0.1, 0.51, 0.012], [0.105, 0.09, -0.012], [-0.095, 0.93, 0], [-0.1, 0.51, 0.012], [-0.105, 0.09, -0.012]];
  const RG = { skin: 0, top: 1, bottom: 2, shoe: 3, hair: 4, upperArm: 8, foreArm: 9, vest: 10, phone: 11, mic: 12, belt: 13, face: 14, frame: 15, lens: 16, box: 17, call: 18 };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const g2 = x => Math.exp(-x * x);

  /* ---------- mesh building ---------- */
  function MB() { return { p: [], b: [], f: [], u: [], hint: [], s: [], idx: [] }; }
  // q.s2 = [second bone, its weight]: linear blend skinning at the joints (0 weight = rigid)
  function vert(m, q) {
    m.p.push(q.p[0], q.p[1], q.p[2]); m.b.push(q.bone, q.region, q.aux1 || 0, q.aux2 || 0); m.s.push(...(q.s2 || [q.bone, 0]));
    const f = q.fem || [0, 0, 0], u = q.bld || [0, 0, 0], h = q.hint || [0, 1, 0];
    m.f.push(f[0], f[1], f[2]); m.u.push(u[0], u[1], u[2]); m.hint.push(h[0], h[1], h[2]);
  }
  // rings x segs grid: fn(t in 0..1, angle) -> vertex record
  function lathe(m, rings, segs, fn) {
    const base = m.p.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j < segs; j++) vert(m, fn(i / rings, (j / segs) * Math.PI * 2));
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = base + i * segs + j, b = base + i * segs + ((j + 1) % segs), c = a + segs, d = b + segs;
      m.idx.push(a, c, b, b, c, d);
    }
  }
  // open patch (no wrap): ni x nj grid, fn(u, v)
  function patch(m, ni, nj, fn) {
    const base = m.p.length / 3;
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) vert(m, fn(i / ni, j / nj));
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const a = base + i * (nj + 1) + j, b = a + 1, c = a + nj + 1, d = c + 1;
      m.idx.push(a, c, b, b, c, d);
    }
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // capsule from A to B with radii r0 -> r1, elliptical by ex/ez on the two cross axes; o.bulge = [t, amount, width];
  // o.b0 / o.b1: the bones across the joint at A / at B, blended in up to half way at the joint
  function capsule(m, A, Bp, r0, r1, rings, segs, bone, region, o = {}) {
    const d = sub(Bp, A), len = Math.hypot(d[0], d[1], d[2]), dn = nrm(d);
    const ref = Math.abs(dn[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1];
    const u = nrm(crs(dn, ref)), w = crs(dn, u), total = len + r0 + r1, ex = o.ex || 1, ez = o.ez || 1;
    lathe(m, rings, segs, (t, a) => {
      const s = -r0 + t * total;
      let r = s < 0 ? r0 * Math.sqrt(Math.max(0, 1 - (s / r0) ** 2)) : s > len ? r1 * Math.sqrt(Math.max(0, 1 - ((s - len) / r1) ** 2)) : r0 + (r1 - r0) * (s / len);
      const k = Math.min(1, Math.max(0, s / len));
      if (o.bulge) r *= 1 + o.bulge[1] * g2((k - o.bulge[0]) / o.bulge[2]) * (o.bulgeBack ? 0.5 + 0.5 * Math.max(0, -Math.sin(a)) : 1);
      const ca = Math.cos(a) * ex, sa = Math.sin(a) * ez, c = [A[0] + dn[0] * s, A[1] + dn[1] * s, A[2] + dn[2] * s];
      const off = [u[0] * ca * r + w[0] * sa * r, u[1] * ca * r + w[1] * sa * r, u[2] * ca * r + w[2] * sa * r];
      const p = [c[0] + off[0], c[1] + off[1], c[2] + off[2]];
      if (o.floor !== undefined) p[1] = Math.max(p[1], o.floor);
      const on = nrm(off[0] || off[1] || off[2] ? off : dn), q = s / len;
      const w0 = o.b0 !== undefined ? 0.5 * (1 - sm(-0.1, 0.32, q)) : 0, w1 = o.b1 !== undefined ? 0.5 * sm(0.68, 1.1, q) : 0;
      return { p, bone, region, s2: w0 >= w1 ? [w0 ? o.b0 : bone, w0] : [o.b1, w1], aux1: o.aux1 || 0, aux2: k, hint: s < 0 ? nrm([on[0] - dn[0], on[1] - dn[1], on[2] - dn[2]]) : s > len ? nrm([on[0] + dn[0], on[1] + dn[1], on[2] + dn[2]]) : on,
        fem: o.fem ? off.map(v => v * o.fem) : null, bld: o.bld ? off.map(v => v * o.bld) : null };
    });
  }
  function ellipsoid(m, c, rx, ry, rz, rings, segs, bone, region, aux1 = 0) {
    lathe(m, rings, segs, (t, a) => {
      const ph = t * Math.PI, s = Math.sin(ph), off = [Math.cos(a) * s * rx, Math.cos(ph) * ry, Math.sin(a) * s * rz];
      return { p: [c[0] + off[0], c[1] + off[1], c[2] + off[2]], bone, region, aux1, hint: nrm([off[0] / rx, off[1] / ry, off[2] / rz]) };
    });
  }

  // head surface: t from chin (0) to crown (1), a around (+z = face). k scales out from the head centre.
  const HC = [0, 1.665, 0.006];
  function headP(t, a, k = 1, face = true) {
    const y = 1.552 + 0.232 * t, fr = Math.max(Math.sin(a), 0);
    const tt = Math.min(1, Math.max(0, 0.06 + t * 0.94)), s = Math.pow(Math.sin(Math.PI * tt), tt > 0.5 ? 0.3 : 0.5);
    const jaw = 0.8 + 0.2 * sm(0.04, 0.42, t);
    const rx = 0.077 * s * jaw, rz = 0.095 * s * (0.84 + 0.16 * sm(0.15, 0.6, t));
    let x = Math.cos(a) * rx, z = Math.sin(a) * rz * (Math.sin(a) > 0 ? 0.92 : 1.04) + 0.006;
    if (face) {
      z += fr * fr * (0.024 * g2((y - 1.636) / 0.024) * g2(x / 0.015) + 0.007 * g2((y - 1.694) / 0.012) * (1 - sm(0.04, 0.07, Math.abs(x)))
        - 0.007 * Math.exp(-(((Math.abs(x) - 0.033) / 0.017) ** 2 + ((y - 1.673) / 0.012) ** 2)) + 0.008 * g2((y - 1.575) / 0.018) * g2(x / 0.03));
      x += Math.sign(x) * 0.004 * g2((y - 1.648) / 0.02) * fr;
    }
    return [HC[0] + (x - HC[0]) * k, HC[1] + (y - HC[1]) * k, HC[2] + (z - HC[2]) * k];
  }
  // the hair cap sits 9% out from the skull, a little more on top (volume); style 3 shares it.
  // Hairline height round the head: 1.733 at the forehead, 1.658 over the ears, 1.597 at the nape (low enough to meet the neck)
const style3K = (a, t) => 1.07 + 0.035 * Math.max(0, t - 0.55);
  const hairY = a => { const fr = Math.max(Math.sin(a), 0); return 1.597 + 0.136 * Math.pow(fr, 1.4) + 0.061 * Math.cos(a) ** 2 * (1 - fr); };

  /* Torso cross-sections, rows [y, half width, half depth, z offset], lofted from the crotch (0.86) to 1.56.
     The top rows (1.42 up) are the shoulders and trapezius: they rise to meet the neck at the back and sides, so the
     neck base sits at about 0.855 of the height and the neck shows only about 6 cm above the shoulders (less behind).
     Do not lower or narrow these rows: with the old top (closing at 1.52) the neck read long and thin, worst from
     behind and on seated people. The front of the neck stays visible through the neckline dip in torso() below. */
  function torsoTable(y) {
    const T = [[0.86, 0.0, 0.0, 0], [0.875, 0.13, 0.085, -0.004], [0.9, 0.158, 0.103, -0.01], [0.96, 0.17, 0.11, -0.016], [1.0, 0.164, 0.105, -0.012], [1.06, 0.148, 0.097, -0.004],
      [1.14, 0.152, 0.101, 0.002], [1.23, 0.163, 0.113, 0.006], [1.31, 0.172, 0.117, 0.006], [1.38, 0.178, 0.11, 0.0],
      [1.42, 0.176, 0.102, -0.005], [1.46, 0.163, 0.094, -0.009], [1.495, 0.13, 0.084, -0.012], [1.525, 0.092, 0.074, -0.014], [1.548, 0.066, 0.066, -0.014], [1.56, 0.0, 0.0, -0.014]];
    let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++;
    const a = T[i], b = T[i + 1], k = sm(0, 1, (y - a[0]) / (b[0] - a[0]));
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
  }
  // the neckline: torso vertices drop by up to 4.2 cm at the front of the neck (front = max(sin angle, 0))
  const neckDip = (y, a) => 0.042 * sm(1.43, 1.56, y) * Math.max(Math.sin(a), 0) ** 2;
  // the neck: radius 0.071 at its base (1.47) to 0.062 at the top (1.585), its axis leaning slightly forward
  const NECK = [[0, 1.47, -0.016], [0, 1.585, -0.008], 0.071, 0.062];
  const neckAt = y => { const k = (y - 1.47) / 0.115; return [NECK[2] + (NECK[3] - NECK[2]) * k, NECK[0][2] + (NECK[1][2] - NECK[0][2]) * k]; };
  // where the torso surface meets the neck at angle a (after the dip): the collar band sits on this line
  const neckline = a => {
    for (let y = 1.43; y < 1.56; y += 0.002) {
      const [rx, rz, zo] = torsoTable(y), yy = y - neckDip(y, a), [nr, nz] = neckAt(yy);
      if (Math.hypot(Math.cos(a) * rx, Math.sin(a) * rz + zo - nz) < nr + 0.002) return yy;
    }
    return 1.53;
  };
  const torsoBone = y => (y < 1.04 ? 0 : y < 1.22 ? 1 : 2);
  // second bone and weight for the torso: pelvis/spine round y 1.04, spine/chest round 1.22 (weights meet at 0.5)
  const torsoS2 = y => { const a = sm(0.97, 1.11, y), b = sm(1.15, 1.29, y); return y < 1.04 ? [1, a] : y < 1.13 ? [0, 1 - a] : y < 1.22 ? [2, b] : [1, 1 - b]; };

  function build(lod) {
    const m = MB(), L = lod === 0;
    const HS = L ? 40 : 12, HR = L ? 22 : 9;
    // head
    lathe(m, HR, HS, (u, a) => { const t = 0.5 - 0.5 * Math.cos(Math.PI * u); return { p: headP(t, a, 1, L), bone: 4, region: RG.face, hint: nrm(sub(headP(t, a, 1, false), HC)) }; });
    if (L) for (const sx of [1, -1]) ellipsoid(m, [sx * 0.074, 1.655, -0.004], 0.011, 0.029, 0.019, 6, 10, 4, RG.skin);
    // hair: cap (short, long, bun), curly cap, long sheet, bun
    const capRings = L ? 9 : 5;
    lathe(m, capRings, HS, (t, a) => {
      const t0 = (hairY(a) - 1.552) / 0.232, tt = t0 + (1 - t0) * Math.sin(t * Math.PI / 2);
      const k = style3K(a, tt) + (L ? 0.006 * Math.sin(a * 7 + tt * 5) * Math.sin(a * 3 - tt * 9) : 0);
      return { p: headP(tt, a, k, false), bone: 4, region: RG.hair, aux1: 1 | 2 | 4 | 8 | (L ? 0 : 16), aux2: t, hint: nrm(sub(headP(tt, a, 1, false), HC)) };
    });
    if (L) lathe(m, 11, HS, (t, a) => {
      const t0 = (hairY(a) - 0.012 - 1.552) / 0.232, tt = t0 + (1 - t0) * t;
      const p = headP(tt, a, 1.14 + 0.03 * Math.sin(a * 9 + tt * 23) * Math.sin(a * 5 - tt * 17), false);
      return { p, bone: 4, region: RG.hair, aux1: 16, aux2: t, hint: nrm(sub(p, HC)) };
    });
    patch(m, L ? 10 : 4, L ? 18 : 6, (i, j) => {
      const a = Math.PI * (1.06 + 0.88 * j), y = 1.67 - 0.3 * i;
      const k = sm(1.6, 1.4, y), head = headP(Math.min(1, Math.max(0, (Math.max(y, 1.58) - 1.552) / 0.232)), a, 1.08, false);
      const p = [head[0] * (1 + 0.25 * k), y, head[2] - 0.018 * k];
      return { p, bone: 3, region: RG.hair, aux1: 2, aux2: 1 - i, hint: nrm([Math.cos(a), 0.1, Math.sin(a)]) };
    });
    ellipsoid(m, [0, 1.716, -0.098], 0.042, 0.038, 0.04, L ? 8 : 4, L ? 14 : 6, 4, RG.hair, 4);
    // neck (NECK above): thick enough to read as a neck from behind, its base hidden by the trapezius
    capsule(m, NECK[0], NECK[1], NECK[2], NECK[3], L ? 5 : 2, L ? 16 : 6, 3, RG.skin, { b0: 2, b1: 4 });
    // shirt collar: a band 2 cm high lying on the neckline (high at the back, low in front). Its lower edge sits just
    // outside the torso and grows with `build` like the torso does; its upper edge hugs the neck.
    lathe(m, L ? 2 : 1, L ? 24 : 8, (t, a) => {
      const y = neckline(a) - 0.005 + 0.022 * t, [nr, nz] = neckAt(y), r = nr + 0.0045 - 0.0027 * t, c = Math.cos(a), s = Math.sin(a);
      return { p: [c * r, y, s * r + nz], bone: 2, region: RG.top, s2: [3, 0.4 * t], hint: [c, 0, s], bld: [c * r * 0.11 * (1 - t), 0, s * r * 0.11 * (1 - t)] };
    });
    // torso and the hi-vis vest over it
    const TR = L ? 22 : 9, TS = L ? 32 : 10;
    const torso = (k, y0, y1, region) => lathe(m, region === RG.vest ? (L ? 12 : 5) : TR, TS, (t, a) => {
      const y = y0 + (y1 - y0) * t, [rx, rz, zo] = torsoTable(y), fr = Math.max(Math.sin(a), 0);
      const x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k + zo;
      const fem = [x * (y < 1.03 ? 0.08 : y < 1.18 ? -0.07 * sm(1.03, 1.09, y) : y > 1.37 ? -0.045 : 0), 0, 0.03 * g2((y - 1.29) / 0.045) * Math.pow(fr, 1.5) * (1 - 0.5 * Math.abs(Math.cos(a)))];
      const bld = [x * 0.13, 0, z * 0.12 + 0.04 * g2((y - 1.13) / 0.06) * Math.pow(fr, 1.2)];
      const reg = region !== undefined ? region : y < 1.022 ? RG.bottom : y < 1.046 ? RG.belt : RG.top;
      return { p: [x, y - neckDip(y, a), z], bone: torsoBone(y), region: reg, aux1: region === RG.vest ? 1 : 0, fem, bld, hint: [Math.cos(a), 0, Math.sin(a)], s2: torsoS2(y) };
    });
    torso(1, 0.86, 1.56);
    torso(1.055, 1.02, 1.445, RG.vest);
    // arms (left +x, right -x), hands with thumbs
    const AR = L ? 12 : 5, AS = L ? 14 : 6;
    for (const sx of [1, -1]) {
      const up = sx > 0 ? 5 : 8, fo = up + 1, ha = up + 2;
      // upper arm from inside the deltoid (blended with the chest), forearm, then the hand
      capsule(m, [sx * 0.17, 1.415, -0.01], [sx * 0.212, 1.155, -0.012], 0.054, 0.04, AR, AS, up, RG.upperArm, { bulge: [0.22, 0.08, 0.22], fem: -0.08, bld: 0.14, b0: 2, b1: fo });
      capsule(m, [sx * 0.212, 1.155, -0.012], [sx * 0.225, 0.915, 0.01], 0.041, 0.031, L ? 10 : 4, AS, fo, RG.foreArm, { bulge: [0.25, 0.12, 0.25], fem: -0.06, bld: 0.12, b0: up, b1: ha });
      if (!L) capsule(m, [sx * 0.226, 0.9, 0.012], [sx * 0.232, 0.765, 0.03], 0.03, 0.022, 4, 6, ha, RG.skin, { ex: 0.6, ez: 1.45, b0: fo });
      else {
        // palm (thin across x, the palm facing the body), four fingers in two joints curled a little toward the palm, a thumb
        capsule(m, [sx * 0.226, 0.9, 0.012], [sx * 0.23, 0.818, 0.016], 0.025, 0.023, 7, 12, ha, RG.skin, { ex: 0.56, ez: 1.62, b0: fo });
        [[0.026, 0.074], [0.009, 0.082], [-0.008, 0.077], [-0.024, 0.062]].forEach(([dz, len], f) => {
          const k0 = [sx * 0.229, 0.822, 0.016 + dz], r0 = 0.0088 - f * 0.0006;
          const k1 = [k0[0] - sx * 0.008, k0[1] - len * 0.55, k0[2] + dz * 0.12], k2 = [k1[0] - sx * 0.016, k1[1] - len * 0.4, k1[2] + dz * 0.05];
          capsule(m, k0, k1, r0, r0 * 0.9, 3, 7, ha, RG.skin, { ez: 1.05 });
          capsule(m, k1, k2, r0 * 0.9, r0 * 0.78, 3, 7, ha, RG.skin, { ez: 1.05 });
        });
        capsule(m, [sx * 0.216, 0.888, 0.032], [sx * 0.206, 0.846, 0.058], 0.0125, 0.0105, 3, 8, ha, RG.skin);
        capsule(m, [sx * 0.206, 0.846, 0.058], [sx * 0.198, 0.818, 0.068], 0.0105, 0.0088, 3, 8, ha, RG.skin);
      }
    }
    // legs, shoes
    const LR = L ? 12 : 6, LS = L ? 16 : 6;
    for (const sx of [1, -1]) {
      const th = sx > 0 ? 11 : 14, sh = th + 1, ft = th + 2;
      capsule(m, [sx * 0.093, 0.95, 0.0], [sx * 0.1, 0.51, 0.012], 0.088, 0.056, LR, LS, th, RG.bottom, { bulge: [0.2, 0.06, 0.3], fem: 0.07, bld: 0.12, b0: 0, b1: sh });
      capsule(m, [sx * 0.1, 0.51, 0.012], [sx * 0.105, 0.095, -0.012], 0.054, 0.037, LR, L ? 14 : 6, sh, RG.bottom, { bulge: [0.28, 0.14, 0.2], bulgeBack: 1, bld: 0.1, b0: th });
      capsule(m, [sx * 0.106, 0.045, -0.07], [sx * 0.11, 0.04, 0.15], 0.046, 0.04, L ? 10 : 5, L ? 14 : 6, ft, RG.shoe, { ex: 1.0, ez: 0.92, floor: 0.0 });
    }
    // a phone in the right hand, a microphone in the right hand (shown only for those poses).
    // box(): `screen` is the normal of the screen face, marked with aux1 = scrK (1 lit, 2 switched off)
    const box = (c, s, bone, region, screen, scrK = 1) => {
      const base = m.p.length / 3, F6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      for (const n of F6) {
        const a = Math.abs(n[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0], b = crs(n, a), k = m.p.length / 3, lit = screen && n[0] === screen[0] && n[1] === screen[1] && n[2] === screen[2] ? scrK : 0;
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vert(m, { p: [0, 1, 2].map(i => c[i] + (n[i] + a[i] * x + b[i] * y) * s[i] * 0.5), bone, region, hint: n, aux1: lit });
        m.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
      return base;
    };
    // held up to film ('phone', screen lit, toward the holder); flat in the palm for a call ('call', screen toward the
    // cheek and off, as phones do during a call)
    box([-0.232, 0.775, 0.05], [0.075, 0.14, 0.012], 10, RG.phone, [0, 0, 1]);
    box([-0.198, 0.8, 0.014], [0.012, 0.14, 0.072], 10, RG.call, [1, 0, 0], 2);
    capsule(m, [-0.228, 0.84, 0.035], [-0.232, 0.7, 0.05], 0.014, 0.022, L ? 8 : 3, L ? 10 : 5, 10, RG.mic);
    if (L) {
      // glasses: two rounded rims in front of the eyes, a bridge, arms back to the ears, tinted lenses
      const ez = 0.11, ey = 1.675, rr = 0.0045;
      for (const sx of [1, -1]) {
        const cx = sx * 0.034, rim = [];
        for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); rim.push([cx + Math.sign(c) * Math.pow(Math.abs(c), 0.7) * 0.022, ey + Math.sign(sn) * Math.pow(Math.abs(sn), 0.8) * 0.0165, ez - 0.004 * c * sx]); }
        for (let i = 0; i < 20; i++) capsule(m, rim[i], rim[i + 1], rr, rr, 1, 5, 4, RG.frame);
        lathe(m, 1, 20, (t, a) => { const c = Math.cos(a), sn = Math.sin(a), q = t * 0.98; return { p: [cx + Math.sign(c) * Math.pow(Math.abs(c), 0.7) * 0.021 * q, ey + Math.sign(sn) * Math.pow(Math.abs(sn), 0.8) * 0.0155 * q, ez - 0.004 * c * sx * q + 0.001], bone: 4, region: RG.lens, hint: [0, 0, 1] }; });
        capsule(m, [sx * 0.056, ey + 0.004, ez - 0.006], [sx * 0.079, ey + 0.002, 0.04], rr, rr, 2, 5, 4, RG.frame);
        capsule(m, [sx * 0.079, ey + 0.002, 0.04], [sx * 0.08, ey - 0.012, -0.012], rr, rr, 2, 5, 4, RG.frame);
      }
      capsule(m, [-0.012, ey + 0.004, ez + 0.002], [0.012, ey + 0.004, ez + 0.002], rr, rr, 1, 5, 4, RG.frame);
    }
    box([0, 1.02, 0.34], [0.42, 0.3, 0.3], 2, RG.box);
    // smooth normals, oriented outward by the hints
    const P = m.p, n = new Float32Array(P.length);
    for (let i = 0; i < m.idx.length; i += 3) {
      const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3;
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], f = crs(e1, e2);
      for (const v of [a, b, c]) { n[v] += f[0]; n[v + 1] += f[1]; n[v + 2] += f[2]; }
    }
    for (let v = 0; v < n.length; v += 3) {
      let x = n[v], y = n[v + 1], z = n[v + 2]; const h = [m.hint[v], m.hint[v + 1], m.hint[v + 2]];
      let l = Math.hypot(x, y, z);
      if (l < 1e-9) { [x, y, z] = h; l = 1; }
      if (x * h[0] + y * h[1] + z * h[2] < 0) { x = -x; y = -y; z = -z; }
      n[v] = x / l; n[v + 1] = y / l; n[v + 2] = z / l;
    }
    const V = P.length / 3, data = new Float32Array(V * 18);
    for (let v = 0; v < V; v++) {
      data.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], n[v * 3], n[v * 3 + 1], n[v * 3 + 2]], v * 18);
      data.set(m.b.slice(v * 4, v * 4 + 4), v * 18 + 6);
      data.set(m.f.slice(v * 3, v * 3 + 3), v * 18 + 10);
      data.set(m.u.slice(v * 3, v * 3 + 3), v * 18 + 13);
      data.set(m.s.slice(v * 2, v * 2 + 2), v * 18 + 16);
    }
    return { data, idx: V > 65535 ? new Uint32Array(m.idx) : new Uint16Array(m.idx), big: V > 65535 };
  }

  /* ---------- shaders ---------- */
  const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;
  // pose angles and the skeleton, used by the bone pass (one texel row per person, 3 texels per bone)
  const POSE = `
const int PAR[17] = int[](${PAR.join(',')});
const vec3 JR[17] = vec3[](${JR.map(v3).join(',')});
mat3 rotE(vec3 a){
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
  mat3 X = mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx), Y = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy), Z = mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.);
  return Y*X*Z;
}
// pose angles per bone (x: pitch, +bends the torso forward, -raises an arm or thigh forward; y: yaw; z: roll, +lifts the left arm out)
void pose(int P, float t, float ph, float beat, out vec3 A[17], out vec3 off){
  for(int i=0;i<17;i++) A[i] = vec3(0.);
  float w = ph*6.2832;
  off = vec3(.012*sin(t*.55 + w), 0., 0.);
  A[0] = vec3(0., 0., .025*sin(t*.55 + w));
  A[1] = vec3(.02 + .01*sin(t*1.5 + w), 0., -.015*sin(t*.55 + w));
  A[2] = vec3(.015*sin(t*1.6 + w*1.3), 0., 0.);
  A[3] = vec3(.03*sin(t*.35 + w*2.), .12*sin(t*.23 + w*3.), 0.);
  A[4] = vec3(.03*sin(t*.41 + w*1.7), .14*sin(t*.19 + w*2.3), .02*sin(t*.3 + w));
  A[5] = vec3(-.08, 0., .1 + .02*sin(t*.7 + w)); A[8] = vec3(-.08, 0., -.1 - .02*sin(t*.8 + w));
  A[6] = vec3(-.25, 0., 0.); A[9] = vec3(-.22, 0., 0.);
  A[11] = vec3(-.02, 0., .02); A[14] = vec3(-.02, 0., -.02);
  A[12] = vec3(.04, 0., 0.); A[15] = vec3(.05, 0., 0.);
  float bt = beat*(.6 + .4*fract(ph*7.3));
  if(P == 1){ // audience: bob on the beat, sway, sometimes one arm up
    off.y = -.025*bt; A[11].x -= .08*bt; A[14].x -= .08*bt; A[12].x += .14*bt; A[15].x += .14*bt;
    A[1].z += .05*sin(t*2.5 + w); A[4].x += .1*bt;
    if(ph > .8){ A[8] = vec3(-.35, 0., -2.55 - .25*sin(t*3. + w)); A[9] = vec3(-.35, 0., 0.); }
  } else if(P == 2){ // cheering
    float s = sin(t*3.2 + w);
    A[5] = vec3(-.25, 0., 2.5 + .2*s); A[8] = vec3(-.25, 0., -2.5 + .2*s); A[6] = vec3(-.4, 0., 0.); A[9] = vec3(-.4, 0., 0.);
    off.y = .04*bt; A[4].x -= .12;
  } else if(P == 3){ // filming with a phone held up
    A[8] = vec3(-1.85, 0., -.22); A[9] = vec3(-.55, 0., 0.); A[10] = vec3(-.3, 0., 0.); A[4].x -= .12; A[3].x -= .05;
  } else if(P == 4){ // clapping
    float c = .5 + .5*sin(t*10. + w);
    A[5] = vec3(-.85, 0., -.3 + .22*c); A[8] = vec3(-.85, 0., .3 - .22*c); A[6] = vec3(-1.05, 0., 0.); A[9] = vec3(-1.05, 0., 0.);
  } else if(P == 5){ // singing: mic at the mouth, the other hand gesturing
    A[8] = vec3(-.35, 0., -.3); A[9] = vec3(-2.05, 0., 0.); A[10] = vec3(.2, 0., 0.);
    float gs = .5 + .5*sin(t*.9 + w);
    A[5] = vec3(-.55 - .35*gs, 0., .45); A[6] = vec3(-.6, 0., 0.);
    A[4] = vec3(-.03 + .04*sin(t*1.1), .1*sin(t*.4), 0.); A[1].z += .04*sin(t*1.3);
  } else if(P == 6){ // guitar: fretting hand out at the neck, strumming hand at the body
    A[5] = vec3(-.55, -.35, .5); A[6] = vec3(-1.05, 0., 0.); A[7] = vec3(.2, 0., 0.);
    A[8] = vec3(-.35, 0., -.12); A[9] = vec3(-1.25 + .22*sin(t*13.2 + w), 0., 0.);
    A[2].y = .18; A[4].x += .08*bt; off.y = -.02*bt; A[12].x += .1*bt; A[15].x += .1*bt;
  } else if(P == 7){ // keyboard
    A[5] = vec3(-.5, 0., -.18); A[8] = vec3(-.5, 0., .18); A[6] = vec3(-.95, 0., 0.); A[9] = vec3(-.95, 0., 0.);
    A[7] = vec3(.35 + .08*sin(t*7. + w), 0., 0.); A[10] = vec3(.35 + .08*sin(t*6.3 + w + 1.), 0., 0.); A[4].x += .1*bt;
  } else if(P == 8){ // drummer on a throne
    off.y = -.42; A[11] = vec3(-1.45, 0., .16); A[14] = vec3(-1.45, 0., -.16); A[12] = vec3(1.35, 0., 0.); A[15] = vec3(1.35, 0., 0.);
    A[5] = vec3(-.55, 0., .25); A[8] = vec3(-.55, 0., -.25);
    A[6] = vec3(-.75 - .55*max(0., sin(t*12.6 + w)), 0., 0.); A[9] = vec3(-.75 - .55*max(0., sin(t*12.6 + w + 3.1)), 0., 0.);
    A[1].x += .08; A[4].x += .12*bt;
  } else if(P == 9){ // digging
    float c = sin(t*1.5 + w), cp = max(c, 0.);
    A[1] = vec3(.35 + .25*c, 0., 0.); A[2] = vec3(.15, 0., 0.);
    A[5] = vec3(-.9 - .3*c, 0., -.1); A[8] = vec3(-.9 - .3*c, 0., .1); A[6] = vec3(-.35, 0., 0.); A[9] = vec3(-.35, 0., 0.);
    A[11] = vec3(-.25 - .15*cp, 0., .03); A[14] = vec3(-.25 - .15*cp, 0., -.03); A[12] = vec3(.35 + .2*cp, 0., 0.); A[15] = vec3(.35 + .2*cp, 0., 0.);
    off.y = -.06 - .05*cp;
  } else if(P == 10){ // crouched, planting
    float c = sin(t*1.2 + w);
    off.y = -.5; A[11] = vec3(-2.0, 0., .25); A[14] = vec3(-2.0, 0., -.25); A[12] = vec3(2.25, 0., 0.); A[15] = vec3(2.25, 0., 0.); A[13].x = -.3; A[16].x = -.3;
    A[1] = vec3(.45, 0., 0.); A[2] = vec3(.2, 0., 0.); A[4] = vec3(.3, 0., 0.);
    A[5] = vec3(-.85 - .15*c, 0., -.12); A[8] = vec3(-.85 + .15*c, 0., .12); A[6] = vec3(-.35, 0., 0.); A[9] = vec3(-.35, 0., 0.);
  } else if(P == 11){ // carrying a box at the waist
    A[5] = vec3(-.45, 0., -.12); A[8] = vec3(-.45, 0., .12); A[6] = vec3(-1.35, 0., 0.); A[9] = vec3(-1.35, 0., 0.); A[1].x -= .06;
  } else if(P == 12){ // walking (in place)
    float p = t*5.6 + w, s = sin(p);
    A[11] = vec3(-.45*s, 0., .02); A[14] = vec3(.45*s, 0., -.02); A[12] = vec3(.15 + .4*max(0., -cos(p)), 0., 0.); A[15] = vec3(.15 + .4*max(0., cos(p)), 0., 0.);
    A[5] = vec3(.35*s, 0., .08); A[8] = vec3(-.35*s, 0., -.08); A[6] = vec3(-.3, 0., 0.); A[9] = vec3(-.3, 0., 0.);
    off.y = .02*abs(cos(p)); A[0].y = .1*s;
  } else if(P == 13 || P == 14){
    // seated on a 0.46 m seat (thighs level, feet flat), p 0.72 m behind the centre of a 0.73 m desk
    off = vec3(0., -.38, 0.); A[0] = vec3(0., 0., .015*sin(t*.31 + w));
    A[11] = vec3(-1.47, 0., .05); A[14] = vec3(-1.47, 0., -.05); A[12] = vec3(1.37, 0., 0.); A[15] = vec3(1.37, 0., 0.); A[13].x = .1; A[16].x = .1;
    float v = fract(ph*13.7) - .5;   // per-person variation
    if(P == 13){ // typing: hands on a keyboard about 0.27 m in from the desk's near edge, in bursts with short pauses
      A[1] = vec3(.06 + .01*sin(t*.4 + w), 0., 0.); A[2] = vec3(.06, 0., 0.);
      A[3] = vec3(.06, .05*sin(t*.21 + w*2.), 0.); A[4] = vec3(.04 + .03*sin(t*.33 + w), .08*sin(t*.17 + w*3.), .02*sin(t*.27 + w));
      float burst = smoothstep(-.3, .3, sin(t*.31 + w*5.) + .6*sin(t*.83 + w*2.));
      float kL = burst*(.06*sin(t*(11.3 + 2.*v) + w*7.) + .035*sin(t*17.9 + w*3.)), kR = burst*(.06*sin(t*(12.7 - 2.*v) + w*5. + 1.7) + .035*sin(t*16.1 + w*2.));
      A[5] = vec3(-.564 + .04*v, .85, -.43); A[6] = vec3(-.966 + .3*kL, -1.278, 0.); A[7] = vec3(.338 + kL, -.608 + .07*sin(t*1.3 + w), .15);
      A[8] = vec3(-.564 - .04*v, -.85, .43); A[9] = vec3(-.966 + .3*kR, 1.278, 0.); A[10] = vec3(.338 + kR, .608 + .07*sin(t*1.1 + w + 2.), -.15);
    } else { // sitting: leaning on the desk, forearms resting on it, the head turning slowly (listening, thinking)
      off.z = .03;
      A[1] = vec3(.26 + .01*sin(t*.4 + w), 0., 0.); A[2] = vec3(.2, 0., 0.);
      float look = .3*smoothstep(-.5, .5, sin(t*.15 + w*4.)) - .15 + .1*v;
      A[3] = vec3(-.2, .35*look, 0.); A[4] = vec3(-.16 + .03*sin(t*.29 + w), .65*look, .03*sin(t*.23 + w));
      A[5] = vec3(-1.164, .457, -.43); A[6] = vec3(-.573, -.831, 0.); A[7] = vec3(-.184 + .05*sin(t*.7 + w), -.631, .243);
      A[8] = vec3(-1.164, -.457, .43); A[9] = vec3(-.573, .831, 0.); A[10] = vec3(-.184, .631, -.243);
    }
  } else if(P == 15){ // on a call: phone flat against the right cheek, the head held still and tipped toward it
    A[3] = vec3(.02, .02*sin(t*.3 + w), -.04); A[4] = vec3(.06 + .02*sin(t*.5 + w), -.08 + .03*sin(t*.23 + w), -.1);
    A[8] = vec3(-1.214, -.665, .642); A[9] = vec3(-2.37, .793, 0.); A[10] = vec3(-.043, .323, -.26);
    A[5] = vec3(-.1 + .05*sin(t*.4 + w), 0., .12); A[6] = vec3(-.35, 0., 0.);
  }
}
`;
  const BONE_VS = `void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p*2. - 1., 0., 1.); }`;
  const BONE_FS = `
uniform float uTime, uBeat; uniform highp sampler2D uInst; out vec4 o;
${POSE}
void main(){
  int x = int(gl_FragCoord.x), inst = int(gl_FragCoord.y), b = x/3, r = x - b*3;
  vec4 d = texelFetch(uInst, ivec2(inst, 0), 0);
  vec3 A[17]; vec3 off; pose(int(d.x + .5), uTime, d.y, uBeat, A, off);
  int ch[6] = int[6](0, 0, 0, 0, 0, 0); int n = 0; int c = b;
  for(int i=0;i<6;i++){ if(c < 0) break; ch[i] = c; n = i + 1; c = PAR[c]; }
  mat3 Rc = mat3(1.); vec3 Jc = vec3(0.);
  for(int i=5;i>=0;i--){
    if(i >= n) continue;
    int j = ch[i];
    if(j == 0){ Jc = JR[0] + off; Rc = rotE(A[0]); }
    else { Jc = Jc + Rc*(JR[j] - JR[PAR[j]]); Rc = Rc*rotE(A[j]); }
  }
  vec3 T = Jc - Rc*JR[b];
  o = vec4(Rc[0][r], Rc[1][r], Rc[2][r], T[r]);   // row r of [R | T]: posed = [R | T] * (rest, 1)
}`;
  const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aB; layout(location=3) in vec3 aF; layout(location=4) in vec3 aU;
layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; layout(location=7) in vec4 iC;
layout(location=14) in vec4 iD; layout(location=15) in vec2 aS;
layout(location=8) in vec3 iTop; layout(location=9) in vec3 iBot; layout(location=10) in vec3 iShoe; layout(location=11) in vec3 iSkin; layout(location=12) in vec3 iHair; layout(location=13) in vec3 iVest;
uniform mat4 uVP; uniform float uTime, uBeat;
out vec3 vW, vN, vCol, vR; out vec4 vM; out float vE;
uniform highp sampler2D uBones;   // bone pass output: row r of bone b at (b*3 + r, instance)
void main(){
  int b = int(aB.x + .5), rg = int(aB.y + .5), P = int(iB.y + .5);
  int style = int(iC.z + .5), flags = int(iC.w + .5);
  bool vest = (flags & 1) == 1, sleeves = (flags & 2) == 2;
  float k = 1.;
  if(iB.w >= 0.) k = clamp((uTime - iB.w)/.6, 0., 1.);
  bool hide = k <= 0.;
  if(rg == 4){ int mask = int(aB.z + .5); hide = hide || ((mask >> style) & 1) == 0; }
  if(rg == 10) hide = hide || !vest;
  if(rg == 11) hide = hide || P != 3;
  if(rg == 18) hide = hide || P != 15;
  if(rg == 12) hide = true;   // the singer uses the stand microphone
  if(rg == 15 || rg == 16) hide = hide || (flags & 4) == 0;
  if(rg == 17) hide = hide || P != 11;
  if(hide){ gl_Position = vec4(2., 2., 2., 1.); vW = vec3(0.); vN = vec3(0., 1., 0.); vCol = vec3(0.); vR = vec3(0.); vM = vec4(0.); vE = 1.; return; }
  vec4 rp = vec4(aP + aF*iC.x + aU*iC.y, 1.);
  vec4 r0 = texelFetch(uBones, ivec2(b*3, gl_InstanceID), 0), r1 = texelFetch(uBones, ivec2(b*3 + 1, gl_InstanceID), 0), r2 = texelFetch(uBones, ivec2(b*3 + 2, gl_InstanceID), 0);
  vec3 sp = vec3(dot(r0, rp), dot(r1, rp), dot(r2, rp)), ln = vec3(dot(r0.xyz, aN), dot(r1.xyz, aN), dot(r2.xyz, aN));
  if(aS.y > 0.){
    int c = int(aS.x + .5);
    vec4 q0 = texelFetch(uBones, ivec2(c*3, gl_InstanceID), 0), q1 = texelFetch(uBones, ivec2(c*3 + 1, gl_InstanceID), 0), q2 = texelFetch(uBones, ivec2(c*3 + 2, gl_InstanceID), 0);
    sp = mix(sp, vec3(dot(q0, rp), dot(q1, rp), dot(q2, rp)), aS.y); ln = normalize(mix(ln, vec3(dot(q0.xyz, aN), dot(q1.xyz, aN), dot(q2.xyz, aN)), aS.y));
  }
  vec3 lp = sp*iB.x*(1. - .25*(1. - k));
  float cr = cos(iA.w), sr = sin(iA.w);
  vec3 w = iA.xyz + vec3(cr*lp.x - sr*lp.z, lp.y, sr*lp.x + cr*lp.z);
  if(iD.x > 0.) w += vec3(-sr, 0., cr)*(mod(uTime*iD.x + iB.z*iD.y, iD.y) - iD.y*.5);
  vN = vec3(cr*ln.x - sr*ln.z, ln.y, sr*ln.x + cr*ln.z);
  // vE: for hair, the hairline coordinate (0 at the hairline, 1 at the crown); for phones, 1 on the screen face
  vW = w; vR = aP; vE = rg == 4 ? (int(aB.z + .5) == 4 ? 1. : aB.w) : (rg == 11 || rg == 18) ? aB.z : 1.;
  // colour and material by region (vM: rough, sss, kind 0 skin/1 cloth/2 hair/3 shoe/4 vest/5 phone/6 metal, 1 = face)
  vec3 col = iSkin; vec4 m = vec4(.5, .3, 0., 0.);
  if(rg == 14) m.w = 1.;
  else if(rg == 1) { col = iTop; m = vec4(.85, .06, 1., 0.); }
  else if(rg == 2) { col = iBot; m = vec4(.85, .04, 1., 0.); }
  else if(rg == 13) { col = iBot*.35; m = vec4(.5, 0., 1., 0.); }
  else if(rg == 3) { col = iShoe; m = vec4(.45, 0., 3., 0.); }
  else if(rg == 4) { col = iHair; m = vec4(.42, .1, 2., 0.); }
  else if(rg == 8) { if(sleeves || aB.w < .4) { col = iTop; m = vec4(.85, .06, 1., 0.); } }
  else if(rg == 9) { if(sleeves) { col = iTop; m = vec4(.85, .06, 1., 0.); } }
  else if(rg == 10) { col = iVest; m = vec4(.7, .05, 4., 0.); }
  else if(rg == 11 || rg == 18) { col = vec3(.02); m = vec4(.2, 0., 5., 0.); }
  else if(rg == 12) { col = vec3(.04); m = vec4(.3, 0., 6., 0.); }
  else if(rg == 15) { col = vec3(.03, .028, .026); m = vec4(.28, 0., 6., 0.); }
  else if(rg == 16) { col = vec3(.01, .012, .015); m = vec4(.04, 0., 7., 0.); }
  else if(rg == 17) { col = vec3(.52, .37, .22); m = vec4(.85, 0., 8., 0.); }
  vCol = col; vM = m;
  gl_Position = uVP*vec4(w, 1.);
}`;
  const FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vCol, vR; in vec4 vM; in float vE; out vec4 o;
uniform float uTime, uLod;
void main(){
  vec3 g = normalize(vN);
  float px = max(length(fwidth(vW)), 1e-4);
  // hair strand direction in world space: where the hairline coordinate grows (toward the crown), from screen derivatives
  vec3 dpx = dFdx(vW), dpy = dFdy(vW); float dex = dFdx(vE), dey = dFdy(vE);
  vec3 Tw = dpx*dex + dpy*dey;
  vec3 V = normalize(uCam - vW);
  int kind = int(vM.z + .5);
  if(kind == 2 && dot(g, V) < 0.) g = -g;
  vec3 b = fbmd(vec2(vR.x*9. + vR.z*7., vR.y*11.), px*11.);
  float hs = vn(vec2(vR.x*140. + vR.z*90., vR.y*14.), px*140.);
  vec3 alb = vCol, n = g, emi = vec3(0.);
  float rough = vM.x, sss = vM.y, f0 = .04;
  if(kind == 0){
    alb *= .93 + .1*vn(vR.xy*55. + vR.z*30., px*55.);
    if(vM.w > .5 && vR.z > .03){
      float ax = abs(vR.x);
      vec2 e = vec2(ax - .033, (vR.y - 1.674)*2.7);
      float eye = 1. - smoothstep(.0068, .0088, length(e)), iris = 1. - smoothstep(.0028, .0038, length(e - vec2(.0006, 0.)));
      float lid = smoothstep(.0045, .009, vR.y - 1.674 + .004)*eye;
      float bc = vR.y - 1.691 - 26.*(ax - .03)*(ax - .03);
      float brow = (1. - smoothstep(.0018, .0042, abs(bc)))*smoothstep(.012, .018, ax)*(1. - smoothstep(.05, .058, ax));
      float lip = (1. - smoothstep(.0035, .008, abs(vR.y - 1.603)))*(1. - smoothstep(.014, .021, ax));
      float cheek = exp(-pow(length(vec2(ax - .045, vR.y - 1.64))/.022, 2.));
      alb = mix(alb, alb*vec3(1.06, .92, .9), cheek*.35);
      alb = mix(alb, alb*vec3(.82, .58, .56), lip*.5);
      alb = mix(alb, mix(alb, vec3(.04, .03, .025), .55), brow*.75);
      alb = mix(alb, mix(vec3(.5, .47, .44), vec3(.05, .035, .025), iris), eye*(1. - lid*.75));
      alb *= 1. - .35*smoothstep(.009, .004, abs(length(e) - .0085))*step(vR.y, 1.69);
      rough = mix(rough, .15, eye);
    }
  } else if(kind == 1){
    // cloth: weave, folds, and sheen (fibres scatter light at grazing angles, so edges go lighter and softer)
    alb = mix(alb, sqrt(alb*.8), pow(1. - max(dot(g, V), 0.), 3.)*.45);
    alb *= .86 + .26*b.x;
    alb *= .94 + .1*vn(vR.xy*260., px*260.);
    n = normalize(g + vec3(b.y, b.z, b.y - b.z)*.05);
  } else if(kind == 2){
    // strands radiate from the crown: noise along them (angle round the crown x fine, along the strand coarse), a ragged
    // hairline, and two Kajiya-Kay highlights (a white one shifted to the root, a tinted one to the tip) instead of gloss
    vec3 q = vR - vec3(0., 1.705, -.015);
    float az = atan(q.z, q.x), r = max(length(q.xz), .02);
    float st = vn(vec2(az*55., vE*5.), px*55./r)*.55 + vn(vec2(az*190., vE*12.), px*190./r)*.45;
    float edge = vn(vec2(az*120., vE*2.), px*120./r);
    if(vE < .2 && edge > vE/.2 + .15) discard;
    alb *= .55 + .75*st;
    rough = .75;
    vec3 T = Tw - g*dot(Tw, g); T = dot(T, T) > 1e-14 ? normalize(T) : vec3(0., 1., 0.);
    if(uLod < .5){
    vec3 T1 = normalize(T + g*(.1 + .1*st)), T2 = normalize(T - g*.08), H = normalize(uSunDir + V);
    float th1 = dot(T1, H), th2 = dot(T2, H);
    float s1 = pow(max(1. - th1*th1, 0.), 60.), s2 = pow(max(1. - th2*th2, 0.), 14.);
    float shh = shadowF(vW, g)*smoothstep(-.1, .3, dot(g, uSunDir));
    emi += uSunCol*shh*(s1*.09 + s2*.06*vCol*8.)*(.4 + .6*st);
    for(int i=0;i<8;i++){
      if(i >= uNPL) break;
      vec3 d = uPL[i].xyz - vW; float L = length(d), q2 = clamp(1. - L*L/(uPL[i].w*uPL[i].w), 0., 1.);
      vec3 Hp = normalize(d/L + V); float t1 = dot(T1, Hp), t2 = dot(T2, Hp);
      emi += uPC[i]*q2*q2/(1. + 9.*L*L/(uPL[i].w*uPL[i].w))*(pow(max(1. - t1*t1, 0.), 60.)*.09 + pow(max(1. - t2*t2, 0.), 14.)*.06*vCol*8.)*smoothstep(-.1, .3, dot(g, d/L));
    }
    }
    n = normalize(g + T*(st - .5)*.25);
  } else if(kind == 3){
    alb *= .9 + .15*b.x; rough = vR.y < .02 ? .8 : .4;
  } else if(kind == 4){
    // hi-vis: fluorescent cloth, retro-reflective stripes that flare toward the light
    float y = vR.y, ax = abs(vR.x);
    float stripe = step(abs(y - 1.125), .022) + step(abs(y - 1.265), .022) + step(1.28, y)*step(abs(ax - .085), .022);
    stripe = min(stripe, 1.);
    alb = mix(vCol*1.2, vec3(.5), stripe);
    emi = vCol*.06*(1. - stripe) + stripe*(uSkyCol*.4 + uSunCol*pow(max(dot(V, uSunDir), 0.), 6.)*1.5);
    for(int i=0;i<8;i++){ if(i >= uNPL) break; vec3 d = normalize(uPL[i].xyz - vW); emi += stripe*uPC[i]*pow(max(dot(V, d), 0.), 8.)*.4; }
    rough = mix(.75, .3, stripe);
  } else if(kind == 5){
    // phone: the screen face glows (filming), the rest is dark plastic; on a call the screen is off (glossy black glass)
    float scr = step(.5, vE);
    emi = vec3(.75, .85, 1.)*1.8*scr*step(vE, 1.5); rough = mix(.35, .08, scr);
  } else if(kind == 6){
    f0 = .5; rough = .3;
  } else if(kind == 7){
    // clear lens: mostly see-through (dithered; temporal AA blends it), keeping a faint reflective sheen
    if(h21(gl_FragCoord.xy*1.13 + uNoiseT*3.7) > .22) discard;
    f0 = .08; rough = .03; alb = vec3(.02);
  } else if(kind == 8){
    // carton: kraft board with a strip of tape over the top
    alb *= .85 + .2*b.x; float tape = step(abs(vR.x), .04)*step(1.165, vR.y);
    alb = mix(alb, vec3(.6, .47, .3), tape*.7); rough = mix(.85, .35, tape);
  }
  if(kind == 0){ gSkin = 1.; f0 = .028; rough = vM.w > .5 ? rough : .5; }
  vec3 col = shadeP(alb, vW, n, g, 1., rough, f0, sss) + emi;
  o = vec4(fogF(col, vW), 0.);
}`;

  let Pm = null, Pd = null, Pz = null, Pb = null, emptyVao = null;
  const meshes = {};
  const ftex = (w, h, data) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  // the bone pass: pose + skeleton once per person (17 bones x 3 rows) into h.bones, restoring the caller's target
  function bonePass(h, t, beat) {
    const fb0 = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT), sc = gl.isEnabled(gl.SCISSOR_TEST), dt = gl.isEnabled(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, h.fb); gl.viewport(0, 0, 51, h.n); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(Pb.p); set(Pb, 'uTime', t); set(Pb, 'uBeat', beat);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, h.inst); set(Pb, 'uInst', 0);
    gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb0); gl.viewport(vp[0], vp[1], vp[2], vp[3]);
    if (sc) gl.enable(gl.SCISSOR_TEST); if (dt) gl.enable(gl.DEPTH_TEST);
  }
  function base(lod) {
    if (meshes[lod]) return meshes[lod];
    const d = build(lod);
    return (meshes[lod] = d);
  }
  F.people = (list, opts = {}) => {
    if (!F.ext.HDR) { console.warn('people.js needs float render targets (EXT_color_buffer_float)'); return { n: 0 }; }
    if (!Pm) { Pm = program(VS, FS); Pd = program(VS, DEPTH_FS); Pz = program(VS, Z_FS); Pb = program(BONE_VS, BONE_FS); emptyVao = gl.createVertexArray(); }
    const lod = opts.lod ? 1 : 0, M = base(lod);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(M.data); const S = 72;
    attr(0, 3, S, 0); attr(1, 3, S, 12); attr(2, 4, S, 24); attr(3, 3, S, 40); attr(4, 3, S, 52); attr(15, 2, S, 64);
    const inst = new Float32Array(Math.max(list.length, 1) * 30);
    list.forEach((q, i) => {
      const o = i * 30, of = q.outfit || {};
      const hs = q.hairStyle !== undefined ? q.hairStyle : of.hairStyle !== undefined ? of.hairStyle : 0;
      const vest = q.vest !== undefined ? q.vest : of.vest || 0, sl = q.sleeves !== undefined ? q.sleeves : of.sleeves !== undefined ? of.sleeves : 1;
      inst.set([q.p[0], q.p[1], q.p[2], q.ry || 0, (q.h || 1.72) / 1.75, POSES[q.pose] || 0, q.ph === undefined ? (i * 0.6180339) % 1 : q.ph, q.t0 === undefined ? -1 : q.t0,
        q.fem || 0, q.build === undefined ? 0.4 : q.build, hs, (vest ? 1 : 0) + (sl ? 2 : 0) + (q.glasses || of.glasses ? 4 : 0)], o);
      const c = (v, d) => (v ? v : d);
      inst.set(c(of.top, [0.1, 0.1, 0.12]), o + 12); inst.set(c(of.bottom, [0.05, 0.06, 0.1]), o + 15); inst.set(c(of.shoes, [0.03, 0.03, 0.03]), o + 18);
      inst.set(c(of.skin, [0.6, 0.42, 0.32]), o + 21); inst.set(c(of.hair, [0.03, 0.025, 0.02]), o + 24); inst.set(c(of.vestColor, [1.0, 0.35, 0.02]), o + 27);
    });
    buf(inst); const T = 120;
    attr(5, 4, T, 0, 1); attr(6, 4, T, 16, 1); attr(7, 4, T, 32, 1);
    for (let k = 0; k < 6; k++) attr(8 + k, 3, T, 48 + k * 12, 1);
    const walk = new Float32Array(Math.max(list.length, 1) * 4);
    list.forEach((q, i) => { if (q.speed) walk.set([q.speed, q.path || 20, 0, 0], i * 4); });
    buf(walk); attr(14, 4, 16, 0, 1);
    buf(M.idx, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    // per person: pose and phase (bone pass input); bone matrices (output, 51 x n)
    const n = list.length, pd = new Float32Array(Math.max(n, 1) * 4);
    for (let i = 0; i < n; i++) pd.set([inst[i * 30 + 5], inst[i * 30 + 6], 0, 0], i * 4);
    const bones = ftex(51, Math.max(n, 1), null), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bones, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { vao, n, lod, count: M.idx.length, type: M.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, inst: ftex(Math.max(n, 1), 1, pd), bones, fb, bt: null, bb: null };
  };
  R.people = (h, o = {}) => {
    if (!h || !h.n) return;
    const t = o.time !== undefined ? o.time : R.t, beat = o.beat || 0;
    if (h.bt !== t || h.bb !== beat) { bonePass(h, t, beat); h.bt = t; h.bb = beat; }
    const Pg = R.pass === 'shadow' ? Pd : R.pass === 'z' ? Pz : Pm;
    if (R.pass === 'main') useLit(Pg); else { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); set(Pg, 'uTime', R.t); }
    if (o.time !== undefined) set(Pg, 'uTime', o.time);
    set(Pg, 'uBeat', beat); set(Pg, 'uLod', h.lod);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, h.bones); set(Pg, 'uBones', 0);
    gl.bindVertexArray(h.vao); gl.drawElementsInstanced(gl.TRIANGLES, h.count, h.type, 0, h.n); gl.bindVertexArray(null);
    if (R.pass === 'main' && o.time !== undefined) set(Pg, 'uTime', R.t);
  };
})();
