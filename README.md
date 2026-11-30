# html-film

**An agent skill that makes self-running cinematic films as one offline HTML file.** Live WebGL2 3D, rendered in the browser at game quality, with on-screen words, a narrator device, a generated soundtrack and quiet controls. About any subject (a company or product, a person, a place, an event, a science or nature topic, a lesson, a made-up story), set anywhere, in any era and language. Made for screens and kiosks, events, classrooms, intranets and the web.

Ask your agent for *"a 3-minute film about the history of our bakery for the shop window"* and it asks a few questions, researches the facts (with sources), proposes a concept, builds the scenes, checks the frames, and hands over a single `.html` file plus a fact sheet.

**[▶ Watch the starter film live](https://koala-penguin.github.io/html-film/)** (Chrome, Edge or Firefox on a desktop GPU)

![A meadow in late-afternoon sun with walking people, rendered live in the browser](docs/images/starter-meadow.jpg)

![A wet night street under sodium lamps, rendered live in the browser](docs/images/starter-street.jpg)

## What you get

- **One self-contained file**, usually under 2 MB: fonts, scripts and photos inlined. Works offline, plays by itself, loops.
- **A real renderer, no libraries:** physical sky and volumetric clouds, cascaded and spot shadows, irradiance and reflection probes, volumetric light, wet roads with reflections, temporal anti-aliasing, filmic grade.
- **Procedural worlds:** people who walk and work, trees, plants and GPU grass, cars, props, an FFT ocean, and a map add-on that draws any coastline, real or invented, as a night relief map. A starting set, not a limit: the agent builds new geometry for anything else a story needs.
- **Words in the world:** short lines on screen, signs and floor markings in the scene, and a narrator device that prints the figures (a receipt, a logbook, a ticket: whatever suits the topic).
- **A generated soundtrack:** beds, chords, bells, drums and effects timed to picture moments. Sound, speed and time-left controls appear when someone moves the mouse.
- **Facts you can check:** every figure on screen has a row in `SOURCES.md` with its source; doubtful ones are marked CHECK. The skill never invents a figure.
- **Accessible by default:** screen-reader live region for the words, reduced-motion respected, keyboard controls.

## Every film is new

The engine and its modules are tools. The starter scenes, the bundled example film, the receipt, the palette and the default fonts are **references, not a house style**. The skill tells the agent to design each film from its own topic: its own concept and motif, its own places and geometry, its own narrator device, colours, type and score, and to build new geometry or modules when a story needs something the engine cannot draw yet. Nothing ties a film to one kind of topic, one country or one set of objects.

The example film in `references/` ("One Light", 14 scenes) is about **Fernwick Computers, a fictional repair company** in an invented island country. Its people, stores, quotes, figures and map are invented to show techniques and the fact-sheet format. Here are frames from it:

![Contact sheet: night street, workshop room, sunset coast, warehouse, timeline road, big warehouse from above, repair bench, classrooms](docs/images/example-sheet-1.jpg)

![Contact sheet: night map of an invented country lighting up, concert, tree planting, back to the street, finale](docs/images/example-sheet-2.jpg)

## Install

There are two copies of the skill. They are identical except for `SKILL.md`, which is tuned for where it runs.

### Claude Code

```bash
curl -L -o html-film.zip https://github.com/koala-penguin/html-film/releases/latest/download/html-film-claude-code.zip
unzip html-film.zip -d ~/.claude/skills/
```

Or clone and copy: `cp -r html-film-claude-code/html-film ~/.claude/skills/`. On Windows the folder is `%USERPROFILE%\.claude\skills\`. Then ask for a film, or run `/html-film`.

Claude Code can check frames, close-ups, exposure and speed itself when the [Playwright MCP server](https://github.com/microsoft/playwright-mcp) is connected. Building needs Node (or Python, via `tools/build.py`).

### claude.ai

Download [`html-film-claude-ai.zip`](https://github.com/koala-penguin/html-film/releases/latest/download/html-film-claude-ai.zip) and upload it as a skill in claude.ai (Settings, Capabilities, Skills). Code execution must be on. The claude.ai sandbox has no GPU browser, so the agent checks code and builds, then gives you exact links to look at frames on your own computer.

### Other agents

Today the skill is written and tested for Claude. It is a plain folder with a `SKILL.md`, so agents that load `SKILL.md` skills may already manage with the Claude Code copy. First-class support for other providers is on the [roadmap](#roadmap); reports and pull requests are welcome.

## How it works

1. **Ask:** at most four simple multiple-choice questions (audience, length, where the facts come from, logo or photos).
2. **Facts:** research public sources and write `SOURCES.md` as it goes.
3. **Concept:** find the one small physical detail the film is built around, the narrator device and the returning motif; show a one-table outline and ask "Build this?".
4. **Build:** copy the engine template into a project folder and write new scenes in `src/scenes.js`.
5. **Check:** contact sheets, full frames and close-ups, measured exposure, an in-page speed benchmark, a clean console.
6. **Hand over:** `dist/<film-name>.html`, `SOURCES.md`, a README and `play.cmd` for unattended screens with sound.

It can also change a film it made before (words, facts, a scene, length).

## Repository layout

```text
html-film-claude-code/html-film/   the skill for Claude Code (and other SKILL.md agents)
html-film-claude-ai/html-film/     the same skill, SKILL.md tuned for the claude.ai sandbox
  SKILL.md                         the workflow the agent follows
  references/                      engine API, modules, craft notes, the fictional example film and fact sheet,
                                   and office recipes (example-office-scenes.js)
  assets/template/                 the engine, add-on modules, fonts, build scripts and a 3-scene starter film
  assets/addons/map.js             optional map of any land, from the film's own outline
  assets/addons/terminal-log.css   optional narrator restyled as a terminal window, for software topics
scripts/package.py                 checks the two copies match, builds the release zips and the demo page
docs/                              README images and the live demo (GitHub Pages)
```

## Roadmap

1. **Quality without a ceiling.** Keep raising the realism of everything the engine draws (people up close, faces and hands, cloth, water, weather, interiors, cities) until any frame holds up at any distance. ([Open issues](https://github.com/koala-penguin/html-film/labels/roadmap%3A%20quality))
2. **Any scene from a plain request.** Ask for "a fishing village at dawn" or "a server room at 3 a.m." and get it, without careful prompt engineering: more building blocks (buildings, vehicles, animals, interiors, weather), smarter scene assembly, and quality checks the agent runs on its own. ([Open issues](https://github.com/koala-penguin/html-film/labels/roadmap%3A%20any%20scene))
3. **Any agent, any model.** The same skill working across providers ([open issues](https://github.com/koala-penguin/html-film/labels/roadmap%3A%20any%20agent)):
   - [x] Claude: Claude Code and claude.ai
   - [ ] Google Gemini: Antigravity
   - [ ] OpenAI ChatGPT: Codex
   - [ ] Local LLMs

**Want to help?** [Issue #1](https://github.com/koala-penguin/html-film/issues/1) lists every open task, each with where to start in the code and when it counts as done. New here? Try a [good first issue](https://github.com/koala-penguin/html-film/labels/good%20first%20issue). Comment on the issue you take so nobody doubles up, then send a pull request.

## Contributing

Contributions are welcome: new modules (animals, boats, buildings, weather), engine improvements, better checks, support for more agents. Changes go through pull requests and need one approving review before they are merged. See [CONTRIBUTING.md](CONTRIBUTING.md) for how, and [issue #1](https://github.com/koala-penguin/html-film/issues/1) for what to work on.

## License

[MIT](LICENSE) for the skill, engine and docs. The bundled fonts, [Fraunces](https://github.com/undercasetype/Fraunces) and [IBM Plex](https://github.com/IBM/plex), are under the SIL Open Font License 1.1 (license files next to them in `assets/template/fonts/`).
