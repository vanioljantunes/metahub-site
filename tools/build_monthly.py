# Builds app/monthly.html (Monthly classes course page) from the faq.html shell and the Monthly
# Events videos in app/assets/videos.json. EN/PT switch shares the search's saved language.
# Run: python tools/build_monthly.py
import json, re, html, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
videos = [v for v in json.loads((app / 'assets/videos.json').read_text(encoding='utf-8'))
          if v['module'] in ('Monthly Events', 'Eventos Mensais')]
def card(v):
    e = html.escape
    img = f'<img src="{e(v["thumb"])}" alt="" loading="lazy" onerror="this.remove()">' if v['thumb'] else ''
    return (f'<a class="mc-card" href="{e(v["href"])}" data-lang="{v["lang"]}"><div class="mc-card-thumb" data-num="">{img}</div>'
            f'<div class="mc-card-body"><h3>{e(v["title"])}</h3></div></a>')
cards = ''.join(card(v) for v in videos)
SEARCH_V = re.search(r'assets/mirror\.js\?v=(\d+)', (app / 'courses.html').read_text(encoding='utf-8')).group(1)
MAIN = f'''<div class="mc-page mc-monthly">
<nav class="mc-crumbs" aria-label="Breadcrumb"><a class="mc-back" href="courses.html"><span class="mc-back-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></span>My Courses</a><span class="mc-crumb-sep">/</span><span class="mc-crumb-here">Monthly classes</span></nav>
<header class="mc-title mc-monthly-head"><div><h1>Monthly classes</h1><p>One live class a month, recorded.</p></div>
<div class="mc-lang" role="group" aria-label="Lesson language"><button type="button" data-lang="en" aria-pressed="true">EN</button><button type="button" data-lang="pt" aria-pressed="false">PT</button></div></header>
<div class="mc-results">{cards}</div>
</div>'''
s = (app / 'faq.html').read_text(encoding='utf-8')
s = s.replace('mh-nav-item active ', 'mh-nav-item  ')
s = s.replace('<a class="mh-nav-item  " aria-label="Courses"', '<a class="mh-nav-item active " aria-label="Courses"', 1)
s = re.sub(r'<title>[^<]*</title>', '<title>Monthly classes | MetaHub</title>', s, count=1)
s = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + MAIN + m.group(2), s, count=1, flags=re.S)
s = s.replace('</head>', f'<link rel="stylesheet" href="assets/courses.css?v={SEARCH_V}"></head>', 1)
JS = '''<script>(function () {
  var page = document.querySelector('.mc-monthly'), btns = [].slice.call(page.querySelectorAll('.mc-lang button'));
  function set(l) {
    localStorage.setItem('mh-search-lang', l);
    btns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
    page.querySelectorAll('.mc-card').forEach(function (c) { c.hidden = c.dataset.lang !== l; });
  }
  btns.forEach(function (b) { b.addEventListener('click', function () { set(b.dataset.lang); }); });
  set(localStorage.getItem('mh-search-lang') === 'pt' ? 'pt' : 'en');
})();</script>'''
s = s.replace('<script src="assets/mirror.js', JS + '<script src="assets/mirror.js', 1)
(app / 'monthly.html').write_text(s, encoding='utf-8', newline='')
print('monthly.html:', len(videos), 'videos')
