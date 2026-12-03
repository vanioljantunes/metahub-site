# Builds app/index.html (Home) in the redesign layout (Desktop/MetaHub_redesign.html prototype) from
# the content captured in app/index-original.html: announcements, the four fixed event categories
# and the recently added classes. Run: python tools/build_home.py
import re, html, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
src = (app / 'index-original.html').read_text(encoding='utf-8')
main = re.search(r'<main.*?</main>', src, re.S).group(0)
e = html.escape


def txt(x):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<svg.*?</svg>', '', x, flags=re.S)))).strip()


BRANDS = {'metapeers': 'MetaPeers', 'metahub': 'MetaHub', 'metarank': 'MetaRank', 'icu': 'ICU', 'anki': 'Anki', 'usmle': 'USMLE'}


def sentence(t):  # captured titles are ALL CAPS; the guide wants sentence case with brand names kept
    words = t.lower().split()
    words = [BRANDS.get(w.strip(':,'), w) + (w[-1] if w[-1] in ':,' and w.strip(':,') in BRANDS else '') for w in words]
    out = ' '.join(words)
    return out[:1].upper() + out[1:]


# ---- announcements: title, body, optional link ----
ann_html = main[main.find('mh-announcements'):main.find('mh-home-content')]
anns = []
for block in re.split(r'(?=Announcement</)', ann_html)[1:]:
    texts = [txt(p) for p in re.split(r'</(?:p|h1|h2|h3|span|div)>', block) if txt(p)]
    title = texts[1] if len(texts) > 1 else ''
    link = re.search(r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', block, re.S)
    anns.append(dict(title=sentence(title) if sum(w.isupper() for w in title.split()) * 2 >= len(title.split()) else title, body=texts[2] if len(texts) > 2 else '',
                     href=link.group(1) if link else '', btn=txt(link.group(2)) if link else ''))
assert anns, 'no announcements found'

# ---- the four fixed event categories, in their fixed order ----
up = main[main.find('mh-upcoming-grid'):main.find('mh-newly-added')]
events = []
for tag in re.findall(r'<a[^>]*mh-upcoming-card[^>]*>.*?</a>', up, re.S):
    href = re.search(r'href="([^"]+)"', tag).group(1)
    t = txt(tag)
    kind = re.match(r'(ICU Abstracts|Conferences & Sprints|Tutoring Sessions|Monthly event)', t).group(1)
    rest = t[len(kind):].strip()
    d = re.search(r'(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\w{3}) (\d{1,2})', rest)
    if d:
        tm = re.search(r'\d{1,2}:\d{2} BRT', rest)
        left = re.search(r'In \d+ days?|Tomorrow|Today', rest)
        title = re.sub(r'(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w{3} \d{1,2}|\d{1,2}:\d{2} BRT|In \d+ days?|Tomorrow|Today', '', rest).strip(' ·')
        meta = ' · '.join(x for x in [d.group(1), tm.group(0) if tm else '', left.group(0) if left else ''] if x)
        events.append(dict(kind=kind, href=href, day=d.group(3).zfill(2), mon=d.group(2), title=title, meta=meta))
    else:
        events.append(dict(kind=kind, href=href, day='—', mon='TBD', title='No upcoming date announced', meta='See the calendar', empty=True))
assert len(events) == 4, events

# ---- recently added classes ----
classes = []
for href, inner in re.findall(r'<a class="mh-newly-card" href="([^"]+)">(.*?)</a>', main, re.S):
    lid = re.search(r'lesson=([0-9a-f-]+)', href).group(1)
    classes.append(dict(href=href, title=txt(re.search(r'<h3>(.*?)</h3>', inner, re.S).group(1)),
                        course=txt(re.search(r'mh-newly-course">(.*?)</span>', inner, re.S).group(1)),
                        date=txt(re.search(r'<time[^>]*>(.*?)</time>', inner, re.S).group(1)),
                        thumb='https://pbtoeotcufqtelsptjqc.supabase.co/storage/v1/object/public/metahub-lesson-thumbnails/' + lid + '.jpg'))

ICON = {  # lucide outline, monochrome
    'ICU Abstracts': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    'Conferences & Sprints': '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    'Tutoring Sessions': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'Monthly event': '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
}


KIND = {'ICU Abstracts': 'icu', 'Conferences & Sprints': 'conference', 'Tutoring Sessions': 'tutoring', 'Monthly event': 'monthly'}


def svg(k):
    return ('<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>')


MONTHS = {m: i + 1 for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'])}


def until(body):  # "on November 22, 2026" -> the slide leaves rotation after that day
    m = re.search(r'(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})', body)
    return f' data-until="{m.group(3)}-{MONTHS[m.group(1).lower()]:02d}-{int(m.group(2)):02d}"' if m else ''


# optional image per announcement (tools/announcement-images.json: {"<title>": "<image url>"});
# with no image the slide is a full-width text panel, nothing is drawn to fill the space
IMG_FILE = pathlib.Path(__file__).with_name('announcement-images.json')
IMAGES = __import__('json').loads(IMG_FILE.read_text(encoding='utf-8')) if IMG_FILE.exists() else {}
def thumb_label(title):  # frame text when a lesson has no image: its number, never the title (shown below)
    m = re.match(r'\s*(\d+(?:\.\d+){1,3})', title)
    return m.group(1) if m else 'No preview'


slides = []
for i, a in enumerate(anns):
    btn = (f'<a class="hd-primary" href="{e(a["href"])}" target="_blank" rel="noopener">{e(a["btn"] or "Learn more")} ↗</a>'
           if a['href'] else '')
    slides.append(
        f'<div class="hd-slide{" has-image" if IMAGES.get(a["title"]) else ""}"{until(a["body"])}{"" if i == 0 else " hidden"}>'
        f'<div class="hd-hero-copy"><span class="hd-eyebrow">Announcement</span>'
        f'<h2>{e(a["title"])}</h2><p>{e(a["body"])}</p>{btn}</div>'
        + (f'<figure class="hd-ann-img"><img src="{e(IMAGES[a["title"]])}" alt=""></figure>' if IMAGES.get(a["title"]) else '') + '</div>')
nav = '' if len(anns) < 2 else (
    '<div class="hd-hero-nav"><button type="button" class="hd-prev" aria-label="Previous announcement">‹</button>'
    f'<span class="hd-count">1 / {len(anns)}</span><button type="button" class="hd-next" aria-label="Next announcement">›</button></div>')
ev_html = ''.join(
    f'<a class="hd-event{" is-empty" if ev.get("empty") else ""}" data-kind="{KIND[ev["kind"]]}" href="{e(ev["href"])}"><div class="hd-event-top"><i>{svg(ev["kind"])}</i>{e(ev["kind"])}</div>'
    f'<div class="hd-event-body"><div class="hd-date">{e(ev["day"])}<small>{e(ev["mon"])}</small></div>'
    f'<div><h3>{e(ev["title"])}</h3><p>{e(ev["meta"])}</p></div></div></a>' for ev in events)
# the three newest lessons, in the Courses carousel (same markup, so mirror.js drives it)
CHEV = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{}"/></svg>'
latest = classes[:3]
cl_html = (
    '<section class="mh-course-carousel hd-carousel" aria-label="Recently added classes" aria-roledescription="carousel"><div class="mh-course-carousel-row">'
    f'<button type="button" class="mh-course-arrow" aria-label="Previous class">{CHEV.format("m15 18-6-6 6-6")}</button><div class="mh-course-track">'
    + ''.join(
        f'<div class="mh-course-slide{" is-active" if k == 0 else ""}" style="--pos: {(k + 1) % 3 - 1 if k else 0};"><a class="mh-course-card" href="{e(c["href"])}">'
        f'<div class="mh-course-poster hd-thumb" data-label="{e(thumb_label(c["title"]))}"><img src="{e(c["thumb"])}" alt="" loading="lazy" onerror="this.remove()"></div>'
        f'<span class="mh-course-name">{e(c["title"])}</span><span class="hd-course-meta">{e(c["course"])} · {e(c["date"])}</span></a></div>'
        for k, c in enumerate(latest))
    + f'</div><button type="button" class="mh-course-arrow" aria-label="Next class">{CHEV.format("m9 18 6-6-6-6")}</button></div>'
    '<div class="mh-course-dots">' + ''.join(f'<button type="button" aria-label="Class {k + 1}" aria-pressed="{str(k == 0).lower()}"></button>' for k in range(len(latest))) + '</div></section>')

MAIN_INNER = (
    '<div class="hd-top"><strong>Workspace / Home</strong><span>MetaHub / Research community</span></div><div class="hd-main">'
    '<div class="hd-intro"><h1>Home</h1><p>Stay up to date with your research community.</p></div>'
    f'<section class="hd-hero" aria-roledescription="carousel" aria-label="Announcements">{"".join(slides)}{nav}</section>'
    '<section class="hd-section"><div class="hd-section-head"><div><h2>Upcoming</h2><p>Key dates across MetaHub</p></div>'
    f'<a class="hd-link" href="calendar.html">View calendar →</a></div><div class="hd-events">{ev_html}</div></section>'
    '<section class="hd-section"><div class="hd-section-head"><div><h2>Recently added classes</h2><p>Explore the latest lessons</p></div>'
    f'<a class="hd-link" href="courses.html">View courses →</a></div>{cl_html}</section></div>')
JS = '''<script>(function () {
  var hero = document.querySelector('.hd-hero'); if (!hero) return;
  // dated announcements (an ICU session on a given day) leave the rotation once that day has passed
  var today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  hero.querySelectorAll('.hd-slide[data-until]').forEach(function (s) { if (s.dataset.until < today) s.remove(); });
  var slides = [].slice.call(hero.querySelectorAll('.hd-slide')), count = hero.querySelector('.hd-count'), i = 0;
  var nav = hero.querySelector('.hd-hero-nav'); if (nav && slides.length < 2) nav.remove();
  slides.forEach(function (s, k) { s.hidden = k !== 0; });
  function go(n) { i = (n + slides.length) % slides.length; slides.forEach(function (s, k) { s.hidden = k !== i; }); if (count) count.textContent = (i + 1) + ' / ' + slides.length; }
  var p = hero.querySelector('.hd-prev'), n = hero.querySelector('.hd-next');
  if (count) count.textContent = '1 / ' + slides.length;
  if (p) p.addEventListener('click', function () { go(i - 1); });
  if (n) n.addEventListener('click', function () { go(i + 1); });
})();</script>'''

out = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + MAIN_INNER + m.group(2), src, count=1, flags=re.S)
V = re.search(r'assets/theme\.css\?v=(\d+)', out).group(1)
out = out.replace('<link rel="stylesheet" href="assets/theme.css', f'<link rel="stylesheet" href="assets/home.css?v={V}"><link rel="stylesheet" href="assets/theme.css', 1)
out = out.replace('<script src="assets/mirror.js', JS + f'<script src="assets/home.js?v={V}"></script><script src="assets/mirror.js', 1)
(app / 'index.html').write_text(out, encoding='utf-8', newline='')
print(f'index.html: {len(anns)} announcements, {len(events)} events, {len(classes)} classes')
