#!/usr/bin/env python3
"""Check that every file in the repository has copyright and license information.

The GitHub Action runs `reuse lint` (REUSE 3.3) and stops the deploy if any file is missing it, as happened
when assets/maze/Positions.csv was added without an entry in REUSE.toml. Run this before pushing:

- with `reuse` installed (pip install reuse==6.3.0), it runs `reuse lint` itself, exactly as the Action does;
- without it, it does the same coverage check here: every tracked or new (not ignored) file must match a path in
  REUSE.toml, carry its own SPDX license and copyright tags, or have a `<file>.license` beside it.

New file types or folders: add an [[annotations]] entry to REUSE.toml with the file's copyright holder and license.

Run from the repository root: python tools/check_licenses.py
SPDX-License-Identifier: MIT
"""
import json, os, re, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def run_reuse():
    """Run `reuse lint` if it is installed; return its exit code, or None if it is not installed."""
    exe = shutil.which('reuse')
    cmd = [exe, 'lint'] if exe else None
    if not cmd:
        try:
            import reuse  # noqa: F401
            cmd = [sys.executable, '-m', 'reuse', 'lint']
        except ImportError:
            return None
    return subprocess.run(cmd, cwd=ROOT).returncode


def annotation_paths():
    """The path patterns of REUSE.toml's [[annotations]] (a small reader, as tomllib needs Python 3.11)."""
    text = open(os.path.join(ROOT, 'REUSE.toml'), encoding='utf-8').read()
    pats = []
    for m in re.finditer(r'^path\s*=\s*(\[.*?\]|"[^"]*")', text, re.M | re.S):
        v = json.loads(m.group(1))
        pats += v if isinstance(v, list) else [v]
    return pats


def glob_regex(pat):
    """REUSE.toml globs: **/ matches any folders (or none), ** anything, * within one folder, \\* a literal star."""
    out, i = '', 0
    while i < len(pat):
        if pat.startswith('\\*', i): out += re.escape('*'); i += 2
        elif pat.startswith('**/', i): out += '(?:.*/)?'; i += 3
        elif pat.startswith('**', i): out += '.*'; i += 2
        elif pat[i] == '*': out += '[^/]*'; i += 1
        else: out += re.escape(pat[i]); i += 1
    return re.compile(out + r'\Z')


def repo_files():
    out = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
                         cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8')
    return sorted({f for f in out.split('\0') if f and os.path.isfile(os.path.join(ROOT, f))})


def has_tags(path):
    try:
        data = open(path, 'rb').read()
    except OSError:
        return False
    return b'SPDX-' + b'License-Identifier:' in data and b'SPDX-' + b'FileCopyrightText:' in data


def uncovered():
    regs = [glob_regex(p) for p in annotation_paths()]
    files = repo_files()
    have = set(files)
    missing = []
    for f in files:
        if f.startswith(('LICENSES/', '.reuse/')) or f in ('REUSE.toml',) or f.endswith('.license') \
                or f in ('LICENSE', 'COPYING') or f + '.license' in have:
            continue
        if any(r.match(f) for r in regs) or has_tags(os.path.join(ROOT, f)):
            continue
        missing.append(f)
    return missing


if __name__ == '__main__':
    code = run_reuse()
    if code is not None:
        sys.exit(code)
    missing = uncovered()
    if missing:
        print('Files with no copyright and license information (the GitHub Action would fail):')
        print('\n'.join(' - ' + f for f in missing))
        print('Add each to an [[annotations]] entry in REUSE.toml, or give the file its own SPDX tags.')
        sys.exit(1)
    print('Licenses OK: every file is covered by REUSE.toml or its own SPDX tags (install reuse for the full check).')
