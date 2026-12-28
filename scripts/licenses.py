#!/usr/bin/env python3
"""Writes THIRD-PARTY-LICENSES.txt again. Use it after changing the pieces of the engine: python3 scripts/licenses.py"""
import glob, json, os, subprocess
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
targets = ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'x86_64-unknown-linux-musl', 'aarch64-unknown-linux-musl', 'x86_64-pc-windows-msvc']
used = {}
for t in targets:
    m = json.loads(subprocess.check_output(['cargo', 'metadata', '--locked', '--format-version', '1', '--filter-platform', t], cwd=f'{root}/engine'))
    by, deps = {p['id']: p for p in m['packages']}, {n['id']: n['deps'] for n in m['resolve']['nodes']}
    todo = [m['resolve']['root']]
    while todo:   # what only the tests or the build use is not in the program
        for d in deps[todo.pop()]:
            if d['pkg'] not in used.get(t, {}) and any(k['kind'] is None for k in d['dep_kinds']):
                used.setdefault(t, {})[d['pkg']] = by[d['pkg']]
                todo.append(d['pkg'])
pieces = sorted({k: p for u in used.values() for k, p in u.items()}.values(), key=lambda p: (p['name'], p['version']))
full = lambda p: f"{p['name']} {p['version']}"
texts, bare = {}, []
for p in pieces:
    d = os.path.dirname(p['manifest_path'])
    files = sorted(f for f in glob.glob(f'{d}/*') if os.path.isfile(f) and os.path.basename(f).upper().startswith(('LICENSE', 'LICENCE', 'COPYING', 'UNLICENSE')))
    mit = [f for f in files if 'MIT' in os.path.basename(f).upper()]
    pick = (mit or files)[:1] + [f for f in files if 'UNICODE' in os.path.basename(f).upper()]
    if not pick: bare.append(p)
    for f in pick: texts.setdefault(open(f, encoding='utf-8').read().strip(), []).append(full(p))
line = '=' * 78
out = ['Agent Plainsight is MIT licensed (see LICENSE). The program includes these open source pieces, with thanks to their authors.\n'] + [f"- {full(p)}: {p['license']}" for p in pieces]
for text, who in sorted(texts.items(), key=lambda x: x[1]): out.append(f"\n{line}\n{', '.join(who)}\n{line}\n\n{text}")
MIT = open(f'{root}/LICENSE').read().split('\n\n', 2)[2].strip()
for p in bare:   # published without the file: the standard text, with their own page
    if 'MIT' not in p['license']: raise SystemExit(f"{full(p)} has no licence file and is not MIT: look at it by hand")
if bare: out.append(f"\n{line}\n{', '.join(map(full, bare))} ({', '.join(sorted({p['repository'] or '' for p in bare}))})\n{line}\n\nMIT License\n\nCopyright (c) their authors\n\n{MIT}")
open(f'{root}/THIRD-PARTY-LICENSES.txt', 'w').write('\n'.join(out) + '\n')
print(len(pieces), 'pieces,', len(bare), 'without their own file')
