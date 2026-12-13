# Builds the Forum pages from existing shells (same side bar, header, theme):
#   app/forum.html        student view, from faq.html
#   app/admin-forum.html  admin view, from admin-lesson-tags.html (admin rail + admin.css)
# Both load assets/forum.css + forum.js; data-view on .fo-page tells forum.js which powers to give.
# Run: python tools/build_forum.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
V = '202612141510'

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

# admin page: keep the rail, swap the pane and the Videos and tags scripts and styles
s = (app / 'admin-lesson-tags.html').read_text(encoding='utf-8')
s = re.sub(r'<title>[^<]*</title>', '<title>Forum | Admin | MetaHub</title>', s, count=1)
s = s.replace(' is-current" href="admin-lesson-tags.html" aria-current="page"', '" href="admin-lesson-tags.html"')
s = re.sub(r'<style>\s*\.lt-page.*?</style>', '', s, count=1, flags=re.S)
s = re.sub(r'<script src="assets/search-engine\.js[^"]*"></script><script src="assets/admin-lesson-tags\.js[^"]*"></script>', '', s)
s, n = re.subn(r'(</nav>)<div class="lt-page">.*?</div>(</div></main>)', r'\1<div class="fo-page" data-view="admin"></div>\2', s, count=1, flags=re.S)
assert n == 1, 'admin pane not found'
(app / 'admin-forum.html').write_text(scripts(s), encoding='utf-8', newline='')
print('wrote forum.html and admin-forum.html')
