'use strict';
/* html-film engine: a WebGL2 film renderer with no libraries (first built for a 14-scene company film; its scenes are in references/example-scenes.js).
   Primitives: instanced boxes (8 procedural materials), terrain (plain, coast, meadow), lit meshes, glow points,
   light beams, in-world text and images; add-on modules plug in through F.ext (water, foliage, people, vehicles, props).
   Frame: sun shadows in up to 3 cascades with PCSS, spot shadows for 4 key point lights, half-res depth pre-pass with
   AO and contact shadows, physical sky (Bruneton/Hillaire LUTs, sun, moon, stars, city glow), volumetric clouds with
   ground shadows, planar reflections (wet ground, sea), main HDR pass lit by GGX, irradiance probes (L1 SH, baked at
   load) and a box-projected reflection probe, SSR, volumetric light (sun, point lights, spot cones), TAA, then bloom,
   lens streaks, auto exposure, AgX tonemap and a per-scene 3D grade LUT. Defaults for every setting: F.ENV. */
const F = (window.F = {});
(() => {
  const qs = (F.qs = new URLSearchParams(location.search));
  const canvas = document.getElementById('gl');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  F.ok = !!gl;
  if (!gl) return;
  F.gl = gl;
  const HDR = !!gl.getExtension('EXT_color_buffer_float');
  const ANISO = gl.getExtension('EXT_texture_filter_anisotropic');
  const SAMPLES = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) | 0);
  // temporal anti-aliasing replaces MSAA when float targets work (?notaa turns it off)
  const TAA = HDR && !qs.has('notaa');
  const MSAA = TAA ? 0 : SAMPLES;
  const TQ = gl.getExtension('EXT_disjoint_timer_query_webgl2');

  /* ---------- maths ---------- */
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = t => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
  const easeIn = t => Math.pow(clamp(t), 3);
  Object.assign(F, { clamp, lerp, smooth, ease, easeOut, easeIn });
  const V = (F.V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  });
  const M = (F.M = {
    persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), r = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * r, -1, 0, 0, 2 * f * n * r, 0]); },
    ortho(l, r, b, t, n, f) { return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]); },
    look(e, c, up = [0, 1, 0]) {
      const z = V.norm(V.sub(e, c)); let x = V.cross(up, z);
      x = V.len(x) < 1e-6 ? [1, 0, 0] : V.norm(x); const y = V.cross(z, x);
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]);
    },
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    inv(a) {
      const o = new Float32Array(16);
      const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return o; det = 1 / det;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
    // T * Ry * Rx * S, quad lies in local XY
    model(p, ry = 0, rx = 0, sx = 1, sy = 1) {
      const cy = Math.cos(ry), sy_ = Math.sin(ry), cx = Math.cos(rx), sx_ = Math.sin(rx);
      // columns of Ry*Rx
      const X = [cy, 0, -sy_], Y = [sy_ * sx_, cx, cy * sx_], Z = [sy_ * cx, -sx_, cy * cx];
      return new Float32Array([X[0] * sx, X[1] * sx, X[2] * sx, 0, Y[0] * sy, Y[1] * sy, Y[2] * sy, 0, Z[0], Z[1], Z[2], 0, p[0], p[1], p[2], 1]);
    },
  });
  F.rng = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const s2l = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  F.hex = (h, k = 1) => { const n = parseInt(h.slice(1), 16); return [s2l(((n >> 16) & 255) / 255) * k, s2l(((n >> 8) & 255) / 255) * k, s2l((n & 255) / 255) * k]; };
  F.shake = (t, a) => [a * (Math.sin(t * 0.71) * 0.6 + Math.sin(t * 1.93 + 1) * 0.3 + Math.sin(t * 4.1 + 2) * 0.1), a * (Math.sin(t * 0.53 + 3) * 0.6 + Math.sin(t * 1.61 + 5) * 0.4), a * (Math.sin(t * 0.67 + 4) * 0.6 + Math.sin(t * 2.3) * 0.4)];

  // Camera track: keys [[t,[pos],[at],fov], ...] through Catmull-Rom.
  F.track = keys => t => {
    const n = keys.length;
    if (t <= keys[0][0]) return { p: keys[0][1], at: keys[0][2], fov: keys[0][3] };
    if (t >= keys[n - 1][0]) return { p: keys[n - 1][1], at: keys[n - 1][2], fov: keys[n - 1][3] };
    let i = 0; while (t > keys[i + 1][0]) i++;
    const k0 = keys[Math.max(i - 1, 0)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(i + 2, n - 1)];
    const u = (t - k1[0]) / (k2[0] - k1[0]);
    const cr = (a, b, c, d) => { const u2 = u * u, u3 = u2 * u; return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3); };
    const cv = j => [0, 1, 2].map(x => cr(k0[j][x], k1[j][x], k2[j][x], k3[j][x]));
    return { p: cv(1), at: cv(2), fov: cr(k0[3], k1[3], k2[3], k3[3]) };
  };

  /* ---------- GL helpers ---------- */
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log + '\n' + (HEAD + src).split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
      throw new Error('shader: ' + log);
    }
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = [gl.getUniformLocation(p, a.name), a.type, a.size]; }
    return { p, u, frame: -1 };
  }
  function set(P, name, v) {
    const e = P.u[name]; if (!e) return; const [loc, type, size] = e;
    switch (type) {
      case gl.FLOAT: size > 1 ? gl.uniform1fv(loc, v) : gl.uniform1f(loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(loc, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(loc, false, v); break;
      default: gl.uniform1i(loc, v);
    }
  }
  function tex2D(w, h, hdr) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (hdr && HDR) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(w, h, depth) {
    const tex = tex2D(w, h, true), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
    return { tex, fb, rb, w, h };
  }
  function msTarget(w, h) {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MSAA, HDR ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MSAA, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    return { fb, c, d, w, h };
  }
  // HDR colour plus a depth texture (read by temporal AA)
  function depthTarget(w, h) {
    const tex = tex2D(w, h, true), dtex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, dtex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dtex, 0);
    return { tex, dtex, fb, w, h };
  }
  function free(t) {
    if (!t) return;
    if (t.tex) gl.deleteTexture(t.tex); if (t.dtex) gl.deleteTexture(t.dtex); if (t.fb) gl.deleteFramebuffer(t.fb);
    for (const k of ['rb', 'c', 'd']) if (t[k]) gl.deleteRenderbuffer(t[k]);
  }

  /* ---------- GLSL chunks ---------- */
  const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return s; }
// value noise with its analytic gradient (x: value, yz: d/dp)
vec3 noised(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f), du = 6.*f*(1.-f);
  float a = h21(i), b = h21(i+vec2(1,0)), c = h21(i+vec2(0,1)), d = h21(i+vec2(1,1)), k = a-b-c+d;
  return vec3(a + (b-a)*u.x + (c-a)*u.y + k*u.x*u.y, du*(vec2(b-a, c-a) + k*u.yx));
}
// fbm with gradient; octaves finer than the pixel footprint fw (in units of p) fade out, so no shimmer
vec3 fbmd(vec2 p, float fw){
  float s = 0., a = .5, f = 1.; vec2 g = vec2(0.);
  for(int i=0;i<5;i++){
    float k = 1. - smoothstep(.25, .6, fw*f);
    vec3 n = noised(p*f + vec2(float(i)*1.7, float(i)*9.2));
    s += a*mix(.5, n.x, k); g += a*k*f*n.yz; f *= 2.03; a *= .5;
  }
  return vec3(s, g);
}
float vn(vec2 p, float fw){ return mix(.5, vnoise(p), 1. - smoothstep(.25, .6, fw)); }
`;
  // Meadow functions shared by the terrain's far field (R.terrain meadow) and the grass blades (foliage.js), so blades
  // and ground agree: colour patches (greener, straw-tinted), a height patch, and gust fronts rolling downwind.
  const MEADOW = `
float tussock(vec2 p){ return smoothstep(.64, .82, vnoise(p*.55 + 8.1)*.75 + vnoise(p*2.1 + 2.7)*.25); }
vec3 meadowCol(vec2 p, vec3 A, vec3 B){
  float k = fbm(p*.045 + 3.1)*.7 + vnoise(p*.37 + 1.9)*.3;
  vec3 c = mix(A, B, smoothstep(.32, .74, k));
  float dry = smoothstep(.56, .8, fbm(p*.06 + 11.3));
  c = mix(c, c*vec3(1.4, 1.2, .62), dry*.6);
  return mix(c, c*vec3(.62, .72, .6), tussock(p)*.8);   // darker, richer clumps (tussock, rushes)
}
const vec3 STRAW = vec3(.30, .23, .12), SOIL = vec3(.085, .06, .04);   // spot-sprayed (dead) grass, bare soil
float meadowH(vec2 p){ return .6 + .75*smoothstep(.2, .8, vnoise(p*.09 + 4.7)*.7 + vnoise(p*.6)*.3) + .5*tussock(p); }
float gust(vec2 p, float t, vec2 wd){
  vec2 q = p*.055 - wd*t*.32;
  return smoothstep(.38, .9, vnoise(q)*.7 + vnoise(q*2.6 + 5.3)*.3);
}
`;
  // Physical atmosphere (Bruneton / Hillaire): planet and air in km, Rayleigh + Mie + ozone. Pure functions, shared by
  // the sky LUT passes, the sky, the clouds and every lit shader (fog and reflections take their colour from the sky).
  const ATMO = `
const float RG = 6360., RT = 6460., PI = 3.14159265;
const vec3 B_RAY = vec3(5.802, 13.558, 33.1)*1e-3, B_OZO = vec3(.65, 1.881, .085)*1e-3;
const float B_MIE = 3.996e-3, E_MIE = 4.4e-3;
vec3 extAt(float h, float mie){ return B_RAY*exp(-h/8.) + vec3(E_MIE*mie*exp(-h/1.2)) + B_OZO*max(0., 1. - abs(h - 25.)/15.); }
// nearest positive hit of a sphere of radius R round the planet centre, or -1
float sph(vec3 o, vec3 d, float R){ float b = dot(o, d), c = dot(o, o) - R*R, q = b*b - c; if(q < 0.) return -1.; q = sqrt(q); float t = -b - q; return t > 0. ? t : (-b + q > 0. ? -b + q : -1.); }
vec2 lutUV(vec2 u, vec2 n){ return (clamp(u, 0., 1.)*(n - 1.) + .5)/n; }
// transmittance LUT (256x64) coordinates for radius r and view cosine mu
vec2 trUV(float r, float mu){
  float H = sqrt(RT*RT - RG*RG), rho = sqrt(max(r*r - RG*RG, 0.));
  float d = max(-r*mu + sqrt(max(r*r*(mu*mu - 1.) + RT*RT, 0.)), 0.), dmin = RT - r, dmax = rho + H;
  return lutUV(vec2((d - dmin)/max(dmax - dmin, 1e-4), rho/H), vec2(256., 64.));
}
// sky-view LUT (192x108) coordinates of direction d, camera at radius r, sun along s (non-linear: detail at the horizon)
vec2 svUV(vec3 d, vec3 s, float r){
  float vh = sqrt(max(r*r - RG*RG, 0.)), beta = acos(clamp(vh/r, -1., 1.)), zh = PI - beta;
  float vza = acos(clamp(d.y, -1., 1.)), v;
  if(vza < zh){ float c = 1. - vza/zh; v = (1. - sqrt(max(c, 0.)))*.5; }
  else v = sqrt(clamp((vza - zh)/max(beta, 1e-4), 0., 1.))*.5 + .5;
  vec2 dh = d.xz, sh = s.xz;
  float lvc = dot(dh, dh) > 1e-8 && dot(sh, sh) > 1e-8 ? dot(normalize(dh), normalize(sh)) : 1.;
  return lutUV(vec2(sqrt(clamp(.5 - .5*lvc, 0., 1.)), v), vec2(192., 108.));
}
`;
  const LIGHT = `
