---
name: html-film
description: Make a self-running cinematic film as one offline HTML file (live WebGL2 3D) about any subject: a company, product, person, place, event, cause, lesson, science or nature topic, or a made-up story, set anywhere and in any era, for screens, kiosks, events, classrooms or the web. Use whenever the user asks for a brand film, story film, explainer, tribute, animated history, screen loop, a film like the bundled example, or a better version of a slide deck that plays by itself, or runs /html-film, even if they just say "make something like that film for X". Asks a few simple questions, researches facts with sources, designs a concept, builds every scene new on a bundled game-quality engine (physical light, shadows, haze; procedural people, plants, cars, ocean and maps, plus new geometry for anything else; words in the scene, a narrator device, generated soundtrack, controls), checks the result, and hands over a single HTML file plus a fact sheet. Also changes a film it made before. Never invents a figure.
---

# html-film

Builds a film like "One Light", the bundled example about a fictional repair company: a 1.5 to 6 minute loop of 3D scenes rendered live in the browser at game quality (physical sky and clouds, irradiance and reflection probes, cascaded and spot shadows, volumetric light, temporal anti-aliasing, filmic grade), with short lines of text, a narrator device that prints the facts (a receipt in that film), a generated soundtrack, and optional controls. It plays by itself and needs no clicks.

**Every film is new.** The engine and its modules are tools. Everything else in this skill is a reference, not a house style: the starter scenes, the example film and its fact sheet, the receipt, the palette, the default fonts, the light recipes and the sound ideas show what good looks like, not parts to reuse. For each film, design from its topic: its own concept and motif, its own places and geometry, its own narrator device (a receipt only when the topic is a shop), colours, type and score. Never hand over the starter scenes, and never re-word an example scene. When the story needs something the engine or modules cannot draw yet, build it (new geometry, a new material or module, a new effect) instead of bending the story to what already exists.

**Any subject, any place, anything in it.** Nothing here ties a film to one kind of topic, one country or one set of objects. The example happens to be a company history in an invented country; a film can as well be a product launch, a person's life, a festival, a science or nature explainer, a lesson, a cause or a piece of fiction, set anywhere on Earth (or nowhere real), in any era and any language. The modules (people, plants, cars, props, ocean, map) are a starting set, not a catalogue: animals, boats, aircraft, buildings, machines, food, other plants or anything else the story needs are made for that film.

**Running in claude.ai.** This copy of the skill runs in a claude.ai chat sandbox:

- `<skill folder>` below means the folder that holds this SKILL.md (find it with `find / -name SKILL.md -path "*html-film*" 2>/dev/null` if needed). Read files from it; build the film in a working folder of your own.
- Network access depends on the user's settings: web search may be off, and downloading packages or fonts may fail. The bundled default fonts always work; `tools/make-assets.py` works without Pillow (it then embeds images unresized).
- Build with `node build.mjs`; if Node is missing, `python3 tools/build.py` gives the same file.
- There is no browser for checking frames: Step 6 explains what to do instead.
- Deliver as downloads: the film (`dist/<film-name>.html`), `SOURCES.md`, and a zip of the whole project folder (the user needs it to change the film later).

What the user gets, in a project folder named after the film:

```text
<film-name>/
  dist/<film-name>.html   the film: one self-contained file, about 0.9 to 2 MB, works offline
  src/                    scenes.js (the film), engine.js, the add-on modules (water, foliage, people, vehicles, props),
                          audio.js, world.js, main.js, index.html; assets.js only when the user supplied photos or a logo
  assets-src/, tools/     the user's photos and logo, and make-assets.py that packs them into src/assets.js
  fonts/                  default fonts (Fraunces, IBM Plex Mono, IBM Plex Sans Condensed)
  SOURCES.md              every fact with its source; rows to check are marked CHECK
  README.md               how to play, unblock sound, edit and rebuild
  play.cmd                opens it fullscreen with sound for unattended screens
  build.mjs               src -> dist
```

Hand everything over as downloads in this chat. Do not publish it anywhere unless the user asks in that request.

