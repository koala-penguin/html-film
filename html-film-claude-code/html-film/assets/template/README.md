# Film title

One line: what the film is about, who it is for, and how long one loop runs.

- **Play:** open `dist/<folder name>.html` in Chrome, Edge or Firefox. One self-contained file (fonts, scripts, styles and any photos inside), works offline. Copy just that file anywhere.
- **Controls:** move the mouse, touch, or press a key and a bar appears top-right: Sound on/off, speed (0.5×, 1×, 1.5×, 2×) and time left in the loop. It hides after 3 seconds. Clicking Sound also unblocks the browser's sound.
- **Facts and sources:** `SOURCES.md` (check the rows marked CHECK before showing it in public).
- **Needs:** a browser with WebGL2 and float render targets (any current Chrome, Edge or Firefox on a desktop or laptop GPU). Without WebGL2 a plain title card shows.
- **Fonts:** Fraunces and IBM Plex, under the SIL Open Font License 1.1 (`fonts/OFL-*.txt`).

## Screens with nobody touching them (sound)

Browsers block sound until someone clicks. For an unattended screen, double-click `play.cmd`: it opens the film fullscreen in Chrome (or Edge) with sound allowed. Alt+F4 to exit. Or set it once in the browser:

- Edge: `edge://settings/content/mediaAutoplay` set to Allow.
- Chrome: policy `AutoplayAllowed` = 1 (ask IT on managed machines).
- Firefox: `about:config`, `media.autoplay.default` = 0 and `media.autoplay.block-webaudio` = false.

## Edit

| File | What is in it |
| --- | --- |
| `src/scenes.js` | The film: each scene's geometry, light (`env`), camera, words (`say`), ledger lines (`print`) and sound |
| `src/engine.js` | WebGL2 renderer: physical sky and clouds, shadows, irradiance and reflection probes, volumetric light, TAA, grade |
| `src/water.js`, `foliage.js`, `people.js`, `vehicles.js`, `props.js` | Add-on modules: FFT ocean, plants and grass, people, cars, props |
| `src/audio.js` | Generated soundtrack and sound effects |
| `src/world.js` | Shared builders (simple figures, curves, small round props such as mugs and lamp shades as one mesh) |
| `src/main.js` | Timeline, words, ledger, controls, loop |
| `assets-src/` + `tools/make-assets.py` | Optional photos and logo the user supplied, packed into `src/assets.js` |

Rebuild after editing: `node build.mjs`. After changing photos: `python -I tools/make-assets.py`, then rebuild.

Preview while editing: `python -m http.server 8123 --bind 127.0.0.1` in this folder, then open `http://127.0.0.1:8123/src/index.html`. Dev-only URL params:

| Param | Does |
| --- | --- |
| `?at=scene:10` | start at second 10 of that scene |
| `?still` | freeze time |
| `?clean` | hide words, ledger and controls (render only) |
| `?look=x,y,z,tx,ty,tz,fov` | fix the camera of the `?at` scene |
| `?env=key:value,key:a\|b\|c` | override that scene's light settings |
| `?sheet=scene:5,scene:12` | contact sheet of up to 9 frames |
| `?speed=3`, `?mute`, `?q=0.5`, `?hud`, `?notaa` | speed, silence, fixed render scale, stats and GPU time, old MSAA path |
