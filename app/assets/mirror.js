// Restores the bits of behaviour the React app owned, for the static mirror.
(function () {
  var GROUPS = {"MetaWriters": "<div id=\":r0:\" class=\"mh-nav-children\"><a class=\"mh-nav-child \" href=\"metawriters.html\">About</a><a class=\"mh-nav-child \" href=\"metawriters-submit.html\">Submit a paper</a><a class=\"mh-nav-child \" href=\"metawriters-my-papers.html\">My submissions</a><a class=\"mh-nav-child \" href=\"https://metahub.metaanalysisacademy.com/metawriters/team\">Team workspace</a></div>", "Conferences": "<div id=\":r1:\" class=\"mh-nav-children\"><a class=\"mh-nav-child \" href=\"sprints.html#program\">About</a><a class=\"mh-nav-child \" href=\"sprints.html#conferences\">Conferences &amp; deadlines</a></div>", "Experts Program": "<div id=\":r2:\" class=\"mh-nav-children\"><a class=\"mh-nav-child \" href=\"expert-apply.html#program\">Program</a><a class=\"mh-nav-child \" href=\"expert-apply.html#applications\">My applications</a></div>"};
  // one MetaRank entry: the hub (discover-rank.html) holds the assessment and links to the videos
  var page = location.pathname.split('/').pop();
  document.querySelectorAll('a.mh-nav-item[href="discover-rank.html"]').forEach(function (a) { a.remove(); });
  document.querySelectorAll('a.mh-nav-item[href="metarank.html"]').forEach(function (a) {
    a.href = 'discover-rank.html'; a.setAttribute('aria-label', 'MetaRank'); a.querySelector('span').textContent = 'MetaRank';
    var on = page === 'discover-rank.html' || page === 'metarank.html';
    a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page');
  });
  // Forum: side bar entry under MetaRank (cloned from Calendar for its markup), admin rail entry under Communication
  document.querySelectorAll('a.mh-nav-item[href="calendar.html"]').forEach(function (cal) {
    var f = cal.cloneNode(true);
    f.href = 'forum.html'; f.setAttribute('aria-label', 'Forum'); f.querySelector('span').textContent = 'Forum';
    f.querySelector('svg').innerHTML = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M8 9h8"></path><path d="M8 13h5"></path>';
    f.classList.toggle('active', page === 'forum.html'); if (page === 'forum.html') f.setAttribute('aria-current', 'page'); else f.removeAttribute('aria-current');
    (cal.parentNode.querySelector('a.mh-nav-item[href="discover-rank.html"]') || cal).after(f); // right under MetaRank
  });
  var survey = document.querySelector('a.ad-rail-item[href="admin-survey.html"]');
  if (survey) {
    survey.insertAdjacentHTML('afterend', '<a class="ad-rail-item' + (page === 'admin-forum.html' ? ' is-current" aria-current="page"' : '"') + ' href="admin-forum.html">Forum</a>');
  }
  // sidebar groups (MetaWriters, Conferences, Experts Program, Admin)
  document.querySelectorAll('.mh-nav-group > button').forEach(function (b) {
    var name = b.textContent.trim(), kids = GROUPS[name];
    if (name === 'Admin') { // one entry: the admin overview; its rail lists the tools
      var a = document.createElement('a');
      a.className = b.className + (/\/admin(-[a-z-]+)?\.html$/.test(location.pathname) ? ' active' : '');
      a.href = 'admin.html'; a.innerHTML = b.innerHTML; a.setAttribute('aria-label', 'Admin');
      var svgs = a.querySelectorAll('svg'); if (svgs.length > 1) svgs[svgs.length - 1].remove(); // no chevron
      b.replaceWith(a); return;
    }
    if (!kids || b.nextElementSibling) return;
    b.insertAdjacentHTML('afterend', kids);
    var panel = b.nextElementSibling;
    var here = location.pathname.split('/').pop();
    var open = /\/(metawriters|sprints|expert-apply|admin-)/.test(location.pathname) && panel.querySelector('a[href^="' + here + '"]');
    if (open && /^admin-/.test(here)) open.classList.add('active');
    panel.hidden = !open; b.setAttribute('aria-expanded', String(!!open));
    b.addEventListener('click', function () {
      panel.hidden = !panel.hidden; b.setAttribute('aria-expanded', String(!panel.hidden));
    });
  });
  // sidebar: collapse button and the compact rail the app uses below 768px
  var space = document.querySelector('.mh-sidebar-space');
  var drawer = document.querySelector('link[href^="assets/courses.css"]'); // course pages use a drawer instead
  if (space) {
    var narrow = matchMedia('(max-width: 767px)');
    var user = null;
    var apply = function () {
      var compact = user !== null ? user : (narrow.matches && !drawer);
      space.setAttribute('data-compact', String(compact));
    };
    var t = document.querySelector('.mh-sidebar-toggle');
    t && t.addEventListener('click', function () {
      user = space.getAttribute('data-compact') !== 'true'; apply();
    });
    narrow.addEventListener('change', function () { user = null; apply(); });
    apply();
  }
  // courses carousel: --pos rotates the three cards around the active one
  var track = document.querySelector('.mh-course-track');
  if (track) {
    var slides = [].slice.call(track.querySelectorAll('.mh-course-slide'));
    var dots = [].slice.call(document.querySelectorAll('.mh-course-dots button'));
    var arrows = document.querySelectorAll('.mh-course-arrow');
    var n = slides.length, i = Math.max(0, slides.findIndex(function (s) { return s.classList.contains('is-active'); }));
    var render = function () {
      slides.forEach(function (s, k) {
        var p = ((k - i) % n + n) % n; if (p > n / 2) p -= n;
        var prev = parseFloat(s.style.getPropertyValue('--pos'));
        // a card wrapping to the other end fades in there instead of sliding across the stage
        var wrap = Math.abs(p - prev) > 1;
        if (wrap) s.classList.add('is-wrap');
        s.style.setProperty('--pos', p); s.classList.toggle('is-active', k === i);
        if (wrap) { void s.offsetWidth; s.classList.remove('is-wrap'); }
      });
      dots.forEach(function (d, k) { d.setAttribute('aria-pressed', String(k === i)); });
    };
    arrows[0] && arrows[0].addEventListener('click', function () { i = (i - 1 + n) % n; render(); });
    arrows[1] && arrows[1].addEventListener('click', function () { i = (i + 1) % n; render(); });
    dots.forEach(function (d, k) { d.addEventListener('click', function () { i = k; render(); }); });
    var DEST = { 'MetaRank': 'metarank.html', 'Meta-Analysis Academy': 'academy.html', 'Monthly classes': 'monthly.html' };
    slides.forEach(function (s, k) {
      // Courses page cards are buttons; Academy page cards are links to the live module
      s.querySelector('.mh-course-card').addEventListener('click', function (e) {
        if (k !== i) { e.preventDefault(); i = k; render(); return; }
        if (this.tagName === 'A') return;
        var name = s.querySelector('.mh-course-name').textContent.trim();
        location.href = DEST[name] || 'index.html';
      });
    });
  }
})();
