# Engine API

Everything a scene can use. Files in `src/`, loaded in this order by `index.html`: `assets.js` (optional, user photos), `engine.js` (globals `F` and `F.R`), the add-on modules `water.js`, `foliage.js`, `people.js`, `vehicles.js`, `props.js` (their API is in `references/modules.md`), `audio.js` (`A`), `world.js` (`W`), `map.js` (optional map add-on), `scenes.js` (defines `SCENES`), then `main.js` (fonts, images, `build()` of every scene, probe bakes, timeline, words, ledger, controls).

## Contents

1. Scene object
2. Timeline and transitions
3. Words (`say`)
4. Ledger (`print`)
5. Boxes and their materials
6. Terrain, meshes, points, beams, text, images, screens and sprites
7. Light and look (`env`)
8. Shadows, probes and reflections
9. Sky, clouds and volumetric light
10. Camera
11. Helpers and add-ons
12. Sound (`sound(S)`)
13. Controls, dev URL params, speed

## 1. Scene object

```js
{
  id: 'room',                 // short, unique; used by ?at=room:10 and ?sheet=room:5
  dur: 30,                    // seconds, including the overlap into the next scene
  trans: { mode: 'flash', dur: 2.4, flash: [1, .72, .42] },   // transition INTO this scene; null for the first scene
  build() {},                 // runs once after fonts and images load: make meshes, text and image textures here
  env: { ... },               // light and look, merged over F.ENV defaults (sections 7 to 9)
  envAt(t, e) {},             // optional: change e every frame (fades, moving lights, nearest lamps). `this` = the scene
  cam: F.track([...]),        // or cam(t) { return { p, at, fov, up } }
  draw(t, R) {},              // draw calls only (see below)
  say: [[t, 'text', 'kind pos', tEnd?], ...],
  print: [[t, 'LEFT', 'RIGHT'], ...],
  sound(S) {},                // music and effects in scene time
}
```

`t` is scene-local seconds from 0 to `dur`. Drive every animation from it so `?at=` and `?still` reproduce any frame exactly. Seed randomness with `F.rng(seed)`; never `Math.random()` in geometry (sound may use it).

`draw(t, R)` runs once per pass: up to 3 sun shadow cascades, up to 4 spot-shadow maps, the depth pre-pass, the planar mirror, the main pass, and at load the probe bakes. Keep it to draw calls with no side effects. `R.pass` (`'shadow'`, `'z'`, `'main'`) says which; the primitives handle it themselves.

At load, `F.prepare(SCENES)` bakes every scene's irradiance and reflection probes (`env.gi`, `env.refl`), about 0.5 to 1 s for a whole film.

## 2. Timeline and transitions

Scene N+1 starts `trans.dur` seconds before scene N ends, both render during the overlap, and the loop restarts after the last scene. Fade the first scene in (`envAt: e.fade = 1 - smooth(0, 3, t)`) and the last one out (`e.fade = smooth(dur - 4, dur - 0.2, t)`). A frame taken with `?at=` inside an overlap shows the transition: that is expected.

| mode | feel |
| --- | --- |
| `fade` | plain crossfade |
| `flash` | overexposed light bloom between scenes (window light, stage lights, sunrise). `flash` sets the colour, keep it below 1 |
| `dissolve` | soft noise-edged dissolve with a thin glowing edge (`flash` colour) |
| `luma` | old scene darkens, bright parts of the new scene appear first (lights switching on) |
| `dip` | dip to black (change of place or mood) |
| `feed` | new scene slides up from the bottom like paper feeding out of a printer |

Typical `trans.dur`: 1.6 to 2.6 s.

## 3. Words (`say`)

`[t, text, 'kind pos', tEnd]`. A line shows from `t` until the next line's `t` (or `tEnd`), and never later than 70% of the next transition before the scene ends. Letters animate in; lines blur out.

