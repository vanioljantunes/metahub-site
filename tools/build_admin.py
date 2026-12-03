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
hrefs = {}
for item in nav:
    s = slug(item['label']); hrefs[item['href']] = f'admin-{s}.html'
    soup = BeautifulSoup((cap / f'{s}.html').read_text(encoding='utf-8'), 'html.parser')
    main = soup.find('main') or soup
    for a in main.find_all('a', href=True):  # admin links stay inside the replica, everything else is inert
        h = a['href'].replace(BASE, '')
        a['href'] = f'admin-{slug(next((x["label"] for x in nav if x["href"] == h), ""))}.html' if h.startswith('/admin/') and any(x['href'] == h for x in nav) else '#'
    for form in main.find_all('form'):
        form['onsubmit'] = 'return false'
    html, people = sanitize(BeautifulSoup(''.join(str(c) for c in main.contents), 'html.parser'))
    page = re.sub(r'<title>[^<]*</title>', f'<title>{item["label"]} | Admin | MetaHub</title>', shell, count=1)
    page = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + f'<div class="ad-page" data-admin="{s}">' + html + '</div>' + m.group(2), page, count=1, flags=re.S)
    (app / f'admin-{s}.html').write_text(page, encoding='utf-8', newline='')
    print(f'admin-{s}.html', len(page), 'people replaced', people)

mirror = app / 'assets' / 'mirror.js'
js = mirror.read_text(encoding='utf-8')
for h, f in hrefs.items():
    js = js.replace(f'\\"{BASE}{h}\\"', f'\\"{f}\\"')
mirror.write_text(js, encoding='utf-8', newline='')
print('mirror.js admin links ->', sum(f in js for f in hrefs.values()), '/', len(hrefs))
