// MetaHub Forum, browser prototype. One script for both pages:
//   forum.html        (.fo-page[data-view=student])  ask, answer, edit or remove your own posts
//   admin-forum.html  (.fo-page[data-view=admin])    answer as MetaHub (highlighted, can point to classes and
//                     files), edit or remove any post, answer or category; every change stays visible.
// Data lives in localStorage ('mh-forum-v1'), seeded once from assets/forum-seed.json. Nothing leaves the browser.
(function () {
  // ---------- store logic (pure, tested by tests/forum.test.cjs) ----------
  function now() { return new Date().toISOString(); }
  // an edit keeps the old text in history, so the change can always be shown
  function edit(item, fields, by) {
    var old = { at: now(), by: by };
    var changed = false;
    Object.keys(fields).forEach(function (k) { if (item[k] !== fields[k]) { old[k] = item[k]; changed = true; } });
    if (!changed) return false;
    (item.history = item.history || []).push(old);
    Object.keys(fields).forEach(function (k) { item[k] = fields[k]; });
    return true;
  }
  function remove(item, by) { item.removed = { at: now(), by: by }; }
  function restore(item, by) { (item.history = item.history || []).push({ at: now(), by: by, restored: item.removed }); delete item.removed; }
  // anonymous questions: students see "Anonymous student", admins see the name
  function authorLabel(item, asAdmin) {
    if (!item.anon) return item.author.name;
    return asAdmin ? item.author.name + ' (anonymous to students)' : 'Anonymous student';
  }
  function hasTeamAnswer(post) { return post.answers.some(function (a) { return !a.removed && a.author.role === 'admin'; }); }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\/[^\s"<>]+$/i.test(u) ? u : ''; } // no javascript: links
  // likes: one per person, never on your own post
  function toggleLike(item, name) {
    if (item.author.name === name) return false;
    var l = item.likes = item.likes || [], i = l.indexOf(name);
    if (i === -1) l.push(name); else l.splice(i, 1);
    return i === -1;
  }
  // what a profile shows. Anonymous posts never count in public, or the profile would reveal who asked.
  function profileStats(data, name, asAdmin) {
    var out = { questions: [], answers: [], likes: 0, since: (data.users && data.users[name] && data.users[name].since) || null };
    function seen(item) { return !item.removed && item.author.name === name && (!item.anon || asAdmin); }
    function stamp(item) { if (!out.since || item.at.slice(0, 10) < out.since) out.since = item.at.slice(0, 10); }
    data.posts.forEach(function (p) {
      if (seen(p)) { out.questions.push(p); out.likes += (p.likes || []).length; }
      if (p.author.name === name) stamp(p);
      p.answers.forEach(function (a) {
        [a].concat(a.replies || []).forEach(function (x) {
          if (x.author.name === name) stamp(x);
          if (seen(x)) { out.answers.push({ item: x, post: p }); out.likes += (x.likes || []).length; }
        });
      });
    });
    return out;
  }
  var core = { edit: edit, remove: remove, restore: restore, authorLabel: authorLabel, hasTeamAnswer: hasTeamAnswer, safeUrl: safeUrl, toggleLike: toggleLike, profileStats: profileStats };
  if (typeof module !== 'undefined') { module.exports = core; return; }

  // ---------- page ----------
  var root = document.querySelector('.fo-page'); if (!root) return;
  var ADMIN = root.dataset.view === 'admin';
  var KEY = 'mh-forum-v1';
  var ME = ADMIN ? { name: 'MetaHub Team', role: 'admin' } : { name: 'Ana Souza', role: 'student' }; // shortcut: no accounts in the replica
  var db = null, filter = { cat: 'all', q: '', open: false, removed: false, saved: false };
  var draft = null; // attachments of the form being written: { links: [], shots: [], refs: [] }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function text(s) { // escaped, links clickable, line breaks kept
    return esc(s).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>'; }).replace(/\n/g, '<br>');
  }
  function when(iso) { var d = new Date(iso); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { alert('This browser has no room left for the forum. Remove a screenshot and try again.'); return false; }
  }
  function cat(id) { return db.cats.find(function (c) { return c.id === id; }) || { id: id, name: 'Other' }; }
  function post(id) { return db.posts.find(function (p) { return p.id === id; }); }
  function mine(item) { return !ADMIN && item.author.role === 'student' && item.author.name === ME.name; }
  function canEdit(item) { return ADMIN || mine(item); }
  // profile circle: initials in a colour picked from the name; "?" for an anonymous asker (admins still see initials)
  function avatar(item) {
    var team = item.author.role === 'admin', hidden = item.anon && !ADMIN && !mine(item);
    if (team) return '<span class="fo-avatar is-team" aria-hidden="true">MH</span>';
    if (hidden) return '<span class="fo-avatar is-anon" aria-hidden="true">?</span>';
    var n = item.author.name, h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
    var ini = n.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    return '<span class="fo-avatar' + (item.anon ? ' is-anon-admin' : '') + '" style="--h:' + h + '" aria-hidden="true">' + esc(ini) + '</span>';
  }
  function nameOf(item) { // the author's name as a profile link, or plain text when anonymous
    var hidden = item.anon && !ADMIN && !mine(item);
    return hidden ? '<span class="fo-anon">' + esc(who(item)) + '</span>' : '<a class="fo-name' + (item.anon ? ' fo-anon' : '') + '" href="#/u/' + encodeURIComponent(item.author.name) + '">' + esc(who(item)) + '</a>';
  }
  function likeBtn(item) {
    var n = (item.likes || []).length, own = item.author.name === ME.name, on = (item.likes || []).indexOf(ME.name) !== -1;
    return '<button type="button" class="fo-like" data-act="like" aria-pressed="' + on + '"' + (own ? ' disabled title="You cannot like your own post"' : ' title="Like"') + '>♥ <span>' + n + '</span></button>';
  }
  function badges(item, p) { // MetaHub team, and the person who asked this question
    return (item.author.role === 'admin' ? '<span class="fo-badge">' + ICON.check + 'MetaHub team</span>' : '') +
      (item !== p && item.author.name === p.author.name && item.author.role === p.author.role ? '<span class="fo-asker">Asker</span>' : '');
  }
  function who(item) { return item.anon && mine(item) ? 'You (anonymous)' : authorLabel(item, ADMIN); }

  var ICON = {
    back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>',
    file: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
    link: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    event: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    question: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M9.5 8.5a2.5 2.5 0 0 1 4.8.9c0 1.6-2.3 2-2.3 3.1"/><path d="M12 15h.01"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  };

  // a reference to a class, a file or an event / program
  function refIcon(r) { return r.type === 'lesson' ? ICON.play : r.type === 'event' ? ICON.event : r.type === 'question' ? ICON.question : ICON.file; }
  function refKind(r) { return r.type === 'lesson' ? 'Class · ' : r.type === 'event' ? '' : r.type === 'question' ? 'Question · ' : 'File · '; }
  // admins keep a list of saved questions (db.saved: post ids) to cite again when a similar one comes in
  function isSaved(id) { return (db.saved || []).indexOf(id) !== -1; }
  function questionRef(p) {
    return { type: 'question', id: p.id, title: p.title, href: '#/t/' + p.id,
      where: cat(p.cat).name + (hasTeamAnswer(p) ? ' · answered by MetaHub' : '') };
  }
  // forum questions for the picker, searched fresh each time (questions change while the page is open)
  function questionHits(q, exceptId) {
    var docs = db.posts.filter(function (p) { return !p.removed && p.id !== exceptId; }).map(function (p) {
      return { id: p.id, title: p.title, tags: [cat(p.cat).name], domain: p.body.slice(0, 300), rank: '', ref: questionRef(p) };
    });
    var hits = MetaSearch.build(docs).search(q, { limit: 6 }).filter(function (h) { return h.match >= 0.15; });
    if (ADMIN) hits.forEach(function (h) { if (isSaved(h.doc.id)) h.match = Math.min(1, h.match + 0.25); }); // saved ones come first
    return hits;
  }
  function pickRow(r, match) {
    return '<li><button type="button" data-act="pick" data-ref="' + esc(JSON.stringify(r)) + '">' + refIcon(r) +
      '<span><b>' + (r.type === 'question' && ADMIN && isSaved(r.id) ? '★ ' : '') + esc(r.title) + '</b><small>' + refKind(r) + esc(r.where) + '</small></span>' +
      (match != null ? '<i>' + Math.round(match * 100) + '%</i>' : '') + '</button></li>';
  }
  function refTarget(r) { return /^https?:/.test(r.href) ? ' target="_blank" rel="noopener noreferrer"' : ''; }

  // ---------- shared bits ----------
  function changeNote(item) { // what an admin or the author changed, shown to everyone
    var out = '';
    if (item.history && item.history.length) {
      var last = item.history[item.history.length - 1];
      out += '<details class="fo-history"><summary>' + (last.restored ? 'Restored' : 'Edited') + ' by ' + esc(last.by) + ' · ' + when(last.at) + '</summary><ol>' +
        item.history.slice().reverse().map(function (h) {
          if (h.restored) return '<li><small>' + when(h.at) + ' · ' + esc(h.by) + '</small>Restored after removal by ' + esc(h.restored.by) + '</li>';
          return '<li><small>' + when(h.at) + ' · ' + esc(h.by) + ' changed it. Before:</small>' +
            (h.title != null ? '<b>' + esc(h.title) + '</b>' : '') + (h.cat != null ? '<span>Category: ' + esc(cat(h.cat).name) + '</span>' : '') +
            (h.body != null ? '<p>' + text(h.body) + '</p>' : '') + '</li>';
        }).join('') + '</ol></details>';
    }
    return out;
  }
  function attachments(item) {
    var h = '';
    if (item.refs && item.refs.length) h += '<div class="fo-refs">' + item.refs.map(function (r) {
      return '<a class="fo-ref" href="' + esc(r.href) + '"' + refTarget(r) + '>' + refIcon(r) +
        '<span><b>' + esc(r.title) + '</b><small>' + refKind(r) + esc(r.where) + '</small></span></a>';
    }).join('') + '</div>';
    if (item.links && item.links.length) h += '<ul class="fo-links">' + item.links.map(function (u) {
      return '<li><a href="' + esc(safeUrl(u)) + '" target="_blank" rel="noopener noreferrer">' + ICON.link + esc(u.replace(/^https?:\/\//, '')) + '</a></li>';
    }).join('') + '</ul>';
    if (item.shots && item.shots.length) h += '<div class="fo-shots">' + item.shots.map(function (s, i) {
      return '<button type="button" class="fo-shot" data-act="zoom" data-src="' + i + '"><img src="' + s + '" alt="Screenshot ' + (i + 1) + '"></button>';
    }).join('') + '</div>';
    return h;
  }
  function removedBox(item, what) {
    return '<div class="fo-removed"><b>This ' + what + ' was removed by ' + esc(item.removed.by) + ' · ' + when(item.removed.at) + '</b>' +
      (ADMIN ? '<details><summary>Show what was removed</summary>' + (item.title ? '<h3>' + esc(item.title) + '</h3>' : '') + '<p>' + text(item.body) + '</p></details>' +
        '<button type="button" class="fo-btn fo-ghost" data-act="restore">Restore</button>' : '') + '</div>';
  }
  function actions(item) {
    if (!canEdit(item) || item.removed) return '';
    return '<span class="fo-actions"><button type="button" data-act="edit">Edit</button><button type="button" data-act="remove">Remove</button></span>';
  }

  // the form part for links and screenshots (and, for admins answering, classes and files)
  function attachForm(withRefs) {
    return '<div class="fo-attach">' +
      '<div class="fo-attach-row"><label class="fo-btn fo-ghost fo-file">Add screenshot<input type="file" accept="image/*" multiple hidden data-act="shot"></label>' +
      '<span class="fo-or">or paste an image into the text</span></div>' +
      '<div class="fo-attach-row"><input type="url" class="fo-input" placeholder="Paste a link (https://…)" data-role="link"><button type="button" class="fo-btn fo-ghost" data-act="add-link">Add link</button></div>' +
      (withRefs ? '<div class="fo-picker"><input type="search" class="fo-input" placeholder="Point to a class, file, event or question: type a topic, e.g. funnel plot, ICU, experts" data-role="pick" autocomplete="off"><ol class="fo-pick-list"></ol></div>' : '') +
      '<div class="fo-draft"></div></div>';
  }
  function drawDraft(form) {
    form.querySelector('.fo-draft').innerHTML =
      draft.refs.map(function (r, i) { return '<span class="fo-chip">' + refIcon(r) + esc(r.title) + '<button type="button" data-act="drop" data-kind="refs" data-i="' + i + '" aria-label="Remove">×</button></span>'; }).join('') +
      draft.links.map(function (u, i) { return '<span class="fo-chip">' + ICON.link + esc(u.replace(/^https?:\/\//, '').slice(0, 50)) + '<button type="button" data-act="drop" data-kind="links" data-i="' + i + '" aria-label="Remove">×</button></span>'; }).join('') +
      draft.shots.map(function (s, i) { return '<span class="fo-chip fo-chip-img"><img src="' + s + '" alt=""><button type="button" data-act="drop" data-kind="shots" data-i="' + i + '" aria-label="Remove">×</button></span>'; }).join('');
  }
  // screenshots shrink to 1400 px JPEG: localStorage holds about 5 MB for the whole forum
  function addImage(file, form) {
    if (!/^image\//.test(file.type)) return;
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      draft.shots.push(c.toDataURL('image/jpeg', 0.8)); drawDraft(form);
    };
    img.src = url;
  }

  // class and file picker (admin answers): the same index as the Courses search
  var pickIndex = null;
  // programs: one entry each, pointing at its page; tags carry the words students use (EN + PT)
  var PROGRAMS = [
    ['Experts Program', 'expert-apply.html', 'experts expert program mentor mentoria application candidatura especialistas'],
    ['MetaPeers', 'https://metapeers.metaanalysisacademy.com', 'metapeers peers community comunidade networking colleagues colegas'],
    ['ICU Abstracts', 'icu-abstracts.html', 'icu abstracts uti dos abstracts abstract review revisão de resumo'],
    ['Sprints and conferences', 'sprints.html#conferences', 'sprint supersprint conferences congress deadlines congresso prazos submission'],
    ['Tutoring Sessions', 'tutoring.html', 'tutoring monitoria bilingual bilíngue live session sessão ao vivo'],
    ['MetaWriters', 'metawriters.html', 'metawriters writing team paper submission escrita artigo'],
    ['Monthly classes', 'monthly.html', 'monthly class event aula mensal evento mensal'],
  ];
  function eventDocs(cal) {
    var docs = PROGRAMS.map(function (p) {
      return { id: 'prog:' + p[1], title: p[0], tags: p[2].split(' '), domain: 'Program', rank: '',
        ref: { type: 'event', id: 'prog:' + p[1], title: p[0], where: 'Program', href: p[1] } };
    });
    // dated events from the calendar: the last 30 days and everything ahead, one entry per title and date
    var from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), seen = {};
    var TYPE = { tutoring: 'Tutoring session', icu: 'ICU Abstracts session', monthly: 'Monthly class', conference: 'Conference deadline', other: 'Event' };
    var today = new Date().toISOString().slice(0, 10);
    (cal.events || []).slice().sort(function (x, y) { // equal matches list the next session first, past ones last
      var fx = x.date < today, fy = y.date < today;
      return fx !== fy ? (fx ? 1 : -1) : fx ? (x.date < y.date ? 1 : -1) : (x.date < y.date ? -1 : 1);
    }).forEach(function (e) {
      var k = e.title + e.date; if (e.date < from || seen[k]) return; seen[k] = 1;
      var day = new Date(e.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      docs.push({ id: 'ev:' + k, title: e.title, tags: [TYPE[e.type] || 'event', e.type, e.category || ''], domain: TYPE[e.type] || 'Event', rank: '',
        ref: { type: 'event', id: 'ev:' + k, title: e.title, where: (TYPE[e.type] || 'Event') + ' · ' + day + (e.time ? ', ' + e.time : ''), href: 'calendar.html' } });
    });
    (cal.sprints || []).forEach(function (sp) {
      if ((sp.end || sp.start) < from) return;
      docs.push({ id: 'sp:' + sp.title, title: sp.title, tags: ['sprint', 'conference', 'congress', 'deadline', sp.location || ''], domain: 'Sprint', rank: '',
        ref: { type: 'event', id: 'sp:' + sp.title, title: sp.title, where: 'Sprint · abstract deadline ' + new Date(sp.deadline + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), href: 'sprints.html#conferences' } });
    });
    return docs;
  }
  function loadPicker() {
    if (pickIndex || !window.MetaSearch) return Promise.resolve();
    return Promise.all(['assets/videos.json', 'assets/files.json', 'assets/calendar.json'].map(function (u) { return fetch(u).then(function (r) { return r.json(); }); })).then(function (d) {
      var docs = d[0].map(function (v) {
        return { id: v.id, title: v.title, tags: v.tags, domain: v.sub, rank: v.module,
          ref: { type: 'lesson', id: v.id, title: v.title, where: (v.lang === 'pt' ? 'PT · ' : '') + v.sub, href: 'lesson.html?id=' + v.id } };
      }).concat(d[1].map(function (f) {
        var name = f.name + (f.ext && f.ext !== 'link' ? '.' + f.ext : '');
        return { id: f.id, title: f.name, tags: f.tags, domain: f.where, rank: f.source,
          ref: { type: 'file', id: f.id, title: name, where: f.source === 'Lesson' ? 'In lesson: ' + f.where : f.source + ' › ' + f.where, href: f.href } };
      })).concat(eventDocs(d[2]));
      pickIndex = MetaSearch.build(docs);
    });
  }

  // ---------- views ----------
  function header(title, sub, extra) {
    return '<header class="fo-head"><div>' + (ADMIN ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><b>Forum</b></nav>' : '') +
      '<h1>' + title + '</h1><p>' + sub + '</p></div>' + (extra || '') + '</header>';
  }

  function listView() {
    var cats = db.cats.filter(function (c) { return !c.removed; });
    var q = filter.q.trim().toLowerCase();
    var shown = db.posts.filter(function (p) {
      if (p.removed && !ADMIN && !mine(p)) return false;
      if (p.removed && ADMIN && !filter.removed) return false;
      if (filter.cat !== 'all' && p.cat !== filter.cat) return false;
      if (filter.open && hasTeamAnswer(p)) return false;
      if (filter.saved && !isSaved(p.id)) return false;
      return !q || (p.title + ' ' + p.body).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return b.at < a.at ? -1 : 1; });
    var waiting = db.posts.filter(function (p) { return !p.removed && !hasTeamAnswer(p); }).length;
    root.innerHTML = header('Forum',
      ADMIN ? waiting + (waiting === 1 ? ' question waits' : ' questions wait') + ' for a MetaHub answer.' : 'Ask the community and the MetaHub team. Point to your problem with links or screenshots.',
      '<div class="fo-head-actions">' + (ADMIN ? '<a class="fo-btn fo-ghost" href="forum.html">Student view</a><button type="button" class="fo-btn fo-ghost" data-act="cats">Categories</button>' : '') +
      '<a class="fo-btn" href="#/ask">Ask a question</a></div>') +
      '<div class="fo-bar"><div class="fo-cats" role="group" aria-label="Category">' +
      ['all'].concat(cats.map(function (c) { return c.id; })).map(function (id) {
        var n = db.posts.filter(function (p) { return !p.removed && (id === 'all' || p.cat === id); }).length;
        return '<button type="button" data-act="cat" data-id="' + id + '" aria-pressed="' + (filter.cat === id) + '">' + (id === 'all' ? 'All' : esc(cat(id).name)) + ' <small>' + n + '</small></button>';
      }).join('') + '</div>' +
      '<div class="fo-tools"><input type="search" class="fo-input" placeholder="Search questions" value="' + esc(filter.q) + '" data-role="q">' +
      '<label class="fo-toggle"><input type="checkbox" data-role="open"' + (filter.open ? ' checked' : '') + '> No team answer yet</label>' +
      (ADMIN ? '<label class="fo-toggle"><input type="checkbox" data-role="saved"' + (filter.saved ? ' checked' : '') + '> Saved</label>' +
        '<label class="fo-toggle"><input type="checkbox" data-role="removed"' + (filter.removed ? ' checked' : '') + '> Show removed</label>' : '') + '</div></div>' +
      '<ul class="fo-list">' + (shown.map(function (p) {
        var answers = p.answers.filter(function (a) { return !a.removed; }).length, team = hasTeamAnswer(p);
        if (p.removed) return '<li class="fo-item is-removed"><a href="#/t/' + p.id + '"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span><h3>' + (ADMIN ? esc(p.title) : 'Removed question') + '</h3>' +
          '<p class="fo-meta">Removed by ' + esc(p.removed.by) + ' · ' + when(p.removed.at) + '</p></a></li>';
        return '<li class="fo-item' + (team ? ' is-answered' : '') + '"><a href="#/t/' + p.id + '">' + avatar(p) + '<div class="fo-item-main"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span>' +
          '<h3>' + esc(p.title) + '</h3><p class="fo-excerpt">' + esc(p.body.slice(0, 160)) + (p.body.length > 160 ? '…' : '') + '</p>' +
          '<p class="fo-meta"><span>' + esc(who(p)) + '</span><span>' + when(p.at) + '</span><span>' + answers + (answers === 1 ? ' answer' : ' answers') + '</span>' + ((p.likes || []).length ? '<span>♥ ' + p.likes.length + '</span>' : '') +
          (team ? '<span class="fo-team">' + ICON.check + 'Answered by MetaHub</span>' : '<span class="fo-wait">No team answer yet</span>') +
          (ADMIN && isSaved(p.id) ? '<span class="fo-saved">★ Saved</span>' : '') +
          ((p.shots || []).length + (p.links || []).length ? '<span>' + ICON.link + ((p.shots || []).length + (p.links || []).length) + '</span>' : '') + '</p></div></a></li>';
      }).join('') || '<li class="fo-empty">No question here yet.</li>') + '</ul>';
  }

  function threadView(id) {
    var p = post(id);
    if (!p) { location.hash = '#/'; return; }
    var q = p.removed && !ADMIN ? removedBox(p, 'question') :
      '<article class="fo-post" data-kind="post" data-id="' + p.id + '">' +
      '<div class="fo-post-top"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span>' +
      (ADMIN ? '<button type="button" class="fo-save" data-act="save" aria-pressed="' + isSaved(p.id) + '">' + (isSaved(p.id) ? '★ Saved' : '☆ Save') + '</button>' : '') + actions(p) + '</div>' +
      (p.removed ? removedBox(p, 'question') : '<h1>' + esc(p.title) + '</h1>' +
        '<p class="fo-meta fo-byline">' + avatar(p) + nameOf(p) + '<span class="fo-asker">Asker</span><span>' + when(p.at) + '</span></p>' +
        '<div class="fo-body">' + text(p.body) + '</div>' + attachments(p) + '<div class="fo-foot">' + likeBtn(p) + '</div>' + changeNote(p)) + '</article>';
    function replyHtml(r, a) { // one level only: a reply to a reply lands in the same list
      var box = '<div class="fo-rep' + (r.author.name === p.author.name && r.author.role === p.author.role ? ' is-asker' : '') + '" data-kind="reply" data-id="' + r.id + '" data-aid="' + a.id + '">';
      if (r.removed) return box + removedBox(r, 'reply') + '</div>';
      return box + '<div class="fo-answer-top">' + avatar(r) + nameOf(r) + badges(r, p) + '<span class="fo-when">' + when(r.at) + '</span>' + actions(r) + '</div>' +
        '<div class="fo-body">' + text(r.body) + '</div>' + attachments(r) +
        '<div class="fo-foot">' + likeBtn(r) + (p.removed ? '' : '<button type="button" class="fo-reply-btn" data-act="reply-open" data-to="' + esc(r.anon && !ADMIN ? '' : r.author.name) + '">Reply</button>') + '</div>' + changeNote(r) + '</div>';
    }
    var answers = p.answers.map(function (a) {
      var thread = '<div class="fo-replies">' + (a.replies || []).map(function (r) { return replyHtml(r, a); }).join('') + '</div>';
      if (a.removed && !ADMIN) return '<div class="fo-answer" data-kind="answer" data-id="' + a.id + '">' + removedBox(a, 'answer') + thread + '</div>';
      var team = a.author.role === 'admin', asker = a.author.name === p.author.name && a.author.role === p.author.role;
      return '<div class="fo-answer' + (team ? ' is-team' : '') + (asker ? ' is-asker' : '') + '" data-kind="answer" data-id="' + a.id + '">' +
        (a.removed ? removedBox(a, 'answer') :
          '<div class="fo-answer-top">' + avatar(a) + nameOf(a) + badges(a, p) +
          '<span class="fo-when">' + when(a.at) + '</span>' + actions(a) + '</div>' +
          '<div class="fo-body">' + text(a.body) + '</div>' + attachments(a) +
          '<div class="fo-foot">' + likeBtn(a) + (p.removed ? '' : '<button type="button" class="fo-reply-btn" data-act="reply-open">Reply</button>') + '</div>' + changeNote(a)) +
        thread + '</div>';
    }).join('');
    var live = p.answers.filter(function (a) { return !a.removed; }).length;
    root.innerHTML = (ADMIN ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' + q +
      (p.removed && !ADMIN ? '' : '<h2 class="fo-count">' + live + (live === 1 ? ' answer' : ' answers') + '</h2>' + answers +
        (p.removed ? '' : '<form class="fo-form fo-reply" data-kind="reply"><h2>' + (ADMIN ? 'Answer as MetaHub' : 'Your answer') + '</h2>' +
          '<textarea class="fo-input" rows="5" required placeholder="' + (ADMIN ? 'Answer the question; point to the classes, files or events that cover it below.' : 'Share what worked for you.') + '"></textarea>' +
          attachForm(true) + '<div class="fo-submit"><button type="submit" class="fo-btn">Post answer</button></div></form>'));
    draft = { links: [], shots: [], refs: [] };
    var reply = root.querySelector('.fo-reply'); if (reply) drawDraft(reply);
  }

  function askView() {
    var cats = db.cats.filter(function (c) { return !c.removed; });
    root.innerHTML = (ADMIN ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      '<form class="fo-form fo-ask" data-kind="ask"><h1>Ask a question</h1>' +
      '<label>Category<select class="fo-input" data-role="cat" required>' + cats.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Question<input class="fo-input" data-role="title" required maxlength="140" placeholder="One line: what do you need to know?"></label>' +
      '<label>Details<textarea class="fo-input" rows="7" required placeholder="What did you try, what happened, what did you expect?"></textarea></label>' +
      attachForm(true) +
      (ADMIN ? '' : '<label class="fo-toggle fo-anon-pick"><input type="checkbox" data-role="anon"> Ask anonymously <small>Other students see “Anonymous student”. The MetaHub team still sees your name.</small></label>') +
      '<div class="fo-submit"><a class="fo-btn fo-ghost" href="#/">Cancel</a><button type="submit" class="fo-btn">Post question</button></div></form>';
    draft = { links: [], shots: [], refs: [] };
    drawDraft(root.querySelector('.fo-ask'));
  }

  function catsView() { // admin: add, rename, remove, restore categories; changes stay listed
    root.innerHTML = '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      header('Categories', 'Students pick one when they ask. Removing a category hides it from new questions; its questions stay.') +
      '<ul class="fo-cat-list">' + db.cats.map(function (c) {
        var n = db.posts.filter(function (p) { return p.cat === c.id && !p.removed; }).length;
        return '<li data-id="' + c.id + '"' + (c.removed ? ' class="is-removed"' : '') + '><input class="fo-input" value="' + esc(c.name) + '" data-role="cat-name"' + (c.removed ? ' disabled' : '') + '>' +
          '<span class="fo-cat-n">' + n + (n === 1 ? ' question' : ' questions') + '</span>' +
          (c.removed ? '<button type="button" class="fo-btn fo-ghost" data-act="cat-restore">Restore</button>' : '<button type="button" class="fo-btn fo-ghost" data-act="cat-save">Rename</button><button type="button" class="fo-btn fo-ghost" data-act="cat-remove">Remove</button>') +
          ((c.history || []).length || c.removed ? '<p class="fo-cat-log">' + (c.history || []).map(function (h) {
            return h.restored ? 'Restored by ' + esc(h.by) + ' · ' + when(h.at) : 'Renamed from “' + esc(h.name) + '” by ' + esc(h.by) + ' · ' + when(h.at);
          }).concat(c.removed ? ['Removed by ' + esc(c.removed.by) + ' · ' + when(c.removed.at)] : []).join('<br>') + '</p>' : '') + '</li>';
      }).join('') + '</ul>' +
      '<form class="fo-cat-add" data-kind="cat-add"><input class="fo-input" required placeholder="New category, e.g. Network meta-analysis"><button type="submit" class="fo-btn">Add category</button></form>';
  }

  function profileView(name) {
    var st = profileStats(db, name, ADMIN), team = name === 'MetaHub Team';
    var since = st.since ? new Date(st.since + 'T12:00:00') : null;
    var days = since ? Math.max(0, Math.round((Date.now() - since) / 864e5)) : 0;
    var span = days >= 365 ? Math.floor(days / 365) + (days >= 730 ? ' years' : ' year') : days >= 60 ? Math.floor(days / 30) + ' months' : days + ' days';
    var probe = { author: { name: name, role: team ? 'admin' : 'student' } };
    root.innerHTML = (ADMIN ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      '<section class="fo-profile"><div class="fo-profile-head">' + avatar(probe).replace('fo-avatar', 'fo-avatar fo-avatar-lg') +
      '<div><h1>' + esc(name) + (name === ME.name ? ' <small>(you)</small>' : '') + '</h1>' + (team ? '<span class="fo-badge">' + ICON.check + 'MetaHub team</span>' : '') +
      '<p>' + (since ? 'On MetaHub since ' + since.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + ' · ' + span : 'New on MetaHub') + '</p></div></div>' +
      '<div class="fo-stats"><div><b>' + st.questions.length + '</b><span>Questions asked</span></div><div><b>' + st.answers.length + '</b><span>Answers and replies</span></div>' +
      '<div><b>♥ ' + st.likes + '</b><span>Likes received</span></div></div></section>' +
      '<h2 class="fo-count">Questions</h2><ul class="fo-plist">' + (st.questions.map(function (q) {
        return '<li><a href="#/t/' + q.id + '"><span class="fo-pill">' + esc(cat(q.cat).name) + '</span><b>' + esc(q.title) + '</b><small>' + when(q.at) + ' · ♥ ' + (q.likes || []).length + '</small></a></li>';
      }).join('') || '<li class="fo-pick-none">No public questions yet.</li>') + '</ul>' +
      '<h2 class="fo-count">Answers and replies</h2><ul class="fo-plist">' + (st.answers.map(function (x) {
        return '<li><a href="#/t/' + x.post.id + '"><b>' + esc(x.item.body.slice(0, 120)) + (x.item.body.length > 120 ? '…' : '') + '</b><small>On “' + esc(x.post.title) + '” · ' + when(x.item.at) + ' · ♥ ' + (x.item.likes || []).length + '</small></a></li>';
      }).join('') || '<li class="fo-pick-none">No answers yet.</li>') + '</ul>';
  }

  function route() {
    var h = location.hash, m;
    if ((m = h.match(/^#\/t\/([\w-]+)/))) threadView(m[1]);
    else if ((m = h.match(/^#\/u\/(.+)$/))) profileView(decodeURIComponent(m[1]));
    else if (h === '#/ask') askView();
    else if (h === '#/cats' && ADMIN) catsView();
    else listView();
    window.scrollTo(0, 0);
  }

  // ---------- events ----------
  function itemOf(el) {
    var box = el.closest('[data-kind]'), p = post((location.hash.match(/^#\/t\/([\w-]+)/) || [])[1]);
    if (!box || !p) return null;
    if (box.dataset.kind === 'edit') box = box.parentNode.closest('[data-kind]') || box;
    if (box.dataset.kind === 'post') return { item: p, what: 'question', post: p };
    if (box.dataset.kind === 'reply') {
      var ans = p.answers.find(function (a) { return a.id === box.dataset.aid; });
      return { item: ans.replies.find(function (r) { return r.id === box.dataset.id; }), what: 'reply', post: p, answer: ans };
    }
    return { item: p.answers.find(function (a) { return a.id === box.dataset.id; }), what: 'answer', post: p };
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act, form = b.closest('form'), hit;
    if (act === 'cat') { filter.cat = b.dataset.id; listView(); }
    else if (act === 'cats') location.hash = '#/cats';
    else if (act === 'add-link') {
      var inp = form.querySelector('[data-role=link]'), u = safeUrl(inp.value);
      if (!u) { inp.setCustomValidity('Use a full link that starts with https://'); inp.reportValidity(); return; }
      inp.setCustomValidity(''); draft.links.push(u); inp.value = ''; drawDraft(form);
    }
    else if (act === 'drop') { draft[b.dataset.kind].splice(+b.dataset.i, 1); drawDraft(form); }
    else if (act === 'pick') { draft.refs.push(JSON.parse(b.dataset.ref)); form.querySelector('[data-role=pick]').value = ''; form.querySelector('.fo-pick-list').innerHTML = ''; drawDraft(form); }
    else if (act === 'zoom') {
      var src = b.querySelector('img').src, d = document.createElement('dialog');
      d.className = 'fo-zoom'; d.innerHTML = '<img src="' + src + '" alt=""><button type="button" class="fo-btn">Close</button>';
      document.body.appendChild(d); d.showModal();
      d.addEventListener('click', function () { d.close(); d.remove(); });
    }
    else if (act === 'remove' && (hit = itemOf(b))) {
      if (!confirm('Remove this ' + hit.what + '? It stays listed as removed by ' + ME.name + '.')) return;
      remove(hit.item, ME.name); save(); threadView(hit.post.id);
    }
    else if (act === 'restore' && (hit = itemOf(b))) { restore(hit.item, ME.name); save(); threadView(hit.post.id); }
    else if (act === 'edit' && (hit = itemOf(b))) {
      var box = b.closest('[data-kind]'), it = hit.item, isPost = hit.what === 'question';
      var f = document.createElement('form'); f.className = 'fo-form fo-edit'; f.dataset.kind = 'edit';
      f.innerHTML = (isPost ? '<select class="fo-input" data-role="cat">' + db.cats.filter(function (c) { return !c.removed || c.id === it.cat; }).map(function (c) {
          return '<option value="' + c.id + '"' + (c.id === it.cat ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
          '<input class="fo-input" data-role="title" required value="' + esc(it.title) + '">' : '') +
        '<textarea class="fo-input" rows="6" required>' + esc(it.body) + '</textarea>' +
        '<p class="fo-note">Your change will show as “Edited by ' + esc(ME.name) + '”, with the earlier text one click away.</p>' +
        '<div class="fo-submit"><button type="button" class="fo-btn fo-ghost" data-act="cancel">Cancel</button><button type="submit" class="fo-btn">Save</button></div>';
      box.innerHTML = ''; box.appendChild(f); f.querySelector('textarea').focus();
    }
    else if (act === 'cancel') route();
    else if (act === 'like' && (hit = itemOf(b))) {
      toggleLike(hit.item, ME.name); save();
      b.setAttribute('aria-pressed', String((hit.item.likes || []).indexOf(ME.name) !== -1)); b.querySelector('span').textContent = (hit.item.likes || []).length;
    }
    else if (act === 'reply-open') {
      var ansBox = b.closest('.fo-answer'), holder = ansBox.querySelector('.fo-replies'), old = holder.querySelector('.fo-subreply');
      if (old) old.remove();
      var rf = document.createElement('form'); rf.className = 'fo-form fo-subreply'; rf.dataset.kind = 'subreply'; rf.dataset.aid = ansBox.dataset.id;
      rf.innerHTML = '<textarea class="fo-input" rows="3" required placeholder="Write a reply"></textarea>' +
        '<div class="fo-submit"><button type="button" class="fo-btn fo-ghost" data-act="reply-close">Cancel</button><button type="submit" class="fo-btn">Reply</button></div>';
      holder.appendChild(rf);
      var ta = rf.querySelector('textarea'); if (b.dataset.to) ta.value = '@' + b.dataset.to + ' ';
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    else if (act === 'reply-close') b.closest('form').remove();
    else if (act === 'save') {
      var sid = (location.hash.match(/^#\/t\/([\w-]+)/) || [])[1], list = db.saved = db.saved || [], at = list.indexOf(sid);
      if (at === -1) list.push(sid); else list.splice(at, 1);
      save(); b.setAttribute('aria-pressed', String(at === -1)); b.textContent = at === -1 ? '★ Saved' : '☆ Save';
    }
    else if (act === 'cat-save' || act === 'cat-remove' || act === 'cat-restore') {
      var li = b.closest('li'), c = db.cats.find(function (x) { return x.id === li.dataset.id; });
      if (act === 'cat-save') { var name = li.querySelector('input').value.trim(); if (name) edit(c, { name: name }, ME.name); }
      if (act === 'cat-remove' && confirm('Remove the category “' + c.name + '”? Its questions stay, under the same name.')) remove(c, ME.name);
      if (act === 'cat-restore') restore(c, ME.name);
      save(); catsView();
    }
  });
  root.addEventListener('change', function (e) {
    var r = e.target.dataset.role;
    if (r === 'open') { filter.open = e.target.checked; listView(); }
    if (r === 'removed') { filter.removed = e.target.checked; listView(); }
    if (r === 'saved') { filter.saved = e.target.checked; listView(); }
    if (e.target.dataset.act === 'shot') { [].forEach.call(e.target.files, function (f) { addImage(f, e.target.closest('form')); }); e.target.value = ''; }
  });
  root.addEventListener('paste', function (e) { // screenshots straight from the clipboard
    var form = e.target.closest && e.target.closest('form'); if (!form || !draft || !form.querySelector('.fo-draft')) return;
    [].forEach.call((e.clipboardData || {}).items || [], function (it) { if (it.kind === 'file') { e.preventDefault(); addImage(it.getAsFile(), form); } });
  });
  root.addEventListener('input', function (e) {
    var r = e.target.dataset.role;
    if (r === 'q') { filter.q = e.target.value; var pos = e.target.selectionStart; listView(); var i = root.querySelector('[data-role=q]'); i.focus(); i.setSelectionRange(pos, pos); }
    if (r === 'pick') {
      showPicks(e.target);
    }
  });
  function showPicks(input) {
    var list = input.nextElementSibling, q = input.value.trim(), here = (location.hash.match(/^#\/t\/([\w-]+)/) || [])[1];
    if (!q) { // empty field: admins see their saved questions, ready to cite
      var saved = ADMIN ? db.posts.filter(function (p) { return isSaved(p.id) && !p.removed && p.id !== here; }) : [];
      list.innerHTML = saved.length ? '<li class="fo-pick-head">Saved questions</li>' + saved.map(function (p) { return pickRow(questionRef(p)); }).join('') : '';
      return;
    }
    loadPicker().then(function () {
      if (!pickIndex || input.value.trim() !== q) return;
      var hits = pickIndex.search(q, { limit: 6 }).filter(function (h) { return h.match >= 0.15; }).concat(questionHits(q, here));
      hits.sort(function (a, b) { return b.match - a.match; });
      list.innerHTML = hits.slice(0, 8).map(function (h) { return pickRow(h.doc.ref, h.match); }).join('') || '<li class="fo-pick-none">Nothing matches. Try another word.</li>';
    });
  }
  root.addEventListener('focusin', function (e) { if (e.target.dataset && e.target.dataset.role === 'pick' && !e.target.value) showPicks(e.target); });
  root.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, kind = f.dataset.kind, hit;
    if (kind === 'ask') {
      var p = { id: uid('p'), cat: f.querySelector('[data-role=cat]').value, at: now(), author: ME, anon: !!(f.querySelector('[data-role=anon]') || {}).checked,
        title: f.querySelector('[data-role=title]').value.trim(), body: f.querySelector('textarea').value.trim(), refs: draft.refs, links: draft.links, shots: draft.shots, answers: [] };
      db.posts.push(p); if (save()) location.hash = '#/t/' + p.id; else db.posts.pop();
    }
    if (kind === 'subreply') {
      var p3 = post(location.hash.match(/^#\/t\/([\w-]+)/)[1]), a3 = p3.answers.find(function (a) { return a.id === f.dataset.aid; });
      var r3 = { id: uid('r'), at: now(), author: ME, anon: !!(p3.anon && mine(p3)), body: f.querySelector('textarea').value.trim() };
      (a3.replies = a3.replies || []).push(r3);
      if (save()) threadView(p3.id); else a3.replies.pop();
    }
    if (kind === 'reply') {
      var p2 = post(location.hash.match(/^#\/t\/([\w-]+)/)[1]);
      p2.answers.push({ id: uid('a'), at: now(), author: ME, anon: !!(p2.anon && mine(p2)), body: f.querySelector('textarea').value.trim(), refs: draft.refs, links: draft.links, shots: draft.shots });
      if (save()) threadView(p2.id); else p2.answers.pop();
    }
    if (kind === 'edit' && (hit = itemOf(f))) {
      var fields = { body: f.querySelector('textarea').value.trim() };
      if (hit.what === 'question') { fields.title = f.querySelector('[data-role=title]').value.trim(); fields.cat = f.querySelector('[data-role=cat]').value; }
      edit(hit.item, fields, ME.name); save(); threadView(hit.post.id);
    }
    if (kind === 'cat-add') {
      var name = f.querySelector('input').value.trim(), id = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || uid('c');
      if (db.cats.some(function (c) { return c.id === id; })) id = uid('c');
      db.cats.push({ id: id, name: name }); save(); catsView();
    }
  });
  window.addEventListener('hashchange', route);

  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (err) { saved = null; }
  fetch('assets/forum-seed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (seed) {
    db = saved || seed;
    db.users = db.users || {}; // member-since dates come from the platform; the seed carries them for the prototype
    Object.keys(seed.users || {}).forEach(function (n) { if (!db.users[n]) db.users[n] = seed.users[n]; });
    save(); route();
  });
})();
