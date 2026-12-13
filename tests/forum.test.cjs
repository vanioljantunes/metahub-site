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
assert.deepStrictEqual([lucas.questions.length, lucas.answers.length, lucas.likes, lucas.since], [1, 1, 2, '2025-03-14']);
const mariana = F.profileStats(data, 'Mariana Costa', false); // her only question is anonymous
assert.strictEqual(mariana.questions.length, 0);
assert.strictEqual(F.profileStats(data, 'Mariana Costa', true).questions.length, 1);
const team = F.profileStats(data, 'MetaHub Team', false);
assert.ok(team.answers.length === 4 && team.likes >= 10, 'team stats ' + JSON.stringify([team.answers.length, team.likes]));
console.log('forum likes and profiles: all checks pass');
