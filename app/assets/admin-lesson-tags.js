// Lesson tags editor: internal tags of every platform video (videos.json), read by both searches
// (Courses page and MetaRank). Edits live in localStorage under 'mh-lesson-tags' ({lessonId: [tags]})
// and override videos.json in this browser; "Export videos.json" gives the file to publish them.
document.addEventListener('DOMContentLoaded', function () {
  var KEY = 'mh-lesson-tags';
  var page = document.querySelector('.lt-page');
  var list = page.querySelector('.lt-list');
  var saved = page.querySelector('.lt-saved');
  var filter = page.querySelector('.lt-filter input');
  var count = page.querySelector('.lt-filter span');
  var test = page.querySelector('.lt-test input');
  var testOut = page.querySelector('.lt-test ol');
  var langBtns = [].slice.call(page.querySelectorAll('.lt-lang button'));
  var docs = [], original = {}, edits = {}, engines = {}, lang = 'all';

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clean(t) { return t.trim().replace(/\s+/g, ' ').toLowerCase(); }
  function title(d) { return d.num ? d.title.replace(/^\s*[\d.]+\.?\s*/, '') : d.title; }
  function group(d) { return d.course + ' · ' + d.module; }

  function persist() {
    var n = Object.keys(edits).length;
    if (n) localStorage.setItem(KEY, JSON.stringify(edits)); else localStorage.removeItem(KEY);
    saved.textContent = n ? n + (n === 1 ? ' lesson edited, saved in this browser' : ' lessons edited, saved in this browser') : '';
    ['en', 'pt'].forEach(function (l) {
      engines[l] = MetaSearch.build(docs.filter(function (d) { return d.lang === l; }).map(function (d) {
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
    row.innerHTML = '<span class="lt-num">' + esc(d.num) + '</span>' +
      '<div class="lt-title">' + esc(title(d)) + '<i>' + esc(d.sub) + '</i>' + (edits[d.id] ? '<button type="button" data-act="undo">Undo edits</button>' : '') + '</div>' +
      '<div class="lt-tags">' + d.tags.map(function (t, i) {
        return '<span class="lt-tag">' + esc(t) + '<button type="button" data-rm="' + i + '" aria-label="Remove tag ' + esc(t) + '">×</button></span>';
      }).join('') + '<input class="lt-add" placeholder="Add tag, Enter" aria-label="Add tag to ' + esc(d.num) + '"></div>';
  }

  function render() {
    var html = '', g = '';
    docs.forEach(function (d) {
      if (group(d) !== g) { g = group(d); html += '<h2 class="lt-rank"><span class="lt-pill">' + d.lang.toUpperCase() + '</span>' + esc(g) + '</h2>'; }
      html += '<div class="lt-row" data-id="' + d.id + '"></div>';
    });
    list.innerHTML = html;
    docs.forEach(renderRow);
    applyFilter();
  }

  function applyFilter() {
    var q = MetaSearch.fold(filter.value.trim()), shown = 0;
    docs.forEach(function (d) {
      var ok = (lang === 'all' || d.lang === lang) && (!q || MetaSearch.fold(d.num + ' ' + d.title + ' ' + d.sub + ' ' + d.tags.join(' ')).indexOf(q) !== -1);
      list.querySelector('[data-id="' + d.id + '"]').hidden = !ok; if (ok) shown++;
    });
    list.querySelectorAll('.lt-rank').forEach(function (h) {
      var el = h.nextElementSibling, any = false;
      while (el && !el.classList.contains('lt-rank')) { if (!el.hidden) any = true; el = el.nextElementSibling; }
      h.hidden = !any;
    });
    count.textContent = shown + ' of ' + docs.length + ' videos';
  }

  // the same ranking students get, with the same 15% floor
  function runTest() {
    var q = test.value.trim();
    var engine = engines[lang === 'pt' ? 'pt' : 'en'];
    testOut.innerHTML = !q || !engine ? '' : engine.search(q, { all: true }).filter(function (h) { return h.match >= 0.15; }).slice(0, 6).map(function (h) {
      return '<li><b>' + Math.round(h.match * 100) + '%</b><span>' + esc(h.doc.num) + ' ' + esc(title(h.doc.d)) + ' <i>' + esc(h.doc.d.course) + '</i>' + '</span><i>' + esc(h.doc.tags.slice(0, 4).join(', ')) + '</i></li>';
    }).join('') || '<li><i>No lesson reaches 15%. Add a tag to the lesson that should answer this.</i></li>';
  }

  list.addEventListener('click', function (e) {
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
  filter.addEventListener('input', applyFilter);
  langBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      lang = b.dataset.lang;
      langBtns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      applyFilter(); runTest();
    });
  });
  test.addEventListener('input', runTest);
  page.querySelector('[data-act="export"]').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(docs, null, 0).replace(/},{/g, '},\n{')], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'videos.json'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  page.querySelector('[data-act="reset"]').addEventListener('click', function () {
    if (!Object.keys(edits).length || !confirm('Discard every tag edit saved in this browser?')) return;
    edits = {}; docs.forEach(function (d) { d.tags = original[d.id].slice(); });
    persist(); render();
  });

  fetch('assets/videos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
    try { edits = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (err) { edits = {}; }
    docs = data;
    docs.forEach(function (d) {
      original[d.id] = d.tags.slice();
      if (Array.isArray(edits[d.id])) d.tags = edits[d.id].slice(); else delete edits[d.id];
    });
    render();
    persist();
  });
});
