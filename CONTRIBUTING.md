# Contributing

Thanks for helping. Good contributions: new add-on modules (animals, boats, buildings, weather, interiors), engine fixes and speed-ups, better frame and speed checks, clearer docs, and support for agents other than Claude.

## How changes get in

Nobody pushes to `main` directly except the maintainer. Everyone else:

1. Fork the repository and create a branch for your change.
2. Open a pull request against `main`. Fill in the checklist in the template.
3. CI runs the checks below. One approving review from a maintainer is required, and every review conversation must be resolved, before the pull request can be merged.

Looking for something to do? [Issue #1](https://github.com/koala-penguin/html-film/issues/1) lists the open tasks, and issues labelled [good first issue](https://github.com/koala-penguin/html-film/labels/good%20first%20issue) are small and self-contained. Comment on an issue before you start so nobody doubles up.

For bigger changes (a new module, an engine change, support for another agent), open an issue first so we can agree on the approach. The issue forms ask for what we need.

## The two copies

`html-film-claude-code/html-film/` and `html-film-claude-ai/html-film/` must be identical except for `SKILL.md`. Make your change in one, copy it to the other, then run:

```bash
python scripts/package.py --check
```

## Try a change

```bash
cp -r html-film-claude-code/html-film/assets/template ./my-test-film
cd my-test-film
node build.mjs                      # or: python tools/build.py
python -m http.server 8123 --bind 127.0.0.1
```

Open `http://127.0.0.1:8123/src/index.html`. Useful URL endings (all listed in the template's README):

- `?mute&q=0.5&sheet=meadow:5,street:8,room:10`: a contact sheet of up to 9 frames
- `?mute&still&clean&at=street:8`: one frame, no words
- `?look=x,y,z,tx,ty,tz,fov&env=dof:0`: put the camera anywhere

## Pull requests

- Keep the engine and modules free of libraries and network requests: a film must work offline as one file.
- Keep the console clean (no errors, no warnings) and note the speed of any scene you made heavier (craft notes, section 7).
- For anything visual, attach a contact sheet or before/after frames.
- Examples and docs use **fictional** companies and people only. No real logos, faces, quotes or private details.
- On-screen words in examples follow the skill's style: short, plain, no em dashes.
- Run `python scripts/package.py` before a release; it rebuilds the zips in `dist/` and the demo in `docs/index.html`.

By contributing you agree that your contribution is licensed under the MIT License of this repository.