Kinds: `place` (small mono caps with an accent bar, a time or place), `line` (serif sentence), `big` (huge serif statement), `quote` (italic; attribution after `|`: `'“Quote.”|Name, role'`), `brand` (very large name), `logo` (shows the user's logo image `window.__IMG.logo` instead of the text, which goes to screen readers; needs `assets.js`).

Positions: `bl` bottom-left, `tl` top-left, `l` middle-left, `c` centre, `cb` centre lower (under a `c` line), `cl` and `cbl` the same but left of centre (when something bright sits right of centre). The ledger is bottom-right, so keep words left or centre.

Reading time: about 0.3 s per word plus 1.5 s. One idea per line, 12 words at most. Every line also goes to a screen-reader live region. The accent bar colour is `--acc` in `src/index.html`.

## 4. Ledger (`print`)

The narrator device: a strip of paper bottom-right that prints facts as the film goes. It starts empty each loop.

- `[t, 'LEFT', 'RIGHT']` a dotted-leader row, e.g. `['FLOOR AREA', '12 m²']`
- `[t, { head: ['LINE 1 (bold)', 'line 2', 'line 3'], logo: 'logoInk' }]` the header block (also slides the paper in); `logo` optionally names an image in `window.__IMG` printed above it. Use once, early.
- `[t, { total: ['LINE', 'LINE'], thanks: 'THANK YOU' }]` closing block: rule, big lines, barcode, thanks line
- `[t, { tear: 1 }]` paper tears off and flies away (end of film)

Each row plays a printer sound. Restyle `#receipt` in `src/index.html` to match the film's device (ticket stub, boarding pass, logbook page, lab notebook, scoreboard); the DOM stays the same. For software topics, `assets/addons/terminal-log.css` turns it into a terminal window (`$ command` head, `› LABEL ... VALUE` rows, a blinking cursor at the end); its header says how to add it.

## 5. Boxes and their materials

The main building block: instanced, shadowed boxes with rounded edges, procedural surfaces and appear-animations.

```js
const L = [];
W.push(L, [x, y, z], [w, h, d], colour, { e, a, m });   // or L.push({ p, s, c, e, a, m })
mesh = F.boxes(L);              // in build()
R.boxes(mesh);                  // in draw()
R.boxes(mesh, { time: 40 });    // draw as if at another time (everything already switched on)
```

- `p` is the centre of the **base**: the box spans y to y + h. A floor 0.1 thick with its top at 0 is `p: [0, -0.1, 0], s: [w, 0.1, d]`.
- `c` colour in linear light: `F.hex('#rrggbb')`. Dark materials are darker than they look in hex: asphalt `#2c2d32`.
- `e: [r, g, b, onTime]` emission; `onTime` -1 = always on, otherwise it switches on at that scene time (0.3 s ramp).
- `a: [t0, dur, rotY, mode]` appear-animation and rotation about Y (radians). Modes: 0 none, 1 grow up from the ground, 2 drop in from above, 3 scale in, 4 shrink away. A rotated, never-animated box: `a: [0, 0, ry, 0]`.
- `m: [id, p1, p2, p3]` material:

| id | material | parameters |
| --- | --- | --- |
| 0 | plain, with optional gloss | p1 roughness (0 = default 0.55), p2 f0 (0.04 plastic, 0.3 to 0.6 metal or glass-like) |
| 1 | ground: concrete and asphalt (tops get cracks, aggregate, stains; sides get rain streaks) | p1 seam grid in metres (0 none), p2 seam darkness, p3 variant: 1 brick walls (parallax mortar), 2 timber boards, 3 polished concrete floor |
| 2 | facade with windows; each window shows a room behind it (interior mapping, some lit, curtains, a TV flicker) | p1 share of lit windows, p2 storey height, p3 bay width; `e` rgb = room light brightness |
| 3 | cardboard carton: kraft fibre, tape, shipping labels with barcodes | |
| 4 | screen or LED on the local +z face | p1 0 = screen with inset border p2, 1 = vertical LED strip |
| 5 | foliage blocks (leafy noise, translucency) | |
| 6 | a window pane with a room or shop behind it (put it 0.03 in front of the wall) | p1 room depth, p2 sill height, p3 0 room, 1 shop with shelves of stock, 2 net curtains; `e` = the room light |
| 7 | receipt paper: fibres, crumple, thermal gloss | |

Wet ground: with `env.wet` > 0, material 1 tops get damp and mirror-flat puddles in the low spots; with `env.mirror` at their height they reflect the scene (section 8).

Dynamic meshes: `F.boxes(list, true)`, then each frame change `list[i].p` etc. and call `F.updateBoxes(mesh, list)` (keep to a few hundred boxes). Guard with `if (this._t !== t)` because `draw` runs several times per frame. Rough budget per scene: 15,000 boxes.

## 6. Terrain, meshes, points, beams, text, images, screens and sprites

**Terrain** (rolling ground, hills, coasts, meadows):

```js
R.terrain({ o: [x0, z0], s: [width, depth], amp, freq, tilt: [tx, tz], off, colA, colB, coast, meadow, mask, windDir });
y = F.H(x, z, { amp, freq, tilt, off });   // the same height in JS, to stand things on it
```

160 x 160 vertices over `s`; make it big enough that no edge shows on the horizon (480 x 460 m with a rising `tilt` closes a valley). `coast: 1` adds beach, wet sand at y 0, rock on steep ground and a sandy seabed (use with `water.js`). `meadow: [near, far]` turns it into the far field of a grass meadow (canopy mottling, tussocks, gust waves, thatch nearer than `far`); use it with `F.grass` from `foliage.js` and pass the grass handle's `mask` (spray spots) and the same `windDir`.

**Lit mesh** (any triangle mesh: a relief map, a sculpture):

```js
m = F.mesh({ p: Float32Array, n: Float32Array, c: Float32Array /* per-vertex linear colour */, idx: Uint32Array });
R.mesh(m, { rough: 0.8, detail: 1, bump: 0.02, clip: -1e9 /* discard below this y */ });
```

`detail` scales a world-space noise that varies the colour and, with `bump`, the normal (good for terrain and relief); `detail: 0` keeps the vertex colours exactly. Small round props (mugs, lamp shades, fruit) are easiest through the `W` mesh helpers (section 11).

**Points** (glowing dots: lamp glows, stars, city lights, sparks, tail lights):

```js
mesh = F.points([{ p: [x, y, z], c: rgb, s: worldSize, t: appearTime /* -1 always */, ph: phase }]);
R.points(mesh, { fade, twinkle, pulse, pulseDir, minPx, drift: [vx, vy, vz], time, mirror: groundY, mirrorK });
```

Additive, no depth write, main pass only. A point smaller than `minPx` pixels is drawn at `minPx` with its brightness scaled down, so far-away points get dim: give distant lights a bigger `s`. `pulse` sends bright pulses along `ph` (use path distance); `pulseDir` is the spatial frequency, negative to reverse. `drift` moves all points at a constant velocity (match a moving car with the same speed). `mirror: 0` draws them again as long reflections in a wet road at that height (draw once with and once without). Up to about 100,000 points per mesh.

**Beams** (soft light shafts drawn additively; for real lit haze prefer `env.spots`, section 9):

```js
mesh = F.beams([{ a: start, b: end, w: [w0, w1], c: rgb /* 0.05 to 0.3 */, t: appearTime }]);
R.beams(mesh, { fade });
```

**Text in the scene** (signs, floor numbers, whiteboards, shop signs):

```js
tx = F.textTex('Main Street', { family: 'IBM Plex Sans Condensed', weight: 700, size: 150, italic, letter, align, lineH });  // in build()
R.text(tx, { p: [x, y, z], h: F.textH(tx, inkHeight), ry, rx, color, opacity, reveal, add, fog });
```

The quad faces +z at `ry = 0`. Floor text: `rx: -Math.PI / 2` (reads correctly from the +z side). Wall facing -x: `ry: -Math.PI / 2`; facing +x: `ry: Math.PI / 2`; facing -z: `ry: Math.PI`. Lift it 0.004 off surfaces (0.035 off a sign box). A two-sided sign needs two quads, one per face. `reveal` 0 to 1.1 writes it on from left to right. `color` above 1 glows. Text is drawn in the main pass and in the wet-road mirror. Any font used here must be in the font list at the top of `main.js`.

**Images** (the user's photos and logo, from `assets.js`):

```js
const c = document.createElement('canvas'); c.width = 1024; c.height = 664;
c.getContext('2d').drawImage(F.img.photos['shop-front'], 0, 0, c.width, c.height);   // in build(); frame, crop or caption it here
tex = F.canvasTex(c);
R.image(tex, { p, ry, rx, h, color: [1, 1, 1], dev /* 0..1 the photo "develops" from a blank glowing card */ });
```

`F.img` holds the decoded images: `F.img.photos[name]`, `F.img.logo`, `F.img.logoInk` (see Step 4 in the instructions for `tools/make-assets.py`).

Canvas and photo pixels are sRGB: the image shader turns them into linear light (unpremultiply, `pow 2.2`, premultiply), so a hex drawn on a canvas matches the same hex on a box (`F.hex`).

**Text and images are unlit.** Scene light does not reach them, so set their brightness by hand with `color`: screens 1.5 to 1.8 by day (so they hold up against daylight), about 1.0 at night; signs and paper about what the light around them would give. Pass `fog: 0` for things close to the camera.

**Ink on lit paper** (a whiteboard, a notebook, sticky notes, a printed sheet): draw the paper as a box (so it is lit, shadowed and reflects), then an ink-only image (a transparent canvas with only the strokes) 2 to 3 mm in front of it. Dark ink over the lit paper reads right in any light. `reveal` writes it on; several ink images, each revealed after the one before, draw a diagram layer by layer.

**Screens** (monitors, phones, tablets, signs with an interface):

- Draw the app on a canvas with the glass's shape, at about 2,000 to 2,300 px per metre: 1280 x 740 for a 0.56 x 0.34 m monitor. Make it believable: real layouts with the type, colours and density of the kind of app (a code editor with syntax colours, a highlighted current line and a terminal panel; an issue tracker; a pull request diff; a chat), and content that changes with the story.
- Build each canvas once in `build()` (`F.canvasTex`), never per frame. For a change on screen, make another canvas and crossfade: draw the old image, then the new one over it with `opacity` 0 to 1 (same plane: the depth test passes). Small overlays (a notification, a cursor, ghost text) are separate small images or whole variants of the canvas.
- Put the image 3 mm in front of the screen face of the monitor box, `h` = glass height. A monitor turned toward a viewer: the image's `ry = atan2(viewer.x - x, viewer.z - z)` and the box's rotation `a: [0, 0, -ry, 0]` (images and boxes turn in opposite senses).
- Brightness by hand (above). The light a screen throws on a face at night is a weak blue point light in `env.lights`.

**Small sprites turned to the camera** (a moth, a bird far away, sparks, a leaf): draw an image every frame with `ry = Math.atan2(R.cam[0] - x, R.cam[2] - z)` so it faces the camera, in the main pass only (`if (R.pass === 'main' && R.cam)`). Animate it by switching between 2 or 3 canvases (wing up, middle, down) on time, not by redrawing a canvas.

## 7. Light and look (`env`)

Defaults are in `F.ENV` (top of the environment section of `engine.js`). Colours are linear (`F.hex`).

| key | meaning |
| --- | --- |
| `sunDir`, `sunCol` | key light direction (toward the light) and colour. With `night: 1` it is the moon. Interiors: a dim ceiling key |
| `sky`, `gnd` | ambient from above and below when there are no irradiance probes |
| `lights` | up to 8 point lights `[x, y, z, radius, r, g, b]`; falloff is relative to the radius. On long streets pick the 7 or 8 nearest the camera in `envAt` |
| `fog`, `fogDen`, `fogH` | fog colour, density per metre, height falloff. With `atmo: 1`, `fogSky` (0 to 1) takes that share of the colour from the sky |
| `zen`, `hor`, `gndSky` | gradient sky top, horizon, below horizon (used when `atmo` is 0, and for some reflections) |
| `sunSize`, `glow` | visible sun disc and glow for the gradient sky |
| `stars`, `clouds`, `cloudCol`, `cloudH` | stars 0 to 1; flat 2D cloud layer for the gradient sky (prefer volumetric clouds, section 9) |
| `ocean`, `water` | 1 = the gradient sky draws a simple ocean below the horizon (far field behind `water.js`) |
| `exp`, `bloom`, `thr` | exposure, bloom amount, bloom threshold |
| `key`, `ae` | auto exposure: `key` is the log-average luminance the frame aims for, `ae` how far it pulls (0 = fixed `exp`). Measure `key` once the scene is lit: `F.meter()` in the console on a still frame |
| `dof`, `focY`, `focW` | tilt-shift blur 0 to 1, focus band centre and width (screen 0 to 1). Wide shots and dioramas read as models; turn it down for close-ups |
| `vig`, `grain`, `ca`, `sharp`, `streak` | vignette, film grain, chromatic aberration, sharpening, horizontal lens streaks on bright lights |
| `rays` | screen-space sun shafts when the sun is in frame (keep at or below 0.3 at sunset: higher tints green-yellow) |
| `con`, `sat`, `vib`, `tone`, `gHue`, `gSat`, `sh`, `hi`, `lift`, `tint` | grade (a 3D LUT per scene): contrast, saturation, vibrance, teal/orange split, calmer foliage greens, shadow and highlight tints, shadow lift, overall tint |
| `ao`, `aoR` | ambient occlusion strength and reach in metres (0.15 to 0.2 for small sets, 0.6 to 0.8 outdoors) |
| `cs`, `csLen`, `csThick` | screen-space contact shadows toward the sun (with `shadow` on) |
| `envK` | strength of sky reflections (lower it indoors, 0.3 to 0.5, if probes are off) |
| `ssr` | screen-space reflections on glossy surfaces |
| `wet` | rain on material-1 tops: damp, puddles |
| `fade` | 0 to 1 fade to black |
| `near`, `far` | clip planes. Macro shots: `near: 0.01` |

## 8. Shadows, probes and reflections

**Sun shadows** (`shadow`):

- Small set, fixed region: `shadow: { c: [x, y, z], r: radius }`, one sharp map. `shBias` 0.0004 to 0.0008.
- Large or moving view: `shadow: { n: 3, far: 170, ext: 30, soft: 3 }`: up to 3 cascades over the first `far` metres of the view, `ext` = how far toward the sun casters reach, `soft` = sun size (penumbra). PCSS: sharp where objects touch, soft further away.

**Spot shadows for point lights** (lamps, a stage key light, a desk lamp): `shadowLights: [[lightIndex, aimX, aimY, aimZ, coneFovDeg], ...]`, up to 4, each indexing `lights`. Street lamps: `[[0, 0, -1, 0, 130], [1, 0, -1, 0, 130], [2, 0, -1, 0, 130]]` with the nearest lamps first in `lights`.

**Irradiance probes** (bounce light, colour bleeding; the biggest step from CG to real for interiors and streets): `gi: { min: [x, y, z], max: [x, y, z], n: [nx, ny, nz], t: bakeTime, k: strength }`. A grid of probes over the box `min` to `max` (keep it inside the walls), baked at load at scene time `t` (pick a moment when the lights are on). Interiors 4 x 3 x 3; a street 4 x 2 x 12. Lit shaders then take their ambient from it instead of `sky`/`gnd`.

**Reflection probe** (what glossy floors, cars and windows reflect where SSR has nothing): `refl: { p: [x, y, z], min, max, t, k }`. One 128 px cube at `p`; with `min`/`max` (the room or street canyon) reflections are box-projected so they line up with the walls.

**Planar mirror** (wet street, sea, polished floor at one height): `mirror: y`. The scene is rendered mirrored at half resolution; wet material-1 tops and `water.js` use it.

## 9. Sky, clouds and volumetric light

**Physical sky** (`atmo: 1`): real Rayleigh and Mie scattering, sun disc, sunsets that look right, the sky colour feeding fog and reflections. `mie` haze (1 clear, 1.5 hazy), `skyK` brightness, `sunScale` sun size, `fogSky`. Night: `night: 1` (the `sunDir` light is the moon), `moon` its size, `stars` 0 to 1, `city: rgb` and `cityDir: [x, z]` for a town glow on the horizon. Use it for every outdoor scene.

**Volumetric clouds** (`cloudCov` > 0, needs `atmo: 1`): `cloudCov` coverage 0.3 to 0.5, `cloudBase`/`cloudTop` in km (1.3 to 3), `cloudType` 0 stratus to 1 cumulus, `cloudDen`, `cloudTile`, `cloudWind: [x, z]` km/s, `cloudSteps` (40 to 56; fewer is faster), `cloudSh` their shadows on the ground (0 at night).

**Volumetric light** (`volDen` > 0, needs `ao` on): real light in haze, lit by the sun cascades, point lights and spot cones. `volDen` density per metre (0.002 to 0.01 outdoors, 0.05 to 0.08 in a dusty room), `volH`/`volY` height falloff, `volG` forward scattering 0.6 to 0.75, `volNoise` drifting haze, `volSun`, `volAmb`, `volPL` shares of sun, ambient and point lights, `volFar` reach in metres.

`spots: [[x, y, z, dirX, dirY, dirZ, cosHalfAngle, range, r, g, b], ...]` (up to 12): cones that exist only in the haze: lamp cones in mist (cos 0.45, range 13), car headlight beams (cos 0.94, range 30), stage beams, a desk lamp.

## 10. Camera

```js
cam: F.track([[t, [px, py, pz], [ax, ay, az], fovDeg], ...])   // smooth Catmull-Rom through keys
cam(t) { const c = track(t); c.up = [0, 0, -1]; return c; }    // looking straight down needs another up vector
```

`F.shake(t, amount)` gives a small handheld offset (skip it when `F.reduced`). Keep the camera out of walls, terrain and other objects (check `F.H` under it outdoors).

## 11. Helpers and add-ons

- `F.hex('#ffad5c', intensity)` sRGB hex to linear rgb, times intensity
- `F.rng(seed)` seeded random 0 to 1
- `F.smooth(a, b, x)`, `F.ease`, `F.easeOut`, `F.easeIn`, `F.clamp`, `F.lerp`, vectors `F.V`, matrices `F.M`
- `W.push`, `W.mul(rgb, k)`, `W.mix(a, b, t)`, `W.rot(x, z, dx, dz, ry)`
- `W.person(L, x, y, z, rotY, topColour, { k, arms: 'up', a })` and `W.tree(L, x, y, z, size, t0, colour)`: box fallbacks when a module is missing
- `W.curve(a, control, b, step)` points along a quadratic curve: `{ pts: [{ p, d, u }], len }`
- Small round props as one lit mesh (boxes look like boxes within 1 to 2 m of the camera). Positions are world space in metres, colours linear (`F.hex`), `rotY` as for boxes. Collect every part in one builder in `build()`, then draw it every pass so it casts shadows:

  ```js
  const M = W.meshB();
  W.ell(M, centre, [rx, ry, rz], colour, nu = 16, nv = 10, rotY = 0);   // ellipsoid: fruit, a stone, a mouse, a lamp base
  W.cup(M, baseCentre, radius, height, colour, drinkColour, handleRotY); // mug: outer wall, rim, inner wall, drink, handle
                                                                          // drinkColour null: empty; handleRotY null: no handle (a pot, a glass)
  W.shade(M, openingCentre, rBottom, rTop, height, colour, insideColour); // lamp shade opening downward (negative height: upward),
                                                                          // inner wall 3 mm inside the outer one so they do not flicker
  mesh = W.toMesh(M);                                                     // F.mesh of everything collected
  R.mesh(mesh, { rough: 0.32, detail: 0, bump: 0 });                      // in draw()
  ```
- Add-on modules (people, plants and grass, cars, props, ocean): `references/modules.md`. Test with `typeof F.people === 'function'` before using one.
- `map.js` add-on (a map of any land, real or invented; no map data ships with it): `const map = W.map({ land, lonlat, km, towns, ridges, peaks, snow })` from the film's own coastline polygons (map units, north is -z; or `lonlat: true` for real [lon, lat] outlines such as Natural Earth). Then `map.xz(a, b)`, `map.inside(x, z)`, `map.bounds`, `map.lights(n, seed, { from })` night lights by population, `map.coast()` coast dots, `map.land()` a relief mesh `{ mesh, H }` (draw with `R.mesh(land.mesh, { clip: 0 })` over `env.ocean: 1`). Full API in the header of `map.js`; a worked invented country is `LAND` in `references/example-scenes.js`.

## 12. Sound (`sound(S)`)

All times are scene seconds; the engine maps them to the audio clock and the playback speed. Notes are MIDI numbers (60 = middle C). Keep levels low: pads 0.02 to 0.04, bells 0.01 to 0.04, beds 0.05 to 0.2.

| call | what |
| --- | --- |
| `S.chord(notes, t, dur, { g, atk, rel, cut, wave, sub, wet, pan })` | sustained pad (detuned saws through a moving low-pass) |
| `S.bed(kind, t, dur, { type, f, q, g, fi, fo, lfo, lfoAmt, wet, pan })` | noise bed: `'brown'` rumble, `'pink'` air or sea, `'white'` hiss |
| `S.hum(t, dur, { f, g, pan })` | mains hum, lamp buzz |
| `S.bell(m, t, { g, dec, ratio, idx, wet, pan })` | FM bell: lights on, counting, sparkle |
| `S.piano(m, t, { g, dec })`, `S.pluck(m, t, { g })` | soft piano, plucked string |
| `S.lead(m, t, dur, { g })`, `S.bass(m, t, dur, { g })` | melody voice, bass note |
| `S.kick(t, g)`, `S.snare(t, g)`, `S.hat(t, g)` | drums |
| `S.boom(t, { g })` | low hit for big reveals |
| `S.whoosh(t, dur, { f0, f1, f2, g, p0, p1, q })` | passing object, camera move |
| `S.click(t, { f, g, pan })`, `S.thud(t, { f, g, pan })`, `S.chirp(t, { g })` | switch click, box landing, bird |
| `S.applause(t, dur, g)` | crowd applause |

Chords used in the example (D major): D `[50,57,62,66,69]`, A `[45,52,57,61,64]`, Bm `[47,54,59,62,66]`, G `[43,50,55,59,62]`, Em `[40,47,52,55,59]`. Pentatonic for bells: `[62,64,66,69,71,74,76,78,81,83,86]`.

Sound only plays when the browser allows it (Sound button click, `play.cmd`, or a browser setting); otherwise it is silent and nothing breaks.

## 13. Controls, dev URL params, speed

Controls (top-right, appear on mouse, touch or key, hide after 3 s): Sound on/off, speed 0.5× to 2×, time left in the loop. Built in; nothing to do per film.

Dev URL params:

| param | does |
| --- | --- |
| `?at=id:sec` | start there |
| `?still` | freeze time |
| `?clean` | hide words, ledger and controls (render only, for checking frames) |
| `?look=x,y,z,tx,ty,tz,fov` | fix the camera of the `?at` scene (close-ups of details, checking from other angles) |
| `?env=key:value,key:a\|b\|c` | override the `?at` scene's env (numbers, arrays joined by `\|`), e.g. `?env=dof:0` |
| `?sheet=id:sec,...` | contact sheet of up to 9 frames (canvas only; more come out black) |
| `?speed=3`, `?mute`, `?q=0.5`, `?hud`, `?notaa` | speed, silence, fixed render scale, stats with GPU time, old MSAA path instead of TAA |

The render scale adapts between 50% and 100% when frames get slow. WebGL2 is required (a title card shows otherwise); probes, the ocean and people also need float render targets, which every current desktop browser has. Measuring speed: `references/craft.md` section 7.
