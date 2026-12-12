// Videos and tags editor: internal tags of every platform video (videos.json), read by both searches
// (Courses page and MetaRank). Edits live in localStorage under 'mh-lesson-tags' ({lessonId: [tags]})
// and override videos.json in this browser; "Export videos.json" gives the file to publish them.
// ?kind=files edits files.json instead (Code Library, Drive, lesson files), saved under 'mh-file-tags'.
document.addEventListener('DOMContentLoaded', function () {
  var FILES = new URLSearchParams(location.search).get('kind') === 'files';
  var KEY = FILES ? 'mh-file-tags' : 'mh-lesson-tags', NOUN = FILES ? ['file', 'files'] : ['video', 'videos'];
  var page = document.querySelector('.lt-page');
  var list = page.querySelector('.lt-list');
  var saved = page.querySelector('.lt-saved');
  var filter = page.querySelector('.lt-filter input');
  var count = page.querySelector('.lt-filter span');
  var test = page.querySelector('.lt-test input');
  var testOut = page.querySelector('.lt-test ol');
  var langBtns = [].slice.call(page.querySelectorAll('.lt-lang button'));
  var docs = [], original = {}, edits = {}, engines = {}, lang = 'all';
  page.querySelector('.lt-lang').insertAdjacentHTML('beforebegin', '<div class="lt-lang lt-kind" role="group" aria-label="Edit tags of">' +
    '<button type="button" data-kind="" aria-pressed="' + !FILES + '">Videos</button><button type="button" data-kind="files" aria-pressed="' + FILES + '">Files</button></div>');
  page.querySelector('.lt-kind').addEventListener('click', function (e) { var k = e.target.dataset.kind; if (k != null) location.search = k ? '?kind=' + k : ''; });
  if (FILES) {
    page.querySelector('[data-act="export"]').textContent = 'Export files.json';
    filter.placeholder = 'Filter files by name, folder, lesson or tag';
    var intro = page.querySelector('header p');
    if (intro) intro.textContent = 'Internal tags of every file students can find: Code Library, Drive, files attached to lessons and material links in lesson descriptions. Code Library and Drive files show in both languages, so they carry English and Portuguese tags; lesson files follow their lesson. Edits save in this browser; export the JSON to publish them.';
  }
  // lesson id behind a row: a video is its own lesson; a lesson file id is lf:<lessonId>:<name>
  function lessonId(d) { return !FILES ? d.id : /^l[fl]:/.test(d.id) ? d.id.split(':')[1] : ''; }
  function inLang(d, l) { return d.lang === l || d.lang === 'both'; }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clean(t) { return t.trim().replace(/\s+/g, ' ').toLowerCase(); }
  function title(d) { return d.num ? d.title.replace(/^\s*[\d.]+\.?\s*/, '') : d.title; }
  function group(d) { return d.course + ' · ' + d.module; }
  function heading(d) { // where the video sits inside its section: group, then its lesson or domain
    return [d.group, d.sub !== d.title && d.sub !== d.module ? d.sub : ''].filter(Boolean).join(' · ');
  }
  function editUrl(d) { var m = d.href.match(/\/showcases\/([0-9a-f-]+)/); return m && lessonId(d) ? 'admin-course-' + m[1] + '.html?lesson=' + lessonId(d) : ''; } // the replica course manager, pop-up open
  var CHEV = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var shown = {}; // section open/closed; reset when the filter changes (closed by default, open while filtering)

  function persist() {
    var n = Object.keys(edits).length;
    if (n) localStorage.setItem(KEY, JSON.stringify(edits)); else localStorage.removeItem(KEY);
    saved.textContent = n ? n + ' ' + (FILES ? NOUN[n === 1 ? 0 : 1] : n === 1 ? 'lesson' : 'lessons') + ' edited, saved in this browser' : '';
    ['en', 'pt'].forEach(function (l) {
      engines[l] = MetaSearch.build(docs.filter(function (d) { return inLang(d, l); }).map(function (d) {
        return { id: d.id, num: d.num, title: d.title, tags: d.tags, domain: d.sub + ' | ' + d.module, rank: d.course, d: d };
      }));
    });
    runTest();
  }

  function setTags(d, tags) {
    d.tags = tags;
    if (JSON.stringify(tags) === JSON.stringify(original[d.id])) delete edits[d.id]; else edits[d.id] = tags;
    persist();
    renderRow(d);
  }

  function renderRow(d) {
    var row = list.querySelector('[data-id="' + d.id + '"]');
    row.classList.toggle('is-edited', !!edits[d.id]);
    row.innerHTML = '<div class="lt-name">' + (d.num ? '<span class="lt-num">' + esc(d.num) + '</span>' : '') + '<b>' + esc(title(d)) + '</b>' +
      '<span class="lt-actions">' + (edits[d.id] ? '<button type="button" data-act="undo">Undo edits</button>' : '') +
      (lessonId(d) ? '<a href="lesson.html?id=' + lessonId(d) + '">Watch</a>' : '') +
      '<a href="' + esc(d.href) + '"' + (/^https?:/.test(d.href) ? ' target="_blank" rel="noopener" data-live>Platform ↗' : '>Open ' + esc(d.source)) + '</a>' +
      (editUrl(d) ? '<a class="lt-edit" href="' + esc(editUrl(d)) + '" title="Thumbnail, title, description, video and files, in the Edit lesson pop-up">Edit</a>' : '') +
      '</span></div>' +
      '<div class="lt-tags">' + d.tags.map(function (t, i) {
        return '<span class="lt-tag">' + esc(t) + '<button type="button" data-rm="' + i + '" aria-label="Remove tag ' + esc(t) + '">×</button></span>';
      }).join('') + '<input class="lt-add" placeholder="Add tag, Enter" aria-label="Add tag to ' + esc(title(d)) + '"></div>';
  }

  function render() {
    var secs = [], byKey = {};
    docs.forEach(function (d) {
      var k = group(d), sec = byKey[k];
      if (!sec) { sec = byKey[k] = { key: k, lang: d.lang, heads: [], byHead: {} }; secs.push(sec); }
      var h = heading(d), grp = sec.byHead[h];
      if (!grp) { grp = sec.byHead[h] = { name: h, docs: [] }; sec.heads.push(grp); }
      grp.docs.push(d);
    });
    list.innerHTML = secs.map(function (sec) {
      return '<section class="lt-sec" data-key="' + esc(sec.key) + '"><button type="button" class="lt-sec-head" aria-expanded="false">' +
        '<span class="lt-pill">' + (sec.lang === 'both' ? 'EN+PT' : sec.lang.toUpperCase()) + '</span><b>' + esc(sec.key) + '</b><span class="lt-sec-count"></span>' + CHEV + '</button>' +
        '<div class="lt-sec-body" hidden>' + sec.heads.map(function (grp) {
          return '<div class="lt-grp">' + (grp.name ? '<h3>' + esc(grp.name) + '</h3>' : '') +
            grp.docs.map(function (d) { return '<div class="lt-row" data-id="' + d.id + '"></div>'; }).join('') + '</div>';
        }).join('') + '</div></section>';
    }).join('');
    docs.forEach(renderRow);
    applyFilter();
  }

  function applyFilter() {
    var q = MetaSearch.fold(filter.value.trim()), total = 0;
    docs.forEach(function (d) {
      var ok = (lang === 'all' || inLang(d, lang)) && (!q || MetaSearch.fold(d.num + ' ' + d.title + ' ' + d.sub + ' ' + (d.group || '') + ' ' + d.tags.join(' ')).indexOf(q) !== -1);
      list.querySelector('[data-id="' + d.id + '"]').hidden = !ok; if (ok) total++;
    });
    list.querySelectorAll('.lt-grp').forEach(function (g) { g.hidden = !g.querySelector('.lt-row:not([hidden])'); });
    list.querySelectorAll('.lt-sec').forEach(function (sec) {
      var n = sec.querySelectorAll('.lt-row:not([hidden])').length, key = sec.dataset.key;
      sec.hidden = !n;
      sec.querySelector('.lt-sec-count').textContent = n + ' ' + NOUN[n === 1 ? 0 : 1];
      var open = key in shown ? shown[key] : !!q;
      sec.querySelector('.lt-sec-body').hidden = !open;
      sec.querySelector('.lt-sec-head').setAttribute('aria-expanded', String(open));
    });
    count.textContent = total + ' of ' + docs.length + ' ' + NOUN[1];
  }

  // the same ranking students get, with the same 15% floor
  function runTest() {
    var q = test.value.trim();
    var engine = engines[lang === 'pt' ? 'pt' : 'en'];
    testOut.innerHTML = !q || !engine ? '' : engine.search(q, { all: true }).filter(function (h) { return h.match >= 0.15; }).slice(0, 6).map(function (h) {
      return '<li><b>' + Math.round(h.match * 100) + '%</b><span>' + esc(h.doc.num) + ' ' + esc(title(h.doc.d)) + ' <i>' + esc(h.doc.d.course) + '</i>' + '</span><i>' + esc(h.doc.tags.slice(0, 4).join(', ')) + '</i></li>';
    }).join('') || '<li><i>No ' + NOUN[0] + ' reaches 15%. Add a tag to the ' + NOUN[0] + ' that should answer this.</i></li>';
  }

  list.addEventListener('click', function (e) {
    var head = e.target.closest('.lt-sec-head');
    if (head) { var body = head.nextElementSibling; shown[head.parentNode.dataset.key] = body.hidden; applyFilter(); return; }
    var row = e.target.closest('.lt-row'); if (!row) return;
    var d = docs.find(function (x) { return x.id === row.dataset.id; });
    if (e.target.dataset.rm != null) setTags(d, d.tags.filter(function (_, i) { return i !== +e.target.dataset.rm; }));
    else if (e.target.dataset.act === 'undo') setTags(d, original[d.id].slice());
  });
  list.addEventListener('keydown', function (e) {
    if (!e.target.classList.contains('lt-add') || (e.key !== 'Enter' && e.key !== ',')) return;
    e.preventDefault();
    var row = e.target.closest('.lt-row'), d = docs.find(function (x) { return x.id === row.dataset.id; });
    var add = e.target.value.split(',').map(clean).filter(function (t) { return t && d.tags.indexOf(t) === -1; });
    if (!add.length) return;
    setTags(d, d.tags.concat(add));
    list.querySelector('[data-id="' + d.id + '"] .lt-add').focus();
  });
  filter.addEventListener('input', function () { shown = {}; applyFilter(); });
  langBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      lang = b.dataset.lang;
      langBtns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      applyFilter(); runTest();
    });
  });
  test.addEventListener('input', runTest);
  page.querySelector('[data-act="export"]').addEventListener('click', function () {
    var out = !FILES ? docs : docs.map(function (d) { // back to the files.json shape, without the editor's fields
      return { id: d.id, name: d.name, ext: d.ext, size: d.size, source: d.source, where: d.where, lang: d.lang, href: d.href, tags: d.tags };
    });
    var blob = new Blob([JSON.stringify(out, null, 0).replace(/},{/g, '},\n{')], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = FILES ? 'files.json' : 'videos.json'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  page.querySelector('[data-act="reset"]').addEventListener('click', function () {
    if (!Object.keys(edits).length || !confirm('Discard every tag edit saved in this browser?')) return;
    edits = {}; docs.forEach(function (d) { d.tags = original[d.id].slice(); });
    persist(); render();
  });

  fetch(FILES ? 'assets/files.json' : 'assets/videos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
    try { edits = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (err) { edits = {}; }
    docs = data;
    // files wear the video fields the editor groups by: section = source · top folder (or lesson language)
    if (FILES) docs.forEach(function (d) {
      d.title = d.name + (d.ext && d.ext !== 'link' ? '.' + d.ext : ''); d.num = ''; d.group = ''; d.course = d.source;
      d.module = d.source === 'Lesson' ? (d.lang === 'pt' ? 'Portuguese lessons' : 'English lessons') : d.where.split(' › ')[0];
      d.sub = d.where;
    });
    docs.forEach(function (d) {
      original[d.id] = d.tags.slice();
      if (Array.isArray(edits[d.id])) d.tags = edits[d.id].slice(); else delete edits[d.id];
    });
    render();
    persist();
  });
});
