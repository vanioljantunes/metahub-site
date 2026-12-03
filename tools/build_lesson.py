# Builds app/lesson.html (lesson view) from the faq.html shell; content rendered by assets/lesson.js.
# Run: python tools/build_lesson.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
s = (app / 'faq.html').read_text(encoding='utf-8')
s = s.replace('mh-nav-item active ', 'mh-nav-item  ')
s = s.replace('<a class="mh-nav-item  " aria-label="Courses"', '<a class="mh-nav-item active " aria-label="Courses"', 1)
s = re.sub(r'<title>[^<]*</title>', '<title>Lesson | MetaHub</title>', s, count=1)
s = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + '<div class="ls-page"></div>' + m.group(2), s, count=1, flags=re.S)
V = re.search(r'assets/theme\.css\?v=(\d+)', s).group(1)
s = s.replace('<link rel="stylesheet" href="assets/theme.css', f'<link rel="stylesheet" href="assets/lesson.css?v={V}"><link rel="stylesheet" href="assets/theme.css', 1)
s = s.replace('<script src="assets/mirror.js', f'<script src="assets/lesson.js?v={V}"></script><script src="assets/mirror.js', 1)
(app / 'lesson.html').write_text(s, encoding='utf-8', newline='')
print('lesson.html written')
