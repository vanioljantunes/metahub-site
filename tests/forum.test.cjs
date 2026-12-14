// node tests/forum.test.cjs : forum store rules (edit history, removal, anonymity, team answer, safe links)
const assert = require('assert');
const F = require('../app/assets/forum.js');
const seed = require('../app/assets/forum-seed.json');

// an edit keeps the earlier text and who changed it; a no-op edit records nothing
const a = { body: 'old', title: 'T', author: { name: 'Lucas', role: 'student' } };
assert.strictEqual(F.edit(a, { body: 'new', title: 'T' }, 'MetaHub Team'), true);
assert.strictEqual(a.body, 'new');
assert.deepStrictEqual([a.history.length, a.history[0].body, a.history[0].by, 'title' in a.history[0]], [1, 'old', 'MetaHub Team', false]);
assert.strictEqual(F.edit(a, { body: 'new' }, 'MetaHub Team'), false);
assert.strictEqual(a.history.length, 1);

// removal keeps the item (shown as removed) and a restore is logged
F.remove(a, 'MetaHub Team');
assert.strictEqual(a.removed.by, 'MetaHub Team');
F.restore(a, 'MetaHub Team');
assert.ok(!a.removed && a.history[1].restored.by === 'MetaHub Team');

// anonymous: students never see the name, admins do
const anon = seed.posts.find(p => p.anon);
assert.strictEqual(F.authorLabel(anon, false), 'Anonymous student');
assert.ok(F.authorLabel(anon, true).startsWith(anon.author.name));

// "answered" means a MetaHub answer that is not removed
const p = JSON.parse(JSON.stringify(seed.posts.find(x => x.id === 'p1')));
assert.strictEqual(F.hasTeamAnswer(p), true);
F.remove(p.answers[0], 'MetaHub Team');
assert.strictEqual(F.hasTeamAnswer(p), false);

// only http(s) links get through
assert.strictEqual(F.safeUrl('javascript:alert(1)'), '');
assert.strictEqual(F.safeUrl(' https://x.org/a '), 'https://x.org/a');

// seed refs point at lessons and files that exist
const vids = new Set(require('../app/assets/videos.json').map(v => v.id));
const files = new Set(require('../app/assets/files.json').map(f => f.id));
seed.posts.flatMap(x => x.answers).flatMap(x => x.refs || []).forEach(r => assert.ok(r.type === 'lesson' ? vids.has(r.id) : files.has(r.id), 'missing ' + r.title));
console.log('forum store: all checks pass');

// likes: one per person, none on your own post; profiles never count anonymous posts in public
const x = { author: { name: 'Lucas' } };
assert.strictEqual(F.toggleLike(x, 'Lucas'), false);
assert.strictEqual(F.toggleLike(x, 'Ana'), true);
assert.strictEqual(F.toggleLike(x, 'Ana'), false);
assert.deepStrictEqual(x.likes, []);
const data = JSON.parse(JSON.stringify(seed));
const lucas = F.profileStats(data, 'Lucas Ferreira', false);
assert.deepStrictEqual([lucas.questions.length, lucas.answers.length, lucas.likes, lucas.since], [3, 1, 3, '2025-03-14']);
const mariana = F.profileStats(data, 'Mariana Costa', false); // her only question is anonymous
assert.strictEqual(mariana.questions.length, 0);
assert.strictEqual(F.profileStats(data, 'Mariana Costa', true).questions.length, 2);
const team = F.profileStats(data, 'Vanio Antunes', false);
assert.ok(team.answers.length === 5 && team.likes >= 10, 'team stats ' + JSON.stringify([team.answers.length, team.likes]));
console.log('forum likes and profiles: all checks pass');

