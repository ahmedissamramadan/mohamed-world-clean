// كورة محمد · طبقة العرض. بتاخد الداتا وتكتب صفحات HTML ثابتة.
import fs from 'node:fs';
import path from 'node:path';

const AR_WEEKDAY = { Sun: 'الأحد', Mon: 'الاثنين', Tue: 'الثلاثاء', Wed: 'الأربعاء', Thu: 'الخميس', Fri: 'الجمعة', Sat: 'السبت' };
const AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function arDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const wd = AR_WEEKDAY[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()]];
  return `${wd} ${d} ${AR_MONTH[m - 1]}`;
}

function dayLabel(key, todayKey) {
  const [y, m, d] = key.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const today = Date.UTC(ty, tm - 1, td);
  const diff = Math.round((base - today) / 86400000);
  if (diff === 0) return 'النهاردة';
  if (diff === 1) return 'بكرة';
  if (diff === -1) return 'امبارح';
  return arDate(key);
}

function roundAr(r) {
  if (!r) return '';
  const map = {
    'Round of 16': 'دور الـ16', 'Round of 32': 'دور الـ32', 'Quarter-finals': 'ربع النهائي',
    'Semi-finals': 'نصف النهائي', 'Final': 'النهائي', 'Third place': 'المركز التالت',
  };
  if (map[r]) return map[r];
  let m = r.match(/^Round\s+(\d+)$/i); if (m) return `الجولة ${m[1]}`;
  m = r.match(/^Matchday\s+(\d+)$/i); if (m) return `الجولة ${m[1]}`;
  m = r.match(/^Group\s+(.+)$/i); if (m) return `المجموعة ${m[1]}`;
  m = r.match(/^Round\s+EC$/i); if (m) return 'دور تمهيدي';
  return r;
}

const statusAr = (s) => ({
  scheduled: 'لم تبدأ', live: 'جارية', finished: 'خلصت', postponed: 'مؤجلة', canceled: 'ملغية', cancelled: 'ملغية',
}[s] || '');

