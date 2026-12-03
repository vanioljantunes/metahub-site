// Tutoring and ICU Abstracts pages: the session mini calendar and "Next session" come from the
// schedule (calendar.json) at view time. Opens on the current month; arrows move months; sessions
// still ahead use the accent, past ones are muted. With nothing ahead: empty state, no join button.
(function () {
  var box = document.querySelector('.mh-tutoring');
  var grid = box && box.querySelector('.mh-tutoring-days');
  if (!grid) return;
  var kind = /icu-abstracts/.test(location.pathname) ? 'icu' : 'tutoring';
  var TZ0 = 'America/Sao_Paulo';
  var today = new Date().toLocaleDateString('en-CA', { timeZone: TZ0 });
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var head = box.querySelector('.mh-tutoring-month h2');
  var arrows = box.querySelectorAll('.mh-tutoring-month button');
  var nextBox = box.querySelector('.mh-tutoring-next');
  var join = box.querySelector('.mh-tutoring-join');
  var y = +today.slice(0, 4), m = +today.slice(5, 7) - 1, sessions = [];

  function render() {
    head.textContent = MONTHS[m] + ' ' + y;
    var start = new Date(Date.UTC(y, m, 1)).getUTCDay(), n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), html = '';
    for (var i = 0; i < start; i++) html += '<span class="is-out" aria-hidden="true"></span>';
    for (var d = 1; d <= n; d++) {
      var iso = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var s = sessions.find(function (x) { return x.date === iso; });
      var cls = s ? (iso >= today ? 'session-day' : 'session-past') : '';
      if (iso === today) cls += ' is-today';
      html += '<span class="' + cls.trim() + '"' + (s ? ' title="' + s.title.replace(/"/g, '&quot;') + (s.time ? ' · ' + s.time + ' BRT' : '') + '"' : '') + '>' + d + '</span>';
    }
    grid.innerHTML = html;
  }
  if (arrows[0]) arrows[0].addEventListener('click', function () { if (--m < 0) { m = 11; y--; } render(); });
  if (arrows[1]) arrows[1].addEventListener('click', function () { if (++m > 11) { m = 0; y++; } render(); });

  function showNext() {
    var nxt = sessions.find(function (x) { return x.date >= today; });
    var strong = nextBox.querySelector('strong'), p = nextBox.querySelector('p'), tz = nextBox.querySelector('details');
    if (!nxt) {
      strong.textContent = 'No upcoming session announced';
      var last = sessions.filter(function (x) { return x.date < today; }).pop();
      p.textContent = last ? 'Last session: ' + MONTHS[+last.date.slice(5, 7) - 1].slice(0, 3) + ' ' + +last.date.slice(8) : 'See the calendar for new dates';
      if (tz) tz.hidden = true;
      if (join) join.hidden = true;
      return;
    }
    var when = new Date(nxt.date + 'T' + (nxt.time || '12:00') + ':00-03:00');
    strong.textContent = 'Next session';
    p.textContent = DOW[new Date(nxt.date + 'T12:00:00Z').getUTCDay()] + ', ' + MONTHS[+nxt.date.slice(5, 7) - 1].slice(0, 3) + ' ' + +nxt.date.slice(8) +
      (nxt.time ? ' · ' + nxt.time + ' BRT' : '');
    if (tz) tz.querySelectorAll('.mh-timezones-list > div').forEach(function (row) {
      var zone = row.querySelector('span').textContent.trim().replace(/ /g, '_'), t = row.querySelector('time');
      try {
        t.textContent = when.toLocaleString('en-US', { timeZone: zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
        t.setAttribute('datetime', when.toISOString());
      } catch (e) { /* unknown zone label */ }
    });
    if (join) join.hidden = false;
  }

  render();
  fetch('assets/calendar.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cal) {
    sessions = cal.events.filter(function (e) { return e.type === kind; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    render(); showNext();
  });
})();
