"""Check, package and demo-build the html-film skill.

    python scripts/package.py            # check + zips + demo
    python scripts/package.py --check    # only check that the two variants are in sync

1. Check: html-film-claude-code/ and html-film-claude-ai/ must be identical except for SKILL.md.
2. Zips: dist/html-film-claude-code.zip and dist/html-film-claude-ai.zip, each holding one html-film/ folder
   (the claude.ai zip is the file to upload in claude.ai; the Claude Code zip unpacks into ~/.claude/skills/).
3. Demo: builds the starter film from the template into docs/index.html (the GitHub Pages demo).
"""
import filecmp, io, os, shutil, subprocess, sys, tempfile, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VARIANTS = ['html-film-claude-code', 'html-film-claude-ai']
ONLY_DIFF = {'SKILL.md'}


def files(base):
    out = []
    for d, dirs, fs in os.walk(base):
        dirs[:] = sorted(x for x in dirs if not x.startswith('.') and x not in ('dist', 'node_modules', '__pycache__'))
        out += [os.path.relpath(os.path.join(d, f), base).replace(os.sep, '/') for f in sorted(fs) if not f.startswith('.')]
    return out


def check():
    a, b = (os.path.join(ROOT, v, 'html-film') for v in VARIANTS)
    fa, fb = set(files(a)), set(files(b))
    problems = [f'only in {VARIANTS[0]}: {f}' for f in sorted(fa - fb)] + [f'only in {VARIANTS[1]}: {f}' for f in sorted(fb - fa)]
    problems += [f'differs: {f}' for f in sorted(fa & fb) if f not in ONLY_DIFF and not filecmp.cmp(os.path.join(a, f), os.path.join(b, f), shallow=False)]
    if problems:
        sys.exit('The two variants must match except for SKILL.md. Copy your change to both:\n  ' + '\n  '.join(problems))
    print(f'check ok: {len(fa)} files, only SKILL.md differs')


def zips():
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    for v in VARIANTS:
        base = os.path.join(ROOT, v, 'html-film')
        out = os.path.join(ROOT, 'dist', v + '.zip')
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
            for f in files(base):
                z.write(os.path.join(base, f), 'html-film/' + f)
        print(f'dist/{v}.zip  {os.path.getsize(out) // 1024} KB')


def demo():
    tmp = tempfile.mkdtemp()
    try:
        proj = os.path.join(tmp, 'starter-film')
        shutil.copytree(os.path.join(ROOT, VARIANTS[0], 'html-film', 'assets', 'template'), proj)
        subprocess.run([sys.executable, os.path.join(proj, 'tools', 'build.py')], check=True, cwd=proj)
        html = io.open(os.path.join(proj, 'dist', 'starter-film.html'), encoding='utf-8', newline='').read()
        html = html.replace('<title>Film title</title>', '<title>html-film: starter film</title>', 1)
        os.makedirs(os.path.join(ROOT, 'docs'), exist_ok=True)
        io.open(os.path.join(ROOT, 'docs', 'index.html'), 'w', encoding='utf-8', newline='').write(html)
        print('docs/index.html (demo)')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    check()
    if '--check' not in sys.argv:
        zips()
        demo()