## Step 1: Ask, simply

Ask once, before anything else, and only what the request does not already answer. Keep it to at most 4 short multiple-choice questions in plain words. Never ask about engine, colours, fonts, transitions, scene count or technique: decide those yourself.

Pick from:

- **Topic**, only if missing (free text).
- **Who will watch it?** General public / Customers or fans / Staff, members or students / Leaders or funders.
- **How long?** About 90 seconds / About 3 minutes / About 6 minutes.
- **Where does the content come from?** Public websites / I will send it / Internal documents (say which) / A made-up story.
- **Logo or photos to include?** No, text only (default) / Yes, I will send them.
- **Sound?** Play when the screen allows it (default) / Silent.

If the user skips something, use: general public, about 6 minutes, public websites, text only, sound when allowed. Controls (Sound, speed, time left) are always included; they stay hidden until someone moves the mouse.

If a fact source the user names needs a sign-in this session cannot do (a connector that is not authorised, an internal site), say so plainly and offer choices: they sign in and you go on, you use a source that is already connected, or you work from public sources. If an answer changes the topic (for example from one company to the general subject), redo only the parts it affects and say what was dropped (a general topic gets no company logo and no company facts).

## Step 2: Facts (or the story)

Gather the facts first and write `SOURCES.md` as you go (format in `assets/template/SOURCES.md`, worked (fictional) example in `references/example-sources.md`). Read `references/craft.md` section 4. In short: every figure on screen has a source row, conflicting or snippet-only facts are marked CHECK, nothing is invented, positive-only means no controversies and no private details. Season, era and place are facts too (the season in that hemisphere, the cars and clothes of the era, which side of the road traffic drives on, the language on signs). For a made-up story, write the story instead; `SOURCES.md` then lists only the real facts it uses (or says there are none), and invented facts are never pinned on real people, companies or places. Use web search and web fetch for public sources when they are on in this chat (if they are off, ask the user to turn on web search or to send the facts); company sites often block fetching, so rely on search-result text and mark those rows CHECK. For yearly reports and surveys, search for the newest edition first and show the year on screen with every survey figure (never mix years in one line); a PDF that web fetch returns as binary is read with pypdf (craft section 4).

## Step 3: Concept and outline (one yes/no)

Read `references/craft.md` sections 1 to 3. Find the one small physical detail the film is built around, the narrator device that fits the topic, the motif that returns, and the scene list. Every place is where the topic really happens: vary the light by time of day in the topic's own places (the same office at dawn, noon, golden hour and night) instead of adding a park, field, beach or street, and use the setting the audience expects (a staff film about work is set at work, not at home). A fact about somewhere else goes on the ledger, not into a new scene; an implied place (a data centre for a deploy) is fine when the line says why. Show the user a short outline: title, the idea in two sentences, and a table with one row per scene (what we see, the line on screen, the fact). Then ask one simple question: **Build this?** (Yes / Change something). After a yes, build to the end without more questions.

## Step 4: Set up the project

Copy the template to the project folder (default: the current working folder, `<film-name>` in kebab case; the folder name becomes the output file name):

```bash
cp -r "<skill folder>/assets/template" "./<film-name>"
```

The template is a working 3-scene starter film (meadow, night street, room); build it once (`node build.mjs`) to confirm the build works before replacing the scenes. Then delete all three (they are a demo, not part of any film) and:

