// Courses page: search every video on the platform (videos.json, all showcases), one ranked
// index per language with an EN/PT switch. Results are a thumbnail grid with a match %; the
// course carousel hides while a search is active. Admin tag edits (localStorage) apply here too.
(function () {
  var box = document.querySelector('.mc-all');
  if (!box || !window.MetaSearch) return;
  var input = box.querySelector('.mc-search input');
  var label = box.querySelector('.mc-search');
  var status = box.querySelector('.mc-status');
  var results = box.querySelector('.mc-results');
  var langBtns = [].slice.call(box.querySelectorAll('.mc-lang button'));
  var MIN_MATCH = 0.15, indexes = null;
  var lang = localStorage.getItem('mh-search-lang') === 'pt' ? 'pt' : 'en';

  function fold(s) { return MetaSearch.fold(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function marks(raw, words) {
    var f = fold(raw), on = new Array(raw.length).fill(false), out = '', k;
    words.forEach(function (w) { for (k = f.indexOf(w); k !== -1; k = f.indexOf(w, k + 1)) for (var x = k; x < k + w.length; x++) on[x] = true; });
    for (k = 0; k < raw.length; k++) {
      if (on[k] && (k === 0 || !on[k - 1])) out += '<mark class="mc-hit">';
      out += esc(raw[k]);
      if (on[k] && (k === raw.length - 1 || !on[k + 1])) out += '</mark>';
    }
    return out;
  }

  function card(v, words, match) {
    var a = document.createElement('a');
    a.className = 'mc-card';
    a.href = v.href;
    var title = v.num ? v.title.replace(/^\s*[\d.]+\.?\s*/, '') : v.title;
    a.innerHTML = '<div class="mc-card-thumb" data-num="' + esc(v.num || '') + '">' +
      (v.thumb ? '<img src="' + esc(v.thumb) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</div>' +
      '<div class="mc-card-body"><span class="mc-meta">' + (v.num ? '<span class="mc-num">' + esc(v.num) + '</span>' : '') +
      '<span class="mc-match" title="How closely this video matches your search">' + Math.round(match * 100) + '%</span></span>' +
      '<h3>' + marks(title, words) + '</h3>' +
      '<span class="mc-card-where">' + esc(v.course) + ' · ' + esc(v.sub) + '</span></div>';
    return a;
  }

  function run() {
    var raw = input.value.trim(), q = fold(raw);
    label.classList.toggle('has-value', !!q);
    document.body.classList.toggle('mc-all-searching', !!q);
    results.innerHTML = '';
    if (!q) { status.textContent = ''; box.classList.remove('is-empty'); return; }
    if (!indexes) { status.textContent = 'Loading videos…'; return; }
    var words = q.split(/[^a-z0-9.]+/).filter(function (w) { return w.length > 2; }), hits = 0;
    indexes[lang].search(raw, { all: true }).forEach(function (h) {
      if (h.match < MIN_MATCH) return;
      results.appendChild(card(h.doc.v, words, h.match)); hits++;
    });
    status.textContent = hits + (hits === 1 ? ' video found' : ' videos found') + (lang === 'pt' ? ' in Portuguese' : ' in English');
    box.classList.toggle('is-empty', !hits);
  }

  function setLang(l) {
    lang = l; localStorage.setItem('mh-search-lang', l);
    langBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
    input.placeholder = l === 'pt' ? 'Buscar em todos os vídeos' : 'Search every video on MetaHub';
    run();
  }
  langBtns.forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); input.focus(); }); });
  input.addEventListener('input', run);
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; run(); } });
  box.querySelector('.mc-search-clear').addEventListener('click', function () { input.value = ''; run(); input.focus(); });
  setLang(lang);

  fetch('assets/videos.json').then(function (r) { return r.json(); }).then(function (videos) {
    var edits = {};
    try { edits = JSON.parse(localStorage.getItem('mh-lesson-tags') || '{}'); } catch (err) { /* keep file tags */ }
    var docs = { en: [], pt: [] };
    videos.forEach(function (v) {
      docs[v.lang].push({ id: v.id, num: v.num, title: v.title, tags: Array.isArray(edits[v.id]) ? edits[v.id] : v.tags,
        domain: v.sub + ' | ' + v.module, rank: v.course, v: v });
    });
    indexes = { en: MetaSearch.build(docs.en), pt: MetaSearch.build(docs.pt) };
    run();
  });
})();
