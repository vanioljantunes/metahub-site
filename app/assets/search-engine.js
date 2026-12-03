// MetaSearch: ranks lessons for a free-text query and returns the closest ones
// with a match probability. Built once per page; each query touches only the
// postings of its own terms, so cost grows with the query, not the catalogue.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MetaSearch = factory();
})(this, function () {
  var FIELD_W = { title: 3, tags: 2.4, domain: 0.5, rank: 0.3 };
  var STOP = new Set(('a an and are as at be by do for from how i in is it of on or the to what when which why with ' +
    'your you vs this that its into can does should ' +
    'o os as um uma de da do das dos e em no na nos nas para por com como que qual quais se ao aos').split(' '));

  function fold(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function stem(t) { // light EN/PT plural and suffix folding: plots->plot, analyses->analys, transformacoes->transformaca
    if (t.length > 4 && /(ies)$/.test(t)) return t.slice(0, -3) + 'y';
    if (t.length > 5 && /(coes|soes)$/.test(t)) return t.slice(0, -3) + 'ao';
    if (t.length > 4 && /(sses|ches|shes|xes)$/.test(t)) return t.slice(0, -2);
    if (t.length > 3 && /[^s]s$/.test(t)) t = t.slice(0, -1);
    if (t.length > 5 && /(ing|ed)$/.test(t)) t = t.replace(/(ing|ed)$/, ''); // writing, imported -> writ, import
    if (t.length > 4 && /e$/.test(t)) t = t.slice(0, -1);                    // write -> writ
    return t;
  }
  function tokens(s) {
    return fold(s).replace(/(\d)\.(?=\d)/g, '$1\u0001').split(/[^a-z0-9\u0001]+/)
      .map(function (t) { return t.replace(/\u0001/g, '.'); })
      .filter(function (t) { return t && !STOP.has(t); }).map(stem)
      .concat((fold(s).match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || []).map(function (w) { return stem(w.replace(/-/g, '')); }));
  }
  // bounded Levenshtein: returns > max as soon as the band is exceeded
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }

  function build(docs) {
    var post = new Map(); // term -> Map(docIndex -> best field weight)
    var phrases = [];     // per doc: folded title + tag strings, for phrase bonus
    docs.forEach(function (d, i) {
      var fields = { title: d.title, tags: (d.tags || []).join(' | '), domain: d.domain || '', rank: d.rank || '' };
      Object.keys(fields).forEach(function (f) {
        tokens(fields[f]).forEach(function (t) {
          var m = post.get(t); if (!m) post.set(t, m = new Map());
          m.set(i, Math.max(m.get(i) || 0, FIELD_W[f]));
        });
      });
      phrases[i] = [fold(d.title)].concat((d.tags || []).map(fold));
    });
    var N = docs.length, idf = new Map(), vocab = [];
    post.forEach(function (m, t) { idf.set(t, Math.log(1 + N / m.size)); vocab.push(t); });
    var byNum = new Map();
    docs.forEach(function (d, i) { if (d.num) { var a = byNum.get(d.num) || []; a.push(i); byNum.set(d.num, a); } });
    var fuzzyCache = new Map();

    // query term -> [[vocabTerm, quality]]; exact 1, prefix .85, one typo .7, two typos .5
    function expand(q) {
      if (fuzzyCache.has(q)) return fuzzyCache.get(q);
      var out = [];
      if (post.has(q)) out.push([q, 1]);
      if (q.length >= 3) for (var k = 0; k < vocab.length; k++) {
        var v = vocab[k]; if (v === q) continue;
        if (v.length > q.length && v.lastIndexOf(q, 0) === 0) { out.push([v, 0.85]); continue; }
        if (q.length >= 4 && !/\d/.test(q)) {
          var max = q.length >= 8 ? 2 : 1, d = lev(q, v, max);
          if (d <= max) out.push([v, d === 1 ? 0.7 : 0.5]);
        }
      }
      fuzzyCache.set(q, out);
      return out;
    }

    function search(query, opt) {
      opt = opt || {};
      var limit = opt.limit || 3, temp = opt.temperature || 1.6;
      var raw = fold(query).trim();
      if (!raw) return [];
      var num = raw.match(/^(\d+\.\d+(?:\.\d+)?)\.?$/);
      if (num) { // a lesson or domain number: exact, then by prefix
        var hit = [];
        docs.forEach(function (d, i) { if (d.num === num[1] || (d.num || '').indexOf(num[1] + '.') === 0) hit.push(i); });
        return hit.slice(0, opt.all ? hit.length : limit).map(function (i) { return { doc: docs[i], score: 100, p: 1 / hit.length, match: docs[i].num === num[1] ? 1 : 0.9 }; });
      }
      var qt = tokens(raw);
      if (!qt.length) return [];
      var scores = new Map(), cover = new Map(), ideal = 0;
      qt.forEach(function (q, qi) {
        var seen = new Map(), best = 0;
        // a prefix or typo match never outweighs the exact word: rare "writer" must not beat "writ"
        var cap = post.has(q) ? idf.get(q) : Infinity;
        expand(q).forEach(function (e) {
          var m = post.get(e[0]), w = Math.min(idf.get(e[0]), cap) * e[1];
          best = Math.max(best, w);
          m.forEach(function (fw, i) { var s = fw * w; if (s > (seen.get(i) || 0)) seen.set(i, s); });
        });
        ideal += best * FIELD_W.title;
        seen.forEach(function (s, i) {
          scores.set(i, (scores.get(i) || 0) + s);
          cover.set(i, (cover.get(i) || 0) + 1);
        });
      });
      var res = [];
      scores.forEach(function (s, i) {
        var c = cover.get(i) / qt.length;
        s *= c; // closest class covers every word of the query
        if (qt.length > 1 && phrases[i].some(function (p) { return p.indexOf(raw) !== -1; })) s *= 1.35;
        res.push({ i: i, score: s });
      });
      res.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
      // softmax over all candidates -> probability that this is the class the user means
      var top = res.length ? res[0].score : 0, z = 0;
      res.forEach(function (r) { r.e = Math.exp((r.score - top) / temp); z += r.e; });
      return res.slice(0, opt.all ? res.length : limit).map(function (r) {
        // match: how close this lesson comes to a perfect hit (every word, exact, in the title)
        return { doc: docs[r.i], score: +r.score.toFixed(3), p: r.e / z, match: Math.min(1, r.score / ideal) };
      });
    }
    return { search: search, size: N, terms: vocab.length };
  }
  return { build: build, tokens: tokens, fold: fold };
});
