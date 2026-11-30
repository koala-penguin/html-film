'use strict';
/* vehicles.js: everyday street cars for the film engine (API: references/modules.md in the html-film skill). Generic shapes, no brands.
   F.vehicles(list) lofts each kind (sedan, hatch, wagon; any other kind falls back to wagon) from cross-sections:
   a lower body with rounded ends and a narrower glasshouse with raked screens. Glass, pillars, lights, number plates,
   bumpers, door gaps and wheel arches are worked out per pixel from the car's own coordinates. Paint has a clear coat;
   glass and paint feed screen-space reflections through the output alpha. Tyres with tread and rims with spokes.
   R.vehicles(h, { time }) draws in 'shadow', 'z' and 'main'.
   list item: { p, ry, kind, paint, lights: { head, tail }, wet, dirt, seed, move: [speed m/s, start time], wheel } (local
   forward +Z; a moving car drives along its facing and its wheels roll; wheel: 'left' (default) or 'right', the side of the
   steering wheel, to match the country). Glass shows the cabin (seats, headrests, dashboard,
   steering wheel) by tracing a few planes inside the car; wheel arches are recesses in the body. */
(() => {
  const { gl, program, set, useLit, buf, attr, NOISE, LIGHT, Z_FS, DEPTH_FS } = F.ext;
  const R = F.R;
  const KIND = {
    sedan: { L: 4.4, W: 1.7, roof: 1.4, zf: 0.95, zfr: 0.22, zrr: -0.88, zr: -1.45, boot: 0.94 },
    hatch: { L: 3.95, W: 1.66, roof: 1.41, zf: 0.72, zfr: 0.05, zrr: -1.2, zr: -1.78, boot: 0.96 },
    wagon: { L: 4.6, W: 1.7, roof: 1.43, zf: 1.0, zfr: 0.28, zrr: -1.95, zr: -2.2, boot: 0.98 },
  };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const se = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);

  function build(k) {
    const P = [], H = [], T = [], I = []; // positions, outward hints, part ids, indices
    const vtx = (p, h, part) => { P.push(...p); H.push(...h); T.push(part); return P.length / 3 - 1; };
    const grid = (rows, segs) => { const base = P.length / 3 - (rows + 1) * segs; for (let i = 0; i < rows; i++) for (let j = 0; j < segs; j++) { const a = base + i * segs + j, b = base + i * segs + ((j + 1) % segs), c = a + segs, d = b + segs; I.push(a, c, b, b, c, d); } };
    const L2 = k.L / 2, W2 = k.W / 2, SEG = 48, NZ = 112, WZ = [L2 - 0.85, -L2 + 0.8];
    // lower body: rounded rectangle sections between the sill and the hood / belt / boot line
    const top = z => (z > k.zf ? 0.9 - 0.08 * sm(k.zf, L2, z) : z < k.zr ? k.boot - 0.06 * sm(-L2 + 0.4, -L2, z) : 0.9);
    const half = z => { const e = Math.max(0, Math.abs(z) - (L2 - 0.42)) / 0.42; return W2 * (1 - 0.03 * (z / L2) ** 2) * (0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - e * e))); };
    for (let i = 0; i <= NZ; i++) {
      const z = -L2 + (i / NZ) * k.L, y0 = 0.28 + 0.06 * sm(L2 - 0.35, L2, Math.abs(z)), y1 = top(z), w = half(z), yc = (y0 + y1) / 2, hh = (y1 - y0) / 2;
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), y = yc + se(s, 0.35) * hh;
        let x = se(c, 0.3) * w;
        // wheel arches: inside a circle round each wheel the side steps in to the well, so the tyre sits in the body
        for (const wz of WZ) { const d = Math.hypot(z - wz, y - 0.3), kk = sm(0.39, 0.36, d); x = x + (Math.sign(x) * Math.min(Math.abs(x), W2 - 0.25) - x) * kk; }
        vtx([x, y, z], [c, s, 0], 0);
      }
    }
    grid(NZ, SEG);
    for (const [zi, sg] of [[0, -1], [NZ, 1]]) { const ctr = vtx([0, 0.6, -L2 + (zi / NZ) * k.L], [0, 0, sg], 0); const b0 = zi * SEG; for (let j = 0; j < SEG; j++) I.push(ctr, b0 + j, b0 + ((j + 1) % SEG)); }
    // glasshouse: from the belt to the roof line, raked at both ends, narrower toward the top
    const roofY = z => (z > k.zfr ? k.roof - (k.roof - 0.9) * sm(k.zfr, k.zf, z) : z < k.zrr ? k.roof - (k.roof - top(z)) * sm(k.zrr, k.zr, z) : k.roof - 0.015 * Math.cos((z - k.zrr) / (k.zfr - k.zrr) * Math.PI * 2 - Math.PI));
    const NG = 40, gStart = P.length / 3;
    for (let i = 0; i <= NG; i++) {
      const z = k.zr + (i / NG) * (k.zf - k.zr), y0 = top(z) - 0.03, y1 = Math.max(roofY(z), y0 + 0.002), w = half(z) - 0.07;
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), up = Math.max(s, 0);
        vtx([se(c, 0.45) * w * (1 - 0.16 * up), y0 + (0.5 + 0.5 * se(s, 0.4)) * (y1 - y0), z], [c, s, 0], 1);
      }
    }
    void gStart; grid(NG, SEG);
    // wheels: tyre (part 2) and rim face (part 3)
    for (const z of WZ) for (const sx of [1, -1]) {
      const cx = sx * (W2 - 0.085), R0 = 0.3, wid = 0.19, TS = 22;
      for (let i = 0; i <= 6; i++) {
        const u = i / 6, x = cx + sx * (u - 0.5) * wid, bulge = 1 - 0.18 * Math.pow(Math.abs(u - 0.5) * 2, 3);
        for (let j = 0; j < TS; j++) { const a = (j / TS) * Math.PI * 2; vtx([x, 0.3 + Math.cos(a) * R0 * bulge, z + Math.sin(a) * R0 * bulge], [0, Math.cos(a), Math.sin(a)], 2); }
      }
      grid(6, TS);
      const ctr = vtx([cx + sx * wid * 0.45, 0.3, z], [sx, 0, 0], 3), ring = [];
      for (let j = 0; j < TS; j++) { const a = (j / TS) * Math.PI * 2; ring.push(vtx([cx + sx * wid * 0.42, 0.3 + Math.cos(a) * 0.205, z + Math.sin(a) * 0.205], [sx, 0, 0], 3)); }
      for (let j = 0; j < TS; j++) I.push(ctr, ring[j], ring[(j + 1) % TS]);
    }
    // side mirrors (part 4)
    for (const sx of [1, -1]) {
      const c = [sx * (W2 + 0.04), 0.98, k.zf - 0.22], s = [0.11, 0.08, 0.06], q = [];
      for (const [dx, dy, dz] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) q.push(vtx([c[0] + dx * s[0] / 2, c[1] + dy * s[1] / 2, c[2] + dz * s[2] / 2], [dx, dy, dz], 4));
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) I.push(q[f[0]], q[f[1]], q[f[2]], q[f[0]], q[f[2]], q[f[3]]);
    }
    // smooth normals, oriented by the hints
    const N = new Float32Array(P.length);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const f = crs([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
      for (const v of [a, b, c]) { N[v] += f[0]; N[v + 1] += f[1]; N[v + 2] += f[2]; }
    }
    const data = new Float32Array((P.length / 3) * 7);
    for (let v = 0; v < P.length / 3; v++) {
      let x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2]; const h = [H[v * 3], H[v * 3 + 1], H[v * 3 + 2]];
      let l = Math.hypot(x, y, z); if (l < 1e-9) { [x, y, z] = h; l = Math.hypot(x, y, z) || 1; }
      if (x * h[0] + y * h[1] + z * h[2] < 0) { x = -x; y = -y; z = -z; }
      data.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], x / l, y / l, z / l, T[v]], v * 7);
    }
    return { data, idx: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), big: P.length / 3 > 65535 };
  }

  const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aT;