// status: only open and closed; a MetaHub team answer closes the thread; only the asker or the team decides
const s = JSON.parse(JSON.stringify(seed));
const P = id => s.posts.find(x => x.id === id);
assert.deepStrictEqual(['p1', 'p2', 'p5'].map(id => F.status(P(id))), ['closed', 'closed', 'open'], 'seed: MetaHub-answered threads are closed');
delete P('p1').closed; delete P('p3').closed; delete P('p2').closed;
const lucasMe = { name: 'Lucas Ferreira', role: 'student' }, anaMe = { name: 'Ana Souza', role: 'student' };
assert.ok(F.canDecide(P('p1'), lucasMe) && !F.canDecide(P('p1'), anaMe) && F.canDecide(P('p1'), { name: 'Vanio Antunes', role: 'admin' }));
F.autoClose(P('p1'), 'Vanio Antunes');
assert.strictEqual(F.status(P('p1')), 'closed', 'a MetaHub answer closes the thread');
P('p3').answers = [];
F.autoClose(P('p3'), 'Vanio Antunes');
assert.strictEqual(F.status(P('p3')), 'open', 'no MetaHub answer: stays open');
P('p3').answers.push({ id: 'ax', at: 'x', author: { name: 'Ana Souza', role: 'student' }, body: 'b' });
F.autoClose(P('p3'), 'Ana Souza');
assert.strictEqual(F.status(P('p3')), 'open', 'a member answer does not close it');
F.setClosed(P('p2'), true, 'MetaHub Team');
assert.strictEqual(F.status(P('p2')), 'closed');
F.setClosed(P('p2'), false, 'MetaHub Team');
assert.strictEqual(F.status(P('p2')), 'open', 'the team can reopen');
assert.deepStrictEqual(P('p2').log.map(e => e.act).slice(-2), ['closed', 'reopened']);

// paper requests are stopped; questions about a paper are not
['Can someone send me the PDF of this paper?', 'see 10.1016/j.jclinepi.2020.01.005', 'https://www.sciencedirect.com/x', 'alguém tem o artigo completo?', 'need the full text']
  .forEach(t => assert.ok(F.paperCheck(t), 'should block: ' + t));
['How do I extract the hazard ratio from a Kaplan-Meier curve?', 'Is a funnel plot fine with 6 studies?', 'Which tool for single-arm trials?']
  .forEach(t => assert.ok(!F.paperCheck(t), 'should pass: ' + t));

// reports: one per person per post; warnings and pauses land in the member list
const t = { post: 'p3', kind: 'question', id: 'p3' };
assert.ok(F.report(s, t, 'Júlia Ribeiro', 'Spam or advertising', '', 'Ana Souza'));
assert.strictEqual(F.report(s, t, 'Júlia Ribeiro', 'Other', '', 'Ana Souza'), null);
F.resolve(s.reports.find(r => r.id === 'rp-seed1'), 'dismissed', 'MetaHub Team');
F.warn(s, 'Júlia Ribeiro', 'No paper requests, please.', 'MetaHub Team');
F.setPaused(s, 'Júlia Ribeiro', true, 'MetaHub Team', 'Third paper request');
let julia = F.memberRows(s).find(r => r.name === 'Júlia Ribeiro');
assert.deepStrictEqual([julia.reports, julia.warnings, julia.paused], [1, 1, true], 'dismissed reports do not count');
F.setPaused(s, 'Júlia Ribeiro', false, 'MetaHub Team');
julia = F.memberRows(s).find(r => r.name === 'Júlia Ribeiro');
assert.ok(!julia.paused && s.users['Júlia Ribeiro'].history[0].resumed.reason === 'Third paper request');
assert.ok(F.memberRows(s).find(r => r.name === 'Vanio Antunes').team, 'team members are people with the property');
assert.ok(!s.users['MetaHub Team'], 'no shared team account');
assert.ok(F.setTeam(s, 'Pedro Almeida', true, 'Vanio Antunes') && F.isTeam(s, 'Pedro Almeida'));
assert.strictEqual(F.setTeam(s, 'Pedro Almeida', true, 'Vanio Antunes'), false, 'granting twice changes nothing');
F.setTeam(s, 'Pedro Almeida', false, 'Vanio Antunes');
assert.ok(!F.isTeam(s, 'Pedro Almeida') && s.users['Pedro Almeida'].history.length === 2);

