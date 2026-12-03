# Builds app/admin-<slug>.html, the admin panel, from the faq.html shell and the read-only captures
# made by claudeOS/scripts/metahub-admin-capture.mjs. The replica is public, so people in the captures
# are replaced by synthetic ones: names, e-mails, phones, photos and free-text survey answers.
# Also points the sidebar "Admin" links (assets/mirror.js) at these pages.
# Run: python tools/build_admin.py [capture dir]
import json, pathlib, re, sys
from bs4 import BeautifulSoup

root = pathlib.Path(__file__).resolve().parent.parent
app = root / 'app'
cap = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/vanio/claudeOS/data/metahub/admin-capture')
nav = json.loads((cap / 'nav.json').read_text(encoding='utf-8'))
BASE = 'https://metahub.metaanalysisacademy.com'

def slug(label): return re.sub(r'[^a-z0-9]+', '-', label.lower()).strip('-')

EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
PHONE = re.compile(r'\+?\d[\d ()-]{8,}\d')
PEOPLE = {'person', 'name', 'user', 'metawriter'}          # first column holds a person
HIDE = {'comment', 'for the coordinations'}                 # free text a person wrote
MASK = {'e-mail': 'email', 'email': 'email', 'whatsapp': 'phone'}

def sanitize(soup):
    n = 0
    for table in soup.find_all('table'):
        heads = [th.get_text(' ', strip=True).lower() for th in table.find_all('th')]
        if not heads or heads[0] not in PEOPLE or (heads[0] == 'name' and 'e-mail' not in heads):
            continue  # a bare 'Name' column is a role or group name
        for tr in table.select('tbody tr'):
            cells = tr.find_all('td')
            if not cells:
                continue
            n += 1
            for img in tr.find_all('img'):
                img.decompose()
            person = cells[0]  # rewritten whole: avatars, initials and name lines all carry the person
            had_email = bool(EMAIL.search(person.get_text(' ')))
            person.clear()
            name = soup.new_tag('span'); name.string = f'Member {n:02d}'; person.append(name)
            if had_email:
                mail = soup.new_tag('div'); mail['class'] = 'ad-muted'; mail.string = f'member{n:02d}@example.com'; person.append(mail)
            for i, cell in enumerate(cells[1:], 1):
                h = heads[i] if i < len(heads) else ''
                if h in HIDE and cell.get_text(strip=True):
                    cell.string = 'Hidden in the replica'
                elif MASK.get(h) == 'email':
                    cell.string = f'member{n:02d}@example.com'
                elif MASK.get(h) == 'phone' and cell.get_text(strip=True):
                    cell.string = '+55 00 90000-0000'
    html = str(soup)
    # meeting links written as text (announcements, event notes) never ship
    html = re.sub(r'''https?://[^\s"'<]*(zoom\.us|meet\.google\.com|teams\.microsoft\.com|whereby\.com|webex\.com)[^\s"'<]*''', 'meeting link hidden', html, flags=re.I)
    html = EMAIL.sub(lambda m: m.group(0) if m.group(0).endswith('@example.com') else 'member@example.com', html)  # backstop outside the tables
    html = re.sub(r'(>[^<]*?)' + PHONE.pattern, lambda m: m.group(1) + '+55 00 90000-0000', html)
    return html, n

shell = (app / 'faq.html').read_text(encoding='utf-8')
shell = shell.replace('mh-nav-item active ', 'mh-nav-item  ')
V = re.search(r'assets/theme\.css\?v=(\d+)', shell).group(1)
shell = shell.replace('<link rel="stylesheet" href="assets/theme.css', f'<link rel="stylesheet" href="assets/admin.css?v={V}"><link rel="stylesheet" href="assets/theme.css', 1)
# ---- grouped admin rail: the same on every admin page, current page marked ----
AREAS = [('People', ['Users', 'Alumni', 'Roles', 'Groups', 'MetaWriters']),
         ('Content', ['Showcases', 'Course covers', 'Ranks', 'Onboarding', 'Lesson tags']),
         ('Communication', ['Announcements', 'Banners', 'Header Links', 'Survey']),
         ('Events & programs', ['Calendar', 'Conferences', 'Expert Program'])]
