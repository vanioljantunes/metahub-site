// Builds app/assets/videos.json from .tmp/catalog-raw.json (scripts/metahub-catalog.mjs in claudeOS).
// Keeps lessons that are active, have a video and sit in modules/submodules not marked inactive.
// Tags come from tools/video-tags.json ({lessonId: [tags]}); missing ones stay empty.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const c = JSON.parse(fs.readFileSync(path.join(root, '.tmp/catalog-raw.json'), 'utf8'));
const tagsFile = path.join(__dirname, 'video-tags.json');
const tags = fs.existsSync(tagsFile) ? JSON.parse(fs.readFileSync(tagsFile, 'utf8')) : {};
const mod = new Map(c.modules.map(m => [m.id, m])), sub = new Map(c.submodules.map(s => [s.id, s]));
const sc = new Map(c.showcases.map(s => [s.id, s]));
const PT = /portugu|\bpt\b|mês|\(pt\)/i;
const ord = x => (x && x.order_index) || 0;
const out = [];
for (const l of c.lessons) {
  const s = sub.get(l.submodule_id); const m = s && mod.get(s.module_id); if (!m) continue;
  const top = m.parent_module_id ? mod.get(m.parent_module_id) : null; const show = sc.get(m.showcase_id);
  if (!l.is_active || !l.video_url || [s, m, top].some(x => x && x.status === 'inactive')) continue;
  const num = (l.title.match(/^\s*(\d+(?:\.\d+){1,3})\.?\s/) || [])[1] || '';
  out.push({
    id: l.id, num, title: l.title.trim(), lang: PT.test(show.title) ? 'pt' : 'en', course: show.title.trim(),
    module: (top || m).title.trim(), sub: s.title.trim(),
    href: `https://metahub.metaanalysisacademy.com/showcases/${show.id}/modules/${m.id}/submodules/${s.id}?lesson=${l.id}`,
    thumb: l.thumbnail_url || '', tags: tags[l.id] || [],
    _o: [ord(show), ord(top || m), top ? ord(m) : 0, ord(s), ord(l)],
  });
}
out.sort((a, b) => { for (let k = 0; k < 5; k++) if (a._o[k] !== b._o[k]) return a._o[k] - b._o[k]; return a.title.localeCompare(b.title); });
out.forEach(v => delete v._o);
fs.writeFileSync(path.join(root, 'app/assets/videos.json'), JSON.stringify(out).replace(/},{/g, '},\n{'));
const untagged = out.filter(v => !v.tags.length).length;
console.log(`videos.json: ${out.length} videos (en ${out.filter(v => v.lang === 'en').length}, pt ${out.filter(v => v.lang === 'pt').length}), untagged ${untagged}`);
