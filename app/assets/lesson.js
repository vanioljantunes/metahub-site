// Lesson page (lesson.html?id=<lessonId> or ?sub=<submoduleId>): the layout the platform shows when a
// video is opened, rebuilt from videos.json + lesson-meta.json. The replica is public, so the paid
// video and file downloads stay in the members area: the player shows the thumbnail and a note.
(function () {
  var root = document.querySelector('.ls-page');
  if (!root) return;
  var q = new URLSearchParams(location.search);
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function subOf(v) { return (v.href.match(/submodules\/([0-9a-f-]+)/) || [])[1]; }
  function size(b) { return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
  function ext(f) { return (f.name.split('.').pop() || '').toUpperCase(); }
  function back(v) { // where "All modules" goes
    if (/MetaRank/i.test(v.module)) return 'metarank.html';
    if (/Meta-Analysis Academy/.test(v.module)) return 'academy-modules.html?lang=' + v.lang;
    if (/Monthly|Eventos Mensais/.test(v.module)) return 'monthly.html';
    return 'courses.html';
  }
  var ICON_DOC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>';
  var ICON_STACK = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>';

  Promise.all(['assets/videos.json', 'assets/lesson-meta.json'].map(function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.json(); }); }))
    .then(function (d) {
      var videos = d[0], meta = d[1];
      var cur = videos.find(function (v) { return v.id === q.get('id'); }) ||
        videos.find(function (v) { return subOf(v) === q.get('sub'); });
      if (!cur) { root.innerHTML = '<p class="ls-missing">This lesson is not in the replica. <a href="courses.html">Back to courses</a></p>'; return; }
      var list = videos.filter(function (v) { return subOf(v) === subOf(cur); });
      var i = list.indexOf(cur), prev = list[i - 1], next = list[i + 1];
      var done = JSON.parse(localStorage.getItem('mh-done') || '{}');
      var nDone = list.filter(function (v) { return done[v.id]; }).length;
      var m = meta[cur.id] || { rating: 0, ratings: 0, files: [] };
      document.title = cur.title + ' | MetaHub';
      var crumbs = ['<a href="index.html">Home</a>', esc(cur.course), esc(cur.module)].concat(cur.group ? [esc(cur.group)] : []).concat(['<b>' + esc(cur.sub) + '</b>']);
      var stars = '';
      for (var k = 1; k <= 5; k++) stars += '<i class="' + (m.rating >= k - 0.25 ? 'on' : '') + '">★</i>';
      root.innerHTML =
        '<header class="ls-sticky"><nav class="ls-crumbs" aria-label="Breadcrumb">' + crumbs.join('<span>›</span>') + '</nav>' +
        '<div class="ls-tags"><a class="ls-back" href="' + back(cur) + '">‹ All modules</a><span class="ls-badge">' + esc(cur.group || cur.module) + '</span></div>' +
        '<h1 class="ls-title">' + ICON_STACK + '<span>' + esc(cur.sub) + '</span></h1></header>' +
        '<div class="ls-grid"><aside class="ls-list" aria-label="Lessons"><div class="ls-list-top"><div class="ls-list-head"><span>Course content</span><span>' + nDone + '/' + list.length + '</span></div>' +
        '<div class="ls-bar"><i style="width:' + Math.round(100 * nDone / list.length) + '%"></i></div>' +
        (list.length > 6 ? '<input class="ls-find" type="search" placeholder="Find a lesson…" aria-label="Find a lesson">' : '') + '</div><div class="ls-items">' +
        list.map(function (v) {
          return '<a class="ls-item' + (v === cur ? ' is-current' : '') + '" href="lesson.html?id=' + v.id + '"' + (v === cur ? ' aria-current="page"' : '') + '>' +
            '<span class="ls-check' + (done[v.id] ? ' is-done' : '') + '" aria-hidden="true">' + (done[v.id] ? '✓' : '') + '</span>' +
            '<span><b>' + esc(v.title) + '</b></span></a>';
        }).join('') + '</div></aside>' +
        '<section class="ls-main"><div class="ls-player"><img src="' + esc(cur.thumb) + '" alt="" onerror="this.remove()">' +
        '<span class="ls-chip">Lesson ' + (i + 1) + '</span>' +
        (prev ? '<a class="ls-arrow ls-prev" href="lesson.html?id=' + prev.id + '" aria-label="Previous lesson">‹</a>' : '') +
        (next ? '<a class="ls-arrow ls-next" href="lesson.html?id=' + next.id + '" aria-label="Next lesson">›</a>' : '') +
        '<a class="ls-play" href="' + esc(cur.href) + '" target="_blank" rel="noopener"><span>▶</span>Watch in the members area</a></div>' +
        '<div class="ls-nav">' + (prev ? '<a href="lesson.html?id=' + prev.id + '"><small>Previous</small><b>' + esc(prev.title) + '</b></a>' : '<span></span>') +
        (next ? '<a class="is-next" href="lesson.html?id=' + next.id + '"><small>Next</small><b>' + esc(next.title) + '</b></a>' : '<span></span>') + '</div>' +
        '<div class="ls-head"><div><h2>' + esc(cur.title) + '</h2>' +
        (m.ratings ? '<p class="ls-rating"><span class="ls-stars" aria-label="' + m.rating + ' out of 5">' + stars + '</span>' + m.rating.toFixed(1) + ' / 5 · ' + m.ratings + (m.ratings === 1 ? ' rating' : ' ratings') + '</p>' : '') +
        '</div><button type="button" class="ls-done' + (done[cur.id] ? ' is-done' : '') + '" aria-pressed="' + !!done[cur.id] + '">' + (done[cur.id] ? '✓ Completed' : 'Mark as completed') + '</button></div>' +
        (m.files.length ? '<h3 class="ls-files-head">Files</h3><div class="ls-files">' + m.files.map(function (f) {
          return '<div class="ls-file"><span class="ls-file-icon">' + ICON_DOC + '</span><span><b>' + esc(f.name) + '</b><small>' + esc(ext(f)) + (f.size ? ' · ' + size(f.size) : '') + '</small></span>' +
            '<a href="' + esc(cur.href) + '" target="_blank" rel="noopener" title="Download in the members area">Members area ↗</a></div>';
        }).join('') + '</div>' : '') +
        '</section></div>';
      // the playlist is as tall as the player and its prev/next row, scrolls on its own, current lesson in view
      var aside = root.querySelector('.ls-list'), items = aside.querySelector('.ls-items');
      var fit = function () {
        var main = root.querySelector('.ls-player'), nav = root.querySelector('.ls-nav');
        aside.style.height = innerWidth > 900 ? (main.offsetHeight + nav.offsetHeight + 12) + 'px' : '';
      };
      fit(); window.addEventListener('resize', fit);
      var here = items.querySelector('.is-current');
      if (here) items.scrollTop = here.offsetTop - items.offsetTop - items.clientHeight / 2 + here.offsetHeight / 2;
      var find = aside.querySelector('.ls-find');
      if (find) find.addEventListener('input', function () {
        var q = find.value.trim().toLowerCase();
        items.querySelectorAll('.ls-item').forEach(function (a) { a.hidden = !!q && a.textContent.toLowerCase().indexOf(q) === -1; });
      });
      // completed is kept in this browser (the replica has no accounts)
      root.querySelector('.ls-done').addEventListener('click', function () {
        if (done[cur.id]) delete done[cur.id]; else done[cur.id] = 1;
        localStorage.setItem('mh-done', JSON.stringify(done)); location.reload();
      });
    });
})();
