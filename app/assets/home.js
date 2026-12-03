// Home: the four fixed event categories read the schedule (calendar.json, exported from the
// platform) when the page is viewed, so "in N days" is never stale and past sessions drop out.
// Order and categories never change; a category with nothing ahead shows the empty state.
(function () {
  var cards = document.querySelectorAll('.hd-event[data-kind]');
  if (!cards.length) return;
  var TZ = 'America/Sao_Paulo';
  var today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function days(iso) { return Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 864e5); }
  function rel(n) { return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days'; }

  fetch('assets/calendar.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cal) {
    // next item per category: sessions from events, conferences from submission deadlines
    var next = {};
    cal.events.forEach(function (e) {
      if (e.date < today || !/^(icu|tutoring|monthly|conference)$/.test(e.type)) return;
      if (!next[e.type] || e.date < next[e.type].date) next[e.type] = { date: e.date, time: e.time, title: e.title };
    });
    cal.sprints.forEach(function (s) {
      if (!s.deadline || s.deadline < today) return;
      if (!next.conference || s.deadline < next.conference.date) next.conference = { date: s.deadline, title: s.title, note: 'Submission deadline' };
    });
    cards.forEach(function (card) {
      var n = next[card.dataset.kind], body = card.querySelector('.hd-event-body');
      if (!n) {
        card.classList.add('is-empty');
        body.innerHTML = '<div class="hd-date">—<small>TBD</small></div><div><h3>No upcoming date announced</h3><p>See the calendar</p></div>';
        return;
      }
      card.classList.remove('is-empty');
      var d = new Date(n.date + 'T12:00:00Z');
      var meta = [DAY[d.getUTCDay()], n.time ? n.time + ' BRT' : '', n.note || '', rel(days(n.date))].filter(Boolean).join(' · ');
      body.innerHTML = '<div class="hd-date">' + String(d.getUTCDate()).padStart(2, '0') + '<small>' + MON[d.getUTCMonth()] + '</small></div>' +
        '<div><h3>' + esc(n.title) + '</h3><p>' + esc(meta) + '</p></div>';
    });
  }).catch(function () { /* keep the snapshot text */ });
})();
