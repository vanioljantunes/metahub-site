# Builds app/calendar.html from the faq.html shell: conferences strip, Month/Agenda calendar and
# legend, all rendered by assets/calendar.js from assets/calendar.json. Run: python tools/build_calendar.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
s = (app / 'faq.html').read_text(encoding='utf-8')
s = s.replace('mh-nav-item active ', 'mh-nav-item  ')
s = s.replace('<a class="mh-nav-item  " aria-label="Calendar"', '<a class="mh-nav-item active " aria-label="Calendar"', 1)
s = re.sub(r'<title>[^<]*</title>', '<title>Calendar | MetaHub</title>', s, count=1)
KINDS = [('all', 'All categories'), ('conference', 'Conference'), ('icu', 'ICU Abstracts'), ('sprint', 'Sprint'),
         ('tutoring', 'Tutoring'), ('monthly', 'Monthly event'), ('other', 'Other')]
MAIN = ('<div class="cal-page">'
        '<header class="cal-head"><div><h1>Calendar</h1><p>Sessions, deadlines and live classes across MetaHub.</p></div></header>'
        '<section class="cal-confs"><div class="cal-sec-head"><h2>Upcoming conferences <span class="cal-conf-count"></span></h2>'
        '<p>Deadlines, locations and submission links</p></div><div class="cal-conf-list"></div></section>'
        '<section class="cal-main"><div class="cal-toolbar">'
        '<div class="cal-nav"><button type="button" data-step="-1" aria-label="Previous month">‹</button>'
        '<button type="button" data-today>Today</button><button type="button" data-step="1" aria-label="Next month">›</button></div>'
        '<h2 class="cal-title"></h2>'
        '<div class="cal-tools"><div class="cal-views" role="group" aria-label="View"><button type="button" data-view="month">Month</button>'
        '<button type="button" data-view="agenda">Agenda</button></div>'
        '<label class="cal-sel"><span>Category</span><select class="cal-kind">' +
        ''.join(f'<option value="{k}">{v}</option>' for k, v in KINDS) + '</select></label>'
        '<label class="cal-sel"><span>Time zone</span><select class="cal-tz"></select></label></div></div>'
        '<div class="cal-body"></div>'
        '<div class="cal-legend">' + ''.join(f'<span class="k-{k}"><i></i>{v}</span>' for k, v in KINDS[1:]) + '</div>'
        '<p class="cal-note">Dates follow Brasília time (BRT). Event times use the time zone you pick. Meeting links are in the members area.</p>'
        '</section></div>')
s = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + MAIN + m.group(2), s, count=1, flags=re.S)
V = re.search(r'assets/theme\.css\?v=(\d+)', s).group(1)
s = s.replace('<link rel="stylesheet" href="assets/theme.css', f'<link rel="stylesheet" href="assets/calendar.css?v={V}"><link rel="stylesheet" href="assets/theme.css', 1)
s = s.replace('<script src="assets/mirror.js', f'<script src="assets/calendar.js?v={V}"></script><script src="assets/mirror.js', 1)
(app / 'calendar.html').write_text(s, encoding='utf-8', newline='')
print('calendar.html written')