layout(location=3) in vec4 iA; layout(location=4) in vec3 iPaint; layout(location=5) in vec4 iB; layout(location=6) in vec3 iM;
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime; uniform vec2 uWz;
out vec3 vW, vN, vL, vPaint, vLC; out vec4 vB; out float vT, vSeed, vSide;
void main(){
  float c = cos(iA.w), s = sin(iA.w);
  // driving: along the facing at iM.x m/s from scene time iM.y; the wheels roll
  float run = iM.x > 0. ? iM.x*max(uTime - iM.y, 0.) : 0.;
  vec3 p = aP, n = aN;
  if(aT > 1.5 && aT < 3.5 && run > 0.){
    float wz = aP.z > 0. ? uWz.x : uWz.y, a = -run/.3, ca = cos(a), sa = sin(a);
    vec2 q = vec2(aP.y - .3, aP.z - wz); p.yz = vec2(.3 + ca*q.x - sa*q.y, wz + sa*q.x + ca*q.y); n.yz = vec2(ca*aN.y - sa*aN.z, sa*aN.y + ca*aN.z);
  }
  vec3 o = iA.xyz + vec3(-s, 0., c)*run;
  vW = o + vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z);
  vN = vec3(c*n.x - s*n.z, n.y, s*n.x + c*n.z);
  vec3 d = uCam - o; vLC = vec3(c*d.x + s*d.z, d.y, -s*d.x + c*d.z);
  vL = p; vPaint = iPaint; vB = iB; vT = aT; vSeed = fract(iA.x*.37 + iA.z*.113); vSide = iM.z;
  gl_Position = uVP*vec4(vW, 1.);
}`;
  const FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vL, vPaint, vLC; in vec4 vB; in float vT, vSeed, vSide; out vec4 o;
uniform vec4 uK;   // half length, half width, front screen base z, rear screen base z
uniform vec3 uK2;  // roof front z, roof rear z, roof height
uniform vec2 uWz;  // wheel centres (front z, rear z)
// one 7-segment glyph in a cell (q in 0..1), segments switched on by bits of a hash
float glyph(vec2 q, float h){
  float bits = floor(h*127.) + 1., on = 0.;
  vec4 S[7] = vec4[](vec4(.5, .92, .32, .07), vec4(.86, .7, .07, .2), vec4(.86, .3, .07, .2), vec4(.5, .08, .32, .07), vec4(.14, .3, .07, .2), vec4(.14, .7, .07, .2), vec4(.5, .5, .32, .07));
  for(int i=0;i<7;i++){ float b = mod(floor(bits/exp2(float(i))), 2.); vec2 d = abs(q - S[i].xy) - S[i].zw; on = max(on, b*step(max(d.x, d.y), 0.)); }
  return on;
}
// the cabin seen through the glass, in car coordinates: nearest of the far door and glass, floor, seats with headrests,
// dashboard and steering wheel (on the side vSide says: 1 right, -1 left). Returns radiance from the light that falls in (Lin).
vec3 cabin(vec3 ro, vec3 rd, vec3 Lin){
  float W2 = uK.y, t = 1e3; vec3 c = vec3(.003);
  if(abs(rd.x) > 1e-4){ float sx = rd.x > 0. ? 1. : -1., tw = ((W2 - .1)*sx - ro.x)/rd.x; if(tw > 0.){ vec3 p = ro + rd*tw; t = tw; c = p.y < .92 ? vec3(.025, .025, .028)*Lin : uFogCol*.5 + Lin*.03; } }
  if(rd.y < 0.){ float tf = (.4 - ro.y)/rd.y; if(tf > 0. && tf < t){ t = tf; c = vec3(.012)*Lin; } }
  float zF = mix(uK2.x, uK2.y, .38), zR = uK2.y + .18, zD = mix(uK2.x, uK.z, .45);
  if(abs(rd.z) > 1e-4){
    for(int i=0;i<4;i++){
      float zp = i == 0 ? zF : i == 1 ? zR : i == 2 ? zD : zD - .28, tz = (zp - ro.z)/rd.z;
      if(tz <= 0. || tz >= t) continue;
      vec3 p = ro + rd*tz; float ax = abs(p.x);
      if(i == 0 && ((p.y > .45 && p.y < 1.02 && ax > .1 && ax < W2 - .2) || (p.y > 1.04 && p.y < 1.2 && abs(ax - .4) < .1))){ t = tz; c = vec3(.04, .042, .05)*Lin*(p.y > 1.03 ? 1.2 : 1.); }
      if(i == 1 && ((p.y > .45 && p.y < .98 && ax < W2 - .16) || (p.y > 1. && p.y < 1.11 && abs(ax - .45) < .09))){ t = tz; c = vec3(.036, .038, .045)*Lin; }
      if(i == 2 && p.y > .55 && p.y < .93 && ax < W2 - .1){ t = tz; c = vec3(.012)*Lin; }
      if(i == 3){ float r = length(vec2(p.x + .38*vSide, p.y - .86)); if(abs(r - .17) < .016){ t = tz; c = vec3(.008)*Lin; } }
    }
  }
  if(rd.y < 0.){ float tc = (.56 - ro.y)/rd.y; if(tc > 0. && tc < t){ vec3 p = ro + rd*tc; if((p.z < zF + .02 && p.z > zF - .5 && abs(p.x) > .12 && abs(p.x) < W2 - .2) || (p.z < zR + .02 && p.z > zR - .5 && abs(p.x) < W2 - .16)) c = vec3(.045, .047, .055)*Lin; } }
  return c;
}
void main(){
  vec3 g = normalize(vN), V = normalize(uCam - vW);
  float px = max(length(fwidth(vW)), 1e-4);
  float drops = vn(vL.xz*38. + vL.y*17., px*38.);
  int part = int(vT + .5);
  float ax = abs(vL.x), y = vL.y, z = vL.z, L2 = uK.x, W2 = uK.y;
  vec3 alb = vPaint; float rough = .38, f0 = .04, coat = 1.; vec3 emi = vec3(0.);
  float glass = 0.;
  if(part == 0){
    // wheel arches: dark wells around the wheels
    float arch = 0.;
    for(int i=0;i<2;i++){ float wz = i == 0 ? uWz.x : uWz.y; arch = max(arch, 1. - smoothstep(.36, .38, length(vec2(z - wz, y - .3)))); }
    float bump = step(y, .46)*step(L2 - .5, abs(z));
    float sill = step(y, .33);
    // door gaps and handles on the sides
    float side = smoothstep(W2*.8, W2*.92, ax);
    float gaps = 0.;
    for(int i=0;i<3;i++){ float gz = i == 0 ? uK.z - .12 : i == 1 ? mix(uK.z, uK.w, .52) : uK.w + .1; gaps = max(gaps, 1. - smoothstep(.003, .006 + px, abs(z - gz))); }
    gaps *= side*step(.36, y);
    float handle = side*step(abs(y - .78), .018)*(step(abs(z - (mix(uK.z, uK.w, .52) + .18)), .07) + step(abs(z - (uK.z - .3)), .07));
    alb = mix(alb, vec3(.012), max(arch, gaps*.8));
    alb = mix(alb, vec3(.035), max(bump, sill)*(1. - arch));
    alb = mix(alb, vec3(.02), handle);
    coat = (1. - max(bump, sill))*(1. - arch);
    // lights, grille, number plates on the ends
    float front = step(L2 - .06, z), rear = step(z, -L2 + .06);
    float hl = front*step(abs(ax - .55), .17)*step(abs(y - .64), .065);
    float tl = rear*step(abs(ax - .58), .16)*step(abs(y - .78), .06);
    float grille = front*step(ax, .36)*step(abs(y - .64), .06);
    float plate = (front + rear)*step(ax, .25)*step(abs(y - (front > .5 ? .44 : .52)), .055);
    alb = mix(alb, vec3(.02), grille*(.6 + .4*step(.5, fract(y*90.))));
    if(hl > .5){ alb = vec3(.6); rough = .1; f0 = .1; emi = vec3(1., .93, .8)*vB.x*6. + vec3(.03)*(1. - vB.x); coat = 0.; }
    if(tl > .5){ alb = vec3(.2, .01, .01); rough = .12; emi = vec3(1., .07, .02)*(.25 + 3.*vB.y); coat = 0.; }
    if(plate > .5){
      // six characters in a 7-segment style, dark on a pale reflective plate
      float py = front > .5 ? .44 : .52, u = (vL.x*(front > .5 ? -1. : 1.) + .18)/.36;
      float ci = floor(u*6.), inC = step(0., u)*step(u, 1.)*step(abs(y - py), .038);
      float ch = inC*glyph(vec2(fract(u*6.)*1.25 - .12, (y - py + .038)/.076), h21(vec2(ci, vSeed*91.)));
      alb = mix(vec3(.75, .74, .66), vec3(.02), ch); rough = .5; coat = 0.;
      emi += vec3(.75, .74, .66)*(1. - ch)*.04*(1. - step(.5, front))*vB.y;
    }
  } else if(part == 1){
    // glasshouse: side glass between the pillars, the screens, a painted roof
    float roofTop = uK2.z;
    float isRoof = step(roofTop - .07, y)*step(uK2.y, z)*step(z, uK2.x);
    float aP = 1. - step(.05, abs(z - uK2.x - .02))*1.;
    float bP = 1. - step(.045, abs(z - mix(uK2.x, uK2.y, .45)));
    float cP = 1. - step(.08, abs(z - uK2.y + .06));
    float pillar = max(aP, max(bP, cP))*step(.55, ax/W2);
    glass = (1. - isRoof)*(1. - pillar);
    alb = mix(alb, vec3(.02), pillar*.7);
    if(glass > .5){
      alb = vec3(0.); rough = .04; f0 = .04; coat = 0.;
      vec3 Lin = mix(uGndCol, uSkyCol, .5)*2.;
      for(int i=0;i<8;i++){ if(i >= uNPL) break; vec3 d = uPL[i].xyz - vW; float l2 = dot(d, d), r2 = uPL[i].w*uPL[i].w, q = clamp(1. - l2/r2, 0., 1.); Lin += uPC[i]*q*q/(1. + 9.*l2/r2)*.4; }
      float NoVg = max(dot(g, V), 0.), Fg = .04 + .96*pow(1. - NoVg, 5.);
      emi += cabin(vL, normalize(vL - vLC), Lin)*vec3(.55, .6, .58)*(1. - Fg);
    }
  } else if(part == 2){
    float tread = step(.5, fract(atan(vL.y - .3, vL.z - (vL.z > 0. ? uWz.x : uWz.y))*9.55));
    alb = vec3(.018)*(.8 + .4*tread); rough = .8; coat = 0.;
    alb *= 1. - .25*vB.z;
  } else if(part == 3){
    float an = atan(vL.y - .3, vL.z - (vL.z > 0. ? uWz.x : uWz.y)), r = length(vec2(vL.y - .3, vL.z - (vL.z > 0. ? uWz.x : uWz.y)));
    float spoke = step(.55, abs(sin(an*2.5)))*step(.06, r)*step(r, .18);
    alb = mix(vec3(.55), vec3(.04), spoke); rough = .3; f0 = .5; coat = 0.;
    alb *= 1. - .6*step(r, .05);
  } else {
    coat = 1.;
  }
  // rain: beads on the paint and glass, darker tyres
  float wet = vB.z;
  rough = mix(rough, rough*.6, wet*(1. - step(1.5, float(part))));
  vec3 n = normalize(g + vec3(drops - .5)*.03*wet*step(.5, coat + glass));
  alb *= 1. - .3*vB.w*smoothstep(.7, .3, y);
  // metallic flakes in the base coat (3 mm cells, each tilted its own way, faded once smaller than a pixel); the clear
  // coat above stays smooth
  vec3 fc = floor(vL*330.), fr = vec3(h21(fc.xy + fc.z*7.1), h21(fc.yz + 3.3), h21(fc.zx + 9.7)) - .5;
  float fk = coat*(1. - smoothstep(.002, .006, px));
  vec3 nb = normalize(n + fr*.5*fk);
  vec3 col = shadeP(alb*(1. - .6*step(.4, f0)), vW, nb, g, 1., mix(rough, .22, fk), mix(f0, .1, fk*.6), 0.) + emi;
  col += coat*shadeP(vec3(0.), vW, n, g, 1., .06, .04, 0.);
  float NoV = max(dot(n, V), 0.), rr = coat > .5 || glass > .5 ? .05 : rough;
  float Fv = .04 + (max(1. - rr, .04) - .04)*pow(max(1. - NoV, 0.), 5.);
  o = vec4(fogF(col, vW), Fv*(1. - smoothstep(.04, .5, rr))*(1. - fogK(vW)));
}`;

  let Pm = null, Pd = null, Pz = null;
  const proto = {};
  F.vehicles = list => {
    if (!Pm) { Pm = program(VS, FS); Pd = program(VS, DEPTH_FS); Pz = program(VS, Z_FS); }
    const groups = new Map();
    list.forEach(q => { const kind = KIND[q.kind] ? q.kind : 'wagon'; if (!groups.has(kind)) groups.set(kind, []); groups.get(kind).push(q); });
    const draws = [];
    for (const [kind, items] of groups) {
      const k = KIND[kind];
      if (!proto[kind]) proto[kind] = build(k);
      const M = proto[kind], vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      buf(M.data); attr(0, 3, 28, 0); attr(1, 3, 28, 12); attr(2, 1, 28, 24);
      const inst = new Float32Array(items.length * 14);
      items.forEach((q, j) => { const l = q.lights || {}, mv = q.move || [0, 0]; inst.set([q.p[0], q.p[1], q.p[2], q.ry || 0, ...(q.paint || [0.3, 0.05, 0.05]), l.head || 0, l.tail || 0, q.wet || 0, q.dirt || 0, mv[0], mv[1], q.wheel === 'right' ? 1 : -1], j * 14); });
      buf(inst); attr(3, 4, 56, 0, 1); attr(4, 3, 56, 16, 1); attr(5, 4, 56, 28, 1); attr(6, 3, 56, 44, 1);
      buf(M.idx, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      draws.push({ vao, count: M.idx.length, type: M.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, n: items.length, k });
    }
    return { draws };
  };
  R.vehicles = (h, o = {}) => {
    if (!h) return;
    const Pg = R.pass === 'shadow' ? Pd : R.pass === 'z' ? Pz : Pm;
    if (R.pass === 'main') useLit(Pg); else { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); set(Pg, 'uCam', R.cam || [0, 0, 0]); }
    set(Pg, 'uTime', o.time !== undefined ? o.time : R.t);
    for (const d of h.draws) {
      const k = d.k;
      set(Pg, 'uWz', [k.L / 2 - 0.85, -k.L / 2 + 0.8]);
      if (R.pass === 'main') { set(Pg, 'uK', [k.L / 2, k.W / 2, k.zf, k.zr]); set(Pg, 'uK2', [k.zfr, k.zrr, k.roof]); }
      gl.bindVertexArray(d.vao); gl.drawElementsInstanced(gl.TRIANGLES, d.count, d.type, 0, d.n);
    }
    gl.bindVertexArray(null);
  };
})();
