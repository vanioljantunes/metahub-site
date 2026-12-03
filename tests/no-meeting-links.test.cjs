// node tests/no-meeting-links.test.cjs : the replica is public; members-only meeting links must never ship
const fs = require('fs'), path = require('path');
const MEETING = /https?:\/\/[^"'\s<]*(zoom\.us|meet\.google\.com|teams\.microsoft\.com|whereby\.com|webex\.com)[^"'\s<]*/i;
const bad = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(html|json|js)$/.test(f)) { const m = fs.readFileSync(p, 'utf8').match(MEETING); if (m) bad.push(p + ': ' + m[0].replace(/pwd=[^&]*/, 'pwd=…')); }
  }
})(path.join(__dirname, '..', 'app'));
if (bad.length) { console.error('meeting links in public files:\n' + bad.join('\n')); process.exit(1); }
console.log('no meeting links in app/');
