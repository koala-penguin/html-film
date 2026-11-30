# Craft notes

How to make the film good, not just working. Read sections 1 to 3 before the outline, 4 to 6 and 9 while building, 7 and 8 while checking.

## Contents

1. Concept: find the one true thing
2. Story shape
3. Words
4. Facts
5. Look: light recipes that worked
6. Sound
7. Checking frames and speed
8. Pitfalls already hit
9. The quality bar

## 1. Concept: find the one true thing

Every kind of film has its clichés. The usual brand film is a logo sting, a drone over the head office, a timeline with dots, smiling staff, count-up numbers and words like "innovation" and "passion". The usual explainer is floating icons and arrows; the usual tribute is a slideshow over soft piano; the usual event film is a fast montage of cheering. People have seen them a thousand times. Skip all of that.

Instead, look through the facts (or the story) for **one small, physical, specific detail** and build the whole film around it. In the example film (`references/example-scenes.js`, about a fictional repair company) it was "a 12 square metre upstairs room": it became the tape grid on the floor, the floor marking in the giant warehouse ("the first room would fit inside it more than 660 times"), and the single lit window that returns at the end among a country of lights (hence its title, "One Light"). Good candidates: a first room, a first product, a starting sum of money, a first customer, a route, an object everyone recognises, a tool someone carried all their life, one day in one place, a single cell or seed or drop of water.

Then pick:

- **A narrator device that belongs to the topic.** It replaces a presenter and carries the numbers. Retail: a receipt. Travel: a boarding pass or luggage tag. Shipping: a logbook. Science: a lab notebook. Sport: a scoreboard. Software: a terminal or changelog (`assets/addons/terminal-log.css` is a terminal window). Hospitality: an order docket. A life: letters or a diary. An event: a ticket or a programme. Nature: a field notebook or a tide table. A lesson: an exercise book. Fiction: something the characters would carry, or no device at all. Restyle `#receipt` in `index.html` to match.
- **A recurring motif** that comes back changed (the window, the tape square).
- **Match cuts** between scenes: end one scene on a shape the next one starts with (window light to room, tape square to warehouse floor).
- **Words in the world** where they would really be: signs, floor markings, whiteboards, shop signs. Overlay words only for the story itself.
- **A real place, lit like a film.** The engine renders physically lit worlds (sky, bounce light, haze, wet streets, people, plants, cars). Aim for a believable place at a real time of day; keep a slight model-world feel only where it helps (tilt-shift on wide aerial shots and dioramas).

## 2. Story shape

Reliable arcs, to bend to the topic:

- **A company or place:** origin (small, night, one light) → the first clever move → first expansion → scale reveal → what it makes or does → who it serves → the people → giving back → return to the origin → everything lit, name, motto, loop.
- **A person:** one small moment → where they came from → the turn → the work → the people around them → what remains → back to the moment.
- **An event or festival:** the empty place before → setting up → people arriving → the peak → afterwards → the empty place again, changed.
- **An explainer (science, nature, how something works):** a familiar sight → a question → into the mechanism, one step per scene → out to the scale where it matters → back to the familiar sight, now understood.
- **A product:** the problem in someone's day → the object → how it is made or how it works → in use, in many places → the day again, without the problem.
- **A made-up story:** a world and a want → an obstacle → attempts → a turn → an ending that echoes the opening image.

Length: about 6 minutes is 13 to 15 scenes of 20 to 32 s each; 3 minutes is 7 or 8; 90 s is 4 or 5. Vary the rhythm: a fast scene (motorway, speed, drums) after a still one (room, piano). Put the musical high point (a song, a crowd) about three quarters through. Vary the light too: night, interior, golden hour, bright day, back to night.

**Places.** Every place in the film must be where the topic really happens.

- Vary the light by time of day in the topic's own places (the same office at dawn, noon, golden hour and night) instead of adding a park, a field, a beach or a street for variety.
- Use the setting the audience expects: a staff film about work is set at work, not at home.
- A fact about somewhere else goes on the ledger, not into a new scene.
- An implied place is fine when the line on screen says why (a data centre for a deploy, a warehouse for a delivery).

Plan each scene as a row: id, what we see, the line(s) on screen, the ledger line, the fact and its source row, the transition in, the light recipe (section 5), the sound idea.

## 3. Words