- Set the `<title>` and the fallback card text in `src/index.html`, and the accent colour `--acc` (the bar before `place` lines) to suit the topic.
- **Photos or a logo from the user:** put them in `assets-src/` (`logo.svg` or `logo.png` for dark backgrounds, `logo-ink.svg` for the receipt, any photos as .jpg/.png/.webp), run `python -I tools/make-assets.py` (uses Pillow when installed to resize and compress), and add `<script src="assets.js"></script>` before `engine.js` in `src/index.html`. Scenes then use `F.img.photos[name]`, `F.img.logo`; the `logo` word kind and the ledger header `logo` key show the logo. Keep `assets.js` under about 1.5 MB.
- **A map in the film?** Copy `<skill folder>/assets/addons/map.js` into `src/`, add `<script src="map.js"></script>` after `world.js` in `src/index.html`, and give it the place's own outline: a real country or region from Natural Earth (public domain; simplify it and paste it into `scenes.js`), or an invented one. Its header lists the API (night lights, coasts, relief).
- **Language and script.** Set `<html lang>` in `src/index.html` to the film's language. The bundled faces cover Latin scripts with their accents; for any other script (Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai, Chinese, Japanese, Korean and so on) add a face that covers it, as below, and check right-to-left lines in frames.
- **Type that fits the topic.** The bundled faces are a safe offline default, not a house style. For other type, download the woff2 files (latin and latin-ext) from Google Fonts into `fonts/`, add their `@font-face` rules to `fonts/fonts.css`, add each face to the font list at the top of `src/main.js`, and change the CSS font families in `src/index.html`.
- Turn `#receipt` in `src/index.html` into the narrator device you chose (restyle or rebuild it): the receipt is only the default element. For a terminal narrator (software topics), paste `<skill folder>/assets/addons/terminal-log.css` at the end of the `<style>` block in `src/index.html`; its header shows what each `print` row becomes.

## Step 5: Write the scenes

Read `references/engine-api.md` once in full (every engine option), `references/modules.md` (people, plants and grass, cars, props, ocean) and `references/craft.md` sections 5 and 9 (light recipes and the quality bar). Borrow techniques and light recipes from `references/example-scenes.js` and, for offices and other workplaces, `references/example-office-scenes.js` (each header lists what each part shows and which recipe it holds), but never their facts, story, places or shots: every scene is built new for this topic.

Then replace the starter `src/scenes.js` with the film:

