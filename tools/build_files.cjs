// Builds app/assets/files.json: every file a student can find on MetaHub, for the Courses search
// (Files mode) and the admin Videos and tags page.
//   node tools/build_files.cjs <files-raw.json>
// files-raw.json comes from read-only Supabase REST GETs (claudeOS/.tmp/files-raw.json):
// code_library_folders/files, publication_drive_folders/files, showcase_lesson_files, lesson_desc.
// Whitelisted fields only: no file_url, no storage path, no uploader id. The replica is public and
// the files are paid material, so a card opens the page the file sits on, never the file.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const raw = JSON.parse(fs.readFileSync(process.argv[2] || 'C:/Users/vanio/claudeOS/.tmp/files-raw.json', 'utf8'));
const videos = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/assets/videos.json'), 'utf8'));
const folderTags = JSON.parse(fs.readFileSync(path.join(__dirname, 'file-tags.json'), 'utf8'));
const byLesson = new Map(videos.map(v => [v.id, v]));
const out = [];

const ext = n => (n.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
const bare = n => n.replace(/\.[a-z0-9]+$/i, '');
const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const uniq = a => [...new Set(a)];

// Code Library and Drive: no language of their own, so they show under EN and PT ('both')
for (const [src, folders, files, href] of [
  ['Code Library', raw.code_library_folders, raw.code_library_files, 'code-library.html'],
  ['Drive', raw.publication_drive_folders, raw.publication_drive_files, 'drive.html'],
]) {
  const byId = new Map(folders.map(f => [f.id, f]));
  for (const f of files) {
    const chain = []; // folder, then its parents
    for (let d = byId.get(f.folder_id); d; d = byId.get(d.parent_folder_id)) chain.push(d.name);
    const missing = chain.filter(n => !folderTags[n]);
    if (missing.length) console.warn('no tags for folder:', missing.join(', '));
    out.push({ id: (src === 'Drive' ? 'dr:' : 'cl:') + f.id, name: bare(f.name), ext: ext(f.name), size: f.file_size || 0,
      source: src, where: chain.slice().reverse().join(' › '), lang: 'both', href,
      tags: uniq((folderTags._files[bare(f.name)] || []).concat(chain.flatMap(n => folderTags[n] || []))) });
  }
}

// lessons without a video (text pages such as "Drive da Publicação") are not in videos.json; take the
// ones in a published submodule, with the language of their course and no tags of their own
const BASE = 'https://metahub.metaanalysisacademy.com/showcases/';
const showLang = {}; for (const v of videos) { const m = v.href.match(/showcases\/([0-9a-f-]+)/); if (m) showLang[m[1]] = v.lang; }
const ex = raw.extra_lessons || { lessons: [], submodules: [], modules: [] };
for (const l of ex.lessons) {
  const sm = ex.submodules.find(x => x.id === l.submodule_id), mo = sm && ex.modules.find(x => x.id === sm.module_id);
  if (!mo || sm.status !== 'published' || byLesson.has(l.id) || !showLang[mo.showcase_id]) continue;
  byLesson.set(l.id, { title: l.title, lang: showLang[mo.showcase_id], tags: [],
    href: BASE + mo.showcase_id + '/modules/' + mo.id + '/submodules/' + sm.id + '?lesson=' + l.id });
}

// files attached to a lesson: the lesson's language and tags
let skipped = 0;
const sorted = raw.showcase_lesson_files.slice().sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
for (const f of sorted) {
  const v = byLesson.get(f.lesson_id);
  if (!v) { skipped++; continue; } // lesson inactive, unpublished, or newer than videos.json
  out.push({ id: 'lf:' + f.lesson_id + ':' + slug(f.name), name: bare(f.name), ext: ext(f.name), size: f.file_size || 0,
    source: 'Lesson', where: v.title, lang: v.lang, href: v.href, tags: v.tags || [] });
}

// material links written in a lesson description (scripts on GitHub, Google Docs, Publication Drive)
const MATERIAL = /(docs|drive)\.google\.com|github\.com|\.github\.io|publicationdrive\.metaanalysis\.academy|api\.metaanalysisacademy\.com\/storage/i;
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
let links = 0;
for (const l of raw.lesson_desc) {
  const v = byLesson.get(l.id); if (!v) continue;
  const html = [l.description, l.content].filter(Boolean).join('\n');
  const seen = new Set(); let above = ''; // a bare link usually sits under its name ("Missing SD calculator")
  for (const block of html.split(/<\/p>|<\/li>|<br\s*\/?>|\n/i)) {
    const anchors = [...block.matchAll(/<a[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/gi)].map(m => [m[1], text(m[2])]);
    const bareUrls = [...text(block).matchAll(/https?:\/\/[^\s"<>)]+/g)].map(m => [m[0], '']);
    for (const [url, anchor] of anchors.length ? anchors : bareUrls) {
      if (!MATERIAL.test(url) || /\/forms\//.test(url) || seen.has(url)) continue;
      seen.add(url);
      let label = anchor && !/^https?:/.test(anchor) ? anchor : text(block).replace(/https?:\/\/\S+/g, '').replace(/^[\s\-–•⁠]+|[\s:–\-]+$/g, '');
      if (label.length < 12) label = above || v.title; // "Acesse", "edit": the line above (or the lesson) names the link
      if (!label) label = decodeURIComponent(url.split(/[?#]/)[0].replace(/\/$/, '').split('/').pop()).replace(/[-_]/g, ' ');
      out.push({ id: 'll:' + l.id + ':' + slug(url).slice(-40), name: label.slice(0, 120), ext: 'link', size: 0,
        source: 'Lesson', where: v.title, lang: v.lang, href: v.href, tags: v.tags || [] });
      links++;
    }
    const t = text(block).replace(/https?:\/\/\S+/g, '').trim(); if (t) above = t.slice(0, 120);
  }
}

// ids must be unique: the admin tag editor keys its edits by id
const ids = new Set(); for (const f of out) { if (ids.has(f.id)) f.id += ':' + out.indexOf(f); ids.add(f.id); }
console.assert(ids.size === out.length, 'duplicate ids');
console.assert(out.every(f => !/storage\/v1|file_url|created_by/.test(JSON.stringify(f))), 'private field leaked');
fs.writeFileSync(path.join(ROOT, 'app/assets/files.json'), JSON.stringify(out));
const n = s => out.filter(f => f.source === s).length;
console.log(`files.json: ${out.length} (Code Library ${n('Code Library')}, Drive ${n('Drive')}, Lesson ${n('Lesson')} of which ${links} description links); ${skipped} lesson files skipped (lesson not in videos.json)`);