- One idea per line, 12 words at most. Short sentences. Plain words a person would say.
- Reading time about 0.3 s per word plus 1.5 s. The engine keeps a line until the next one starts.
- Start with a place and time (`place` kind), then simple sentences (`line`), save `big` for two or three moments, use `quote` for real quotes with attribution, and `brand` (or `logo` when the user supplied one) once at the end.
- No em dashes. No AI-sounding words (leverage, seamless, robust, journey, passion, innovation).
- A line on screen should say something the picture cannot; the picture should show something the line does not say.
- Keep words left or centre; the ledger is bottom-right.
- Write names and words in the place's languages correctly, with their accents and diacritics, and use only words you are sure of. The bundled fonts cover Latin scripts; add a face for any other script, and set `<html lang>` to the film's language.
- Diegetic text (shop signs, labels) uses generic words in the place's language (BAKERY, BOOKS, LAUNDRY), never invented names of real businesses.

## 4. Facts

- Every number, date, name and claim on screen or on the ledger comes from a source listed in `SOURCES.md`. Never invent one, never round one into something the source does not say, never fill a gap with a plausible guess.
- When sources disagree (store counts, floor areas), show names instead of a count, or use the safest figure and mark the row **CHECK**. Mark anything read only through search snippets, or that may be old, as **CHECK** too.
- Pictures are illustrations: say so at the top of `SOURCES.md`. Do not draw real logos, real people's faces or real buildings unless the user supplies them (photos and a logo go through `tools/make-assets.py`).
- Seasons, era and place count as facts too: a June planting day is winter in the southern hemisphere and summer in the northern one; a 1990s street has 1990s cars and clothes; traffic keeps to the side that country drives on (steering wheels on the matching side); signs are in the local language.
- In a made-up story nothing needs a source, but nothing invented may be shown as a fact about a real person, company or place.
- If the user asked for positive content only, leave out controversies, and leave out private details of individuals (relationships, wealth) even when they are public.
- Write down what you left out on purpose and why.
- Company websites often block automated fetching; search results usually carry the text. Note when a fact came that way.
- Yearly reports and surveys (annual reports, industry surveys, rankings): search for the newest edition first, and use an older one only when no newer one has the figure. Show the year on screen with every survey figure (in the line or on the ledger row), and never mix figures from different years in one line.
- PDFs that WebFetch returns as binary: download the file into a new empty folder and extract its text with pypdf, running Python isolated and with UTF-8 output (`pip install pypdf` if it is missing):

  ```bash
  curl -sL -o pdfs/report.pdf "<url>"
  PYTHONIOENCODING=utf-8 python -I -c "import sys; from pypdf import PdfReader; print('\n'.join(p.extract_text() or '' for p in PdfReader(sys.argv[1]).pages))" pdfs/report.pdf
  ```

## 5. Look: light recipes that worked

Start each scene from the closest recipe, then adjust it to this film's place, hour and mood: a recipe is a tested starting point for light, not a look to copy. Values are from the example film (`references/example-scenes.js`, search the scene id); rows marked "office" are from a tested office film, and `references/example-office-scenes.js` shows each of them (search the id; that file then tuned `exp` and measured `key` on its own frames). After the light is set, measure `key` (section 7) and use `ae` 0.3 to 0.6.

