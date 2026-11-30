# Add-on modules: water, foliage, people, vehicles, props

Five render modules ship in `src/` next to the engine. Each is one plain-JS file that plugs into the engine through `F.ext`; scenes call them like the engine's own primitives. Section 1 is what any module (and anyone writing a new one) must know about the engine; sections 2 to 7 are each module's API and what it draws. "In the example film" lines say where `references/example-scenes.js` uses it.

They are a starting set, not a catalogue. Anything else a story needs (animals, boats, aircraft, buildings, machines, food, other plants, tools) gets its own geometry in the scene or a new module (section 7), at the same quality.

Every module is optional: `build.mjs` skips a missing file, and scenes test `typeof F.people === 'function'` (the `HAS()` helper in the starter) and fall back to boxes. `water.js` and `people.js` need float render targets (`F.ext.HDR`); without them they return nothing and log one warning.

## 1. Engine facts every module follows

**World.** Y up, metres. Scene time `R.t` in seconds (a draw option `time` may override it). Colours are linear RGB; `F.hex('#rrggbb', k)` converts sRGB hex to linear and multiplies by k. HDR: values above about 1 bloom; exposure, AgX tonemap and the grade come later in post.

**Rotation convention (`ry`, same as the engine's boxes).** Local (x, z) maps to world `(c*x - s*z, s*x + c*z)` with `c = cos(ry), s = sin(ry)`. Local forward is +Z, so `ry = PI` faces world -Z. With +Z forward, local +X is the left side.

**Passes.** A scene's `draw(t, R)` runs once per pass; `R.pass` says which:

| `R.pass` | Target | `R.vp` | What to do |
| --- | --- | --- | --- |
| `'shadow'` | sun cascades (up to 3, 2048²) and spot maps (up to 4, 1024²) | light view-proj | Depth only. Polygon offset is already on. Cheap program; alpha-tested geometry must `discard` the same texels as in main. Skip if it casts no shadow. |
| `'z'` | half-res R32F linear depth | camera view-proj | Write linear view depth (`F.ext.Z_FS`, or `o = vec4(1./gl_FragCoord.w, 0., 0., 1.)`). Alpha-tested geometry discards the same texels. Feeds AO, contact shadows, SSR, volumetrics, shore depth. |
| `'main'` | single-sample HDR colour + depth (TAA resolves it) | camera view-proj | `F.ext.useLit(Pg)` (it calls `gl.useProgram`), set your own uniforms, draw. Output `o = vec4(fogF(colour, worldPos), refl)`; `refl` (alpha) is how mirror-like the pixel is, for SSR: 0 for people, plants and water. |

`'main'` also runs for the planar mirror (`R.mirror` is true; draw normally or skip expensive extras), and at load for the irradiance and reflection probe bakes (probe cameras, `R.aoOn` false). During those bakes the shadow passes run before any camera exists, so `R.cam` can be undefined in `'shadow'`: guard with `R.cam || [0, 0, 0]`. In `'shadow'` and `'z'`, call `gl.useProgram(Pg.p)` and set `uVP` (= `R.vp`) and `uTime` yourself.

**State on entry to every draw call:** depth test on (`LEQUAL`), depth write on, blending off, face culling off, polygon offset only in the shadow pass. Restore anything you change. Bind your own VAO for each draw and `gl.bindVertexArray(null)` after.

**Your own GPU passes** (simulation, bone matrices, FFTs) may run inside a draw call: save `gl.getParameter(gl.FRAMEBUFFER_BINDING)`, `gl.getParameter(gl.VIEWPORT)`, and whether `DEPTH_TEST`, `BLEND` and `SCISSOR_TEST` are on; switch them off, draw a full-screen triangle with an empty VAO, then restore all of it. Run such a pass once per frame (cache on the scene time), not once per pass. `people.js` (bone pass) and `water.js` (FFT) do this.

**Texture units.** `useLit` binds units 5 to 15 (5 planar reflection, 6 AO and contact shadow, 7 sun cascades, 8 sky view, 9 cloud weather, 10 raw cascade depth, 11 spot shadows, 12 to 14 irradiance probes, 15 reflection probe). Use units 0 to 4 for your own textures and bind them after `useLit`.

**`R` fields while drawing:** `R.pass`, `R.t`, `R.cam` (camera world position), `R.camF` (camera forward), `R.view`, `R.proj`, `R.vp`, `R.env` (merged scene env), `R.sunDir` (normalised, toward the sun or moon), `R.pxScale` (pixels per world unit at distance 1), `R.aoOn`, `R.mirror`.

**`F.ext` (from engine.js):**

- `program(vsSource, fsSource)` returns `{ p, u, frame }`. It prepends `#version 300 es` and the precision lines. On a compile error it logs the numbered source and throws.
- `set(Pg, name, value)` sets a uniform: float, vec2/3/4 (arrays), mat4 (`Float32Array(16)`), int or sampler unit. Unknown names are ignored.
- `useLit(Pg)` sets the camera, sun, sky, fog, shadow, probe, AO, point-light and atmosphere uniforms in one go.
- `buf(data, target = ARRAY_BUFFER, usage = STATIC_DRAW)` creates a filled buffer. `attr(location, size, strideBytes, offsetBytes, divisor = 0)` sets up a float attribute on the bound VAO and buffer. At most 16 attributes (locations 0 to 15).
- GLSL chunks: `NOISE` (hashes, value noise, `fbm`, `fbmd` with gradient and footprint fade, `vn`), `MEADOW` (meadow colour, tussocks, height patches, gusts, `STRAW`, `SOIL`; needs `NOISE` first) and `LIGHT` (all lighting). A lit fragment shader starts with `${NOISE}${LIGHT}`. Never redeclare their uniforms (`uTime` is not in them; declare it yourself).
- `Z_FS`, `DEPTH_FS`: fragment shaders for the z and shadow passes (geometry without alpha test).
- `depth()` returns `{ tex, w, h }`, the half-res linear depth of what was drawn in `'z'`, valid during `'main'`.
- `size()` returns `[W, H]`, the main render size (equals `uRes`).
- Also `gl`, `HDR` (float render targets available), `TAA`, `ANISO`, `SAMPLES`.

**GLSL helpers in `LIGHT`:** `shadowF(worldPos, geomNormal)` (cascades, PCSS), `cloudSh(worldPos)`, `aoS()`, `csS()` (contact shadow), `giL(worldPos, n)` (irradiance probes), `envR(reflDir, rough)` (sky as a mirror sees it), `probeR`, `ggx(n, v, l, alpha, f0)`, `shadeP(albedo, worldPos, shadingNormal, geomNormal, ao, rough, f0, sss)` (sun with shadows, probes or sky/ground ambient, 8 point lights with spot shadows, GGX, reflections, translucency `sss`), `fogK`, `fogF`, `skyV(dir)`. Globals a shader may set before `shadeP`: `gEnvMul` (scales the sky/probe reflection when the shader adds its own) and `gSkin` (1 = skin: red-shifted wrap lighting, warm shadow edges). Diffuse convention: `albedo * light` (no 1/pi); `ggx` matches it.

**JS helpers:** `F.rng(seed)`, `F.hex`, `F.V` (add, sub, mul, dot, cross, len, norm, lerp), `F.M` (persp, ortho, look, mul, inv, model), `F.clamp`, `F.lerp`, `F.smooth(a, b, x)`, `F.ease`, `F.easeOut`, `F.canvasTex(canvas)` (premultiplied, mipmapped, CLAMP, anisotropic).

**GLSL ES 3.00 pitfalls (these break on real Windows GPUs through ANGLE/D3D even if they pass elsewhere):**

- No identifier may start with `gl_`. No implicit int to float (`2.0` not `2`, `float(i)`).
- `pow(x, y)` with x < 0 is NaN on D3D: clamp the base with `max(x, 0.)`; write squares as `x*x`.
- Never divide by something that can be 0; normalise only non-zero vectors.
- `dFdx`, `dFdy`, `fwidth` and implicit-derivative `texture()` only in uniform control flow (before any `discard` or data-dependent branch); take the derivatives at the top of `main` and use `textureLod` in branches.
- Loops need constant bounds, but the D3D compiler unrolls every constant loop: a long loop in a big shader can take minutes to compile and lose the context. For long loops pass the bound as a uniform and `break`.
- At most 15 vec4 varyings. Integer varyings need `flat`. Attribute divisors stick to the VAO: set them only on your own VAOs.
- A shader with `discard` loses early depth testing; keep the discard path small.

**Performance.** Geometry drawn in every pass (3 cascades, up to 4 spot maps, z and main) costs its vertex work about 9 times, so: keep shadow and z programs cheap, use instancing, compute per-object work (poses, simulations) once per frame in a texture, leave hidden parts early in the vertex shader. Budget: 60 fps at 1440p on a mid-range discrete GPU, usable on a laptop iGPU (the engine lowers the render scale by itself). Measure with the in-page benchmark in `references/craft.md` section 7.

**Size and style.** No image files or network: geometry in JS at build time, textures on a canvas or in shaders. Plain JavaScript, `'use strict'`, one IIFE that attaches to `F` and `F.R`, short comments, no em dashes. Deterministic: randomness only from `F.rng(seed)`, animation only from time.

## 2. water.js

```js
const sea = F.ocean({ y: 0, radius: 2500 });   // in scene build()
R.ocean(sea, look);                              // in scene draw(), after opaque boxes, before points
```

Draws only in `'main'`. Never in `'z'` (the shore effect depends on the opaque depth without the water) and never in `'shadow'`. It writes depth so later points and beams are hidden by waves.

`look` (all optional): `amp` (default 1, about 1 m significant wave height), `chop` (0..1 choppy sideways displacement, sharper crests), `wind` ([x, z] direction), `speed` (1), `swell` (0..1 share of long swell), `deep`, `shallow`, `scatter` (linear RGB), `foam` (0..1 crest foam), `shore` (1 = depth-based surf and shallows), `shoreDepth` (metres over which water turns shallow), `glitter` (sun or moon sparkle), `night` (0..1 moonlit look), `fade` (0..1), `time`.

What it does:

- **Geometry:** camera-centred radial grid with exponential ring spacing (about 0.25 m apart near the camera, coarse far out), about 51k vertices. Displacement from a Tessendorf FFT ocean: two 256^2 cascades (211 m and 24.3 m), Phillips spectrum round the wind, dispersion ω = sqrt(9.81 k), choppy x/z displacement, computed every frame in fragment passes (needs `EXT_color_buffer_float`) into mipmapped half-float maps that also hold lasting foam; the small cascade fades out beyond about 170 m, the large one beyond 900 m.
- **Normals:** finite differences of both FFT maps per pixel (the mip chain filters them, so the far field stays calm), plus two scrolling ripple layers faded by pixel footprint.
- **Light:** Fresnel (Schlick, f0 0.02) between a sky reflection (`uZen`/`uHor` gradient, sun glow, a cheap cloud term matching the sky) and the water body. Sun specular as GGX with roughness from slope variance, so a low sun makes a long glittering path with sparkles. Subsurface glow: light through thin wave crests when looking toward the sun (green-turquoise, scaled by crest height). Deep colour by view angle. Point lights (`uPL`/`uPC`) make glints.
- **Foam:** where the surface folds (Jacobian below about 0.75) foam is written into the FFT map and decays over about 2 s, so it lingers behind crests; a drifting fbm pattern breaks it up.
- **Shore:** with `F.ext.depth()`, water thickness along the view ray = opaque linear depth − water fragment linear depth (`1./gl_FragCoord.w`). Use it for shallow colour, seeing the seabed fade, a soft edge, and animated surf bands that roll toward the shore and break into foam where thickness is small.
- **Distance:** blend toward `uHor` with exactly the sky shader's formula, `mix(col, uHor, 1. - exp(-dist*.0012))`, then `fogF`. The grid's far edge must be invisible: the sky shader still draws its own simple ocean beyond it when `env.ocean = 1`.
- **Night (`night` → 1):** near-black sea, a moon glitter path (`uSunDir`/`uSunCol` are the moon), faint sky reflection, glints from point lights.
- **Budget:** ≤ 70k vertices, one draw call.

In the example film: used in `'coast'` (sunset, sun just above the horizon, camera 22 to 38 m above the sea looking along a dusk coast with town lights) and `'nation'` / `'finale'` (night, camera 14 to 156 m up looking down at a map of lights on the sea).

## 3. foliage.js

```js
const plants = F.foliage(list, { variants: 6 });   // in build()
R.foliage(plants, { time, wind });                 // in draw(), all three passes
const turf = F.grass({ area: [x0, z0, x1, z1], ter, h, colA, colB, windDir, spots });   // ter = the scene's terrain { amp, freq, tilt, off }
R.grass(turf, { time, wind });                     // 'main' only, draw it before R.terrain (depth hides the ground behind)
R.terrain({ o: [x0, z0], s: [w, d], ...ter, colA, colB, meadow: [near, far], mask: turf.mask, windDir });   // far field, thatch
```

List item: `{ p: [x, y, z]` (base on the ground), `kind, h` (height in m), `ry, seed, t0` (grow-in start in scene seconds; omit = fully grown), `tint` (optional leaf colour) `}`.

Kinds:

- `'sapling'`: a young tree or nursery planting, 0.6 to 1.6 m. Slim stem, a few side branches, small glossy or fine needle-like leaves.
- `'shrub'`: bushy, rounded, 0.8 to 2.5 m.
- `'strap'`: a fan of long sword or strap leaves from the base, 1 to 2 m (flax, iris, agapanthus, yucca-like clumps).
- `'tuft'`: a thin trunk with a dense spray of long thin leaves at the top, 2 to 6 m (cabbage tree, dracaena, yucca; a young palm from afar).
- `'tree'`: mature broadleaf, 6 to 15 m. A spreading crown of 8 to 12 dense lobes, 2 to 4 short thick trunks.
- Other forms (conifers, palms with fronds, cacti, bamboo, crops, flowers, reeds, seaweed): add a kind to `plant()` in `foliage.js` with its own geometry and a leaf-atlas cell, or write a module. Pick plants that grow in the film's place and season.

Realism targets:

- **Geometry:** trunks and branches as tapered, bending cylinders (6 to 8 sides) with procedural bark. Leaves as alpha-tested cards from a leaf atlas drawn at build time on a canvas (several leaf shapes per kind, midrib, veins, colour variation, two-sided), clustered at branch tips. Strap and tuft leaves as curved, multi-segment strap meshes with a midrib crease. Several variants per kind from `F.rng(seed)`, instanced (per-instance transform, scale, tint, wind phase, grow-in).
- **Shading:** `shadeP` with the normal blended between the card normal and a crown-spherical normal (soft, volumetric crowns), crown occlusion from depth inside the crown (vertex attribute), translucency (sss 0.3 to 0.6, backlit glow toward the sun), slight gloss (rough 0.45 to 0.6), two-sided (flip the normal toward the viewer).
- **Wind:** sway growing with height plus leaf flutter, driven by time.
- **Grow-in:** from `t0`, scale 0 to 1 over about 1.2 s, ease-out with a tiny overshoot.
- **Flower stalks:** mature strap plants have flowering stalks with side branches and flower cards (dull red flowers, dark pods). `F.foliage(list, { stalks: false })` leaves them off (young plants, out of season).
- **Shadows:** dappled leaf shadows through alpha test in `'shadow'`; alpha-tested linear depth in `'z'`.
- **Grass:** procedural blade clumps built on the GPU from `gl_VertexID` / `gl_InstanceID` (no vertex data): 3 rings of world-anchored clumps round the camera (7, 5, 4 blades), dithered into each other, frustum-culled in the vertex shader. Blades are tapered constant-length arcs with rounded normals, leaning out of the clump and bent downwind by sway and gust fronts; dark roots, yellow tips, translucency, sheen. `spots` ([[x, z, r]]) makes a spray-spot mask (dead straw grass, bare soil) shared with the terrain. `F.ext.MEADOW` (colour patches, tussocks, height patches, gusts, `STRAW`/`SOIL`) is shared by the blades and the terrain's `meadow` mode so they match.
- **Budget:** 1,000 saplings + 30 trees + grass ≤ about 1.2M triangles per pass in total. Alpha test only, no blending.

In the example film: used in `'trees'` (sunny late afternoon, low warm side light, rolling green hills, 1,000 saplings planted by volunteers next to white plastic tree guards, camera 3 to 18 m up and 5 to 40 m away). Also the coastal bush on the dusk coast in `'coast'`.

## 4. people.js

```js
const crowd = F.people(list, { lod: 0 });   // lod 1 = lighter mesh for big crowds
R.people(crowd, { time, beat });            // all three passes; beat 0..1 is a music pulse
```

List item:

- `p: [x, y, z]`: feet on the ground.
- `ry`: facing (see the rotation convention; local forward is +Z).
- `h`: height in m (default 1.72).
- `pose`, and `ph`: per-person random 0..1, used for phase and variation.
- `speed`, `path`: optional walking: m/s along the facing, looping over `path` metres (default 20); use with the `'walk'` pose (see "Walking from A to B" below).
- `outfit: { top, bottom, shoes, skin, hair, vestColor }`: linear RGB colours (`hairStyle`, `vest`, `sleeves`, `glasses` may also go in `outfit`).
- `hairStyle`: 0 short, 1 long, 2 tied/bun, 3 very short, 4 curly.
- `vest`: 0/1, a hi-vis safety vest with reflective stripes.
- `sleeves`: 0 short, 1 long.
- `build`: 0..1, slim to solid.
- `fem`: 0..1, body shape: shoulders, hips, chest.
- `glasses`: 0/1, glasses with rims and clear lenses (lod 0).
- `t0`: appear time, optional.

Poses:

- `'stand'`: idle weight shift and breathing.
- `'walk'`: walk cycle; with `speed`/`path` the person also moves along the facing, otherwise the caller moves `p`.
- `'cheer'`: arms up, waving on the beat.
- `'sway'`: an audience member bobbing to the beat, sometimes raising one arm.
- `'phone'`: filming with a phone held up.
- `'sing'`: mic near the mouth, other arm gesturing.
- `'guitar'`: playing a guitar held at the hip.
- `'keys'`: hands forward and down at a keyboard.
- `'drum'`: seated, striking.
- `'dig'`: shovel motion, bending.
- `'plant'`: crouched or kneeling, placing a plant.
- `'carry'`: a box held in front.
- `'clap'`.
- `'type'`: seated on a 0.46 m seat at a 0.73 m desk, typing in bursts with short pauses, each hand moving a little differently, eyes on the screen. The hands land on a keyboard whose centre is about 0.26 m from the desk centre toward the seat.
- `'sit'`: the same seat, leaning on the desk with the forearms resting on it, the head turning slowly (a meeting, listening, thinking).
- `'call'`: standing, a phone flat against the right ear, its screen toward the cheek (switched off, as phones are during a call), the head held still and tipped toward it.

Seated poses (`'type'`, `'sit'`): put `p` 0.72 m behind the centre of the desk, facing the desk (`ry` toward it). The scene draws the chair (seat top 0.46 m) and the desk (top 0.73 m, about 0.8 m deep); the thighs rest on the seat and the feet stand flat. At a meeting table, treat each seat as facing its own 0.8 m deep desk whose near edge is the table edge.

**Walking from A to B.** With `speed` and `path`, the walking position is `p + forward * ((time*speed + ph*path) mod path - path/2)`, forward = `(-sin ry, 0, cos ry)`. To start at A at scene time `t0`: set `ph: 0` and `p = A + forward*path/2`, give the walker its own handle, and draw it with `R.people(h, { time: t - t0 })` only while `0 < t - t0 < path/speed`: stop drawing it before it loops back (or earlier, before it reaches a wall). `references/example-office-scenes.js` (`morning`) does this.

**Pose changes are swaps between handles.** A pose is fixed per person in the list, so a person who sits down, stands up or takes a call is two handles (one per pose) drawn one after the other. A swap in view pops: do it while the camera looks away or something passes in front. For a recurring character, make one handle per pose with the same look (`outfit`, `h`, `fem`, `build`, `hairStyle`, `ph`) so it reads as the same person (`golden` in the office example).

**Level of detail.** Background people more than about 4 m from the camera use `lod: 1` (one handle for them all); people nearer use `lod: 0`.

What it draws (believable people at 3 to 60 m; the weakest point is a face closer than about 3 m):

- **Body:** one procedurally generated smooth mesh with adult proportions (about 7.5 heads tall). Head with skull, jaw and chin, ears, nose and brow as geometry; neck; torso shaped through chest, shoulders, waist and hips; upper and lower arms; hands with four two-joint fingers and a thumb (lod 0; lod 1 keeps a mitt); thighs, shins, feet in shoes. Built from lofted profiles or capsules that overlap smoothly at joints. `fem` and `build` morphs are applied in the vertex shader.
- **Neck and neckline:** the neck is short and thick (radius 0.071 m at its base to 0.062 m at the top), and the torso's top rows (the shoulders and trapezius, up to 1.56 m) rise to meet it at the back and sides, so the neck base sits at about 0.855 of the height and people read right from behind and seated. In front the torso dips (by up to 4.2 cm) so the front of the neck stays visible. The shirt collar is a band lying on that neckline, high at the back and low in front. The hairline at the nape comes down to 1.597 m to meet the neck. The torso table in `people.js` is commented: do not lower or narrow its top rows (the neck turns long and thin).
- **Skeleton:** 17 bones (pelvis, spine, chest, neck, head, and left and right upper arm, forearm, hand, thigh, shin, foot), 2-bone blending at the joints (attribute 15: second bone, weight). A bone pass writes each person's bone matrices into a float texture once per frame (needs `EXT_color_buffer_float`, like the engine's HDR targets); the vertex shader fetches them.
- **Animation:** pose angles from pose, time, `ph` and `beat`, evaluated in the bone pass. Natural timing, secondary motion, and per-person variation: no two people in sync, no robotic symmetry.
- **Clothes:** regions by vertex attribute (skin, top, bottom, shoes, hair), coloured per instance. Procedural fold and crease normals and subtle fabric weave. The hi-vis vest is fluorescent with silver retro-reflective stripes that flare toward the light and camera.
- **Hair:** a shaped cap per style (long falls down the back, bun at the back, curly as a noisy bumped surface) with a ragged hairline, strands radiating from the crown and two Kajiya-Kay highlights (lod 0).
- **Face:** nose, brow, jaw and ears as geometry; eyes, brows and lips painted in the shader. Skin uses `gSkin` (red-shifted wrap lighting), slightly redder cheeks. Cloth has sheen at grazing angles.
- **LOD:** lod0 is about 11.8k triangles per person (close-ups, up to about 100 people); lod1 about 1.5k (crowds of 1,300, and anyone further than about 4 m).
- **Passes:** shadow and z supported.

