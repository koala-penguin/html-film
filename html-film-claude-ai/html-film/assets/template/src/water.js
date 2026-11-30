'use strict';
/* water.js: a real ocean for the film engine (API: references/modules.md in the html-film skill).
   F.ocean({ y, radius, seed }) builds a camera-centred radial grid (about 51k vertices, dense near the camera).
   R.ocean(sea, look) draws it in the 'main' pass only (never 'z' or 'shadow'), after opaque geometry.
   look: amp (1), chop (0.7), wind ([1, 0.3], direction waves travel), speed (1), swell (0.4),
         deep, shallow, scatter (linear rgb), foam (0.4), shore (1), shoreDepth (2.5 m), glitter (1), night (0), fade (1), time.
   Waves: a Tessendorf FFT ocean. Two 256^2 cascades (211 m and 24.3 m patches, the second only above the first one's
   shortest wave) from a Phillips spectrum spread round the wind; each frame the spectrum is advanced, turned into
   height and choppy x/z displacement by 16 inverse-FFT fragment passes, then packed into a mipmapped half-float texture
   that also keeps lasting foam (where the surface folds, decaying over a couple of seconds). The grid samples it in the
   vertex shader; normals and foam come from filtered finite differences per pixel, plus two scrolling ripple layers.
   Fresnel mixes a sky reflection with a deep body colour; a GGX sun term makes the glitter path; light through thin
   crests glows green; near land the opaque depth from the z pass gives shallow colour, see-through water and surf. */
