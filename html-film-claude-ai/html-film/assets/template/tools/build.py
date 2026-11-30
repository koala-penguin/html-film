# Python twin of build.mjs (same output byte for byte), for environments without Node:
# inlines fonts and scripts into one self-contained file: dist/<folder name>.html
# Run from the project folder:  python3 tools/build.py
import base64, io, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
read = lambda p: io.open(os.path.join(root, p), encoding='utf-8', newline='').read()

font_css = re.sub(r'url\(([^)]+\.woff2)\)', lambda m: 'url(data:font/woff2;base64,' + base64.b64encode(open(os.path.join(root, 'fonts', m.group(1)), 'rb').read()).decode() + ')', read('fonts/fonts.css'))

def script(m):
    f = m.group(1)
    if not os.path.exists(os.path.join(root, 'src', f)):
        print('skipped (optional, not in src/): ' + f)
        return ''
    return '<script>\n' + re.sub(r'</script', lambda _: '<\\/script', read('src/' + f), flags=re.I) + '\n</script>\n'

html = read('src/index.html').replace('<link rel="stylesheet" href="../fonts/fonts.css">', '<style>\n' + font_css + '</style>', 1)
html = re.sub(r'<script src="([^"]+)"></script>\n?', script, html)
if re.search(r'src="[^"]+\.js"|href="\.\./', html):
    sys.exit('unresolved external reference left in output')
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
out = 'dist/' + os.path.basename(root) + '.html'
io.open(os.path.join(root, out), 'w', encoding='utf-8', newline='').write(html)
print(f'{out}  {len(html) / 1024:.0f} KB')
