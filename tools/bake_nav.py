# Writes the final side bar and admin rail into every app/*.html, so a page shows them from the first paint
# (a runtime patch in mirror.js made the old labels flash on refresh):
#   - one "MetaRank" item (old "Discover your Rank" + "MetaRank videos") -> discover-rank.html
#   - "Forum" right under it; "Forum" in the admin rail under Survey
# Attribute order varies between pages (some were saved by BeautifulSoup), so matches go by aria-label.
# Idempotent: re-run after any page rebuild.  Run: python tools/bake_nav.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
FORUM_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
             'stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-message-square-text" aria-hidden="true">'
             '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M8 9h8"></path><path d="M8 13h5"></path></svg>')

def item(cls_on, label, href, inner):
    cur = ' aria-current="page"' if cls_on else ''
    return f'<a class="mh-nav-item {"active " if cls_on else " "}" aria-label="{label}"{cur} href="{href}">{inner}</a>'

changed = 0
for f in sorted(app.glob('*.html')):
    s0 = s = f.read_text(encoding='utf-8')
    page = f.name
    # side bar: drop "Discover your Rank", turn "MetaRank videos" into "MetaRank"
    s = re.sub(r'<a\b[^>]*aria-label="Discover your Rank"[^>]*>.*?</a>', '', s, flags=re.S)
    def metarank(m):
        svg = re.search(r'<svg.*?</svg>', m.group(0), re.S).group(0)
        return item(page in ('discover-rank.html', 'metarank.html'), 'MetaRank', 'discover-rank.html', svg + '<span>MetaRank</span>')
    s = re.sub(r'<a\b[^>]*aria-label="MetaRank(?: videos)?"[^>]*>.*?</a>', metarank, s, flags=re.S)
    # Forum right under MetaRank (once)
    if 'aria-label="Forum"' not in s:
        s = re.sub(r'(<a\b[^>]*aria-label="MetaRank"[^>]*>.*?</a>)',
                   lambda m: m.group(1) + item(page == 'forum.html', 'Forum', 'forum.html', FORUM_SVG + '<span>Forum</span>'), s, count=1, flags=re.S)
    # admin rail: Forum under Survey (once)
    if 'class="ad-rail' in s and 'href="admin-forum.html"' not in s:
        on = page == 'admin-forum.html'
        s = re.sub(r'(<a class="ad-rail-item[^"]*" href="admin-survey.html"[^>]*>Survey</a>)',
                   lambda m: m.group(1) + f'<a class="ad-rail-item{" is-current" if on else ""}" href="admin-forum.html"' + (' aria-current="page"' if on else '') + '>Forum</a>', s, count=1)
    if s != s0:
        f.write_text(s, encoding='utf-8', newline=''); changed += 1
    has_side = 'mh-sidebar-nav' in s
    assert not has_side or ('aria-label="MetaRank"' in s and 'aria-label="Forum"' in s and 'Discover your Rank"' not in s), page
print('pages updated:', changed)
