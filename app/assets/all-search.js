// Courses page: search every video on the platform (videos.json, all showcases), one ranked
// index per language with an EN/PT switch. Results are a thumbnail grid with a match %; the
// course carousel hides while a search is active. Admin tag edits (localStorage) apply here too.
// A Videos | Files switch searches files.json instead: Code Library, Drive and lesson files.
(function () {
  var box = document.querySelector('.mc-all');
  if (!box || !window.MetaSearch) return;
  var input = box.querySelector('.mc-search input');
  var label = box.querySelector('.mc-search');
  var status = box.querySelector('.mc-status');
  var results = box.querySelector('.mc-results');
  var langBtns = [].slice.call(box.querySelectorAll('.mc-lang:not(.mc-kind) button'));
  var kindBtns = [].slice.call(box.querySelectorAll('.mc-kind button'));
  var empty = box.querySelector('.mc-empty');
  var MIN_MATCH = 0.15, indexes = null, fileIndexes = null;
  var kind = localStorage.getItem('mh-search-kind') === 'files' ? 'files' : 'videos';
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

  // MetaHub English/Portuguese hold several courses as modules; name the course, not the showcase
  var MODULE_NAME = { 'MetaRank Content': 'MetaRank', 'Conteúdos do MetaRank': 'MetaRank',
    'Meta-Analysis Academy': 'Meta-Analysis Academy', 'CV Premium': 'CV Premium',
    'Monthly Events': 'Monthly classes', 'Eventos Mensais': 'Monthly classes', 'Start Here': 'First Steps', 'Comece aqui': 'First Steps' };
  function courseOf(v) {
    var name = /^MetaHub (English|Portuguese)$/.test(v.course) ? (MODULE_NAME[v.module] || 'MetaHub') : v.course;
    return name.replace(/\s*\(PT\)$|\s+PT$/, '').trim();
  }

  // one card per video, kept between keystrokes: only the highlight and the match change, so the
  // thumbnails never reload and nothing blinks while the person types
  var cards = {};
  function card(v, words, match) {
    var title = v.num ? v.title.replace(/^\s*[\d.]+\.?\s*/, '') : v.title, a = cards[v.id];
    if (!a) {
      a = cards[v.id] = document.createElement('a');
      a.className = 'mc-card';
      a.href = v.href;
      a.innerHTML = '<div class="mc-card-thumb" data-num="' + esc(v.num || '') + '">' +
        (v.thumb ? '<img src="' + esc(v.thumb) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</div>' +
        '<div class="mc-card-body"><span class="mc-meta">' + (v.num ? '<span class="mc-num">' + esc(v.num) + '</span>' : '') +
        '<span class="mc-match" title="How closely this video matches your search"></span></span>' +
        '<h3></h3><span class="mc-card-where">' + esc(v.sub) + '</span></div>';
    }
    a.querySelector('.mc-match').textContent = Math.round(match * 100) + '%';
    a.querySelector('h3').innerHTML = marks(title, words);
    return a;
  }

  function size(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b ? Math.max(1, Math.round(b / 1024)) + ' KB' : ''; }
  function fileCard(f, words, match) {
    var a = cards[f.id];
    if (!a) {
      a = cards[f.id] = document.createElement('a');
      a.className = 'mc-card mc-file';
      a.href = f.href;
      a.innerHTML = '<div class="mc-card-thumb mc-file-thumb"><b>' + esc(f.ext.toUpperCase()) + '</b><small>' + size(f.size) + '</small></div>' +
        '<div class="mc-card-body"><span class="mc-meta"><span class="mc-match" title="How closely this file matches your search"></span></span>' +
        '<h3></h3><span class="mc-card-where">' + esc(f.source === 'Lesson' ? 'In lesson: ' + f.where : f.where) + '</span></div>';
    }
    a.querySelector('.mc-match').textContent = Math.round(match * 100) + '%';
    a.querySelector('h3').innerHTML = marks(f.name, words);
    return a;
  }
  var SOURCE = { 'Code Library': 'Code Library', 'Drive': 'Drive', 'Lesson': 'Lesson files' };

  function run() {
    var raw = input.value.trim(), q = fold(raw);
    label.classList.toggle('has-value', !!q);
    document.body.classList.toggle('mc-all-searching', !!q);
    if (!q) { results.replaceChildren(); status.textContent = ''; box.classList.remove('is-empty'); return; }
    var files = kind === 'files', idx = files ? fileIndexes : indexes, noun = files ? ['file', 'files'] : ['video', 'videos'];
    if (!idx) { results.replaceChildren(); status.textContent = 'Loading ' + noun[1] + '…'; return; }
    var words = MetaSearch.tokens(raw).filter(function (w) { return w.length > 2; }), hits = 0;
    // grouped by the course a video comes from; groups ordered by their best match
    var groups = new Map();
    idx[lang].search(raw, { all: true }).forEach(function (h) {
      if (h.match < MIN_MATCH) return;
      if (files) { // grouped by where the file lives
        var src = SOURCE[h.doc.f.source], fg = groups.get(src);
        if (!fg) groups.set(src, fg = { cards: [] });
        fg.cards.push(fileCard(h.doc.f, words, h.match)); hits++; return;
      }
      var name = courseOf(h.doc.v), g = groups.get(name);
      if (!g) groups.set(name, g = { cards: [], titles: new Set() });
      if (g.titles.has(h.doc.v.title)) return; // same video listed in two places (CV Premium)
      g.titles.add(h.doc.v.title);
      g.cards.push(card(h.doc.v, words, h.match)); hits++;
    });
    var frag = document.createDocumentFragment();
    groups.forEach(function (g, name) {
      var sec = document.createElement('section');
      sec.className = 'mc-group';
      sec.innerHTML = '<div class="mc-group-bar"><h3 class="mc-group-head"><small>' + (files ? 'Source' : 'Course') + '</small>' + esc(name) +
        '<span>' + g.cards.length + ' ' + noun[g.cards.length === 1 ? 0 : 1] + '</span></h3>' +
        '<div class="mc-group-nav"><button type="button" class="mc-strip-btn" data-step="-1" aria-label="Previous ' + noun[1] + ' in ' + esc(name) + '">‹</button>' +
        '<span class="mc-strip-page"></span>' +
        '<button type="button" class="mc-strip-btn" data-step="1" aria-label="Next ' + noun[1] + ' in ' + esc(name) + '">›</button></div></div>' +
        '<div class="mc-group-grid"></div>';
      g.cards.forEach(function (c) { sec.lastChild.appendChild(c); });
      frag.appendChild(sec);
    });
    // one swap, at the old height: the page never gets shorter for a moment, so it does not jump
    results.style.minHeight = results.offsetHeight + 'px';
    results.replaceChildren(frag);
    strips();
    requestAnimationFrame(function () { results.style.minHeight = ''; });
    status.textContent = hits + ' ' + noun[hits === 1 ? 0 : 1] + ' found' + (lang === 'pt' ? ' in Portuguese' : ' in English');
    box.classList.toggle('is-empty', !hits);
  }

  // each course is one row: 4 videos on wide screens, 3 on medium, 1 on phones; arrows page through it
  function perRow(w) { return w >= 1000 ? 4 : w >= 680 ? 3 : 1; }
  function strips() {
    results.querySelectorAll('.mc-group').forEach(function (sec) {
      var strip = sec.querySelector('.mc-group-grid'), n = strip.children.length, per = perRow(strip.clientWidth);
      strip.style.setProperty('--per', per);
      sec._pages = Math.max(1, Math.ceil(n / per)); sec._page = Math.min(sec._page || 0, sec._pages - 1);
      sec.querySelector('.mc-group-nav').hidden = sec._pages < 2;
      page(sec, 0);
    });
  }
  function page(sec, by) {
    var strip = sec.querySelector('.mc-group-grid');
    sec._page = Math.max(0, Math.min(sec._pages - 1, sec._page + by));
    strip.scrollTo({ left: sec._page * (strip.clientWidth + 14), behavior: by ? 'smooth' : 'auto' }); // a page = the row width + one gap
    var b = sec.querySelectorAll('.mc-strip-btn');
    b[0].disabled = sec._page === 0; b[1].disabled = sec._page >= sec._pages - 1;
    sec.querySelector('.mc-strip-page').textContent = (sec._page + 1) + ' / ' + sec._pages;
  }
  results.addEventListener('click', function (e) {
    var b = e.target.closest('.mc-strip-btn'); if (b) page(b.closest('.mc-group'), +b.dataset.step);
  });
  window.addEventListener('resize', function () { if (results.children.length) strips(); });

  function setLang(l) {
    lang = l; localStorage.setItem('mh-search-lang', l);
    langBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
    placeholder();
    run();
  }
  function placeholder() {
    var pt = lang === 'pt', files = kind === 'files';
    input.placeholder = files ? (pt ? 'Buscar em todos os arquivos' : 'Search every file on MetaHub') : (pt ? 'Buscar em todos os vídeos' : 'Search every video on MetaHub');
    empty.textContent = 'No ' + (files ? 'file' : 'video') + ' matches this search. Try another word or switch the language.';
  }
  function setKind(k) {
    kind = k; localStorage.setItem('mh-search-kind', k);
    kindBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.kind === k)); });
    placeholder(); run();
  }
  kindBtns.forEach(function (b) { b.addEventListener('click', function () { setKind(b.dataset.kind); input.focus(); }); });
  langBtns.forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); input.focus(); }); });
  input.addEventListener('input', run);
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; run(); } });
  box.querySelector('.mc-search-clear').addEventListener('click', function () { input.value = ''; run(); input.focus(); });
  setLang(lang); setKind(kind);

  fetch('assets/videos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (videos) {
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

  // files: Code Library and Drive files have no language of their own, so both indexes hold them
  fetch('assets/files.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (list) {
    var edits = {};
    try { edits = JSON.parse(localStorage.getItem('mh-file-tags') || '{}'); } catch (err) { /* keep file tags */ }
    var docs = { en: [], pt: [] };
    list.forEach(function (f) {
      var d = { id: f.id, title: f.name, tags: Array.isArray(edits[f.id]) ? edits[f.id] : f.tags, domain: f.where, rank: f.source, f: f };
      (f.lang === 'both' ? ['en', 'pt'] : [f.lang]).forEach(function (l) { docs[l].push(d); });
    });
    fileIndexes = { en: MetaSearch.build(docs.en), pt: MetaSearch.build(docs.pt) };
    run();
  });
})();