- Keep each scene self-contained: geometry made once in `build()`, every motion driven by the scene time `t`, randomness only from `F.rng`. `draw()` only draws: it runs once per render pass.
- Start each scene's `env` from the closest light recipe (craft section 5): physical sky outdoors, irradiance and reflection probes for interiors and streets, spot shadows on key lights, haze with `spots` cones, wet ground and `mirror` at night.
- Fill places with the modules, not boxes: people (`walk` with `speed`/`path`, work poses, crowds at lod 1), grass and plants, cars (a moving one with headlights at night, the steering wheel on the country's side), props. Test each with `typeof F.x === 'function'` like the starter's `HAS()`.
- People at desks use the `type` and `sit` poses (`p` 0.72 m behind the desk centre, facing it; the scene draws a 0.46 m chair and a 0.73 m desk) and `call` for a phone call. Background people more than about 4 m from the camera use lod 1.
- Small things near the camera are round meshes, not boxes: `W.cup` (mugs, pots), `W.shade` (lamp shades), `W.ell` (fruit, stones, a mouse). Screens are canvases with real app content that changes with the story (`references/engine-api.md` section 6).
- Anything no module draws yet (an animal, a boat, a bridge, a machine, a local plant, a building style): build it at the quality bar, as a lit mesh (`F.mesh`), boxes with the procedural materials, or a new module (`references/modules.md` section 7).
- Dress every place (craft section 9): signs, poles and wires, furniture, things on desks, variation in fields. Diegetic signs use generic words, never invented business names.
- Line up the words, ledger rows and sounds with picture moments (a light switching on, a box landing, a car passing).

## Step 6: Check every scene

This chat's sandbox has no browser with a graphics card, so you cannot look at rendered frames here. Do every check you can yourself, then give the user a short list of frames to look at on their own computer.

Checks you do:

- `node --check` on every file in `src/` (or read them carefully if Node is missing), then build (Step 7) and confirm the build reports a size and no "unresolved" error.
- Read every scene against `references/craft.md` sections 8 and 9 (pitfalls and the quality bar): cameras not inside walls or under the terrain (check `F.H` under outdoor cameras), terrain big enough that no edge shows, words left or centre, a light recipe from section 5 for every scene, modules used for people, plants, cars and props, every fact on screen with a `SOURCES.md` row.
- Keep `key` values from the recipe of the closest scene type; say that exposure was not measured.

Frames for the user: in the handover, give them exact links to open in Chrome or Edge on their computer, by adding these endings to the film file's address (they work on the downloaded file):

- `?mute&q=0.5&sheet=id:sec,id:sec,...`: a contact sheet of at most 9 frames. Give one link per group of scenes covering the start, middle and end of each scene, and each transition about 1 s in.
- `?mute&still&at=id:sec`: one full frame with its words and ledger.
- Plain: the whole film once, with Sound clicked on.

Ask them to send screenshots of anything that looks wrong, then fix it from those (craft section 8 lists the usual causes). After a fix, ask them to open the new download rather than a tab left open on the old file, which still shows the film from before the fix.

## Step 7: Build and hand over

1. `node build.mjs` writes `dist/<film-name>.html`. It inlines fonts, scripts and `assets.js`, and skips optional files that are absent.
2. Fill in `README.md` (title, one-line description) and finish `SOURCES.md`.
3. Zip the whole project folder (without `dist/`) as `<film-name>-project.zip`, and give the user the film, `SOURCES.md` and that zip as downloads.
4. Tell the user, briefly: where the file is, what the film is (concept, scene list in one line each), what you checked (code checks, the build, the quality-bar read-through) and what you could not (frames, exposure and speed: give the frame links from Step 6; you cannot hear the sound), the CHECK rows, any known weak spot (faces closer than about 3 m), and how to get sound (click Sound, or `play.cmd` for unattended screens).

## Changing a film you made before

When the user asks to change an existing film (words, facts, a scene's look, a new or cut scene, length, a rebuilt upload package):

1. Work in that film's project folder (in claude.ai the user uploads the project zip from the first handover; unzip it into a working folder). Read its `README.md` first (and `ROADMAP.md` or other notes if the project has them), then the part of `src/scenes.js` the change touches. If the user only has the built HTML file and not the project, say that edits need the project folder (the built file holds the same code, but rebuilding needs `src/`).
2. Facts follow Step 2: a new or changed figure needs a `SOURCES.md` row with its source; without one, leave it out or mark it CHECK and say so. Never invent a figure.
3. Make the change in `src/scenes.js` (words `say`, ledger `print`, camera, `env`, geometry). Keep scene `dur` and transition times consistent: a longer scene pushes every later scene and its sound; retime words, ledger rows and sounds that hang on picture moments. A new scene starts from the closest light recipe in `references/craft.md` section 5 and meets the quality bar in section 9. Change the engine or a module only when the request needs it; if such a change should reach future films too, tell the user so it can be copied into the skill's template.
4. New or changed photos: put them in `assets-src/`, run `python -I tools/make-assets.py`.
5. Check as in Step 6, for every scene the change touches and the transitions into and out of it; give the user frame links for those scenes. Rebuild with `node build.mjs` (or `python3 tools/build.py`).
6. Tell the user briefly what changed, what you checked, and anything left (CHECK rows, unmeasured speed). If the film is shared through an upload package (for example a zip), rebuild that too.

## Rules that always apply

- Original every time: new concept, scenes, geometry, narrator device and look for each film; the template, starter and example are references only.
- Any subject, place, era and language: nothing in the skill is tied to one country, one kind of film or one set of objects.
- Facts only from sources; a missing fact means leave it out, never fill it in.
- Words: short, plain, human. No em dashes.
- Avoid the usual brand-film moves (logo sting, timeline with dots, drone over head office, count-up dashboards, stock words). See `references/craft.md` section 1.
- No real logos, faces or buildings unless the user provides them; without a supplied logo the client's name appears as text only.
- Quality: every scene meets the bar in `references/craft.md` section 9 at the distance the camera shows it. Do not hand over a scene that still looks like boxes.
- Keep accessibility: words go to the screen-reader live region (built in), reduced-motion settings are respected (built in), controls work by keyboard (built in).