${ATMO}
uniform vec3 uCam, uSunDir, uSunCol, uSkyCol, uGndCol, uFogCol, uZen, uHor;
uniform float uFogDen, uFogH, uShadowOn, uShBias, uAOk, uEnvK, uWet, uNoiseT;
uniform highp sampler2DArrayShadow uShadow;
uniform highp sampler2DArray uShadowZ;
uniform sampler2D uAO, uSkyV, uWx;
uniform vec2 uRes;
uniform mat4 uLVP[3];
uniform vec4 uCasc;   // cascade far ends (view depth) x, y, z; w = cascade count
uniform vec4 uCascW;  // world size of one shadow texel per cascade; w = penumbra per metre of gap
uniform vec4 uCascD;  // depth range of each cascade (m); w = contact shadows on
uniform vec3 uCamF;   // camera forward
uniform highp sampler2DArrayShadow uSpotSh;
uniform mat4 uSLVP[4];
uniform float uPLS[8]; // spot shadow layer of each point light, -1 = none
uniform highp sampler3D uGIA, uGIB, uGIC;
uniform vec4 uGIMin, uGISize; // probe volume origin and size; uGIMin.w = strength (0: flat sky/ground ambient instead)
uniform vec3 uGIN;
uniform samplerCube uRefl;
uniform sampler2D uPlanar;     // unit 5: the scene mirrored in a horizontal plane (env.mirror), when uPlOn > 0
uniform float uPlOn;
float gEnvMul = 1.;            // a shader that adds the planar reflection itself lowers the sky/probe reflection with this
float gSkin = 0.;              // skin (people.js sets 1): light wraps further round in red than in blue, shadow edges warm
vec3 skinNL(float x){ vec3 w = vec3(.42, .18, .1); return pow(clamp((x + w)/(1. + w), 0., 1.), 1. + w); }
uniform vec4 uRP;              // reflection probe position; w = strength (0: sky only)
uniform vec4 uRBmin, uRBmax;   // its parallax box (uRBmin.w = 1: interior box); uRBmax.w = top mip
uniform vec4 uPL[8];
uniform vec3 uPC[8];
uniform int uNPL;
uniform vec4 uAtm;    // physical sky: x on, y radiance scale, z camera radius (km), w share of the fog colour taken from the sky
uniform vec4 uCSh;    // cloud shadows: x strength, y cloud middle height (m), z 1/weather tile (1/m), w coverage
uniform vec2 uCShO;   // the cloud field's drift
const vec2 PD[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
// Sun shadow: pick the cascade by view depth (dithered at the seams), then PCSS: find the average blocker depth, widen the
// filter with the gap (sharp where an object meets the ground, soft further away), 12 rotated Poisson taps.
float shadowF(vec3 w, vec3 n){
  if(uShadowOn < .5) return 1.;
  float vz = dot(w - uCam, uCamF), dh = h21(gl_FragCoord.xy*1.37 + uNoiseT*.71);
  int k = 0;
  if(uCasc.w > 1.5 && vz > uCasc.x*(.88 + .12*dh)) k = 1;
  if(uCasc.w > 2.5 && vz > uCasc.y*(.88 + .12*dh)) k = 2;
  if(vz > uCasc[k]) return 1.;
  float tex = uCascW[k];
  vec4 l = uLVP[k]*vec4(w + n*tex*1.5, 1.);
  vec3 c = l.xyz/l.w*.5 + .5;
  if(c.x < .001 || c.x > .999 || c.y < .001 || c.y > .999 || c.z > .999) return 1.;
  float bias = tex*1.2/uCascD[k] + uShBias*.3, lay = float(k), uvm = 1./(tex*2048.);
  float a = h21(gl_FragCoord.xy + uNoiseT)*6.2832, ca = cos(a), sa = sin(a);
  mat2 rot = mat2(ca, sa, -sa, ca);
  float zb = 0., nb = 0.;
  for(int i=0;i<8;i++){ float z = texture(uShadowZ, vec3(c.xy + rot*PD[i]*(.3*uvm), lay)).r; if(z < c.z - bias){ zb += z; nb += 1.; } }
  if(nb < .5) return 1.;
  float pen = max(c.z - zb/nb, 0.)*uCascD[k]*uCascW.w, r = clamp(pen/tex, 1., 14.)/2048.;
  float s = 0.;
  for(int i=0;i<12;i++) s += texture(uShadow, vec4(c.xy + rot*PD[i]*r, lay, c.z - bias));
  return s/12.;
}
// shadow of a key point light, from its cone map (outside the cone it lights freely)
float spotSh(int i, vec3 w, vec3 g){
  float sl = uPLS[i];
  if(sl < 0.) return 1.;
  vec4 l = uSLVP[int(sl)]*vec4(w + g*.015, 1.);
  if(l.w <= 0.) return 1.;
  vec3 c = l.xyz/l.w*.5 + .5;
  if(c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  float a = h21(gl_FragCoord.xy + uNoiseT*.37)*6.2832, ca = cos(a), sa = sin(a), s = 0.;
  mat2 rot = mat2(ca, sa, -sa, ca);
  for(int k=0;k<6;k++) s += texture(uSpotSh, vec4(c.xy + rot*PD[k*2]*(1.6/1024.), sl, c.z - .0003));
  return s/6.;
}
// the baked reflection probe; inside a box room the ray is traced to the walls first so reflections line up
vec3 probeR(vec3 w, vec3 r, float rough){
  vec3 d = r;
  if(uRBmin.w > .5){
    vec3 rr = r + vec3(1e-5), tf = max((uRBmax.xyz - w)/rr, (uRBmin.xyz - w)/rr);
    d = w + r*max(min(min(tf.x, tf.y), tf.z), 0.) - uRP.xyz;
  }
  return textureLod(uRefl, d, sqrt(rough)*uRBmax.w).rgb;
}
// ambient light from the irradiance probes (L1 spherical harmonics, blended between probes by the hardware)
vec3 giL(vec3 w, vec3 n){
  vec3 q = (clamp((w - uGIMin.xyz)/uGISize.xyz, 0., 1.)*(uGIN - 1.) + .5)/uGIN;
  vec4 a = textureLod(uGIA, q, 0.), b = textureLod(uGIB, q, 0.), c = textureLod(uGIC, q, 0.);
  return max(a.rgb + vec3(a.a, b.rg)*n.x + vec3(b.ba, c.r)*n.y + c.gba*n.z, vec3(0.));
}
// screen-space contact shadow toward the sun, from the AO pass
float csS(){ return uAOk > 0. && uCascD.w > .5 ? textureLod(uAO, gl_FragCoord.xy/uRes, 0.).g : 1.; }
// shadows of the volumetric clouds: their coverage map, seen from w toward the sun
float cloudSh(vec3 w){
  if(uCSh.x <= 0.) return 1.;
  vec3 p = w + uSunDir*((uCSh.y - w.y)/max(uSunDir.y, .08));
  float c = textureLod(uWx, p.xz*uCSh.z + uCShO, 0.).r;
  float cov = smoothstep(0., 1., (c + uCSh.w - 1.)*2.5);
  return 1. - uCSh.x*smoothstep(.05, .5, cov);
}
vec3 skyV(vec3 d){ return textureLod(uSkyV, svUV(d, uSunDir, uAtm.z), 0.).rgb*uAtm.y; }
float aoS(){ return uAOk > 0. ? mix(1., texture(uAO, gl_FragCoord.xy/uRes).r, uAOk) : 1.; }
// what a mirror sees: the sky (physical, or the gradient), the ground below, blurred by roughness
vec3 envR(vec3 r, float rough){
  vec3 c;
  if(uAtm.x > .5){
    vec3 q = vec3(r.x, max(r.y, .02), r.z);
    c = mix(skyV(normalize(q)), (skyV(vec3(0., 1., 0.)) + skyV(normalize(vec3(r.x, .2, r.z))))*.5, rough*rough);
    return mix(c, uGndCol*1.5, smoothstep(.02, -.3, r.y));
  }
  c = mix(uHor, uZen, pow(clamp(r.y, 0., 1.), .45));
  c = mix(c, uGndCol*1.5, smoothstep(.02, -.3, r.y));
  return mix(c, (uZen + uHor*2.)/3., rough*rough);
}
// GGX specular (times pi, to match the diffuse convention alb*light)
float ggx(vec3 n, vec3 v, vec3 l, float a, float f0){
  vec3 h = normalize(l + v);
  float NoL = max(dot(n, l), 0.), NoV = max(dot(n, v), 1e-3), NoH = max(dot(n, h), 0.), VoH = max(dot(v, h), 0.);
  float a2 = a*a, dd = NoH*NoH*(a2 - 1.) + 1.;
  float D = a2/(3.14159*dd*dd);
  float Vs = .5/(NoL*sqrt(NoV*NoV*(1. - a2) + a2) + NoV*sqrt(NoL*NoL*(1. - a2) + a2) + 1e-5);
  float F = f0 + (1. - f0)*pow(max(1. - VoH, 0.), 5.);
  return min(D*Vs*F*3.14159*NoL, 40.);
}
// alb albedo, w world pos, n shading normal, g geometric normal, ao local occlusion, sss leaf/grass translucency
vec3 shadeP(vec3 alb, vec3 w, vec3 n, vec3 g, float ao, float rough, float f0, float sss){
  vec3 v = normalize(uCam - w);
  if(dot(n, v) < .02) n = normalize(n + v*(.02 - dot(n, v)));
  float sao = aoS(), a = max(rough*rough, .003);
  float sh = shadowF(w, g)*cloudSh(w)*csS();
  float NoL = max(dot(n, uSunDir), 0.), NoV = max(dot(n, v), 1e-3);
  float Fr = f0 + (max(1. - rough, f0) - f0)*pow(max(1. - NoV, 0.), 5.);
  vec3 amb = uGIMin.w > 0. ? giL(w + g*.12, n)*uGIMin.w : mix(uGndCol, uSkyCol, n.y*.5 + .5);
  vec3 nl = gSkin > 0. ? mix(vec3(NoL), skinNL(dot(n, uSunDir)), gSkin) : vec3(NoL);
  vec3 shc = gSkin > 0. ? pow(vec3(sh), mix(vec3(1.), vec3(.6, .9, 1.), gSkin)) : vec3(sh);
  vec3 dif = amb*ao*sao + uSunCol*nl*shc;
  dif += uSunCol*sss*(.4 + .6*sh)*(.15 + 1.3*pow(max(dot(-v, uSunDir), 0.), 4.))*(1. - NoL*.6);
  vec3 spec = ggx(n, v, uSunDir, max(a, .02), f0)*uSunCol*sh;
  for(int i=0;i<8;i++){
    if(i >= uNPL) break;
    vec3 d = uPL[i].xyz - w; float L = max(length(d), 1e-3); float r = uPL[i].w;
    float q = clamp(1. - (L*L)/(r*r), 0., 1.);
    float att = q*q / (1. + 9.*(L*L)/(r*r));
    vec3 l = d/L;
    float vis = spotSh(i, w, g);
    vec3 pl = gSkin > 0. ? mix(vec3(max(dot(n, l), 0.)), skinNL(dot(n, l)), gSkin) : vec3(max(dot(n, l), 0.));
    dif += uPC[i]*att*(pl*.85*vis + .15)*mix(1., ao*sao, .6);
    spec += ggx(n, v, l, max(a, .012), f0)*uPC[i]*att*vis;
  }
  vec3 rv = reflect(-v, n), env = (uRP.w > 0. ? mix(envR(rv, rough), probeR(w, rv, rough), uRP.w) : envR(rv, rough))*Fr*ao*sao*uEnvK*gEnvMul;
  return alb*dif*(1. - Fr) + spec + env;
}
vec3 shade(vec3 alb, vec3 w, vec3 n, float ao){ return shadeP(alb, w, n, n, ao, .7, .04, 0.); }
// distance + height fog, a little brighter toward the sun; with the physical sky its colour comes from the horizon sky
float fogK(vec3 w){ float d = length(w - uCam); return clamp((1. - exp(-d*uFogDen)) * exp(-max(w.y, 0.)*uFogH), 0., 1.); }
vec3 fogF(vec3 c, vec3 w){
  vec3 dv = w - uCam; float d = max(length(dv), 1e-3);
  vec3 fc = uFogCol + uSunCol*.05*pow(max(dot(dv/d, uSunDir), 0.), 8.);
  if(uAtm.w > 0.){ vec3 v = dv/d; fc = mix(fc, skyV(normalize(vec3(v.x, max(v.y, .035), v.z))), uAtm.w); }
  return mix(c, fc, fogK(w));
}
`;

  /* ---------- programs ---------- */
  const BOX_VS = (depth) => `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec3 iPos; layout(location=3) in vec3 iSize; layout(location=4) in vec3 iCol;
layout(location=5) in vec4 iEmi; layout(location=6) in vec4 iAnim; layout(location=7) in vec4 iMat;
uniform mat4 uVP; uniform float uTime;
${depth ? '' : 'out vec3 vW, vN, vCol, vEmi, vL, vS, vLN; out vec4 vMat; out float vBase, vSeed, vRot;'}
void main(){
  float k = 1., m = iAnim.w;
  if(m > .5) k = clamp((uTime - iAnim.x) / max(iAnim.y, 1e-3), 0., 1.);
  float e = 1. - pow(1. - k, 3.);
  vec3 s = iSize, off = vec3(0.);
  if(m > .5 && m < 1.5) s.y *= e;
  else if(m > 1.5 && m < 2.5){ off.y = (1. - e) * (1. - e) * 5.; s *= step(1e-4, k); }
  else if(m > 2.5 && m < 3.5) s *= e;
  else if(m > 3.5) s *= 1. - e;
  float c = cos(iAnim.z), sn = sin(iAnim.z);
  mat2 R = mat2(c, sn, -sn, c);
  vec3 lp = aP * s; lp.xz = R * lp.xz;
  vec3 w = iPos + off + lp;
  ${depth ? '' : `vec3 n = aN; n.xz = R * n.xz;
  vW = w; vN = n; vCol = iCol; vL = aP; vS = iSize; vLN = aN; vMat = iMat; vBase = iPos.y + off.y; vRot = iAnim.z;
  vSeed = fract(sin(dot(iPos, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vEmi = iEmi.rgb * (iEmi.a < 0. ? 1. : smoothstep(iEmi.a, iEmi.a + .3, uTime));`}
  gl_Position = uVP * vec4(w, 1.);
}`;
  const BOX_FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vCol, vEmi, vL, vS, vLN; in vec4 vMat; in float vBase, vSeed, vRot;
out vec4 o;
uniform float uTime;
vec3 toW(vec3 d){ float c = cos(vRot), s = sin(vRot); return vec3(c*d.x - s*d.z, d.y, s*d.x + c*d.z); }
vec3 toL(vec3 d){ float c = cos(vRot), s = sin(vRot); return vec3(c*d.x + s*d.z, d.y, -s*d.x + c*d.z); }
float hh(float a, float b){ return h21(vec2(a, b)); }

// A room behind the glass (interior mapping). p: where the view ray enters, in room metres
// (x across, y up, z into the room); d: the ray; Rm: room size; lc: room light; shop: shelves of stock.
vec3 room(vec3 p, vec3 d, vec3 Rm, float sd, vec3 lc, float shop){
  d.x = abs(d.x) < 1e-4 ? 1e-4 : d.x; d.y = abs(d.y) < 1e-4 ? 1e-4 : d.y;
  vec3 tt = vec3((d.x > 0. ? Rm.x - p.x : -p.x)/d.x, (d.y > 0. ? Rm.y - p.y : -p.y)/d.y, (Rm.z - p.z)/max(d.z, 1e-3));
  float t = min(tt.x, min(tt.y, tt.z));
  vec3 h = p + d*t, u = h/Rm;
  bool back = t == tt.z, flr = t == tt.y && d.y < 0., ceil_ = t == tt.y && d.y > 0.;
  vec3 wall = mix(vec3(.62, .57, .5), mix(vec3(.42, .5, .55), vec3(.62, .44, .36), hh(sd, 2.)), hh(sd, 1.)*.8);
  vec3 a = flr ? mix(vec3(.3, .19, .12), vec3(.3, .29, .29), hh(sd, 3.))*(.85 + .15*vnoise(h.xz*vec2(2., 9.))) : ceil_ ? vec3(.8, .78, .74) : wall;
  if(shop > .5){
    if(!flr && !ceil_){
      float along = back ? h.x : h.z, sy = fract(h.y/.5), ci = floor(along/.2), ri = floor(h.y/.5);
      vec3 prod = mix(vec3(.12, .22, .45), vec3(.75, .3, .12), hh(ci, ri))*(.4 + hh(ri, ci*1.3)) + vec3(.05);
      if(h.y > .3 && h.y < Rm.y - .6) a = sy < .07 ? vec3(.75) : mix(a*.5, prod, step(.12, sy)*step(sy, .75)*step(.12, fract(along/.2)));
    }
    if(back && u.y < .33 && abs(u.x - .5) < .28) a = vec3(.85, .83, .8);
  } else if(back){
    if(u.y < .3 && abs(u.x - .3 - .4*hh(sd, 8.)) < .2) a = mix(vec3(.12, .09, .07), vec3(.42, .35, .28), hh(sd, 9.));
    if(abs(u.y - .62) < .09 && abs(u.x - .3 - .4*hh(sd, 6.)) < .1) a = mix(vec3(.15, .2, .3), vec3(.6, .48, .3), hh(sd, 7.));
  }
  vec3 lp = vec3(Rm.x*.5, Rm.y, Rm.z*.55);
  float dl = length(h - lp), il = .45 + 1.2/(1. + dl*dl*.3);
  if(ceil_) il = .35 + 3.*smoothstep(.26, .16, length((h.xz - lp.xz)/Rm.xz));
  vec3 c = a*lc*il + a*(uSkyCol*.6 + uGndCol)*(1. - u.z*.6);
  vec2 e2 = back ? min(h.xy, Rm.xy - h.xy) : (flr || ceil_) ? min(h.xz, Rm.xz - h.xz) : min(h.zy, Rm.zy - h.zy);
  return c*(.5 + .5*smoothstep(0., .7, min(e2.x, e2.y)));
}
vec3 viewIn(vec3 tU, vec3 tV){ vec3 Vl = toL(normalize(vW - uCam)); return vec3(dot(Vl, tU), dot(Vl, tV), -dot(Vl, vLN)); }
// brick bond in face metres: x the mortar amount (1 in the joints), yz the brick id
vec3 brickM(vec2 uv, float px){
  vec2 bs = vec2(.23, .076);
  float row = floor(uv.y/bs.y);
  vec2 q = vec2(uv.x/bs.x + .5*mod(row, 2.), uv.y/bs.y), id = floor(q), dm = min(fract(q), 1. - fract(q))*bs;
  return vec3(1. - smoothstep(.004, .008 + px, min(dm.x, dm.y)), id);
}

void main(){
  vec3 g = normalize(vN);
  vec3 alb = vCol, emi = vEmi;
  vec3 lm = vL * vS;
  bool side = abs(vLN.y) < .5;
  vec3 tU = abs(vLN.x) > .5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
  vec3 tV = side ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
  vec2 fuv = vec2(dot(lm, tU), dot(lm, tV));
  vec2 half_ = vec2(dot(vS, tU)*.5, side ? vS.y : dot(vS, tV)*.5);
  float ed = side ? min(half_.x - abs(fuv.x), min(fuv.y, half_.y - fuv.y)) : min(half_.x - abs(fuv.x), half_.y - abs(fuv.y));
  float edge = 1. - smoothstep(0., .025, ed);
  // rounded edges: the normal bends over a small bevel instead of a knife edge
  vec3 pc = lm - vec3(0., vS.y*.5, 0.), hs = vS*.5;
  float bw = min(.03, min(vS.x, min(vS.y, vS.z))*.2);
  vec3 bq = max(abs(pc) - (hs - bw), 0.)*sign(pc);
  vec3 nl = dot(bq, bq) > 1e-12 ? normalize(bq) : vLN;
  int m = int(vMat.x + .5);
  float ao = side ? mix(.45, 1., smoothstep(0., min(vS.y, 1.6), vW.y - vBase)) : 1.;
  float rough = .55, f0 = .04, sss = 0.;
  vec2 grad = vec2(0.); bool wuv = false; float pm = 0.;
  float px = max(length(fwidth(vW)), 1e-5);
  if(m == 0){
    alb *= .93 + .12*vn(fuv*4. + vSeed*17., px*4.);
    if(vMat.y > 0.){ rough = vMat.y; f0 = max(vMat.z, .04); }
  } else if(m == 1){
    // ground, concrete, brick (w=1), timber boards (w=2)
    bool top = vLN.y > .5;
    wuv = top;
    vec2 uv = top ? vW.xz : fuv + vSeed*37.;
    rough = .82;
    if(vMat.w > 1.5 && vMat.w < 2.5 && top){
      float pw = .14, row = floor(uv.y/pw), L = 1.2 + hh(row, 3.)*1.2;
      float xs = uv.x + hh(row, 1.)*L, seg = floor(xs/L), fy = fract(uv.y/pw), fx = fract(xs/L), tone = hh(row, seg);
      float grain = vn(vec2(uv.x*2., uv.y*60.) + tone*40., px*60.)*.6 + vn(vec2(uv.x*.7, uv.y*14.) + tone*9., px*14.)*.4;
      alb *= (.75 + .45*tone)*(.78 + .38*grain);
      alb *= mix(.4, 1., smoothstep(0., .003 + px, min(min(fy, 1. - fy)*pw, min(fx, 1. - fx)*L)));
      rough = .38 + .25*grain; f0 = .045;
      vec3 b = fbmd(uv*vec2(.8, 16.) + tone*7., px*16.); grad = vec2(.8, 16.)*b.yz*.0012;
    } else if(vMat.w > 2.5 && top){
      // polished concrete: trowel marks, soft stains, a satin finish that mirrors lights and racks
      vec3 b = fbmd(uv*.7, px*.7), b2 = fbmd(uv*9. + 3., px*9.);
      alb *= (.78 + .3*b.x)*(.92 + .12*b2.x)*(.85 + .3*fbm(uv*.06 + 2.));
      rough = .16 + .22*smoothstep(.3, .8, fbm(uv*.25 + 9.)); f0 = .04;
      grad = b.yz*.7*.006;
    } else if(vMat.w > .5 && vMat.w < 1.5 && side){
      // parallax: the mortar sits 1 cm back. March the view ray through the joints (8 steps); where it meets a brick
      // before the joint floor, that brick's side shows, so joints narrow and shade with the viewing angle
      float pk = 1. - smoothstep(.003, .012, px);
      vec3 tv = viewIn(tU, tV);
      vec2 dUV = tv.xy/max(tv.z, .2)*.012*pk, puv = uv;
      float dep = 0.;
      for(int i=0;i<8;i++){ float d = float(i)/7.; vec2 u2 = uv + dUV*d; if(brickM(u2, px).x*.98 <= d){ puv = u2; dep = d; break; } puv = u2; dep = d; }
      vec3 bm = brickM(puv, px); vec2 id = bm.yz;
      float mort = bm.x*(1. - smoothstep(.012, .04, px));
      alb = mix(alb*(.75 + .45*hh(id.x, id.y))*(.85 + .3*vn(puv*25., px*25.)), vec3(.1, .095, .09), mort);
      alb *= 1. - .35*dep*pk;
      rough = .9; ao *= 1. - .3*mort;
      vec3 b = fbmd(puv*30., px*30.); grad = b.yz*30.*.0005;
      // rounded brick edges and a slight tilt per brick
      vec2 bs = vec2(.23, .076), q = vec2(puv.x/bs.x + .5*mod(floor(puv.y/bs.y), 2.), puv.y/bs.y), f = fract(q), dm = min(f, 1. - f)*bs;
      grad += pk*(vec2(sign(.5 - f.x)*(1. - smoothstep(0., .009, dm.x)), sign(.5 - f.y)*(1. - smoothstep(0., .007, dm.y)))*1.2*(1. - mort) + (vec2(hh(id.x, id.y + 5.), hh(id.y, id.x + 3.)) - .5)*.04);
      alb *= mix(.72, 1., smoothstep(0., 1.4, fuv.y));
    } else {
      vec3 b = fbmd(uv*1.3, px*1.3), b2 = fbmd(uv*17. + 3., px*17.), b3 = fbmd(uv*95. + 7., px*95.);
      float blot = fbm(uv*.09 + 5.);
      alb *= (.68 + .45*b.x)*(.86 + .26*b2.x)*(.78 + .44*blot)*(.9 + .2*b3.x);
      // aggregate: stones a few mm across; on damp ground they poke through the film of water and catch the lamps
      grad = b.yz*1.3*.04 + b2.yz*17.*.0012 + b3.yz*95.*.00045;
      rough *= .85 + .3*b3.x;
      if(top){
        float cr = abs(vnoise(uv*.55 + 2.)*2. - 1.) + .3*vnoise(uv*7.);
        alb *= 1. - .45*(1. - smoothstep(.015, .05 + px*2., cr));
      } else {
        float st = vn(vec2(uv.x*5., uv.y*.35), px*5.);
        alb *= 1. - .25*smoothstep(.45, .85, st)*exp(-(vS.y - fuv.y)*.35);
        alb *= mix(.7, 1., smoothstep(0., 1.2, fuv.y));
      }
    }
    if(top && vMat.y > 0.){ vec2 gg = abs(fract(vW.xz / vMat.y) - .5); alb *= 1. - smoothstep(.485, .5, max(gg.x, gg.y)) * vMat.z; }
    if(top && uWet > 0.){
      // rain: damp everywhere, mirror-flat puddles in the low spots
      float pud = smoothstep(.52, .6, fbm(vW.xz*.11 + 3.1) + .1*uWet);
      float damp = uWet*.7;
      alb *= mix(1., .5, max(damp, pud));
      rough = mix(mix(rough, .3, damp), .02, pud);
      grad *= 1. - .9*max(pud, damp*.6);
      f0 = mix(f0, .025, pud);
      pm = (pud + (1. - pud)*damp*.4)*uPlOn;
    }
  } else if(m == 2){
    // facade: plaster, floor bands, sills, rain streaks, framed windows with lit or dark rooms behind
    emi = vec3(0.);
    rough = .85;
    if(side){
      float cw = vMat.w, ch = vMat.z;
      vec2 cell = vec2((fuv.x + 60.)/cw, fuv.y/ch), ci = floor(cell), cf = fract(cell);
      float fl = step(.99, ci.y)*step(fuv.y, vS.y - .4);
      vec2 lo = vec2(.2, .3), hi = vec2(.8, .84);
      float win = fl*step(lo.x, cf.x)*step(cf.x, hi.x)*step(lo.y, cf.y)*step(cf.y, hi.y);
      vec2 uv = fuv + vSeed*23.;
      vec3 b = fbmd(uv*2.2, px*2.2);
      alb *= (.8 + .3*b.x)*(.9 + .15*vn(uv*30., px*30.));
      grad = b.yz*2.2*.03;
      if(ci.y > .5 && cf.y < .045 && fuv.y < vS.y - .4){ alb *= .8; grad.y += .4*(1. - cf.y/.045) - .2; }
      float sill = fl*step(lo.x - .03, cf.x)*step(cf.x, hi.x + .03)*step(lo.y - .04, cf.y)*step(cf.y, lo.y);
      alb = mix(alb, vCol*1.3 + .03, sill);
      float s1 = (cf.x - lo.x)*cw/.1, s2 = (cf.x - hi.x)*cw/.1, sk = fl*step(cf.y, lo.y - .04)*(exp(-s1*s1) + exp(-s2*s2));
      alb *= 1. - .4*sk*smoothstep(.3, .75, vn(vec2(fuv.x*9., fuv.y*.6), px*9.))*smoothstep(0., lo.y, cf.y);
      alb *= mix(.7, 1., smoothstep(0., 1.5, fuv.y))*mix(1., .78, smoothstep(vS.y - .9, vS.y, fuv.y));
      if(win > .5){
        vec2 q = (cf - lo)/(hi - lo), wsz = (hi - lo)*vec2(cw, ch), qm = q*wsz;
        float fr = .06;
        float frame = 1. - step(fr, qm.x)*step(qm.x, wsz.x - fr)*step(fr, qm.y)*step(qm.y, wsz.y - fr);
        frame = max(frame, max(step(abs(qm.x - wsz.x*.5), .025), step(abs(qm.y - wsz.y*.72), .025)));
        float sdw = hh(ci.x + vSeed*31.7, ci.y + vLN.x*7. + vLN.z*3.);
        if(frame > .5){ alb = mix(vec3(.7), vec3(.07), step(.5, hh(vSeed, 4.))); rough = .4; grad = vec2(0.); }
        else {
          vec3 d = viewIn(tU, tV);
          float lit = step(sdw, vMat.y);
          vec3 lc = mix(vec3(1., .62, .32), vec3(.8, .88, 1.), step(.75, hh(sdw, 2.)));
          float tv = step(.85, hh(sdw, 5.));
          lc = mix(lc, vec3(.35, .5, 1.)*(.55 + .45*sin(uTime*9. + sdw*50.)*sin(uTime*3.1 + sdw*20.)), tv);
          vec3 ic = room(vec3(cf.x*cw, cf.y*ch, 0.), d, vec3(cw, ch, cw*1.4), sdw*97., lc*lit*1.3, 0.);
          float cov = max(0., hh(sdw, 11.)*1.2 - .35);
          if(q.y > 1. - cov){
            vec3 bc = mix(vec3(.75, .72, .66), vec3(.55, .4, .3), hh(sdw, 13.));
            float pat = hh(sdw, 12.) > .5 ? .75 + .25*step(.5, fract(qm.y*22.)) : .8 + .2*sin(qm.x*40.);
            ic = bc*pat*(lc*lit*.9 + uSkyCol*.5 + uGndCol);
          }
          float Fr = .04 + .96*pow(max(1. - abs(dot(g, normalize(uCam - vW))), 0.), 5.);
          emi = ic*vEmi*(1. - Fr);
          alb = vec3(.01); rough = .04; grad = vec2(0.); ao = 1.;
        }
      }
    } else { alb *= .5 + .45*vn(fuv*9., px*9.); rough = .95; }
  } else if(m == 3){
    // cardboard: kraft fibre, packing tape, shipping labels with barcodes
    rough = .88;
    vec2 uv = fuv + vSeed*13.;
    alb *= (.8 + .35*vSeed)*(.88 + .16*vn(uv*vec2(70., 9.), px*70.) + .06*vn(uv*6., px*6.));
    float tape = !side ? step(abs(fuv.x), vS.x*.07) : (abs(vLN.z) > .5 ? step(abs(lm.x), vS.x*.07)*step(vS.y - .07, lm.y) : 0.);
    alb = mix(alb, vec3(.6, .47, .3), tape*.75); rough = mix(rough, .32, tape);
    if(vLN.x > .5 && vSeed > .4){
      vec2 qq = vec2(lm.z + vS.z*.18, lm.y - vS.y*.6);
      if(abs(qq.x) < .065 && abs(qq.y) < .045){
        alb = vec3(.78, .78, .76); rough = .6;
        if(qq.y < -.008 && abs(qq.x) < .05) alb *= 1. - .92*step(.45, hh(floor(qq.x*500.), 1.));
        else if(qq.y > .005 && abs(fract(qq.y*70.) - .5) < .2 && qq.x < .04 - hh(floor(qq.y*70.), 2.)*.05) alb *= .3;
      }
    }
    alb *= 1. - edge*.3;
    vec3 b = fbmd(uv*5., px*5.); grad = b.yz*5.*.008;
  } else if(m == 4){
    emi = vec3(0.); rough = .45;
    if(vLN.z > .5){
      vec2 q = vec2(vL.x + .5, vL.y);
      if(vMat.y < .5){
        float ins = step(vMat.z, q.x) * step(q.x, 1. - vMat.z) * step(vMat.z, q.y) * step(q.y, 1. - vMat.z);
        float sg = .75 + .25*smoothstep(1., 0., q.y) + .08*sin(q.y*90.);
        alb = mix(alb, vec3(.01), ins);
        emi = vEmi * ins * sg;
        rough = mix(rough, .06, ins);
      } else {
        float strip = step(.12, q.x) * step(q.x, .2) * step(.08, q.y) * step(q.y, .92);
        emi = vEmi * strip;
      }
    }
  } else if(m == 5){
    // foliage: leaf clumps, darker deep inside, light shining through
    vec2 uv = fuv + vSeed*9.;
    vec3 b = fbmd(uv*7., px*7.);
    alb *= (.5 + .75*b.x)*(.8 + .35*vn(uv*26., px*26.));
    ao *= mix(.55, 1., clamp(lm.y/vS.y, 0., 1.));
    grad = b.yz*7.*.06; rough = .6; sss = .35;
  } else if(m == 6){
    // window glass with a room behind it; the box's emission is the room light (m: [6, depth, sill height, shop])
    bool face = (abs(vLN.x) > .5 && vS.x < .2) || (abs(vLN.z) > .5 && vS.z < .2);
    emi = vec3(0.); alb = vec3(.06); rough = .5;
    if(face){
      float fr = .045, X = fuv.x + half_.x;
      float frame = 1. - step(fr, X)*step(X, 2.*half_.x - fr)*step(fr, fuv.y)*step(fuv.y, half_.y - fr);
      if(frame < .5){
        float shop = vMat.w, extra = abs(shop - 1.) < .5 ? 0. : 1.2;
        vec3 Rm = vec3(2.*half_.x + extra, extra < .5 ? 3.3 : 2.7, max(vMat.y, 1.5));
        float isShop = extra < .5 ? 1. : 0.;
        vec3 lc = vEmi*(isShop > .5 ? 3. : .9);
        vec3 ic = room(vec3(X + extra*.5, fuv.y + vMat.z, 0.), viewIn(tU, tV), Rm, vSeed*97., lc, isShop);
        // net curtains (w=2): lit from behind they glow, and soften the view in
        float cur = step(1.5, shop)*step(.3, hh(vSeed, 21.));
        ic = mix(ic, lc*.5*vec3(1., .93, .82)*(.8 + .2*sin(X*38. + hh(vSeed, 22.)*6.)) + ic*.3, cur*.75);
        float Fr = .04 + .96*pow(max(1. - abs(dot(g, normalize(uCam - vW))), 0.), 5.);
        emi = ic*(1. - Fr);
        alb = vec3(.01); rough = .04; ao = 1.;
      }
    }
  } else if(m == 7){
    // receipt paper: fibres, a slight crumple, the gloss of thermal paper
    wuv = !side;
    vec2 uv = side ? fuv : vW.xz;
    alb *= .93 + .07*vn(uv*vec2(140., 40.), px*140.) + .04*vn(uv*9., px*9.);
    vec3 b = fbmd(uv*.9 + 3., px*.9); grad = b.yz*.9*.05;
    rough = .4; f0 = .045;
  }
  if(m != 3) alb *= 1. - edge*.08;
  vec3 n = toW(nl);
  n = wuv ? normalize(n - vec3(grad.x, 0., grad.y)) : normalize(n - toW(tU)*grad.x - toW(tV)*grad.y);
  float NoVr = max(dot(n, normalize(uCam - vW)), 0.);
  float Fv = f0 + (max(1. - rough, f0) - f0)*pow(max(1. - NoVr, 0.), 5.);
  gEnvMul = 1. - pm;
  vec3 col = shadeP(alb, vW, n, g, ao, rough, f0, sss) + emi;
  if(pm > 0.) col += textureLod(uPlanar, gl_FragCoord.xy/uRes + grad*.5, 0.).rgb*Fv*pm;
  o = vec4(fogF(col, vW), Fv*(1. - smoothstep(.04, .5, rough))*(1. - fogK(vW))*(1. - pm));
}`;
  const DEPTH_FS = `out vec4 o; void main(){ o = vec4(1.); }`;
  // linear view depth, for the ambient occlusion pass
  const Z_FS = `out vec4 o; void main(){ o = vec4(1./gl_FragCoord.w, 0., 0., 1.); }`;

  const TERRAIN_VS = (depth) => `
layout(location=0) in vec2 aQ;
uniform mat4 uVP; uniform vec2 uO, uS, uTilt; uniform float uAmp, uFreq, uOff;
${depth ? '' : 'out vec3 vW, vN;'}
float H(vec2 p){ vec2 q = p*uFreq;
  return uAmp*(.55*sin(q.x*.9+1.3)*cos(q.y*.7+.4) + .3*sin(q.x*1.9+q.y*1.3+2.1) + .15*sin(q.x*3.7-q.y*3.1+.7)) + uTilt.x*p.x + uTilt.y*p.y + uOff; }
void main(){
  vec2 p = uO + aQ*uS;
  vec3 w = vec3(p.x, H(p), p.y);
  ${depth ? '' : `float e = .5; vN = normalize(vec3(H(p - vec2(e, 0.)) - H(p + vec2(e, 0.)), 2.*e, H(p - vec2(0., e)) - H(p + vec2(0., e)))); vW = w;`}
  gl_Position = uVP * vec4(w, 1.);
}`;
  const TERRAIN_FS = `
${NOISE}${MEADOW}${LIGHT}
in vec3 vW, vN; out vec4 o;
uniform vec3 uColA, uColB; uniform float uCoast, uTime;
uniform vec4 uMeadow;   // x on, y..z distance over which the ground turns from thatch between blades to the grass canopy, w mask on
uniform vec2 uWindDir; uniform vec4 uMaskA; uniform sampler2D uMask;   // spray-spot mask (R) over area uMaskA (x0 z0 x1 z1)
void main(){
  vec3 g = normalize(vN);
  float px = max(length(fwidth(vW)), 1e-5);
  vec3 b = fbmd(vW.xz*.3, px*.3), b2 = fbmd(vW.xz*6. + 4., px*6.);
  float nz = b.x*.6 + vn(vW.xz*2.2, px*2.2)*.25 + vn(vW.xz*9., px*9.)*.15;
  vec3 alb = mix(uColA, uColB, smoothstep(.3, .75, nz));
  alb *= .8 + .4*vn(vW.xz*vec2(55., 70.), px*70.);
  alb = mix(alb, alb*vec3(1.35, 1.15, .7), smoothstep(.55, .75, fbm(vW.xz*.05 + 7.))*.6);
  alb *= mix(.8, 1., smoothstep(.7, 1., g.y));
  float rough = .85, sss = .15;
  if(uCoast > .5){
    // coast: beach and wet sand at the waterline, rock on steep ground, sandy seabed under the sea
    float y = vW.y + (b.x - .5)*.7;
    vec3 sandC = vec3(.42, .36, .26)*(.85 + .3*vn(vW.xz*3., px*3.));
    vec3 rockC = vec3(.13, .12, .11)*(.7 + .6*b2.x);
    alb = mix(alb, sandC, 1. - smoothstep(.7, 1.9, y));
    alb = mix(alb, rockC, 1. - smoothstep(.55, .8, g.y));
    float wet = 1. - smoothstep(-.05, .4, y);
    alb *= mix(1., .55, wet); rough = mix(rough, .3, wet); sss = mix(sss, 0., smoothstep(1.9, .7, y));
    if(y < -.15) alb = sandC*.75*exp(y*.07);
  }
  float mb = 1.;
  if(uMeadow.x > .5){
    // meadow: the ground stands in for the grass canopy (clumps, light-catching tips, dark pockets, streaks along the
    // wind, gusts, darker seen from above, a hot spot opposite the sun); right under the near blades it is thatch
    float dist = length(vW - uCam);
    vec2 wd = uWindDir, q = vec2(dot(vW.xz, wd), dot(vW.xz, vec2(-wd.y, wd.x)));
    vec3 mc = meadowCol(vW.xz, uColA, uColB), v = normalize(uCam - vW);
    float cv = max(dot(g, v), 0.);
    float mott = .5 + .4*vn(vW.xz*2.7, px*2.7) + .5*(vn(q*vec2(9., 34.), px*17.) - .5) + .3*(vn(vW.xz*11. + 5., px*6.) - .5) + .25*(vn(q*vec2(.8, 4.5), px*4.5) - .5);
    vec3 top = mc*mott*mix(1.1, .62, cv)*(1. + .3*gust(vW.xz, uTime, wd))*(1. + .3*pow(max(dot(v, uSunDir), 0.), 6.));
    // thatch: shaded roots, dead blades lying along the wind, a little soil
    float lit = vn(q*vec2(6., 45.), px*45.);
    vec3 th = mix(vec3(.035, .03, .018), mc*.22, .5 + .5*b2.x);
    th = mix(th, STRAW*.3, smoothstep(.6, .85, lit)*.5);
    float nearK = smoothstep(uMeadow.y, uMeadow.z, dist);
    alb = mix(th, top, nearK);
    sss = .35*nearK;
    if(uMeadow.w > .5){
      // spot-sprayed circles round the plantings: dead straw grass, bare soil in the middle
      float d = texture(uMask, (vW.xz - uMaskA.xy)/(uMaskA.zw - uMaskA.xy)).r;
      vec3 dead = mix(STRAW*(.6 + .5*mott), SOIL*(.8 + .4*b2.x), smoothstep(.8, 1., d));
      alb = mix(alb, dead, smoothstep(.15, .6, d));
    }
    rough = .8; mb = .4;
  }
  vec3 n = normalize(g - vec3(b.y*.3*.4 + b2.y*6.*.02, 0., b.z*.3*.4 + b2.z*6.*.02)*mb);
  o = vec4(fogF(shadeP(alb, vW, n, g, 1., rough, .03, sss), vW), 0.);
}`;
  const MESH_VS = (depth) => `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC;
uniform mat4 uVP;
${depth ? '' : 'out vec3 vW, vN, vC;'}
void main(){ ${depth ? '' : 'vW = aP; vN = aN; vC = aC;'} gl_Position = uVP*vec4(aP, 1.); }`;
  const MESH_FS = `
${NOISE}${LIGHT}
in vec3 vW, vN, vC; out vec4 o;
uniform float uRough, uDetail, uBump, uClip;
void main(){
  vec3 g = normalize(vN);
  float px = max(length(fwidth(vW)), 1e-5);
  vec3 b = fbmd(vW.xz*uDetail, px*uDetail), b2 = fbmd(vW.xz*uDetail*7.3 + 3., px*uDetail*7.3);
  if(vW.y < uClip) discard;
  vec3 alb = uDetail > 0. ? vC*(.8 + .3*b.x)*(.9 + .2*b2.x) : vC;   // detail 0: the vertex colours exactly
  vec3 n = normalize(g - vec3(b.y + b2.y*.4, 0., b.z + b2.z*.4)*uDetail*uBump);
  o = vec4(fogF(shadeP(alb, vW, n, g, 1., uRough, .03, 0.), vW), 0.);
}`;
  const POINT_VS = `
layout(location=0) in vec2 aQ; layout(location=1) in vec3 iPos; layout(location=2) in vec4 iCol; layout(location=3) in vec2 iT;
uniform mat4 uV, uP; uniform float uTime, uPx, uFade, uTw, uPulse, uPulseDir, uMinPx, uMir, uMirY, uMirK; uniform vec3 uDrift, uCamW;
out vec2 vQ; out vec3 vC; out float vA;
void main(){
  vec3 P = iPos + uDrift*uTime;
  float dm = 0.; bool hide = false;
  if(uMir > .5){
    // reflection in a wet ground plane: draw at the point where the mirrored ray meets the ground,
    // so buildings in front still hide it; stretched tall like light on a wet road
    vec3 mp = vec3(P.x, 2.*uMirY - P.y, P.z), dv = mp - uCamW;
    hide = dv.y > -1e-3;
    float k = (uMirY - uCamW.y)/min(dv.y, -1e-3);
    dm = length(dv); P = uCamW + dv*clamp(k, 0., 1.) + vec3(0., .01, 0.);
  }
  vec4 v = uV * vec4(P, 1.);
  float a = iT.x < 0. ? 1. : smoothstep(iT.x, iT.x + .7, uTime);
  float dist = max(-v.z, 1e-3);
  float px = iCol.a * uPx / (uMir > .5 ? dm : dist), pc = max(px, uMinPx);
  float tw = 1. + uTw * sin(uTime*2.7 + iT.y*91.7) * .5;
  float pu = 1. + uPulse * pow(.5 + .5*sin(iT.y*uPulseDir - uTime*3.), 14.) * 5.;
  vA = a * uFade * min(px*px/(pc*pc), 1.) * tw * pu * (uMir > .5 ? uMirK : 1.);
  vC = iCol.rgb; vQ = aQ;
  v.xy += aQ * pc * dist / uPx * (uMir > .5 ? vec2(.55, 3.4) : vec2(1.));
  gl_Position = (hide || a <= 0. || v.z > -.05) ? vec4(2., 2., 2., 1.) : uP * v;
}`;
  const POINT_FS = `
in vec2 vQ; in vec3 vC; in float vA; out vec4 o;
void main(){ float r = dot(vQ, vQ); if(r > 1.) discard; float e = 1. - r; float g = exp(-r*7.) + .06*e*e*e; o = vec4(vC * g * vA, 0.); }`;
  const BEAM_VS = `
layout(location=0) in vec2 aQ; layout(location=1) in vec3 iA; layout(location=2) in vec3 iB; layout(location=3) in vec2 iW; layout(location=4) in vec4 iC;
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime;
out vec2 vQ; out vec3 vC; out float vF;
void main(){
  vec3 P = mix(iA, iB, aQ.x);
  vec3 ax = normalize(iB - iA);
  vec3 vd = normalize(uCam - P);
  vec3 side = cross(ax, vd); float sl = length(side); side = sl > 1e-4 ? side / sl : vec3(1., 0., 0.);
  vec3 w = P + side * aQ.y * mix(iW.x, iW.y, aQ.x);
  vQ = aQ; vC = iC.rgb;
  vF = (iC.a < 0. ? 1. : smoothstep(iC.a, iC.a + 1., uTime)) * smoothstep(.0, .35, sl);
  gl_Position = uVP * vec4(w, 1.);
}`;
  const BEAM_FS = `
${NOISE}
in vec2 vQ; in vec3 vC; in float vF; out vec4 o; uniform float uFade, uTime;
void main(){
  float across = exp(-vQ.y*vQ.y*3.5);
  float along = smoothstep(0., .08, vQ.x) * pow(clamp(1. - vQ.x, 0., 1.), 1.6);
  float dust = .75 + .25*vnoise(vec2(vQ.x*14. - uTime*.3, vQ.y*3. + uTime*.2));
  o = vec4(vC * across * along * dust * vF * uFade, 0.);
}`;
  const TEXT_VS = `
layout(location=0) in vec2 aQ;
uniform mat4 uVP, uModel; out vec2 vUv; out vec3 vW;
void main(){ vUv = vec2(aQ.x, 1. - aQ.y); vec4 w = uModel * vec4(aQ.x - .5, aQ.y - .5, 0., 1.); vW = w.xyz; gl_Position = uVP * w; }`;
  const TEXT_FS = `
in vec2 vUv; in vec3 vW; out vec4 o;
uniform sampler2D uTex; uniform vec3 uColor, uCam, uFogCol; uniform float uOpacity, uReveal, uAdd, uFogDen, uFogH, uFog, uImg, uDev;
void main(){
  vec4 t = texture(uTex, vUv);
  float m = (1. - smoothstep(uReveal - .05, uReveal, vUv.x)) * uOpacity;
  float d = length(vW - uCam);
  float f = clamp((1. - exp(-d*uFogDen)) * exp(-max(vW.y, 0.)*uFogH), 0., 1.) * uFog;
  if(uImg > .5){
    // canvas and photo pixels are sRGB, premultiplied on upload: unpremultiply, convert to linear, premultiply again,
    // so a hex drawn on a canvas matches the same hex on a box (F.hex)
    vec3 lin = t.a > 1e-4 ? pow(clamp(t.rgb/t.a, 0., 1.), vec3(2.2))*t.a : vec3(0.);
    // picture: blank glowing card, a short flash, then the photo "develops"
    float dv = clamp(uDev, 0., 1.);
    vec3 c = mix(vec3(t.a)*.55, lin, smoothstep(.25, 1., dv)) * uColor;
    float fq = (dv - .3)*6.;
    c += vec3(t.a) * exp(-fq*fq) * 1.6;
    c = mix(c, uFogCol*t.a, f);
    o = vec4(c*m, t.a*m*(1. - uAdd));
  } else {
    float a = t.a * m;
    o = vec4(mix(uColor, uFogCol, f) * a, a * (1. - uAdd));
  }
}`;
  const FS_VS = `out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p*2. - 1., 0., 1.); }`;
  const SKY_FS = `
${NOISE}${ATMO}
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP; uniform vec3 uCam, uZen, uHor, uGnd, uSunDir, uSunCol, uCloudCol, uWater, uCity;
uniform vec2 uCityDir;
uniform float uStars, uClouds, uOcean, uTime, uSunSize, uCloudH, uGlow, uNight, uMoon, uSunL, uPx, uClOn;
uniform vec4 uAtm;
uniform sampler2D uSkyV, uTr, uCl;
vec3 skyCol(vec3 d){
  if(uAtm.x > .5){
    vec3 c = textureLod(uSkyV, svUV(d, uSunDir, uAtm.z), 0.).rgb*uAtm.y;
    // light pollution: a warm dome low over the town
    float az = dot(d.xz, d.xz) > 1e-6 ? dot(normalize(d.xz), uCityDir) : 0.;
    c += uCity*exp(-max(d.y, 0.)*7.)*(.55 + .45*az)*smoothstep(-.1, .02, d.y);
    return mix(c, uGnd, smoothstep(0., -.06, d.y)*(1. - uOcean));
  }
  float h = d.y;
  vec3 c = mix(uHor, uZen, pow(clamp(h, 0., 1.), .45));
  c = mix(c, uGnd, smoothstep(0., -.06, h));
  float sd = max(dot(d, uSunDir), 0.);
  c += uSunCol * (pow(sd, 5.)*.18 + pow(sd, 48.)*.5) * uGlow * smoothstep(-.15, .04, h);
  if(uSunSize > 0.) c += uSunCol * smoothstep(1. - uSunSize, 1. - uSunSize*.5, sd) * 6.;
  return c;
}
// stars on the faces of a cube round the camera: three layers from many faint to few bright, about a pixel wide
vec3 starField(vec3 d){
  vec3 a = abs(d); vec2 uv; float f;
  if(a.x >= a.y && a.x >= a.z){ uv = d.yz/a.x; f = d.x > 0. ? 1. : 2.; }
  else if(a.y >= a.z){ uv = d.xz/a.y; f = d.y > 0. ? 3. : 4.; }
  else { uv = d.xy/a.z; f = d.z > 0. ? 5. : 6.; }
  vec3 s = vec3(0.);
  for(int l=0;l<3;l++){
    float N = l == 0 ? 230. : l == 1 ? 95. : 32., thr = l == 0 ? .955 : l == 1 ? .95 : .955;
    vec2 g = (uv*.5 + .5)*N, id = floor(g);
    float h = h21(id + f*131.7 + float(l)*57.1);
    if(h > thr){
      vec2 sp = vec2(h21(id + f*17.3 + 3.1), h21(id + f*9.1 + 7.7))*.7 + .15;
      float r = length(g - id - sp)*2./N/max(uPx, 1e-5), m = (h - thr)/(1. - thr);
      float e = (l == 0 ? .06 : l == 1 ? .3 : 1.2)*(.25 + m*m*1.75);
      float tw = 1. + .4*sin(uTime*(2.5 + 8.*m) + h*300.)*smoothstep(.45, 0., d.y);
      vec3 col = mix(vec3(.72, .8, 1.), vec3(1., .82, .62), h21(id + f*3.3 + 11.));
      s += col*e*tw*exp(-r*r*1.4);
    }
  }
  // the Milky Way: a faint band with dust lanes
  vec3 gp = normalize(vec3(.35, .62, -.7)), e1 = normalize(cross(gp, vec3(0., 1., 0.))), e2 = cross(gp, e1);
  float b = dot(d, gp), u = atan(dot(d, e2), dot(d, e1)), band = exp(-b*b*26.);
  vec2 q = vec2(cos(u), sin(u))*3.5 + b*7.;
  float n = fbm(q*1.3 + 4.), lane = smoothstep(.45, .75, fbm(q*2.6 + 9.))*exp(-b*b*260.);
  s += vec3(.55, .62, .8)*band*(.35 + n)*(1. - .7*lane)*.05*smoothstep(.4, .9, uStars);
  return s;
}
float wav(vec2 p){
  float h = sin(dot(p, vec2(.98, .2))*.35 + uTime*.9)*.6;
  h += sin(dot(p, vec2(-.37, .93))*.6 + uTime*1.3)*.35;
  h += sin(dot(p, vec2(.66, -.75))*1.3 + uTime*1.9)*.15;
  h += (vnoise(p*1.7 + uTime*.4) - .5)*.3;
  return h;
}
void main(){
  vec4 p = uInvVP * vec4(vUv*2. - 1., 1., 1.);
  vec3 d = normalize(p.xyz/p.w - uCam);
  vec3 c = skyCol(d);
  if(uStars > 0.) c += starField(d)*uStars*smoothstep(-.02, .12, d.y);
  if(uAtm.x > .5){
    float cs = clamp(dot(d, uSunDir), -1., 1.), ang = acos(cs);
    if(uNight < .5){
      // the sun: limb darkened, seen through the whole air column
      float sr = .00465*max(uSunSize, 1.);
      if(ang < sr*1.5){
        float x = clamp(ang/sr, 0., 1.), mu = sqrt(max(1. - x*x, 0.));
        vec3 limb = 1. - vec3(.397, .503, .652)*(1. - mu), tv = textureLod(uTr, trUV(uAtm.z, d.y), 0.).rgb;
        c += min(uSunL*tv*limb*(1. - smoothstep(1. - uPx/sr, 1. + uPx/sr, ang/sr)), vec3(3e4));
      }
    } else {
      // the moon: maria, a soft glow in the haze
      float mr = .0045*max(uMoon, 1.);
      if(ang < mr*1.6){
        vec3 ax = normalize(cross(uSunDir, abs(uSunDir.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), ay = cross(ax, uSunDir);
        vec2 q = vec2(dot(d, ax), dot(d, ay))/mr;
        float r = length(q), disk = 1. - smoothstep(1. - uPx/mr*1.5, 1., r);
        float mare = smoothstep(.42, .68, fbm(q*1.9 + 3.)), alb = mix(1., .6, mare)*(.9 + .1*vnoise(q*16.));
        c += uSunL*alb*disk*(.8 + .2*sqrt(max(1. - r*r, 0.)));
      }
      c += uSunCol*exp(-ang/(mr*5.))*.8;
    }
  }
  if(uClOn > .5){ vec4 cl = textureLod(uCl, vUv, 0.); c = c*cl.a + cl.rgb; }
  else if(uClouds > 0. && d.y > .005){
    float t = (uCloudH - uCam.y) / d.y;
    vec2 q = (uCam.xz + d.xz*t) * .0022 + vec2(uTime*.006, uTime*.002);
    float n = fbm(q*3.);
    float cov = smoothstep(.62 - uClouds*.32, .95 - uClouds*.28, n);
    float fade = exp(-t*.00025) * smoothstep(.005, .12, d.y);
    vec3 cc = mix(uCloudCol*.55, uCloudCol*1.15, fbm(q*3. + .7)) + uSunCol*.12*pow(max(dot(d, uSunDir), 0.), 3.);
    c = mix(c, cc, cov*fade*.92);
  }
  if(uOcean > .5 && d.y < 0.){
    float t = uCam.y / -d.y;
    vec3 P = uCam + d*t;
    float e = .06, k = exp(-t*.006);
    float hx = (wav(P.xz + vec2(e, 0.)) - wav(P.xz - vec2(e, 0.))) / (2.*e);
    float hz = (wav(P.xz + vec2(0., e)) - wav(P.xz - vec2(0., e))) / (2.*e);
    vec3 n = normalize(vec3(-hx*k*.3, 1., -hz*k*.3));
    vec3 r = reflect(d, n); r.y = abs(r.y);
    float fr = .02 + .98*pow(max(1. - max(dot(-d, n), 0.), 0.), 5.);
    vec3 wc = mix(uWater, skyCol(r), fr);
    wc += uSunCol * pow(max(dot(r, uSunDir), 0.), 300.) * 4. * k;
    c = mix(wc, skyCol(normalize(vec3(d.x, .002, d.z))), 1. - exp(-t*.0012));
  }
  o = vec4(c, 0.);
}`;
  // transmittance to the top of the air (256x64): r and mu from the Bruneton mapping
  const TR_FS = `
${ATMO}
out vec4 o; uniform float uMie;
void main(){
  vec2 uv = (gl_FragCoord.xy - .5)/vec2(255., 63.);
  float H = sqrt(RT*RT - RG*RG), rho = H*uv.y, r = sqrt(rho*rho + RG*RG), dmin = RT - r, dmax = rho + H, d = dmin + uv.x*(dmax - dmin);
  float mu = d < 1e-4 ? 1. : clamp((H*H - rho*rho - d*d)/(2.*r*d), -1., 1.);
  vec3 P = vec3(0., r, 0.), D = vec3(sqrt(max(1. - mu*mu, 0.)), mu, 0.);
  float dt = max(sph(P, D, RT), 0.)/40.; vec3 od = vec3(0.);
  for(int i=0;i<40;i++) od += extAt(length(P + D*(float(i) + .5)*dt) - RG, uMie)*dt;
  o = vec4(exp(-od), 1.);
}`;
  // multiple scattering (32x32, Hillaire 2020): light scattered twice or more, as an isotropic term per height and sun angle
  const MS_FS = `
${ATMO}
out vec4 o; uniform sampler2D uTr; uniform float uMie;
void main(){
  vec2 uv = (gl_FragCoord.xy - .5)/31.;
  float muS = uv.x*2. - 1., h = max(uv.y, .002)*(RT - RG);
  vec3 P = vec3(0., RG + h, 0.), S = vec3(sqrt(max(1. - muS*muS, 0.)), muS, 0.), L2 = vec3(0.), FM = vec3(0.);
  for(int i=0;i<8;i++) for(int j=0;j<8;j++){
    float ct = 1. - 2.*(float(i) + .5)/8., st = sqrt(1. - ct*ct), ph = 6.2831853*(float(j) + .5)/8.;
    vec3 D = vec3(st*cos(ph), ct, st*sin(ph));
    float tG = sph(P, D, RG), tM = tG > 0. ? tG : max(sph(P, D, RT), 0.), dt = tM/20.;
    vec3 th = vec3(1.), L = vec3(0.), fm = vec3(0.);
    for(int k=0;k<20;k++){
      vec3 X = P + D*(float(k) + .5)*dt; float r = length(X), hh = r - RG;
      vec3 sc = B_RAY*exp(-hh/8.) + vec3(B_MIE*uMie*exp(-hh/1.2)), ex = extAt(hh, uMie), tr = exp(-ex*dt);
      vec3 Ts = sph(X, S, RG) > 0. ? vec3(0.) : texture(uTr, trUV(r, dot(X, S)/r)).rgb;
      vec3 ig = (1. - tr)/max(ex, vec3(1e-8));
      L += th*Ts*sc*(1./(4.*PI))*ig; fm += th*sc*ig;
      th *= tr;
    }
    if(tG > 0.){ vec3 X = P + D*tG; float r = length(X); L += th*texture(uTr, trUV(r, dot(X, S)/r)).rgb*max(dot(X/r, S), 0.)*.3/PI; }
    L2 += L; FM += fm;
  }
  L2 /= 64.; FM /= 64.;
  o = vec4(L2/max(1. - FM, vec3(1e-3)), 1.);
}`;
  // sky-view LUT (192x108): single + multiple scattering seen from the camera, for a sun of illuminance 1
  const SKYV_FS = `
${ATMO}
out vec4 o; uniform sampler2D uTr, uMs; uniform float uR, uMuS, uMie;
void main(){
  vec2 uv = (gl_FragCoord.xy - .5)/vec2(191., 107.);
  float vh = sqrt(max(uR*uR - RG*RG, 0.)), beta = acos(clamp(vh/uR, -1., 1.)), zh = PI - beta, vza;
  if(uv.y < .5){ float c = 1. - 2.*uv.y; vza = zh*(1. - c*c); } else { float c = uv.y*2. - 1.; vza = zh + beta*c*c; }
  float lvc = 1. - 2.*uv.x*uv.x, sv = sin(vza);
  vec3 D = vec3(sv*lvc, cos(vza), sv*sqrt(max(1. - lvc*lvc, 0.))), P = vec3(0., uR, 0.), S = vec3(sqrt(max(1. - uMuS*uMuS, 0.)), uMuS, 0.);
  float tG = sph(P, D, RG), tM = min(tG > 0. ? tG : sph(P, D, RT), 1500.);
  if(tM <= 0.){ o = vec4(0.); return; }
  float c = dot(D, S), pR = 3./(16.*PI)*(1. + c*c), g = .8, k = 1. + g*g - 2.*g*c, pM = (1. - g*g)/(4.*PI*k*sqrt(k));
  vec3 L = vec3(0.), th = vec3(1.); float t0 = 0.;
  for(int i=0;i<32;i++){
    float t1 = tM*pow((float(i) + 1.)/32., 2.), dt = t1 - t0, t = .5*(t0 + t1); t0 = t1;
    vec3 X = P + D*t; float r = length(X), h = r - RG, mu = dot(X, S)/r;
    vec3 sR = B_RAY*exp(-h/8.); float sM = B_MIE*uMie*exp(-h/1.2);
    vec3 ex = extAt(h, uMie), tr = exp(-ex*dt);
    vec3 Ts = sph(X, S, RG) > 0. ? vec3(0.) : texture(uTr, trUV(r, mu)).rgb;
    vec3 ms = texture(uMs, lutUV(vec2(mu*.5 + .5, h/(RT - RG)), vec2(32.))).rgb;
    vec3 Sx = Ts*(sR*pR + sM*pM) + ms*(sR + sM);
    L += th*(Sx - Sx*tr)/max(ex, vec3(1e-8));
    th *= tr;
  }
  o = vec4(L, 1.);
}`;
  // tileable cloud noise, written slice by slice into 3D textures (kind 0: 128^3 shape, kind 1: 32^3 detail) or a 2D
  // weather map (kind 2: coverage in r, variation in g)
  const NOISE3_FS = `
out vec4 o; uniform float uZ, uN; uniform int uKind;
vec3 hash33(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p)*43758.5453123); }
float worley(vec3 p, float per){
  vec3 id = floor(p), f = fract(p); float md = 9.;
  for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec3 g = vec3(float(i), float(j), float(k)), r = g + hash33(mod(id + g, per)) - f; md = min(md, dot(r, r));
  }
  return 1. - clamp(sqrt(md), 0., 1.);
}
float wfbm(vec3 p, float per){ return worley(p, per)*.625 + worley(p*2., per*2.)*.25 + worley(p*4., per*4.)*.125; }
float gr(vec3 i, vec3 f, vec3 o, float per){ return dot(hash33(mod(i + o, per))*2. - 1., f - o); }
float gnoise(vec3 p, float per){
  vec3 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6. - 15.) + 10.);
  float a = gr(i, f, vec3(0., 0., 0.), per), b = gr(i, f, vec3(1., 0., 0.), per), c = gr(i, f, vec3(0., 1., 0.), per), d = gr(i, f, vec3(1., 1., 0.), per);
  float e = gr(i, f, vec3(0., 0., 1.), per), g = gr(i, f, vec3(1., 0., 1.), per), h = gr(i, f, vec3(0., 1., 1.), per), k = gr(i, f, vec3(1., 1., 1.), per);
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}
float pfbm(vec3 p, float per){ float s = 0., a = .5; for(int k=0;k<5;k++){ s += a*gnoise(p, per); p *= 2.; per *= 2.; a *= .5; } return s; }
void main(){
  vec3 q = vec3(gl_FragCoord.xy, uZ + .5)/uN;
  if(uKind == 0){
    float pn = clamp(pfbm(q*4., 4.)*.75 + .5, 0., 1.), w4 = wfbm(q*4., 4.);
    o = vec4(w4 + pn*(1. - w4), w4, wfbm(q*8., 8.), wfbm(q*16., 16.));
  } else if(uKind == 1) {
    o = vec4(wfbm(q*2., 2.), wfbm(q*4., 4.), wfbm(q*8., 8.), 1.);
  } else {
    vec2 p = gl_FragCoord.xy/uN;
    float pn = clamp(pfbm(vec3(p*5., .5), 5.)*.8 + .5, 0., 1.), w = wfbm(vec3(p*6., .5), 6.);
    o = vec4(clamp((pn - .5)*1.7 + (w - .5)*.9 + .5, 0., 1.), clamp(pfbm(vec3(p*3., 2.5), 3.)*.8 + .5, 0., 1.), 0., 1.);
  }
}`;
  // volumetric clouds, half resolution: march the cloud layer (a spherical shell) with jittered steps, light from the sun
  // through a short cone of samples (multiple scattering by octaves, Wrenninge), sky and ground light as ambient
  const CLOUD_FS = `
${NOISE}${ATMO}
in vec2 vUv; out vec4 o;
uniform sampler2D uZ, uTr, uSkyV, uWx; uniform highp sampler3D uNa, uNb;
uniform mat4 uInvVP; uniform vec3 uCam, uCamK, uSunDir, uSunCol, uGndCol, uSkyCol, uCity;
uniform vec4 uCl, uCl2, uAtm; uniform vec2 uWind; uniform float uTime, uNoiseT, uSunE, uSteps, uHaze, uZOn;
float remap(float v, float a, float b, float c, float d){ return c + (v - a)*(d - c)/(b - a); }
float hgrad(float hf){ float cu = smoothstep(0., .12, hf)*smoothstep(1., .45, hf), st = smoothstep(0., .1, hf)*smoothstep(.5, .2, hf); return mix(st, cu, uCl2.w); }
// p: km (x, height, z), drifting with the wind
float dens(vec3 p, float hf, bool full){
  vec2 w = textureLod(uWx, p.xz/uCl2.z, 0.).rg;
  float cov = smoothstep(0., 1., (w.r + uCl.x - 1.)*2.5);
  if(cov <= 0. || hf < 0. || hf > 1.) return 0.;
  vec4 n = textureLod(uNa, p/uCl2.x, 0.);
  float fw = n.g*.625 + n.b*.25 + n.a*.125;
  float b = remap(n.r, fw - 1., 1., 0., 1.)*hgrad(clamp(hf + (w.g - .5)*.2, 0., 1.));
  b = clamp(remap(b, 1. - cov, 1., 0., 1.), 0., 1.)*cov;
  if(b <= 0. || !full) return b;
  vec3 dn = textureLod(uNb, p/uCl2.y, 0.).rgb;
  float hd = dn.r*.625 + dn.g*.25 + dn.b*.125;
  return clamp(remap(b, mix(hd, 1. - hd, clamp(hf*6., 0., 1.))*.35, 1., 0., 1.), 0., 1.);
}
float hg(float c, float g){ float k = 1. + g*g - 2.*g*c; return (1. - g*g)/(4.*PI*k*sqrt(k)); }
vec3 skyL(vec3 d){ return textureLod(uSkyV, svUV(d, uSunDir, uAtm.z), 0.).rgb*uAtm.y; }
void main(){
  // only where the sky shows (one texel of slack, so cloud edges meet the skyline)
  if(uZOn > .5){
    ivec2 ip = ivec2(gl_FragCoord.xy), sz = textureSize(uZ, 0) - 1;
    float z = max(texelFetch(uZ, ip, 0).r, max(max(texelFetch(uZ, clamp(ip + ivec2(1, 0), ivec2(0), sz), 0).r, texelFetch(uZ, clamp(ip - ivec2(1, 0), ivec2(0), sz), 0).r),
      max(texelFetch(uZ, clamp(ip + ivec2(0, 1), ivec2(0), sz), 0).r, texelFetch(uZ, clamp(ip - ivec2(0, 1), ivec2(0), sz), 0).r)));
    if(z < 5e4){ o = vec4(0., 0., 0., 1.); return; }
  }
  vec4 pp = uInvVP*vec4(vUv*2. - 1., 1., 1.);
  vec3 d = normalize(pp.xyz/pp.w - uCam);
  float tb = sph(uCamK, d, RG + uCl.y), tt = sph(uCamK, d, RG + uCl.z), tg = sph(uCamK, d, RG);
  if(d.y < -.03 || tb <= 0. || tt <= tb || (tg > 0. && tg < tb)){ o = vec4(0., 0., 0., 1.); return; }
  float t0 = tb, t1 = min(tt, tb + 60.), n = clamp(uSteps, 8., 96.), dt = (t1 - t0)/n, j = h21(gl_FragCoord.xy + uNoiseT*1.7);
  float cT = dot(d, uSunDir), T = 1.;
  vec3 L = vec3(0.), wo = vec3(uWind.x, 0., uWind.y)*uTime;
  vec3 aTop = (skyL(vec3(0., 1., 0.)) + skyL(normalize(vec3(d.x, .35, d.z))))*.5;
  vec3 aBot = uGndCol*.6 + .12*(uSunCol*max(uSunDir.y, 0.) + uSkyCol) + uCity*1.5;
  for(int i=0;i<96;i++){
    if(float(i) >= n || T < .01) break;
    float t = t0 + dt*(float(i) + j);
    vec3 X = uCamK + d*t; float r = length(X), hk = r - RG, hf = (hk - uCl.y)/(uCl.z - uCl.y);
    vec3 p = vec3(X.x, hk, X.z) + wo;
    float den = dens(p, hf, true);
    if(den > .003){
      float od = 0., sl = .05; vec3 q = p;
      for(int k=0;k<6;k++){ q += uSunDir*sl; od += dens(q, (q.y - uCl.y)/(uCl.z - uCl.y), false)*sl; sl *= 1.7; }
      od *= uCl.w;
      vec3 sun = uSunE*textureLod(uTr, trUV(r, dot(X, uSunDir)/r), 0.).rgb;
      // single scattering (forward and back lobes) plus the light that diffuses through the cloud, fading deep inside
      float ms = mix(hg(cT, .8), hg(cT, -.25), .25)*exp(-od) + .26*(exp(-od*.22) + .45*exp(-od*.05));
      vec3 S = (sun*ms + mix(aBot, aTop, clamp(hf, 0., 1.))*(.45 + .55*hf))*(den*uCl.w);
      float ex = max(den*uCl.w, 1e-4), tr = exp(-ex*dt);
      L += T*(S - S*tr)/ex;
      T *= tr;
    }
  }
  // distant clouds sink into the haze
  float fa = exp(-t0*uHaze);
  o = vec4(L*fa, 1. - (1. - T)*fa);
}`;
  const DOWN_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTx; uniform float uThr, uPre;
vec3 pre(vec3 c){ if(any(isnan(c)) || any(isinf(c))) c = vec3(0.); c = clamp(c, 0., 60.); if(uPre < .5) return c; float b = max(c.r, max(c.g, c.b)); float k = max(uThr*.5, 1e-3);
  float s = clamp(b - uThr + k, 0., 2.*k); s = s*s/(4.*k + 1e-4); return c * max(s, b - uThr) / max(b, 1e-4); }
void main(){
  vec3 c = pre(texture(uSrc, vUv).rgb)*4.;
  c += pre(texture(uSrc, vUv + uTx*vec2(-1., -1.)).rgb); c += pre(texture(uSrc, vUv + uTx*vec2(1., -1.)).rgb);
  c += pre(texture(uSrc, vUv + uTx*vec2(-1., 1.)).rgb); c += pre(texture(uSrc, vUv + uTx*vec2(1., 1.)).rgb);
  o = vec4(c/8., 1.);
}`;
  const UP_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc, uAdd; uniform vec2 uTx;
void main(){
  vec3 c = texture(uSrc, vUv + uTx*vec2(-2., 0.)).rgb + texture(uSrc, vUv + uTx*vec2(2., 0.)).rgb + texture(uSrc, vUv + uTx*vec2(0., -2.)).rgb + texture(uSrc, vUv + uTx*vec2(0., 2.)).rgb;
  c += (texture(uSrc, vUv + uTx*vec2(-1., 1.)).rgb + texture(uSrc, vUv + uTx*vec2(1., 1.)).rgb + texture(uSrc, vUv + uTx*vec2(-1., -1.)).rgb + texture(uSrc, vUv + uTx*vec2(1., -1.)).rgb)*2.;
  o = vec4(c/12. + texture(uAdd, vUv).rgb, 1.);
}`;
  const MIX_FS = `
${NOISE}
in vec2 vUv; out vec4 o; uniform sampler2D tA, tB; uniform float uP; uniform int uMode; uniform vec2 uRes; uniform vec3 uFlash;
void main(){
  vec2 uv = vUv; float p = uP; vec3 a = texture(tA, uv).rgb, b = texture(tB, uv).rgb, c;
  if(uMode == 1){
    float s = smoothstep(.4, .6, p), sw = sin(3.14159*clamp(p, 0., 1.)), w = sw*sw;
    c = mix(a, b, s) * (1. + w*1.6) + uFlash * w * 0.9;
  } else if(uMode == 2){
    float n = fbm(uv*vec2(uRes.x/uRes.y, 1.)*2.5)*.85 + (1. - uv.y)*.15;
    float e = p*1.3 - .15;
    float m = smoothstep(e - .08, e, n);
    c = mix(b, a, m);
    c += uFlash * smoothstep(.04, 0., abs(n - e + .04)) * .8 * (1. - abs(p*2. - 1.));
  } else if(uMode == 3){
    float l = log2(1. + dot(b, vec3(.3, .6, .1))*6.);
    float th = (1. - p)*3. - .5;
    float m = max(smoothstep(th, th + .6, l), smoothstep(.8, 1., p));
    c = mix(a*(1. - smoothstep(0., .55, p)), b, m);
  } else if(uMode == 4){
    c = p < .5 ? a*(1. - smoothstep(0., .5, p)) : b*smoothstep(.5, 1., p);
  } else if(uMode == 5){
    float e = 1. - pow(1. - smoothstep(0., 1., p), 3.);
    if(uv.y < e) c = texture(tB, vec2(uv.x, uv.y + 1. - e)).rgb;
    else c = a * (1. - .45*smoothstep(0., 1., p)) * (1. - .55*exp(-(uv.y - e)*45.));
  } else c = mix(a, b, smoothstep(0., 1., p));
  o = vec4(c, 1.);
}`;
  const COMP_FS = `
${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D tA, tBloom, tD0, tD1, tD2, tStreak, tRay, tEx, tLutA, tLutB; uniform vec2 uRes, uSunUV;
uniform float uExp, uBloom, uDof, uFocY, uFocW, uVig, uGrain, uFade, uCA, uTime, uSharp, uStreak, uRays, uKey, uAe, uLutK; uniform vec3 uTint;
// AgX (Troy Sobotka) with the polynomial sigmoid fit by Benjamin Wrensch and a light 'punchy' look; returns display-encoded
// colour. Bright saturated lights roll off to white instead of skewing hue.
vec3 agx(vec3 c){
  const mat3 I = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
  const mat3 O = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
  c = I*max(c, 0.);
  c = clamp((log2(max(c, vec3(1e-10))) + 12.47393)/16.500999, 0., 1.);
  vec3 x2 = c*c, x4 = x2*x2;
  c = 15.5*x4*x2 - 40.14*x4*c + 31.96*x4 - 6.868*x2*c + .4298*x2 + .1191*c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = pow(max(c, 0.), vec3(1.1));
  c = l + 1.12*(c - l);
  return clamp(O*c, 0., 1.);
}
// creative grade: a 32^3 LUT laid out as 32 slices of 32x32 across a 1024x32 texture
vec3 lut(sampler2D t, vec3 c){
  c = clamp(c, 0., 1.)*31.;
  float b = floor(c.b), f = c.b - b;
  vec2 uv = vec2((c.r + .5)/1024., (c.g + .5)/32.);
  return mix(texture(t, uv + vec2(b/32., 0.)).rgb, texture(t, uv + vec2(min(b + 1., 31.)/32., 0.)).rgb, f);
}
void main(){
  vec2 uv = vUv, d = uv - .5;
  vec3 c;
  if(uCA > 0.){ vec2 k = d*dot(d, d)*uCA*.02; c = vec3(texture(tA, uv - k).r, texture(tA, uv).g, texture(tA, uv + k).b); }
  else c = texture(tA, uv).rgb;
  if(any(isnan(c)) || any(isinf(c))) c = vec3(0.);
  // sharpen in a compressed range so bright lights get no dark rings
  vec3 bl = texture(tD0, uv).rgb, ct = c/(1. + c), bt = bl/(1. + bl);
  ct = clamp(ct + (ct - bt)*uSharp, 0., .995); c = ct/(1. - ct);
  float coc = uDof * smoothstep(uFocW*.5, uFocW*.5 + .3, abs(uv.y - uFocY));
  c = mix(c, texture(tD1, uv).rgb, smoothstep(0., .55, coc));
  c = mix(c, texture(tD2, uv).rgb, smoothstep(.55, 1., coc));
  c += texture(tBloom, uv).rgb * uBloom;
  c += texture(tStreak, uv).rgb * uStreak * vec3(.5, .72, 1.);
  if(uRays > 0.){
    vec2 st = (uSunUV - uv)/40., p = uv; vec3 acc = vec3(0.); float w = 1.;
    for(int i=0;i<40;i++){ p += st; acc += texture(tRay, p).rgb*w; w *= .955; }
    c += acc/40.*uRays;
  }
  // exposure: the scene's own setting, pulled part of the way (uAe) toward its key by the adapted meter
  float ev = clamp(log2(max(uKey, 1e-6)) - texture(tEx, vec2(.5)).r, -3., 3.)*uAe;
  c *= uExp*uTint*exp2(ev)*1.5;
  c = agx(c);
  c = mix(lut(tLutA, c), lut(tLutB, c), uLutK);
  float l = dot(c, vec3(.2126, .7152, .0722));
  c *= 1. - uVig*smoothstep(.35, 1.15, length(d*vec2(uRes.x/uRes.y, 1.)));
  c += (h21(gl_FragCoord.xy + fract(uTime*7.)*913.) - .5) * uGrain * (1. - abs(l - .5));
  c *= 1. - uFade;
  c += (h21(gl_FragCoord.xy*1.3 + fract(uTime)*71.) - .5)/255.;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;
  // the creative grade of one scene, baked into a 32^3 LUT (display-encoded in, display-encoded out)
  const GRADE_FS = `
out vec4 o;
uniform float uCon, uSat, uVib, uTone, uGHue, uGSat; uniform vec3 uLift, uSh, uHi;
vec3 hsv(vec3 c){ vec4 K = vec4(0., -1./3., 2./3., -1.), p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)), q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y)/(6.*d + 1e-10)), d/(q.x + 1e-10), q.x); }
vec3 rgbOf(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(1., 2./3., 1./3.))*6. - 3.); return c.z*mix(vec3(1.), clamp(p - 1., 0., 1.), c.y); }
void main(){
  vec2 px = floor(gl_FragCoord.xy);
  vec3 c = vec3(mod(px.x, 32.), px.y, floor(px.x/32.))/31.;
  // foliage greens lean a little warmer and calmer: real leaves read olive, not emerald
  vec3 h = hsv(c);
  float g = smoothstep(.13, .2, h.x)*(1. - smoothstep(.42, .5, h.x));
  h.x -= g*uGHue; h.y *= 1. - g*uGSat;
  c = rgbOf(h);
  // soft contrast: an S-curve pinned at 0 and 1 with slope uCon at the middle, so nothing clips
  c = .5 + (c - .5)*uCon/(1. + (uCon - 1.)*abs(2.*c - 1.));
  float l = dot(c, vec3(.2126, .7152, .0722)), s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, uSat*(1. + uVib*(1. - s)));
  // split tone: cool shadows, warm highlights
  c *= mix(vec3(1.), mix(uSh, uHi, smoothstep(.15, .85, l)), uTone);
  c += uLift*(1. - c);
  o = vec4(clamp(c, 0., 1.), 1.);
}`;
  // exposure meter: centre-weighted log-average luminance of the frame (from the 1/8 res copy)
  const METER_FS = `