SHOW = {'Showcases': 'Courses', 'Lesson tags': 'Videos and tags'}  # the platform's "Showcases" page is its course manager
def file_of(label): return 'admin-lesson-tags.html' if label == 'Lesson tags' else f'admin-{slug(label)}.html'
assert {l for _, ls in AREAS for l in ls} == {x['label'] for x in nav} | {'Lesson tags'}, 'a page is missing from the rail'

def rail(current):
    out = ['<nav class="ad-rail" aria-label="Admin">',
           f'<a class="ad-rail-item{" is-current" if current == "admin.html" else ""}" href="admin.html"' + (' aria-current="page"' if current == 'admin.html' else '') + '>Overview</a>']
    for area, labels in AREAS:
        out.append(f'<p class="ad-rail-area">{area}</p>')
        for l in labels:
            f = file_of(l); on = f == current
            out.append(f'<a class="ad-rail-item{" is-current" if on else ""}" href="{f}"' + (' aria-current="page"' if on else '') + f'>{SHOW.get(l, l)}</a>')
    return ''.join(out) + '</nav>'

def place(page, current, inner):  # the admin shell inside <main>: rail + central pane
    return re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + f'<div class="ad-shell">{rail(current)}{inner}</div>' + m.group(2), page, count=1, flags=re.S)

def status_counts(html):  # Active / Inactive badges and cells, headers excluded
    soup = BeautifulSoup(html, 'html.parser'); n = {'Active': 0, 'Inactive': 0}
    for t in soup.find_all(string=True):
        if t.strip() in n and t.parent.name != 'th': n[t.strip()] += 1
    return n

pages, desc = {}, {}
for item in nav:
    s = slug(item['label'])
    soup = BeautifulSoup((cap / f'{s}.html').read_text(encoding='utf-8'), 'html.parser')
    main = soup.find('main') or soup
    for a in main.find_all('a', href=True):  # admin links stay inside the replica, everything else is inert
        h = a['href'].replace(BASE, '')
        course = re.match(r'/admin/showcases/([0-9a-f-]{36})$', h)
        a['href'] = (f'admin-course-{course.group(1)}.html' if course else
                     f'admin-{slug(next((x["label"] for x in nav if x["href"] == h), ""))}.html' if h.startswith('/admin/') and any(x['href'] == h for x in nav) else '#')
    for form in main.find_all('form'):
        form['onsubmit'] = 'return false'
    html, people = sanitize(BeautifulSoup(''.join(str(c) for c in main.contents), 'html.parser'))
    pages[item['label']] = html
    p1 = BeautifulSoup(html, 'html.parser').find('p'); desc[item['label']] = p1.get_text(' ', strip=True) if p1 else ''
    page = re.sub(r'<title>[^<]*</title>', f'<title>{SHOW.get(item["label"], item["label"])} | Admin | MetaHub</title>', shell, count=1)
    page = place(page, file_of(item['label']), f'<div class="ad-page" data-admin="{s}">' + html + '</div>')
    (app / file_of(item['label'])).write_text(page, encoding='utf-8', newline='')
    print(file_of(item['label']), len(page), 'people replaced', people)

# Lesson tags (tools/build_admin_tags.py) gets the same rail around its own content
lt = (app / 'admin-lesson-tags.html').read_text(encoding='utf-8')
inner = re.search(r'<main[^>]*>(.*?)</main>', lt, re.S).group(1)
inner = re.sub(r'^<div class="ad-shell"><nav class="ad-rail".*?</nav>(.*)</div>$', r'\1', inner, flags=re.S)  # re-runs
if 'assets/admin.css' not in lt:
    lt = lt.replace('<link rel="stylesheet" href="assets/theme.css', f'<link rel="stylesheet" href="assets/admin.css?v={V}"><link rel="stylesheet" href="assets/theme.css', 1)
(app / 'admin-lesson-tags.html').write_text(place(lt, 'admin-lesson-tags.html', inner), encoding='utf-8', newline='')
desc['Lesson tags'] = 'Every MetaHub video with its search tags, and links to watch or edit it.'

