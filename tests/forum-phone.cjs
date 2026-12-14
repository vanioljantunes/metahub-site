// node tests/forum-phone.cjs [outDir]
// Opens every forum screen as an iPhone 13 (390 x 844, touch) and fails if any page scrolls sideways
// or a main control is smaller than 40 px. Screenshots of each screen go to outDir.
// Needs playwright (npm i -D playwright, or NODE_PATH to a node_modules that has it).
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');

const APP = path.join(__dirname, '..', 'app');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'forum-phone-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(APP, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

const SCREENS = [
  ['list', 'forum.html?as=Ana%20Souza#/', '.fo-item', '.fo-filters .fo-btn, [data-role=f-status], [data-role=f-cat]'],
  ['thread', 'forum.html?as=Ana%20Souza#/t/p1', '.fo-post', '.fo-jump, .fo-like, .fo-back'],
  ['ask', 'forum.html?as=Ana%20Souza#/ask', '.fo-ask', '.fo-ask .fo-btn, .fo-ask select'],
  ['members', 'admin-forum.html?as=Vanio%20Antunes#/members', '.fo-table', '.fo-row-actions button, .fo-tab-grid a'],
  ['reports', 'admin-forum.html?as=Vanio%20Antunes#/reports', '.fo-report', '.fo-report .fo-btn'],
  ['reddit-admin', 'admin-forum.html?as=Vanio%20Antunes#/reddit', '.fo-rd-stages', '.fo-rd-stages button, .fo-rd-actions .fo-btn'],
  ['reddit-team', 'admin-forum.html?as=Larissa#/reddit-team', '.fo-job', '.fo-tab-grid a, .fo-job-go, .fo-job-check'],
  ['reddit-assign', 'admin-forum.html?as=Vanio%20Antunes#/reddit', '.fo-rd-stages', '.fo-rd-stages button, .fo-job-go'],
  ['sections', 'admin-forum.html?as=Vanio%20Antunes#/reddit', '.fo-tab-grid', '.fo-tab-grid a'], // team tools: every section a visible button
  ['admin-section', 'admin-alumni.html', '.ad-rail-pick select', '.ad-rail-pick select'], // the site's admin menu as one drop-down on phones
];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await page.goto(base + 'forum.html'); await page.evaluate(() => localStorage.clear());
  let fails = 0;
  for (const [name, url, ready, targets] of SCREENS) {
    await page.goto(base + url); await page.reload(); await page.waitForSelector(ready); await page.waitForTimeout(600);
    if (name === 'reddit-assign') { await page.click('.fo-rd-stages [data-id=assign]'); await page.waitForSelector('.fo-job'); await page.waitForTimeout(300); }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const small = await page.$$eval(targets, els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 40).map(e => (e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().height) + 'px'));
    await page.screenshot({ path: path.join(OUT, 'phone-' + name + '.png'), fullPage: true });
    if (name === 'reddit-admin') { // stage 1 lists closed questions only
      const n = await page.locator('.fo-rd-card').count(), open = await page.locator('.fo-rd-card', { hasText: 'Needs an answer' }).count();
      assert.ok(n >= 3 && open === 0, 'Reddit admin All: ' + n + ' cards, ' + open + ' open');
    }
    if (/reddit/.test(name)) assert.strictEqual(await page.locator('[data-role=bd-url][data-part=a]').count(), 0, 'one link only: no reply link box');
    const ok = wide <= 1 && !small.length;
    if (!ok) fails++;
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (wide > 1 ? ' · scrolls sideways by ' + wide + 'px' : '') + (small.length ? ' · small: ' + small.slice(0, 3).join(', ') : ''));
  }
  await browser.close(); server.close();
  assert.strictEqual(fails, 0, fails + ' phone screen(s) fail');
  console.log('forum phone: all ' + SCREENS.length + ' screens pass · screenshots in ' + OUT);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
