// Admin overview (admin.html): what is coming up, read from the schedule export when the page opens.
(function () {
  var next = document.querySelector('[data-ad-next]'), count = document.querySelector('[data-ad-upcoming]');
  if (!next) return;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  var horizon = new Date(Date.parse(today) + 30 * 864e5).toISOString().slice(0, 10);
  fetch('assets/calendar.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (c) {
    var items = c.events.map(function (e) { return { date: e.date, title: e.title, meta: (e.time ? e.time + ' BRT' : '') }; })
      .concat(c.sprints.filter(function (s) { return s.deadline; }).map(function (s) { return { date: s.deadline, title: s.title, meta: 'Submission deadline' }; }))
      .filter(function (e) { return e.date >= today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (count) count.textContent = items.filter(function (e) { return e.date <= horizon; }).length;
    next.innerHTML = items.length ? items.slice(0, 5).map(function (e) {
      var d = new Date(e.date + 'T12:00:00');
      return '<a class="ad-event" href="admin-calendar.html"><span class="ad-date"><b>' + d.getDate() + '</b>' + d.toLocaleDateString('en', { month: 'short' }) + '</span>' +
        '<span><b>' + esc(e.title) + '</b><small>' + esc(e.meta) + '</small></span></a>';
    }).join('') : '<p class="ad-muted">Nothing scheduled.</p>';
  }).catch(function () { next.innerHTML = '<p class="ad-muted">Calendar unavailable.</p>'; });
})();