| scene type (example id) | sky and sun | exposure | light and atmosphere |
| --- | --- | --- | --- |
| Night street (`street`) | `atmo: 1, night: 1`, moon `sunCol` [0.03, 0.04, 0.07], `stars` 0.2, `city` glow, clouds 0.34 | `exp` 1.45, `bloom` 1.2, `key` 0.026 | 7 nearest sodium lamps (radius 18, `SODIUM` × 7), 3 `shadowLights`, 8 `spots` cones, `volDen` 0.008, `wet` 0.85 + `mirror: 0`, `gi` + box `refl` over the street canyon |
| Dim interior diorama (`room`) | black gradient sky, weak warm ceiling key with `shadow: { c, r: 4 }` | `exp` 1.35, `bloom` 1, `key` 0.042 | desk lamp point light + `shadowLights` + a `spots` cone, `volDen` 0.05 dust, `aoR` 0.18, `gi` 4 × 3 × 3, box `refl`, `dof` 0.85 |
| Sunset coast (`coast`) | `atmo: 1`, sun 2° up, `cloudCov` 0.42, `cloudType` 0.8 | `exp` 0.32, `key` 0.09 | `water.js` with `shore`, `coast: 1` terrain, `rays` ≤ 0.25, `mirror: 0` for the sea |
| Bright warehouse interior (`warehouse`) | `atmo: 1` outside, sun through skylights | `exp` 1.05, `key` 0.106 | 8 overhead lights radius 12, `volDen` 0.08 beams, `gi` 6 × 3 × 9, box `refl`, polished floor (m 1 variant 3) |
| Big warehouse from above (`logistics`) | daylight sun from high | `exp` 0.88, `key` 0.356 | `shadow: { n: 3, far: 190 }`, `gi` 9 × 2 × 9, `ao` 1.2, `aoR` 1.6, `dof` 0.4 to 0.8 |
| Bright day exterior (`classroom`) | `atmo: 1`, `mie` 1.1, `cloudCov` 0.45, `cloudSh` 0.4 | `exp` 0.82, `key` 0.59 | `shadow: { n: 3, far: 80 }`, `gi` over the area, `refl`, `con` 1.1 |
| Late afternoon meadow (`trees`) | `atmo: 1`, low sun [0.75, 0.2, 0.35], `mie` 1.3, `cloudCov` 0.4 | `exp` 0.92, `key` 0.28 | `shadow: { n: 3, far: 170, ext: 30 }`, `volDen` 0.0025, GPU grass + `meadow` terrain, trees, people |
| Dark hall with LEDs (`build`) | black sky, weak key | `exp` 1.3, `bloom` 1.2, `key` 0.0078 | ambient `sky` 0.06 so shapes stay visible, LED strips (m 4) emission about 2.5, `streak` 0.5 |
| Stage and crowd (`concert`) | black sky | `exp` 1.2, `bloom` 1.6, `key` 0.0096 | coloured key lights with `shadowLights`, beam `spots`, `volDen` 0.04 haze, box `refl` over the hall |
| Night aerial of lights (`nation`) | `atmo: 1, night: 1, alt: 3`, `stars` 0.9, `ocean: 1` | `exp` 1.25, `bloom` 1.6 | `ao: 0`, points 0.07 to 0.16 units, coast dots 0.32, relief mesh |
| Day office (office: `morning`, `blinds`) | `atmo: 1`, sun through the window wall | `exp` 1.0, `key` 0.087 to 0.2 | `shadow: { n: 3, far: 40 }`, `gi` 8 × 3 × 5, box `refl`, 3 cool ceiling lights radius 6, `volDen` 0.008; blinds (slats with gaps) for striped sun |
| Night desk lamp (office: `night`) | `atmo: 1, night: 1` | `exp` 1.75, `key` 0.014 to 0.017 | the lamp as a point light with `shadowLights` and a `spots` cone, a weak blue point light for the screens |
| Blue-hour city (office: `dawn`) | `atmo: 1`, sun 2° below the horizon (`sunDir` y -0.04), `sunCol` about 0.06 | `exp` 1.6, `key` 0.0245 | `dof` 0.15, lit windows (m 2), traffic and street lamps as points |
| Data centre (office: `dc`) | black sky | `exp` 1.3, `bloom` 1.2, `key` 0.065 | 4 lights radius 6 over the aisle, server LEDs as points, polished tiles (m 1 variant 3) with `refl` |

- Dark materials in linear light are darker than they look in hex: asphalt `#2c2d32`, not `#141519`.
- Emission: windows 2 to 7, screens 3 to 5, LED strips about 2.5, lamp heads up to 10. Above that, bloom floods the frame.
- `dof` (tilt-shift) on wide shots and dioramas; lower it for close-ups that need detail.
- Keep a clear area where the words go (left, lower third) and bottom-right for the ledger.
- Make the terrain big enough that its edge never shows; a dark band on the horizon means the camera sees past it.

## 6. Sound

- Each scene gets a bed (room tone, sea, road, birds), a chord progression and a few events tied to picture moments (lights on = bell, box lands = thud, big reveal = boom, car or sign passes = whoosh).
- Build energy across the film: piano and pads early, a pulse in the travel scenes, drums when things are built, a song or crowd at the high point, then gentle again for the return.
- Time events from the same numbers the picture uses (an `on` time in geometry and a bell at that time in `sound`).
- Pads around 0.025, bells 0.01 to 0.04, drums 0.1 to 0.3. The compressor is there for safety, not for loudness.

