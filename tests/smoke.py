#!/usr/bin/env python3
"""Open every page in a headless browser and fail on JavaScript errors.

Usage (from the repository root):
    python -m http.server 8332 &          # serve the site
    python tests/smoke.py [--base http://localhost:8332/] [--shots DIR]

Checks each page for uncaught errors, console errors and failed requests to
this site, and that key tools finish drawing. Needs: pip install playwright;
python -m playwright install chromium.
SPDX-License-Identifier: MIT
"""
import argparse
import os
import sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# pages whose tools must finish drawing: (path, selector that appears when ready)
READY = {
    'data/genes/': '#map canvas',
    'data/receptors/': '#map canvas',
    'data/drugs/': '#map canvas',
    'data/disorders/': '#map canvas',
    'data/rhythms/': '#map canvas',
    'data/compare/': '#scatter .main-svg',
    'data/brain-3d/': '#b3[data-ready]',
    'data/human-neurophysiology/': '#hn-plots:not([hidden])',
    'data/explorer/': '#content[style*="block"], #content:not([style*="none"])',
    'this-week/': '.week',
    'info/calendar/': '#week-10',
}


THIRD_PARTY = ('drive.google.com', 'docs.google.com', 'youtube.com', 'youtube-nocookie.com')


def external(msg):
    """True for a console message raised by an embedded third-party frame, or about one."""
    if 'Permissions policy violation' in msg.text:
        return True
    url = (msg.location or {}).get('url', '') or ''
    return any(h in url for h in THIRD_PARTY) or any(h in msg.text for h in THIRD_PARTY)


def pages():
    out = []
    for dirpath, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if not d.startswith('.') and d not in ('release', 'node_modules', 'tools', 'tests', 'assets')]
        if 'index.html' in files:
            rel = os.path.relpath(dirpath, ROOT).replace(os.sep, '/')
            out.append('' if rel == '.' else rel + '/')
    return sorted(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://localhost:8332/')
    ap.add_argument('--shots', default='')
    args = ap.parse_args()
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for path in pages():
            page = browser.new_page(viewport={'width': 1280, 'height': 900})
            errors = []
            page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
            # Messages from embedded third-party viewers (the Drive PDF previews on the references page)
            # are theirs, not ours, and come and go between runs.
            page.on('console', lambda m: m.type == 'error' and not external(m) and errors.append('console: ' + m.text))
            page.on('response', lambda r: r.status >= 400 and r.url.startswith(args.base) and errors.append(f'HTTP {r.status}: {r.url}'))
            page.goto(args.base + path + ('?date=2027-01-20' if path in ('', 'this-week/', 'info/calendar/') else ''), wait_until='load')
            if path in READY:
                try:
                    page.wait_for_selector(READY[path], timeout=30000, state='attached')
                except Exception as e:
                    errors.append(f'not ready: {READY[path]} ({e.__class__.__name__})')
            if path == 'data/explorer/' and not errors:
                # Only real genes count as reference genes, and regions without fMRI data are left out, not set to zero.
                n = page.evaluate('[anchorGenes.length, metadata.anchor_genes.length, fmriData.length, noFmriRegions.length]')
                if n[0] != n[1] or n[2:] != [53, 7]:
                    errors.append(f'Data Explorer: {n[0]} reference genes ({n[1]} listed), {n[2]} regions with and {n[3]} without fMRI data')
            page.wait_for_timeout(1500)
            if args.shots:
                os.makedirs(args.shots, exist_ok=True)
                page.screenshot(path=os.path.join(args.shots, (path.strip('/').replace('/', '_') or 'home') + '.png'))
            status = 'ok' if not errors else 'FAIL'
            print(f'{status:4} /{path}')
            for e in errors:
                print('      ' + e[:300])
            if errors:
                failures.append(path)
            page.close()
        browser.close()
    print(f'\n{len(failures)} page(s) with errors' if failures else '\nAll pages loaded without errors.')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
