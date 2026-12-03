// Course manager replica (admin-course-<id>[-tab].html): the platform's modules > submodules > lessons
// tree. Pencils open the platform's "Edit lesson" / "Edit module" pop-ups (templates in the page),
// filled from videos.json and lesson-meta.json. Nothing saves or deletes in the replica: those buttons
// point to the live course manager. ?lesson=<videoId> opens that lesson's pop-up on arrival.
(function () {
  var page = document.querySelector('.ad-course');
  if (!page) return;
  var course = page.dataset.course, LIVE = 'https://metahub.metaanalysisacademy.com/admin/showcases/' + course;
  var videos = [], meta = {};
  function txt(el) { return (el && el.textContent || '').trim(); }
  function rowOf(el) { return el.closest('[aria-roledescription="sortable"]'); }
  function titleOf(row) { return txt(row && row.querySelector('.truncate, .font-semibold')); }
  function note(msg) {
    var n = document.querySelector('.ad-toast') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'ad-toast' }));
    n.innerHTML = msg + ' <a href="' + LIVE + '" target="_blank" rel="noopener" data-live>Open the live course manager ↗</a>';
    n.classList.add('is-on'); clearTimeout(n._t); n._t = setTimeout(function () { n.classList.remove('is-on'); }, 6000);
  }
  function field(dlg, label) { // the control that follows a label, as the platform lays them out
    var l = [].slice.call(dlg.querySelectorAll('label')).find(function (x) { return txt(x) === label; });
    if (!l) return null;
    var all = [].slice.call(dlg.querySelectorAll('input:not([type="file"]), textarea, button[role="switch"], img'));
    return all.find(function (x) { return l.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING; });
  }
  function close() { var w = document.querySelector('.ad-modal-wrap'); if (w) w.remove(); }
  function open(kind, title, v, order) {
    var tpl = document.getElementById(kind === 'lesson' ? 'ad-edit-lesson-modal' : 'ad-edit-module-modal');
    if (!tpl) return;
    close();
    var wrap = document.createElement('div');
    wrap.className = 'ad-modal-wrap'; wrap.innerHTML = '<div class="ad-modal-backdrop"></div>' + tpl.innerHTML;
    document.body.appendChild(wrap);
    var dlg = wrap.querySelector('[role="dialog"]');
    dlg.removeAttribute('data-state'); dlg.classList.add('ad-modal');
    [].forEach.call(dlg.querySelectorAll('p'), function (x) { if (txt(x) === 'Lesson content...' && !x.closest('[contenteditable]')) x.remove(); }); // editor placeholder, positioned by the live app
    var t = field(dlg, 'Title'); if (t) t.value = title || '';
    var o = field(dlg, 'Order'); if (o && order != null) o.value = order;
    if (v) {
      var u = field(dlg, 'Video URL'); if (u) { u.value = ''; u.placeholder = 'Members area only, not shown in the replica'; u.disabled = true; }
      var th = [].slice.call(dlg.querySelectorAll('label')).find(function (x) { return txt(x) === 'Thumbnail'; });
      if (th && v.thumb) th.insertAdjacentHTML('afterend', '<img class="ad-thumb" src="' + v.thumb + '" alt="" onerror="this.remove()">');
      var files = (meta[v.id] || {}).files || [];
      var fl = [].slice.call(dlg.querySelectorAll('label')).find(function (x) { return txt(x) === 'Arquivos da Aula'; });
      if (fl && files.length) fl.insertAdjacentHTML('afterend', '<ul class="ad-files">' + files.map(function (f) {
        return '<li>' + f.name.replace(/[&<>"]/g, '') + (f.size ? ' · ' + Math.max(1, Math.round(f.size / 1e3)) + ' KB' : '') + '</li>';
      }).join('') + '</ul>');
      dlg.insertAdjacentHTML('beforeend', '<p class="ad-modal-links"><a href="lesson.html?id=' + v.id + '">Watch in the replica</a><a href="' + v.href + '" target="_blank" rel="noopener" data-live>Platform ↗</a></p>');
    }
    dlg.insertAdjacentHTML('beforeend', '<p class="ad-replica-note">Replica: saving happens in the <a href="' + LIVE + '" target="_blank" rel="noopener" data-live>live course manager ↗</a></p>');
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (e.target.classList.contains('ad-modal-backdrop') || (b && /^(Cancel|Close)$/.test(txt(b) || b.getAttribute('aria-label') || '')) || (b && b.querySelector('svg.lucide-x'))) close();
      else if (b && txt(b) === 'Save') note('Nothing is saved in the replica.');
    });
    var first = dlg.querySelector('input:not([disabled]), textarea'); if (first) first.focus();
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  page.addEventListener('click', function (e) {
    var b = e.target.closest('button, [role="switch"]');
    if (!b || !page.contains(b)) return;
    var row = rowOf(b);
    if (b.querySelector('svg.lucide-pen')) {
      var title = titleOf(row), list = row ? [].slice.call(row.parentNode.parentNode.parentNode.querySelectorAll('[aria-roledescription="sortable"]')) : [];
      var v = videos.find(function (x) { return x.title.trim() === title; });
      open(v ? 'lesson' : 'module', title, v, list.indexOf(row) + 1 || null);
    } else if (b.querySelector('svg.lucide-chevron-right, svg.lucide-chevron-down') && b.getAttribute('role') !== 'combobox') {
      var head = b.parentNode, kids = [].slice.call(head.parentNode.children).filter(function (x) { return x !== head; });
      var shut = !kids.some(function (k) { return k.hidden; });
      kids.forEach(function (k) { k.hidden = shut; });
      b.classList.toggle('ad-folded', shut);
    } else if (b.querySelector('svg.lucide-trash, svg.lucide-trash-2')) note('Deleting happens in the live admin.');
    else if (b.getAttribute('role') === 'combobox' || b.getAttribute('role') === 'switch') note('Status changes happen in the live admin.');
    else if (/^New (Module|Lesson|Submodule)/.test(txt(b))) open(/Lesson/.test(txt(b)) ? 'lesson' : 'module', '', null, null);
    else if (b.querySelector('svg.lucide-arrow-left-right')) note('Moving between courses happens in the live admin.');
  });
  var search = page.querySelector('input[placeholder^="Search modules"]');
  if (search) search.addEventListener('input', function () {
    var q = search.value.trim().toLowerCase();
    page.querySelectorAll('.rounded-xl[aria-roledescription="sortable"]').forEach(function (m) { m.parentNode.hidden = !!q && m.textContent.toLowerCase().indexOf(q) === -1; });
  });

  Promise.all(['assets/videos.json', 'assets/lesson-meta.json'].map(function (u) { return fetch(u).then(function (r) { return r.json(); }); })).then(function (d) {
    videos = d[0].filter(function (v) { return v.href.indexOf('/showcases/' + course + '/') !== -1; }); meta = d[1];
    var want = new URLSearchParams(location.search).get('lesson'), v = want && videos.find(function (x) { return x.id === want; });
    if (!v) return;
    var row = [].slice.call(page.querySelectorAll('[aria-roledescription="sortable"]')).find(function (r) { return titleOf(r) === v.title.trim(); });
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('ad-hit'); }
    open('lesson', v.title, v, null);
  });
})();
