// node tests/forum-e2e.cjs [outDir]
// Replays the forum's whole flow in a headless browser, from a clean start, and fails on the first step that breaks:
// ask (a paper request is stopped first), answer, accept, close, report, remove and warn, pause, the member reads the
// warning, resume. Screenshots of each step go to outDir (default: the system temp folder).
// Needs playwright: `npm i -D playwright` here, or point NODE_PATH at a node_modules that has it.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');

const APP = path.join(__dirname, '..', 'app');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'forum-e2e-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(APP, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('dialog', d => d.accept()); // confirm() before remove, close and reset
  const errors = []; page.on('pageerror', e => { if (!/ViewTransition|Transition was aborted/.test(e.message)) errors.push(e.message); }); // courses.css page-change animation, cancelled when the test navigates fast
  let n = 0;
  const shot = async name => (await page.waitForTimeout(700), page).screenshot({ path: path.join(OUT, String(++n).padStart(2, '0') + '-' + name + '.png'), fullPage: true });
  const step = (msg) => console.log('ok  ' + msg);
  const as = async name => { await page.selectOption('[data-role=me]', name); await page.waitForTimeout(50); };
  const send = async (fields) => { // fill the reason dialog and send it
    const d = page.locator('dialog.fo-dialog');
    for (const [sel, val] of Object.entries(fields || {})) {
      const el = d.locator(sel);
      if (await el.evaluate(x => x.tagName) === 'SELECT') await el.selectOption(val); else await el.fill(val);
    }
    await d.locator('button[type=submit]').click(); await d.waitFor({ state: 'detached' });
  };

  // 1. clean start
  await page.goto(base + 'forum.html');
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForSelector('.fo-item');
  assert.strictEqual(await page.locator('.fo-item').count(), 20);
  step('seed loads: 20 questions'); await shot('list');

  // 2. Rafael asks; the paper request is stopped, the fixed question goes through
  await as('Bruno Lima');
  await page.click('a[href="#/ask"]');
  await page.fill('[data-role=title]', 'How do I pool hazard ratios read from Kaplan-Meier curves?');
  await page.fill('.fo-ask textarea', 'Three trials only give KM curves. Can someone send me the PDF of 10.1186/1745-6215-8-16?');
  await page.click('.fo-ask button[type=submit]');
  await page.waitForSelector('.fo-block');
  assert.ok(page.url().endsWith('#/ask'), 'a paper request must not post');
  step('paper request stopped at posting'); await shot('paper-block');
  await page.fill('.fo-ask textarea', 'Three trials only give KM curves. How do I get a hazard ratio from each one to pool them?');
  await page.click('.fo-ask button[type=submit]');
  await page.waitForURL(/#\/t\/p/);
  const thread = page.url();
  assert.strictEqual(await page.locator('.fo-post .fo-status').innerText(), 'Open');
  step('question posted, status Open');

  // 3. Pedro answers
  await as('Pedro Almeida');
  await page.fill('.fo-reply textarea', 'Digitise each curve and use the Guyot method to rebuild the patient data, then estimate the HR per trial.');
  // tick two classes and one file from the Courses search, then untick nothing: three attachments
  await page.fill('.fo-reply [data-role=pick]', 'funnel plot');
  await page.waitForSelector('.fo-reply .fo-pick-list [data-act=pick]');
  const vids = page.locator('.fo-reply .fo-pick-list [data-act=pick]');
  await vids.nth(0).click(); await vids.nth(1).click();
  assert.strictEqual(await page.locator('.fo-reply .fo-pick-list [aria-selected=true]').count(), 2, 'ticks stay in the list');
  await page.click('.fo-reply [data-act=pick-kind][data-kind=files]');
  await page.waitForSelector('.fo-reply .fo-pick-list [data-act=pick]');
  await page.locator('.fo-reply .fo-pick-list [data-act=pick]').first().click();
  assert.strictEqual(await page.locator('.fo-reply .fo-draft .fo-chip').count(), 3);
  // services: a plain drop-down, no search box
  await page.click('.fo-reply [data-act=pick-kind][data-kind=services]');
  assert.ok(await page.locator('.fo-reply .mc-search').isHidden(), 'services have no search box');
  await page.selectOption('.fo-reply [data-role=service]', 'icu-abstracts.html');
  assert.strictEqual(await page.locator('.fo-reply [data-role=service] option[value="icu-abstracts.html"]').count(), 0, 'a picked service leaves the list');
  // saved questions: only the team's saved ones (seed saves three)
  await page.click('.fo-reply [data-act=pick-kind][data-kind=questions]');
  assert.strictEqual(await page.locator('.fo-reply .fo-pick-list [data-act=pick]').count(), 1, 'the typed words filter saved titles');
  await page.fill('.fo-reply [data-role=pick]', '');
  assert.strictEqual(await page.locator('.fo-reply .fo-pick-list [data-act=pick]').count(), 3);
  await page.locator('.fo-reply .fo-pick-list [data-act=pick]').first().click();
  assert.strictEqual(await page.locator('.fo-reply .fo-draft .fo-chip').count(), 5);
  await shot('picker');
  assert.strictEqual(await page.locator('[data-role=link]').count(), 0, 'no separate link field');
  await page.click('.fo-reply button[type=submit]');
  await page.waitForSelector('.fo-answer');
  assert.strictEqual(await page.locator('.fo-answer').last().locator('.fo-ref').count(), 5);
  assert.strictEqual(await page.locator('.fo-post .fo-status').innerText(), 'Open', 'a member answer keeps it open');
  assert.strictEqual(await page.locator('[data-act=accept]').count(), 0, 'only the asker or the team may accept');
  step('answered by a member, still Open');

  // 4. Rafael accepts the answer and closes the thread
  await as('Bruno Lima');
  await page.click('[data-act=accept]');
  assert.strictEqual(await page.locator('.fo-post .fo-status').innerText(), 'Open', 'accepting is not a status');
  await page.waitForSelector('.fo-answer.is-accepted');
  step('asker accepted the answer'); await shot('accepted');
  await page.click('[data-act=close]');
  assert.strictEqual(await page.locator('.fo-post .fo-status').innerText(), 'Closed');
  assert.strictEqual(await page.locator('.fo-reply').count(), 0, 'closed threads take no answers');
  await page.locator('.fo-rate [data-act=rate][data-n="4"]').click();
  assert.strictEqual(await page.locator('.fo-rate .fo-star.is-on').count(), 4, 'asker rated the closed thread');
  await as('Ana Souza');
  assert.strictEqual(await page.locator('.fo-reply').count(), 0, 'members cannot write in a closed thread');
  assert.strictEqual(await page.locator('.fo-rate button').count(), 0, 'only the asker rates');
  await as('Vanio Antunes');
  assert.strictEqual(await page.locator('.fo-reply').count(), 1, 'the MetaHub team still writes in a closed thread');
  await shot('closed-rated');
  await as('Bruno Lima');
  step('asker closed the thread and rated it 4 stars; only the team can still write');
  await page.goto(base + 'forum.html#/');
  await page.waitForSelector('.fo-closed-head');
  assert.ok(/How do I pool hazard ratios/.test(await page.locator('.fo-closed-head + .fo-list').innerText()), 'closed threads sit in their own section');
  assert.ok(/Random or fixed/.test(await page.locator('.fo-closed-head + .fo-list').innerText()), 'a MetaHub answer closes the thread: it sits with the closed ones');
  assert.strictEqual(await page.locator('.fo-list').first().locator('.fo-status', { hasText: 'Closed' }).count(), 0, 'the first list holds only open questions');
  await shot('list-closed');
  await page.selectOption('[data-role=f-status]', 'open');
  assert.strictEqual(await page.locator('.fo-item', { hasText: 'funnel plot with 6 studies' }).count(), 0, 'the status filter hides answered threads');
  await page.fill('[data-role=q]', 'funnel');
  await page.waitForSelector('.fo-search-note');
  assert.strictEqual(await page.locator('.fo-item', { hasText: 'funnel plot with 6 studies' }).count(), 1, 'a search covers every status and topic');
  await page.fill('[data-role=q]', ''); await page.selectOption('[data-role=f-status]', 'all');

  // 5. Camila reports Julia's paper request (a second report on the seed one)
  await as('Camila Duarte');
  await page.goto(base + 'forum.html#/t/p2');
  await page.locator('[data-kind=answer][data-id=a5] [data-act=report]').click();
  await send({ '[data-role=reason]': 'Paper or DOI request', '[data-role=note]': 'Asks for a PDF by DOI.' });
  assert.strictEqual(await page.locator('[data-kind=answer][data-id=a5] [data-act=report]').innerText(), 'Reported');
  step('member reported a post');

  // 6. the team decides the report: remove the post and warn the author
  assert.strictEqual(await page.locator('[data-role=role]').count(), 0, 'members without the team property get no team tools');
  await as('Vanio Antunes'); // a personal account with the MetaHub team property
  assert.ok(await page.locator('[data-kind=answer][data-id=a5] [data-act=edit]').count() === 1, 'team members can edit anyone');
  await page.selectOption('[data-role=role]', 'admin'); // the page switch opens team tools on the same thread
  await page.waitForURL(/admin-forum\.html#\/t\/p2$/);
  assert.strictEqual(await page.locator('[data-role=role]').inputValue(), 'admin');
  await page.goto(base + 'admin-forum.html#/reports');
  await page.waitForSelector('.fo-report');
  assert.strictEqual(await page.locator('.fo-reports').first().locator('.fo-report').count(), 2);
  await shot('reports');
  await page.locator('.fo-report').first().locator('[data-act=rp-both]').click();
  await send();
  await page.waitForSelector('.fo-empty');
  assert.strictEqual(await page.locator('.fo-report.is-done').count(), 2, 'one decision closes both reports on the post');
  step('team removed the post and warned the author; both reports decided');

  // 7. members view: the warning shows; pause Julia
  await page.click('.fo-tabs a[href="#/members"]');
  await page.waitForSelector('.fo-table');
  const row = page.locator('tr', { hasText: 'Júlia Ribeiro' });
  assert.strictEqual(await row.locator('td.is-flag').count() >= 1, true);
  await row.locator('[data-act=pause]').click();
  await send({ '[data-role=reason]': 'Repeated paper requests. Posting resumes after a talk with the team.' });
  await page.waitForSelector('tr.is-paused');
  step('team paused the member'); await shot('members');

  // 8. Julia sees the warning and the pause, confirms she read it, cannot post
  await page.goto(base + 'forum.html');
  await as('Júlia Ribeiro');
  await page.waitForSelector('.fo-warn[data-wid]');
  await shot('warned-member');
  await page.click('[data-act=ack]');
  assert.strictEqual(await page.locator('.fo-warn[data-wid]').count(), 0);
  assert.strictEqual(await page.locator('.fo-warn.is-paused').count(), 1);
  assert.strictEqual(await page.locator('a[href="#/ask"]').count(), 0, 'paused members cannot ask');
  await page.goto(base + 'forum.html#/t/p3');
  await page.waitForSelector('.fo-post');
  assert.strictEqual(await page.locator('.fo-reply').count(), 0, 'paused members cannot answer');
  step('member read the warning; posting blocked while paused');

  // 9. the team resumes posting; her profile keeps the record
  await page.goto(base + 'admin-forum.html#/members');
  await page.waitForSelector('.fo-page h1');
  assert.ok(/Team tools/.test(await page.locator('.fo-page h1').innerText()), 'Julia cannot open team tools');
  await as('Vanio Antunes');
  await page.goto(base + 'admin-forum.html#/members');
  await page.waitForSelector('.fo-table');
  await page.locator('tr', { hasText: 'Júlia Ribeiro' }).locator('[data-act=resume]').click();
  assert.strictEqual(await page.locator('tr.is-paused').count(), 0);
  await page.goto(base + 'admin-forum.html#/u/' + encodeURIComponent('Júlia Ribeiro'));
  await page.waitForSelector('.fo-warnlist');
  assert.ok(/Read on/.test(await page.locator('.fo-warnlist').innerText()), 'warning shows as read');
  step('team resumed posting; profile shows warning read and the pause'); await shot('profile-admin');
  await page.goto(base + 'admin-forum.html#/members');
  await page.waitForSelector('.fo-table');
  await page.locator('tr', { hasText: 'Pedro Almeida' }).locator('[data-act=team-on]').click();
  await page.goto(base + 'forum.html#/t/p3');
  await as('Pedro Almeida');
  await page.waitForSelector('[data-role=role]');
  await page.fill('.fo-reply textarea', 'Check whether the 2023 review answered your exact question first.');
  await page.click('.fo-reply button[type=submit]');
  await page.waitForSelector('.fo-answer .fo-badge');
  assert.ok(/MetaHub team/.test(await page.locator('.fo-answer .fo-badge').first().innerText()));
  await shot('team-answer');
  step('team property granted to a member; he answers with the team badge and gets team tools');

  // From Reddit: a team-only checkbox on the ask form flags the question; members never see the flag
  await as('Vanio Antunes');
  await page.goto(base + 'forum.html#/ask');
  await page.waitForSelector('.fo-ask [data-role=from-reddit]');
  assert.ok(await page.locator('.fo-ask [data-role=fr-url]').isHidden(), 'the link field waits for the checkbox');
  await page.check('.fo-ask [data-role=from-reddit]');
  const rd = 'https://www.reddit.com/r/metaanalysis/comments/k1x9zz/pooling_hazard_ratios';
  await page.fill('.fo-ask [data-role=fr-link]', rd);
  await page.fill('.fo-ask [data-role=title]', 'Can I pool hazard ratios with odds ratios?');
  await page.fill('.fo-ask textarea', 'Some trials give HR, others only OR. Is pooling them fine?');
  await shot('ask-from-reddit');
  await page.click('.fo-ask button[type=submit]');
  await page.waitForSelector('.fo-post h1 .fo-reddit-flag');
  const frUrl = page.url();
  await page.goto(base + 'forum.html#/');
  await page.waitForSelector('.fo-item');
  assert.strictEqual(await page.locator('.fo-item', { hasText: 'odds ratios' }).locator('.fo-reddit-flag').count(), 1, 'the team sees the flag on the card');
  await as('Bruno Lima');
  await page.goto(base + 'forum.html#/ask');
  await page.waitForSelector('.fo-ask');
  assert.strictEqual(await page.locator('.fo-ask [data-role=from-reddit]').count(), 0, 'members do not get the checkbox');
  await page.goto(frUrl);
  await page.waitForSelector('.fo-post h1');
  assert.strictEqual(await page.locator('.fo-reddit-flag').count(), 0, 'members never see the flag');
  step('team flags a question as from Reddit on the ask form; members see neither checkbox nor flag');

  // Reddit admin in three stages: All (approve / deny) -> Selected (Reddit text, approve) -> Assign (copy, posters, links)
  await as('Vanio Antunes');
  await page.goto(base + 'admin-forum.html#/reddit');
  await page.waitForSelector('.fo-rd-stages');
  assert.ok(await page.locator('.ad-rail').isHidden(), 'admin menu hidden on Reddit admin');
  assert.strictEqual(await page.locator('.fo-rd-stages [aria-pressed=true]').getAttribute('data-id'), 'all', 'opens on All');
  const card = t => page.locator('.fo-rd-card', { hasText: t });
  // deny one, see it under Denied, undo it
  await card('only 4 studies').first().waitFor();
  await card('my idea dead').locator('[data-act=rd-deny]').click();
  assert.strictEqual(await page.locator('.fo-rd-cards').first().locator('.fo-rd-card', { hasText: 'my idea dead' }).count(), 0, 'denied leaves the list');
  await page.click('.fo-rd-denied summary');
  await card('my idea dead').locator('[data-act=rd-undeny]').click();
  assert.strictEqual(await page.locator('.fo-rd-cards').first().locator('.fo-rd-card', { hasText: 'my idea dead' }).count(), 1, 'undo brings it back');
  assert.ok(/Assign 6/.test(await page.locator('.fo-rd-stages').innerText().then(t => t.replace(/\s+/g, ' '))), 'the demo has an example in Assign');
  assert.strictEqual(await card('How long should the discussion').count(), 0, 'open questions do not show in Reddit admin');
  assert.strictEqual(await page.locator('.fo-rd-card', { hasText: 'Needs an answer' }).count(), 0, 'every question in All is closed');
  await shot('reddit-all');
  await card('only 4 studies').locator('[data-act=rd-approve]').click();
  assert.strictEqual(await page.locator('.fo-rd-stages [aria-pressed=true]').getAttribute('data-id'), 'selected', 'the view follows the approved card');
  // the thread page also sends a question to Selected
  await page.goto(base + 'forum.html#/t/p2');
  await page.click('[data-act=bd-share]');
  await page.waitForURL(/admin-forum\.html#\/reddit$/);
  await page.waitForSelector('.fo-rd-stages');
  assert.strictEqual(await page.locator('.fo-rd-stages [aria-pressed=true]').getAttribute('data-id'), 'selected', 'lands in Selected');
  // Selected: write the Reddit text, approve it
  await page.click('.fo-rd-stages [data-id=selected]');
  assert.strictEqual(await page.locator('.fo-rd-card').count(), 2);
  await card('only 4 studies').locator('[data-role=pub-title]').fill('Random or fixed effects with only a few trials?');
  await card('only 4 studies').locator('[data-role=pub-q]').fill('A pooled analysis of 4 RCTs shows I2 = 0%. A reviewer asks why random effects were used. Switch to fixed?');
  await shot('reddit-selected');
  await card('only 4 studies').locator('[data-act=pub-approve]').click();
  assert.strictEqual(await page.locator('.fo-rd-stages [aria-pressed=true]').getAttribute('data-id'), 'assign', 'approved text moves on to Assign, and the view follows');
  // Assign: usernames, load panel, two people, one link, Replied, verify
  await page.waitForSelector('.fo-load');
  assert.strictEqual(await page.locator('.fo-load-users').count(), 0, 'no separate username section');
  assert.strictEqual(await page.locator('[data-role=bd-reddit][data-member="Larissa"]').inputValue(), 'larissa_metahub', 'demo usernames, editable on the row');
  const bad = page.locator('[data-role=bd-reddit][data-member="Rafael"]');
  await bad.fill('r@'); await bad.dispatchEvent('change'); await page.waitForTimeout(30);
  assert.strictEqual(await page.locator('[data-role=bd-reddit][data-member="Rafael"]').inputValue(), 'r@', 'a bad username stays');
  assert.ok(await page.locator('.fo-err').isVisible(), 'with a message saying what is allowed');
  for (const [n, u] of [['Larissa', 'larissa_metahub'], ['Gabriel Mendes', 'gabriel_metahub']]) {
    const inp = page.locator('[data-role=bd-reddit][data-member="' + n + '"]');
    await inp.fill(u); await inp.dispatchEvent('change'); await page.waitForTimeout(30);
  }
  assert.ok(/Lowest load/.test(await page.locator('.fo-load li', { hasText: 'Gabriel Mendes' }).innerText()), 'everyone tied at the lowest load is marked');
  const bdRow = () => page.locator('.fo-rd-card', { hasText: 'only a few trials' });
  assert.ok(/Needs people/.test(await bdRow().innerText()), 'a new job starts by choosing people');
  assert.strictEqual(await bdRow().locator('textarea, [data-role=bd-url]').count(), 0, 'the admin card has no copy boxes and no link box');
  await bdRow().locator('[data-role=bd-who][data-part=q]').selectOption('Larissa');
  await bdRow().locator('[data-role=bd-who][data-part=a]').selectOption('Larissa');
  assert.ok(/two different people/.test(await bdRow().locator('.fo-block').innerText()));
  await bdRow().locator('[data-role=bd-who][data-part=a]').selectOption('Gabriel Mendes');
  assert.ok(/2 ready · 1 waiting · 2 done/.test(await page.locator('.fo-load li', { hasText: 'Larissa' }).innerText()), 'load chart counts her parts (demo answer + new question)');
  assert.ok(/1 ready · 1 waiting · 2 done/.test(await page.locator('.fo-load li', { hasText: 'Gabriel Mendes' }).innerText()), 'his reply waits for the question; the demo question is posted');
  assert.ok(/Waiting for link/.test(await bdRow().innerText()) && /Larissa to post/.test(await bdRow().innerText()), 'one status line names who acts next');
  assert.strictEqual(await bdRow().locator('.fo-btn').count(), 0, 'a waiting card has no button');
  await shot('reddit-admin');
  // Larissa (team, not admin): the Reddit team page shows only her part, ready to copy
  await as('Larissa');
  await page.waitForSelector('.fo-tm-card');
  assert.strictEqual(await page.locator('.fo-rd-stages').count(), 0, 'team members do not get the admin page');
  assert.strictEqual(await page.locator('.fo-tabs a', { hasText: 'Reddit admin' }).count(), 0, 'no Reddit admin tab for the team');
  assert.strictEqual(await page.locator('.fo-tm-card').count(), 5, 'only her own assignments (four demo parts and the new question)');
  const lq = page.locator('.fo-tm-card', { hasText: 'only a few trials' });
  assert.ok((await lq.locator('textarea').first().inputValue()).startsWith('Random or fixed effects with only a few trials?\n\n'), 'one copy block: the edited title, then the question');
  assert.strictEqual(await lq.locator('.fo-btn:not(.fo-ghost)').count(), 1, 'one primary action: Save link');
  assert.ok(!/MetaHub Team|lesson\.html/.test(await page.locator('.fo-reports').first().innerText()), 'no class links in the Reddit text');
  await shot('reddit-team');
  await lq.locator('[data-role=bd-url]').fill('https://www.reddit.com/r/metaanalysis/comments/t3st01/random_or_fixed_with_four_studies');
  await lq.locator('[data-act=bd-link]').click();
  assert.ok(/Done 3/.test(await page.locator('.fo-tm-done summary').innerText()), 'done cards fold away');
  // Gabriel: no link of his own; he opens the question link, replies, ticks Replied
  await as('Gabriel Mendes');
  await page.waitForSelector('.fo-tm-card');
  const gq = page.locator('.fo-tm-card', { hasText: 'only a few trials' });
  assert.strictEqual(await gq.locator('a.fo-job-link').getAttribute('href'), 'https://www.reddit.com/r/metaanalysis/comments/t3st01/random_or_fixed_with_four_studies');
  assert.strictEqual(await gq.locator('[data-role=bd-url]').count(), 0, 'no reply link box');
  await shot('reddit-reply');
  await gq.locator('[data-role=bd-replied]').check();
  assert.strictEqual(await page.locator('.fo-tm-done .fo-tm-card', { hasText: 'only a few trials' }).count(), 1, 'Replied moves the job to Done');
  await as('Vanio Antunes');
  await page.goto(base + 'admin-forum.html#/reddit');
  await page.waitForSelector('.fo-rd-stages');
  await page.click('.fo-rd-stages [data-id=assign]');
  assert.ok(/To verify/.test(await bdRow().innerText()) && /Gabriel Mendes replied/.test(await bdRow().innerText()), 'Replied: waits for the admin');
  assert.strictEqual(await page.locator('.fo-rd-card').first().innerText().then(t => /To verify/.test(t)), true, 'jobs to verify come first');
  await bdRow().locator('[data-act=bd-verify]').click();
  assert.ok(/Verified/.test(await bdRow().innerText()));
  await shot('reddit-verified');
  step('Reddit board: admin approves and assigns, the poster adds the one link, the reply person ticks Replied, admin verifies');

  // 10. reset brings the seed back
  await page.goto(base + 'forum.html');
  await page.click('[data-act=reset]');
  await page.waitForSelector('.fo-item');
  assert.strictEqual(await page.locator('.fo-item').count(), 20);
  await page.goto(thread); await page.waitForSelector('.fo-item');
  step('reset restores the starting example');
  // a copy saved before roles existed: Vanio without the admin role and Gabriel missing get them back on load
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mh-forum-v2')); delete d.users['Vanio Antunes'].admin; delete d.users['Gabriel Mendes']; localStorage.setItem('mh-forum-v2', JSON.stringify(d)); });
  await page.goto(base + 'admin-forum.html?as=Vanio%20Antunes#/reddit');
  await page.waitForSelector('.fo-rd-stages');
  assert.strictEqual(await page.locator('.fo-tabs a', { hasText: 'Reddit admin' }).count(), 1, 'old saved data still gets the admin');
  await page.click('.fo-rd-stages [data-id=assign]');
  assert.ok(/Gabriel Mendes/.test(await page.locator('.fo-load').innerText()), 'Gabriel joins the team list');
  step('older saved data is upgraded: Vanio is admin, Gabriel is on the team');

  assert.deepStrictEqual(errors, [], 'page errors: ' + errors.join(' | '));
  console.log('forum e2e: all ' + 14 + ' stages pass · screenshots in ' + OUT);
  await browser.close(); server.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
