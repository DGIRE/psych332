#!/usr/bin/env python3
"""Check every page before it is published.

- has lang, a <title>, a meta description and the site shell script (or is a ported tool page)
- has exactly one <h1> (new pages) and every <img> has alt text
- every internal link and src points at a file that exists
- no page loads analytics, Google Fonts, the Tailwind Play CDN, React development builds or Babel

Run from the repository root: python tools/check_site.py
SPDX-License-Identifier: MIT
"""
import os, re, sys
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'release', 'tools', 'tests', '.github', 'LICENSES', '_site'}
EMBEDS = {'assets/video/player.html'}  # shown inside Canvas, so without the site menu
BANNED = ['analytics.js', 'fonts.googleapis.com', 'cdn.tailwindcss.com', 'react.development.js', 'babel.min.js', 'script.google.com']

class Page(HTMLParser):
    def __init__(self):
        super().__init__(); self.links = []; self.h1 = 0; self.imgs_no_alt = 0; self.lang = False; self.title = False; self.desc = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html' and a.get('lang'): self.lang = True
        if tag == 'title': self.title = True
        if tag == 'meta' and a.get('name') == 'description' and a.get('content'): self.desc = True
        if tag == 'h1': self.h1 += 1
        if tag == 'img' and 'alt' not in a: self.imgs_no_alt += 1
        for k in ('href', 'src'):
            if k in a and a[k]: self.links.append(a[k])

problems, n_pages, n_links = [], 0, 0
for dirpath, dirs, files in os.walk(ROOT):
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    for f in files:
        if not f.endswith('.html'):
            continue
        path = os.path.join(dirpath, f); rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        text = open(path, encoding='utf-8').read(); n_pages += 1
        p = Page(); p.feed(text)
        for b in BANNED:
            if b in text: problems.append(f'{rel}: loads {b}')
        if not p.lang: problems.append(f'{rel}: missing <html lang>')
        if not p.title: problems.append(f'{rel}: missing <title>')
        if not p.desc: problems.append(f'{rel}: missing meta description')
        if rel not in EMBEDS and 'assets/js/site.js' not in text: problems.append(f'{rel}: missing the site shell (assets/js/site.js)')
        if p.imgs_no_alt: problems.append(f'{rel}: {p.imgs_no_alt} <img> without alt')
        if 'class="lede"' in text and p.h1 != 1: problems.append(f'{rel}: {p.h1} <h1> elements (expected 1)')
        for link in p.links:
            if '${' in link or link.startswith(('#', 'mailto:', 'javascript:', 'data:')):
                continue
            u = urlsplit(link)
            if u.scheme or u.netloc:
                continue
            if u.path.startswith('/psych332/'):  # absolute site paths (404.html)
                target = os.path.normpath(os.path.join(ROOT, unquote(u.path)[len('/psych332/'):]))
            else:
                target = os.path.normpath(os.path.join(dirpath, unquote(u.path)))
            if u.path.endswith('/') or u.path == '':
                target = os.path.join(target, 'index.html')
            n_links += 1
            if not os.path.exists(target):
                problems.append(f'{rel}: broken link {link}')

# Every top-level folder with pages must be copied by the deploy workflow, or it is missing from the live site.
_wf = os.path.join(ROOT, '.github', 'workflows', 'static.yml')
if os.path.exists(_wf):
    _cp = next((l for l in open(_wf, encoding='utf-8') if 'cp -r' in l and '_site/' in l), '').split()
    for d in sorted(os.listdir(ROOT)):
        if os.path.isdir(os.path.join(ROOT, d)) and not d.startswith('.') and d not in ('tools', 'tests', 'docs', 'LICENSES', 'node_modules', '_site') \
                and any('index.html' in fs for _, _, fs in os.walk(os.path.join(ROOT, d))) and d not in _cp:
            problems.append(f'{d}/: has pages but is not copied to the live site by .github/workflows/static.yml')

if problems:
    print('Site problems:'); [print(' -', x) for x in sorted(set(problems))]; sys.exit(1)
print(f'Site OK: {n_pages} pages, {n_links} internal links checked.')