// reputation: accepted 10, like 2, question 1; the seed's accepted answer belongs to the team
const lucas2 = F.profileStats(JSON.parse(JSON.stringify(seed)), 'Lucas Ferreira', false);
assert.strictEqual(lucas2.rep, lucas2.accepted * 10 + lucas2.likes * 2 + lucas2.questions.length);
assert.strictEqual(F.profileStats(JSON.parse(JSON.stringify(seed)), 'Vanio Antunes', false).accepted, 1);
// closing a thread keeps the accepted credit
const s2 = JSON.parse(JSON.stringify(seed));
F.setClosed(s2.posts.find(x => x.id === 'p1'), true, 'Lucas Ferreira');
assert.strictEqual(F.profileStats(s2, 'Vanio Antunes', false).accepted, 1);
console.log('forum status, paper block, moderation, members: all checks pass');

// From Reddit: a team checkbox on the ask form flags the question; on the board its question part is already on Reddit
const r1 = JSON.parse(JSON.stringify(seed));
r1.board = [];
assert.strictEqual(F.redditUrl('https://old.reddit.com/r/metaanalysis/comments/abc123/how_to_pool/?utm=x'), 'https://www.reddit.com/r/metaanalysis/comments/abc123/how_to_pool');
assert.strictEqual(F.redditUrl('https://evil.com/r/x/comments/1'), '');
const fr = r1.posts.find(x => x.id === 'p1'); fr.fromReddit = { url: 'https://www.reddit.com/r/metaanalysis/comments/abc123/x', by: 'Larissa' };
const frIt = F.boardAdd(r1, 'p1', 'Vanio Antunes');
assert.ok(frIt.q.from && frIt.q.url === fr.fromReddit.url && !frIt.q.who, 'the question is already on Reddit: nobody posts it');
frIt.textOk = { at: 'x', by: 'Vanio Antunes' };
assert.strictEqual(F.boardStatus(frIt), 'answer', 'only the answer is left to post');
const fr2 = r1.posts.find(x => x.id === 'p2'); fr2.fromReddit = { url: '', by: 'Larissa' };
const frIt2 = F.boardAdd(r1, 'p2', 'Vanio Antunes'); frIt2.textOk = { at: 'x', by: 'Vanio Antunes' };
assert.strictEqual(F.boardStatus(frIt2), 'question', 'no link yet: the admin pastes the thread link');
assert.strictEqual(F.boardLink(r1, frIt2, 'q', 'https://www.reddit.com/r/metaanalysis/comments/zz9/y', 'Vanio Antunes'), '');
const op = JSON.parse(JSON.stringify(seed)); op.board = [];
assert.ok(/closed/.test(F.boardToggle(op, 'p5', true, 'Vanio Antunes')), 'open questions never go to Reddit');
assert.strictEqual(F.boardToggle(op, 'p1', true, 'Vanio Antunes'), '');
console.log('forum from Reddit flag: all checks pass');

