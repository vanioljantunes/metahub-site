// Every page: phone drawer. On the MetaRank page also collapsible ranks,
// the rank switcher and search across every rank.
(function () {
  var root = document.documentElement;

  // ---- phone drawer (replaces the icon rail below 768px) ----
  var side = document.querySelector('.mh-sidebar');
  var main = document.querySelector('main');
  if (side && main) {
    root.classList.add('mc-has-drawer');
    var logo = (document.querySelector('.mh-brand-dark') || {}).src || ''; // the top bar is navy in both themes: white lockup
    var cur = document.querySelector('.mh-nav-item.active span, .mh-nav-child.active');
    var here = cur ? cur.textContent.trim() : 'MetaHub'; // shared drawer: name the page the student is on
    main.insertAdjacentHTML('afterbegin',
      '<div class="mc-topbar"><button type="button" class="mc-icon-btn mc-menu" aria-label="Open menu" aria-expanded="false">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>' +
      '<a href="index.html"><img src="' + logo + '" alt="MetaHub"></a><span class="mc-topbar-title">' + here + '</span></div>');
    document.body.insertAdjacentHTML('beforeend', '<div class="mc-scrim"></div>');
    var menu = document.querySelector('.mc-menu');
    var setDrawer = function (open) {
      root.classList.toggle('mc-drawer-open', open);
      menu.setAttribute('aria-expanded', String(open));
    };
    menu.addEventListener('click', function () { setDrawer(!root.classList.contains('mc-drawer-open')); });
    document.querySelector('.mc-scrim').addEventListener('click', function () { setDrawer(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setDrawer(false); });
  }

  // ---- links into the platform's lessons open the replica's lesson page ----
  function localize(scope) {
    var mods = [];
    (scope || document).querySelectorAll('a[href*="metahub.metaanalysisacademy.com/showcases/"]').forEach(function (a) {
      var h = a.getAttribute('href'), l = h.match(/[?&]lesson=([0-9a-f-]+)/), s = h.match(/submodules\/([0-9a-f-]+)/), m = h.match(/modules\/([0-9a-f-]+)/);
      if (a.closest('.ls-player, .ls-file') || a.hasAttribute('data-live')) return; // links meant for the members area stay external
      if (l) a.setAttribute('href', 'lesson.html?id=' + l[1]);
      else if (s) a.setAttribute('href', 'lesson.html?sub=' + s[1]);
      else if (m) mods.push([a, m[1]]);
      a.removeAttribute('target');
    });
    if (mods.length) fetch('assets/videos.json').then(function (r) { return r.json(); }).then(function (v) {
      mods.forEach(function (p) {
        var first = v.find(function (x) { return x.href.indexOf('modules/' + p[1] + '/') !== -1; });
        // an Academy module opens its module list, any other module its first lesson
        if (first) p[0].setAttribute('href', first.module === 'Meta-Analysis Academy' ? 'academy-modules.html?lang=' + first.lang : 'lesson.html?id=' + first.id);
      });
    });
  }
  localize();
  new MutationObserver(function (list) { list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) localize(n.parentNode || n); }); }); })
    .observe(document.body, { childList: true, subtree: true });

  // only the MetaRank page has rank lists; Courses search and Monthly classes reuse .mc-page styling
  var page = [].slice.call(document.querySelectorAll('.mc-page')).find(function (p) { return p.querySelector('.mc-rank'); });
  if (!page) return;
  var ranks = [].slice.call(page.querySelectorAll('.mc-rank'));
  var chips = [].slice.call(page.querySelectorAll('.mc-chip'));
  var pill = page.querySelector('.mc-chip-pill');
  var toolbar = page.querySelector('.mc-toolbar');

  // ---- collapse / expand ----
  function setOpen(rank, open) {
    rank.classList.toggle('is-open', open);
    if (typeof fit === 'function' && page.classList.contains('mc-has-ranks')) setTimeout(fit); // full-window view follows the open rank
    rank.querySelector('.mc-rank-head').setAttribute('aria-expanded', String(open));
  }
  // one rank open at a time, in one step: the others snap shut and this one snaps open (its
  // domains fade in), so the page has its final height before the scroll starts
  function openOnly(rank) {
    ranks.forEach(function (o) {
      if (o !== rank && !o.classList.contains('is-open')) return;
      o.classList.add('is-instant'); setOpen(o, o === rank);
      o.offsetHeight; o.classList.remove('is-instant');
    });
    expandAll.setAttribute('aria-pressed', 'false');
    expandAll.setAttribute('aria-label', 'Expand all ranks');
  }
  function glide(rank) {
    if (fitting() || (page.clientWidth >= 1080 && innerHeight >= 600)) { fit(); return; } // the window shows the rank already
    rank.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  ranks.forEach(function (r) {
    r.querySelector('.mc-rank-head').addEventListener('click', function () {
      if (r.classList.contains('is-open')) { setOpen(r, false); chips.forEach(function (c) { c.setAttribute('aria-current', 'false'); }); movePill(); fit(); return; }
      else { var top = r.getBoundingClientRect().top; openOnly(r); if (r.getBoundingClientRect().top !== top) glide(r); }
      markCurrent(r);
    });
  });
  var expandAll = page.querySelector('.mc-expand');
  expandAll.addEventListener('click', function () {
    var open = expandAll.getAttribute('aria-pressed') !== 'true';
    ranks.forEach(function (r) { setOpen(r, open); });
    expandAll.setAttribute('aria-pressed', String(open));
    expandAll.setAttribute('aria-label', open ? 'Collapse all ranks' : 'Expand all ranks');
  });

  // ---- rank switcher: open that rank and glide to it ----
  function markCurrent(rank) {
    var n = rank.getAttribute('data-rank');
    chips.forEach(function (c) { c.setAttribute('aria-current', String(c.getAttribute('data-rank') === n)); });
    movePill();
  }
  function movePill() {
    var c = page.querySelector('.mc-chip[aria-current="true"]');
    if (!c || !c.offsetWidth) { pill.style.opacity = 0; return; }
    pill.style.opacity = 1;
    pill.style.width = c.offsetWidth + 'px';
    pill.style.transform = 'translateX(' + c.offsetLeft + 'px)';
  }
  chips.forEach(function (c) {
    c.addEventListener('click', function () {
      var r = page.querySelector('.mc-rank[data-rank="' + c.getAttribute('data-rank') + '"]');
      if (search.value) { search.value = ''; runSearch(); }
      openOnly(r); glide(r); markCurrent(r);
    });
  });
  window.addEventListener('resize', movePill);
  // Ctrl/Cmd + K jumps to the search, as the hint in the field says
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); } });
  movePill(); // no rank chosen yet: the four sections start collapsed

  // ---- wide screens: the page is the window (no page scroll), one rank, lessons paged by arrows ----
  page.classList.add('mc-has-ranks');
  // metarank.html#metarank-2 (the hub's rank buttons) opens that rank on arrival
  var hashRank = location.hash.match(/^#metarank-([1-4])$/);
  if (hashRank) { var hr = page.querySelector('.mc-rank[data-rank="' + hashRank[1] + '"]'); if (hr) { openOnly(hr); markCurrent(hr); } }
  function fitting() { return document.documentElement.classList.contains('mc-fit'); }
  function fit() { // the page starts with the four ranks collapsed; opening one fills the window with it
    var on = !!page.querySelector('.mc-rank.is-open') && page.clientWidth >= 1080 && innerHeight >= 600 && !page.classList.contains('is-searching');
    if (on !== fitting()) { document.documentElement.classList.toggle('mc-fit', on); if (on) window.scrollTo(0, 0); }
    if (on) lanes();
  }
  function lanes() {
    page.querySelectorAll('.mc-rank.is-open .mc-domain').forEach(function (d) {
      var l = d.querySelector('.mc-lessons');
      if (!d.querySelector('.mc-lane-arrow')) {
        l.insertAdjacentHTML('beforebegin', '<button type="button" class="mc-lane-arrow prev" aria-label="Previous lessons">‹</button>');
        l.insertAdjacentHTML('afterend', '<button type="button" class="mc-lane-arrow next" aria-label="Next lessons">›</button>');
        d.querySelector('.mc-lane-arrow.prev').addEventListener('click', function () { step(d, -1); });
        d.querySelector('.mc-lane-arrow.next').addEventListener('click', function () { step(d, 1); });
      }
      l.style.setProperty('--per', Math.max(1, Math.floor((l.clientWidth + 10) / 190))); // cards of at least 180px
      step(d, 0);
    });
  }
  function step(d, by) {
    var l = d.querySelector('.mc-lessons'), per = +l.style.getPropertyValue('--per') || 1;
    var pages = Math.max(1, Math.ceil(l.querySelectorAll('.mc-lesson:not([hidden])').length / per));
    d._page = Math.max(0, Math.min(pages - 1, (d._page || 0) + by));
    l.scrollTo({ left: d._page * (l.clientWidth + 10), behavior: by ? 'smooth' : 'auto' }); // one page = the lane width + one gap
    d.querySelector('.mc-lane-arrow.prev').disabled = d._page === 0;
    d.querySelector('.mc-lane-arrow.next').disabled = d._page >= pages - 1;
  }
  new MutationObserver(fit).observe(page, { attributes: true, attributeFilter: ['class'] }); // search on/off
  window.addEventListener('resize', fit);
  fit();

  // ---- phone: one button flips the toolbar between ranks and search ----
  var mode = page.querySelector('.mc-mode');
  var ICON_SEARCH = mode.innerHTML;
  var ICON_RANKS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
  mode.addEventListener('click', function () {
    var toSearch = !toolbar.classList.contains('is-search');
    toolbar.classList.toggle('is-search', toSearch);
    mode.innerHTML = toSearch ? ICON_RANKS : ICON_SEARCH;
    mode.setAttribute('aria-label', toSearch ? 'Show MetaRank switcher' : 'Search lessons');
    if (toSearch) search.focus(); else movePill();
  });

  // ---- search: every rank, accents and case ignored, numbers like 1.3.2 work ----
  var search = page.querySelector('.mc-search input');
  var box = page.querySelector('.mc-search');
  var status = page.querySelector('.mc-status');
  var fold = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var texts = [].slice.call(page.querySelectorAll('[data-text]'));
  texts.forEach(function (el) { el._raw = el.textContent; });

  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // search results are a flat grid of lesson thumbnails; the rank containers hide meanwhile
  var THUMB = 'https://pbtoeotcufqtelsptjqc.supabase.co/storage/v1/object/public/metahub-lesson-thumbnails/';
  var results = document.createElement('div');
  results.className = 'mc-results';
  status.after(results);

  // every query word (accents folded) marked in the title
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

  function card(e, words, match) {
    var l = e.l, r = e.r;
    var num = l.querySelector('.mc-num').textContent;
    var dur = l.querySelector('.mc-dur');
    var done = l.querySelector('.mc-state.is-done');
    var a = document.createElement('a');
    a.className = 'mc-card';
    a.href = l.href;
    a.style.setProperty('--rank-color', getComputedStyle(r).getPropertyValue('--rank-color'));
    a.innerHTML = '<div class="mc-card-thumb" data-num="' + esc(num) + '">' +
      '<img src="' + THUMB + e.id + '.jpg" alt="" loading="lazy" onerror="this.remove()">' +
      (done ? '<span class="mc-card-done" aria-label="Completed">' + done.innerHTML + '</span>' : '') + '</div>' +
      '<div class="mc-card-body"><span class="mc-meta"><span class="mc-num">' + esc(num) + '</span>' +
      (dur ? '<span class="mc-dur">' + dur.innerHTML + '</span>' : '') +
      (match != null ? '<span class="mc-match" title="How closely this lesson matches your search">' + Math.round(match * 100) + '%</span>' : '') + '</span>' +
      '<h3>' + marks(l.querySelector('[data-text]')._raw, words) + '</h3>' +
      '<span class="mc-card-where">' + esc(r.querySelector('.mc-rank-name h2').textContent) + ' · ' +
      esc(e.d.querySelector('.mc-domain-head [data-text]')._raw) + '</span></div>';
    return a;
  }

  // every lesson on the page, by lesson id, in page order
  var byId = new Map();
  ranks.forEach(function (r) {
    r.querySelectorAll('.mc-domain').forEach(function (d) {
      d.querySelectorAll('.mc-lesson').forEach(function (l) {
        var id = (l.href.match(/(?:lesson=|[?&]id=)([0-9a-f-]+)/) || [])[1];
        if (id) byId.set(id, { id: id, l: l, d: d, r: r });
      });
    });
  });

  // ranked search: MetaSearch over title, internal tags, domain and rank. Tags edited on the
  // admin Lesson tags page live in this browser (localStorage) and override lessons.json.
  var engine = null, MIN_MATCH = 0.15;
  // tags: videos.json (every platform video, English tags); lessons.json only for page lessons without a video
  if (window.MetaSearch) Promise.all(['assets/videos.json', 'assets/lessons.json'].map(function (u) {
    return fetch(u, { cache: 'no-cache' }).then(function (res) { return res.json(); });
  })).then(function (data) {
    var seen = new Set(), docs = [];
    data[0].concat(data[1]).forEach(function (doc) {
      if (!byId.has(doc.id) || seen.has(doc.id)) return;
      seen.add(doc.id);
      docs.push({ id: doc.id, num: doc.num, title: doc.title, tags: doc.tags, domain: doc.sub || doc.domain, rank: doc.course || doc.rank });
    });
    var edits = {};
    try { edits = JSON.parse(localStorage.getItem('mh-lesson-tags') || '{}'); } catch (err) { /* keep lessons.json tags */ }
    docs.forEach(function (doc) { if (Array.isArray(edits[doc.id])) doc.tags = edits[doc.id]; });
    engine = MetaSearch.build(docs);
    if (search.value.trim()) runSearch();
  });

  function runSearch() {
    var raw = search.value.trim(), q = fold(raw);
    box.classList.toggle('has-value', !!q);
    page.classList.toggle('is-searching', !!q);
    results.innerHTML = '';
    var hits = 0, words = (window.MetaSearch ? MetaSearch.tokens(raw) : q.split(/\s+/)).filter(function (w) { return w.length > 2; });
    if (q && engine) {
      engine.search(raw, { all: true }).forEach(function (h) {
        var e = byId.get(h.doc.id);
        if (e && h.match >= MIN_MATCH) { results.appendChild(card(e, words, h.match)); hits++; }
      });
    } else if (q) { // engine still loading: plain substring match in page order
      byId.forEach(function (e) {
        if (fold(e.l.querySelector('[data-text]')._raw).indexOf(q) !== -1) { results.appendChild(card(e, [q])); hits++; }
      });
    }
    status.textContent = q ? hits + (hits === 1 ? ' lesson' : ' lessons') + ' found' : '';
    page.classList.toggle('is-empty', !!q && !hits);
  }
  search.addEventListener('input', runSearch);
  search.addEventListener('keydown', function (e) { if (e.key === 'Escape') { search.value = ''; runSearch(); } });
  page.querySelector('.mc-search-clear').addEventListener('click', function () { search.value = ''; runSearch(); search.focus(); });
})();
