// Meta-Analysis Academy modules (academy-modules.html?lang=en|pt): the platform's module list, rebuilt
// from videos.json. One module open at a time; its lessons open the replica's lesson page.
(function () {
  var root = document.querySelector('.ac-page');
  if (!root) return;
  var lang = new URLSearchParams(location.search).get('lang') === 'pt' ? 'pt' : 'en';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function subOf(v) { return (v.href.match(/submodules\/([0-9a-f-]+)/) || [])[1]; }
  var T = lang === 'pt'
    ? { course: 'MetaHub Portuguese', intro: 'Da ideia de pesquisa à meta-análise publicada. Abra um módulo para ver as aulas.', modules: 'módulos', lessons: 'aulas', lesson: 'aula', videos: 'vídeos', other: 'English', otherLang: 'en' }
    : { course: 'MetaHub English', intro: 'From a research idea to a published meta-analysis. Open a module to see its lessons.', modules: 'modules', lessons: 'lessons', lesson: 'lesson', videos: 'videos', other: 'Português', otherLang: 'pt' };
  var CHEV = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  fetch('assets/videos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (all) {
    var done = JSON.parse(localStorage.getItem('mh-done') || '{}');
    var mods = [], byName = {};
    all.filter(function (v) { return v.module === 'Meta-Analysis Academy' && v.lang === lang; }).forEach(function (v) {
      var m = byName[v.group];
      if (!m) { m = byName[v.group] = { name: v.group, subs: [], bySub: {} }; mods.push(m); }
      var id = subOf(v), s = m.bySub[id];
      if (!s) { s = m.bySub[id] = { id: id, name: v.sub, videos: [] }; m.subs.push(s); }
      s.videos.push(v);
    });
    document.title = 'Meta-Analysis Academy | MetaHub';
    root.innerHTML =
      '<header class="ls-sticky"><nav class="ls-crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span>›</span><a href="academy.html">' + esc(T.course) + '</a><span>›</span><b>Meta-Analysis Academy</b></nav>' +
      '<div class="ac-head"><div><h1>Meta-Analysis Academy</h1><p>' + esc(T.intro) + '</p></div>' +
      '<a class="ac-lang" href="academy-modules.html?lang=' + T.otherLang + '">' + esc(T.other) + '</a></div></header>' +
      '<p class="ac-count">' + mods.length + ' ' + T.modules + '</p>' +
      '<div class="ac-modules">' + mods.map(function (m, k) {
        var vids = [].concat.apply([], m.subs.map(function (s) { return s.videos; }));
        var pct = Math.round(100 * vids.filter(function (v) { return done[v.id]; }).length / vids.length);
        return '<section class="ac-module">' +
          '<button type="button" class="ac-module-head" aria-expanded="false" aria-controls="ac-m' + k + '">' +
          '<span class="ac-module-text"><b>' + esc(m.name) + '</b><small>' + vids.length + ' ' + (vids.length === 1 ? T.lesson : T.lessons) + ' · ' + pct + '%</small>' +
          '<span class="ac-bar"><i style="width:' + pct + '%"></i></span></span>' + CHEV + '</button>' +
          '<div class="ac-module-body" id="ac-m' + k + '"><div>' + m.subs.map(function (s) {
            var d = s.videos.every(function (v) { return done[v.id]; });
            return '<a class="ac-lesson" href="lesson.html?sub=' + s.id + '"><span class="ls-check' + (d ? ' is-done' : '') + '" aria-hidden="true">' + (d ? '✓' : '') + '</span>' +
              '<span>' + esc(s.name) + '</span><small>' + s.videos.length + ' ' + (s.videos.length === 1 ? 'video' : T.videos) + '</small></a>';
          }).join('') + '</div></div></section>';
      }).join('') + '</div>';
    var secs = [].slice.call(root.querySelectorAll('.ac-module'));
    secs.forEach(function (sec) {
      sec.querySelector('.ac-module-head').addEventListener('click', function () {
        var open = !sec.classList.contains('is-open');
        secs.forEach(function (o) { o.classList.remove('is-open'); o.querySelector('.ac-module-head').setAttribute('aria-expanded', 'false'); });
        if (open) { sec.classList.add('is-open'); this.setAttribute('aria-expanded', 'true'); }
      });
    });
  });
})();
