# Builds the Forum pages from existing shells (same side bar, header, theme):
#   app/forum.html        student view, from faq.html
#   app/admin-forum.html  forwards to forum.html (one page; the account decides what shows)
# Both load assets/forum.css + forum.js; data-view on .fo-page tells forum.js which powers to give.
# Run: python tools/build_forum.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
V = '202612151400'

def scripts(s):
    tags = f'<script src="assets/search-engine.js?v={V}"></script><script src="assets/forum.js?v={V}"></script>'
    s, n = re.subn(r'<script src="assets/mirror\.js', tags + '<script src="assets/mirror.js', s, count=1)
    assert n == 1, 'mirror.js script tag not found'
    return s.replace('</head>', f'<link rel="stylesheet" href="assets/forum.css?v={V}"></head>', 1)

# student page
s = (app / 'faq.html').read_text(encoding='utf-8').replace('mh-nav-item active ', 'mh-nav-item  ')
s = s.replace(' aria-current="page"', '')
s = re.sub(r'<title>[^<]*</title>', '<title>Forum | MetaHub</title>', s, count=1)
s = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + '<div class="fo-page" data-view="student"></div>' + m.group(2), s, count=1, flags=re.S)
(app / 'forum.html').write_text(scripts(s), encoding='utf-8', newline='')

# one forum page since 2026-12-15; the old team-tools address forwards there (keeps ?as= and the #/section)
(app / 'admin-forum.html').write_text('<!doctype html><meta charset="utf-8"><title>Forum | MetaHub</title><script>location.replace("forum.html" + location.search + location.hash)</script><a href="forum.html">Forum</a>\n', encoding='utf-8', newline='')
print('wrote forum.html and admin-forum.html')