function formatTime(timeLocal) {
  const match = /^(\d{2}):(\d{2})$/.exec(timeLocal || '');
  if (!match) return timeLocal || '';
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 > 23 || minute > 59) return timeLocal;
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${match[2]} ${hour24 < 12 ? 'ص' : 'م'}`;
}

function timeHtml(m) {
  if (m.status === 'finished' && m.score) return `<span class="result"><span class="score">${m.score.home} - ${m.score.away}</span><span class="kick">${esc(formatTime(m.time_local))}</span></span>`;
  if (m.status === 'live' && m.score) return `<span class="score live">${m.score.home} - ${m.score.away}</span>`;
  return `<span class="kick">${esc(formatTime(m.time_local))}</span>`;
}

function teamHtml(name, latin, known) {
  return known ? `<span class="t">${esc(name)}</span>` : `<span class="t lat" dir="ltr">${esc(latin)}</span>`;
}

const CSS = `
:root{--ink:#07070a;--ink2:#0e0e14;--ink3:#15151d;--red:#c8102e;--red2:#7a0a1b;--gold:#e9c25c;--fg:#f4f4f6;--dim:#9a9aa8;--line:#26262f}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--ink);color:var(--fg);font-family:Cairo,system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;line-height:1.7;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}
.wrap{max-width:960px;margin:0 auto;padding:0 16px}
header.top{position:sticky;top:0;z-index:20;background:rgba(7,7,10,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;gap:14px;height:56px}
.brand{font-weight:900;font-size:19px;letter-spacing:-.2px;white-space:nowrap;flex:0 0 auto}
.brand b{color:var(--gold)}
nav.top-nav{display:flex;gap:14px;margin-inline-start:auto;font-size:14px;color:var(--dim);overflow-x:auto;white-space:nowrap;scrollbar-width:none}
nav.top-nav::-webkit-scrollbar{display:none}
nav.top-nav a{white-space:nowrap}
nav.top-nav a:hover{color:var(--fg)}
.hero{padding:26px 0 10px}
.hero h1{font-size:clamp(26px,6vw,40px);line-height:1.25;margin:0 0 8px;font-weight:900}
.hero p{color:var(--dim);margin:0;font-size:15px}
.hero .meta{margin-top:12px;font-size:13px;color:var(--dim);display:flex;flex-wrap:wrap;gap:10px}
.pill{background:var(--ink3);border:1px solid var(--line);border-radius:999px;padding:3px 11px;font-size:12px;color:var(--dim)}
.chips{display:flex;gap:8px;overflow:auto;padding:14px 0 6px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{white-space:nowrap;border:1px solid var(--line);background:var(--ink2);color:var(--dim);border-radius:999px;padding:7px 14px;font-size:13px;font-family:inherit;cursor:pointer}
.chip[aria-pressed="true"]{background:var(--red);border-color:var(--red);color:#fff;font-weight:700}
.day{margin:22px 0}
.day h2{font-size:15px;font-weight:700;color:var(--gold);margin:0 0 10px;display:flex;align-items:center;gap:10px}
.day h2 span.sub{color:var(--dim);font-weight:400;font-size:13px}
.card{background:var(--ink2);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.m{display:grid;grid-template-columns:64px 1fr auto;gap:10px;align-items:center;padding:13px 14px;border-bottom:1px solid var(--line)}
.m:last-child{border-bottom:0}
.m:hover{background:var(--ink3)}
.kick{font-variant-numeric:tabular-nums;font-weight:700;font-size:15px;color:var(--fg)}
.score{font-variant-numeric:tabular-nums;font-weight:900;font-size:16px;color:var(--gold)}
.score.live{color:var(--red);animation:pulse 1.6s infinite}
.result{display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0}
.result .kick{font-size:11px;white-space:nowrap;color:var(--dim)}
@keyframes pulse{50%{opacity:.45}}
.teams{display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-size:15px;font-weight:600;min-width:0}
.teams .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46%}
.teams .vs{color:var(--dim);font-weight:400;font-size:13px}
.lat{font-size:13px;font-weight:500;color:#cfcfda}
.mmeta{text-align:left;font-size:11.5px;color:var(--dim);line-height:1.5;white-space:nowrap}
.mmeta b{color:#c9c9d6;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin:10px 0 4px}
.lcard{background:var(--ink2);border:1px solid var(--line);border-radius:14px;padding:14px}
.lcard h3{margin:0 0 4px;font-size:16px;font-weight:800}
.lcard p{margin:0;font-size:12.5px;color:var(--dim)}
.lcard .n{color:var(--gold);font-weight:700}
.sec{margin:34px 0}
.sec h2{font-size:19px;font-weight:900;margin:0 0 12px}
.cta{background:linear-gradient(135deg,var(--red2),var(--ink2));border:1px solid var(--line);border-radius:16px;padding:18px}
.cta h2{margin:0 0 6px;font-size:18px}
.cta p{margin:0 0 12px;color:#e6d9d9;font-size:14px}
.btn{display:inline-block;background:var(--gold);color:#1a1206;font-weight:800;border-radius:10px;padding:9px 16px;font-size:14px}
.btn.ghost{background:transparent;color:var(--fg);border:1px solid var(--line)}
table.st{width:100%;border-collapse:collapse;font-size:13.5px;background:var(--ink2);border:1px solid var(--line);border-radius:14px;overflow:hidden}
table.st th{background:var(--ink3);color:var(--dim);font-weight:600;font-size:12px;padding:9px 8px;text-align:center}
table.st td{padding:9px 8px;border-top:1px solid var(--line);text-align:center;font-variant-numeric:tabular-nums}
table.st td.tn{text-align:right;font-weight:600}
table.st tr.me td{background:rgba(200,16,46,.10)}
.form{display:flex;gap:4px;margin-top:8px}
.f{width:20px;height:20px;border-radius:6px;font-size:11px;font-weight:700;display:grid;place-items:center;color:#fff}
.f.w{background:#1f7a3a}.f.d{background:#4b4b57}.f.l{background:#8a1c2b}
.empty{background:var(--ink2);border:1px dashed var(--line);border-radius:14px;padding:18px;color:var(--dim);font-size:14px}
article.story{max-width:720px}
article.story h1{font-size:clamp(24px,5vw,34px);line-height:1.3;margin:8px 0 10px}
article.story .lead{font-size:17px;color:#dedee6;margin:0 0 18px}
article.story h2{font-size:19px;margin:28px 0 8px;color:var(--gold)}
article.story p{margin:0 0 14px;font-size:16px;color:#e9e9ee}
article.story ul{padding-inline-start:20px;color:#e9e9ee}
article.story li{margin-bottom:6px}
.sources{margin-top:28px;border-top:1px solid var(--line);padding-top:14px;font-size:13px;color:var(--dim)}
.sources li{margin-bottom:4px;word-break:break-word}
footer{border-top:1px solid var(--line);margin-top:40px;padding:22px 0 40px;color:var(--dim);font-size:12.5px}
footer p{margin:0 0 8px}
.note{font-size:12.5px;color:var(--dim);margin-top:10px}
.crumb{font-size:12.5px;color:var(--dim);padding-top:16px}
.crumb a{color:var(--gold)}
@media(max-width:520px){
 .m{grid-template-columns:54px 1fr;row-gap:6px;padding:12px 12px}
 .kick{font-size:13px;white-space:nowrap}
 .mmeta{grid-column:1 / -1;text-align:right;white-space:normal;padding-top:2px}
 .teams .t{max-width:100%}
 .teams{gap:6px}
}
`;

function head(ctx, { title, desc, canonical, jsonld = [], extraHead = '', up = './' }) {
  const s = ctx.config.site;
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(s.brand)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:locale" content="ar_EG">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#07070a">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}assets/kora.css">
<link rel="alternate" type="application/rss+xml" title="جدول كورة محمد" href="${up}feed.xml">
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
${extraHead}
</head>`;
}

function nav(ctx, up = './') {
  return `<header class="top"><div class="wrap">
<a class="brand" href="${up}">كورة <b>محمد</b></a>
<nav class="top-nav">
<a href="${up}">جدول الأسبوع</a>
<a href="${up}#leagues">الدوريات</a>
<a href="${up}story/aboutrika/">حكايات اللاعبين</a>
<a href="${up}feed.xml">RSS</a>
</nav></div></header>`;
}

function footer(ctx, up = './') {
  return `<footer><div class="wrap">
<p><b>كورة محمد</b> صفحة متابعة كورة جوه مشروع عالم محمد.</p>
<p>الصفحة دي مش رسمية ومش تابعة لأي نادي أو اتحاد أو رابطة أو قناة. أسماء الأندية والبطولات ملك أصحابها، وبنستخدمها للتعريف بس.</p>
<p>المصدر: <a href="https://openfootapi.com" rel="nofollow noopener" target="_blank">OpenFoot API</a>. المواعيد بتوقيت القاهرة. أي خطأ في موعد أو قناة، ده مصدر البيانات مش جدول رسمي.</p>
<p><a href="${up}feed.xml">رابط RSS</a></p>
</div></footer></body></html>`;
}

function matchRow(ctx, m, up = './') {
  const tag = m.has_page ? 'a' : 'div';
  const href = m.has_page ? ` href="${up}match/${m.slug}/"` : '';
  return `<${tag} class="m" data-comp="${esc(m.comp_slug)}"${href}>
<div>${timeHtml(m)}</div>
<div class="teams">${teamHtml(m.home, m.home_latin, m.home_known)}<span class="vs">×</span>${teamHtml(m.away, m.away_latin, m.away_known)}</div>
<div class="mmeta"><b>${esc(m.comp_ar)}</b>${m.round ? ` · ${esc(roundAr(m.round))}` : ''}</div>
</${tag}>`;
}

function matchesByDay(matches) {
  const map = new Map();
  for (const m of matches) {
    if (!map.has(m.date_key)) map.set(m.date_key, []);
    map.get(m.date_key).push(m);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function renderIndex(ctx) {
  const s = ctx.config.site;
  const up = './';
  const upcoming = ctx.matches.filter((m) => m.date_key >= ctx.todayKey);
  const past = ctx.matches.filter((m) => m.date_key < ctx.todayKey).slice(-6);
  const days = matchesByDay(upcoming);
  const featured = ctx.matches.filter((m) => m.has_page && m.date_key > ctx.todayKey).slice(0, 8);
  const title = `جدول مباريات الأسبوع بالعربي ومواعيدها بتوقيت القاهرة | كورة محمد`;
  const desc = `جدول مباريات ${arDate(ctx.todayKey)} والأيام اللي جاية: الدوري المصري والإنجليزي والإسباني والإيطالي والألماني والفرنسي وأبطال أوروبا، بالمواعيد بتوقيت القاهرة والقناة الناقلة في مصر.`;
  const canonical = `${s.base_url}${s.section_path}/`;
  const jsonld = [{
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'جدول مباريات الأسبوع',
    itemListElement: upcoming.slice(0, 20).map((m, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'SportsEvent',
        name: `${m.home} × ${m.away}`,
        startDate: m.kickoff_utc,
        eventStatus: 'https://schema.org/EventScheduled',
        competitor: [
          { '@type': 'SportsTeam', name: m.home },
          { '@type': 'SportsTeam', name: m.away },
        ],
        superEvent: { '@type': 'SportsEvent', name: m.comp_ar },
        url: m.has_page ? `${s.base_url}${s.section_path}/match/${m.slug}/` : `${s.base_url}${s.section_path}/`,
      },
    })),
  }, {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: s.brand,
    url: `${s.base_url}${s.section_path}/`,
    inLanguage: 'ar',
  }];

  const chips = [`<button class="chip" aria-pressed="true" data-comp="all">كل الدوريات</button>`]
    .concat(ctx.config.competitions.map((c) => `<button class="chip" aria-pressed="false" data-comp="${c.slug}">${esc(c.name_ar)}</button>`))
    .join('');

  const daySections = days.map(([key, ms]) => `
<section class="day" data-day="${key}">
<h2>${esc(dayLabel(key, ctx.todayKey))} <span class="sub">${esc(arDate(key))} · ${ms.length} ${ms.length === 1 ? 'ماتش' : 'ماتشات'}</span></h2>
<div class="card">${ms.map((m) => matchRow(ctx, m, up)).join('')}</div>
</section>`).join('');

  const leagueCards = ctx.config.competitions.map((c) => {
    const count = ctx.matches.filter((m) => m.comp_slug === c.slug && m.date_key >= ctx.todayKey).length;
    return `<a class="lcard" href="${up}league/${c.slug}/"><h3>${esc(c.name_ar)}</h3><p>${esc(c.country_ar)} · <span class="n">${count}</span> ماتش في الجدول</p></a>`;
  }).join('');

  const featuredBlock = featured.length ? `
<section class="sec">
<h2>أهم ماتشات الأسبوع</h2>
<div class="card">${featured.map((m) => matchRow(ctx, m, up)).join('')}</div>
</section>` : '';

  return `${head(ctx, { up,  title, desc, canonical, jsonld })}
<body>
${nav(ctx, up)}
<main class="wrap">
<div class="hero">
<h1>جدول مباريات الأسبوع</h1>
<p>مين هيلعب مع مين، وإمتى، وعلى أي قناة في مصر. كل المواعيد بتوقيت القاهرة.</p>
<div class="meta">
<span class="pill">آخر تحديث: ${esc(arDate(ctx.todayKey))} الساعة ${esc(new Intl.DateTimeFormat('en-GB', { timeZone: ctx.config.site.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ctx.buildTime))} بتوقيت القاهرة</span>
<span class="pill">${ctx.matches.filter((m) => m.date_key >= ctx.todayKey).length} ماتش في الجدول</span>
<span class="pill">${ctx.config.competitions.length} بطولة</span>
</div>
</div>
<div class="chips" id="chips">${chips}</div>
${featuredBlock}
${daySections || '<div class="empty">مفيش ماتشات في المدى ده دلوقتي. الجدول بيتحدث كل يوم الصبح.</div>'}
${past.length ? `<section class="sec"><h2>آخر النتايج</h2><div class="card">${past.map((m) => matchRow(ctx, m, up)).join('')}</div></section>` : ''}
<section class="sec" id="leagues">
<h2>الدوريات</h2>
<div class="grid">${leagueCards}</div>
</section>
<section class="sec">
<div class="cta">
<h2>عايز الجدول يوصلك لوحده؟</h2>
<p>الرابط ده ملف RSS، انسخه وحطه في تطبيق قراءة RSS.</p>
<a class="btn" href="${up}feed.xml">رابط RSS</a>
<a class="btn ghost" href="${up}league/egyptian-premier-league/">الدوري المصري</a>
</div>
</section>
<p class="note">الجدول بيتحدث تلقائيًا كل يوم من مصدر بيانات الماتشات. لو ماتش اتأجل أو اتغير موعده، بيتصحح في التحديث اللي بعده.</p>
</main>
${footer(ctx, up)}
<script src="${up}assets/kora.js" defer></script>
</body></html>`;
}

function renderLeague(ctx, comp) {
  const s = ctx.config.site;
  const up = '../../';
  const ms = ctx.matches.filter((m) => m.comp_slug === comp.slug);
  const upcoming = ms.filter((m) => m.date_key >= ctx.todayKey);
  const past = ms.filter((m) => m.date_key < ctx.todayKey).reverse();
  const days = matchesByDay(upcoming);
  const st = ctx.standings[comp.id];
  const title = `${comp.name_ar} ${st?.season || ''} · جدول المباريات والترتيب | كورة محمد`.replace(/\s+/g, ' ');
  const desc = `جدول مباريات ${comp.name_ar} القادمة بتوقيت القاهرة، وترتيب الفرق، والقناة الناقلة في مصر${comp.channel ? ` (${comp.channel.name})` : ''}.`;
  const canonical = `${s.base_url}${s.section_path}/league/${comp.slug}/`;
  const jsonld = [{
    '@context': 'https://schema.org',
    '@type': 'SportsOrganization',
    name: comp.name_ar,
    alternateName: comp.name_en,
    sport: 'Association football',
    url: canonical,
  }, {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'جدول المباريات', item: `${s.base_url}${s.section_path}/` },
      { '@type': 'ListItem', position: 2, name: comp.name_ar, item: canonical },
    ],
  }];

  const daySections = days.map(([key, list]) => `
<section class="day">
<h2>${esc(dayLabel(key, ctx.todayKey))} <span class="sub">${esc(arDate(key))}</span></h2>
<div class="card">${list.map((m) => matchRow(ctx, m, up)).join('')}</div>
</section>`).join('');

  const table = st && st.rows.length ? `
<section class="sec">
<h2>الترتيب</h2>
<table class="st">
<thead><tr><th>#</th><th style="text-align:right">الفريق</th><th>لعب</th><th>فاز</th><th>تعادل</th><th>خسر</th><th>له</th><th>عليه</th><th>+/-</th><th>نقاط</th></tr></thead>
<tbody>${st.rows.map((r) => `<tr><td>${r.position}</td><td class="tn">${esc(ctx.teamsAr[r.team.name] || r.team.name)}</td><td>${r.total.played}</td><td>${r.total.won}</td><td>${r.total.drawn}</td><td>${r.total.lost}</td><td>${r.total.goalsFor}</td><td>${r.total.goalsAgainst}</td><td>${r.total.goalDifference > 0 ? '+' : ''}${r.total.goalDifference}</td><td><b>${r.total.points}</b></td></tr>`).join('')}</tbody>
</table>
<p class="note">الترتيب من مصدر البيانات، وبيتحدث مع كل بناء. الموسم ${esc(st.season || '')}.</p>
</section>` : '';

  return `${head(ctx, { up,  title, desc, canonical, jsonld })}
<body>
${nav(ctx, up)}
<main class="wrap">
<div class="crumb"><a href="${up}">جدول المباريات</a> › ${esc(comp.name_ar)}</div>
<div class="hero">
<h1>${esc(comp.name_ar)}</h1>
<p>${esc(comp.country_ar)} · الموسم ${esc(st?.season || '2026/27')} · كل المواعيد بتوقيت القاهرة.</p>
${comp.channel ? `<div class="meta"><span class="pill">الناقل في مصر: ${esc(comp.channel.name)}</span></div>` : ''}
</div>
${daySections || '<div class="empty">مفيش ماتشات قادمة في الجدول دلوقتي. أول ما الجولة الجديدة تظهر في مصدر البيانات هتلاقيها هنا.</div>'}
${table}
${past.length ? `<section class="sec"><h2>آخر النتايج</h2><div class="card">${past.slice(0, 12).map((m) => matchRow(ctx, m, up)).join('')}</div></section>` : ''}
${comp.channel ? `<p class="note">القناة: ${esc(comp.channel.name)} · ${esc(comp.channel.note)}. المعلومة متأكد منها بتاريخ ${esc(comp.channel.verified_on)}، وممكن تتغير لو الناقل أعلن حاجة جديدة.</p>` : `<p class="note">مفيش معلومة موثوقة عندنا عن الناقل في مصر للبطولة دي، فسايبينها فاضية بدل ما نخمّن.</p>`}
</main>
${footer(ctx, up)}
</body></html>`;
}

const FORM_AR = { W: 'ف', D: 'ت', L: 'خ' };
function formHtml(row) {
  if (!row || !row.form || !row.form.length) return '';
  return `<div class="form">${row.form.map((f) => `<span class="f ${String(f).toLowerCase()}">${FORM_AR[f] || f}</span>`).join('')}</div>`;
}

function renderMatch(ctx, m) {
  const s = ctx.config.site;
  const up = '../../';
  const comp = ctx.config.competitions.find((c) => c.slug === m.comp_slug);
  const title = `${m.home} × ${m.away} · ${m.comp_ar} ${m.round} | الموعد والقناة`.replace(/\s+/g, ' ');
  const desc = `ماتش ${m.home} و${m.away} في ${m.comp_ar} ${m.round}: ${arDate(m.date_key)} الساعة ${formatTime(m.time_local)} بتوقيت القاهرة${comp?.channel ? `، على ${comp.channel.name}` : ''}.`;
  const canonical = `${s.base_url}${s.section_path}/match/${m.slug}/`;
  const jsonld = [{
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: `${m.home} × ${m.away}`,
    description: desc,
    startDate: m.kickoff_utc,
    endDate: new Date(new Date(m.kickoff_utc).getTime() + 7200000).toISOString(),
    eventStatus: m.status === 'finished' ? 'https://schema.org/EventScheduled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    sport: 'Association football',
    competitor: [
      { '@type': 'SportsTeam', name: m.home, sport: 'Association football' },
      { '@type': 'SportsTeam', name: m.away, sport: 'Association football' },
    ],
    superEvent: { '@type': 'SportsEvent', name: m.comp_ar },
    url: canonical,
    inLanguage: 'ar',
  }, {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'جدول المباريات', item: `${s.base_url}${s.section_path}/` },
      { '@type': 'ListItem', position: 2, name: m.comp_ar, item: `${s.base_url}${s.section_path}/league/${m.comp_slug}/` },
      { '@type': 'ListItem', position: 3, name: `${m.home} × ${m.away}`, item: canonical },
    ],
  }];

  const st = ctx.standings[m.comp_id];
  const formOf = (latin) => (st ? st.rows.find((r) => r.team.name === latin) || null : null);
  const sideBlock = (name, latin, known, row) => `
<div class="lcard"><h3>${known ? esc(name) : `<span dir="ltr">${esc(latin)}</span>`}</h3>
<p>${row ? `المركز ${row.position} · ${row.total.points} نقطة في ${row.total.played} ماتش` : 'مفيش ترتيب متاح للفريق ده في البطولة دي'}</p>
${row ? formHtml(row) : ''}${row && row.form && row.form.length ? '<p style="margin-top:6px">آخر 5 ماتشات</p>' : ''}</div>`;

  return `${head(ctx, { up,  title, desc, canonical, jsonld })}
<body>
${nav(ctx, up)}
<main class="wrap">
<div class="crumb"><a href="${up}">جدول المباريات</a> › <a href="${up}league/${m.comp_slug}/">${esc(m.comp_ar)}</a> › ${esc(m.home)} × ${esc(m.away)}</div>
<div class="hero">
<h1>${esc(m.home)} <span style="color:var(--gold)">×</span> ${esc(m.away)}</h1>
<p>${esc(m.comp_ar)}${m.round ? ` · ${esc(roundAr(m.round))}` : ''} · ${esc(arDate(m.date_key))} الساعة ${esc(formatTime(m.time_local))} بتوقيت القاهرة</p>
<div class="meta">
${m.status === 'finished' && m.score ? `<span class="pill">النتيجة: ${m.score.home} - ${m.score.away}</span>` : `<span class="pill">${esc(statusAr(m.status))}</span>`}
${comp?.channel ? `<span class="pill">القناة في مصر: ${esc(comp.channel.name)}</span>` : ''}
<span class="pill">${esc(comp?.country_ar || '')}</span>
</div>
</div>
<section class="sec">
<h2>قبل الماتش</h2>
<div class="grid">
${sideBlock(m.home, m.home_latin, m.home_known, formOf(m.home_latin))}
${sideBlock(m.away, m.away_latin, m.away_known, formOf(m.away_latin))}
</div>
</section>
${(() => {
    const sameDay = ctx.matches.filter((x) => x.date_key === m.date_key && x.id !== m.id);
    return sameDay.length ? `<section class="sec"><h2>ماتشات تانية يوم ${esc(arDate(m.date_key))}</h2><div class="card">${sameDay.map((x) => matchRow(ctx, x, up)).join('')}</div></section>` : '';
  })()}
<section class="sec">
<h2>كل ماتشات ${esc(m.comp_ar)}</h2>
<a class="btn ghost" href="${up}league/${m.comp_slug}/">شوف الجدول والترتيب</a>
</section>
${comp?.channel ? `<p class="note">القناة: ${esc(comp.channel.name)} · ${esc(comp.channel.note)}.</p>` : ''}
<p class="note">الموعد بتوقيت القاهرة ومترجم من التوقيت العالمي. المصدر مش جدول رسمي، فممكن يتغير من غير إعلان.</p>
</main>
${footer(ctx, up)}
</body></html>`;
}

function renderStory(ctx, story) {
  const s = ctx.config.site;
  const up = '../../';
  const canonical = `${s.base_url}${s.section_path}/story/${story.slug}/`;
  const jsonld = [{
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: story.title,
    description: story.description,
    inLanguage: 'ar',
    datePublished: story.published,
    dateModified: story.updated || story.published,
    author: { '@type': 'Organization', name: s.brand },
    publisher: { '@type': 'Organization', name: s.parent_brand },
    about: { '@type': 'Person', name: story.person },
    mainEntityOfPage: canonical,
  }];
  const body = story.sections.map((sec) => `
${sec.h2 ? `<h2>${esc(sec.h2)}</h2>` : ''}
${(sec.paragraphs || []).map((t) => `<p>${esc(t)}</p>`).join('')}
${sec.list ? `<ul>${sec.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`).join('');

  return `${head(ctx, { up,  title: story.seo_title || story.title, desc: story.description, canonical, jsonld })}
<body>
${nav(ctx, up)}
<main class="wrap">
<div class="crumb"><a href="${up}">جدول المباريات</a> › حكايات اللاعبين</div>
<article class="story">
<h1>${esc(story.title)}</h1>
<p class="lead">${esc(story.lead)}</p>
${body}
<div class="sources">
<b>المصادر اللي اتراجع منها:</b>
<ul>${story.sources.map((u) => `<li><a href="${esc(u)}" rel="nofollow noopener" target="_blank">${esc(u)}</a></li>`).join('')}</ul>
<p>الكتابة أصلية ومش منقولة من أي مصدر. الأرقام والتواريخ اتأكدنا منها من المصادر اللي فوق.</p>
</div>
</article>
</main>
${footer(ctx, up)}
</body></html>`;
}

export async function renderSite(ctx, { outDir }) {
  const s = ctx.config.site;
  const p = s.section_path;
  let files = 0;
  const write = (rel, content) => {
    const full = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    files++;
  };

  write('index.html', renderIndex(ctx));
  write('assets/kora.css', CSS.trim());
  write('assets/kora.js', JS.trim());

  for (const comp of ctx.config.competitions) {
    write(`league/${comp.slug}/index.html`, renderLeague(ctx, comp));
  }
  for (const m of ctx.matches.filter((x) => x.has_page)) {
    write(`match/${m.slug}/index.html`, renderMatch(ctx, m));
  }

  // الحكايات
  const storiesDir = path.join(path.dirname(new URL(import.meta.url).pathname), 'stories');
  const storyUrls = [];
  if (fs.existsSync(storiesDir)) {
    for (const f of fs.readdirSync(storiesDir).filter((x) => x.endsWith('.json'))) {
      const story = JSON.parse(fs.readFileSync(path.join(storiesDir, f), 'utf8'));
      write(`story/${story.slug}/index.html`, renderStory(ctx, story));
      storyUrls.push(`${s.base_url}${s.section_path}/story/${story.slug}/`);
    }
  }

  // دايجست نصي ليوم النهاردة (يتسخدم في تلجرام أو أي قناة تانية)
  const todayMatches = ctx.matches.filter((m) => m.date_key === ctx.todayKey);
  const digestLines = [`⚽ ماتشات ${dayLabel(ctx.todayKey, ctx.todayKey)} (${arDate(ctx.todayKey)}) بتوقيت القاهرة:`, ''];
  if (todayMatches.length === 0) {
    digestLines.push('مفيش ماتشات في البطولات اللي بنتابعها النهاردة. الجدول الكامل: ' + `${s.base_url}${s.section_path}/`);
  } else {
    for (const m of todayMatches) {
      const ch = (ctx.config.competitions.find((c) => c.slug === m.comp_slug) || {}).channel;
      digestLines.push(`${formatTime(m.time_local)} ${m.home} × ${m.away} (${m.comp_ar})${ch ? ' · ' + ch.name : ''}`);
    }
    digestLines.push('', 'الجدول كامل: ' + `${s.base_url}${s.section_path}/`);
  }
  write('data/today.txt', digestLines.join('\n'));

  // sitemap
  const urls = [`${s.base_url}${s.section_path}/`]
    .concat(ctx.config.competitions.map((c) => `${s.base_url}${s.section_path}/league/${c.slug}/`))
    .concat(ctx.matches.filter((x) => x.has_page).map((m) => `${s.base_url}${s.section_path}/match/${m.slug}/`))
    .concat(storyUrls);
  const today = ctx.todayKey;
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq></url>`).join('\n')}
</urlset>`);

  // RSS: دايجست لكل يوم من الأيام الجاية
  const days = matchesByDay(ctx.matches.filter((m) => m.date_key >= ctx.todayKey)).slice(0, 7);
  const items = days.map(([key, ms]) => `
  <item>
    <title>ماتشات ${dayLabel(key, ctx.todayKey)} (${arDate(key)})</title>
    <link>${s.base_url}${s.section_path}/#${key}</link>
    <guid isPermaLink="false">${s.base_url}${s.section_path}/#${key}</guid>
    <pubDate>${new Date(`${key}T05:00:00+02:00`).toUTCString()}</pubDate>
    <description>${esc(ms.map((m) => `${formatTime(m.time_local)} ${m.home} × ${m.away} · ${m.comp_ar}`).join('\n'))}</description>
  </item>`).join('');
  write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>كورة محمد · جدول المباريات</title>
<link>${s.base_url}${s.section_path}/</link>
<description>جدول مباريات الأسبوع بتوقيت القاهرة، من عالم محمد.</description>
<language>ar-eg</language>
<atom:link href="${s.base_url}${s.section_path}/feed.xml" rel="self" type="application/rss+xml"/>
<lastBuildDate>${ctx.buildTime.toUTCString()}</lastBuildDate>
${items}
</channel>
</rss>`);

  return { files };
}

const JS = `
(function(){
  var chips=document.getElementById('chips');
  if(!chips) return;
  var days=[].slice.call(document.querySelectorAll('.day[data-day]'));
  chips.addEventListener('click',function(e){
    var b=e.target.closest('.chip'); if(!b) return;
    var comp=b.getAttribute('data-comp');
    [].slice.call(chips.children).forEach(function(c){c.setAttribute('aria-pressed', String(c===b));});
    days.forEach(function(sec){
      var shown=0;
      [].slice.call(sec.querySelectorAll('.m')).forEach(function(row){
        var ok = comp==='all' || (row.getAttribute('data-comp')||'')===comp;
        row.style.display = ok?'':'none';
        if(ok) shown++;
      });
      sec.style.display = shown? '':'none';
    });
  });
})();
`;
