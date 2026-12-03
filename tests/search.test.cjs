// node tests/search.test.cjs : accuracy (expected lesson in top 1 / top 3) and latency
const assert = require('assert');
const S = require('../app/assets/search-engine.js');
const L = require('../app/assets/lessons.json'); // MetaRank EN lessons
const t0 = performance.now(); const idx = S.build(L); const buildMs = performance.now() - t0;
const cases = [ // [query, acceptable top-1 nums]
  ['subgroup', ['1.4.4', '2.1.3', '2.2.4']], ['subgrupo', ['2.1.3', '1.4.4', '2.2.4']], ['egger', ['2.2.5', '2.3.3']],
  ['fixed vs random', ['1.3.1']], ['median to mean', ['1.3.2']], ['sucra', ['3.5.8', '3.5.9']],
  ['forrest plot', ['1.2.5', '1.2.6', '2.2.4', '3.5.10']], ['network plot', ['3.5.5']], ['missing sd', ['3.3.1']],
  ['crossover', ['3.3.2']], ['install r', ['1.2.1']], ['hazard ratio prognostic', ['4.3.1', '4.3.2', '4.3.4']],
  ['dose response spline', ['4.1.4']], ['publication bias', ['2.3.2', '2.2.5', '2.4.4']], ['rebuttal', ['2.4.7']],
  ['poster', ['2.4.8', '2.4.9']], ['leave one out', ['1.2.7', '1.3.4']], ['1.3.2', ['1.3.2']], ['sroc', ['2.5.4']],
  ['bivariate', ['2.5.3']], ['grade', ['3.2.2', '3.4.3']], ['heatmap', ['3.2.3']],
  ['single arm proportions code', ['2.2.1']], ['diagnostic code', ['2.5.5', '2.5.6']],
  ['metaregression', ['3.1.1', '3.2.1']], ['write discussion', ['2.4.1']], ['conclusao', ['2.4.5']],
  ['small study effects', ['2.3.2']], ['binary forest plot', ['1.2.5']], ['bayesian', ['3.5.2']],
];
let top1 = 0, top3 = 0; const miss = [];
for (const [q, want] of cases) {
  const r = idx.search(q, { limit: 3 }).map(x => x.doc.num);
  if (want.includes(r[0])) top1++; else miss.push('(top1) ' + q + ' -> ' + r.join(','));
  if (r.some(n => want.includes(n))) top3++; else miss.push('(top3) ' + q + ' -> ' + r.join(','));
}
const t1 = performance.now(); let n = 0;
for (let k = 0; k < 50; k++) for (const [q] of cases) { idx.search(q + (k ? '' : ''), { all: true }); n++; }
const qMs = (performance.now() - t1) / n;
console.log(`top1 ${top1}/${cases.length}  top3 ${top3}/${cases.length}  build ${buildMs.toFixed(1)} ms  query ${qMs.toFixed(3)} ms`);
if (miss.length) console.log('misses:\n  ' + miss.join('\n  '));
const m = idx.search('subgroup', { all: true });
assert(m.every((x, i) => i === 0 || x.score <= m[i - 1].score), 'sorted');
assert(m[0].match > 0.9 && m[0].match <= 1, 'match in range');
assert(top3 === cases.length, 'every case in top 3');

// all-videos catalog (Courses page): one index per language, tags in that language only
const V = require('../app/assets/videos.json');
assert(!V.some(v => v.lang === 'en' && v.tags.some(t => /[ãõçáéíóúâêô]/.test(t))), 'no Portuguese tags on English videos');
const ix = { en: S.build(V.filter(v => v.lang === 'en')), pt: S.build(V.filter(v => v.lang === 'pt')) };
const vcases = [ // [lang, query, title fragment expected in top 3]
  ['pt', 'análise de subgrupo', 'subgrupo'], ['pt', 'viés de publicação', 'viés'], ['pt', 'mediana para média', 'median'],
  ['pt', 'forest plot', 'forest plot'], ['pt', 'extração de dados', 'xtração de dados'], ['en', 'publication bias', 'publication bias'],
  ['en', 'median to mean', 'median to mean'], ['en', 'data extraction', 'Data Extraction'],
];
for (const [l, q, frag] of vcases) {
  const top = ix[l].search(q, { limit: 3 }).map(h => h.doc.title);
  assert(top.some(t => t.toLowerCase().includes(frag.toLowerCase())), `${l} "${q}" -> ${top.join(' | ')}`);
}
console.log(`videos: ${V.length}, ${vcases.length}/${vcases.length} language cases in top 3`);

// intent: "how to do X" puts a hands-on class first, "what is X" never leads with a writing class
for (const [l, q] of [['en', 'how to do a subgroup'], ['pt', 'como fazer análise de subgrupo'], ['en', 'how to run a funnel plot']])
  assert.strictEqual(ix[l].search(q, { limit: 1 })[0].doc.kind, 'practice', q);
assert.notStrictEqual(ix.en.search('what is publication bias', { limit: 1 })[0].doc.kind, 'writing');
assert(ix.en.search('how to do a subgroup', { limit: 1 })[0].doc.title.startsWith('2.2.4'), 'how to do a subgroup -> 2.2.4');
console.log('intent cases ok');