# ---- Overview: the central pane ----
def txt(label): return BeautifulSoup(pages[label], 'html.parser').get_text('\n', strip=True)
sv = txt('Survey')
members = re.search(r'of\s+([\d.,]+)\s+members', sv); nps = re.search(r'Overall NPS\s*\n\s*(-?\d+)', sv)
resp = re.search(r'Responses\s*\n\s*(\d+)', sv); since = re.search(r'Open since ([0-9/]+)', sv)
alumni = re.search(r'UNIQUE PEOPLE\s*\n\s*([\d.,]+)', txt('Alumni'), re.I)
mw, an, co, cr = (status_counts(pages[l]) for l in ('MetaWriters', 'Announcements', 'Conferences', 'Showcases'))
def num(m): return f'{int(re.sub(r"\D", "", m.group(1))):,}' if m else '—'  # 5270 / 18.850 -> 5,270 / 18,850
def card(label, value, note, href): return f'<a class="ad-kpi" href="{href}"><span>{label}</span><b>{value}</b><small>{note}</small></a>'
kpis = ''.join([
    card('Members', num(members), 'with MetaHub access', 'admin-users.html'),
    card('Alumni', num(alumni), 'unique people across MAA products', 'admin-alumni.html'),
    card('Survey NPS', nps.group(1) if nps else '—', f'{resp.group(1) if resp else "—"} responses this cycle', 'admin-survey.html'),
    card('MetaWriters', mw['Active'], f'active · {mw["Inactive"]} inactive', 'admin-metawriters.html'),
    card('Courses', cr['Active'], 'active on the platform', 'admin-showcases.html'),
    '<a class="ad-kpi" href="admin-calendar.html"><span>Next 30 days</span><b data-ad-upcoming>—</b><small>calendar events</small></a>'])
todo = []
if since: todo.append(('Survey cycle open', f'since {since.group(1)} · {resp.group(1) if resp else "?"} responses', 'admin-survey.html'))
if an['Inactive']: todo.append(('Inactive announcements', f'{an["Inactive"]} kept, {an["Active"]} live on Home', 'admin-announcements.html'))
if mw['Inactive']: todo.append(('Inactive MetaWriters', f'{mw["Inactive"]} not taking corrections', 'admin-metawriters.html'))
if co['Inactive']: todo.append(('Closed conferences', f'{co["Inactive"]} still listed', 'admin-conferences.html'))
todo_html = ''.join(f'<a class="ad-todo" href="{h}"><b>{t}</b><span>{d}</span></a>' for t, d, h in todo)
areas = ''.join(f'<section class="ad-area"><h3>{area}</h3>' + ''.join(
    f'<a href="{file_of(l)}"><b>{SHOW.get(l, l)}</b><span>{desc.get(l, "")}</span></a>' for l in labels) + '</section>' for area, labels in AREAS)
overview = ('<div class="ad-page ad-overview"><header class="ad-head"><h1>Admin</h1><p>Everything that runs MetaHub, in one place.</p></header>'
    f'<div class="ad-kpis">{kpis}</div>'
    '<div class="ad-cols"><section class="ad-panel"><h2>Needs attention</h2>' + (todo_html or '<p class="ad-muted">Nothing pending.</p>') + '</section>'
    '<section class="ad-panel"><h2>Coming up</h2><div class="ad-next" data-ad-next><p class="ad-muted">Loading the calendar…</p></div></section></div>'
    f'<h2 class="ad-areas-title">All tools</h2><div class="ad-areas">{areas}</div></div>')
page = re.sub(r'<title>[^<]*</title>', '<title>Admin | MetaHub</title>', shell, count=1)
page = place(page, 'admin.html', overview)
page = page.replace('<script src="assets/mirror.js', f'<script src="assets/admin.js?v={V}"></script><script src="assets/mirror.js', 1)
(app / 'admin.html').write_text(page, encoding='utf-8', newline='')
print('admin.html', len(page), 'kpis', re.findall(r'<b>([^<]*)</b><small>', kpis), 'todo', len(todo))

