// Discover your Rank: makes the captured MetaRank Assessment dialog work like the live one.
// The mirror saved the page with the dialog open and the body locked (pointer-events: none), so
// nothing could be clicked. Here: page unlocked, dialog closed until "Start assessment", X / Escape
// / outside click close it (answers kept while the page is open), Yes/Maybe/No, Back/Next across
// the five domains, then the result with the live app's scoring (MetaRankMedal chunk).
(function () {
  var dialog = document.querySelector('[role="dialog"]');
  if (!dialog || !window.MH_ASSESSMENT) return;
  var D = window.MH_ASSESSMENT;
  var overlay = dialog.previousElementSibling && dialog.previousElementSibling.matches('[data-state]') ? dialog.previousElementSibling
    : document.querySelector('.fixed.inset-0[data-state]');
  var body = document.body;

  // ---- unlock the page the snapshot froze ----
  body.style.pointerEvents = ''; body.removeAttribute('data-scroll-locked');
  document.querySelectorAll('[data-aria-hidden="true"]').forEach(function (el) {
    if (el !== overlay) { el.removeAttribute('aria-hidden'); el.removeAttribute('data-aria-hidden'); }
  });

  function setOpen(open) {
    [dialog, overlay].forEach(function (el) { if (!el) return; el.setAttribute('data-state', open ? 'open' : 'closed'); el.hidden = !open; });
    body.style.overflow = open ? 'hidden' : '';
    if (open) dialog.focus();
  }

  // ---- captured pieces of the dialog ----
  var counter = dialog.querySelector('#' + CSS.escape(dialog.getAttribute('aria-describedby')));
  var steps = [].slice.call(dialog.querySelectorAll('button[title]'));
  var domainP = [].slice.call(dialog.querySelectorAll('p')).find(function (p) { return /^Domain 1 of 5$/.test(p.textContent.trim()); });
  var domainTitle = domainP.nextElementSibling, domainDesc = domainTitle.nextElementSibling;
  var headerBox = domainP.parentElement;
  var answerBtns = [].slice.call(dialog.querySelectorAll('button[aria-pressed]'));
  var qCard = answerBtns[0].parentElement.parentElement, qList = qCard.parentElement;
  var qTemplate = qCard.cloneNode(true);
  var navBtns = [].slice.call(dialog.querySelectorAll('button')).filter(function (b) { return /^(Back|Next)$/.test(b.textContent.trim()); });
  var back = navBtns[0], next = navBtns[1];
  var nextLabel = [].slice.call(next.childNodes).find(function (n) { return n.nodeType === 3 && n.textContent.trim(); });
  var howBtn = [].slice.call(dialog.querySelectorAll('button')).find(function (b) { return b.textContent.trim() === 'How does this work?'; });

  var answers = D.map(function () { return [null, null, null, null]; });
  var step = 0; // 0..4 domains, 5 = result

  var about = document.createElement('div');
  about.className = 'mh-as-about'; about.hidden = true;
  about.innerHTML = '<b>About the assessment</b><p>20 questions across 5 domains. Answer according to what you can do today.</p>' +
    '<p>Choose Yes, Maybe or No for each skill. You can review your answers before confirming your rank.</p>' +
    '<p>Only “Yes” answers count toward your domain level: 0–1 = Beginner, 2 = Intermediate, 3 = Advanced, 4 = Master.</p>' +
    '<p>Your five domain levels determine your MetaRank. Skills answered Maybe or No guide lesson recommendations. This is a self-assessment, not a certification.</p>' +
    '<p>Closing this window keeps your answers while this page remains open.</p>';
  howBtn.after(about);
  howBtn.addEventListener('click', function () { about.hidden = !about.hidden; });

  var result = document.createElement('div');
  result.className = 'mh-as-result'; result.hidden = true;
  qList.after(result);

  // ---- scoring, as in the live app ----
  var RANK = { 1: 'Rookie', 2: 'Junior', 3: 'Senior', 4: 'Master' };
  var LEVEL = ['Beginner', 'Intermediate', 'Advanced', 'Master'];
  function level(a) { var y = a.filter(function (x) { return x === 'yes'; }).length; return y >= 4 ? 3 : y === 3 ? 2 : y === 2 ? 1 : 0; }
  function metarank() { var t = answers.reduce(function (s, a) { return s + level(a) + 1; }, 0); return t <= 5 ? 1 : t <= 10 ? 2 : t <= 15 ? 3 : 4; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function renderQuestions() {
    [].slice.call(qList.children).forEach(function (n) { n.remove(); });
    D[step].questions.forEach(function (text, qi) {
      var card = qTemplate.cloneNode(true);
      var num = card.querySelector('span');
      num.textContent = (qi + 1) + '.';
      if (num.nextSibling) num.nextSibling.textContent = text; else num.after(text);
      card.querySelectorAll('button[aria-pressed]').forEach(function (b) {
        var val = b.textContent.trim().toLowerCase();
        b.dataset.answer = val;
        b.setAttribute('aria-pressed', String(answers[step][qi] === val));
        b.addEventListener('click', function () { answers[step][qi] = val; render(); });
      });
      qList.appendChild(card);
    });
  }

  function render() {
    var done = answers.reduce(function (s, a) { return s + a.filter(Boolean).length; }, 0);
    counter.textContent = done + '/20 answered';
    var isResult = step === 5;
    headerBox.hidden = isResult; qList.hidden = isResult; result.hidden = !isResult;
    steps.forEach(function (b, i) {
      var label = b.querySelector('span');
      var complete = answers[i].every(Boolean);
      b.dataset.state = i === step ? 'current' : complete ? 'done' : 'todo';
      label.className = 'hidden sm:inline text-xs font-medium transition-colors ' +
        (i === step ? 'text-foreground' : complete ? 'text-primary' : 'text-muted-foreground/40 group-hover:text-muted-foreground/60');
    });
    if (!isResult) {
      domainP.textContent = 'Domain ' + (step + 1) + ' of 5';
      domainTitle.textContent = D[step].title;
      domainDesc.textContent = D[step].description;
      renderQuestions();
      back.disabled = step === 0;
      next.disabled = !answers[step].every(Boolean);
      nextLabel.textContent = step === 4 ? 'View Results' : 'Next';
      next.style.display = '';
    } else {
      var r = metarank();
      result.innerHTML = '<p class="mh-as-eyebrow">Your Result</p>' +
        '<img src="assets/medals/metarank-' + RANK[r].toLowerCase() + '.webp" alt="MetaRank ' + r + ' · ' + RANK[r] + '" width="120" height="150">' +
        '<h3>MetaRank ' + r + ' · ' + RANK[r] + '</h3><ul>' + D.map(function (d, i) {
          return '<li><span>' + esc(d.title) + '</span><b>' + LEVEL[level(answers[i])] + '</b></li>';
        }).join('') + '</ul><div class="mh-as-actions"><button type="button" data-act="review">Review Answers</button>' +
        '<button type="button" data-act="claim">Claim Your MetaRank</button></div>' +
        '<p class="mh-as-note">After confirming, your MetaRank stays on the MetaRank page</p>';
      back.disabled = false; next.style.display = 'none';
    }
  }

  result.addEventListener('click', function (e) {
    var act = e.target.dataset && e.target.dataset.act;
    if (act === 'review') { step = 0; render(); }
    if (act === 'claim') { // replica: kept in this browser instead of the account
      localStorage.setItem('mh-metarank-result', JSON.stringify({ rank: metarank(), at: Date.now() }));
      setOpen(false); showClaimed();
    }
  });
  back.addEventListener('click', function () { if (step > 0) { step--; render(); } });
  next.addEventListener('click', function () { if (!next.disabled) { step++; render(); dialog.scrollTop = 0; } });
  steps.forEach(function (b, i) { b.addEventListener('click', function () { step = i; render(); }); });

  // close: X, Escape, click outside
  var closeBtn = [].slice.call(dialog.querySelectorAll('button')).find(function (b) { return b.textContent.trim() === 'Close'; });
  closeBtn.addEventListener('click', function () { setOpen(false); });
  if (overlay) overlay.addEventListener('click', function () { setOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dialog.hidden) setOpen(false); });

  var start = [].slice.call(document.querySelectorAll('main button')).find(function (b) { return /Start assessment|Retake/.test(b.textContent); });
  if (start) start.addEventListener('click', function () { setOpen(true); });

  function showClaimed() { // the hub's "Your MetaRank" card: medal, rank and when it was taken
    var saved = JSON.parse(localStorage.getItem('mh-metarank-result') || 'null');
    var me = document.querySelector('.mr-me');
    if (!saved || !me || !start) return;
    var name = RANK[saved.rank];
    me.querySelector('.mr-me-medal').classList.remove('is-empty');
    me.querySelector('.mr-me-medal img').src = 'assets/medals/metarank-' + name.toLowerCase() + '.webp';
    me.querySelector('.mr-me-medal img').alt = 'MetaRank ' + saved.rank + ' medal';
    me.querySelector('h2').textContent = 'Your MetaRank: MetaRank ' + saved.rank + ' · ' + name;
    me.querySelector('.mr-me-text').innerHTML = 'Assessed on ' + new Date(saved.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) +
      '. <a href="metarank.html#metarank-' + saved.rank + '">Go to your rank\'s videos →</a>';
    start.textContent = 'Retake assessment';
  }

  setOpen(false);
  render();
  showClaimed();
})();
