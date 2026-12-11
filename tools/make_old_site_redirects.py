#!/usr/bin/env python3
"""Write redirect pages for the old site (psych-332-resources) from redirects.csv.

Each old page is replaced by a short page that sends visitors to its new address
and tells them to update their bookmark. Run it inside a checkout of the OLD
repository, review the result, then commit and push there:

    python path/to/psych332/tools/make_old_site_redirects.py --old . --new https://dgire.github.io/psych332/

SPDX-License-Identifier: MIT
"""
import argparse, csv, html, os

ap = argparse.ArgumentParser()
ap.add_argument('--old', required=True, help='folder of the old repository')
ap.add_argument('--new', default='https://dgire.github.io/psych332/', help='address of the new site')
args = ap.parse_args()
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for row in csv.DictReader(open(os.path.join(here, 'redirects.csv'), encoding='utf-8')):
    url = args.new + row['new_address']
    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>PSYCH 332 has moved</title>
<meta http-equiv="refresh" content="0; url={html.escape(url)}"><link rel="canonical" href="{html.escape(url)}">
<meta name="robots" content="noindex"></head>
<body style="font-family:system-ui,sans-serif;padding:40px"><h1>PSYCH 332 has moved</h1>
<p>This page is now at <a href="{html.escape(url)}">{html.escape(url)}</a>. Please update your bookmark.</p></body></html>
"""
    open(os.path.join(args.old, row['old_page']), 'w', encoding='utf-8').write(page)
    print(row['old_page'], '->', url)
