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
    out.accepted = out.answers.filter(function (x) { return x.post.accepted === x.item.id && !x.item.removed; }).length; // closing the thread keeps the credit
    out.rep = reputation(out);
    return out;
  }
  // thread status, one vocabulary: open (no answer), answered, accepted (asker or team marked the answer that solved it), closed
  function status(p) {
    if (p.closed) return 'closed';
    if (p.accepted && p.answers.some(function (a) { return a.id === p.accepted && !a.removed; })) return 'accepted';
    return p.answers.some(function (a) { return !a.removed; }) ? 'answered' : 'open';
  }
  // last activity on a thread: the question, any answer or reply, or a status change
  function lastActivity(p) {
    var t = p.at;
    p.answers.forEach(function (a) { if (a.at > t) t = a.at; (a.replies || []).forEach(function (r) { if (r.at > t) t = r.at; }); });
    (p.log || []).forEach(function (e) { if (e.at > t) t = e.at; });
    return t;
  }
  function logEvent(p, by, act, extra) { var e = { at: now(), by: by, act: act }; if (extra) e.answer = extra; (p.log = p.log || []).push(e); }
  function canDecide(p, me) { return me.role === 'admin' || (p.author.role === me.role && p.author.name === me.name); } // the asker or the team
  function accept(p, aid, by) { p.accepted = p.accepted === aid ? null : aid; logEvent(p, by, p.accepted ? 'accepted' : 'unaccepted', aid); }
  // once a thread is closed, the person who asked rates the answer they got, 1 to 5 stars (again to change)
  function rateThread(p, stars, by) {
    if (!p.closed) return 'Ratings open when the thread is closed.';
    if (by !== p.author.name) return 'Only the person who asked rates the answer.';
    stars = Math.round(+stars); if (!(stars >= 1 && stars <= 5)) return 'Pick 1 to 5 stars.';
    p.rating = { stars: stars, at: now(), by: by }; return '';
  }
  function setClosed(p, closed, by) { if (closed) p.closed = { at: now(), by: by }; else delete p.closed; logEvent(p, by, closed ? 'closed' : 'reopened'); }
  // paper and full-text requests are not allowed (forum plan, Section 3): DOI, publisher or PubMed links, "full text", "PDF of"
  var PAPER = [/\b10\.\d{4,9}\/\S+/, /doi\.org/i, /pubmed\.ncbi|ncbi\.nlm\.nih\.gov\/pmc|europepmc\.org/i,
    /sciencedirect\.com|springer\.com|wiley\.com|tandfonline\.com|nejm\.org|thelancet\.com|jamanetwork\.com|bmj\.com|nature\.com|academic\.oup\.com|sagepub\.com|karger\.com|ahajournals\.org|sci-hub/i,
    /\bfull[ -]?text\b|\bpdf of\b|send (me )?(the|this|a) (pdf|paper|article)|(has|have) (the|this) (pdf|paper|article)|texto completo|artigo completo|algu[eé]m tem (o|esse|este) (pdf|artigo)/i];
  function paperCheck(s) { return PAPER.some(function (r) { return r.test(String(s || '')); }); }
  // reputation as in the plan's profile: accepted answer 10, like (helpful mark) 2, question asked 1
  function reputation(st) { return st.accepted * 10 + st.likes * 2 + st.questions.length; }
  // moderation: reports against a post, warnings to a member, posting paused for a member
  function report(data, target, author, reason, note, by) {
    var list = data.reports = data.reports || [];
    if (list.some(function (r) { return r.by === by && JSON.stringify(r.target) === JSON.stringify(target); })) return null; // one report per person per post
    var r = { id: 'rp' + list.length + Date.now().toString(36), at: now(), by: by, target: target, author: author, reason: reason, note: note || '', status: 'open' };
    list.push(r); return r;
  }
  function resolve(r, how, by) { r.status = how; r.handled = { at: now(), by: by }; }
  function warn(data, member, reason, by, reportId) {
    var w = { id: 'w' + (data.warnings || []).length + Date.now().toString(36), at: now(), by: by, member: member, reason: reason };
    if (reportId) w.report = reportId;
    (data.warnings = data.warnings || []).push(w); return w;
  }
  function setPaused(data, member, paused, by, reason) {
    var u = data.users[member] = data.users[member] || {};
    if (paused) u.paused = { at: now(), by: by, reason: reason || '' };
    else { (u.history = u.history || []).push({ at: now(), by: by, resumed: u.paused }); delete u.paused; }
  }
  // the team's member list: one row per member, every post counted (admins also see anonymous ones)
  function memberRows(data) {
    var names = {};
    Object.keys(data.users || {}).forEach(function (n) { names[n] = names[n] || 'student'; });
    data.posts.forEach(function (p) {
      [p].concat(p.answers).concat([].concat.apply([], p.answers.map(function (a) { return a.replies || []; }))).forEach(function (x) { names[x.author.name] = x.author.role; });
    });
    return Object.keys(names).filter(function (n) { return names[n] !== 'reddit'; }).map(function (n) {
      var st = profileStats(data, n, true), last = '';
      st.questions.concat(st.answers.map(function (x) { return x.item; })).forEach(function (i) { if (i.at > last) last = i.at; });
      return { name: n, since: st.since, questions: st.questions.length, answers: st.answers.length, accepted: st.accepted, likes: st.likes, rep: st.rep,
        reports: (data.reports || []).filter(function (r) { return r.author === n && r.status !== 'dismissed'; }).length,
        warnings: (data.warnings || []).filter(function (w) { return w.member === n; }).length,
        paused: !!(data.users[n] && data.users[n].paused), team: isTeam(data, n), last: last };
    });
  }
  // the MetaHub team is a property of a personal account (users[name].team), not a shared account
  function isTeam(data, name) { return !!(data.users[name] && data.users[name].team); }
  function setTeam(data, name, on, by) {
    var u = data.users[name] = data.users[name] || {};
    if (!!u.team === on) return false;
    if (on) u.team = true; else delete u.team;
    (u.history = u.history || []).push({ at: now(), by: by, team: on }); return true;
  }
  // Reddit return leg (forum plan, Reddit block): questions and replies from the MetaHub subreddit come back as anonymous
  // posts linked to their thread. Only through an approved route or by hand; never scraped.
  function redditUrl(u) {
    var m = String(u || '').trim().match(/^https:\/\/(?:www\.|old\.)?reddit\.com\/r\/(\w+)\/comments\/(\w+)(\/[^?#\s]*)?/i);
    return m ? 'https://www.reddit.com/r/' + m[1] + '/comments/' + m[2] + (m[3] || '').replace(/\/$/, '') : '';
  }
  // every import waits in a review queue; nothing reaches the forum until a team member publishes it
  function importReddit(data, e, by) {
    var url = redditUrl(e.url);
    if (!url) return { error: 'Use the link of a Reddit post or comment, like https://www.reddit.com/r/…/comments/…' };
    var all = [].concat.apply([], data.posts.map(function (p) { return [p].concat(p.answers); }));
    if (all.some(function (x) { return x.source && x.source.url === url; }) || (data.redditQueue || []).some(function (q) { return q.url === url && q.status !== 'rejected'; }))
      return { error: 'This Reddit link is already in the forum or waiting for review.' };
    if (e.kind === 'answer' && !data.posts.some(function (x) { return x.id === e.postId; })) return { error: 'Pick the forum question this reply belongs to.' };
    var q = { id: 'rq' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: now(), by: by, url: url, kind: e.kind, cat: e.cat, title: e.title || '', body: e.body, postId: e.postId, status: 'pending' };
    (data.redditQueue = data.redditQueue || []).push(q);
    return { queued: q };
  }
  function publishReddit(data, id, fields, by) { // fields: the reviewed title and text
    var q = (data.redditQueue || []).find(function (x) { return x.id === id && x.status === 'pending'; }); if (!q) return null;
    var item = { id: 'rd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: now(), author: { name: 'Reddit member', role: 'reddit' },
      anon: false, body: fields.body, refs: [], links: [], shots: [], source: { site: 'reddit', url: q.url, by: q.by, at: q.at, reviewedBy: by } };
    if (q.kind === 'question') { item.cat = q.cat; item.title = fields.title; item.answers = []; data.posts.push(item); }
    else { var p = data.posts.find(function (x) { return x.id === q.postId; }); if (!p) return null; p.answers.push(item); }
    q.status = 'published'; q.handled = { at: now(), by: by }; q.post = q.kind === 'question' ? item.id : q.postId;
    return item;
  }
  function rejectReddit(data, id, by) {
    var q = (data.redditQueue || []).find(function (x) { return x.id === id && x.status === 'pending'; });
    if (q) { q.status = 'rejected'; q.handled = { at: now(), by: by }; }
    return !!q;
  }
  // Reddit board (forum plan, block 4): a team member picks a thread and the answer to share, assigns the question to one
  // team member and the answer to another, each posting by hand from their own disclosed Reddit account; the poster
  // pastes the Reddit link back so the board shows what was done.
  function boardAdd(data, postId, by) {
    var b = data.board = data.board || [];
    if (b.some(function (x) { return x.post === postId; })) return null;
    var p = data.posts.find(function (x) { return x.id === postId; }); if (!p) return null;
    var best = p.answers.find(function (a) { return a.id === p.accepted && !a.removed; }) || p.answers.find(function (a) { return !a.removed && a.author.role === 'admin'; }) || p.answers.find(function (a) { return !a.removed; });
    var it = { id: 'bd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), post: postId, answer: best ? best.id : '', at: now(), by: by,
      on: true, q: { who: '', url: '' }, a: { who: '', url: '' }, pub: { title: p.title, q: publicText(p.body), a: best ? publicText(best.body) : '' } };
    b.push(it); return it;
  }
  // the text that goes to Reddit: never MetaHub or class links (attachments are left out by design); the admin edits the rest
  function publicText(s) { return String(s || '').replace(/https?:\/\/\S*(metaanalysisacademy|metahub|lesson\.html)\S*/gi, '').replace(/[ \t]+(\n|$)/g, '$1').replace(/\n{3,}/g, '\n\n').trim(); }
  function boardPub(data, it, fields, by) {
    if (!isAdmin(data, by)) return 'Only the admin edits the Reddit text.';
    if (!fields.title.trim() || !fields.q.trim() || !fields.a.trim()) return 'The title, the question and the answer all need text.';
    if (paperCheck(fields.title + '\n' + fields.q + '\n' + fields.a)) return 'The text asks for a paper, DOI or full text; Reddit posts must not.';
    it.pub = { title: fields.title.trim(), q: publicText(fields.q), a: publicText(fields.a), by: by, at: now() };
    return '';
  }
  // the admin (users[name].admin) decides what goes to Reddit, assigns, and verifies; assigned team members paste their link
  function isAdmin(data, name) { return !!(data.users[name] && data.users[name].admin); }
  function boardStatus(it) { return it.on === false ? 'off' : !it.textOk ? 'text' : !it.q.url ? 'question' : !it.a.url ? 'answer' : it.verified ? 'verified' : 'check'; }
  function boardToggle(data, postId, on, by) {
    if (!isAdmin(data, by)) return 'Only the admin chooses what goes to Reddit.';
    var it = (data.board || []).find(function (x) { return x.post === postId; });
    if (on && data.boardDenied) delete data.boardDenied[postId];
    if (on) { if (it) it.on = true; else if (!boardAdd(data, postId, by)) return 'This question cannot be sent.'; }
    else if (it) it.on = false;
    return '';
  }
  function boardVerify(data, it, on, by) {
    if (!isAdmin(data, by)) return 'Only the admin verifies.';
    if (on && boardStatus(it) !== 'check') return 'Both links are needed before verifying.';
    if (on) it.verified = { at: now(), by: by }; else delete it.verified;
    return '';
  }
  // assign: the question and the answer go to two different people, each with a Reddit username
  function boardAssign(data, it, part, who, by) {
    if (!isAdmin(data, by)) return 'Only the admin assigns who posts.';
    if (who && !isTeam(data, who)) return 'Only MetaHub team members post for MetaHub.';
    if (who && !(data.users[who].reddit)) return who + ' has no Reddit username yet. Add it under Team on Reddit.';
    var other = it[part === 'q' ? 'a' : 'q'].who;
    if (who && who === other) return 'Pick two different people: one person asking and answering on Reddit breaks its rules.';
    it[part].who = who; return '';
  }
  function boardLink(data, it, part, url, by) {
    if (by !== it[part].who && !isAdmin(data, by)) return 'Only the person assigned to this part pastes its link.';
    var u = redditUrl(url);
    if (!u) return 'Paste the link of the Reddit post or comment.';
    if (part === 'a' && !it.q.url) return 'Post the question first.';
    it[part].url = u; it[part].at = now(); it[part].by = by; return '';
  }
  // how much each team member has on Reddit: parts posted and parts still to post (sent items only)
  function teamLoad(data) { // ready: can post now; waiting: a reply whose question is not posted yet; done: posted
    var out = {};
    Object.keys(data.users).filter(function (n) { return isTeam(data, n); }).forEach(function (n) { out[n] = { done: 0, ready: 0, waiting: 0, todo: 0 }; });
    (data.board || []).forEach(function (it) {
      if (it.on === false) return;
      ['q', 'a'].forEach(function (k) {
        var w = it[k].who, o = out[w]; if (!w || !o) return;
        if (it[k].url) o.done++; else { o.todo++; if (k === 'a' && !it.q.url) o.waiting++; else o.ready++; }
      });
    });
    return out;
  }
  // the next person to assign: fewest parts to post, then fewest in total, then name; must have a Reddit username
  function nextUp(data, except) {
    var L = teamLoad(data);
    return Object.keys(L).filter(function (n) { return n !== except && data.users[n].reddit; }).sort(function (a, b) {
      return L[a].todo - L[b].todo || (L[a].todo + L[a].done) - (L[b].todo + L[b].done) || a.localeCompare(b);
    })[0] || '';
  }
  // the admin's three stages: All (decide), Selected (write the Reddit text), Assign (posters, links, check)
  function boardStage(it, data) {
    if (!it) return 'all';
    if (it.on === false) return data && data.boardDenied && data.boardDenied[it.post] ? 'denied' : 'all';
    return it.textOk ? 'assign' : 'selected';
  }
  function boardDeny(data, postId, deny, by) {
    if (!isAdmin(data, by)) return 'Only the admin decides what goes to Reddit.';
    var d = data.boardDenied = data.boardDenied || {}, it = (data.board || []).find(function (x) { return x.post === postId; });
    if (deny) { d[postId] = { at: now(), by: by }; if (it) it.on = false; } else delete d[postId];
    return '';
  }
  function boardApproveText(data, it, on, by) {
    if (!isAdmin(data, by)) return 'Only the admin approves the Reddit text.';
    if (on && !(it.pub && it.pub.title && it.pub.q && it.pub.a)) return 'The title, the question and the answer all need text.';
    if (!on && (it.q.url || it.a.url)) return 'Already posted on Reddit; the text can no longer change.';
    if (on) it.textOk = { at: now(), by: by }; else delete it.textOk;
    return '';
  }
  var core = { boardDeny: boardDeny, boardApproveText: boardApproveText, teamLoad: teamLoad, nextUp: nextUp, boardStage: boardStage, publicText: publicText, boardPub: boardPub, isAdmin: isAdmin, boardToggle: boardToggle, boardVerify: boardVerify, boardAdd: boardAdd, boardStatus: boardStatus, boardAssign: boardAssign, boardLink: boardLink, redditUrl: redditUrl, importReddit: importReddit, publishReddit: publishReddit, rejectReddit: rejectReddit, isTeam: isTeam, setTeam: setTeam, edit: edit, remove: remove, restore: restore, authorLabel: authorLabel, hasTeamAnswer: hasTeamAnswer, safeUrl: safeUrl, toggleLike: toggleLike, profileStats: profileStats,
    rateThread: rateThread, lastActivity: lastActivity, status: status, canDecide: canDecide, accept: accept, setClosed: setClosed, paperCheck: paperCheck, reputation: reputation, report: report, resolve: resolve, warn: warn, setPaused: setPaused, memberRows: memberRows };
  if (typeof module !== 'undefined') { module.exports = core; return; }

  // ---------- page ----------
  var root = document.querySelector('.fo-page'); if (!root) return;
  var PANEL = root.dataset.view === 'admin'; // the team-tools page (reports, members, categories)
  var ADMIN = false; // true when the person viewing has the MetaHub team property; set by setMe()
  var KEY = 'mh-forum-v2', ME_KEY = 'mh-forum-me'; // v2: statuses, reports, warnings; old v1 copies are ignored so the new seed shows
  // shortcut: no accounts in the replica; the student page plays any member ("Viewing as") so every flow can be replayed
  var ME = { name: localStorage.getItem(ME_KEY) || 'Ana Souza', role: 'student' };
  function setMe(name) { // a new object each time: posts already made keep their author
    if (!db.users[name]) name = 'Ana Souza';
    ME = { name: name, role: isTeam(db, name) ? 'admin' : 'student' }; ADMIN = ME.role === 'admin'; localStorage.setItem(ME_KEY, name);
  }
  var db = null, filter = { cat: 'all', q: '', open: false, removed: false, saved: false, status: 'all', sort: 'rep' };
  var STATUS = { open: 'Open', answered: 'Answered', accepted: 'Accepted', closed: 'Closed' };
  var REASONS = ['Paper or DOI request', 'Rude or offensive', 'Spam or advertising', 'Wrong or unsafe advice', 'Other'];
  function statusPill(p) { var s = status(p); return '<span class="fo-status is-' + s + '">' + (s === 'accepted' ? ICON.check : '') + STATUS[s] + '</span>'; }
  function paused(name) { var u = db.users[name || ME.name]; return u && u.paused; }
  function members() { return Object.keys(db.users).sort(); }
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
  function mine(item) { return item.author.name === ME.name; }
  function canEdit(item) { return ADMIN || mine(item); }
  // profile circle: initials in a colour picked from the name; "?" for an anonymous asker (admins still see initials)
  function avatar(item) {
    if (item.source) return '<span class="fo-avatar is-anon" aria-hidden="true">R</span>';
    var team = item.author.role === 'admin', hidden = item.anon && !ADMIN && !mine(item);
    if (hidden) return '<span class="fo-avatar is-anon" aria-hidden="true">?</span>';
    var n = item.author.name, h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
    var ini = n.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    return '<span class="fo-avatar' + (item.anon ? ' is-anon-admin' : '') + '" style="--h:' + h + '" aria-hidden="true">' + esc(ini) + '</span>';
  }
  function nameOf(item) { // the author's name as a profile link, or plain text when anonymous
    if (item.source) return '<span class="fo-anon">Reddit member</span><a class="fo-src" href="' + esc(item.source.url) + '" target="_blank" rel="noopener noreferrer">on Reddit</a>';
    var hidden = item.anon && !ADMIN && !mine(item);
    return hidden ? '<span class="fo-anon">' + esc(who(item)) + '</span>' : '<a class="fo-name' + (item.anon ? ' fo-anon' : '') + '" href="#/u/' + encodeURIComponent(item.author.name) + '">' + esc(who(item)) + '</a>';
  }
  function likeBtn(item) {
    var n = (item.likes || []).length, own = item.author.name === ME.name, on = (item.likes || []).indexOf(ME.name) !== -1;
    return '<button type="button" class="fo-like" data-act="like" aria-pressed="' + on + '"' + (own ? ' disabled title="You cannot like your own post"' : ' title="Like"') + '>' + ICON.heart + '<span>' + n + '</span></button>';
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
    event: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
    question: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M9.5 8.5a2.5 2.5 0 0 1 4.8.9c0 1.6-2.3 2-2.3 3.1"/><path d="M12 15h.01"/></svg>',
    heart: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/></svg>',
    mark: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
    search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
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
  // one result in the attach search: tick to add, tick again to drop; several can be picked
  function kindOf(r) { return r.type === 'lesson' ? 'videos' : r.type === 'file' ? 'files' : r.type === 'event' ? 'services' : 'questions'; }
  function pickThumb(r) {
    if (r.thumb) return '<span class="fo-thumb"><img src="' + esc(r.thumb) + '" alt="" loading="lazy"></span>';
    if (r.type === 'file') return '<span class="fo-thumb is-file">' + esc((r.title.match(/\.(\w{1,5})$/) || [, 'link'])[1].toUpperCase()) + '</span>';
    return '<span class="fo-thumb is-icon">' + refIcon(r) + '</span>';
  }
  function pickRow(r, match) {
    var on = !!draft && draft.refs.some(function (x) { return x.id === r.id; });
    return '<li><button type="button" role="option" data-act="pick" aria-selected="' + on + '" data-ref="' + esc(JSON.stringify(r)) + '">' +
      '<span class="fo-check" aria-hidden="true">' + (on ? ICON.check : '') + '</span>' + pickThumb(r) +
      '<span class="fo-pick-text"><b>' + esc(r.title) + '</b><small>' + refKind(r) + esc(r.where) + '</small></span>' +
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
    if (item.removed) return '';
    if (!canEdit(item)) { // students can report someone else's post once
      if (ADMIN) return '';
      var done = (db.reports || []).some(function (r) { return r.by === ME.name && r.author === item.author.name && r.target.id === item.id; });
      return '<span class="fo-actions"><button type="button" data-act="report"' + (done ? ' disabled>Reported' : '>Report') + '</button></span>';
    }
    return '<span class="fo-actions"><button type="button" data-act="edit">Edit</button><button type="button" data-act="remove">Remove</button></span>';
  }
  // banners on the student page: warnings not yet read, and a pause on posting
  function notices() {
    if (ADMIN) return '';
    var h = (db.warnings || []).filter(function (w) { return w.member === ME.name && !w.ack; }).map(function (w) {
      return '<div class="fo-warn" role="alert" data-wid="' + w.id + '"><b>Warning from the MetaHub team · ' + when(w.at) + '</b><p>' + text(w.reason) + '</p>' +
        '<p class="fo-note">Please follow the forum rules. Repeated warnings can pause your posting.</p><button type="button" class="fo-btn" data-act="ack">I understand</button></div>';
    }).join('');
    var pz = paused();
    if (pz) h += '<div class="fo-warn is-paused" role="status"><b>Your posting is paused since ' + when(pz.at) + '</b><p>' + text(pz.reason || 'The MetaHub team paused your posting.') + '</p><p class="fo-note">You can still read the forum. Write to the MetaHub team to talk about it.</p></div>';
    return h;
  }
  function pausedNote() { return '<p class="fo-closed-note">Your posting is paused, so you cannot post here for now.</p>'; }
  // a small dialog with a reason field, for reports, warnings and pauses
  function reasonDialog(title, intro, fields, onSend) {
    var d = document.createElement('dialog'); d.className = 'fo-dialog';
    d.innerHTML = '<form method="dialog" class="fo-form"><h2>' + title + '</h2>' + (intro ? '<p class="fo-note">' + intro + '</p>' : '') + fields +
      '<div class="fo-submit"><button type="button" class="fo-btn fo-ghost" value="cancel" data-close>Cancel</button><button type="submit" class="fo-btn" value="send">Send</button></div></form>';
    document.body.appendChild(d); d.showModal();
    var f = d.querySelector('form'), first = f.querySelector('select, textarea'); if (first) first.focus();
    d.querySelector('[data-close]').addEventListener('click', function () { d.close(); });
    f.addEventListener('submit', function (e) { e.preventDefault(); if (onSend(f) !== false) d.close(); });
    d.addEventListener('close', function () { d.remove(); });
  }
  function paperBlock(form, s) { // stops a paper request at posting and shows the legal routes
    var old = form.querySelector('.fo-block'); if (old) old.remove();
    if (!paperCheck(s)) return false;
    form.querySelector('.fo-submit').insertAdjacentHTML('beforebegin', '<div class="fo-block" role="alert"><b>Paper and full-text requests are not allowed in the forum.</b>' +
      '<p>Please remove the DOI, the publisher or PubMed link, or the request for the PDF. To get the paper, try:</p><ul><li>an open-access copy (Unpaywall, PubMed Central)</li>' +
      '<li>your institution\'s library</li><li>an email to the corresponding author</li></ul><p>Questions about a paper, such as how to extract its data, are welcome: describe the study in words.</p></div>');
    (db.blocked = db.blocked || []).push({ at: now(), by: ME.name }); save();
    return true;
  }

  // the form part for links and screenshots (and, for admins answering, classes and files)
  // the attach part of a form: the Courses search (same box and switch) to tick classes, files, events or questions,
  // and screenshots. Links need no field: a link pasted in the text becomes clickable.
  var KINDS = [['videos', 'Videos'], ['files', 'Files'], ['services', 'Services'], ['questions', 'Saved questions']], pickKind = 'videos';
  function attachForm(withRefs) {
    return '<div class="fo-attach">' +
      (withRefs ? '<div class="fo-picker"><span class="fo-picker-label">Attach from MetaHub</span><div class="fo-picker-bar"><label class="mc-search">' + ICON.search +
        '<span class="sr-only">Search classes, files, events and questions</span><input type="search" placeholder="Search, e.g. funnel plot, heterogeneity" data-role="pick" autocomplete="off"></label>' +
        '<div class="mc-lang mc-kind" role="group" aria-label="Search in">' + KINDS.map(function (k) {
          return '<button type="button" data-act="pick-kind" data-kind="' + k[0] + '" aria-pressed="' + (pickKind === k[0]) + '">' + k[1] + '</button>';
        }).join('') + '</div><select class="fo-input fo-service" data-role="service" hidden aria-label="Service"></select></div>' +
        '<ul class="fo-pick-list" role="listbox" aria-multiselectable="true"></ul></div>' : '') +
      '<div class="fo-attach-row"><label class="fo-btn fo-ghost fo-file">Add screenshot<input type="file" accept="image/*" multiple hidden data-act="shot"></label>' +
      '<span class="fo-or">or paste an image into the text. Links pasted in the text become clickable.</span></div>' +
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
  // services: a fixed list picked from a drop-down (no search); each points at its page
  var SERVICES = [['ICU Abstracts', 'icu-abstracts.html'], ['Tutoring Sessions', 'tutoring.html'], ['Monthly classes', 'monthly.html'], ['MetaWriters', 'metawriters.html'],
    ['Experts Program', 'expert-apply.html'], ['MetaPeers', 'https://metapeers.metaanalysisacademy.com'], ['Sprints and conferences', 'sprints.html#conferences']];
  function serviceRef(sv) { return { type: 'event', id: 'svc:' + sv[1], title: sv[0], where: 'Service', href: sv[1] }; }
  function loadPicker() { // one index per kind, built once from the same files the Courses search uses
    if (pickIndex || !window.MetaSearch) return Promise.resolve();
    return Promise.all(['assets/videos.json', 'assets/files.json'].map(function (u) { return fetch(u).then(function (r) { return r.json(); }); })).then(function (d) {
      pickIndex = {
        videos: MetaSearch.build(d[0].map(function (v) {
          return { id: v.id, title: v.title, tags: v.tags, domain: v.sub, rank: v.module,
            ref: { type: 'lesson', id: v.id, title: v.title, where: (v.lang === 'pt' ? 'PT · ' : '') + v.sub, href: 'lesson.html?id=' + v.id, thumb: v.thumb || '' } };
        })),
        files: MetaSearch.build(d[1].map(function (f) {
          var name = f.name + (f.ext && f.ext !== 'link' ? '.' + f.ext : '');
          return { id: f.id, title: f.name, tags: f.tags, domain: f.where, rank: f.source,
            ref: { type: 'file', id: f.id, title: name, where: f.source === 'Lesson' ? 'In lesson: ' + f.where : f.source + ' › ' + f.where, href: f.href } };
        })),
      };
    });
  }

  // ---------- views ----------
  function header(title, sub, extra) {
    return '<header class="fo-head"><div>' + (PANEL ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><b>Forum</b></nav>' : '') +
      '<h1>' + title + '</h1><p>' + sub + '</p></div>' + (extra || '') + '</header>';
  }
  // the replica's controls: play any member (student page), start over from the seed (both pages)
  function demoBar() {
    return '<div class="fo-demo"><span class="fo-demo-tag">Prototype</span>' +
      '<label>Viewing as <select class="fo-input" data-role="me">' + members().map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === ME.name ? ' selected' : '') + '>' + esc(n) + (isTeam(db, n) ? ' (MetaHub team)' : '') + '</option>';
      }).join('') + '</select></label>' +
      (ADMIN ? '<label>Page <select class="fo-input" data-role="role"><option value="student"' + (PANEL ? '' : ' selected') + '>Forum</option><option value="admin"' + (PANEL ? ' selected' : '') + '>Team tools</option></select></label>' : '') +
      '<button type="button" class="fo-btn fo-ghost" data-act="reset">Reset demo data</button></div>';
  }
  function redditTodo(kind) { // admin: imports to review and posts to check; team: own parts still to post
    if (kind === 'admin') return (db.redditQueue || []).filter(function (q) { return q.status === 'pending'; }).length + (db.board || []).filter(function (it) { return boardStatus(it) === 'check'; }).length;
    var l = teamLoad(db)[ME.name]; return l ? l.todo : 0;
  }
  function adminTabs(active) {
    if (!PANEL) return '';
    var open = (db.reports || []).filter(function (r) { return r.status === 'open'; }).length;
    var tabs = [['#/', 'Questions', 'list'], ['#/reports', 'Reports' + (open ? ' <small>' + open + '</small>' : ''), 'reports'], ['#/members', 'Members', 'members'], ].concat(isAdmin(db, ME.name) ? [['#/reddit', 'Reddit admin' + ((db.board || []).filter(function (it) { return boardStatus(it) === 'check'; }).length ? ' <small>' + db.board.filter(function (it) { return boardStatus(it) === 'check'; }).length + '</small>' : ''), 'reddit'],
      ['#/from-reddit', 'From Reddit' + ((db.redditQueue || []).some(function (q) { return q.status === 'pending'; }) ? ' <small>' + db.redditQueue.filter(function (q) { return q.status === 'pending'; }).length + '</small>' : ''), 'from-reddit']] : []).concat([['#/reddit-team', 'Reddit team' + (redditTodo('team') ? ' <small>' + redditTodo('team') + '</small>' : ''), 'reddit-team'], ['#/cats', 'Categories', 'cats']]).map(function (t) {
      return t;
    });
    return '<nav class="fo-tabs" aria-label="Forum admin">' + tabs.map(function (t) { return '<a href="' + t[0] + '"' + (t[2] === active ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('') + '</nav>' +
      // phones: every section as a visible button, current one highlighted (a bare drop-down read as a title)
      '<nav class="fo-tab-grid" aria-label="Team tools sections"><p>Team tools</p><div>' + tabs.map(function (t) {
        return '<a href="' + t[0] + '"' + (t[2] === active ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('') + '</div></nav>';
  }

  function listView() {
    var cats = db.cats.filter(function (c) { return !c.removed; });
    var q = filter.q.trim().toLowerCase();
    var shown = db.posts.filter(function (p) {
      if (p.removed && !ADMIN && !mine(p)) return false;
      if (p.removed && ADMIN && !filter.removed) return false;
      var searching = !!q; // a search covers every status and topic
      if (!searching && filter.cat !== 'all' && p.cat !== filter.cat) return false;
      if (filter.open && hasTeamAnswer(p)) return false;
      if (filter.saved && !isSaved(p.id)) return false;
      if (!searching && filter.status !== 'all' && (p.removed || status(p) !== filter.status)) return false;
      return !q || (p.title + ' ' + p.body).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return new Date(lastActivity(b)) - new Date(lastActivity(a)); }); // last activity first
    var live = db.posts.filter(function (p) { return !p.removed; });
    var waiting = live.filter(function (p) { return !hasTeamAnswer(p) && !p.closed; }).length;
    var open = live.filter(function (p) { return status(p) === 'open'; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
    var oldest = open.length ? Math.floor((Date.now() - new Date(open[0].at)) / 864e5) : 0;
    root.innerHTML = header('Forum',
      ADMIN ? open.length + (open.length === 1 ? ' question has' : ' questions have') + ' no answer yet' + (open.length ? ', the oldest from ' + (oldest === 0 ? 'today' : oldest === 1 ? 'yesterday' : oldest + ' days ago') : '') +
        '. ' + waiting + ' still need a MetaHub answer.' : 'Ask the community and the MetaHub team. Point to your problem with links or screenshots. Paper and DOI requests are not allowed.',
      '') + adminTabs('list') +
      // one row: search, status and topic drop-downs (each lists every option with its count), ask
      '<div class="fo-filters"><input type="search" class="fo-input fo-f-q" placeholder="Search questions" aria-label="Search questions" value="' + esc(filter.q) + '" data-role="q">' +
      '<select class="fo-input" data-role="f-status" aria-label="Status"' + (q ? ' disabled title="A search covers every status"' : '') + '>' + ['all', 'open', 'answered', 'accepted', 'closed'].map(function (s) {
        var n = s === 'all' ? live.length : live.filter(function (p) { return status(p) === s; }).length;
        return '<option value="' + s + '"' + (filter.status === s ? ' selected' : '') + '>' + (s === 'all' ? 'Any status' : STATUS[s]) + ' (' + n + ')</option>';
      }).join('') + '</select>' +
      '<select class="fo-input" data-role="f-cat" aria-label="Topic"' + (q ? ' disabled title="A search covers every topic"' : '') + '>' + ['all'].concat(cats.map(function (c) { return c.id; })).map(function (id) {
        var n = live.filter(function (p) { return id === 'all' || p.cat === id; }).length;
        return '<option value="' + id + '"' + (filter.cat === id ? ' selected' : '') + '>' + (id === 'all' ? 'All topics' : esc(cat(id).name)) + ' (' + n + ')</option>';
      }).join('') + '</select>' +
      (paused() ? '' : '<a class="fo-btn" href="#/ask">Ask a question</a>') + '</div>' +
      (q ? '<p class="fo-note fo-search-note">Searching all statuses and topics. Clear the search to use the filters.</p>' : '') +
      (ADMIN ? '<div class="fo-tools"><label class="fo-toggle"><input type="checkbox" data-role="open"' + (filter.open ? ' checked' : '') + '> Needs a MetaHub answer</label>' +
        '<label class="fo-toggle"><input type="checkbox" data-role="saved"' + (filter.saved ? ' checked' : '') + '> Saved</label>' +
        '<label class="fo-toggle"><input type="checkbox" data-role="removed"' + (filter.removed ? ' checked' : '') + '> Show removed</label></div>' : '') +
      listHtml(shown);
  }
  // closed threads go in their own section under the others (when no single status is picked)
  function listHtml(shown) {
    function card(p) {
      var answers = p.answers.filter(function (a) { return !a.removed; }).length, team = hasTeamAnswer(p);
      if (p.removed) return '<li class="fo-item is-removed"><a href="#/t/' + p.id + '"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span><h3>' + (ADMIN ? esc(p.title) : 'Removed question') + '</h3>' +
        '<p class="fo-meta">Removed by ' + esc(p.removed.by) + ' · ' + when(p.removed.at) + '</p></a></li>';
      return '<li class="fo-item is-' + status(p) + '"><a href="#/t/' + p.id + '">' + avatar(p) + '<div class="fo-item-main">' +
        '<div class="fo-item-top"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span>' + statusPill(p) +
        '<span class="fo-count-a">' + answers + (answers === 1 ? ' answer' : ' answers') + '</span>' + (p.rating ? '<span class="fo-rated" aria-label="Rated ' + p.rating.stars + ' of 5">' + ICON.star + p.rating.stars + '/5</span>' : '') + (team ? '<span class="fo-team">' + ICON.check + 'MetaHub answered</span>' : '') + '</div>' +
        '<h3>' + esc(p.title) + '</h3><p class="fo-excerpt">' + esc(p.body.slice(0, 160)) + (p.body.length > 160 ? '…' : '') + '</p>' +
        '<p class="fo-meta"><span>' + esc(who(p)) + '</span><span>Last activity ' + when(lastActivity(p)) + '</span>' + ((p.likes || []).length ? '<span>' + ICON.heart + p.likes.length + '</span>' : '') +
        (ADMIN && isSaved(p.id) ? '<span class="fo-saved">' + ICON.mark + 'Saved</span>' : '') +
        ((p.shots || []).length + (p.links || []).length ? '<span>' + ICON.link + ((p.shots || []).length + (p.links || []).length) + '</span>' : '') + '</p></div></a></li>';
    }
    var split = filter.status === 'all' || !!filter.q.trim(), rest = split ? shown.filter(function (p) { return !p.closed || p.removed; }) : shown, closed = split ? shown.filter(function (p) { return p.closed && !p.removed; }) : [];
    return '<ul class="fo-list">' + (rest.map(card).join('') || '<li class="fo-empty">No question here yet.</li>') + '</ul>' +
      (closed.length ? '<h2 class="fo-count fo-closed-head">Closed <small>' + closed.length + '</small></h2><ul class="fo-list">' + closed.map(card).join('') + '</ul>' : '');
  }

  function stars(n, act) { // n filled of 5; act: buttons the asker can press
    var h = ''; for (var i = 1; i <= 5; i++) h += act ? '<button type="button" class="fo-star' + (i <= n ? ' is-on' : '') + '" data-act="rate" data-n="' + i + '" aria-label="' + i + (i === 1 ? ' star' : ' stars') + '" aria-pressed="' + (i === n) + '">' + ICON.star + '</button>' :
      '<span class="fo-star' + (i <= n ? ' is-on' : '') + '" aria-hidden="true">' + ICON.star + '</span>';
    return h;
  }
  function ratingBox(p) {
    if (p.removed || !p.closed) return '';
    var asker = ME.name === p.author.name, r = p.rating;
    if (asker) return '<section class="fo-rate"><b>' + (r ? 'Your rating' : 'This question is closed. How well was it answered?') + '</b><span class="fo-stars" role="group" aria-label="Rate the answer">' + stars(r ? r.stars : 0, true) + '</span>' +
      (r ? '<small class="fo-note">' + r.stars + ' of 5 · you can change it</small>' : '') + '</section>';
    return r ? '<section class="fo-rate"><b>Rated by the asker</b><span class="fo-stars" aria-label="' + r.stars + ' of 5 stars">' + stars(r.stars) + '</span><small class="fo-note">' + r.stars + ' of 5</small></section>' : '';
  }
  function statusLog(p) { // who changed the status and when, oldest first
    if (!(p.log || []).length) return '';
    var L = { accepted: 'Marked an answer as accepted', unaccepted: 'Took back the accepted mark', closed: 'Closed the thread', reopened: 'Reopened the thread' };
    var last = p.log[p.log.length - 1];
    return '<details class="fo-history"><summary>' + L[last.act] + ' · ' + esc(last.by) + ' · ' + when(last.at) + '</summary><ol>' +
      p.log.map(function (e) { return '<li><small>' + when(e.at) + ' · ' + esc(e.by) + '</small>' + L[e.act] + '</li>'; }).join('') + '</ol></details>';
  }
  function threadView(id) {
    var p = post(id);
    if (!p) { location.hash = '#/'; return; }
    var decide = !p.removed && canDecide(p, ME) && !paused(), canPost = !p.removed && (!p.closed || ADMIN) && !paused(); // closed: only the MetaHub team still writes
    var q = p.removed && !ADMIN ? removedBox(p, 'question') :
      '<article class="fo-post" data-kind="post" data-id="' + p.id + '">' +
      '<div class="fo-post-top"><span class="fo-pill">' + esc(cat(p.cat).name) + '</span>' + (p.removed ? '' : statusPill(p)) +
      (isAdmin(db, ME.name) && !p.removed && !p.source && p.answers.some(function (a) { return !a.removed; }) ? '<a class="fo-save" href="admin-forum.html#/reddit" data-act="bd-share">' + ((db.board || []).some(function (x) { return x.post === p.id && x.on !== false; }) ? 'Going to Reddit' : 'Send to Reddit') + '</a>' : '') +
      (ADMIN ? '<button type="button" class="fo-save" data-act="save" aria-pressed="' + isSaved(p.id) + '">' + ICON.mark + (isSaved(p.id) ? 'Saved' : 'Save') + '</button>' : '') + actions(p) + '</div>' +
      (p.removed ? removedBox(p, 'question') : '<h1>' + esc(p.title) + '</h1>' +
        '<p class="fo-meta fo-byline">' + avatar(p) + nameOf(p) + '<span class="fo-asker">Asker</span><span>' + when(p.at) + '</span></p>' +
        '<div class="fo-body">' + text(p.body) + '</div>' + attachments(p) + '<div class="fo-foot">' + likeBtn(p) +
        (decide ? '<button type="button" class="fo-reply-btn" data-act="' + (p.closed ? 'reopen">Reopen thread' : 'close">Close thread') + '</button>' : '') + '</div>' +
        statusLog(p) + changeNote(p)) + '</article>' + ratingBox(p);
    function replyHtml(r, a) { // one level only: a reply to a reply lands in the same list
      var box = '<div class="fo-rep' + (r.author.name === p.author.name && r.author.role === p.author.role ? ' is-asker' : '') + '" data-kind="reply" data-id="' + r.id + '" data-aid="' + a.id + '">';
      if (r.removed) return box + removedBox(r, 'reply') + '</div>';
      return box + '<div class="fo-answer-top">' + avatar(r) + nameOf(r) + badges(r, p) + '<span class="fo-when">' + when(r.at) + '</span>' + actions(r) + '</div>' +
        '<div class="fo-body">' + text(r.body) + '</div>' + attachments(r) +
        '<div class="fo-foot">' + likeBtn(r) + (!canPost ? '' : '<button type="button" class="fo-reply-btn" data-act="reply-open" data-to="' + esc(r.anon && !ADMIN ? '' : r.author.name) + '">Reply</button>') + '</div>' + changeNote(r) + '</div>';
    }
    var answers = p.answers.map(function (a) {
      var thread = '<div class="fo-replies">' + (a.replies || []).map(function (r) { return replyHtml(r, a); }).join('') + '</div>';
      if (a.removed && !ADMIN) return '<div class="fo-answer" data-kind="answer" data-id="' + a.id + '">' + removedBox(a, 'answer') + thread + '</div>';
      var team = a.author.role === 'admin', asker = a.author.name === p.author.name && a.author.role === p.author.role, ok = p.accepted === a.id && !a.removed;
      return '<div class="fo-answer' + (team ? ' is-team' : '') + (asker ? ' is-asker' : '') + (ok ? ' is-accepted' : '') + '" data-kind="answer" data-id="' + a.id + '">' +
        (a.removed ? removedBox(a, 'answer') :
          (ok ? '<p class="fo-accepted">' + ICON.check + 'Accepted answer: it solved the question</p>' : '') +
          '<div class="fo-answer-top">' + avatar(a) + nameOf(a) + badges(a, p) +
          '<span class="fo-when">' + when(a.at) + '</span>' + actions(a) + '</div>' +
          '<div class="fo-body">' + text(a.body) + '</div>' + attachments(a) +
          '<div class="fo-foot">' + likeBtn(a) + (!canPost ? '' : '<button type="button" class="fo-reply-btn" data-act="reply-open">Reply</button>') +
          (decide && !p.closed && !asker ? '<button type="button" class="fo-accept" data-act="accept" aria-pressed="' + ok + '">' + ICON.check + (ok ? 'Accepted · undo' : 'Accept answer') + '</button>' : '') +
          '</div>' + changeNote(a)) +
        thread + '</div>';
    }).join('');
    var live = p.answers.filter(function (a) { return !a.removed; }).length;
    root.innerHTML = (PANEL ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' + q +
      (p.removed && !ADMIN ? '' : '<h2 class="fo-count">' + live + (live === 1 ? ' answer' : ' answers') + '</h2>' + answers +
        (p.removed ? '' : paused() ? pausedNote() : p.closed && !ADMIN ? '<p class="fo-closed-note">This thread is closed by ' + esc(p.closed.by) + '. Only the MetaHub team can still write here. Ask a new question if you still need help.</p>' :
          '<button type="button" class="fo-btn fo-jump" data-act="jump">Answer</button><form class="fo-form fo-reply" data-kind="reply"><h2>Your answer</h2>' + (ADMIN ? '<p class="fo-note">Posts as ' + esc(ME.name) + ' with the MetaHub team badge.</p>' : '') +
          '<textarea class="fo-input" rows="5" required placeholder="' + (ADMIN ? 'Answer the question; point to the classes, files or services that cover it below.' : 'Share what worked for you.') + '"></textarea>' +
          attachForm(true) + '<div class="fo-submit"><button type="submit" class="fo-btn">Post answer</button></div></form>'));
    draft = { links: [], shots: [], refs: [] };
    var reply = root.querySelector('.fo-reply'); if (reply) drawDraft(reply);
  }

  function askView() {
    var cats = db.cats.filter(function (c) { return !c.removed; });
    if (paused()) { root.innerHTML = '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' + pausedNote(); return; }
    root.innerHTML = (PANEL ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      '<form class="fo-form fo-ask" data-kind="ask"><h1>Ask a question</h1>' +
      '<p class="fo-note">Paper, DOI and full-text requests are not allowed. Questions about a paper, such as how to extract its data, are welcome.</p>' +
      '<label>Category<select class="fo-input" data-role="cat" required>' + cats.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Question<input class="fo-input" data-role="title" required maxlength="140" placeholder="One line: what do you need to know?" autocomplete="off"></label>' +
      '<div class="fo-similar" aria-live="polite"></div>' +
      '<label>Details<textarea class="fo-input" rows="7" required placeholder="What did you try, what happened, what did you expect?"></textarea></label>' +
      attachForm(true) +
      (ADMIN ? '' : '<label class="fo-toggle fo-anon-pick"><input type="checkbox" data-role="anon"> Ask anonymously <small>Other students see “Anonymous student”. The MetaHub team still sees your name.</small></label>') +
      '<div class="fo-submit"><a class="fo-btn fo-ghost" href="#/">Cancel</a><button type="submit" class="fo-btn">Post question</button></div></form>';
    draft = { links: [], shots: [], refs: [] };
    drawDraft(root.querySelector('.fo-ask'));
  }

  function catsView() { // admin: add, rename, remove, restore categories; changes stay listed
    root.innerHTML = '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      header('Categories', 'Students pick one when they ask. Removing a category hides it from new questions; its questions stay.') + adminTabs('cats') +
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
    var st = profileStats(db, name, ADMIN), team = isTeam(db, name);
    var since = st.since ? new Date(st.since + 'T12:00:00') : null;
    var days = since ? Math.max(0, Math.round((Date.now() - since) / 864e5)) : 0;
    var span = days >= 365 ? Math.floor(days / 365) + (days >= 730 ? ' years' : ' year') : days >= 60 ? Math.floor(days / 30) + ' months' : days + ' days';
    var probe = { author: { name: name, role: team ? 'admin' : 'student' } };
    root.innerHTML = (PANEL ? '<nav class="fo-crumb"><span>Admin</span><span>/</span><a href="#/">Forum</a></nav>' : '') +
      '<a class="fo-back" href="#/">' + ICON.back + 'All questions</a>' +
      '<section class="fo-profile"><div class="fo-profile-head">' + avatar(probe).replace('fo-avatar', 'fo-avatar fo-avatar-lg') +
      '<div><h1>' + esc(name) + (name === ME.name ? ' <small>(you)</small>' : '') + '</h1>' + (team ? '<span class="fo-badge">' + ICON.check + 'MetaHub team</span>' : '') +
      '<p>' + (since ? 'On MetaHub since ' + since.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + ' · ' + span : 'New on MetaHub') + '</p></div></div>' +
      (team ? '' : '<p class="fo-badges">' + (st.accepted >= 10 ? '<span class="fo-badge">10 accepted answers</span>' : '') + (st.accepted >= 1 ? '<span class="fo-badge is-soft">First accepted answer</span>' : '') +
        (paused(name) && (ADMIN || name === ME.name) ? '<span class="fo-status is-closed">Posting paused</span>' : '') + '</p>') +
      '<div class="fo-stats"><div><b>' + st.rep + '</b><span>Reputation</span></div><div><b>' + st.questions.length + '</b><span>Questions asked</span></div><div><b>' + st.answers.length + '</b><span>Answers and replies</span></div>' +
      '<div><b>' + st.accepted + '</b><span>Accepted answers</span></div><div><b>' + st.likes + '</b><span>Likes received</span></div></div>' +
      '<p class="fo-note">Reputation: 10 per accepted answer, 2 per like, 1 per question.' + (ADMIN ? '' : ' Anonymous posts never count here.') + '</p>' +
      (ADMIN && !team ? '<div class="fo-head-actions"><button type="button" class="fo-btn fo-ghost" data-act="warn-member" data-member="' + esc(name) + '">Warn</button>' +
        '<button type="button" class="fo-btn fo-ghost" data-act="' + (paused(name) ? 'resume' : 'pause') + '" data-member="' + esc(name) + '">' + (paused(name) ? 'Resume posting' : 'Pause posting') + '</button></div>' : '') +
      '</section>' + warningList(name) +
      '<h2 class="fo-count">Questions</h2><ul class="fo-plist">' + (st.questions.map(function (q) {
        return '<li><a href="#/t/' + q.id + '"><span class="fo-pill">' + esc(cat(q.cat).name) + '</span><b>' + esc(q.title) + '</b><small>' + when(q.at) + ' · ' + (q.likes || []).length + ' likes</small></a></li>';
      }).join('') || '<li class="fo-pick-none">No public questions yet.</li>') + '</ul>' +
      '<h2 class="fo-count">Answers and replies</h2><ul class="fo-plist">' + (st.answers.map(function (x) {
        return '<li><a href="#/t/' + x.post.id + '"><b>' + esc(x.item.body.slice(0, 120)) + (x.item.body.length > 120 ? '…' : '') + '</b><small>On “' + esc(x.post.title) + '” · ' + when(x.item.at) + ' · ' + (x.item.likes || []).length + ' likes</small></a></li>';
      }).join('') || '<li class="fo-pick-none">No answers yet.</li>') + '</ul>';
  }

  // warnings are private: only the warned member and the team see them
  function warningList(name) {
    if (!ADMIN && name !== ME.name) return '';
    var ws = (db.warnings || []).filter(function (w) { return w.member === name; });
    var u = db.users[name] || {}, pz = u.paused;
    if (!ws.length && !pz && !(u.history || []).length) return '';
    return '<h2 class="fo-count">Warnings and pauses <small>(only ' + (ADMIN ? 'the member and the team' : 'you and the team') + ' see this)</small></h2><ul class="fo-plist fo-warnlist">' +
      ws.map(function (w) { return '<li><div><b>Warning · ' + when(w.at) + ' · ' + esc(w.by) + '</b><small>' + esc(w.reason) + '</small><small>' + (w.ack ? 'Read on ' + when(w.ack) : 'Not read yet') + '</small></div></li>'; }).join('') +
      (u.history || []).map(function (h) { return '<li><div><b>Posting resumed · ' + when(h.at) + ' · ' + esc(h.by) + '</b>' + (h.resumed ? '<small>Paused on ' + when(h.resumed.at) + ': ' + esc(h.resumed.reason) + '</small>' : '') + '</div></li>'; }).join('') +
      (pz ? '<li><div><b>Posting paused · ' + when(pz.at) + ' · ' + esc(pz.by) + '</b><small>' + esc(pz.reason) + '</small></div></li>' : '') + '</ul>';
  }

  // admin: reports from members, with the three decisions (dismiss, remove the post, warn the author)
  function findTarget(t) {
    var p = post(t.post); if (!p) return null;
    if (t.kind === 'question') return { item: p, post: p, what: 'question' };
    var a = p.answers.find(function (x) { return x.id === (t.answer || t.id); }); if (!a) return null;
    if (t.kind === 'answer') return { item: a, post: p, what: 'answer' };
    var r = (a.replies || []).find(function (x) { return x.id === t.id; });
    return r ? { item: r, post: p, what: 'reply' } : null;
  }
  function reportsView() {
    var list = (db.reports || []).slice().sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    var open = list.filter(function (r) { return r.status === 'open'; }), done = list.filter(function (r) { return r.status !== 'open'; });
    var HOW = { dismissed: 'Dismissed', removed: 'Post removed', warned: 'Author warned', 'removed-warned': 'Post removed and author warned' };
    function card(r) {
      var t = findTarget(r.target), item = t && t.item;
      return '<li class="fo-report' + (r.status === 'open' ? '' : ' is-done') + '" data-rid="' + r.id + '"><div class="fo-report-top"><span class="fo-status is-open">' + esc(r.reason) + '</span>' +
        '<span>Reported by <a href="#/u/' + encodeURIComponent(r.by) + '">' + esc(r.by) + '</a> · ' + when(r.at) + '</span></div>' +
        (r.note ? '<p class="fo-note">“' + esc(r.note) + '”</p>' : '') +
        (item ? '<a class="fo-report-target" href="#/t/' + t.post.id + '"><small>' + (t.what === 'question' ? 'Question' : t.what === 'answer' ? 'Answer' : 'Reply') + ' by ' + esc(item.author.name) + (item.anon ? ' (anonymous to students)' : '') + ' on “' + esc(t.post.title) + '”' + (item.removed ? ' · removed' : '') + '</small>' +
          '<span>' + esc(item.body.slice(0, 240)) + (item.body.length > 240 ? '…' : '') + '</span></a>' : '<p class="fo-note">The reported post no longer exists.</p>') +
        (r.status === 'open' ? '<div class="fo-head-actions"><button type="button" class="fo-btn fo-ghost" data-act="rp-dismiss">Dismiss</button>' +
          (item && !item.removed ? '<button type="button" class="fo-btn fo-ghost" data-act="rp-remove">Remove the post</button>' : '') +
          '<button type="button" class="fo-btn fo-ghost" data-act="rp-warn">Warn ' + esc(r.author) + '</button>' +
          (item && !item.removed ? '<button type="button" class="fo-btn" data-act="rp-both">Remove and warn</button>' : '') + '</div>' :
          '<p class="fo-meta"><span>' + HOW[r.status] + ' by ' + esc(r.handled.by) + ' · ' + when(r.handled.at) + '</span></p>') + '</li>';
    }
    var blocked = (db.blocked || []).length;
    root.innerHTML = header('Reports', 'Members report posts that break the rules. Decide each one: dismiss it, remove the post, warn the author, or both.' +
        (blocked ? ' The form already stopped ' + blocked + (blocked === 1 ? ' paper request' : ' paper requests') + ' before posting.' : '')) + adminTabs('reports') +
      '<h2 class="fo-count">To review <small>' + open.length + '</small></h2><ul class="fo-reports">' + (open.map(card).join('') || '<li class="fo-empty">No report waits for a decision.</li>') + '</ul>' +
      (done.length ? '<h2 class="fo-count">Decided</h2><ul class="fo-reports">' + done.map(card).join('') + '</ul>' : '');
  }

  // admin: one row per member for the period, sortable; warn or pause from the row
  function membersView() {
    var COLS = [['name', 'Member'], ['rep', 'Reputation'], ['questions', 'Questions'], ['answers', 'Answers'], ['accepted', 'Accepted'], ['likes', 'Likes'], ['reports', 'Reports'], ['warnings', 'Warnings'], ['last', 'Last active']];
    var k = filter.sort, rows = memberRows(db).sort(function (a, b) {
      return k === 'name' ? a.name.localeCompare(b.name) : (b[k] > a[k] ? 1 : b[k] < a[k] ? -1 : a.name.localeCompare(b.name));
    });
    root.innerHTML = header('Members', 'Everyone who posted or joined, with their forum record. Admins see anonymous posts in the counts. Click a column to sort.') + adminTabs('members') +
      '<div class="fo-table-wrap"><table class="fo-table"><thead><tr>' + COLS.map(function (c) {
        return '<th scope="col"><button type="button" data-act="sort" data-id="' + c[0] + '" aria-pressed="' + (k === c[0]) + '">' + c[1] + (k === c[0] ? ' ▾' : '') + '</button></th>';
      }).join('') + '<th scope="col"><span class="fo-sr">Actions</span></th></tr></thead><tbody>' +
      rows.map(function (r) {
        var flag = r.reports + r.warnings > 0;
        return '<tr' + (r.paused ? ' class="is-paused"' : '') + '><th scope="row"><a href="#/u/' + encodeURIComponent(r.name) + '">' + esc(r.name) + '</a><small>' + (r.since ? 'since ' + new Date(r.since + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '') + '</small>' +
          (r.team ? '<span class="fo-badge">' + ICON.check + 'MetaHub team</span>' : '') + (r.paused ? '<span class="fo-status is-closed">Paused</span>' : flag ? '<span class="fo-status is-open">Watch</span>' : '') + '</th>' +
          '<td data-label="Reputation"><b>' + r.rep + '</b></td><td data-label="Questions">' + r.questions + '</td><td data-label="Answers">' + r.answers + '</td><td data-label="Accepted">' + r.accepted + '</td><td data-label="Likes">' + r.likes + '</td>' +
          '<td data-label="Reports"' + (r.reports ? ' class="is-flag"' : '') + '>' + r.reports + '</td><td data-label="Warnings"' + (r.warnings ? ' class="is-flag"' : '') + '>' + r.warnings + '</td>' +
          '<td data-label="Last active">' + (r.last ? when(r.last) : 'Never posted') + '</td>' +
          '<td><span class="fo-row-actions">' + (r.name === ME.name || !isAdmin(db, ME.name) ? '' : '<button type="button" data-act="' + (r.team ? 'team-off' : 'team-on') + '" data-member="' + esc(r.name) + '">' + (r.team ? 'Remove from team' : 'Add to team') + '</button>') +
          '<button type="button" data-act="warn-member" data-member="' + esc(r.name) + '">Warn</button>' +
          '<button type="button" data-act="' + (r.paused ? 'resume' : 'pause') + '" data-member="' + esc(r.name) + '">' + (r.paused ? 'Resume' : 'Pause') + '</button></span></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  // admin: the Reddit board
  var boardMsg = {};
  var openRow = sessionStorage.getItem('mh-open-row') || '', bdFilter = 'active', bdFilterSet = false, usersOpen = false, userErr = {}; sessionStorage.removeItem('mh-open-row');
  var STAGE = { off: 'Not sent', assign: 'To assign', posting: 'Posting', check: 'To check', verified: 'Verified' };
  function initials(n) { return n.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); }
  var rdStage = openRow ? 'selected' : 'all', showDenied = false; // 'Send to Reddit' on a thread lands in Selected
  function demoTag(it) { return /^bd-demo/.test(it.id) ? '<span class="fo-demo-tag">Demo</span>' : ''; } // seed examples only; real items get generated ids

  function boardTable() {
    var team = Object.keys(db.users).filter(function (n) { return isTeam(db, n); }), L = teamLoad(db);
    var eligible = team.filter(function (n) { return db.users[n].reddit; }), low = eligible.length ? Math.min.apply(null, eligible.map(function (n) { return L[n].todo; })) : 0;
    team.sort(function (a, b) { var ea = db.users[a].reddit ? 0 : 1, eb = db.users[b].reddit ? 0 : 1; return ea - eb || L[a].todo - L[b].todo || a.localeCompare(b); });
    var max = Math.max(1, Math.max.apply(null, team.map(function (n) { return L[n].done + L[n].todo; })));
    var sub = (db.redditSchedule || {}).sub, submit = 'https://www.reddit.com/' + (sub ? 'r/' + encodeURIComponent(sub) + '/' : '') + 'submit';
    function itemOf(p) { return (db.board || []).find(function (x) { return x.post === p.id; }); }
    var rows = db.posts.filter(function (p) { return !p.removed && !p.source; }).map(function (p) { var it = itemOf(p), d = db.boardDenied && db.boardDenied[p.id]; return { p: p, it: it, stage: d ? 'denied' : boardStage(it, db) }; });
    var by = { all: [], selected: [], assign: [], denied: [] }; rows.forEach(function (r) { by[r.stage].push(r); });
    by.all.sort(function (a, b) { return new Date(lastActivity(b.p)) - new Date(lastActivity(a.p)); });
    var STAGES = [['all', '1', 'All', 'Approve or deny'], ['selected', '2', 'Selected', 'Write the Reddit text'], ['assign', '3', 'Assign', 'Posters and links']];
    var nav = '<nav class="fo-rd-stages" aria-label="Reddit stages">' + STAGES.map(function (t) {
      return '<button type="button" data-act="rd-stage" data-id="' + t[0] + '" aria-pressed="' + (rdStage === t[0]) + '"><span class="fo-rd-n">' + t[1] + '</span><span><b>' + t[2] + ' <small>' + by[t[0]].length + '</small></b><small>' + t[3] + '</small></span></button>';
    }).join('') + '</nav>';
    function msg(it) { return it && boardMsg[it.id] ? '<p class="fo-block" role="alert">' + esc(boardMsg[it.id]) + '</p>' : ''; }
    function meta(p) { return esc(cat(p.cat).name) + ' · ' + STATUS[status(p)] + ' · ' + p.answers.filter(function (a) { return !a.removed; }).length + ' answers'; }
    var body = '';
    if (rdStage === 'all') {
      body = '<p class="fo-note">Every MetaHub question not decided yet. Approve sends it to Selected; Deny sets it aside.</p><ul class="fo-rd-cards">' + (by.all.map(function (r) {
        var ok = r.p.answers.some(function (a) { return !a.removed; });
        return '<li class="fo-rd-card" data-pid="' + r.p.id + '"><div class="fo-rd-head"><a href="#/t/' + r.p.id + '">' + esc(r.p.title) + '</a><small>' + meta(r.p) + '</small></div>' + msg(r.it) +
          '<div class="fo-rd-actions"><button type="button" class="fo-btn fo-ghost" data-act="rd-deny" data-post="' + r.p.id + '">Deny</button>' +
          (ok ? '<button type="button" class="fo-btn" data-act="rd-approve" data-post="' + r.p.id + '">Approve</button>' : '<span class="fo-note">Needs an answer first</span>') + '</div></li>';
      }).join('') || '<li class="fo-pick-none">Every question is decided.</li>') + '</ul>' +
        (by.denied.length ? '<details class="fo-rd-denied"' + (showDenied ? ' open' : '') + '><summary>Denied <small>' + by.denied.length + '</small></summary><ul class="fo-rd-cards">' + by.denied.map(function (r) {
          var d = db.boardDenied[r.p.id];
          return '<li class="fo-rd-card is-denied"><div class="fo-rd-head"><a href="#/t/' + r.p.id + '">' + esc(r.p.title) + '</a><small>Denied by ' + esc(d.by) + ' · ' + when(d.at) + '</small></div>' +
            '<div class="fo-rd-actions"><button type="button" class="fo-btn fo-ghost" data-act="rd-undeny" data-post="' + r.p.id + '">Undo</button></div></li>';
        }).join('') + '</ul></details>' : '');
    }
    if (rdStage === 'selected') {
      body = '<p class="fo-note">Rewrite each one as it should read on Reddit: no names, a specific PICO generalised, no MetaHub or class links. Approve the text to move it to Assign.</p><ul class="fo-rd-cards">' + (by.selected.map(function (r) {
        var it = r.it, p = r.p, ans = p.answers.filter(function (a) { return !a.removed; });
        return '<li class="fo-rd-card" data-bid="' + it.id + '" data-pid="' + p.id + '"><div class="fo-rd-head"><a href="#/t/' + p.id + '">' + esc(p.title) + '</a><small>' + meta(p) + '</small></div>' + msg(it) +
          '<div class="fo-rd-text"><label>Title<input class="fo-input" data-role="pub-title" value="' + esc(it.pub.title) + '"></label>' +
          '<label>Question<textarea class="fo-input" rows="3" data-role="pub-q">' + esc(it.pub.q) + '</textarea></label>' +
          (ans.length > 1 ? '<label>Answer to share<select class="fo-input" data-role="bd-ans">' + ans.map(function (a) {
            return '<option value="' + a.id + '"' + (a.id === it.answer ? ' selected' : '') + '>' + esc(a.author.name) + (a.id === p.accepted ? ' (accepted)' : '') + ': ' + esc(a.body.slice(0, 60)) + '…</option>'; }).join('') + '</select></label>' : '') +
          '<label>Answer<textarea class="fo-input" rows="4" data-role="pub-a">' + esc(it.pub.a) + '</textarea></label></div>' +
          '<div class="fo-rd-actions"><button type="button" class="fo-linkbtn" data-act="bd-unsend" data-post="' + p.id + '">Back to All</button><button type="button" class="fo-btn fo-ghost" data-act="pub-save">' + (it.pub.by ? 'Saved' : 'Save') + '</button>' +
          '<button type="button" class="fo-btn" data-act="pub-approve">Approve text</button></div></li>';
      }).join('') || '<li class="fo-pick-none">Nothing selected. Approve questions in All.</li>') + '</ul>';
    }
    if (rdStage === 'assign') {
      // each person's Reddit username is edited right on their row (no separate section)
      var load = '<aside class="fo-load"><h2>Team</h2><p class="fo-note"><i class="fo-key is-ready"></i>ready <i class="fo-key is-waiting"></i>waiting <i class="fo-key is-done"></i>posted</p><ul>' + team.map(function (n) {
        var l = L[n], r = db.users[n].reddit, bad = userErr[n] != null;
        return '<li' + (r ? '' : ' class="is-muted"') + '><div class="fo-load-top"><span class="fo-avatar" aria-hidden="true">' + esc(initials(n)) + '</span><span class="fo-load-name"><b>' + esc(n) + '</b>' +
          '<label class="fo-user-edit">u/<input class="fo-input" data-role="bd-reddit" data-member="' + esc(n) + '" value="' + esc(bad ? userErr[n] : r || '') + '" placeholder="add Reddit username" aria-label="Reddit username of ' + esc(n) + '"' + (bad ? ' aria-invalid="true"' : '') + '></label></span>' +
          (r && l.todo === low ? '<span class="fo-next">Lowest load</span>' : '') + '</div>' + (bad ? '<small class="fo-err" role="alert">Use 3 to 20 letters, numbers, _ or -</small>' : '') +
          (r ? '<span class="fo-bar" role="img" aria-label="' + l.ready + ' ready, ' + l.waiting + ' waiting, ' + l.done + ' posted"><i class="is-ready" style="width:' + (l.ready / max * 100) + '%"></i><i class="is-waiting" style="width:' + (l.waiting / max * 100) + '%"></i><i class="is-done" style="width:' + (l.done / max * 100) + '%"></i></span>' +
            '<small class="fo-load-n">' + l.ready + ' ready · ' + l.waiting + ' waiting · ' + l.done + ' posted</small>' : '<small class="fo-load-n">Add a Reddit username to assign</small>') + '</li>';
      }).join('') + '</ul></aside>';
      function part(it, k) { // one posting job: the ready text, who posts it, the link back
        var x = it[k], q = k === 'q', other = it[q ? 'a' : 'q'].who, id = 'cp-' + it.id + k, val = q ? it.pub.title + '\n\n' + it.pub.q : it.pub.a;
        var who = x.url ? '<span class="fo-rd-who">' + esc(x.who) + '</span>' : '<select class="fo-input" data-role="bd-who" data-part="' + k + '" aria-label="Who posts the ' + (q ? 'question' : 'answer') + '"><option value="">Choose who posts…</option>' + team.map(function (n) {
          var r = db.users[n].reddit, l = L[n];
          return '<option value="' + esc(n) + '"' + (x.who === n ? ' selected' : '') + (r && n !== other ? '' : ' disabled') + '>' + esc(n) + ' · ' + (r ? l.ready + ' ready, ' + l.waiting + ' waiting' + (l.todo === low ? ' · lowest load' : '') : 'no username') + '</option>';
        }).join('') + '</select>';
        var link = x.url ? '<a class="fo-bd-check" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + ICON.check + 'Posted · open it</a>' :
          !q && !it.q.url ? '<span class="fo-note">The answer link opens once the question is posted.</span>' :
          '<span class="fo-bd-link"><input type="url" class="fo-input" data-role="bd-url" data-part="' + k + '" placeholder="Paste the Reddit link of the ' + (q ? 'post' : 'reply') + '" aria-label="Reddit link"><button type="button" class="fo-btn fo-ghost" data-act="bd-link" data-part="' + k + '">Save link</button></span>' +
            '<a class="fo-bd-open" href="' + esc(q ? submit : it.q.url) + '" target="_blank" rel="noopener noreferrer">' + (q ? 'Open Reddit to post' : 'Open the question on Reddit') + '</a>';
        return '<section class="fo-rd-part' + (x.url ? ' is-done' : '') + '"><h3>' + (q ? 'Question post' : 'Answer post') + '</h3>' +
          '<div class="fo-copy"><div class="fo-copy-head"><b>' + (q ? 'Title and question' : 'Answer') + '</b><button type="button" class="fo-btn fo-ghost" data-act="copy" data-for="' + id + '">Copy</button></div><textarea class="fo-input" id="' + id + '" readonly rows="3">' + esc(val) + '</textarea></div>' +
          '<label>Who posts it' + who + '</label>' + link + '</section>';
      }
      var list = '<ul class="fo-rd-cards">' + (by.assign.sort(function (a, b) { var O = { check: 0, question: 1, answer: 2, verified: 3 }; return O[boardStatus(a.it)] - O[boardStatus(b.it)]; }).map(function (r) {
        var it = r.it, st = boardStatus(it);
        return '<li class="fo-rd-card" data-bid="' + it.id + '" data-pid="' + r.p.id + '"><div class="fo-rd-head"><a href="#/t/' + r.p.id + '">' + esc(it.pub.title) + '</a>' + demoTag(it) +
          '<span class="fo-stage is-' + (st === 'verified' ? 'verified' : st === 'check' ? 'check' : 'posting') + '">' + (st === 'verified' ? 'Done · verified' : st === 'check' ? 'Both links in · check' : 'Waiting for links') + '</span></div>' + msg(it) +
          '<div class="fo-rd-parts">' + part(it, 'q') + part(it, 'a') + '</div>' +
          '<div class="fo-rd-actions">' + (it.q.url || it.a.url ? '' : '<button type="button" class="fo-linkbtn" data-act="pub-reopen">Edit the text</button>') +
          (st === 'check' ? '<button type="button" class="fo-btn" data-act="bd-verify">Mark verified</button>' : st === 'verified' ? '<span class="fo-note">Verified by ' + esc(it.verified.by) + ' · ' + when(it.verified.at) + '</span><button type="button" class="fo-linkbtn" data-act="bd-unverify">Undo</button>' : '') + '</div></li>';
      }).join('') || '<li class="fo-pick-none">Nothing to assign. Approve a text in Selected.</li>') + '</ul>';
      body = '<div class="fo-rd-grid"><div>' + list + '</div>' + load + '</div>';
    }
    boardMsg = {};
    return nav + body;
  }

  // the Reddit team page: what is assigned to me, ready to copy, then the link back
  function redditTeamView() {
    var sub = (db.redditSchedule || {}).sub, submit = 'https://www.reddit.com/' + (sub ? 'r/' + encodeURIComponent(sub) + '/' : '') + 'submit';
    var mine = []; (db.board || []).forEach(function (it) {
      if (it.on === false || !post(it.post)) return;
      if (it.q.who === ME.name) mine.push({ it: it, part: 'q' });
      if (it.a.who === ME.name) mine.push({ it: it, part: 'a' });
    });
    function rank(m) { return m.it[m.part].url ? 2 : m.part === 'a' && !m.it.q.url ? 1 : 0; } // ready, waiting, done
    mine.sort(function (x, y) { return rank(x) - rank(y); });
    var me = db.users[ME.name] || {};
    function copyBox(label, val, id) {
      return '<div class="fo-copy"><div class="fo-copy-head"><b>' + label + '</b><button type="button" class="fo-btn fo-ghost" data-act="copy" data-for="' + id + '">Copy</button></div>' +
        '<textarea class="fo-input" id="' + id + '" readonly rows="' + Math.min(10, Math.max(2, Math.ceil(val.length / 90) + (val.match(/\n/g) || []).length)) + '">' + esc(val) + '</textarea></div>';
    }
    function card(m) {
      var it = m.it, x = it[m.part], q = m.part === 'q', done = !!x.url, waits = !q && !it.q.url, k = it.id + m.part;
      return '<li class="fo-tm-card' + (done ? ' is-done' : '') + '" data-bid="' + it.id + '"><div class="fo-report-top"><span class="fo-status ' + (done ? 'is-accepted">' + ICON.check + 'Done' : waits ? 'is-closed">Waiting' : 'is-open">To post') + '</span>' +
        '<b>' + (q ? 'Post the question' : 'Reply with the answer') + '</b><span class="fo-tm-title">“' + esc(it.pub.title) + '”</span>' + (q ? (it.a.who ? '<span class="fo-note">' + esc(it.a.who) + ' answers it</span>' : '') : '<span class="fo-note">' + esc(it.q.who || 'Someone') + ' posts the question</span>') + '</div>' +
        (boardMsg[it.id] ? '<p class="fo-block" role="alert">' + esc(boardMsg[it.id]) + '</p>' : '') +
        (done ? '<p><a class="fo-bd-check" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + ICON.check + 'Posted ' + when(x.at) + ' · check it on Reddit</a></p>' :
          waits ? '<p class="fo-note">Your answer opens once ' + esc(it.q.who || 'the question poster') + ' posts the question and pastes its link.</p>' :
          (q ? copyBox('Title', it.pub.title, 'cp-t-' + k) + copyBox('Text', it.pub.q, 'cp-q-' + k) : copyBox('Reply', it.pub.a, 'cp-a-' + k)) +
          '<p><a class="fo-btn fo-ghost" href="' + esc(q ? submit : it.q.url) + '" target="_blank" rel="noopener noreferrer">' + (q ? 'Open Reddit to post' : 'Open the question on Reddit') + '</a></p>' +
          '<div class="fo-bd-link"><input type="url" class="fo-input" data-role="bd-url" data-part="' + m.part + '" placeholder="After posting, paste the link of your ' + (q ? 'post' : 'reply') + '"><button type="button" class="fo-btn" data-act="bd-link" data-part="' + m.part + '">Mark as done</button></div>') + '</li>';
    }
    var todo = mine.filter(function (m) { return !m.it[m.part].url; }), done = mine.filter(function (m) { return m.it[m.part].url; });
    root.innerHTML = header('Reddit team', 'What you are assigned to post. Copy the text, post it from your own Reddit account, then paste the link here so it counts as done.') + adminTabs('reddit-team') +
      '<p class="fo-note">Post as you; say you are part of the MetaHub team in your Reddit profile.</p>' +
      '<label class="fo-user-edit fo-tm-user">You post as u/<input class="fo-input" data-role="bd-reddit" data-member="' + esc(ME.name) + '" value="' + esc(userErr[ME.name] != null ? userErr[ME.name] : me.reddit || '') + '" placeholder="add your Reddit username" aria-label="Your Reddit username"></label>' +
      (userErr[ME.name] != null ? '<small class="fo-err" role="alert">Use 3 to 20 letters, numbers, _ or -</small>' : '') +
      '<ul class="fo-reports">' + (todo.map(card).join('') || '<li class="fo-empty">' + (done.length ? 'All done. Nothing to post right now.' : 'Nothing is assigned to you yet.') + '</li>') + '</ul>' +
      (done.length ? '<details class="fo-tm-done"><summary>Done <small>' + done.length + '</small></summary><ul class="fo-reports">' + done.map(card).join('') + '</ul></details>' : '');
    boardMsg = {};
  }

  // admin: bring Reddit questions and replies back into the forum
  var redditMsg = '';
  function redditView() {
    var sch = db.redditSchedule || { time: '09:00', sub: '' }, queue = (db.redditQueue || []).slice().reverse();
    var pend = queue.filter(function (q) { return q.status === 'pending'; }), done = queue.filter(function (q) { return q.status !== 'pending'; });
    var open = db.posts.filter(function (p) { return !p.removed; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    if (location.hash === '#/reddit') {
      root.innerHTML = header('Reddit admin', 'Pick the questions that go to Reddit, set how they read, and give the question and the answer to two team members.') + adminTabs('reddit') + boardTable();
      return;
    }
    root.innerHTML = header('From Reddit', 'New questions and replies from the MetaHub subreddit come back here. Each waits for review; once published it shows as an anonymous post linked to its Reddit thread.') + adminTabs('from-reddit') +
      '<section class="fo-form"><h2>Daily check</h2>' +
      '<p class="fo-note">Reads the subreddit once a day through the official Reddit API, read only, and puts what is new in the review list below. It needs approved API access, so it is not connected yet. Nothing is scraped and nothing is posted to Reddit from here.</p>' +
      '<div class="fo-attach-row"><label>Subreddit <input class="fo-input" data-role="rd-sub" placeholder="r/…" value="' + esc(sch.sub || '') + '"></label>' +
      '<label>Every day at <input type="time" class="fo-input" data-role="rd-time" value="' + esc(sch.time) + '"></label><span class="fo-or">Brazil time (BRT)</span>' +
      '<span class="fo-status is-closed">Not connected</span></div></section>' +
      '<form class="fo-form" data-kind="reddit"><h2>Add by hand</h2>' +
      (redditMsg ? '<p class="fo-closed-note" role="status">' + redditMsg + '</p>' : '') +
      '<div class="fo-attach-row" role="radiogroup" aria-label="What to add"><label class="fo-toggle"><input type="radio" name="rd-kind" value="question" checked data-role="rd-kind"> A new question</label>' +
      '<label class="fo-toggle"><input type="radio" name="rd-kind" value="answer" data-role="rd-kind"> A reply to a forum question</label></div>' +
      '<label>Reddit link<input type="url" class="fo-input" data-role="rd-url" required placeholder="https://www.reddit.com/r/…/comments/…"></label>' +
      '<div data-rd="question"><label>Category<select class="fo-input" data-role="cat">' + db.cats.filter(function (c) { return !c.removed; }).map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Question<input class="fo-input" data-role="title" maxlength="140" placeholder="The question in one line"></label></div>' +
      '<div data-rd="answer" hidden><label>Forum question<select class="fo-input" data-role="rd-post">' + open.map(function (p) { return '<option value="' + p.id + '">' + esc(p.title) + '</option>'; }).join('') + '</select></label></div>' +
      '<label>Text<textarea class="fo-input" rows="4" required placeholder="Paste the post or reply."></textarea></label>' +
      '<div class="fo-submit"><button type="submit" class="fo-btn">Add to review</button></div></form>' +
      '<h2 class="fo-count">To review <small>' + pend.length + '</small></h2>' +
      '<p class="fo-note">Before publishing, remove usernames and anything that identifies a person or a specific study; generalise a specific PICO if needed.</p><ul class="fo-reports">' +
      (pend.map(function (q) {
        var p = q.kind === 'answer' && post(q.postId);
        return '<li class="fo-report" data-qid="' + q.id + '"><div class="fo-report-top"><span class="fo-status is-open">' + (q.kind === 'question' ? 'New question' : 'Reply') + '</span>' +
          '<a href="' + esc(q.url) + '" target="_blank" rel="noopener noreferrer">' + esc(q.url.replace('https://www.', '')) + '</a><span>Added by ' + esc(q.by) + ' · ' + when(q.at) + '</span></div>' +
          (p ? '<p class="fo-note">Reply to “' + esc(p.title) + '”</p>' : '') +
          (q.kind === 'question' ? '<input class="fo-input" data-role="rq-title" value="' + esc(q.title) + '" aria-label="Question">' : '') +
          '<textarea class="fo-input" rows="3" data-role="rq-body" aria-label="Text">' + esc(q.body) + '</textarea>' +
          '<div class="fo-head-actions"><button type="button" class="fo-btn fo-ghost" data-act="rq-reject">Reject</button><button type="button" class="fo-btn" data-act="rq-publish">Publish as anonymous</button></div></li>';
      }).join('') || '<li class="fo-empty">Nothing waits for review.</li>') + '</ul>' +
      (done.length ? '<h2 class="fo-count">Reviewed</h2><ul class="fo-rdlog">' + done.map(function (q) {
        var p = post(q.post);
        return '<li><b>' + (q.status === 'published' ? 'Published' : 'Rejected') + (p ? ': <a href="#/t/' + p.id + '">' + esc(p.title) + '</a>' : q.title ? ': ' + esc(q.title) : '') + '</b>' +
          '<small><a href="' + esc(q.url) + '" target="_blank" rel="noopener noreferrer">' + esc(q.url.replace('https://www.', '')) + '</a> · ' + (q.status === 'published' ? 'published' : 'rejected') + ' by ' + esc(q.handled.by) + ' · ' + when(q.handled.at) + '</small></li>';
      }).join('') + '</ul>' : '');
    redditMsg = '';
  }
  function warnDialog(member, prefill, done) {
    reasonDialog('Warn ' + esc(member), 'The member sees this message the next time they open the forum, and must confirm they read it.',
      '<label>Message to the member<textarea class="fo-input" rows="5" required data-role="reason">' + esc(prefill || '') + '</textarea></label>',
      function (f) { var w = warn(db, member, f.querySelector('[data-role=reason]').value.trim(), ME.name, done && done.report); if (done) done(w); save(); paint(); });
  }

  // draw the view the address points to (keeps the scroll position; route() also scrolls to the top)
  function paint() {
    var h = location.hash, m;
    if (PANEL && !ADMIN) { // team tools need the MetaHub team property
      root.innerHTML = header('Team tools', 'Only accounts with the MetaHub team property open this page. ' + esc(ME.name) + ' does not have it.') +
        '<p class="fo-head-actions"><a class="fo-btn" href="?as=Vanio%20Antunes' + location.hash + '">View as Vanio Antunes (admin)</a><a class="fo-btn fo-ghost" href="forum.html">Back to the forum</a></p>';
      root.insertAdjacentHTML('afterbegin', demoBar()); return;
    }
    if ((m = h.match(/^#\/t\/([\w-]+)/))) threadView(m[1]);
    else if ((m = h.match(/^#\/u\/(.+)$/))) profileView(decodeURIComponent(m[1]));
    else if (h === '#/ask') askView();
    else if (h === '#/cats' && PANEL && ADMIN) catsView();
    else if (h === '#/reports' && PANEL && ADMIN) reportsView();
    else if (h === '#/members' && PANEL && ADMIN) membersView();
    else if ((h === '#/reddit' || h === '#/from-reddit') && PANEL && ADMIN && isAdmin(db, ME.name)) redditView();
    else if ((h === '#/reddit' || h === '#/reddit-team') && PANEL && ADMIN) redditTeamView();
    else if (h === '#/board' && PANEL && ADMIN) { location.replace('#/reddit'); return; }
    else listView();
    root.insertAdjacentHTML('afterbegin', demoBar() + notices());
    // the copied site's admin menu is hidden on the forum's own team tools (operator, 2026-12-13); the forum list keeps it
    document.body.classList.toggle('fo-panel', PANEL); // phones: the forum's own section buttons replace the site's admin picker here
    document.body.classList.toggle('fo-no-rail', PANEL && /^#\/(reports|members|cats|reddit|reddit-team|from-reddit)$/.test(location.hash));
    var pf = document.querySelector('.mh-profile'), sp = pf ? pf.querySelectorAll('span') : []; // side bar account chip shows the person viewing
    if (sp.length > 2) { sp[1].textContent = ME.name.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); sp[2].textContent = ME.name; }
  }
  function route() { paint(); window.scrollTo(0, 0); }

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
    if (act === 'cat') { filter.cat = b.dataset.id; paint(); }
    else if (act === 'status') { filter.status = b.dataset.id; paint(); }
    else if (act === 'sort') { filter.sort = b.dataset.id; paint(); }
    else if (act === 'reset') {
      if (!confirm('Reset the forum to the starting example? Everything posted in this browser is deleted.')) return;
      localStorage.removeItem(KEY); localStorage.removeItem(ME_KEY); location.hash = '#/'; location.reload();
    }
    else if (act === 'ack') {
      var w = (db.warnings || []).find(function (x) { return x.id === b.closest('[data-wid]').dataset.wid; });
      if (w) { w.ack = now(); save(); paint(); }
    }
    else if (act === 'accept' && (hit = itemOf(b)) && canDecide(hit.post, ME)) { accept(hit.post, hit.item.id, ME.name); save(); paint(); }
    else if ((act === 'close' || act === 'reopen') && (hit = itemOf(b)) && canDecide(hit.post, ME)) {
      if (act === 'close' && !confirm('Close this thread? Nobody can add answers until it is reopened.')) return;
      setClosed(hit.post, act === 'close', ME.name); save(); paint();
    }
    else if (act === 'report' && (hit = itemOf(b))) {
      var tgt = { post: hit.post.id, kind: hit.what, id: hit.item.id }; if (hit.answer) tgt.answer = hit.answer.id;
      reasonDialog('Report this ' + hit.what, 'The MetaHub team reviews every report. The author is not told who reported.',
        '<label>Reason<select class="fo-input" data-role="reason">' + REASONS.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select></label>' +
        '<label>Anything the team should know? <small>(optional)</small><textarea class="fo-input" rows="3" data-role="note"></textarea></label>',
        function (f) { report(db, tgt, hit.item.author.name, f.querySelector('[data-role=reason]').value, f.querySelector('[data-role=note]').value.trim(), ME.name); save(); paint(); });
    }
    else if (/^rp-/.test(act)) {
      var rp = db.reports.find(function (x) { return x.id === b.closest('[data-rid]').dataset.rid; }), t = findTarget(rp.target);
      var same = db.reports.filter(function (x) { return x.status === 'open' && JSON.stringify(x.target) === JSON.stringify(rp.target); }); // one decision covers every report on the post
      var resolveAll = function (how, by) { same.forEach(function (x) { core.resolve(x, how, by); }); };
      var gone = function () { if (t && !t.item.removed) remove(t.item, ME.name); };
      if (act === 'rp-dismiss') { resolveAll('dismissed', ME.name); save(); paint(); }
      if (act === 'rp-remove') { if (!confirm('Remove this ' + t.what + '? It stays listed as removed by ' + ME.name + '.')) return; gone(); resolveAll('removed', ME.name); save(); paint(); }
      if (act === 'rp-warn' || act === 'rp-both') {
        var after = function () { if (act === 'rp-both') gone(); resolveAll(act === 'rp-both' ? 'removed-warned' : 'warned', ME.name); };
        after.report = rp.id;
        var on = 'your ' + (t ? t.what : 'post') + (t ? ' on “' + t.post.title + '”' : '');
        warnDialog(rp.author, (act === 'rp-both' ? 'We removed ' + on + '. It was reported as "' + rp.reason + '", which the forum rules do not allow.' :
          on.charAt(0).toUpperCase() + on.slice(1) + ' was reported as "' + rp.reason + '", which the forum rules do not allow.') +
          (rp.reason === 'Paper or DOI request' ? ' To get a paper, use an open-access copy, your library or the corresponding author.' : ''), after);
      }
    }
    else if (act === 'warn-member') warnDialog(b.dataset.member, '');
    else if (act === 'pause') {
      var who2 = b.dataset.member;
      reasonDialog('Pause posting for ' + esc(who2), who2 + ' can still read the forum but cannot ask, answer or reply until you resume posting.',
        '<label>Reason, shown to the member<textarea class="fo-input" rows="4" required data-role="reason"></textarea></label>',
        function (f) { setPaused(db, who2, true, ME.name, f.querySelector('[data-role=reason]').value.trim()); save(); paint(); });
    }
    else if (act === 'rq-publish' || act === 'rq-reject') {
      var li = b.closest('[data-qid]'), qid = li.dataset.qid;
      if (act === 'rq-reject') { if (!confirm('Reject this Reddit post? It will not appear in the forum.')) return; rejectReddit(db, qid, ME.name); save(); paint(); return; }
      var tEl = li.querySelector('[data-role=rq-title]'), fields = { title: tEl ? tEl.value.trim() : '', body: li.querySelector('[data-role=rq-body]').value.trim() };
      if ((tEl && !fields.title) || !fields.body) return;
      if (paperCheck(fields.title + '\n' + fields.body)) { alert('This text asks for a paper, DOI or full text, which the forum does not accept. Edit it or reject it.'); return; }
      var it = publishReddit(db, qid, fields, ME.name);
      if (it) { redditMsg = 'Published. <a href="#/t/' + (it.title ? it.id : post(db.redditQueue.find(function (x) { return x.id === qid; }).postId).id) + '">Open it in the forum</a>.'; save(); }
      paint();
    }
    else if (act === 'bd-share') { e.preventDefault(); var sp = post((location.hash.match(/^#\/t\/([\w-]+)/) || [])[1]); boardToggle(db, sp.id, true, ME.name); save(); sessionStorage.setItem('mh-open-row', sp.id); location.href = 'admin-forum.html#/reddit'; }
    else if (act === 'rd-stage') { rdStage = b.dataset.id; paint(); }
    else if (act === 'rd-approve' || act === 'rd-deny' || act === 'rd-undeny') {
      var rpid = b.dataset.post, re = act === 'rd-approve' ? boardToggle(db, rpid, true, ME.name) : boardDeny(db, rpid, act === 'rd-deny', ME.name);
      if (re) alert(re); else { save(); if (act === 'rd-undeny') showDenied = true; }
      paint();
    }
    else if (act === 'pub-approve' || act === 'pub-reopen') {
      var ac = b.closest('[data-bid]'), ai = db.board.find(function (x) { return x.id === ac.dataset.bid; }), ae = '';
      if (act === 'pub-approve') ae = boardPub(db, ai, { title: ac.querySelector('[data-role=pub-title]').value, q: ac.querySelector('[data-role=pub-q]').value, a: ac.querySelector('[data-role=pub-a]').value }, ME.name) || boardApproveText(db, ai, true, ME.name);
      else { ae = boardApproveText(db, ai, false, ME.name); if (!ae) rdStage = 'selected'; }
      if (ae) boardMsg[ai.id] = ae; else save();
      paint();
    }
    else if (act === 'bd-send' || act === 'bd-unsend') {
      var sp2 = b.dataset.post, se = boardToggle(db, sp2, act === 'bd-send', ME.name);
      if (!se) { save(); if (act === 'bd-send') { openRow = sp2; bdFilter = 'active'; bdFilterSet = true; } }
      paint();
    }
    else if (act === 'bd-open') { var pid = b.closest('[data-pid]').dataset.pid; openRow = openRow === pid ? '' : pid; paint(); }
    else if (act === 'bd-filter') { bdFilter = b.dataset.id; bdFilterSet = true; paint(); }
    else if (act === 'rate' && (hit = itemOf(b) || { post: post((location.hash.match(/^#\/t\/([\w-]+)/) || [])[1]) })) {
      var rp2 = hit.post, rr = rateThread(rp2, b.dataset.n, ME.name);
      if (rr) alert(rr); else { save(); paint(); }
    }
    else if (act === 'jump') { var fr = root.querySelector('.fo-reply'); fr.scrollIntoView({ behavior: 'smooth', block: 'start' }); fr.querySelector('textarea').focus({ preventScroll: true }); }
    else if (act === 'copy') {
      var ta = document.getElementById(b.dataset.for);
      var done2 = function () { var old = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = old; }, 1400); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done2, function () { ta.select(); document.execCommand('copy'); done2(); });
      else { ta.select(); document.execCommand('copy'); done2(); }
    }
    else if (act === 'pub-save') {
      var pr = b.closest('[data-bid]'), pi = db.board.find(function (x) { return x.id === pr.dataset.bid; });
      var pe = boardPub(db, pi, { title: pr.querySelector('[data-role=pub-title]').value, q: pr.querySelector('[data-role=pub-q]').value, a: pr.querySelector('[data-role=pub-a]').value }, ME.name);
      if (pe) boardMsg[pi.id] = pe; else save();
      paint();
    }
    else if (act === 'bd-verify' || act === 'bd-unverify') {
      var bv = db.board.find(function (x) { return x.id === b.closest('[data-bid]').dataset.bid; }), ev = boardVerify(db, bv, act === 'bd-verify', ME.name);
      if (ev) boardMsg[bv.id] = ev; else save(); paint();
    }
    else if (act === 'bd-link') {
      var bc = b.closest('[data-bid]'), bi = db.board.find(function (x) { return x.id === bc.dataset.bid; }), part = b.dataset.part;
      var err = boardLink(db, bi, part, bc.querySelector('[data-role=bd-url][data-part=' + part + ']').value, ME.name);
      if (err) boardMsg[bi.id] = err; else save();
      paint();
    }
    else if ((act === 'team-on' || act === 'team-off') && isAdmin(db, ME.name)) {
      var tm = b.dataset.member, on = act === 'team-on';
      if (!confirm(on ? 'Give ' + tm + ' the MetaHub team property? They will answer with the team badge and can accept, close, reopen, edit and remove posts.' : 'Remove the MetaHub team property from ' + tm + '?')) return;
      setTeam(db, tm, on, ME.name); save(); paint();
    }
    else if (act === 'resume') { setPaused(db, b.dataset.member, false, ME.name); save(); paint(); }
    else if (act === 'cats') location.hash = '#/cats';
    else if (act === 'drop') { draft[b.dataset.kind].splice(+b.dataset.i, 1); drawDraft(form); var pk = form.querySelector('[data-role=pick]'); if (pk) showPicks(pk); }
    else if (act === 'pick') {
      var ref = JSON.parse(b.dataset.ref), at = draft.refs.findIndex(function (x) { return x.id === ref.id; });
      if (at === -1) draft.refs.push(ref); else draft.refs.splice(at, 1);
      drawDraft(form); showPicks(form.querySelector('[data-role=pick]'));
    }
    else if (act === 'pick-kind') {
      pickKind = b.dataset.kind;
      [].forEach.call(b.parentNode.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      showPicks(form.querySelector('[data-role=pick]'));
    }
    else if (act === 'zoom') {
      var src = b.querySelector('img').src, d = document.createElement('dialog');
      d.className = 'fo-zoom'; d.innerHTML = '<img src="' + src + '" alt=""><button type="button" class="fo-btn">Close</button>';
      document.body.appendChild(d); d.showModal();
      d.addEventListener('click', function () { d.close(); d.remove(); });
    }
    else if (act === 'remove' && (hit = itemOf(b))) {
      if (!confirm('Remove this ' + hit.what + '? It stays listed as removed by ' + ME.name + '.')) return;
      remove(hit.item, ME.name); save(); paint();
    }
    else if (act === 'restore' && (hit = itemOf(b))) { restore(hit.item, ME.name); save(); paint(); }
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
      save(); b.setAttribute('aria-pressed', String(at === -1)); b.innerHTML = ICON.mark + (at === -1 ? 'Saved' : 'Save');
    }
    else if (act === 'cat-save' || act === 'cat-remove' || act === 'cat-restore') {
      var li = b.closest('li'), c = db.cats.find(function (x) { return x.id === li.dataset.id; });
      if (act === 'cat-save') { var name = li.querySelector('input').value.trim(); if (name) edit(c, { name: name }, ME.name); }
      if (act === 'cat-remove' && confirm('Remove the category “' + c.name + '”? Its questions stay, under the same name.')) remove(c, ME.name);
      if (act === 'cat-restore') restore(c, ME.name);
      save(); paint();
    }
  });
  root.addEventListener('change', function (e) {
    var r = e.target.dataset.role;
    if (r === 'open') { filter.open = e.target.checked; paint(); }
    if (r === 'f-status') { filter.status = e.target.value; paint(); }
    if (r === 'f-cat') { filter.cat = e.target.value; paint(); }
    if (r === 'removed') { filter.removed = e.target.checked; paint(); }
    if (r === 'saved') { filter.saved = e.target.checked; paint(); }
    if (r === 'role') { // one app, two roles: the admin role needs the admin shell (rail), so it lives on its own page; threads and profiles carry over
      var keep = /^#\/(t|u)\//.test(location.hash) ? location.hash : '#/';
      location.href = (e.target.value === 'admin' ? 'admin-forum.html' : 'forum.html') + keep;
    }
    if (r === 'service' && e.target.value) {
      var sv = SERVICES.find(function (x) { return x[1] === e.target.value; }), fm = e.target.closest('form');
      draft.refs.push(serviceRef(sv)); drawDraft(fm); showPicks(fm.querySelector('[data-role=pick]'));
    }
    if (r === 'bd-on') { boardToggle(db, e.target.dataset.post, e.target.checked, ME.name); openRow = e.target.dataset.post; if (e.target.checked) bdFilter = 'active'; save(); paint(); }
    if (r === 'bd-reddit' && (e.target.dataset.member === ME.name || isAdmin(db, ME.name))) {
      var ru = e.target.value.trim().replace(/^\/?u\//i, ''), mem = e.target.dataset.member;
      if (ru && !/^[\w-]{3,20}$/.test(ru)) userErr[mem] = ru; // keep what was typed and say why
      else { delete userErr[mem]; db.users[mem].reddit = ru; save(); }
      usersOpen = true; paint();
    }
    if (r === 'bd-who' || r === 'bd-ans') {
      var bc2 = e.target.closest('[data-bid]'), bi2 = db.board.find(function (x) { return x.id === bc2.dataset.bid; });
      if (r === 'bd-ans') { bi2.answer = e.target.value; var na = post(bi2.post).answers.find(function (a) { return a.id === bi2.answer; }); if (na) bi2.pub.a = publicText(na.body); }
      else { var er2 = boardAssign(db, bi2, e.target.dataset.part, e.target.value, ME.name); if (er2) boardMsg[bi2.id] = er2; }
      save(); paint();
    }
    if (r === 'rd-time' || r === 'rd-sub') { var sc = db.redditSchedule = db.redditSchedule || { time: '09:00' }; if (r === 'rd-time') sc.time = e.target.value || '09:00'; else sc.sub = e.target.value.trim().replace(/^\/?r\//i, ''); save(); }
    if (r === 'rd-kind') { var fk = e.target.closest('form'); [].forEach.call(fk.querySelectorAll('[data-rd]'), function (x) { x.hidden = x.dataset.rd !== e.target.value; }); }
    if (r === 'me') { setMe(e.target.value); paint(); }
    if (e.target.dataset.act === 'shot') { [].forEach.call(e.target.files, function (f) { addImage(f, e.target.closest('form')); }); e.target.value = ''; }
  });
  root.addEventListener('paste', function (e) { // screenshots straight from the clipboard
    var form = e.target.closest && e.target.closest('form'); if (!form || !draft || !form.querySelector('.fo-draft')) return;
    [].forEach.call((e.clipboardData || {}).items || [], function (it) { if (it.kind === 'file') { e.preventDefault(); addImage(it.getAsFile(), form); } });
  });
  root.addEventListener('input', function (e) {
    var r = e.target.dataset.role;
    if (r === 'q') { filter.q = e.target.value; var pos = e.target.selectionStart; paint(); var i = root.querySelector('[data-role=q]'); i.focus(); i.setSelectionRange(pos, pos); }
    if (r === 'pick') {
      showPicks(e.target);
    }
    if (r === 'title' && e.target.closest('.fo-ask')) { // similar questions already in the forum, before a repeat gets posted
      var box = root.querySelector('.fo-similar'), hits = e.target.value.trim().length > 5 && window.MetaSearch ? questionHits(e.target.value).slice(0, 3) : [];
      box.innerHTML = hits.length ? '<b>Already asked, maybe the same question:</b><ul>' + hits.map(function (h) {
        var p = post(h.doc.id); return '<li><a href="#/t/' + p.id + '" target="_blank">' + esc(p.title) + '</a> ' + statusPill(p) + '</li>';
      }).join('') + '</ul>' : '';
    }
  });
  function showPicks(input) {
    var box = input.closest('.fo-picker'), list = box.querySelector('.fo-pick-list'), q = input.value.trim(), here = (location.hash.match(/^#\/t\/([\w-]+)/) || [])[1];
    var sel = box.querySelector('[data-role=service]'), svc = pickKind === 'services';
    input.closest('.mc-search').hidden = svc; sel.hidden = !svc;
    function draw(hits) {
      list.innerHTML = hits.slice(0, 8).map(function (h) { return pickRow(h.doc.ref, h.match); }).join('') || '<li class="fo-pick-none">Nothing matches. Try another word.</li>';
    }
    if (svc) { // a plain drop-down; what is picked shows as chips below
      sel.innerHTML = '<option value="">Choose a service to point to</option>' + SERVICES.filter(function (sv) { return !draft.refs.some(function (r) { return r.id === 'svc:' + sv[1]; }); })
        .map(function (sv) { return '<option value="' + esc(sv[1]) + '">' + esc(sv[0]) + '</option>'; }).join('');
      list.innerHTML = ''; return;
    }
    if (pickKind === 'questions') { // only the questions the team saved, as ready answers to point to; typing filters by title
      var f = q.toLowerCase(), rows = db.posts.filter(function (p) { return isSaved(p.id) && !p.removed && p.id !== here && (!f || p.title.toLowerCase().indexOf(f) !== -1); });
      list.innerHTML = rows.map(function (p) { return pickRow(questionRef(p)); }).join('') ||
        '<li class="fo-pick-none">' + (f ? 'No saved question matches.' : 'No saved questions yet. The team saves a question from its page.') + '</li>';
      return;
    }
    if (!q) { list.innerHTML = draft.refs.filter(function (r) { return kindOf(r) === pickKind; }).map(function (r) { return pickRow(r); }).join(''); return; }
    loadPicker().then(function () {
      if (!pickIndex || input.value.trim() !== q) return;
      draw(pickIndex[pickKind].search(q, { limit: 8 }).filter(function (h) { return h.match >= 0.15; }));
    });
  }
  root.addEventListener('toggle', function (e) { if (e.target.classList && e.target.classList.contains('fo-load-users')) usersOpen = e.target.open; }, true);
  root.addEventListener('focusin', function (e) { if (e.target.dataset && e.target.dataset.role === 'pick' && !e.target.value) showPicks(e.target); });
  root.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, kind = f.dataset.kind, hit;
    if (/^(ask|reply|subreply|edit)$/.test(kind)) {
      if (paused()) return;
      var typed = [].map.call(f.querySelectorAll('[data-role=title], textarea'), function (x) { return x.value; }).join('\n') +
        (kind === 'ask' || kind === 'reply' ? '\n' + draft.links.join('\n') : '');
      if (paperBlock(f, typed)) return;
    }
    if (kind === 'ask') {
      var p = { id: uid('p'), cat: f.querySelector('[data-role=cat]').value, at: now(), author: { name: ME.name, role: ME.role }, anon: !!(f.querySelector('[data-role=anon]') || {}).checked,
        title: f.querySelector('[data-role=title]').value.trim(), body: f.querySelector('textarea').value.trim(), refs: draft.refs, links: draft.links, shots: draft.shots, answers: [] };
      db.posts.push(p); if (save()) location.hash = '#/t/' + p.id; else db.posts.pop();
    }
    if (kind === 'subreply') {
      var p3 = post(location.hash.match(/^#\/t\/([\w-]+)/)[1]), a3 = p3.answers.find(function (a) { return a.id === f.dataset.aid; });
      var r3 = { id: uid('r'), at: now(), author: { name: ME.name, role: ME.role }, anon: !!(p3.anon && mine(p3)), body: f.querySelector('textarea').value.trim() };
      (a3.replies = a3.replies || []).push(r3);
      if (save()) paint(); else a3.replies.pop();
    }
    if (kind === 'reply') {
      var p2 = post(location.hash.match(/^#\/t\/([\w-]+)/)[1]);
      p2.answers.push({ id: uid('a'), at: now(), author: { name: ME.name, role: ME.role }, anon: !!(p2.anon && mine(p2)), body: f.querySelector('textarea').value.trim(), refs: draft.refs, links: draft.links, shots: draft.shots });
      if (save()) paint(); else p2.answers.pop();
    }
    if (kind === 'edit' && (hit = itemOf(f))) {
      var fields = { body: f.querySelector('textarea').value.trim() };
      if (hit.what === 'question') { fields.title = f.querySelector('[data-role=title]').value.trim(); fields.cat = f.querySelector('[data-role=cat]').value; }
      edit(hit.item, fields, ME.name); save(); paint();
    }
    if (kind === 'reddit') {
      var rk = f.querySelector('[data-role=rd-kind]:checked').value, rb = f.querySelector('textarea').value.trim(), rt = f.querySelector('[data-role=title]').value.trim();
      if (rk === 'question' && !rt) { f.querySelector('[data-role=title]').focus(); return; }
      var res = importReddit(db, { kind: rk, url: f.querySelector('[data-role=rd-url]').value, cat: f.querySelector('[data-role=cat]').value, title: rt,
        body: rb, postId: f.querySelector('[data-role=rd-post]').value }, ME.name);
      redditMsg = res.error ? esc(res.error) : 'Added to the review list below.';
      if (!res.error) save();
      paint();
    }
    if (kind === 'cat-add') {
      var name = f.querySelector('input').value.trim(), id = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || uid('c');
      if (db.cats.some(function (c) { return c.id === id; })) id = uid('c');
      db.cats.push({ id: id, name: name }); save(); paint();
    }
  });
  window.addEventListener('hashchange', route);

  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (err) { saved = null; }
  fetch('assets/forum-seed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (seed) {
    db = saved || seed;
    db.users = db.users || {}; // member-since dates come from the platform; the seed carries them for the prototype
    Object.keys(seed.users || {}).forEach(function (n) { // new seed people join; saved copies from before roles existed get the admin role and team property back
      var su = seed.users[n], u = db.users[n];
      if (!u) { db.users[n] = su; return; }
      if (su.admin && u.admin === undefined) u.admin = true;
      if (su.team && u.team === undefined && !(u.history || []).some(function (h) { return 'team' in h; })) u.team = true;
    });
    (db.board || []).forEach(function (it) { // board items saved before the Reddit text existed
      var bp = db.posts.find(function (x) { return x.id === it.post; }), ba = bp && bp.answers.find(function (x) { return x.id === it.answer; });
      if (!it.pub && bp) it.pub = { title: bp.title, q: publicText(bp.body), a: ba ? publicText(ba.body) : '' };
      if (!it.textOk && (it.q.who || it.a.who || it.q.url || it.a.url)) it.textOk = { at: it.at, by: 'before stages' }; // already past the text step
    });
    if ((db.redditDemo || 0) < 2) { // example usernames and Reddit jobs, also for browsers with older saved data
      Object.keys(seed.users || {}).forEach(function (n) { if (seed.users[n].reddit && db.users[n] && !db.users[n].reddit) db.users[n].reddit = seed.users[n].reddit; });
      (seed.board || []).forEach(function (it) { if (!(db.board || []).some(function (x) { return x.post === it.post; }) && post(it.post)) (db.board = db.board || []).push(JSON.parse(JSON.stringify(it))); });
      db.redditDemo = 2;
    }
    setMe(new URLSearchParams(location.search).get('as') || ME.name); save(); route(); // ?as=Name opens the page as that person (prototype only)
  });
})();