## 7. Checking frames and speed

**Serving.** Serve the project folder on localhost only, in the background: `python -m http.server 8123 --bind 127.0.0.1` (bind to 127.0.0.1; some sandboxes refuse a server on all interfaces). Fonts do not load from `file://` in the unbuilt version; the built single file works from `file://`, but browser automation may block `file://` URLs, so check the build over http too (`/dist/<name>.html`).

**Looking.**

- Contact sheets: `src/index.html?mute&q=0.5&sheet=room:3,room:14,room:28,...`, at most 9 frames (more come out black). Every scene at start, middle and end, and every transition about 1 s into the new scene.
- Full frames: `?mute&still&clean&at=scene:sec` (wait about 8 s: the engine settles TAA and the probes bake at load). Without `clean` to check words and ledger (the ledger slides in over 1.4 s).
- Details: `?look=x,y,z,tx,ty,tz,fov&env=dof:0` puts the camera anywhere in the `?at` scene: look at people, plants, cars and signs from 2 to 5 m, and from the film's real camera distance. Fix what looks wrong at the distance the film actually shows it first.
- Light experiments without editing: `?env=exp:1.2,volDen:0.01,sunDir:0.5|0.3|0.2`.
- Check the browser console after the first load: shader compile errors print the numbered source; there must be no errors or warnings.
- After editing a module or the engine, look in a fresh browser context (in Playwright, `page.context().browser().newContext()` for each check, then close it). The preview server lets the browser reuse old files, so a page in the same context can show the code from before the edit; turning the cache off in DevTools is not enough.
- Screenshots from browser automation land relative to its own working folder (often the repository root, not the film folder); keep them in a git-ignored folder and move them out when done.
- Window hidden behind others? Some browsers throttle it to 1 fps; frames still render correctly, but never trust timings from it.

