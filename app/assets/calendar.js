// Calendar page: rendered from calendar.json (schedule exported from the platform, no meeting
// links). Opens on the current month in America/Sao_Paulo; Month and Agenda views (Agenda first on
// phones); category filter; event times shown in the chosen time zone (dates follow BRT).
(function () {
  var root = document.querySelector('.cal-page');
  if (!root) return;
  var TZ0 = 'America/Sao_Paulo';
  var today = new Date().toLocaleDateString('en-CA', { timeZone: TZ0 });
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var KIND = { conference: 'Conference', icu: 'ICU Abstracts', sprint: 'Sprint', tutoring: 'Tutoring', monthly: 'Monthly event', other: 'Other' };
  var state = {
    y: +today.slice(0, 4), m: +today.slice(5, 7) - 1,
    view: matchMedia('(max-width: 767px)').matches ? 'agenda' : 'month',
    kind: 'all', tz: localStorage.getItem('mh-cal-tz') || TZ0,
  };
  var items = [];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clean(t) { // "NOVEMBER SPRINT| APPLY HERE" -> "November sprint"
    t = t.split('|')[0].trim();
    if (t === t.toUpperCase() && /[A-Z]{4}/.test(t)) t = t.charAt(0) + t.slice(1).toLowerCase();
    return t;
  }
  function timeIn(it) { // event times are BRT (UTC-3); show them in the chosen zone
    if (!it.time) return '';
    var d = new Date(it.date + 'T' + it.time + ':00-03:00');
    return d.toLocaleTimeString('en-GB', { timeZone: state.tz, hour: '2-digit', minute: '2-digit' }) +
      ' ' + (state.tz === TZ0 ? 'BRT' : d.toLocaleTimeString('en-US', { timeZone: state.tz, timeZoneName: 'short' }).split(' ').pop());
  }
  function longDate(iso) { var d = new Date(iso + 'T12:00:00Z'); return DOW[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()].slice(0, 3) + ' ' + d.getUTCDate(); }
  function visible(it) { return state.kind === 'all' || it.kind === state.kind; }
  function chip(it) {
    return '<li class="cal-ev k-' + it.kind + '" title="' + esc(it.title + (it.time ? ' · ' + timeIn(it) : '')) + '"><i></i><span>' + esc(it.title) + '</span></li>';
  }

  // ---- conferences strip: deadlines still ahead ----
  function strip(cal) {
    var up = cal.sprints.filter(function (s) { return s.deadline && s.deadline >= today; });
    root.querySelector('.cal-conf-count').textContent = up.length;
    root.querySelector('.cal-conf-list').innerHTML = up.map(function (s) {
      return '<article class="cal-conf"><h3>' + esc(clean(s.title)) + '</h3><p>Deadline ' + esc(longDate(s.deadline)) +
        (s.location ? ' · ' + esc(s.location) : '') + '</p>' +
        (s.link ? '<a href="' + esc(s.link) + '" target="_blank" rel="noopener">Submit abstract ↗</a>' : '') + '</article>';
    }).join('') || '<p class="cal-empty">No open deadlines.</p>';
  }

  function renderMonth() {
    var first = new Date(Date.UTC(state.y, state.m, 1)), start = first.getUTCDay(), n = new Date(Date.UTC(state.y, state.m + 1, 0)).getUTCDate();
    var cells = '';
    for (var i = 0; i < start; i++) cells += '<div class="cal-day is-out"></div>';
    for (var d = 1; d <= n; d++) {
      var iso = state.y + '-' + String(state.m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var evs = items.filter(function (it) { return it.date === iso && visible(it); });
      var more = evs.length > 3 ? '<button type="button" class="cal-more" data-day="' + iso + '">+' + (evs.length - 3) + ' more</button>' : '';
      cells += '<div class="cal-day' + (iso === today ? ' is-today' : '') + (iso < today ? ' is-past' : '') + '"><span class="cal-num">' + d + '</span>' +
        '<ul>' + evs.slice(0, 3).map(chip).join('') + '</ul>' + more + '</div>';
    }
    return '<div class="cal-dow">' + DOW.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="cal-grid">' + cells + '</div>';
  }
  function renderAgenda(onlyDay) {
    var list = items.filter(function (it) {
      if (!visible(it)) return false;
      if (onlyDay) return it.date === onlyDay;
      return it.date >= today; // agenda: what is ahead
    }).slice(0, 60);
    if (!list.length) return '<p class="cal-empty">Nothing scheduled.</p>';
    var out = '', last = '';
    list.forEach(function (it) {
      if (it.date !== last) { out += '<h3 class="cal-agenda-day">' + esc(longDate(it.date)) + (it.date === today ? ' · Today' : '') + '</h3>'; last = it.date; }
      out += '<div class="cal-agenda-row k-' + it.kind + '"><i></i><div><b>' + esc(it.title) + '</b><p>' +
        esc([KIND[it.kind], timeIn(it), it.location || '', it.members ? 'Join link in the members area' : ''].filter(Boolean).join(' · ')) +
        '</p></div>' + (it.link ? '<a href="' + esc(it.link) + '" target="_blank" rel="noopener">' + esc(it.linkLabel || 'Open') + ' ↗</a>' : '') + '</div>';
    });
    return out;
  }
  function render(onlyDay) {
    root.querySelector('.cal-title').textContent = state.view === 'month' ? MONTHS[state.m] + ' ' + state.y : (onlyDay ? longDate(onlyDay) : 'Upcoming');
    root.querySelectorAll('[data-view]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === state.view)); });
    root.querySelector('.cal-nav').hidden = state.view !== 'month';
    root.querySelector('.cal-body').innerHTML = state.view === 'month' ? renderMonth() : renderAgenda(onlyDay);
  }

  root.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.dataset.view) { state.view = t.dataset.view; render(); }
    if (t.dataset.step) { state.m += +t.dataset.step; if (state.m < 0) { state.m = 11; state.y--; } if (state.m > 11) { state.m = 0; state.y++; } render(); }
    if (t.hasAttribute('data-today')) { state.y = +today.slice(0, 4); state.m = +today.slice(5, 7) - 1; render(); }
    if (t.dataset.day) { state.view = 'agenda'; render(t.dataset.day); }
  });
  root.querySelector('.cal-kind').addEventListener('change', function (e) { state.kind = e.target.value; render(); });
  var tzSel = root.querySelector('.cal-tz');
  (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [TZ0]).forEach(function (z) {
    var o = document.createElement('option'); o.value = o.textContent = z; tzSel.appendChild(o);
  });
  tzSel.value = state.tz;
  tzSel.addEventListener('change', function () { state.tz = tzSel.value; localStorage.setItem('mh-cal-tz', state.tz); render(); });

  fetch('assets/calendar.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cal) {
    cal.events.forEach(function (e) {
      items.push({ date: e.date, time: e.time, title: clean(e.title), kind: KIND[e.type] ? e.type : 'other',
        members: e.type === 'tutoring' || e.type === 'icu' || e.type === 'monthly', link: e.link, linkLabel: e.linkLabel });
    });
    cal.sprints.forEach(function (s) {
      if (!s.deadline) return;
      items.push({ date: s.deadline, time: '', title: clean(s.title), kind: /sprint/i.test(s.title) ? 'sprint' : 'conference',
        location: s.location, link: s.link, linkLabel: 'Submit abstract' });
    });
    items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time || '').localeCompare(b.time || ''); });
    strip(cal);
    render();
  });
})();