// Reddit board: the admin sends, assigns two different people with Reddit usernames, and verifies; each assignee pastes their own link
const b1 = JSON.parse(JSON.stringify(seed));
b1.board = []; b1.boardDenied = {}; Object.keys(b1.users).forEach(n => { b1.users[n].reddit = ''; }); // logic checks start from an empty board
assert.ok(F.isAdmin(b1, 'Vanio Antunes') && !F.isAdmin(b1, 'Larissa') && F.isTeam(b1, 'Gabriel Mendes'));
assert.ok(/admin/.test(F.boardToggle(b1, 'p1', true, 'Larissa')), 'only the admin sends to Reddit');
assert.strictEqual(F.boardToggle(b1, 'p1', true, 'Vanio Antunes'), '');
const it = b1.board[0];
assert.ok(it.answer === 'a1' && F.boardStatus(it) === 'text' && F.boardStage(it, b1) === 'selected', 'accepted answer preselected; text first');
assert.ok(/admin/.test(F.boardApproveText(b1, it, true, 'Larissa')));
assert.strictEqual(F.boardApproveText(b1, it, true, 'Vanio Antunes'), '');
assert.ok(F.boardStatus(it) === 'question' && F.boardStage(it, b1) === 'assign');
assert.ok(/admin/.test(F.boardAssign(b1, it, 'q', 'Larissa', 'Larissa')), 'only the admin assigns');
assert.ok(/no Reddit username/.test(F.boardAssign(b1, it, 'q', 'Larissa', 'Vanio Antunes')));
b1.users['Larissa'].reddit = 'larissa_mh'; b1.users['Gabriel Mendes'].reddit = 'gabriel_mh';
assert.ok(/team/.test(F.boardAssign(b1, it, 'q', 'Lucas Ferreira', 'Vanio Antunes')), 'members outside the team cannot be assigned');
assert.strictEqual(F.boardAssign(b1, it, 'q', 'Larissa', 'Vanio Antunes'), '');
assert.ok(/two different people/.test(F.boardAssign(b1, it, 'a', 'Larissa', 'Vanio Antunes')));
assert.strictEqual(F.boardAssign(b1, it, 'a', 'Gabriel Mendes', 'Vanio Antunes'), '');
assert.ok(/assigned/.test(F.boardLink(b1, it, 'q', 'https://www.reddit.com/r/x/comments/abc/q', 'Gabriel Mendes')), 'only the assignee pastes');
assert.ok(/not on Reddit yet/.test(F.boardReplied(b1, it, true, 'Gabriel Mendes')), 'no reply before the question link');
assert.ok(/Only the question/.test(F.boardLink(b1, it, 'a', 'https://www.reddit.com/r/x/comments/1/y/2', 'Gabriel Mendes')), 'one link only');
assert.ok(F.boardLink(b1, it, 'q', 'https://example.com', 'Larissa'));
assert.strictEqual(F.boardLink(b1, it, 'q', 'https://www.reddit.com/r/x/comments/abc/q', 'Larissa'), '');
assert.ok(/ticked/.test(F.boardVerify(b1, it, true, 'Vanio Antunes')));
assert.ok(/assigned/.test(F.boardReplied(b1, it, true, 'Larissa')), 'only the reply person ticks Replied');
assert.strictEqual(F.boardReplied(b1, it, true, 'Gabriel Mendes'), '');
assert.ok(!it.a.url, 'no second link');
assert.strictEqual(F.boardStatus(it), 'check');
assert.ok(/admin/.test(F.boardVerify(b1, it, true, 'Larissa')));
assert.strictEqual(F.boardVerify(b1, it, true, 'Vanio Antunes'), '');
assert.strictEqual(F.boardStatus(it), 'verified');
assert.ok(/no longer change/.test(F.boardApproveText(b1, it, false, 'Vanio Antunes')), 'posted text is locked');
F.boardToggle(b1, 'p1', false, 'Vanio Antunes');
assert.strictEqual(F.boardStatus(it), 'off');
// deny sets a question aside; undo brings it back to All; approving again clears the denial
assert.ok(/admin/.test(F.boardDeny(b1, 'p2', true, 'Larissa')));
F.boardDeny(b1, 'p2', true, 'Vanio Antunes');
assert.ok(b1.boardDenied.p2 && F.boardStage(undefined, b1) === 'all');
F.boardDeny(b1, 'p2', false, 'Vanio Antunes');
assert.ok(!b1.boardDenied.p2);
F.boardDeny(b1, 'p2', true, 'Vanio Antunes'); F.boardToggle(b1, 'p2', true, 'Vanio Antunes');
assert.ok(!b1.boardDenied.p2 && F.boardStage(b1.board.find(x => x.post === 'p2'), b1) === 'selected');
console.log('forum reddit board: all checks pass');

// last activity: newest of question, answers, replies and status changes
const la = JSON.parse(JSON.stringify(seed)).posts.find(x => x.id === 'p1');
const newest = [la.at].concat(la.answers.map(a => a.at), la.answers.flatMap(a => (a.replies || []).map(r => r.at)), (la.log || []).map(e => e.at)).sort().pop();
assert.strictEqual(F.lastActivity(la), newest);
console.log('forum last activity: all checks pass');