(() => {
  const { gl, program, set, useLit, buf, attr, NOISE, LIGHT } = F.ext;
  const R = F.R;
  const FN = 256, LOGN = 8, CL = [211, 24.3];   // FFT size, cascade patch sizes (m)

  const VS = `
layout(location=0) in vec2 aG;
uniform mat4 uVP; uniform float uY; uniform vec2 uOrigin, uLc;
uniform sampler2D uD0, uD1;   // per cascade: height, x and z displacement, lasting foam
out vec3 vW; out vec2 vQ; out float vH, vD;
void main(){
  vec2 q = uOrigin + aG;
  float d = length(aG), f0 = 1. - smoothstep(500., 900., d), f1 = 1. - smoothstep(70., 170., d);
  vec4 a = textureLod(uD0, q/uLc.x, 0.), b = textureLod(uD1, q/uLc.y, 0.);
  vec3 dp = vec3(a.y*f0 + b.y*f1, a.x*f0 + b.x*f1, a.z*f0 + b.z*f1);
  vec3 w = vec3(q.x + dp.x, uY + dp.y, q.y + dp.z);
  vW = w; vQ = q; vH = dp.y; vD = d;
  gl_Position = uVP*vec4(w, 1.);
}`;

  const FS = `
${NOISE}${LIGHT}
in vec3 vW; in vec2 vQ; in float vH, vD;
out vec4 o;
uniform float uTime, uAmp, uShore, uShoreD, uFoamK, uGlit, uNight, uFade, uClouds, uCloudH, uGlow;
uniform vec3 uDeep, uShallow, uScatter, uCloudCol;
uniform vec2 uWind, uLc;
uniform sampler2D uZT, uD0, uD1;
// slopes of one cascade at q (central differences over one texel, filtered by the mip chain), and its lasting foam
vec3 slopeF(sampler2D D, vec2 q, float Lc){
  float e = Lc/${FN}.;
  vec4 xp = texture(D, (q + vec2(e, 0.))/Lc), xm = texture(D, (q - vec2(e, 0.))/Lc), zp = texture(D, (q + vec2(0., e))/Lc), zm = texture(D, (q - vec2(0., e))/Lc);
  return vec3((xp.x - xm.x)/max(2.*e + xp.y - xm.y, e*.2), (zp.x - zm.x)/max(2.*e + zp.z - zm.z, e*.2), (xp.w + xm.w + zp.w + zm.w)*.25);
}
// the sky as seen in a mirror at p: gradient, sun glow and the same cloud layer as the sky shader
vec3 skyR(vec3 d, vec3 p){
  if(uAtm.x > .5){
    // the physical sky, and the volumetric clouds' coverage where the reflected ray meets their base
    vec3 c = skyV(normalize(vec3(d.x, max(d.y, .01), d.z)));
    if(uCSh.w > 0. && d.y > .01){
      float t = (uCSh.y - p.y)/d.y;
      float cov = smoothstep(0., 1., (textureLod(uWx, (p.xz + d.xz*t)*uCSh.z + uCShO, 0.).r + uCSh.w - 1.)*2.5);
      vec3 cc = skyV(vec3(0., 1., 0.))*1.3 + uSunCol*(.5 + 2.*pow(max(dot(d, uSunDir), 0.), 6.));
      c = mix(c, cc, smoothstep(.1, .6, cov)*smoothstep(.01, .12, d.y)*exp(-t*.00002));
    }
    return c;
  }
  vec3 c = mix(uHor, uZen, pow(clamp(d.y, 0., 1.), .45));
  float sd = max(dot(d, uSunDir), 0.);
  c += uSunCol*(pow(sd, 5.)*.18 + pow(sd, 48.)*.5)*uGlow*smoothstep(-.15, .04, d.y);
  if(uClouds > 0. && d.y > .005){
    float t = (uCloudH - p.y)/d.y;
    vec2 q = (p.xz + d.xz*t)*.0022 + vec2(uTime*.006, uTime*.002);
    float cov = smoothstep(.62 - uClouds*.32, .95 - uClouds*.28, fbm(q*3.));
    float fade = exp(-t*.00025)*smoothstep(.005, .12, d.y);
    vec3 cc = mix(uCloudCol*.55, uCloudCol*1.15, fbm(q*3. + .7)) + uSunCol*.12*pow(sd, 3.);
    c = mix(c, cc, cov*fade*.92);
  }
  return c;
}
void main(){
  // everything that needs derivatives or implicit-lod sampling first (uniform control flow)
  float px = max(length(fwidth(vQ)), 1e-4);
  float zo = texture(uZT, gl_FragCoord.xy/uRes).r;
  vec3 r1 = fbmd(vQ*.55 + uWind*uTime*.06, px*.55), r2 = fbmd(vQ*2.1 - uWind.yx*uTime*.11 + 7., px*2.1);
  float fpat = fbm(vQ*1.6 + vec2(uTime*.12, uTime*.05));
  float spat = fbm(vQ*.12 + 3.);
  vec3 s0 = slopeF(uD0, vQ, uLc.x), s1 = slopeF(uD1, vQ, uLc.y);

  // FFT surface normal (the small cascade fades out far away), plus the ripple layers
  float f1 = 1. - smoothstep(120., 450., vD), f0 = 1. - smoothstep(900., 2200., vD);
  vec2 sl = s0.xy*f0 + s1.xy*f1 + (r1.yz*.55*.3 + r2.yz*2.1*.07)*(.4 + .6*exp(-vD/220.));
  vec3 n = normalize(vec3(-sl.x, 1., -sl.y));
  float lfoam = s0.z*f0 + s1.z*f1;

  vec3 vdir = normalize(vW - uCam), V = -vdir, L = uSunDir;
  float dist = length(vW - uCam);
  float NoV = max(dot(n, V), 1e-3), NoL = max(dot(n, L), 0.);
  float Fr = .02 + .98*pow(max(1. - NoV, 0.), 5.);

  // water depth under this pixel, from the opaque depth (seabed, shore) behind it
  float zw = 1./gl_FragCoord.w;
  float vdep = uShore > .5 ? max(zo - zw, 0.)*max(-vdir.y, .03) : 1e3;
  float aBody = 1. - exp(-vdep*.9);
  float sh = uShore*(1. - smoothstep(0., uShoreD, vdep));

  // reflection: sky, sun glitter, glints of lamps
  vec3 rd = reflect(vdir, n); rd.y = abs(rd.y);
  vec3 refl = uPlOn > .5 ? textureLod(uPlanar, gl_FragCoord.xy/uRes + n.xz*vec2(.035, .05), 0.).rgb : skyR(rd, vW);
  float rough = mix(.045, .2, smoothstep(40., 1500., dist));
  vec3 spec = vec3(ggx(n, V, L, rough*rough + .002, .02))*uSunCol*uGlit;
  spec *= .7 + .6*smoothstep(.55, .9, r2.x);
  for(int i=0;i<8;i++){
    if(i >= uNPL) break;
    vec3 d = uPL[i].xyz - vW; float Ld = max(length(d), 1e-3); float r = uPL[i].w*3.;
    float q = clamp(1. - (Ld*Ld)/(r*r), 0., 1.);
    spec += ggx(n, V, d/Ld, .02, .02)*uPC[i]*q*q*.6;
  }

  // the water body: deep colour lit by sky and sun, light through the crests, shallows near the shore
  vec3 amb = uSkyCol*.7 + uGndCol*.3;
  vec3 body = uDeep*(amb + uSunCol*(NoL*.12 + .04));
  float crest = clamp(vH/(uAmp*.7 + .05)*.5 + .5, 0., 1.);
  float back = pow(max(dot(vdir, L), 0.), 4.);
  // only thin crests seen against the light glow, and mostly where the wave face is steep to the eye
  body += uScatter*uSunCol*back*crest*crest*(.15 + .85*pow(max(1. - NoV, 0.), 2.))*.45*(1. - .85*uNight);
  body = mix(body, uShallow*(amb + uSunCol*.3), sh*(1. - .5*uNight));

  // foam: where waves fold, rolling surf bands and the wet edge of the shore
  float foam = smoothstep(.12, .7, lfoam)*uFoamK*1.6*(.55 + .45*smoothstep(.35, .75, fpat));
  float band = sin(vdep*6.5 - uTime*1.5 + spat*6.);
  float surf = smoothstep(.72, .97, band)*sh*smoothstep(0., .25, vdep);
  float edge = 1. - smoothstep(.02, .28, vdep);
  foam = max(foam, uShore*(surf*.9 + edge*.75)*smoothstep(.3, .65, fpat));
  foam *= 1. - .7*uNight;

  vec3 c = Fr*refl + spec + (1. - Fr)*aBody*body;
  float a = 1. - (1. - Fr)*(1. - aBody);
  vec3 foamC = (uSkyCol*1.1 + uGndCol + uSunCol*(NoL*.8 + .25))*.8;
  c = mix(c, foamC, foam); a = mix(a, 1., foam);
  float hz = 1. - exp(-dist*.0012);
  c = mix(c, uHor, hz); a = mix(a, 1., hz);
  c = fogF(c, vW);
  o = vec4(c*uFade, a*uFade);
}`;

  // ---- FFT passes: spectrum at time t, Stockham radix-2 inverse FFT (rows then columns), pack + lasting foam
  const QUAD = `void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p*2. - 1., 0., 1.); }`;
  const CMUL = `vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }`;
  const SPEC_FS = `
uniform highp sampler2D uH0; uniform float uT, uL, uChop; out vec4 o;
${CMUL}
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 h0 = texelFetch(uH0, ij, 0);                                    // h0(k), conj(h0(-k))
  vec2 n = vec2(ij); n -= ${FN}.*step(${FN / 2}., n);                  // FFT order: 0..N/2-1, then -N/2..-1
  vec2 k = n*6.2831853/uL; float kl = max(length(k), 1e-6), w = sqrt(9.81*kl)*uT;
  vec2 e = vec2(cos(w), sin(w)), h = cmul(h0.xy, e) + cmul(h0.zw, vec2(e.x, -e.y));
  vec2 mih = vec2(h.y, -h.x)*uChop/kl, dx = mih*k.x, dz = mih*k.y;    // -i k/|k| h: choppy displacement
  o = vec4(h + vec2(-dx.y, dx.x), dz);                                 // (h + i dx, dz): both real after the inverse FFT
}`;
  const FFT_FS = `
uniform highp sampler2D uSrc; uniform int uNs, uDir; out vec4 o;
${CMUL}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  int i = uDir == 0 ? p.x : p.y, r = i % (2*uNs), j = (i/(2*uNs))*uNs + (r % uNs);
  ivec2 pa = uDir == 0 ? ivec2(j, p.y) : ivec2(p.x, j), pb = uDir == 0 ? ivec2(j + ${FN / 2}, p.y) : ivec2(p.x, j + ${FN / 2});
  vec4 a = texelFetch(uSrc, pa, 0), b = texelFetch(uSrc, pb, 0);
  float ang = 6.2831853*float(j % uNs)/float(2*uNs);
  vec2 w = vec2(cos(ang), sin(ang));
  b = vec4(cmul(b.xy, w), cmul(b.zw, w));
  o = r < uNs ? a + b : a - b;
}`;
  const PACK_FS = `
uniform highp sampler2D uSrc, uPrev; uniform float uL, uDecay; out vec4 o;
vec3 D(ivec2 q){ vec4 v = texelFetch(uSrc, (q + ${FN}) % ${FN}, 0); return vec3(v.y, v.x, v.z); }   // dx, h, dz
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = D(p), xp = D(p + ivec2(1, 0)), xm = D(p - ivec2(1, 0)), zp = D(p + ivec2(0, 1)), zm = D(p - ivec2(0, 1));
  float dl = 2.*uL/${FN}.;
  float J = (1. + (xp.x - xm.x)/dl)*(1. + (zp.z - zm.z)/dl) - ((zp.x - zm.x)/dl)*((xp.z - xm.z)/dl);
  float f = clamp((.75 - J)*1.8, 0., 1.);
  o = vec4(c.y, c.x, c.z, max(texelFetch(uPrev, p, 0).a*uDecay, f));
}`;
  let Pg = null, Ps = null, Pf = null, Pp = null, evao = null, T32 = null;
  const tex = (fmt, type, data, filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, FN, FN, 0, gl.RGBA, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (filter) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  const fbo = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  const DEF = { amp: 1, chop: 0.7, wind: [1, 0.3], speed: 1, swell: 0.4, deep: F.hex('#06222c', 0.55), shallow: F.hex('#2a7f7a', 0.6),
    scatter: F.hex('#1f9c86', 0.5), foam: 0.4, shore: 1, shoreDepth: 2.5, glitter: 1, night: 0, fade: 1 };

  F.ocean = (o = {}) => {
    if (!F.ext.HDR) { console.warn('water.js needs float render targets (EXT_color_buffer_float)'); return null; }
    if (!Pg) {
      Pg = program(VS, FS); Ps = program(QUAD, SPEC_FS); Pf = program(QUAD, FFT_FS); Pp = program(QUAD, PACK_FS); evao = gl.createVertexArray();
      T32 = [0, 1].map(() => { const t = tex(gl.RGBA32F, gl.FLOAT, null, false); return { t, f: fbo(t) }; });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    const radius = o.radius || 2500, rings = 200, segs = 256, r0 = 0.3;
    const v = new Float32Array((rings * segs + 1) * 2);
    let k = 2; // vertex 0 is the centre
    for (let i = 1; i <= rings; i++) {
      const rr = r0 * Math.pow(radius / r0, (i - 1) / (rings - 1));
      for (let j = 0; j < segs; j++) { const a = (j / segs) * Math.PI * 2; v[k++] = Math.cos(a) * rr; v[k++] = Math.sin(a) * rr; }
    }
    const idx = new Uint32Array(segs * 3 + (rings - 1) * segs * 6);
    let q = 0;
    for (let j = 0; j < segs; j++) { idx[q++] = 0; idx[q++] = 1 + j; idx[q++] = 1 + ((j + 1) % segs); }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) {
      const a = 1 + i * segs + j, b = 1 + i * segs + ((j + 1) % segs), c = a + segs, d = b + segs;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(v); attr(0, 2, 8, 0);
    buf(idx, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    const casc = CL.map(() => { const out = [0, 1].map(() => { const t = tex(gl.RGBA16F, gl.HALF_FLOAT, null, true); return { t, f: fbo(t) }; }); return { h0: null, out, cur: 0 }; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { vao, n: idx.length, y: o.y || 0, seed: o.seed || 7, key: '', casc, t: null };
  };

  // spectrum: Phillips, spread round the wind (little against it), each cascade only between its own wave lengths;
  // scaled so the significant wave height is about 1.2 m x amp, long swell boosted by look.swell
  function spectrum(sea, L) {
    const key = [L.amp, L.wind[0], L.wind[1], L.swell].join();
    if (key === sea.key) return;
    sea.key = key;
    const r = F.rng(sea.seed), wl = Math.hypot(L.wind[0], L.wind[1]) || 1, wd = [L.wind[0] / wl, L.wind[1] / wl], Lw = (10 * 10) / 9.81;
    const gauss = () => { const u = Math.max(r(), 1e-9), v2 = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v2); };
    let var2 = 0;
    const H = CL.map((Lc, c) => {
      const kLo = c ? (Math.PI * FN) / CL[0] : 0, kHi = c ? 1e9 : (Math.PI * FN) / CL[0], h = new Float32Array(FN * FN * 2);
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
        const nx = i < FN / 2 ? i : i - FN, nz = j < FN / 2 ? j : j - FN, kx = (6.2831853 * nx) / Lc, kz = (6.2831853 * nz) / Lc, kk = Math.hypot(kx, kz);
        let P = 0;
        if (kk > 1e-6 && kk >= kLo && kk < kHi) {
          const cs = (kx * wd[0] + kz * wd[1]) / kk;
          P = (Math.exp(-1 / ((kk * Lw) ** 2)) / kk ** 4) * cs * cs * (cs < 0 ? 0.07 : 1) * Math.exp(-((kk * 0.05) ** 2)) * (1 + 3 * L.swell * Math.exp(-kk / 0.08));
        }
        const a = Math.sqrt(P / 2), o = (j * FN + i) * 2;
        h[o] = gauss() * a; h[o + 1] = gauss() * a; var2 += 2 * (h[o] ** 2 + h[o + 1] ** 2);
      }
      return h;
    });
    const sc = (1.2 * L.amp) / (4 * Math.sqrt(var2) || 1);
    sea.casc.forEach((cs, c) => {
      const h = H[c], d = new Float32Array(FN * FN * 4);
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
        const o = (j * FN + i) * 2, m = (((FN - j) % FN) * FN + ((FN - i) % FN)) * 2, q = (j * FN + i) * 4;
        d[q] = h[o] * sc; d[q + 1] = h[o + 1] * sc; d[q + 2] = h[m] * sc; d[q + 3] = -h[m + 1] * sc;
      }
      if (cs.h0) gl.deleteTexture(cs.h0);
      cs.h0 = tex(gl.RGBA32F, gl.FLOAT, d, false);
    });
  }
  // advance the waves to time t: spectrum, 2 x 8 FFT passes, pack (+ lasting foam), mipmaps; the caller's target is kept
  function simulate(sea, L, t) {
    if (sea.t === t) return;
    const dt = sea.t === null ? 10 : Math.abs(t - sea.t); sea.t = t;
    const fb0 = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT), dtst = gl.isEnabled(gl.DEPTH_TEST), bl = gl.isEnabled(gl.BLEND), sc = gl.isEnabled(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, FN, FN); gl.bindVertexArray(evao);
    const run = (P, dst, setup) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.useProgram(P.p); setup(P); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const bind = (P, name, t2, u) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t2); set(P, name, u); };
    sea.casc.forEach((cs, c) => {
      run(Ps, T32[0].f, P => { bind(P, 'uH0', cs.h0, 0); set(P, 'uT', t * L.speed); set(P, 'uL', CL[c]); set(P, 'uChop', L.chop * 1.2); });
      let s0 = 0;
      for (let dir = 0; dir < 2; dir++) for (let p = 0; p < LOGN; p++) { run(Pf, T32[1 - s0].f, P => { bind(P, 'uSrc', T32[s0].t, 0); set(P, 'uNs', 1 << p); set(P, 'uDir', dir); }); s0 = 1 - s0; }
      const prev = cs.out[cs.cur], next = cs.out[1 - cs.cur]; cs.cur = 1 - cs.cur;
      run(Pp, next.f, P => { bind(P, 'uSrc', T32[s0].t, 0); bind(P, 'uPrev', prev.t, 1); set(P, 'uL', CL[c]); set(P, 'uDecay', Math.exp(-dt / 1.8)); });
      gl.bindTexture(gl.TEXTURE_2D, next.t); gl.generateMipmap(gl.TEXTURE_2D);
    });
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb0); gl.viewport(vp[0], vp[1], vp[2], vp[3]);
    if (dtst) gl.enable(gl.DEPTH_TEST); if (bl) gl.enable(gl.BLEND); if (sc) gl.enable(gl.SCISSOR_TEST);
  }

  R.ocean = (sea, o = {}) => {
    if (R.pass !== 'main' || !sea || R.mirror) return;
    const L = Object.assign({}, DEF, o), t = L.time !== undefined ? L.time : R.t;
    spectrum(sea, L); simulate(sea, L, t);
    useLit(Pg);
    const e = R.env, dz = F.ext.depth();
    if (L.time !== undefined) set(Pg, 'uTime', L.time);
    set(Pg, 'uY', sea.y); set(Pg, 'uOrigin', [R.cam[0], R.cam[2]]); set(Pg, 'uLc', CL);
    const wl = Math.hypot(L.wind[0], L.wind[1]) || 1;
    set(Pg, 'uWind', [L.wind[0] / wl, L.wind[1] / wl]); set(Pg, 'uAmp', L.amp);
    set(Pg, 'uDeep', L.deep); set(Pg, 'uShallow', L.shallow); set(Pg, 'uScatter', L.scatter);
    set(Pg, 'uFoamK', L.foam); set(Pg, 'uGlit', L.glitter); set(Pg, 'uNight', L.night); set(Pg, 'uFade', L.fade);
    set(Pg, 'uShoreD', L.shoreDepth);
    set(Pg, 'uShore', L.shore && dz && R.aoOn ? 1 : 0);
    set(Pg, 'uClouds', e.clouds || 0); set(Pg, 'uCloudCol', e.cloudCol || [0.3, 0.3, 0.3]); set(Pg, 'uCloudH', e.cloudH || 600); set(Pg, 'uGlow', e.glow === undefined ? 1 : e.glow);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dz ? dz.tex : null); set(Pg, 'uZT', 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sea.casc[0].out[sea.casc[0].cur].t); set(Pg, 'uD0', 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sea.casc[1].out[sea.casc[1].cur].t); set(Pg, 'uD1', 2);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ZERO);
    gl.bindVertexArray(sea.vao); gl.drawElements(gl.TRIANGLES, sea.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  };
})();