In the example film:

- `'concert'`: about 1,300 audience members seen from behind and above in a town hall, warm stage light and coloured beams, a few phones up. On stage, a singer at a mic stand, with 2 guitarists, a keyboard player and a drummer behind a kit.
- `'logistics'`: 18 warehouse workers in orange hi-vis, seen from 7 to 85 m above.
- `'trees'`: 28 volunteers in orange or yellow hi-vis, digging, planting and carrying, 5 to 40 m away.

In the office example (`references/example-office-scenes.js`): workers typing and sitting at desks (lod 0 near the camera, lod 1 behind), a worker seen over the shoulder, a colleague walking from A to B, a stand-up group, a meeting at a table, a typing-to-call pose swap.

## 5. vehicles.js

```js
const cars = F.vehicles(list);        // in build()
R.vehicles(cars, { time });           // in draw(), all three passes
```

List item: `{ p: [x, y, z]` (ground point under the car's centre), `ry` (facing; local forward +Z, rotation convention as in section 1), `kind` (`'hatch'`, `'sedan'`, `'wagon'`; any other kind, a pickup or a van for example, is drawn as a wagon), `wheel` (`'left'`, the default, or `'right'`: the steering-wheel side; right-hand drive where traffic keeps left), `paint` (linear RGB), `lights: { head, tail }` (0..1 each, emission strength), `wet` (0..1, rain beading and darker tyres), `dirt` (0..1), `seed`, `move` (optional `[speed m/s, start time]`: drives along the facing, wheels roll) `}`.

What it draws: generic everyday cars with simple 1990s-style shapes (no real brand shapes, badges or logos). For other eras, or trucks, buses, bikes, trams, boats or aircraft, add a kind or write a module.

- **Body:** a smooth body lofted from side-profile and cross-section curves: bonnet, windscreen rake, roof, boot or hatch, wheel arches recessed into the body so the tyres sit inside, rounded corners, a slight tumblehome. Plastic bumpers, side mirrors, door and panel gap lines (procedural), number plates with six 7-segment characters.
- **Wheels:** tyres with a sidewall bulge and tread, steel or alloy rims (spokes as geometry or normal detail), a dark wheel well.
- **Glass:** very glossy (rough about 0.04); the cabin shows through it (far door and glass, floor, seats with headrests, rear bench, dashboard, steering wheel on the `wheel` side), traced as a few planes in car coordinates and lit by the point lights near the car.
- **Paint:** base colour with a clear coat: a second, sharp specular layer (f0 0.04, rough about 0.05) over a rougher base with metallic flakes (glitter under point lights). Reflections come from `envR` plus screen-space reflection, through the output alpha (same formula as the engine's boxes: `Fv*(1. - smoothstep(.04, .5, rough))*(1. - fogK(w))` for the clear coat and glass).
- **Lights:** headlight and tail-light lenses as glossy emissive surfaces driven by `lights`. A moving car's light on the road is the scene's job: a point light ahead of it and two `spots` beams (see the street recipe in the example film).
- **Grounding:** a dark underbody, and contact occlusion under the car (darker ground band built into the mesh or a soft dark quad).
- **Budget:** about 15.9k triangles per car, instanced by kind, up to about 20 cars. Draws in shadow, z and main.

In the example film: used in `'street'` and `'home'`: a wet main street at night under orange sodium lamps, 5 parked cars along the kerbs, camera at 1.6 to 34 m.

## 6. props.js

```js
const kit = F.props(list);            // in build()
R.props(kit, { time, beat });         // in draw(), all three passes
```

List item: `{ p: [x, y, z]` (base on the floor), `ry, kind, scale` (default 1), `color` (optional main colour, linear RGB), `seed, t0` (optional appear time) `}`.

Kinds, at real-world sizes in metres:

- `'guitar'`: solid-body electric guitar.
- `'bass'`: electric bass.
- `'drumkit'`: kick, snare, two rack toms, floor tom, hi-hat, crash and ride cymbals on stands, and a throne.
- `'keyboard'`: stage keyboard on an X stand.
- `'micstand'`: round base, pole, boom, microphone.
- `'amp'`: combo amp or speaker cabinet with a grille cloth.
- `'wedge'`: stage monitor.
- `'spade'`: garden spade, steel blade and wooden handle.
- `'treeguard'`: folded triangular sleeve of corrugated plastic (flutes, grime, translucent) on 3 bamboo stakes inside its corners.
- `'planterbag'`: black planter bag with soil.
- `'seedlingcrate'`: crate of potted seedlings.
- `'wheelbarrow'`.

Anything else (furniture, tools, sports gear, other instruments, food, machines): add a kind here or build it in the scene.

Placement: held instruments are placed by the caller at a player's hip (guitar and bass hang about 1.0 m above the feet, 0.15 m in front, facing like the player). Props may bob slightly with `beat`.

What it draws:

- **Shapes:** proper silhouettes. Guitar: carved body outline, neck, headstock, strings, pickups. Drums: shells with hoops and lugs, coated white heads, cymbals with bell and lathe rings. Spade: dished blade and D-handle.
- **Materials:** lacquer with sharp gloss; chrome and nickel hardware; brushed brass cymbals with radial anisotropic shimmer; matte black plastic and rubber; wood grain; soil; corrugated polypropylene for tree guards (slight translucency).
- **Budget:** ≤ 3k triangles per prop, ≤ 10k for the drum kit, ≤ 60k in total. Draws in shadow, z and main; output alpha follows the boxes' formula for glossy parts (lacquer, chrome, cymbals), 0 elsewhere.

In the example film: used in `'concert'` (town hall stage: singer at a mic stand, 2 guitarists, a keyboard player, a drummer, amps and wedges, warm stage light and coloured beams, camera 14 to 44 m away) and `'trees'` (volunteers planting saplings on green hills in late-afternoon sun, camera 5 to 40 m away).

## 7. Writing a new module

- One file in `src/`, add its `<script>` tag after `engine.js` in `src/index.html`; `build.mjs` inlines it.
- Start with a comment block: what it draws, the API with defaults, the budget, how each pass is handled.
- Depend only on `F`, `F.ext` and `F.R`. Check `node --check src/<file>`; GLSL cannot be compiled offline, so review the shader source line by line against the pitfalls in section 1, then look at the console in the browser (compile errors print the numbered source).