# ---- course manager (the platform's /admin/showcases/<id>): one page per course and tab, from
# claudeOS/scripts/metahub-admin-course-capture.mjs. Lesson and module pencils open the platform's
# edit pop-ups (kept as <template>s, filled by assets/admin-course.js); nothing saves in the replica.
TABS = ['Content', 'Welcome', 'Channels', 'Events', 'Announcements', 'Onboarding', 'Progress', 'Research Groups', 'Tutoring', 'Notifications', 'Certificate', 'Settings']
ccap = cap / 'courses'
def course_file(cid, tab='Content'): return f'admin-course-{cid}.html' if tab == 'Content' else f'admin-course-{cid}-{slug(tab)}.html'
def template(name):
    soup = BeautifulSoup((ccap / f'{name}.html').read_text(encoding='utf-8'), 'html.parser')
    for i in soup.find_all('input'): i.attrs.pop('value', None)
    html, _ = sanitize(soup)
    return f'<template id="ad-{name}">{html}</template>'
templates = template('edit-lesson-modal') + template('edit-module-modal')
courses = sorted({p.name.split('__')[0] for p in ccap.glob('*__content.html')})
for cid in courses:
    for tab in TABS:
        src = ccap / f'{cid}__{slug(tab)}.html'
        if not src.exists():
            continue
        soup = BeautifulSoup(src.read_text(encoding='utf-8'), 'html.parser')
        main = soup.find('main') or soup
        name = (main.find('h1').get_text(strip=True) if main.find('h1') else 'Course')
        for b in main.find_all('button'):  # the tab bar: real links between the tab pages
            t = b.get_text(strip=True)
            if t == 'Back to Courses':
                b.name = 'a'; b['href'] = 'admin-showcases.html'; b.attrs.pop('type', None); continue
            if t in TABS and not b.find('svg'):
                b.name = 'a'; b['href'] = course_file(cid, t); b.attrs.pop('type', None)
                if t == tab: b['aria-current'] = 'page'
        for a in main.find_all('a', href=True):
            if a.get_text(strip=True) == 'Back to Courses': a['href'] = 'admin-showcases.html'
            elif not a['href'].startswith('admin-course-'): a['href'] = '#'
        for form in main.find_all('form'): form['onsubmit'] = 'return false'
        html, _ = sanitize(BeautifulSoup(''.join(str(c) for c in main.contents), 'html.parser'))
        page = re.sub(r'<title>[^<]*</title>', f'<title>{name} · {tab} | Admin | MetaHub</title>', shell, count=1)
        page = place(page, 'admin-showcases.html', f'<div class="ad-page ad-course" data-course="{cid}" data-tab="{slug(tab)}">{html}</div>{templates}')
        page = page.replace('<script src="assets/mirror.js', f'<script src="assets/admin-course.js?v={V}"></script><script src="assets/mirror.js', 1)
        (app / course_file(cid, tab)).write_text(page, encoding='utf-8', newline='')
    print(course_file(cid), name)

# the Courses admin page: each card's "Manage" button opens that course's manager
names = {}
for cid in courses:
    h1 = BeautifulSoup((ccap / f'{cid}__content.html').read_text(encoding='utf-8'), 'html.parser').find('h1')
    if h1: names[h1.get_text(strip=True)] = cid
sc = BeautifulSoup((app / 'admin-showcases.html').read_text(encoding='utf-8'), 'html.parser')
linked = 0
for b in [x for x in sc.select('.ad-page button') if x.get_text(strip=True) == 'Manage']:
    card = b
    while card.parent and card.get_text(' | ', strip=True).count('Manage') == 1: card = card.parent  # widest box holding one card
    card = next(c for c in card.children if getattr(c, 'get_text', None) and b in c.descendants) if card.get_text().count('Manage') > 1 else card
    title = card.get_text(' | ', strip=True).split(' | ')[0]
    if title in names:
        b.name = 'a'; b['href'] = course_file(names[title]); b.attrs.pop('type', None); linked += 1
(app / 'admin-showcases.html').write_text(str(sc), encoding='utf-8', newline='')
print('Manage links', linked, '/', len(names), 'courses')
