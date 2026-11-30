// Inline fonts and scripts into one self-contained file: dist/<folder name>.html
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const out = `dist/${basename(root)}.html`;
const src = p => readFileSync(join(root, p), 'utf8');

const fontCss = src('fonts/fonts.css').replace(/url\(([^)]+\.woff2)\)/g, (_, f) =>
  `url(data:font/woff2;base64,${readFileSync(join(root, 'fonts', f)).toString('base64')})`);

let html = src('src/index.html')
  .replace('<link rel="stylesheet" href="../fonts/fonts.css">', () => `<style>\n${fontCss}</style>`)
  .replace(/<script src="([^"]+)"><\/script>\n?/g, (_, f) => {
    // optional files (assets.js, map.js, add-on modules) may be absent; scenes check with HAS() and fall back
    if (!existsSync(join(root, 'src', f))) { console.log(`skipped (optional, not in src/): ${f}`); return ''; }
    return `<script>\n${src('src/' + f).replace(/<\/script/gi, '<\\/script')}\n</script>\n`;
  });

if (/src="[^"]+\.js"|href="\.\.\//.test(html)) throw new Error('unresolved external reference left in output');
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, out), html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`);
