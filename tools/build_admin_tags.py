# Builds app/admin-lesson-tags.html from the faq.html shell: same sidebar and header,
# main replaced by the Lesson tags editor. Run: python tools/build_admin_tags.py
import re, pathlib
app = pathlib.Path(__file__).resolve().parent.parent / 'app'
s = (app / 'faq.html').read_text(encoding='utf-8')
s = s.replace('mh-nav-item active ', 'mh-nav-item  ')
s = re.sub(r'<title>[^<]*</title>', '<title>Lesson tags | MetaHub admin</title>', s, count=1)
MAIN = r'''<div class="lt-page">
<nav class="lt-crumb"><span>Admin</span><span>/</span><b>Lesson tags</b></nav>
<header class="lt-head"><div><h1>Lesson tags</h1>
<p>Internal tags of every platform video. Both searches read them; students never see them. English videos take English tags, Portuguese videos Portuguese tags plus the English terms people type. Edits save in this browser; export the JSON to publish them.</p></div>
<div class="lt-actions"><span class="lt-saved" aria-live="polite"></span>
<button type="button" class="lt-btn" data-act="export">Export videos.json</button>
<button type="button" class="lt-btn lt-ghost" data-act="reset">Discard all edits</button></div></header>
<section class="lt-test"><label>Test search (in the language picked below) <input type="search" placeholder="Type what a student would search, e.g. forrest plot subgroup"></label><ol></ol></section>
<div class="lt-filter"><div class="lt-lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="false">EN</button><button type="button" data-lang="pt" aria-pressed="false">PT</button><button type="button" data-lang="all" aria-pressed="true">All</button></div><input type="search" placeholder="Filter videos by number, title, module or tag"><span></span></div>
<div class="lt-list"></div>
</div>'''
s = re.sub(r'(<main[^>]*>).*?(</main>)', lambda m: m.group(1) + MAIN + m.group(2), s, count=1, flags=re.S)
STYLE = '''<style>
.lt-page{max-width:1100px;margin:0 auto;padding:32px 32px 80px;color:var(--mh-text);font-family:Outfit,sans-serif;width:100%}
.lt-crumb{display:flex;gap:8px;font-size:13px;color:var(--mh-text-2);margin-bottom:14px}.lt-crumb b{color:var(--mh-text)}
.lt-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-end;flex-wrap:wrap;margin-bottom:22px}
.lt-head h1{font:620 32px Inter,sans-serif;color:var(--mh-text);margin:0 0 6px}.lt-head p{margin:0;color:var(--mh-text-2);font-size:14px;max-width:560px}
.lt-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.lt-saved{font-size:12px;color:var(--mh-accent)}
.lt-btn{font:600 13px Outfit,sans-serif;padding:9px 14px;border-radius:6px;border:1px solid var(--mh-line);background:var(--mh-hover);color:var(--mh-accent);cursor:pointer}
.lt-btn:hover{background:var(--mh-active)}.lt-ghost{border-color:var(--mh-line);background:none;color:var(--mh-text-2)}
.lt-test,.lt-filter{background:var(--mh-card);border:1px solid var(--mh-line);border-radius:8px;padding:14px 16px;margin-bottom:14px}
.lt-test label{display:flex;gap:12px;align-items:center;font-weight:600;font-size:13px;white-space:nowrap}
.lt-page input[type=search],.lt-add{flex:1;width:100%;background:var(--mh-bg);border:1px solid var(--mh-line);border-radius:6px;color:var(--mh-text);font:14px Outfit,sans-serif;padding:9px 12px;outline:none}
.lt-page input:focus{border-color:var(--mh-accent)}
.lt-test ol{margin:10px 0 0;padding:0;list-style:none;display:grid;gap:6px}.lt-test ol:empty{display:none}
.lt-test li{display:flex;gap:10px;align-items:center;font-size:13px}.lt-test li b{color:var(--mh-accent);min-width:44px;text-align:right}
.lt-test li i{font-style:normal;color:var(--mh-text-2)}
.lt-filter{display:flex;gap:12px;align-items:center}.lt-filter span{font-size:12px;color:var(--mh-text-2);white-space:nowrap}
.lt-rank{margin:22px 0 8px;font:600 16px Inter,sans-serif;color:var(--mh-text);display:flex;gap:10px;align-items:center}.lt-pill{font:700 10px Outfit,sans-serif;padding:3px 7px;border-radius:6px;background:var(--mh-active);color:var(--mh-accent)}.lt-title i{font-style:normal;font-weight:400;font-size:12px;color:var(--mh-text-2)}.lt-lang{display:flex;gap:2px;padding:3px;border-radius:6px;border:1px solid var(--mh-line)}.lt-lang button{min-width:40px;padding:6px 8px;border:0;border-radius:7px;background:none;color:var(--mh-text-2);font:700 12px Outfit,sans-serif;cursor:pointer}.lt-lang button[aria-pressed=true]{background:var(--mh-active);color:var(--mh-accent)}.lt-row[hidden],.lt-rank[hidden]{display:none}
.lt-row{display:grid;grid-template-columns:64px minmax(0,1fr);gap:4px 14px;padding:12px 14px;border:1px solid var(--mh-line);border-radius:8px;background:var(--mh-card);margin-bottom:8px}
.lt-row.is-edited{border-color:var(--mh-text-2)}.lt-num{font:600 12px Inter,sans-serif;color:var(--mh-accent);padding-top:2px}
.lt-title{font-weight:600;font-size:14px;display:flex;gap:10px;align-items:baseline}.lt-title button{margin-left:auto;font:12px Outfit,sans-serif;color:var(--mh-text-2);background:none;border:0;cursor:pointer}
.lt-tags{grid-column:2;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.lt-tag{display:inline-flex;gap:6px;align-items:center;font-size:12px;padding:3px 4px 3px 9px;border-radius:999px;background:var(--mh-hover);border:1px solid var(--mh-line)}
.lt-tag button{border:0;background:none;color:var(--mh-text-2);cursor:pointer;font-size:14px;line-height:1;padding:0 4px}.lt-tag button:hover{color:#ff8080}
.lt-add{flex:0 1 180px;padding:4px 10px;font-size:12px;border-radius:999px}
.lt-sec{border:1px solid var(--mh-line);border-radius:8px;background:var(--mh-card);margin-bottom:8px}
.lt-sec-head{width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;background:none;border:0;color:var(--mh-text);font:inherit;text-align:left;cursor:pointer;border-radius:8px}
.lt-sec-head:hover{background:var(--mh-hover)}.lt-sec-head b{flex:1;min-width:0;font-size:14px;font-weight:600}
.lt-sec-count{font-size:12px;color:var(--mh-text-2);white-space:nowrap}.lt-sec-head svg{flex:none;color:var(--mh-text-2);transition:transform .2s}
.lt-sec-head[aria-expanded="true"] svg{transform:rotate(180deg)}
.lt-sec-body{padding:2px 14px 12px;border-top:1px solid var(--mh-line)}
.lt-grp h3{margin:14px 0 6px;font-size:12px;font-weight:600;color:var(--mh-text-2)}
.lt-sec .lt-row{display:block;padding:9px 0;border:0;border-bottom:1px solid var(--mh-line);border-radius:0;background:none;margin:0}
.lt-sec .lt-grp:last-child .lt-row:last-child{border-bottom:0}
.lt-sec .lt-row.is-edited{box-shadow:inset 3px 0 0 var(--mh-text-2);padding-left:10px}
.lt-name{display:flex;align-items:baseline;gap:8px;margin-bottom:6px;font-size:13.5px}.lt-name b{font-weight:600}
.lt-actions{margin-left:auto;display:flex;gap:4px;flex:none}
.lt-actions a,.lt-actions button{font:500 12px Inter,sans-serif;color:var(--mh-text-2);background:none;border:1px solid var(--mh-line);border-radius:6px;padding:3px 8px;text-decoration:none;cursor:pointer}
.lt-actions a:hover,.lt-actions button:hover{background:var(--mh-hover);color:var(--mh-text)}
.lt-actions .lt-edit{color:var(--mh-text);border-color:var(--mh-line-strong)}
@media (max-width:767px){.lt-name{flex-wrap:wrap}.lt-actions{margin-left:0;width:100%}}
.lt-sec .lt-tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
@media (max-width:767px){.lt-page{padding:20px 14px 60px}.lt-test label{flex-direction:column;align-items:stretch}.lt-row{grid-template-columns:1fr}.lt-tags{grid-column:1}}
</style>'''
s = s.replace('</head>', STYLE + '</head>', 1)
# insert before mirror.js whatever its version is (a fixed '?v=' match broke silently after a bump)
V = re.search(r'assets/mirror\.js\?v=(\d+)', s).group(1)
s, n = re.subn(r'<script src="assets/mirror\.js', f'<script src="assets/search-engine.js?v={V}"></script><script src="assets/admin-lesson-tags.js?v={V}"></script><script src="assets/mirror.js', s, count=1)
assert n == 1, 'mirror.js script tag not found'
(app / 'admin-lesson-tags.html').write_text(s, encoding='utf-8', newline='')
print('wrote admin-lesson-tags.html', len(s))
