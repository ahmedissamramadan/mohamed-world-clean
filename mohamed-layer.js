/*!
 * عالم محمد — طبقة محمد (Mohamed layer) v1
 *
 * ملف واحد بيشتغل في كل صفحات الموقع. الكلام كله في assets/mohamed-lines.json
 * وده الملف الوحيد اللي بيتعدل لما نضيف ألعاب.
 *
 * الإيقاف الكامل: غيّر enabled لـ false في السطر اللي تحت.
 * ساعتها الطبقة مش هتظهر في أي صفحة، ومش هتحمّل أي ملف تاني.
 *
 * التوصيل في أي لعبة: سطر واحد قبل </body>:
 *   <script src="../assets/mohamed-layer.js" defer></script>
 * وممكن تحديد اللعبة يدوي: data-game="penalty-shootout"
 */
(function () {
  'use strict';

  var MOHAMED_LAYER = {
    enabled: true,              // ← المفتاح الوحيد
    content: 'mohamed-lines.js',
    pillVisibleMs: 6000
  };

  if (!MOHAMED_LAYER.enabled) return;

  var script = document.currentScript;
  var base = (script && script.src ? script.src : location.href)
    .replace(/[?#].*$/, '')
    .replace(/[^/]*$/, '');

  var gameId = (script && script.getAttribute('data-game')) || guessGame();

  function guessGame() {
    var parts = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (parts.length && /\.html?$/i.test(parts[parts.length - 1])) parts.pop();
    if (!parts.length) return 'home';
    return parts[parts.length - 1];
  }

  // ── أدوات صغيرة ────────────────────────────────────────────────
  var AR_DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };

  function toLatin(s) {
    return String(s || '').replace(/[٠-٩]/g, function (d) { return AR_DIGITS[d]; });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function pick(list, memory, key) {
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    var last = memory[key];
    var i = Math.floor(Math.random() * list.length);
    if (list.length > 2 && i === last) i = (i + 1) % list.length;
    memory[key] = i;
    return list[i];
  }

  // الأرقام في الموقع مكتوبة عربي (٤-٣)، فالطبقة بتكتبها عربي كمان
  function arNum(v) {
    return String(v == null ? '' : v).replace(/[0-9]/g, function (d) {
      return '٠١٢٣٤٥٦٧٨٩'.charAt(Number(d));
    });
  }

  function fill(str, vars) {
    return String(str || '').replace(/\{(\w+)\}/g, function (m, k) {
      return vars[k] != null ? vars[k] : '';
    });
  }

  var memory = {};

  // ── الستايل ────────────────────────────────────────────────────
  var CSS = ''
    + '@keyframes mhlPulseRing {'
    + '  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(245, 197, 66, 0.5); }'
    + '  70% { transform: scale(1); box-shadow: 0 0 0 10px rgba(245, 197, 66, 0); }'
    + '  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(245, 197, 66, 0); }'
    + '}'
    + '@keyframes mhlBubblePop {'
    + '  0% { opacity: 0; transform: translateY(10px) scale(0.92); }'
    + '  60% { opacity: 1; transform: translateY(-2px) scale(1.02); }'
    + '  100% { opacity: 1; transform: translateY(0) scale(1); }'
    + '}'
    + '.mhl-pill{position:fixed;left:10px;bottom:12px;z-index:70;display:flex;align-items:flex-end;gap:8px;'
    + 'pointer-events:none;font-family:var(--font-ar,system-ui,sans-serif);direction:rtl}'
    + '.mhl-pill[hidden]{display:none}'
    + '.mhl-face-btn{pointer-events:auto;flex:0 0 auto;width:48px;height:48px;border-radius:50%;padding:0;'
    + 'border:2px solid var(--gold,#f5c542);background:#12141c;box-shadow:0 6px 18px rgba(0,0,0,.55);cursor:pointer;'
    + 'overflow:hidden;line-height:0;'
    + 'animation: mhlPulseRing 3.2s cubic-bezier(0.4, 0, 0.6, 1) infinite;'
    + 'transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)}'
    + '.mhl-face-btn:active .mhl-face{transform:scale(.96)}'
    + '.mhl-face{width:100%;height:100%;object-fit:cover;display:block;'
    + 'transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)}'
    + '.mhl-bubble{pointer-events:none;max-width:212px;background:rgba(8,9,13,.94);border:1px solid var(--border,rgba(245,197,66,.24));'
    + 'border-radius:12px 12px 12px 4px;padding:8px 10px;color:var(--text,#f8f6f0);font-size:13px;line-height:1.5;'
    + 'box-shadow:0 8px 22px rgba(0,0,0,.5);opacity:0;transform:translateY(4px);transition:opacity .18s ease,transform .18s ease}'
    + '.mhl-bubble.on{opacity:1;transform:none;animation: mhlBubblePop 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards}'
    + '.mhl-bubble b{color:var(--gold,#f5c542);font-weight:700}'
    + '.mhl-result{margin-top:14px;padding-top:14px;border-top:1px dashed var(--border,rgba(245,197,66,.24));'
    + 'font-family:var(--font-ar,system-ui,sans-serif);direction:rtl;text-align:right}'
    + '.mhl-result-head{display:flex;align-items:center;gap:10px;margin-bottom:8px}'
    + '.mhl-result-head img{width:44px;height:44px;border-radius:50%;border:2px solid var(--gold,#f5c542);'
    + 'object-fit:cover;background:#12141c;flex:0 0 auto}'
    + '.mhl-who{display:flex;flex-direction:column;line-height:1.2}'
    + '.mhl-name{color:var(--gold,#f5c542);font-weight:700;font-size:14px}'
    + '.mhl-role{color:var(--text-muted,#b4b7c5);font-size:11px}'
    + '.mhl-result-line{margin:0 0 12px;color:var(--text,#f8f6f0);font-size:15px;line-height:1.65;font-weight:700}'
    + '.mhl-share{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;padding:12px 14px;'
    + 'border-radius:12px;border:1px solid var(--gold,#f5c542);background:linear-gradient(180deg,rgba(245,197,66,.18),rgba(245,197,66,.06));'
    + 'color:var(--gold,#f5c542);font-family:var(--font-ar,system-ui,sans-serif);font-size:15px;font-weight:700;cursor:pointer}'
    + '.mhl-share:active{transform:scale(.99)}'
    + '.mhl-note{margin:8px 0 0;color:var(--text-muted,#b4b7c5);font-size:11px;text-align:center;min-height:14px}'
    + '@media (prefers-reduced-motion:reduce){.mhl-bubble{transition:none}}'
    + '@media (min-width:768px){.mhl-pill{left:18px;bottom:18px}.mhl-bubble{max-width:250px;font-size:14px}'
    + '.mhl-result-line{font-size:16px}}';

  function injectStyle() {
    var s = document.createElement('style');
    s.setAttribute('data-mohamed-layer', 'style');
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // ── الواجهة ────────────────────────────────────────────────────
  var ui = null;

  function buildPill(entry) {
    var wrap = el('div', 'mhl-pill');
    wrap.setAttribute('aria-live', 'polite');

    var btn = el('button', 'mhl-face-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'محمد — اضغط تسمع تعليقه');

    var img = el('img', 'mhl-face');
    img.alt = 'محمد';
    img.decoding = 'async';
    btn.appendChild(img);

    var bubble = el('div', 'mhl-bubble');
    var line = el('p');
    line.style.margin = '0';
    bubble.appendChild(line);

    wrap.appendChild(btn);
    wrap.appendChild(bubble);
    document.body.appendChild(wrap);

    ui = {
      wrap: wrap, btn: btn, img: img, bubble: bubble, line: line,
      faces: entry.faces || {},
      entry: entry,
      hideTimer: 0
    };

    btn.addEventListener('click', function () {
      say(pick(entry.reactions && entry.reactions.tap, memory, 'tap'));
    });

    return ui;
  }

  function faceUrl(name) {
    return base + (name || 'face-smile.webp');
  }

  function setFace(kind) {
    if (!ui) return;
    var file = ui.faces[kind] || ui.faces.idle || 'face-smile.webp';
    if (ui.img.getAttribute('src') !== faceUrl(file)) ui.img.src = faceUrl(file);
  }

  function say(text) {
    if (!ui || !text) return;
    ui.line.textContent = text;
    ui.bubble.classList.add('on');
    clearTimeout(ui.hideTimer);
    ui.hideTimer = setTimeout(function () {
      if (ui) ui.bubble.classList.remove('on');
    }, MOHAMED_LAYER.pillVisibleMs);
  }

  function react(kind) {
    if (!ui) return;
    setFace(kind);
    var pool = (ui.entry.reactions && ui.entry.reactions[kind]) || null;
    var line = pick(pool, memory, 'r:' + kind);
    if (line) say(line);
  }

  // ── شاشة النتيجة ───────────────────────────────────────────────
  // isVisible بتشوف العنصر نفسه. بعض الألعاب بتخفي الشاشة بـ opacity على الأب،
  // فبنشوف كمان الأب بـ checkVisibility قبل ما نصدّق أي رقم.
  function isShown(node) {
    if (!node) return false;
    if (typeof node.checkVisibility === 'function') {
      try {
        if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
      } catch (e) { /* لو المتصفح مش فاهم الخيارات، نكمل بالفحص القديم */ }
    }
    return isVisible(node);
  }

  function isVisible(node) {
    if (!node || !node.getBoundingClientRect) return false;
    var r = node.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return false;
    var st = getComputedStyle(node);
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.05;
  }

  var lastResultKey = '';

  function candidateText(entry) {
    var nodes = document.querySelectorAll('[id*="final"],[class*="final"],[class*="overlay"],[class*="result"],[id*="end"],[class*="end"],[id*="over"],[class*="over"]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.closest && n.closest('.mhl-result,.mhl-pill')) continue; // صندوق محمد نفسه مش نتيجة اللعبة
      if (!isVisible(n)) continue;
      var t = (n.innerText || '').trim();
      if (t.length < 8 || t.length > 400) continue;
      // لو اللعبة بتعلن رقم نتيجتها، الرقم لازم يبان جوه النص ده.
      // بيمنع إن شاشة الشرح اللي فيها كلمة «نتيجة» تتقرا على إنها نهاية اللعب.
      var spec = entry && entry.rating;
      if (spec && spec.sel) {
        var scoreEl = document.querySelector(spec.sel);
        if (!scoreEl || !isShown(scoreEl)) continue;
        var scoreTxt = (scoreEl.innerText || '').trim();
        if (scoreTxt && t.indexOf(scoreTxt) === -1) continue;
      }
      var hasScore = /\d+\s*[-–—]\s*\d+/.test(toLatin(t));
      var hasVerdict = /(كسبت|فزت|خسرت|تعادل|انتهت|نتيجة|النتيجة|نتيجتك|مبروك|حظ|خلصت|انتهى)/.test(t);
      var hasRetry = /(جرّب تاني|العب تاني|من جديد|إعادة|تاني)/.test(t);
      if (hasScore || hasVerdict || (hasRetry && /\d/.test(toLatin(t)))) return { node: n, text: t };
    }
    return null;
  }

  // ── تقييم اللعبة من الرقم اللي هي بتعرضه ────────────────────────
  // اللعبة اللي نتيجتها في عنصر معروف بتقول عليه في mohamed-lines.js:
  // rating: { sel, max } أو { sel, totalSel } أو { sel, pct }.
  // لو مفيش رقم مقروء، بنسيبها على done. مفيش تخمين.
  function firstNumber(text) {
    var m = toLatin(text).match(/\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  function ratingPct(spec) {
    if (!spec || !spec.sel) return null;
    var node = document.querySelector(spec.sel);
    if (!node || !isShown(node)) return null;
    var raw = toLatin(node.innerText || '');
    var got = null, total = null;
    if (spec.totalSel) {
      var totalNode = document.querySelector(spec.totalSel);
      got = firstNumber(raw);
      total = totalNode ? firstNumber(totalNode.innerText || '') : null;
    } else {
      var pair = raw.match(/(\d+(?:\.\d+)?)\s*(?:\/|من)\s*(\d+(?:\.\d+)?)/);
      if (pair) {
        got = Number(pair[1]);
        total = Number(pair[2]);
      } else {
        var pc = raw.match(/(\d+(?:\.\d+)?)\s*[%٪]/);
        if (pc) { got = Number(pc[1]); total = 100; }
        else { got = firstNumber(raw); total = spec.max; }
      }
    }
    if (got === null || !total || total <= 0) return null;
    return Math.max(0, Math.min(1, got / total));
  }

  function band(scores, text, entry) {
    if (scores) {
      var d = scores.me - scores.opp;
      if (d >= 3) return 'win_big';
      if (d > 0) return 'win';
      if (d === 0) return 'draw';
      if (d <= -3) return 'loss_big';
      return 'loss';
    }
    if (/كسبت|فزت|مبروك/.test(text)) return 'win';
    if (/خسرت|حظ/.test(text)) return 'loss';
    var pct = ratingPct(entry && entry.rating);
    if (pct !== null) return pct >= 0.6 ? 'win' : 'loss';
    return 'done';
  }

  function parseScore(text) {
    var m = toLatin(text).match(/(\d+)\s*[-–—]\s*(\d+)/);
    if (!m) return null;
    return { me: Number(m[1]), opp: Number(m[2]) };
  }

  function showResult(node, text) {
    var entry = ui && ui.entry;
    if (!entry) return;
    var key = text.slice(0, 120);
    if (key === lastResultKey) return;
    lastResultKey = key;

    var scores = parseScore(text);
    var b = band(scores, text, entry);
    var pool = (entry.bands && entry.bands[b]) || (entry.bands && entry.bands.done) || null;
    var item = pick(pool, memory, 'b:' + b);
    if (!item) return;

    var vars = {
      me: scores ? arNum(scores.me) : '',
      opp: scores ? arNum(scores.opp) : '',
      site: (window.MOHAMED_SITE_URL || ''),
      game: (entry.title || document.title || '')
    };

    var host = node.querySelector('.card') || node;
    var old = host.querySelector('.mhl-result');
    if (old) old.remove();

    var box = el('div', 'mhl-result');

    var head = el('div', 'mhl-result-head');
    var face = el('img');
    face.src = faceUrl((ui.faces && ui.faces[b]) || (ui.faces && ui.faces.idle) || 'face-smile.webp');
    face.alt = 'محمد';
    var who = el('div', 'mhl-who');
    who.appendChild(el('span', 'mhl-name', 'محمد'));
    who.appendChild(el('span', 'mhl-role', 'بيعلّق على نتيجتك'));
    head.appendChild(face);
    head.appendChild(who);

    var lineEl = el('p', 'mhl-result-line', fill(item.line, vars));

    var btn = el('button', 'mhl-share', 'شارك نتيجتك');
    btn.type = 'button';

    var note = el('p', 'mhl-note');

    box.appendChild(head);
    box.appendChild(lineEl);
    box.appendChild(btn);
    box.appendChild(note);

    var restart = host.querySelector('#restart-btn') || host.querySelector('button');
    if (restart && restart.parentNode === host) host.insertBefore(box, restart);
    else host.appendChild(box);

    btn.addEventListener('click', function () {
      var share = fill(item.share, vars);
      var url = (window.MOHAMED_SITE_URL || '');
      var full = share + (url ? '\n' + url : '');
      if (navigator.share) {
        navigator.share({ text: full }).catch(function () { copy(full, note); });
      } else {
        copy(full, note);
      }
    });

    if (ui.wrap) ui.wrap.hidden = true;
    setFace(b);
  }

  function copy(text, note) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    if (note) note.textContent = ok ? 'اتنسخ. ابعتها لأي حد.' : 'مش عارف أنسخ، خد اللينك من فوق.';
  }

  // ── متابعة اللعب ───────────────────────────────────────────────
  var lastMe = null, lastOpp = null, lastReactionAt = 0;

  function readLiveScore() {
    var nodes = document.querySelectorAll('header, [class*="score"], [class*="hud"]');
    for (var i = 0; i < nodes.length; i++) {
      var t = toLatin(nodes[i].innerText || '');
      var m = t.match(/إنت\s*(\d+)\s*[-–—]\s*(\d+)/) || t.match(/(\d+)\s*[-–—]\s*(\d+)\s*الخصم/);
      if (m) return { me: Number(m[1]), opp: Number(m[2]) };
    }
    return null;
  }

  function checkLive() {
    var s = readLiveScore();
    if (!s) return;
    if (lastMe === null) { lastMe = s.me; lastOpp = s.opp; return; }
    var now = Date.now();
    if (now - lastReactionAt < 2200) return;
    if (s.me > lastMe) { react('goal'); lastReactionAt = now; }
    else if (s.opp > lastOpp) { react('conceded'); lastReactionAt = now; }
    lastMe = s.me; lastOpp = s.opp;
  }

  var scheduled = false;
  function onMutation() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      try {
        checkLive();
        var found = candidateText(ui && ui.entry);
        if (found) {
          showResult(found.node, found.text);
        } else if (lastResultKey) {
          lastResultKey = '';
          if (ui && ui.wrap) ui.wrap.hidden = false;
          setFace('idle');
        }
      } catch (e) { /* الطبقة ما تكسرش اللعبة */ }
    }, 220);
  }

  // ── التشغيل ────────────────────────────────────────────────────
  function boot(content) {
    if (!content || content.enabled === false) return;
    var entry = (content.games && content.games[gameId]) || content.generic;
    if (!entry) return;
    if (content.siteUrl) window.MOHAMED_SITE_URL = content.siteUrl;
    if (!entry.faces && content.faces) entry.faces = content.faces;

    injectStyle();
    buildPill(entry);
    setFace('idle');

    if (entry.brief) {
      setTimeout(function () { say(fill(entry.brief, { site: content.siteUrl || '' })); }, 900);
    }

    new MutationObserver(onMutation).observe(document.body, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style']
    });

    setTimeout(checkLive, 1200);
  }

  function fail() { /* fail closed */ }

  function loadContent(done) {
    var s = document.createElement('script');
    s.src = base + MOHAMED_LAYER.content;
    s.onload = function () { done(window.MOHAMED_LINES || null); };
    s.onerror = function () { done(null); };
    document.head.appendChild(s);
  }

  try {
    loadContent(function (content) {
      if (!content) return fail();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { boot(content); });
      } else {
        boot(content);
      }
    });
  } catch (e) { fail(); }
})();