out vec4 o; uniform sampler2D uSrc;
void main(){
  float s = 0., w = 0.;
  for(int j=0;j<18;j++) for(int i=0;i<32;i++){
    vec2 uv = (vec2(float(i), float(j)) + .5)/vec2(32., 18.), d = (uv - .5)*vec2(1.5, 2.);
    float k = exp(-dot(d, d)*2.2);
    vec3 c = textureLod(uSrc, uv, 0.).rgb;
    s += clamp(log2(max(dot(c, vec3(.2126, .7152, .0722)), 1e-5)), -14., 8.)*k; w += k;
  }
  o = vec4(s/w, 0., 0., 1.);
}`;
  const ADAPT_FS = `
out vec4 o; uniform sampler2D uMeter, uPrev; uniform float uK;
void main(){ o = vec4(mix(texture(uPrev, vec2(.5)).r, texture(uMeter, vec2(.5)).r, uK), 0., 0., 1.); }`;
  // screen-space ambient occlusion from linear depth (half resolution), then a depth-aware 4x4 blur
  const AO_FS = `
${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D uZ; uniform vec2 uRes, uTan; uniform float uR, uPx, uK, uRot; uniform vec3 uSunV, uCS;
vec3 VP(vec2 uv, float z){ return vec3((uv*2. - 1.)*uTan*z, -z); }
void main(){
  float z = texture(uZ, vUv).r;
  vec3 P = VP(vUv, z);
  vec3 n = normalize(cross(dFdx(P), dFdy(P)));
  float rad = min(uR*uPx/z, 70.);
  if(z > 5e4 || rad < 1.){ o = vec4(1.); return; }
  ivec2 ip = ivec2(gl_FragCoord.xy) & 3;
  // the 4x4 pattern turns a little every frame, so temporal AA averages more directions
  float ang = (float(ip.x*4 + ip.y) + .5 + uRot)/16.*6.2832, occ = 0.;
  for(int i=0;i<12;i++){
    float fi = (float(i) + .5)/12., a = ang + float(i)*2.39996;
    vec2 suv = vUv + vec2(cos(a), sin(a))*rad*fi/uRes;
    vec3 v = VP(suv, texture(uZ, suv).r) - P;
    float vl = max(length(v), 1e-4);
    occ += max(dot(n, v)/vl - .12, 0.)*(1. - smoothstep(uR*.5, uR, vl));
  }
  // contact shadow: a short march toward the sun through the depth buffer catches small casters the shadow map misses
  float cs = 1.;
  if(uCS.x > 0. && z < 60.){
    float len = uCS.y*(1. + z*.015), jj = fract(h21(gl_FragCoord.xy*.73) + uRot);
    vec3 q0 = P + n*(.004 + z*.0015);
    for(int i=1;i<=10;i++){
      vec3 s = q0 + uSunV*len*(float(i) - jj)/10.;
      if(s.z > -.05) break;
      vec2 su = s.xy/(-s.z)/uTan*.5 + .5;
      if(su.x < 0. || su.x > 1. || su.y < 0. || su.y > 1.) break;
      float dz = -s.z - texture(uZ, su).r;
      if(dz > .01 + z*.002 && dz < uCS.z*(1. + z*.05)){ cs = 0.; break; }
    }
    cs = mix(1., cs, uCS.x*smoothstep(60., 30., z));
  }
  o = vec4(clamp(1. - occ/12.*2.4*uK, 0., 1.), cs, 0., 1.);
}`;
  const AOB_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uAO, uZ; uniform vec2 uTx;
void main(){
  float z0 = texture(uZ, vUv).r, w = 0.; vec2 s = vec2(0.);
  for(int i=-1;i<3;i++) for(int j=-1;j<3;j++){
    vec2 uv = vUv + vec2(i, j)*uTx;
    float ww = exp(-abs(texture(uZ, uv).r - z0)/(z0*.03 + 1e-3));
    s += texture(uAO, uv).rg*ww; w += ww;
  }
  o = vec4(s/max(w, 1e-4), 0., 1.);
}`;
  // screen-space reflections: march the mirrored view ray through the half-res depth buffer
  const SSR_FS = `
${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D uCol, uZ; uniform mat4 uP; uniform vec2 uTan, uZRes; uniform float uK, uRot;
vec3 VP(vec2 uv){ float z = texture(uZ, uv).r; return vec3((uv*2. - 1.)*uTan*z, -z); }
vec2 toUV(vec3 q){ vec4 c = uP*vec4(q, 1.); return c.xy/c.w*.5 + .5; }
void main(){
  vec4 c = texture(uCol, vUv);
  float k = c.a*uK;
  vec3 P = VP(vUv); float z = -P.z;
  if(k < .01 || z > 5e4){ o = vec4(c.rgb, 1.); return; }
  vec2 tx = 1./uZRes;
  vec3 Pr = VP(vUv + vec2(tx.x, 0.)), Pl = VP(vUv - vec2(tx.x, 0.)), Pu = VP(vUv + vec2(0., tx.y)), Pd = VP(vUv - vec2(0., tx.y));
  vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
  vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
  vec3 n = normalize(cross(dx, dy));
  vec3 r = reflect(normalize(P), n);
  float st = z*.015 + .01;
  vec3 q = P + n*(.005 + z*.003) + r*st*h21(gl_FragCoord.xy + uRot*7.31);
  vec2 hit = vec2(-1.);
  for(int i=0;i<28;i++){
    q += r*st;
    vec2 su = toUV(q);
    if(su.x < 0. || su.x > 1. || su.y < 0. || su.y > 1. || q.z > -.01) break;
    float dq = -q.z - texture(uZ, su).r;
    if(dq > 0. && dq < st*1.6 + z*.01){
      vec3 a = q - r*st, b = q;
      for(int j=0;j<5;j++){ vec3 m = (a + b)*.5; if(-m.z - texture(uZ, toUV(m)).r > 0.) b = m; else a = m; }
      hit = toUV(b); break;
    }
    st *= 1.15;
  }
  vec3 rc = vec3(0.);
  if(hit.x >= 0.){ vec2 e = smoothstep(0., .1, hit)*smoothstep(1., .9, hit); rc = texture(uCol, hit).rgb*e.x*e.y; }
  o = vec4(c.rgb + rc*k, 1.);
}`;
  // long horizontal smear of the brightest lights (anamorphic lens streak)
  const STREAK_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTx; uniform float uStep;
void main(){
  vec3 c = texture(uSrc, vUv).rgb; float w = 1.;
  for(int i=1;i<=6;i++){ float k = exp(-float(i)*.45); vec2 d = vec2(uTx.x*float(i)*uStep, 0.); c += (texture(uSrc, vUv + d).rgb + texture(uSrc, vUv - d).rgb)*k; w += 2.*k; }
  o = vec4(c/w, 1.);
}`;
  // Volumetric light (half resolution): march the camera ray through the scene's medium up to the opaque depth, with
  // jittered steps (temporal AA averages them). Light: sun or moon through the shadow map, the point lights, spot lights.
  const VOL_FS = `
${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D uZ; uniform highp sampler2DArrayShadow uShadow;
uniform mat4 uInvVP, uLVP[3]; uniform vec4 uCasc; uniform vec3 uCam, uFwd, uSunDir, uSunCol, uAmb;
uniform vec4 uPL[8]; uniform vec3 uPC[8]; uniform int uNPL;
uniform vec4 uSpP[12], uSpD[12]; uniform vec3 uSpC[12]; uniform int uNSp;
uniform vec4 uVol;    // x density (1/m), y height falloff (1/m), z anisotropy g, w noise amount
uniform vec4 uVol2;   // x sun share, y max distance (m), z height where the falloff starts, w time
uniform float uShOn, uNoiseT, uShBias;
float hg(float c, float g){ float k = 1. + g*g - 2.*g*c; return (1. - g*g)/(12.566*k*sqrt(k)); }
void main(){
  float zl = texture(uZ, vUv).r;
  vec4 pp = uInvVP*vec4(vUv*2. - 1., 1., 1.);
  vec3 rd = normalize(pp.xyz/pp.w - uCam);
  float tMax = min(zl/max(dot(rd, uFwd), .05), uVol2.y), j = h21(gl_FragCoord.xy + uNoiseT*1.31);
  float cS = dot(rd, uSunDir), pS = hg(cS, uVol.z)*3.14159*uVol2.x, T = 1., t0 = 0.;
  vec3 L = vec3(0.), dr = vec3(.35, .05, .2)*uVol2.w;
  for(int i=0;i<40;i++){
    float t1 = tMax*pow((float(i) + 1.)/40., 1.5), t = mix(t0, t1, j), dt = t1 - t0; t0 = t1;
    vec3 p = uCam + rd*t;
    float den = uVol.x*exp(-max(p.y - uVol2.z, 0.)*uVol.y);
    if(uVol.w > 0.){ float n = vnoise(p.xz*.32 + dr.xz) *.6 + vnoise(p.xy*.27 - dr.xy*1.3 + 7.)*.4; den *= 1. - uVol.w + uVol.w*2.*n; }
    vec3 S = uAmb;
    if(uVol2.x > 0.){
      float vis = 1.;
      if(uShOn > .5){
        float vz = t*dot(rd, uFwd); int k = vz < uCasc.x || uCasc.w < 1.5 ? 0 : vz < uCasc.y || uCasc.w < 2.5 ? 1 : 2;
        vec4 l = uLVP[k]*vec4(p, 1.); vec3 c = l.xyz/l.w*.5 + .5;
        if(vz < uCasc[k] && c.x > 0. && c.x < 1. && c.y > 0. && c.y < 1. && c.z < 1.) vis = texture(uShadow, vec4(c.xy, float(k), c.z - uShBias));
      }
      S += uSunCol*pS*vis;
    }
    for(int k=0;k<8;k++){
      if(k >= uNPL) break;
      vec3 d = uPL[k].xyz - p; float L2 = max(dot(d, d), 1e-4), r = uPL[k].w, q = clamp(1. - L2/(r*r), 0., 1.);
      S += uPC[k]*(q*q/(1. + 9.*L2/(r*r)))*hg(dot(rd, d*inversesqrt(L2)), uVol.z)*3.14159;
    }
    float tr = exp(-den*dt);
    L += T*S*(1. - tr);
    T *= tr;
  }
  // spot lights: find where the ray is inside each cone and sample only that stretch, so thin beams stay sharp and clean
  float dAvg = uVol.x*exp(-max(uCam.y + rd.y*tMax*.5 - uVol2.z, 0.)*uVol.y);
  for(int k=0;k<12;k++){
    if(k >= uNSp) break;
    vec3 A = uSpP[k].xyz, D = uSpD[k].xyz, co = uCam - A; float c2 = uSpD[k].w*uSpD[k].w;
    float rdD = dot(rd, D), coD = dot(co, D), qa = rdD*rdD - c2, qb = 2.*(rdD*coD - c2*dot(rd, co)), qc = coD*coD - c2*dot(co, co);
    float ta = 0., tb = tMax, disc = qb*qb - 4.*qa*qc;
    bool inside = coD > 0. && qc > 0.;
    if(abs(qa) < 1e-6) continue;
    if(disc < 0.){ if(!inside) continue; }
    else {
      float sq = sqrt(disc), r1 = (-qb - sq)/(2.*qa), r2 = (-qb + sq)/(2.*qa), lo = min(r1, r2), hi = max(r1, r2);
      if(inside){ if(qa < 0.) tb = min(tb, hi > 0. ? (lo > 0. ? lo : hi) : tMax); else tb = min(tb, lo > 0. ? lo : tMax); }
      else if(qa < 0.){ ta = max(lo, 0.); tb = min(tb, hi); }
      else { ta = max(hi, 0.); }
    }
    tb = min(tb, ta + uSpP[k].w*1.5);
    if(tb <= ta) continue;
    vec3 acc = vec3(0.);
    for(int s=0;s<6;s++){
      float t = mix(ta, tb, (float(s) + j)/6.);
      vec3 d = uCam + rd*t - A; float L2 = max(dot(d, d), 1e-4), r = uSpP[k].w; vec3 l = d*inversesqrt(L2);
      if(dot(l, D) < uSpD[k].w) continue;
      float edge = smoothstep(uSpD[k].w, mix(uSpD[k].w, 1., .45), dot(l, D)), q = clamp(1. - L2/(r*r), 0., 1.);
      acc += uSpC[k]*edge*q*q/(1. + .08*L2)*hg(dot(rd, -l), uVol.z)*3.14159;
    }
    L += acc*(tb - ta)/6.*dAvg*exp(-dAvg*ta);
  }
  o = vec4(L, T);
}`;
  // put the half-res volume over the full-res frame, weighting the 4 nearest samples by depth so edges stay clean
  const VOLC_FS = `
in vec2 vUv; out vec4 o;
uniform sampler2D uCol, uVolT, uZ, uDepth; uniform vec2 uNF;
void main(){
  vec3 c = texture(uCol, vUv).rgb;
  float d = texture(uDepth, vUv).r*2. - 1., zl = d > .99999 ? 1e5 : 2.*uNF.x*uNF.y/(uNF.y + uNF.x - d*(uNF.y - uNF.x));
  ivec2 sz = textureSize(uZ, 0);
  vec2 hp = vUv*vec2(sz) - .5, f = fract(hp); ivec2 b = ivec2(floor(hp));
  vec4 acc = vec4(0.); float ws = 0.;
  for(int j=0;j<2;j++) for(int i=0;i<2;i++){
    ivec2 q = clamp(b + ivec2(i, j), ivec2(0), sz - 1);
    float zq = texelFetch(uZ, q, 0).r, w = (i == 0 ? 1. - f.x : f.x)*(j == 0 ? 1. - f.y : f.y) + 1e-4;
    w /= 1e-3 + abs(zq - zl)/max(zl, 1e-3);
    acc += texelFetch(uVolT, q, 0)*w; ws += w;
  }
  vec4 v = acc/ws;
  o = vec4(c*v.a + v.rgb, 1.);
}`;
  // project one probe's 6x32x32 cube (an atlas, face f at x = f*32) to L1 spherical harmonics of the light a diffuse
  // surface would get (irradiance / pi, the engine's diffuse convention): 12 numbers packed into 3 outputs
  const GI_FS = `
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; layout(location=2) out vec4 oC;
uniform sampler2D uCube; uniform int uN;   // uN = 32, passed in so the compiler keeps the loops as loops
const vec3 FF[6] = vec3[](vec3(1., 0., 0.), vec3(-1., 0., 0.), vec3(0., 1., 0.), vec3(0., -1., 0.), vec3(0., 0., 1.), vec3(0., 0., -1.));
const vec3 FU[6] = vec3[](vec3(0., 1., 0.), vec3(0., 1., 0.), vec3(0., 0., 1.), vec3(0., 0., -1.), vec3(0., 1., 0.), vec3(0., 1., 0.));
void main(){
  vec3 c0 = vec3(0.), cx = vec3(0.), cy = vec3(0.), cz = vec3(0.);
  for(int f=0;f<6;f++){
    vec3 F = FF[f], U = FU[f], Rt = cross(F, U);
    for(int j=0;j<uN;j++) for(int i=0;i<uN;i++){
      vec2 uv = (vec2(float(i), float(j)) + .5)/16. - 1.;
      vec3 d = F + Rt*uv.x + U*uv.y; float l2 = dot(d, d); d *= inversesqrt(l2);
      float dw = 4./(1024.*l2*sqrt(l2));
      vec3 L = texelFetch(uCube, ivec2(f*32 + i, j), 0).rgb;
      if(any(isnan(L)) || any(isinf(L))) L = vec3(0.);
      L = min(L, vec3(40.))*dw;
      c0 += L; cx += L*d.x; cy += L*d.y; cz += L*d.z;
    }
  }
  c0 *= .0795775; cx *= .1591549; cy *= .1591549; cz *= .1591549;
  oA = vec4(c0, cx.r); oB = vec4(cx.gb, cy.rg); oC = vec4(cy.b, cz);
}`;
  // Temporal AA: reproject last frame's result with the depth and the camera move, clip it to the colour range of the
  // current 3x3 neighbourhood (variance box in YCoCg, in a range-compressed space so bright lights don't flicker), blend.
  const TAA_FS = `
in vec2 vUv; out vec4 o;
uniform sampler2D uCur, uHist, uDepth;
uniform mat4 uReproj;
uniform vec2 uTx;
uniform float uValid;
vec3 tm(vec3 c){ return c/(1. + max(c.r, max(c.g, c.b))); }
vec3 itm(vec3 c){ return c/max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
vec3 ycc(vec3 c){ return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 rgb(vec3 c){ return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 cur(vec2 uv){ vec3 c = texture(uCur, uv).rgb; if(any(isnan(c)) || any(isinf(c))) c = vec3(0.); return ycc(tm(clamp(c, 0., 6e4))); }
// Catmull-Rom history in 5 bilinear taps: stays sharp while it is resampled every frame
vec3 hist(vec2 uv){
  vec2 sp = uv/uTx, tc = floor(sp - .5) + .5, f = sp - tc;
  vec2 w0 = f*(-.5 + f*(1. - .5*f)), w1 = 1. + f*f*(-2.5 + 1.5*f), w2 = f*(.5 + f*(2. - 1.5*f)), w3 = f*f*(-.5 + .5*f);
  vec2 w12 = w1 + w2, t0 = (tc - 1.)*uTx, t3 = (tc + 2.)*uTx, t12 = (tc + w2/w12)*uTx;
  vec3 r = texture(uHist, vec2(t12.x, t0.y)).rgb*(w12.x*w0.y) + texture(uHist, vec2(t0.x, t12.y)).rgb*(w0.x*w12.y)
    + texture(uHist, t12).rgb*(w12.x*w12.y) + texture(uHist, vec2(t3.x, t12.y)).rgb*(w3.x*w12.y) + texture(uHist, vec2(t12.x, t3.y)).rgb*(w12.x*w3.y);
  return r/(w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y);
}
void main(){
  // nearest depth in a 3x3 cross, so edges move with the foreground
  float d = texture(uDepth, vUv).r;
  d = min(d, min(texture(uDepth, vUv + vec2(uTx.x, 0.)).r, texture(uDepth, vUv - vec2(uTx.x, 0.)).r));
  d = min(d, min(texture(uDepth, vUv + vec2(0., uTx.y)).r, texture(uDepth, vUv - vec2(0., uTx.y)).r));
  vec4 pc = uReproj*vec4(vUv*2. - 1., d*2. - 1., 1.);
  vec2 pu = pc.xy/max(pc.w, 1e-6)*.5 + .5;
  vec3 c0 = cur(vUv), m1 = c0, m2 = c0*c0;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    if(i == 0 && j == 0) continue;
    vec3 c = cur(vUv + vec2(float(i), float(j))*uTx); m1 += c; m2 += c*c;
  }
  vec3 mu = m1/9., sg = sqrt(max(m2/9. - mu*mu, 0.)), mn = mu - sg*1.25, mx = mu + sg*1.25;
  mn = min(mn, c0); mx = max(mx, c0);
  bool miss = uValid < .5 || pc.w <= 0. || any(lessThan(pu, vec2(0.))) || any(greaterThan(pu, vec2(1.)));
  vec3 h = c0;
  if(!miss){
    h = hist(pu); if(any(isnan(h)) || any(isinf(h))) h = vec3(0.);
    h = ycc(tm(clamp(h, 0., 6e4)));
    vec3 ce = .5*(mx + mn), ex = .5*(mx - mn) + 1e-5, v = h - ce, a = abs(v/ex);
    float m = max(a.x, max(a.y, a.z));
    if(m > 1.) h = ce + v/m;
  }
  float vel = length((pu - vUv)/uTx);
  float k = miss ? 1. : mix(.07, .2, clamp(vel/24., 0., 1.));
  o = vec4(itm(rgb(mix(h, c0, k))), 1.);
}`;
  const P = {
    box: program(BOX_VS(false), BOX_FS), boxD: program(BOX_VS(true), DEPTH_FS),
    ter: program(TERRAIN_VS(false), TERRAIN_FS), terD: program(TERRAIN_VS(true), DEPTH_FS),
    pt: program(POINT_VS, POINT_FS), beam: program(BEAM_VS, BEAM_FS), text: program(TEXT_VS, TEXT_FS),
    sky: program(FS_VS, SKY_FS), down: program(FS_VS, DOWN_FS), up: program(FS_VS, UP_FS),
    mix: program(FS_VS, MIX_FS), comp: program(FS_VS, COMP_FS),
    boxZ: program(BOX_VS(true), Z_FS), terZ: program(TERRAIN_VS(true), Z_FS),
    mesh: program(MESH_VS(false), MESH_FS), meshD: program(MESH_VS(true), DEPTH_FS), meshZ: program(MESH_VS(true), Z_FS),
    ao: program(FS_VS, AO_FS), aob: program(FS_VS, AOB_FS), streak: program(FS_VS, STREAK_FS), ssr: program(FS_VS, SSR_FS),
    tr: program(FS_VS, TR_FS), ms: program(FS_VS, MS_FS), skyv: program(FS_VS, SKYV_FS),
    vol: program(FS_VS, VOL_FS), volc: program(FS_VS, VOLC_FS),
    taa: program(FS_VS, TAA_FS), grade: program(FS_VS, GRADE_FS), meter: program(FS_VS, METER_FS), adapt: program(FS_VS, ADAPT_FS),
  };

  /* ---------- geometry ---------- */
  const emptyVao = gl.createVertexArray();
  function buf(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; }
  function attr(loc, size, stride, off, div = 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, div); }

  const cubeData = (() => {
    const out = [];
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const n of faces) {
      const v = Math.abs(n[1]) > 0.5 ? [0, 0, -1] : [0, 1, 0];
      const u = V.cross(v, n);
      const c = (a, b) => [n[0] * 0.5 + u[0] * a * 0.5 + v[0] * b * 0.5, n[1] * 0.5 + u[1] * a * 0.5 + v[1] * b * 0.5 + 0.5, n[2] * 0.5 + u[2] * a * 0.5 + v[2] * b * 0.5];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) out.push(...c(a, b), ...n);
    }
    return new Float32Array(out);
  })();
  const cubeBuf = buf(cubeData);
  const quadBuf = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const quad01Buf = buf(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  const beamBuf = buf(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]));

  const BOX_STRIDE = 21;
  // item: {p:[x,y,z], s:[w,h,d], c:[r,g,b], e:[r,g,b,onTime], a:[t0,dur,rotY,mode], m:[id,a,b,c]}
  function packBoxes(list, arr) {
    list.forEach((b, i) => {
      const o = i * BOX_STRIDE, e = b.e || [0, 0, 0, -1], a = b.a || [0, 0, 0, 0], m = b.m || [0, 0, 0, 0];
      arr.set(b.p, o); arr.set(b.s, o + 3); arr.set(b.c || [0.5, 0.5, 0.5], o + 6);
      arr[o + 9] = e[0]; arr[o + 10] = e[1]; arr[o + 11] = e[2]; arr[o + 12] = e[3] === undefined ? -1 : e[3];
      arr[o + 13] = a[0]; arr[o + 14] = a[1]; arr[o + 15] = a[2] || 0; arr[o + 16] = a[3] || 0;
      arr[o + 17] = m[0]; arr[o + 18] = m[1] || 0; arr[o + 19] = m[2] || 0; arr[o + 20] = m[3] || 0;
    });
    return arr;
  }
  F.boxes = (list, dynamic) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuf); attr(0, 3, 24, 0); attr(1, 3, 24, 12);
    const arr = packBoxes(list, new Float32Array(Math.max(list.length, 1) * BOX_STRIDE));
    const ib = buf(arr, gl.ARRAY_BUFFER, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const S = BOX_STRIDE * 4;
    attr(2, 3, S, 0, 1); attr(3, 3, S, 12, 1); attr(4, 3, S, 24, 1); attr(5, 4, S, 36, 1); attr(6, 4, S, 52, 1); attr(7, 4, S, 68, 1);
    gl.bindVertexArray(null);
    return { vao, ib, arr, n: list.length };
  };
  F.updateBoxes = (mesh, list) => { packBoxes(list, mesh.arr); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.arr); };
  // item: {p, c:[r,g,b], s:size, t:t0, ph:phase}
  F.points = list => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); attr(0, 2, 8, 0);
    const arr = new Float32Array(Math.max(list.length, 1) * 9);
    list.forEach((q, i) => { const o = i * 9; arr.set(q.p, o); arr.set(q.c, o + 3); arr[o + 6] = q.s; arr[o + 7] = q.t === undefined ? -1 : q.t; arr[o + 8] = q.ph || 0; });
    buf(arr); attr(1, 3, 36, 0, 1); attr(2, 4, 36, 12, 1); attr(3, 2, 36, 28, 1);
    gl.bindVertexArray(null);
    return { vao, n: list.length };
  };
  // item: {a, b, w:[w0,w1], c:[r,g,b], t:t0}
  F.beams = list => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf); attr(0, 2, 8, 0);
    const arr = new Float32Array(Math.max(list.length, 1) * 12);
    list.forEach((q, i) => { const o = i * 12; arr.set(q.a, o); arr.set(q.b, o + 3); arr.set(q.w, o + 6); arr.set(q.c, o + 8); arr[o + 11] = q.t === undefined ? -1 : q.t; });
    buf(arr); attr(1, 3, 48, 0, 1); attr(2, 3, 48, 12, 1); attr(3, 2, 48, 24, 1); attr(4, 4, 48, 32, 1);
    gl.bindVertexArray(null);
    return { vao, n: list.length };
  };
  const textVao = (() => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad01Buf); attr(0, 2, 8, 0); gl.bindVertexArray(null); return v; })();
  const TN = 160;
  const terrain = (() => {
    const v = [], idx = [];
    for (let j = 0; j <= TN; j++) for (let i = 0; i <= TN; i++) v.push(i / TN, j / TN);
    for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) { const a = j * (TN + 1) + i, b = a + 1, c = a + TN + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(new Float32Array(v)); attr(0, 2, 8, 0);
    buf(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return { vao, n: idx.length };
  })();
  F.mesh = d => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(d.p); attr(0, 3, 12, 0); buf(d.n); attr(1, 3, 12, 0); buf(d.c); attr(2, 3, 12, 0);
    buf(d.idx, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return { vao, n: d.idx.length };
  };
  F.H = (x, z, o) => { const qx = x * o.freq, qz = z * o.freq; const t = o.tilt || [0, 0];
    return o.amp * (0.55 * Math.sin(qx * 0.9 + 1.3) * Math.cos(qz * 0.7 + 0.4) + 0.3 * Math.sin(qx * 1.9 + qz * 1.3 + 2.1) + 0.15 * Math.sin(qx * 3.7 - qz * 3.1 + 0.7)) + t[0] * x + t[1] * z + (o.off || 0); };

  // In-world text: white glyphs on a transparent canvas, tinted in the shader.
  F.textTex = (str, o = {}) => {
    const size = o.size || 128, fam = o.family || 'IBM Plex Sans Condensed', wt = o.weight || 600, style = o.italic ? 'italic ' : '';
    const font = `${style}${wt} ${size}px "${fam}"`;
    const lines = String(str).split('\n'), lh = size * (o.lineH || 1.12), pad = Math.ceil(size * 0.3);
    const c = document.createElement('canvas'), x = c.getContext('2d');
    x.font = font; if (o.letter) x.letterSpacing = o.letter + 'px';
    const w = Math.ceil(Math.max(...lines.map(l => x.measureText(l).width))) + pad * 2;
    c.width = w; c.height = Math.ceil(lh * lines.length + pad * 2);
    x.font = font; if (o.letter) x.letterSpacing = o.letter + 'px';
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = o.align || 'center';
    const ax = x.textAlign === 'left' ? pad : x.textAlign === 'right' ? w - pad : w / 2;
    lines.forEach((l, i) => x.fillText(l, ax, pad + lh * (i + 0.5)));
    return { ...F.canvasTex(c), ink: (lh * lines.length) / c.height };
  };
  // Any canvas or loaded image as a texture (premultiplied, mipmapped). Draw with R.image.
  F.canvasTex = c => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (ANISO) gl.texParameterf(gl.TEXTURE_2D, ANISO.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { tex, aspect: (c.width || c.naturalWidth) / (c.height || c.naturalHeight), ink: 1 };
  };
  // Decode a map of data URIs into Image elements (awaited before build()).
  F.loadImages = async map => {
    const out = {};
    await Promise.all(Object.entries(map || {}).map(async ([k, v]) => {
      if (typeof v === 'object') { out[k] = await F.loadImages(v); return; }
      const im = new Image(); im.src = v; await im.decode().catch(() => null); out[k] = im;
    }));
    return out;
  };

  /* ---------- sun shadow maps: up to 3 cascades in a depth texture array ---------- */
  const SH = 2048, NC = 3;
  const shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, SH, SH, NC);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shFb = Array.from({ length: NC }, (_, k) => {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, shTex, 0, k); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return fb;
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  // the same depth read raw (no compare, nearest) for the soft-shadow blocker search
  const shRaw = gl.createSampler();
  gl.samplerParameteri(shRaw, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.samplerParameteri(shRaw, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.samplerParameteri(shRaw, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  gl.samplerParameteri(shRaw, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(shRaw, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // spot shadows: up to 4 key point lights render a cone map each (env.shadowLights: [light index, dx, dy, dz, fov deg])
  const SSH = 1024, NS = 4;
  const spTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, spTex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, SSH, SSH, NS);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const spFb = Array.from({ length: NS }, (_, k) => {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, spTex, 0, k); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return fb;
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const SPS = { vp: new Float32Array(64), layer: new Float32Array(8).fill(-1) };
  // cascades: a fixed region (shadow.c, r) or up to 3 slices of the camera frustum (shadow.n, far, ext: caster reach toward
  // the sun, lam: log/linear split mix, soft: sun size factor), each a sphere snapped to whole texels so edges don't crawl
  const CS = { lvp: new Float32Array(48), split: [0, 0, 0, 1], texel: [1, 1, 1, 0.03], depth: [1, 1, 1], n: 0 };
  function fitCascades(e, cam, at, up, fov) {
    const s = e.shadow, d = R.sunDir, lup = Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0], out = [];
    if (s.c) out.push({ c: s.c, r: s.r, far: 1e9 });
    else {
      const n = Math.min(s.n || 3, NC), near = Math.max(e.near, 0.1), far = s.far || 120, lam = s.lam === undefined ? 0.75 : s.lam;
      const f = V.norm(V.sub(at, cam)), th = Math.tan(fov / 2), asp = W / H;
      let a = near;
      for (let i = 1; i <= n; i++) {
        const b = lam * near * Math.pow(far / near, i / n) + (1 - lam) * (near + ((far - near) * i) / n);
        const ra = Math.hypot(a * th * asp, a * th), rb = Math.hypot(b * th * asp, b * th);
        const z = Math.min(Math.max((b * b + rb * rb - a * a - ra * ra) / (2 * (b - a)), a), b);
        out.push({ c: V.add(cam, V.mul(f, z)), r: Math.sqrt(Math.max((b - z) ** 2 + rb * rb, (z - a) ** 2 + ra * ra)), far: b });
        a = b;
      }
    }
    const rot = M.look([0, 0, 0], V.mul(d, -1), lup), X = [rot[0], rot[4], rot[8]], Y = [rot[1], rot[5], rot[9]];
    out.forEach((q, k) => {
      const r = Math.ceil(q.r * 8) / 8, ext = s.ext || r, tx = (2 * r) / SH;
      const cx = V.dot(X, q.c), cy = V.dot(Y, q.c);
      const c = V.add(q.c, V.add(V.mul(X, Math.round(cx / tx) * tx - cx), V.mul(Y, Math.round(cy / tx) * tx - cy)));
      CS.lvp.set(M.mul(M.ortho(-r, r, -r, r, 0.1, 2 * r + ext), M.look(V.add(c, V.mul(d, r + ext)), c, lup)), k * 16);
      CS.split[k] = q.far; CS.texel[k] = tx; CS.depth[k] = 2 * r + ext - 0.1;
    });
    CS.n = out.length; CS.split[3] = out.length; CS.texel[3] = 0.0093 * (s.soft || 3);
  }

  /* ---------- physical sky and volumetric clouds ---------- */
  const SKYV = target(192, 108);   // sky-view LUT, redrawn for every scene render that uses the physical sky
  const atmLUT = new Map();        // haze (Mie density) -> transmittance and multiple-scattering LUTs
  function atmFor(mie) {
    let A = atmLUT.get(mie);
    if (!A) {
      A = { tr: target(256, 64), ms: target(32, 32) };
      quadPass(P.tr, A.tr, Pg => set(Pg, 'uMie', mie));
      quadPass(P.ms, A.ms, Pg => { bindTex(0, A.tr.tex, Pg, 'uTr'); set(Pg, 'uMie', mie); });
      atmLUT.set(mie, A);
    }
    return A;
  }
  // transmittance from height h (km) along a direction with vertical cosine mu (same air as the TR_FS pass)
  const RAYB = [5.802e-3, 13.558e-3, 33.1e-3], OZB = [0.65e-3, 1.881e-3, 0.085e-3];
  function airT(h, mu, mie) {
    const r = 6360 + h;
    if (mu < -Math.sqrt(Math.max(0, 1 - (6360 / r) ** 2))) return [0, 0, 0];
    const b = r * mu, t = -b + Math.sqrt(b * b - r * r + 6460 * 6460), n = 64, dt = t / n, od = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * dt, x = Math.sqrt(r * r + s * s + 2 * r * s * mu) - 6360;
      const dr = Math.exp(-x / 8), dm = 4.4e-3 * mie * Math.exp(-x / 1.2), dz = Math.max(0, 1 - Math.abs(x - 25) / 15);
      for (let k = 0; k < 3; k++) od[k] += (RAYB[k] * dr + dm + OZB[k] * dz) * dt;
    }
    return od.map(v => Math.exp(-v));
  }
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // cloud noise (128^3 shape, 32^3 detail, 512^2 weather), drawn once on the GPU
  let CN = null, PC = null;
  function cloudNoise() {
    if (CN) return CN;
    const PN = program(FS_VS, NOISE3_FS), fb = gl.createFramebuffer();
    PC = program(FS_VS, CLOUD_FS);
    gl.bindVertexArray(emptyVao);
    const make3 = (n, kind) => {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.texStorage3D(gl.TEXTURE_3D, Math.log2(n) + 1, gl.RGBA8, n, n, n);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, n, n); gl.useProgram(PN.p); set(PN, 'uN', n); set(PN, 'uKind', kind);
      for (let z = 0; z < n; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z); set(PN, 'uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindTexture(gl.TEXTURE_3D, tex); gl.generateMipmap(gl.TEXTURE_3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
      return tex;
    };
    const a = make3(128, 0), b = make3(32, 1);
    const w = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, w); gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, 512, 512);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, w, 0);
    gl.viewport(0, 0, 512, 512); gl.useProgram(PN.p); set(PN, 'uN', 512); set(PN, 'uKind', 2); set(PN, 'uZ', 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, w); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    return (CN = { a, b, w });
  }
  // build what the scenes will need up front, so nothing stalls mid-film
  F.prepare = scenes => {
    if (!HDR) return;
    for (const s of scenes) {
      const e = Object.assign({}, F.ENV, s.env);
      if (e.atmo) atmFor(e.mie);
      if (e.atmo && e.cloudCov > 0) cloudNoise();
    }
    const tg = performance.now();
    for (const s of scenes) if (s.env && s.env.gi) bakeGI(s);
    for (const s of scenes) if (s.env && s.env.refl) bakeRefl(s);
    F.giMs = performance.now() - tg;
  };

  /* ---------- environment ---------- */
  F.ENV = {
    sunDir: [0.4, 0.8, 0.3], sunCol: [1, 1, 1], sky: [0.25, 0.3, 0.4], gnd: [0.08, 0.07, 0.06],
    fog: [0.1, 0.12, 0.16], fogDen: 0.01, fogH: 0.04,
    zen: [0.05, 0.08, 0.2], hor: [0.2, 0.25, 0.35], gndSky: [0.05, 0.05, 0.06], sunSize: 0, glow: 1,
    stars: 0, clouds: 0, cloudCol: [0.3, 0.32, 0.38], cloudH: 600, ocean: 0, water: [0.004, 0.012, 0.02],
    shadow: null, shBias: 0.0008, lights: [],
    // contact shadows toward the sun (with shadow on): strength, march length and caster thickness in metres
    cs: 0.85, csLen: 0.25, csThick: 0.4,
    // key point lights with shadows: [index into lights, aim dx, dy, dz, cone fov in degrees], up to 4
    shadowLights: [],
    // planar reflection: height of a mirror plane (wet street, sea); null = off
    mirror: null,
    // ao: occlusion strength, aoR: its reach in metres; wet: rain on ground (m1 tops); envK: sky reflections
    ao: 1, aoR: 0.8, wet: 0, envK: 1, ssr: 1,
    exp: 1, bloom: 0.5, thr: 1.2, dof: 0, focY: 0.5, focW: 0.35, vig: 0.35, grain: 0.035, sat: 1, con: 1.06,
    tint: [1, 1, 1], lift: [0, 0, 0], fade: 0, ca: 0.45, near: 0.1, far: 3000,
    // sharp: detail, streak: lens streaks on bright lights, rays: sun shafts when the sun is in frame, tone: teal/orange grade
    sharp: 0.35, streak: 0.3, rays: 0.5, tone: 0.35,
    // auto exposure: key = the frame's log-average luminance it aims for, ae = how far it pulls (0 = fixed exposure)
    key: 0.1, ae: 0,
    // grade LUT: vib = vibrance, gHue/gSat = calm foliage greens (hue shift toward yellow, desaturate), sh/hi = split-tone tints
    vib: 0.12, gHue: 0.012, gSat: 0.12, sh: [0.93, 1, 1.07], hi: [1.06, 1, 0.92],
    // physical sky (atmo: 1): mie = haze, skyK = sky brightness, fogSky = share of the fog colour from the sky, alt = camera
    // height in km (default: from the camera), sunScale = sun size, night = the light is the moon, moon = its size, city = town glow
    atmo: 0, mie: 1, skyK: 1, fogSky: 0.75, sunScale: 1.6, night: 0, moon: 2.5, city: [0, 0, 0], cityDir: [0, -1],
    // volumetric clouds (cloudCov > 0): base and top in km, extinction per km, type 0 stratus to 1 cumulus, shape tile in km,
    // wind in km/s, cloudSh = strength of their shadows on the ground
    // volumetric light (volDen > 0, needs ao): density 1/m, volH = height falloff above volY, volG = anisotropy, volNoise = drifting
    // haze, volSun = sun or moon share, volAmb = ambient light in the haze, volPL = point-light share, volFar = reach in metres,
    // spots = cones lit only in the haze: [x, y, z, dx, dy, dz, cos of the half angle, range, r, g, b]
    volDen: 0, volH: 0, volY: 0, volG: 0.6, volNoise: 0.4, volSun: 1, volAmb: 0.3, volPL: 1, volFar: 80, spots: [],
    cloudCov: 0, cloudBase: 1.5, cloudTop: 3.4, cloudDen: 26, cloudType: 1, cloudTile: 12, cloudWind: [0.012, 0.004], cloudSteps: 56, cloudSh: 0.55,
  };
  const POST_KEYS = ['exp', 'bloom', 'thr', 'dof', 'focY', 'focW', 'vig', 'grain', 'fade', 'ca', 'sharp', 'streak', 'key', 'ae'];
  const POST_VEC = ['tint'];
  const GRADE_KEYS = ['con', 'sat', 'vib', 'tone', 'gHue', 'gSat'], GRADE_VEC = ['lift', 'sh', 'hi'];

  /* ---------- per-scene render context ---------- */
  const R = (F.R = { pass: 'main', t: 0, frame: 0 });
  function useLit(Pg) {
    gl.useProgram(Pg.p);
    if (Pg.frame === R.frame && Pg.pass === R.passId) return;
    Pg.frame = R.frame; Pg.pass = R.passId;
    const e = R.env;
    set(Pg, 'uVP', R.vp); set(Pg, 'uTime', R.t); set(Pg, 'uCam', R.cam);
    set(Pg, 'uSunDir', R.sunDir); set(Pg, 'uSunCol', e.sunCol); set(Pg, 'uSkyCol', e.sky); set(Pg, 'uGndCol', e.gnd);
    set(Pg, 'uFogCol', e.fog); set(Pg, 'uFogDen', e.fogDen); set(Pg, 'uFogH', e.fogH);
    set(Pg, 'uShadowOn', e.shadow ? 1 : 0); set(Pg, 'uShBias', e.shBias); set(Pg, 'uLVP', CS.lvp); set(Pg, 'uCasc', CS.split); set(Pg, 'uCascW', CS.texel);
    set(Pg, 'uCascD', [CS.depth[0], CS.depth[1], CS.depth[2], e.shadow && e.cs > 0 ? 1 : 0]); set(Pg, 'uCamF', R.camF || [0, 0, -1]);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex); set(Pg, 'uShadow', 7);
    gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex); gl.bindSampler(10, shRaw); set(Pg, 'uShadowZ', 10);
    gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D_ARRAY, spTex); set(Pg, 'uSpotSh', 11); set(Pg, 'uSLVP', SPS.vp); set(Pg, 'uPLS', SPS.layer);
    const G = R.gi; if (!giDummy) giDummy = tex3(1, 1, 1);
    [G ? G.a : giDummy, G ? G.b : giDummy, G ? G.c : giDummy].forEach((tx, k) => { gl.activeTexture(gl.TEXTURE12 + k); gl.bindTexture(gl.TEXTURE_3D, tx); set(Pg, ['uGIA', 'uGIB', 'uGIC'][k], 12 + k); });
    const Q = R.refl; if (!reflDummy) reflDummy = cubeTex(1);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, R.plOn && T.pl ? T.pl.tex : SKYV.tex); set(Pg, 'uPlanar', 5); set(Pg, 'uPlOn', R.plOn ? 1 : 0);
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_CUBE_MAP, Q ? Q.tex : reflDummy); set(Pg, 'uRefl', 15);
    set(Pg, 'uRP', Q ? [...Q.p, Q.k] : [0, 0, 0, 0]); set(Pg, 'uRBmin', Q && Q.min ? [...Q.min, 1] : [0, 0, 0, 0]); set(Pg, 'uRBmax', Q && Q.max ? [...Q.max, Q.mips] : [0, 0, 0, Q ? Q.mips : 0]);
    set(Pg, 'uGIMin', G ? [...G.min, G.k] : [0, 0, 0, 0]); set(Pg, 'uGISize', G ? [...G.size, 0] : [1, 1, 1, 0]); set(Pg, 'uGIN', G ? G.n : [1, 1, 1]);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, T.ao2 ? T.ao2.tex : null); set(Pg, 'uAO', 6);
    set(Pg, 'uAOk', R.aoOn ? 1 : 0); set(Pg, 'uRes', [W, H]); set(Pg, 'uZen', e.zen); set(Pg, 'uHor', e.hor);
    set(Pg, 'uEnvK', e.envK); set(Pg, 'uWet', e.wet); set(Pg, 'uNoiseT', R.noiseT || 0);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, SKYV.tex); set(Pg, 'uSkyV', 8);
    gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, CN ? CN.w : SKYV.tex); set(Pg, 'uWx', 9);
    set(Pg, 'uAtm', R.atm || [0, 0, 6360.02, 0]); set(Pg, 'uCSh', R.csh || [0, 0, 0, 0]); set(Pg, 'uCShO', R.cshO || [0, 0]);
    const L = e.lights.slice(0, 8), pl = new Float32Array(32), pc = new Float32Array(24);
    L.forEach((l, i) => { pl.set([l[0], l[1], l[2], l[3]], i * 4); pc.set([l[4], l[5], l[6]], i * 3); });
    set(Pg, 'uPL', pl); set(Pg, 'uPC', pc); set(Pg, 'uNPL', L.length);
  }
  R.boxes = (mesh, o) => {
    if (!mesh.n) return;
    const Pg = R.pass === 'shadow' ? P.boxD : R.pass === 'z' ? P.boxZ : P.box;
    if (R.pass !== 'main') { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); set(Pg, 'uTime', R.t); }
    else useLit(Pg);
    const tt = o && o.time !== undefined;
    if (tt) set(Pg, 'uTime', o.time);
    gl.bindVertexArray(mesh.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, mesh.n);
    if (tt) set(Pg, 'uTime', R.t);
  };
  R.terrain = o => {
    const Pg = R.pass === 'shadow' ? P.terD : R.pass === 'z' ? P.terZ : P.ter;
    if (R.pass !== 'main') { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); } else useLit(Pg);
    set(Pg, 'uO', o.o); set(Pg, 'uS', o.s); set(Pg, 'uAmp', o.amp); set(Pg, 'uFreq', o.freq); set(Pg, 'uTilt', o.tilt || [0, 0]); set(Pg, 'uOff', o.off || 0); set(Pg, 'uCoast', o.coast ? 1 : 0);
    set(Pg, 'uColA', o.colA || [0.1, 0.2, 0.05]); set(Pg, 'uColB', o.colB || [0.2, 0.3, 0.08]);
    // meadow: [near, far] distance where the ground turns from thatch between blades to the far grass top
    // mask: { tex, area } spray spots (foliage.js F.grass({ spots }) makes one)
    set(Pg, 'uMeadow', o.meadow ? [1, o.meadow[0], o.meadow[1], o.mask ? 1 : 0] : [0, 0, 0, 0]); set(Pg, 'uWindDir', o.windDir || [1, 0]); set(Pg, 'uTime', R.t);
    if (R.pass === 'main') { bindTex(0, o.mask ? o.mask.tex : SKYV.tex, Pg, 'uMask'); if (o.mask) set(Pg, 'uMaskA', o.mask.area); }
    gl.bindVertexArray(terrain.vao); gl.drawElements(gl.TRIANGLES, terrain.n, gl.UNSIGNED_SHORT, 0);
  };
  R.mesh = (m, o = {}) => {
    const Pg = R.pass === 'shadow' ? P.meshD : R.pass === 'z' ? P.meshZ : P.mesh;
    if (R.pass !== 'main') { gl.useProgram(Pg.p); set(Pg, 'uVP', R.vp); } else useLit(Pg);
    set(Pg, 'uRough', o.rough === undefined ? 0.8 : o.rough); set(Pg, 'uDetail', o.detail === undefined ? 1 : o.detail); set(Pg, 'uBump', o.bump === undefined ? 0.02 : o.bump); set(Pg, 'uClip', o.clip === undefined ? -1e9 : o.clip);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  };
  R.points = (mesh, o = {}) => {
    if (R.pass !== 'main' || !mesh.n) return;
    gl.useProgram(P.pt.p);
    set(P.pt, 'uV', R.view); set(P.pt, 'uP', R.proj); set(P.pt, 'uTime', o.time === undefined ? R.t : o.time); set(P.pt, 'uPx', R.pxScale);
    set(P.pt, 'uFade', o.fade === undefined ? 1 : o.fade); set(P.pt, 'uTw', o.twinkle || 0); set(P.pt, 'uPulse', o.pulse || 0);
    set(P.pt, 'uPulseDir', o.pulseDir || 40); set(P.pt, 'uMinPx', o.minPx || 1.25); set(P.pt, 'uDrift', o.drift || [0, 0, 0]);
    // o.mirror: ground height to reflect the points in (wet road); o.mirrorK: reflection strength
    set(P.pt, 'uMir', o.mirror === undefined ? 0 : 1); set(P.pt, 'uMirY', o.mirror || 0); set(P.pt, 'uMirK', o.mirrorK || 0.35); set(P.pt, 'uCamW', R.cam);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    gl.bindVertexArray(mesh.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, mesh.n);
    gl.depthMask(true); gl.disable(gl.BLEND);
  };
  R.beams = (mesh, o = {}) => {
    if (R.pass !== 'main' || !mesh.n) return;
    gl.useProgram(P.beam.p);
    set(P.beam, 'uVP', R.vp); set(P.beam, 'uCam', R.cam); set(P.beam, 'uTime', R.t); set(P.beam, 'uFade', o.fade === undefined ? 1 : o.fade);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    gl.bindVertexArray(mesh.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, mesh.n);
    gl.depthMask(true); gl.disable(gl.BLEND);
  };
  // o: {p, h (world height), ry, rx, color, opacity, reveal, add, fog}; R.image adds dev (0..1 develop)
  R.text = (tx, o, img) => {
    if (R.pass !== 'main') return;
    const op = o.opacity === undefined ? 1 : o.opacity; if (op <= 0.001) return;
    gl.useProgram(P.text.p);
    const h = o.h || 1;
    set(P.text, 'uVP', R.vp); set(P.text, 'uModel', M.model(o.p, o.ry || 0, o.rx || 0, h * tx.aspect, h));
    set(P.text, 'uColor', o.color || [1, 1, 1]); set(P.text, 'uOpacity', op); set(P.text, 'uReveal', o.reveal === undefined ? 1.1 : o.reveal);
    set(P.text, 'uAdd', o.add ? 1 : 0); set(P.text, 'uFog', o.fog === undefined ? 1 : o.fog);
    set(P.text, 'uImg', img ? 1 : 0); set(P.text, 'uDev', o.dev === undefined ? 1 : o.dev);
    set(P.text, 'uCam', R.cam); set(P.text, 'uFogCol', R.env.fog); set(P.text, 'uFogDen', R.env.fogDen); set(P.text, 'uFogH', R.env.fogH);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tx.tex); set(P.text, 'uTex', 0);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(textVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true); gl.disable(gl.BLEND);
  };
  R.image = (tx, o) => R.text(tx, o, true);
  // text height in world units such that cap glyphs are roughly `h` tall
  F.textH = (tx, h) => h / tx.ink;

  /* ---------- frame targets ---------- */
  let W = 0, H = 0, DW = 0, DH = 0, q = +qs.get('q') || 1, T = {};
  const fixedQ = qs.has('q');
  // temporal AA: Halton (2,3) jitter, and two history slots so both scenes of a transition keep their own history
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const JIT = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
  const slots = [0, 2].map(base => ({ base, k: 0, id: null, valid: false, used: 0, vp: null, t: 0 }));
  let jitN = 0, useN = 0;
  F.settle = TAA ? 24 : 2;   // frames to render for a converged still (contact sheets)
  function alloc() {
    for (const k in T) Array.isArray(T[k]) ? T[k].forEach(free) : free(T[k]);
    T = {};
    if (MSAA) T.ms = msTarget(W, H);
    if (TAA) { T.f = depthTarget(W, H); T.h = [0, 1, 2, 3].map(() => target(W, H)); slots.forEach(s => (s.valid = false)); }
    else { T.a = target(W, H, !MSAA); T.b = target(W, H, !MSAA); }
    T.m = target(W, H, false);
    let w = W, h = H;
    T.bd = []; T.bu = [];
    for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); T.bd.push(target(w, h)); if (i < 5) T.bu.push(target(w, h)); }
    T.d = [target(W >> 1, H >> 1), target(W >> 2, H >> 2), target(W >> 3, H >> 3)];
    T.st = [target(T.bd[1].w, T.bd[1].h), target(T.bd[1].w, T.bd[1].h)];
    const hw = Math.max(2, W >> 1), hh = Math.max(2, H >> 1);
    T.ao = target(hw, hh); T.ao2 = target(hw, hh); T.s = target(W, H);
    T.mt = target(1, 1); T.ex = [target(1, 1), target(1, 1)]; T.cl = HDR ? target(hw, hh) : null;
    if (TAA) { T.vol = target(hw, hh); T.v = target(W, H); T.pl = target(hw, hh, true); }
    if (HDR) {
      // linear depth (R32F, nearest) + depth buffer, for occlusion
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, hw, hh, 0, gl.RED, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, hw, hh);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      T.z = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? { tex, fb, rb, w: hw, h: hh } : null;
    }
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let dw = Math.round(innerWidth * dpr), dh = Math.round(innerHeight * dpr);
    const cap = Math.min(1, Math.sqrt((2560 * 1440) / (dw * dh))); dw = Math.round(dw * cap); dh = Math.round(dh * cap);
    const w = Math.max(64, Math.round(dw * q)), h = Math.max(64, Math.round(dh * q));
    if (dw !== DW || dh !== DH) { DW = canvas.width = dw; DH = canvas.height = dh; }
    if (w !== W || h !== H) { W = w; H = h; alloc(); }
  }
  // adaptive quality: steps of 0.125 between 0.5 and 1, never faster than every 3 s
  let ftAvg = 16, lastQ = 0;
  F.perf = (dtMs, now) => {
    if (fixedQ) return;
    ftAvg = ftAvg * 0.95 + dtMs * 0.05;
    if (now - lastQ < 3000) return;
    if (ftAvg > 21 && q > 0.5) { q = Math.max(0.5, q - 0.125); lastQ = now; }
    else if (ftAvg < 13 && q < 1) { q = Math.min(1, q + 0.125); lastQ = now; }
  };
  // whole-frame GPU time (EXT_disjoint_timer_query_webgl2); results arrive a few frames late
  let gpuMs = 0; const tq = [];
  const gpuBegin = () => { if (!TQ || tq.length > 6) return null; const qy = gl.createQuery(); gl.beginQuery(TQ.TIME_ELAPSED_EXT, qy); return qy; };
  const gpuEnd = qy => {
    if (qy) { gl.endQuery(TQ.TIME_ELAPSED_EXT); tq.push(qy); }
    while (tq.length && gl.getQueryParameter(tq[0], gl.QUERY_RESULT_AVAILABLE)) {
      const r = tq.shift();
      if (!gl.getParameter(TQ.GPU_DISJOINT_EXT)) gpuMs = gpuMs ? gpuMs * 0.9 + (gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6) * 0.1 : gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(r);
    }
  };
  F.stats = () => ({ W, H, q, ft: ftAvg.toFixed(1), hdr: HDR, aa: TAA ? 'taa' : 'msaa' + MSAA, gpu: gpuMs.toFixed(1) });

  function quadPass(Pg, dst, setup) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
    gl.viewport(0, 0, dst ? dst.w : DW, dst ? dst.h : DH);
    gl.useProgram(Pg.p); setup(Pg);
    gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function bindTex(unit, tex, Pg, name) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); set(Pg, name, unit); }

  function envOf(sc, t) {
    const e = Object.assign({}, F.ENV, sc.env);
    if (sc.envAt) sc.envAt(t, e);
    return e;
  }
  // sun cascades and the key lights' cone maps for a view
  function shadowPasses(sc, t, e, cam, at, up, fov) {
    R.lvp = null;
    if (e.shadow) {
      fitCascades(e, cam, at, up, fov);
      R.lvp = CS.lvp; R.pass = 'shadow'; R.passId = 0;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      for (let k = 0; k < CS.n; k++) {
        R.vp = CS.lvp.subarray(k * 16, k * 16 + 16);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shFb[k]); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT);
        sc.draw(t, R);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    SPS.layer.fill(-1);
    if (e.shadowLights && e.shadowLights.length) {
      R.pass = 'shadow'; R.passId = 0;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      e.shadowLights.slice(0, NS).forEach(([li, dx, dy, dz, fv], k) => {
        const L = e.lights[li]; if (!L) return;
        const p = [L[0], L[1], L[2]], d = V.norm([dx, dy, dz]), vp = M.mul(M.persp((fv * Math.PI) / 180, 1, 0.05, L[3]), M.look(p, V.add(p, d), Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]));
        SPS.vp.set(vp, k * 16); SPS.layer[li] = k; R.vp = vp;
        gl.bindFramebuffer(gl.FRAMEBUFFER, spFb[k]); gl.viewport(0, 0, SSH, SSH); gl.clear(gl.DEPTH_BUFFER_BIT);
        sc.draw(t, R);
      });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
  }
  // the physical sky as seen from height camY: LUTs and sky-view; sets R.atm and returns what the sky pass needs
  function skyPrep(e, camY) {
    R.atm = [0, 0, 6360.02, 0]; R.csh = [0, 0, 0, 0]; R.cshO = [0, 0];
    if (!HDR || !e.atmo) return null;
    const A = atmFor(e.mie), hk = e.alt !== undefined ? e.alt : 0.02 + Math.max(camY, 0) / 1000, rk = 6360 + hk;
    const E0 = lum(e.sunCol) / Math.max(lum(airT(hk, R.sunDir[1], e.mie)), 0.02);   // the scene's sun (or moon) above the air
    quadPass(P.skyv, SKYV, Pg => { bindTex(0, A.tr.tex, Pg, 'uTr'); bindTex(1, A.ms.tex, Pg, 'uMs'); set(Pg, 'uR', rk); set(Pg, 'uMuS', R.sunDir[1]); set(Pg, 'uMie', e.mie); });
    R.atm = [1, Math.PI * E0 * e.skyK, rk, e.fogSky];
    return { A, E0, rk, cl: false };
  }
  // the sky behind everything, into the bound target (h: its height in pixels, for star and sun edge sizes)
  function drawSky(e, cp, fov, skyU, h, t) {
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.sky.p);
    const S = P.sky;
    set(S, 'uInvVP', M.inv(R.vp)); set(S, 'uCam', cp); set(S, 'uZen', e.zen); set(S, 'uHor', e.hor); set(S, 'uGnd', e.gndSky);
    set(S, 'uSunDir', R.sunDir); set(S, 'uSunCol', e.sunCol); set(S, 'uSunSize', e.atmo ? e.sunScale : e.sunSize); set(S, 'uGlow', e.glow);
    set(S, 'uStars', e.stars); set(S, 'uClouds', e.clouds); set(S, 'uCloudCol', e.cloudCol); set(S, 'uCloudH', e.cloudH);
    set(S, 'uOcean', e.ocean); set(S, 'uWater', e.water); set(S, 'uTime', t);
    const cd = e.cityDir, cl = Math.hypot(cd[0], cd[1]) || 1;
    set(S, 'uAtm', R.atm); set(S, 'uNight', e.night); set(S, 'uMoon', e.moon); set(S, 'uCity', e.city); set(S, 'uCityDir', [cd[0] / cl, cd[1] / cl]);
    set(S, 'uPx', (2 * Math.tan(fov / 2)) / h); set(S, 'uClOn', skyU && skyU.cl ? 1 : 0);
    set(S, 'uSunL', skyU && !skyU.noSun ? Math.min(e.night ? (lum(e.sunCol) * Math.PI) / 6.36e-5 : (skyU.E0 * Math.PI) / 6.79e-5, 3e4) : 0);
    bindTex(0, SKYV.tex, S, 'uSkyV'); bindTex(1, skyU ? skyU.A.tr.tex : SKYV.tex, S, 'uTr'); bindTex(2, T.cl ? T.cl.tex : SKYV.tex, S, 'uCl');
    gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* ---------- diffuse GI: irradiance probes ----------
     env.gi = { min, max, n: [nx, ny, nz], t (scene time to bake at, default mid-scene), k (strength) }. Each probe renders the
     lit scene into a 32x32 cube, which is projected to L1 spherical harmonics; three 3D textures hold the coefficients so
     the hardware blends neighbouring probes. Lit shaders then take their ambient light (sky, ground, bounce) from them. */
  const giMap = new Map();
  let giCube = null, PGI = null, giDummy = null;
  const GI_F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], GI_U = [[0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, 1, 0]];
  function tex3(nx, ny, nz) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, nx, ny, nz);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
    return t;
  }
  function bakeGI(sc) {
    const g = sc.env.gi, t = g.t !== undefined ? g.t : sc.dur * 0.5, [nx, ny, nz] = g.n;
    if (!giCube) { giCube = target(192, 32, true); PGI = program(FS_VS, GI_FS); }
    const G = { a: tex3(nx, ny, nz), b: tex3(nx, ny, nz), c: tex3(nx, ny, nz), min: g.min, size: V.sub(g.max, g.min), n: g.n, k: g.k || 1 };
    const e = envOf(sc, t), ctr = V.lerp(g.min, g.max, 0.5), rad = V.len(G.size) * 0.5 + 2;
    R.t = t; R.env = e; R.sunDir = V.norm(e.sunDir); R.noiseT = 0; R.gi = null; R.frame++;
    // sun shadows fitted over the whole probe volume, then the key lights
    shadowPasses(sc, t, Object.assign({}, e, { shadow: e.shadow ? { c: ctr, r: rad, ext: rad } : null }), ctr, V.add(ctr, [0, 0, -1]), [0, 1, 0], 1);
    const skyU = skyPrep(e, ctr[1]);
    R.aoOn = false; R.camF = [0, 0, -1]; R.pxScale = 16;
    const proj = M.persp(Math.PI / 2, 1, 0.05, e.far), fb = gl.createFramebuffer();
    for (let iz = 0; iz < nz; iz++) for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const p = [0, 1, 2].map(k => g.min[k] + (G.size[k] * [ix, iy, iz][k]) / Math.max(g.n[k] - 1, 1));
      R.cam = p;
      gl.bindFramebuffer(gl.FRAMEBUFFER, giCube.fb); gl.enable(gl.SCISSOR_TEST);
      for (let f = 0; f < 6; f++) {
        R.view = M.look(p, V.add(p, GI_F[f]), GI_U[f]); R.proj = R.projU = proj; R.vp = R.vpU = M.mul(proj, R.view);
        R.pass = 'main'; R.passId = 1; R.frame++;
        gl.viewport(f * 32, 0, 32, 32); gl.scissor(f * 32, 0, 32, 32);
        gl.clearColor(0, 0, 0, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        drawSky(e, p, Math.PI / 2, skyU, 32, t);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
        sc.draw(t, R);
        gl.bindVertexArray(null);
      }
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      // project this probe's cube to spherical harmonics, written into its texel of the three 3D textures
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      [G.a, G.b, G.c].forEach((tx, k) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, tx, 0, iz));
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
      gl.viewport(ix, iy, 1, 1); gl.useProgram(PGI.p); bindTex(0, giCube.tex, PGI, 'uCube'); set(PGI, 'uN', 32);
      gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    giMap.set(sc.id, G);
  }
  F.bakeGI = bakeGI;
  /* ---------- reflection probes: env.refl = { p, min, max (optional box for parallax), t, k } ----------
     One 128px cube per scene, rendered lit (with its GI) at load; the mip chain stands in for rougher surfaces. */
  const reflMap = new Map();
  let reflDummy = null, reflDepth = null;
  const CUBE_F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], CUBE_U = [[0, -1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
  function cubeTex(n) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(n) + 1, HDR ? gl.RGBA16F : gl.RGBA8, n, n);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, w, gl.CLAMP_TO_EDGE);
    return t;
  }
  function bakeRefl(sc) {
    const g = sc.env.refl, t = g.t !== undefined ? g.t : sc.dur * 0.5, N = 128, p = g.p;
    const tex = cubeTex(N), fb = gl.createFramebuffer();
    if (!reflDepth) { reflDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, reflDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N); }
    const e = envOf(sc, t), box = g.min ? V.sub(g.max, g.min) : [40, 40, 40], ctr = g.min ? V.lerp(g.min, g.max, 0.5) : p;
    R.t = t; R.env = e; R.sunDir = V.norm(e.sunDir); R.noiseT = 0; R.gi = giMap.get(sc.id) || null; R.refl = null; R.frame++;
    shadowPasses(sc, t, Object.assign({}, e, { shadow: e.shadow ? { c: ctr, r: V.len(box) * 0.5 + 2, ext: V.len(box) * 0.5 } : null }), ctr, V.add(ctr, [0, 0, -1]), [0, 1, 0], 1);
    const skyU = skyPrep(e, p[1]);
    R.aoOn = false; R.camF = [0, 0, -1]; R.pxScale = N / 2; R.cam = p;
    const proj = M.persp(Math.PI / 2, 1, 0.05, e.far);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, reflDepth);
    for (let f = 0; f < 6; f++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, tex, 0);
      R.view = M.look(p, V.add(p, CUBE_F[f]), CUBE_U[f]); R.proj = R.projU = proj; R.vp = R.vpU = M.mul(proj, R.view);
      R.pass = 'main'; R.passId = 1; R.frame++;
      gl.viewport(0, 0, N, N); gl.clearColor(0, 0, 0, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawSky(e, p, Math.PI / 2, skyU, N, t);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      sc.draw(t, R);
      gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    reflMap.set(sc.id, { tex, p, min: g.min, max: g.max, k: g.k === undefined ? 1 : g.k, mips: Math.log2(N) });
  }
  function renderScene(sc, t, dst) {
    const e = envOf(sc, t); sc._env = e;
    const c = sc.cam(t);
    const up = c.up || [0, 1, 0];
    R.t = t; R.env = e; R.cam = c.p; R.frame++;
    R.sunDir = V.norm(e.sunDir); R.gi = giMap.get(sc.id) || null; R.refl = reflMap.get(sc.id) || null;
    const fov = (c.fov || 45) * Math.PI / 180;
    R.view = M.look(c.p, c.at, up); R.projU = M.persp(fov, W / H, e.near, e.far);
    // sub-pixel jitter (Halton 2,3) for temporal AA; noiseT turns the shadow, AO and SSR noise every frame
    R.proj = R.projU.slice();
    if (TAA) { const j = JIT[jitN % JIT.length]; R.proj[8] += (j[0] * 2) / W; R.proj[9] += (j[1] * 2) / H; }
    R.noiseT = TAA ? (jitN % 64) * 7.123 : 0;
    const rot = TAA ? (jitN * 0.618034) % 1 : 0;
    R.pxScale = H / (2 * Math.tan(fov / 2));
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    R.camF = V.norm(V.sub(c.at, c.p));
    shadowPasses(sc, t, e, c.p, c.at, up, fov);
    R.vp = M.mul(R.proj, R.view); R.vpU = M.mul(R.projU, R.view);
    // sun position on screen, for light shafts
    {
      const s = V.add(c.p, V.mul(R.sunDir, 1000)), m = R.vpU;
      const x = m[0] * s[0] + m[4] * s[1] + m[8] * s[2] + m[12], y = m[1] * s[0] + m[5] * s[1] + m[9] * s[2] + m[13], w = m[3] * s[0] + m[7] * s[1] + m[11] * s[2] + m[15];
      e.sunUV = w > 0 ? [x / w * 0.5 + 0.5, y / w * 0.5 + 0.5] : [0.5, 0.5];
      e.sunVis = w > 0 ? smooth(1.5, 0.9, Math.max(Math.abs(x / w), Math.abs(y / w))) * smooth(-0.05, 0.05, R.sunDir[1]) : 0;
    }
    // depth pre-pass at half resolution, then ambient occlusion
    R.aoOn = !!(T.z && e.ao > 0);
    if (R.aoOn) {
      R.pass = 'z'; R.passId = 2;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.z.fb); gl.viewport(0, 0, T.z.w, T.z.h);
      gl.clearColor(1e5, 0, 0, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      sc.draw(t, R);
      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);
      const th = Math.tan(fov / 2);
      quadPass(P.ao, T.ao, Pg => {
        bindTex(0, T.z.tex, Pg, 'uZ'); set(Pg, 'uRes', [T.z.w, T.z.h]); set(Pg, 'uTan', [th * W / H, th]);
        set(Pg, 'uR', e.aoR); set(Pg, 'uPx', T.z.h / (2 * th)); set(Pg, 'uK', e.ao); set(Pg, 'uRot', rot);
        const v = R.view, d = R.sunDir; set(Pg, 'uSunV', [v[0] * d[0] + v[4] * d[1] + v[8] * d[2], v[1] * d[0] + v[5] * d[1] + v[9] * d[2], v[2] * d[0] + v[6] * d[1] + v[10] * d[2]]);
        set(Pg, 'uCS', [e.shadow ? e.cs : 0, e.csLen, e.csThick]);
      });
      quadPass(P.aob, T.ao2, Pg => { bindTex(0, T.ao.tex, Pg, 'uAO'); bindTex(1, T.z.tex, Pg, 'uZ'); set(Pg, 'uTx', [1 / T.ao.w, 1 / T.ao.h]); });
    }
    // physical sky for this scene: the sky as seen from the camera, then the clouds over it
    const skyU = skyPrep(e, c.p[1]);
    if (skyU) {
      const A = skyU.A, E0 = skyU.E0, rk = skyU.rk;
      if (e.cloudCov > 0 && T.cl) {
        const N = cloudNoise(), wt = e.cloudTile * 5;
        quadPass(PC, T.cl, Pg => {
          bindTex(0, T.z ? T.z.tex : SKYV.tex, Pg, 'uZ'); bindTex(1, A.tr.tex, Pg, 'uTr'); bindTex(2, SKYV.tex, Pg, 'uSkyV'); bindTex(3, N.w, Pg, 'uWx');
          gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, N.a); set(Pg, 'uNa', 4);
          gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_3D, N.b); set(Pg, 'uNb', 5);
          set(Pg, 'uInvVP', M.inv(R.vp)); set(Pg, 'uCam', c.p); set(Pg, 'uCamK', [c.p[0] / 1000, rk, c.p[2] / 1000]);
          set(Pg, 'uSunDir', R.sunDir); set(Pg, 'uSunE', Math.PI * E0); set(Pg, 'uSunCol', e.sunCol); set(Pg, 'uGndCol', e.gnd); set(Pg, 'uSkyCol', e.sky); set(Pg, 'uCity', e.city);
          set(Pg, 'uCl', [e.cloudCov, e.cloudBase, e.cloudTop, e.cloudDen]); set(Pg, 'uCl2', [e.cloudTile, e.cloudTile / 12, wt, e.cloudType]);
          set(Pg, 'uWind', e.cloudWind); set(Pg, 'uTime', t); set(Pg, 'uNoiseT', R.noiseT); set(Pg, 'uSteps', e.cloudSteps);
          set(Pg, 'uAtm', R.atm); set(Pg, 'uHaze', 0.01 * e.mie + 0.004); set(Pg, 'uZOn', R.aoOn ? 1 : 0);
        });
        R.csh = [e.cloudSh, (e.cloudBase + e.cloudTop) * 500, 1 / (wt * 1000), e.cloudCov];
        R.cshO = [(e.cloudWind[0] * t) / wt, (e.cloudWind[1] * t) / wt];
        skyU.cl = true;
      }
    }
    // planar reflection: the scene mirrored in the plane y = e.mirror, half resolution, clipped at the plane (oblique near plane)
    R.plOn = 0;
    if (TAA && e.mirror !== null && e.mirror !== undefined && T.pl) {
      const h = e.mirror, view0 = R.view, proj0 = R.proj, vp0 = R.vp, cam0 = R.cam, px0 = R.pxScale, ao0 = R.aoOn;
      const vm = M.mul(view0, new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 2 * h, 0, 1])), iv = M.inv(vm), Cw = [0, 1, 0, -(h + 0.01)];
      const Cv = [0, 1, 2, 3].map(k => iv[k * 4] * Cw[0] + iv[k * 4 + 1] * Cw[1] + iv[k * 4 + 2] * Cw[2] + iv[k * 4 + 3] * Cw[3]);
      const Po = R.projU.slice(), q = [(Math.sign(Cv[0]) + Po[8]) / Po[0], (Math.sign(Cv[1]) + Po[9]) / Po[5], -1, (1 + Po[10]) / Po[14]];
      const dd = 2 / (Cv[0] * q[0] + Cv[1] * q[1] + Cv[2] * q[2] + Cv[3] * q[3]);
      Po[2] = Cv[0] * dd; Po[6] = Cv[1] * dd; Po[10] = Cv[2] * dd + 1; Po[14] = Cv[3] * dd;
      R.view = vm; R.cam = [c.p[0], 2 * h - c.p[1], c.p[2]]; R.pxScale = px0 / 2; R.aoOn = false; R.pass = 'main'; R.passId = 1; R.frame++; R.mirror = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.pl.fb); gl.viewport(0, 0, T.pl.w, T.pl.h);
      gl.clearColor(0, 0, 0, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      R.proj = R.projU; R.vp = M.mul(R.projU, vm);
      drawSky(e, R.cam, fov, skyU ? Object.assign({}, skyU, { cl: false, noSun: true }) : null, T.pl.h, t);
      R.proj = Po; R.vp = M.mul(Po, vm);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      sc.draw(t, R);
      gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      R.view = view0; R.proj = proj0; R.vp = vp0; R.cam = cam0; R.pxScale = px0; R.aoOn = ao0; R.frame++; R.mirror = false;
      R.plOn = 1;
    }
    // main pass
    R.pass = 'main'; R.passId = 1;
    const fb = MSAA ? T.ms.fb : TAA ? T.f.fb : dst.fb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawSky(e, c.p, fov, skyU, H, t);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    sc.draw(t, R);
    gl.bindVertexArray(null);
    let cur = TAA ? T.f : dst;
    if (MSAA) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    gl.disable(gl.DEPTH_TEST);
    // reflections, using the depth pre-pass
    if (R.aoOn && e.ssr > 0) {
      const th = Math.tan(fov / 2), from = cur;
      quadPass(P.ssr, T.s, Pg => {
        bindTex(0, from.tex, Pg, 'uCol'); bindTex(1, T.z.tex, Pg, 'uZ'); set(Pg, 'uP', R.proj);
        set(Pg, 'uTan', [th * W / H, th]); set(Pg, 'uZRes', [T.z.w, T.z.h]); set(Pg, 'uK', e.ssr); set(Pg, 'uRot', rot);
      });
      if (TAA) cur = T.s;
      else {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.s.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
    }
    // volumetric light in the scene's medium, over the frame
    if (TAA && R.aoOn && e.volDen > 0) {
      const fwd = V.norm(V.sub(c.at, c.p)), sp = (e.spots || []).slice(0, 12), L = e.lights.slice(0, 8);
      const spP = new Float32Array(48), spD = new Float32Array(48), spC = new Float32Array(36), pl = new Float32Array(32), pc = new Float32Array(24);
      sp.forEach((q, i) => { const d = V.norm([q[3], q[4], q[5]]); spP.set([q[0], q[1], q[2], q[7]], i * 4); spD.set([d[0], d[1], d[2], q[6]], i * 4); spC.set([q[8], q[9], q[10]], i * 3); });
      L.forEach((l, i) => { pl.set([l[0], l[1], l[2], l[3]], i * 4); pc.set([l[4] * e.volPL, l[5] * e.volPL, l[6] * e.volPL], i * 3); });
      quadPass(P.vol, T.vol, Pg => {
        bindTex(0, T.z.tex, Pg, 'uZ'); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex); set(Pg, 'uShadow', 1); set(Pg, 'uCasc', CS.split);
        set(Pg, 'uInvVP', M.inv(R.vp)); set(Pg, 'uLVP', CS.lvp); set(Pg, 'uCam', c.p); set(Pg, 'uFwd', fwd);
        set(Pg, 'uSunDir', R.sunDir); set(Pg, 'uSunCol', V.mul(e.sunCol, R.csh[0] > 0 ? 1 - R.csh[0] * 0.3 : 1)); set(Pg, 'uAmb', V.mul(V.add(e.sky, e.gnd), 0.5 * e.volAmb));
        set(Pg, 'uPL', pl); set(Pg, 'uPC', pc); set(Pg, 'uNPL', L.length); set(Pg, 'uSpP', spP); set(Pg, 'uSpD', spD); set(Pg, 'uSpC', spC); set(Pg, 'uNSp', sp.length);
        set(Pg, 'uVol', [e.volDen, e.volH, e.volG, e.volNoise]); set(Pg, 'uVol2', [e.volSun, e.volFar, e.volY, t]);
        set(Pg, 'uShOn', R.lvp ? 1 : 0); set(Pg, 'uNoiseT', R.noiseT); set(Pg, 'uShBias', 0.0015);
      });
      const from = cur;
      quadPass(P.volc, T.v, Pg => { bindTex(0, from.tex, Pg, 'uCol'); bindTex(1, T.vol.tex, Pg, 'uVolT'); bindTex(2, T.z.tex, Pg, 'uZ'); bindTex(3, T.f.dtex, Pg, 'uDepth'); set(Pg, 'uNF', [e.near, e.far]); });
      cur = T.v;
    }
    if (!TAA) return { e, out: dst };
    // temporal AA into this scene's history slot (a jump in scene time or a new slot starts it fresh)
    let s = slots.find(q => q.id === sc.id);
    if (!s) { s = slots[0].used <= slots[1].used ? slots[0] : slots[1]; s.id = sc.id; s.valid = false; }
    s.used = ++useN;
    if (Math.abs(t - s.t) > 0.5) s.valid = false;
    const hPrev = T.h[s.base + s.k], hNext = T.h[s.base + (s.k ^ 1)], from = cur;
    quadPass(P.taa, hNext, Pg => {
      bindTex(0, from.tex, Pg, 'uCur'); bindTex(1, hPrev.tex, Pg, 'uHist'); bindTex(2, T.f.dtex, Pg, 'uDepth');
      set(Pg, 'uReproj', s.valid ? M.mul(s.vp, M.inv(R.vpU)) : R.vpU); set(Pg, 'uTx', [1 / W, 1 / H]); set(Pg, 'uValid', s.valid ? 1 : 0);
    });
    s.k ^= 1; s.vp = R.vpU; s.t = t; s.valid = true;
    return { e, out: hNext };
  }
  const TRANS = { fade: 0, flash: 1, dissolve: 2, luma: 3, dip: 4, feed: 5 };

  // grade LUT per scene, rebuilt only when its grade settings change
  const luts = new Map();
  const capU = k => 'u' + k[0].toUpperCase() + k.slice(1);
  function lutFor(id, e) {
    const key = GRADE_KEYS.map(k => e[k]).concat(...GRADE_VEC.map(k => e[k])).join();
    let L = luts.get(id);
    if (!L) { L = { t: target(1024, 32), key: null }; luts.set(id, L); }
    if (L.key !== key) {
      L.key = key;
      quadPass(P.grade, L.t, Pg => { GRADE_KEYS.forEach(k => set(Pg, capU(k), e[k])); GRADE_VEC.forEach(k => set(Pg, capU(k), e[k])); });
    }
    return L.t;
  }
  // eye adaptation state: log2 luminance, eased toward the meter (instant when the clock does not move: stills, sheets)
  let exI = 0, lastClock = -1;
  // the frame's log-average luminance, in the same units as env.key (the adaptation target stores it as log2)
  F.meter = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, T.ex[exI].fb); const px = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); return Math.pow(2, px[0]); };

  // Render one output frame. A at tA, optionally blending into B at tB with progress p.
  F.render = (A, tA, B, tB, p, trans, clock) => {
    resize();
    const qy = gpuBegin();
    const ra = renderScene(A, tA, T.a);
    let e = ra.e, src = ra.out, lutB = null;
    const ea = e, lutA = lutFor(A.id, ea);
    if (B) {
      const rb = renderScene(B, tB, T.b), eb = rb.e;
      lutB = lutFor(B.id, eb);
      quadPass(P.mix, T.m, Pg => {
        bindTex(0, ra.out.tex, Pg, 'tA'); bindTex(1, rb.out.tex, Pg, 'tB');
        set(Pg, 'uP', p); set(Pg, 'uMode', TRANS[trans.mode] || 0); set(Pg, 'uRes', [W, H]); set(Pg, 'uFlash', trans.flash || [1, 0.8, 0.6]);
      });
      src = T.m;
      const s = smooth(0, 1, p), m = {};
      POST_KEYS.forEach(k => (m[k] = lerp(e[k], eb[k], s)));
      POST_VEC.forEach(k => (m[k] = V.lerp(e[k], eb[k], s)));
      m.lutK = s;
      e = m;
    }
    // tilt-shift blur chain
    let prev = src;
    T.d.forEach(d => { const s = prev; quadPass(P.down, d, Pg => { bindTex(0, s.tex, Pg, 'uSrc'); set(Pg, 'uTx', [1 / s.w, 1 / s.h]); set(Pg, 'uPre', 0); }); prev = d; });
    // exposure meter and adaptation
    quadPass(P.meter, T.mt, Pg => bindTex(0, T.d[2].tex, Pg, 'uSrc'));
    const dt = clock - lastClock; lastClock = clock;
    const k = dt > 0 && dt < 1 ? 1 - Math.exp(-dt * 1.6) : 1;
    quadPass(P.adapt, T.ex[exI ^ 1], Pg => { bindTex(0, T.mt.tex, Pg, 'uMeter'); bindTex(1, T.ex[exI].tex, Pg, 'uPrev'); set(Pg, 'uK', k); });
    exI ^= 1;
    // bloom chain
    prev = src;
    T.bd.forEach((d, i) => { const s = prev; quadPass(P.down, d, Pg => { bindTex(0, s.tex, Pg, 'uSrc'); set(Pg, 'uTx', [1 / s.w, 1 / s.h]); set(Pg, 'uPre', i === 0 ? 1 : 0); set(Pg, 'uThr', e.thr); }); prev = d; });
    let up = T.bd[5];
    for (let i = 4; i >= 0; i--) { const s = up, add = T.bd[i]; quadPass(P.up, T.bu[i], Pg => { bindTex(0, s.tex, Pg, 'uSrc'); bindTex(1, add.tex, Pg, 'uAdd'); set(Pg, 'uTx', [0.5 / s.w, 0.5 / s.h]); }); up = T.bu[i]; }
    // lens streaks: three widening horizontal smears of the quarter-res bright pass
    if (e.streak > 0) {
      let s = T.bd[1];
      [1, 5, 25].forEach((step, i) => { const from = s, to = T.st[i % 2]; quadPass(P.streak, to, Pg => { bindTex(0, from.tex, Pg, 'uSrc'); set(Pg, 'uTx', [1 / from.w, 1 / from.h]); set(Pg, 'uStep', step); }); s = to; });
    }
    quadPass(P.comp, null, Pg => {
      bindTex(0, src.tex, Pg, 'tA'); bindTex(1, T.bu[0].tex, Pg, 'tBloom'); bindTex(2, T.d[1].tex, Pg, 'tD1'); bindTex(3, T.d[2].tex, Pg, 'tD2');
      bindTex(4, T.d[0].tex, Pg, 'tD0'); bindTex(5, T.st[0].tex, Pg, 'tStreak'); bindTex(6, T.bd[1].tex, Pg, 'tRay');
      bindTex(7, T.ex[exI].tex, Pg, 'tEx'); bindTex(8, lutA.tex, Pg, 'tLutA'); bindTex(9, (lutB || lutA).tex, Pg, 'tLutB'); set(Pg, 'uLutK', B ? e.lutK : 0);
      set(Pg, 'uSharp', e.sharp); set(Pg, 'uStreak', e.streak > 0 ? e.streak : 0); set(Pg, 'uKey', e.key); set(Pg, 'uAe', e.ae);
      set(Pg, 'uRays', (ea.rays || 0) * (ea.sunVis || 0) * (B ? 1 - p : 1)); set(Pg, 'uSunUV', ea.sunUV || [0.5, 0.5]);
      set(Pg, 'uRes', [DW, DH]); set(Pg, 'uExp', e.exp); set(Pg, 'uBloom', e.bloom * 0.12); set(Pg, 'uDof', e.dof); set(Pg, 'uFocY', e.focY); set(Pg, 'uFocW', e.focW);
      set(Pg, 'uVig', e.vig); set(Pg, 'uGrain', F.reduced ? 0 : e.grain); set(Pg, 'uFade', e.fade);
      set(Pg, 'uCA', e.ca); set(Pg, 'uTime', clock); set(Pg, 'uTint', e.tint);
    });
    jitN++;
    gpuEnd(qy);
  };
  F.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Extension API for the add-on modules (water, foliage, people, vehicles, props). See references/modules.md in the html-film skill.
  F.ext = {
    gl, HDR, ANISO, SAMPLES, TAA, program, set, useLit, buf, attr, NOISE, MEADOW, LIGHT, Z_FS, DEPTH_FS,
    depth: () => (T.z ? { tex: T.z.tex, w: T.z.w, h: T.z.h } : null),   // linear view depth of opaque geometry (R32F, nearest), valid during 'main'
    size: () => [W, H],                                                  // main render target size in pixels
    dbg: { SKYV, atmLUT },
  };
})();