**Exposure.** On a still frame of each lit scene, run `F.meter()` in the console (after a few frames; it returns the frame's log-average luminance, a small positive number such as 0.03 at night or 0.3 by day) and put the result in that scene's `env.key`; then `ae` 0.3 to 0.6 keeps exposure steady while the camera moves.

**Speed.** Benchmark inside the page, not with frame timings:

```js
const gl = F.ext.gl, px = new Uint8Array(4), sc = SCENES.find(s => s.id === 'street');
const run = k => { F.render(sc, 10 + k * 0.016, null, 0, 0, null, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
for (let i = 0; i < 5; i++) run(i); const t0 = performance.now(); for (let i = 0; i < 20; i++) run(i); (performance.now() - t0) / 20;   // ms per frame
```

The 1-pixel `readPixels` forces the GPU to finish (`gl.finish()` does not block in Chrome); advancing time each frame keeps per-frame work (bone matrices, ocean FFT) honest. Budget at 1440 × 810 on a laptop iGPU: about 25 ms or less per scene (the example film: 7 to 23 ms); the render scale drops by itself on slower machines. Compare against the previous build when a change adds cost.

**Sound.** Test with a real click (a user gesture): click Sound, then confirm `A.on` is true and the console is clean. You cannot hear the result; say so in the handover.

## 8. Pitfalls already hit

Fixed in the engine (do not reintroduce if you edit it):

- `pow()` of a negative number gives NaN on D3D, and bloom spreads NaN into big white blobs. Clamp before `pow`. The post chain also replaces NaN and Inf with black.
- Constant loops are fully unrolled by the D3D compiler: a big shader with a long constant loop took 100 s to compile and lost the context. Pass long loop bounds as uniforms.
- Point-light falloff is relative to the light's radius, so the same numbers work in a 5 m room and on a 1 km motorway.
- Per-object GPU passes (people's bones, the ocean) run inside draw calls and must save and restore the framebuffer, viewport, depth test, blend and scissor; they run once per frame, cached on the scene time.
- During probe bakes the shadow passes run before a camera exists (`R.cam` undefined there).

Avoid in scenes:

- Two faces in the same plane flicker (z-fighting). Put a shopfront, sign or glass at least 0.03 to 0.05 in front of the wall.
- Far-away points go dim because of the minimum pixel size. Make distant lights bigger rather than brighter.
- Glow points have no direction: headlight glows on a car seen from behind show through it. Give a car driving away only tail-light points.
- Thin geometry built from boxes (wires, cables) must step finely: a sagging wire needs a segment every 1 to 2 cm of height change, or it reads as a staircase ribbon.
- A camera looking straight down needs `up: [0, 0, -1]`. A camera below the terrain shows the ground from underneath: check `F.H` under it.
- Text quads are one-sided in meaning: seen from behind they read mirrored. Signs need one quad per face.
- A font used in the scene but missing from the list at the top of `main.js` renders in a fallback face.
- Bright flash or dissolve transitions can white out the frame; keep `flash` colours below 1.
- A burning-paper look in dissolves reads as destruction; keep the edge glow thin.
- Browsers block sound until a click. The Sound button handles people; `play.cmd` (with its own browser profile) handles unattended screens.
- `rays` above about 0.3 at sunset tints the frame green-yellow.
- Optional `<script>` tags for files that do not exist give 404s in the unbuilt preview: add `assets.js` and `map.js` tags only when those files are there.
- A camera straight behind a seated person's head hides their screen. Frame over the shoulder, 0.3 to 0.5 m to the side.
- A pose swap (one handle replaced by another) pops in view. Swap while the camera looks away or something passes in front (`references/modules.md`, people).
- A camera passing in front of a seated person shows their face up close. Move behind or beside people, or pass them at 3 m or more.
- Floor and ceiling slabs bigger than the facade stick out in outside shots. Keep slabs inside the facade's footprint, and end the facade box under the slab, not inside it.
- Glow points behind a surface are hidden (points test depth). Move them a few mm in front of it (server LEDs 4 mm in front of the panel).
- Two mesh surfaces in the same place flicker. Move one 2 to 3 mm in (a lamp shade's inner wall, a sticky note over a screen image).
- Tilt-shift (`dof`) blurs the top of wide exterior shots. Turn `dof` down (0.15 or less) for wide exteriors.
- A tall narrator panel covers the subject. About 300 units high is enough (the terminal window add-on is 455 x 300).
- Buildings across the street taller than an upper-floor office stop a low sun (morning, golden hour) from ever reaching it. Keep the near row lower than the floor and let rows further back rise to the skyline.
- From an upper floor, a flat ground plane running to the horizon reads as a desert. Fill the view with rows of buildings (or terrain) out to the haze.

## 9. The quality bar

The target is a film people take for a real, well-shot place, at every distance the camera actually shows. Before handing over, every scene should pass this list:

- **Light is physical.** Outdoors uses `atmo: 1` (and volumetric clouds by day). Interiors and streets have irradiance probes (`gi`) and a reflection probe (`refl`). Key point lights (lamps, stage lights, desk lamps) cast spot shadows. Haze is real (`volDen` with `spots` for cones), not drawn beams. `key` is measured.
- **Surfaces read up close.** Use the procedural materials (brick, timber, polished concrete, cardboard, facades with rooms) rather than plain colours; wet ground at night with `mirror`; glossy things reflect something.
- **Living things are modules, not boxes.** People from `people.js` (lod 0 within about 40 m, lod 1 for crowds), plants and grass from `foliage.js`, cars from `vehicles.js`, props from `props.js`. Plants in a field sit in grass (`F.grass` + `meadow` terrain), not on bare green. Anything the modules do not cover (an animal, a boat, a local plant, a machine) is built to the same standard, not left as boxes.
- **The world is dressed.** A street has poles and wires, signs, bins, a parked car or a moving one; a room has things on the desk; a field has variation (tussocks, spray spots round plantings, a few dry blades). Empty places look like renders.
- **Small things near the camera are round meshes, not boxes.** Mugs, lamp shades, a mouse, fruit, stones: `W.cup`, `W.shade`, `W.ell` (engine API section 11) or a module. Within 1 to 2 m a box reads as a box.
- **Screens show real app content that changes with the story.** Canvases at the glass's shape with the layout, type and colours of the kind of app, crossfading as the scene moves on (engine API section 6), never a flat glowing rectangle.
- **People look right from behind.** A short neck with the shoulders rising to it, standing and seated; check a close-up from behind at about 1.5 m.
- **Nothing breaks the illusion at the camera's real distance.** Walk every scene with `?look` at 2 to 5 m from the main subjects. Known weak spot: faces closer than about 3 m (eyes are painted); frame people from further away or from behind.
- **The horizon is closed.** No terrain edge, no void past the end of a street.
- **Clean and fast enough.** Console clean, every transition looked at, speed measured (section 7).
