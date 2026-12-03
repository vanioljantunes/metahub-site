// node tests/no-personal-data.test.cjs : the admin pages in the public replica carry synthetic people only
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'app');
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const OK_EMAIL = /@(example\.com|metaanalysis\.academy)$/i; // synthetic, or the academy's own public addresses
const PHONE = />[^<]*?\+?\d{2}[ ()-]*\d{2}[ )-]*9?\d{4}-?\d{4}/;
const bad = [];
for (const f of fs.readdirSync(dir).filter(f => /^admin-.*\.html$/.test(f))) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const e of s.match(EMAIL) || []) if (!OK_EMAIL.test(e)) bad.push(f + ': e-mail ' + e.replace(/^(.{3}).*@/, '$1…@'));
  const m = s.replace(/\+55 00 90000-0000/g, '').match(PHONE); if (m) bad.push(f + ': phone-like ' + m[0].slice(-6));
  if (/<td[^>]*>\s*<img/i.test(s) && /data-admin="(alumni|survey|metawriters|users)"/.test(s)) bad.push(f + ': photo in a people table');
}
if (bad.length) { console.error('personal data in admin pages:\n' + [...new Set(bad)].join('\n')); process.exit(1); }
console.log('admin pages: synthetic people only');
