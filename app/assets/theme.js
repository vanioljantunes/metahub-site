// MetaHub redesign: the part of the theme CSS can't reach. The mirrored markup carries gradients,
// saturated "neon" borders and large radii in inline styles and one-off classes; sweep them once
// the page is parsed, and again for nodes added later (search results, dialogs).
(function () {
  var dark = document.documentElement.classList.contains('dark');
  var LINE = dark ? '#232a38' : '#d3dae7';
  function hsl(c) { // [h, s, l, alpha] of an rgb()/rgba() string
    var m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (!m) return null;
    var r = m[1] / 255, g = m[2] / 255, b = m[3] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) {
      var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
    }
    return [h, s, l, m[4] == null ? 1 : +m[4]];
  }
  function saturated(c) { var v = hsl(c); return !!v && v[3] >= 0.15 && v[1] > 0.45 && v[2] > 0.2 && v[2] < 0.85; } // neon category colours
  function teal(c) { var v = hsl(c); return !!v && v[0] >= 150 && v[0] <= 190; }
  var BG = dark ? '#090c14' : '#ffffff', CARD = dark ? '#121724' : '#ffffff';
  var TEXT2 = dark ? '#9aa3b2' : '#4b5468', ACCENT = dark ? '#56c5ad' : '#090c14', INK = dark ? '#142a22' : '#ffffff';
  // the navy dark palette is itself blue-tinted: surfaces already on a theme token are left alone
  var TOKENS = {};
  if (dark) {
    var probe = document.createElement('i');
    document.documentElement.appendChild(probe);
    ['hsl(var(--background))', 'hsl(var(--card))', 'hsl(var(--muted))', 'hsl(var(--secondary))', 'hsl(var(--accent))',
     'hsl(var(--sidebar-background))', 'hsl(var(--sidebar-accent))', 'hsl(var(--border))', 'var(--mh-bg)', 'var(--mh-side)',
     'var(--mh-card)', 'var(--mh-hover)', 'var(--mh-active)', 'var(--mh-line)'].forEach(function (v) {
      probe.style.backgroundColor = v; TOKENS[getComputedStyle(probe).backgroundColor] = 1;
    });
    probe.remove();
  }
  function onToken(c) { return !!TOKENS[c]; }
  function fix(el) {
    if (el.closest('svg') || el.tagName === 'IMG' || el.tagName === 'VIDEO') return;
    // own components are styled on the tokens directly; selected states keep their colour
    if (el.closest('.mc-page, .lt-page, .mh-as-result, .mh-as-claimed') || el.matches('[aria-pressed="true"], [aria-current="true"]')) return;
    var cs = getComputedStyle(el);
    var bi = cs.backgroundImage;
    if ((bi.indexOf('gradient') !== -1 && bi.indexOf('url(') === -1) || bi.indexOf('data:image/svg') !== -1) {
      el.style.backgroundImage = 'none';
      // a button whose only fill was the gradient becomes a solid, desaturated primary button
      var clear = (hsl(cs.backgroundColor) || [0, 0, 0, 0])[3] < 0.1;
      if (clear && el.matches('a, button, [role="button"]') && bi.indexOf('gradient') !== -1 && el.offsetHeight <= 56) { el.style.backgroundColor = ACCENT; el.style.color = INK; }
    }
    // off-palette blue-tinted dark surfaces -> the navy background or card
    var bg = hsl(cs.backgroundColor);
    if (dark && bg && !onToken(cs.backgroundColor) && bg[3] > 0.5 && bg[2] < 0.22 && bg[1] > 0.2 && bg[0] > 190 && bg[0] < 260) el.style.backgroundColor = bg[2] < 0.09 ? BG : CARD;
    // neon text: turquoise -> the muted accent, any other saturated hue -> secondary text
    if (saturated(cs.color) && !el.closest('a[href], button')) el.style.color = teal(cs.color) ? ACCENT : TEXT2;
    var rad = parseFloat(cs.borderTopLeftRadius);
    if (rad > 10 && cs.borderTopLeftRadius.indexOf('%') === -1) {
      var circle = Math.abs(el.offsetWidth - el.offsetHeight) < 2 && rad >= el.offsetWidth / 2 - 1;
      if (!circle) el.style.borderRadius = '8px';
    }
    ['Top', 'Right', 'Bottom', 'Left'].forEach(function (side) {
      if (parseFloat(cs['border' + side + 'Width']) > 0 && saturated(cs['border' + side + 'Color'])) el.style['border' + side + 'Color'] = LINE;
    });
  }
  function sweep(root) { if (root.nodeType !== 1) return; fix(root); root.querySelectorAll('*').forEach(fix); }
  function run() {
    // theme toggle (sidebar sun/moon): remembered, applied in <head> before paint, reload re-sweeps colours
    document.querySelectorAll('.mh-theme').forEach(function (b) {
      b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b.addEventListener('click', function () { localStorage.setItem('mh-theme', dark ? 'light' : 'dark'); location.reload(); });
    });
    // embedded videos with an off-system poster (blue, all caps): neutral cover, real player on click
    document.querySelectorAll('iframe[src*="hotmart"]').forEach(function (f) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'mh-video-cover';
      btn.innerHTML = '<b></b><span>▶ Play video</span>';
      btn.firstChild.textContent = f.title || 'Watch the video';
      f.replaceWith(btn);
      btn.addEventListener('click', function () { btn.replaceWith(f); });
    });
    sweep(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) { m.addedNodes.forEach(sweep); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