// Reddit text: starts from the thread, never carries MetaHub links, only the admin edits it
const pb = JSON.parse(JSON.stringify(seed));
pb.board = []; pb.boardDenied = {}; Object.keys(pb.users).forEach(n => { pb.users[n].reddit = ''; }); // logic checks start from an empty board
pb.posts[0].answers[0].body += ' See https://metahub.metaanalysisacademy.com/lesson/123 for the class.';
F.boardToggle(pb, pb.posts[0].id, true, 'Vanio Antunes');
const pit = pb.board[0];
assert.ok(pit.pub.title === pb.posts[0].title && !/metaanalysisacademy/.test(pit.pub.a), 'MetaHub links left out');
assert.ok(/admin/.test(F.boardPub(pb, pit, { title: 't', q: 'q', a: 'a' }, 'Larissa')));
assert.ok(/DOI/.test(F.boardPub(pb, pit, { title: 't', q: 'see 10.1000/xyz123', a: 'a' }, 'Vanio Antunes')));
assert.strictEqual(F.boardPub(pb, pit, { title: 'Random or fixed effects with few trials?', q: 'A review with 4 trials, I2 = 0.', a: 'Keep random effects.' }, 'Vanio Antunes'), '');
assert.strictEqual(pit.pub.q, 'A review with 4 trials, I2 = 0.');
console.log('forum reddit text: all checks pass');

// team load and next up: fewest parts to post first, needs a Reddit username, never the other part's person
const tl = JSON.parse(JSON.stringify(seed));
tl.board = []; tl.boardDenied = {}; Object.keys(tl.users).forEach(n => { tl.users[n].reddit = ''; }); // logic checks start from an empty board
['Larissa', 'Gabriel Mendes', 'Rafael'].forEach(n => { tl.users[n].reddit = n.split(' ')[0].toLowerCase() + '_mh'; });
F.boardToggle(tl, 'p1', true, 'Vanio Antunes');
const t1 = tl.board[0];
F.boardApproveText(tl, t1, true, 'Vanio Antunes');
assert.strictEqual(F.boardStage(t1, tl), 'assign');
assert.strictEqual(F.nextUp(tl), 'Gabriel Mendes', 'all at zero: alphabetical among people with usernames');
F.boardAssign(tl, t1, 'q', 'Gabriel Mendes', 'Vanio Antunes');
assert.strictEqual(F.nextUp(tl), 'Larissa');
assert.strictEqual(F.nextUp(tl, 'Larissa'), 'Rafael', 'skips the person doing the other part');
F.boardAssign(tl, t1, 'a', 'Larissa', 'Vanio Antunes');
assert.strictEqual(F.boardStatus(t1), 'question');
assert.deepStrictEqual(F.teamLoad(tl)['Larissa'], { done: 0, ready: 0, waiting: 1, todo: 1 }, 'a reply waits for its question');
F.boardLink(tl, t1, 'q', 'https://www.reddit.com/r/x/comments/abc/q', 'Gabriel Mendes');
assert.deepStrictEqual(F.teamLoad(tl)['Gabriel Mendes'], { done: 1, ready: 0, waiting: 0, todo: 0 });
assert.deepStrictEqual(F.teamLoad(tl)['Larissa'], { done: 0, ready: 1, waiting: 0, todo: 1 }, 'her reply is ready once the question is posted');
console.log('forum team load: all checks pass');

// rating: only the asker, only once closed, 1 to 5
const rt = JSON.parse(JSON.stringify(seed)).posts.find(x => x.id === 'p1'); delete rt.closed; // start open
assert.ok(/closed/.test(F.rateThread(rt, 5, 'Lucas Ferreira')));
F.setClosed(rt, true, 'Vanio Antunes');
assert.ok(/asked/.test(F.rateThread(rt, 5, 'Ana Souza')));
assert.ok(/1 to 5/.test(F.rateThread(rt, 9, 'Lucas Ferreira')));
assert.strictEqual(F.rateThread(rt, 4, 'Lucas Ferreira'), '');
assert.strictEqual(rt.rating.stars, 4);
console.log('forum rating: all checks pass');
