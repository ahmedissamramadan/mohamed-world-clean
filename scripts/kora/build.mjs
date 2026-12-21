// كورة محمد · سكربت البناء
// بيجيب الماتشات من OpenFoot API، يظبطها، ويكتب صفحات HTML ثابتة جوه /matches/
// من غير أي مكتبات خارجية. بيشتغل في GitHub Actions أو محليًا.
//
// الاستخدام:
//   node scripts/kora/build.mjs                      # جلب لايف + بناء
//   node scripts/kora/build.mjs --raw .cache/raw     # بناء من ملفات محفوظة (بدون نت)
//   node scripts/kora/build.mjs --out .              # مكان الريبو (افتراضي: .)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSite } from './render.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const argOf = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const OUT_ROOT = path.resolve(argOf('--out', '.'));
const RAW_DIR = argOf('--raw', null);
const OUT_DIR = path.join(OUT_ROOT, 'matches');
const SITE_DIR = path.join(OUT_DIR);

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const teamsAr = JSON.parse(fs.readFileSync(path.join(__dirname, 'teams.json'), 'utf8'));

const TZ = config.site.timezone;
const API_KEY = process.env.OPENFOOT_API_KEY || config.api.demo_key;
const USING_DEMO_KEY = !process.env.OPENFOOT_API_KEY;

// ---------- تواريخ ----------
const fmtDate = (d) => d.toISOString().slice(0, 10);
function cairoParts(date) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(date).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  return p;
}
function cairoDateKey(date) {
  const p = cairoParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

const now = new Date();
const todayKey = cairoDateKey(now);
const windowStart = new Date(now.getTime() - config.api.window_days_back * 86400000);
const windowEnd = new Date(now.getTime() + config.api.window_days_ahead * 86400000);
const dates = [];
for (let d = new Date(Date.UTC(windowStart.getUTCFullYear(), windowStart.getUTCMonth(), windowStart.getUTCDate())); d <= windowEnd; d = new Date(d.getTime() + 86400000)) {
  dates.push(fmtDate(d));
}

// ---------- جلب ----------
async function fetchJson(url, tries = 5) {
  let lastErr = null;
  for (let t = 0; t < tries; t++) {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${API_KEY}` } });
      if (res.status === 429) {
        lastErr = new Error('429 rate limited');
        await new Promise((r) => setTimeout(r, 4000 * (t + 1)));
        continue;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        lastErr = new Error(`${res.status} ${body.slice(0, 160)}`);
        if (res.status >= 500) { await new Promise((r) => setTimeout(r, 1500 * (t + 1))); continue; }
        throw lastErr;
      }
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (t === tries - 1) break;
      await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
    }
  }
  throw lastErr || new Error('request failed');
}

async function loadMatches() {
  const out = [];
  const problems = [];
  if (RAW_DIR) {
    for (const comp of config.competitions) {
      for (const date of dates) {
        const f = path.join(RAW_DIR, `${comp.id}__${date}.json`);
        if (!fs.existsSync(f)) continue;
        const j = JSON.parse(fs.readFileSync(f, 'utf8'));
        out.push(...(j.data || []));
      }
    }
    return { matches: out, problems };
  }

  // المفتاح التجريبي محدود بـ 30 طلب في الدقيقة، فالطلب بيتمشي بفاصل ثابت
  // وبعد أول لفة بنعيد المحاولة لكل اللي فشل. كده مفيش بطولة بتنزل فاضية بالغلط.
  const MIN_INTERVAL_MS = Number(process.env.KORA_MIN_INTERVAL_MS || 2100);
  let nextSlot = 0;
  async function pace() {
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + MIN_INTERVAL_MS;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }

  const jobs = [];
  for (const comp of config.competitions) {
    for (const date of dates) jobs.push({ comp, date });
  }

  const results = [];
  const failed = [];
  const runJob = async (job) => {
    const url = `${config.api.base}/matches?competition=${encodeURIComponent(job.comp.id)}&date=${job.date}&limit=${config.api.limit}`;
    await pace();
    const j = await fetchJson(url);
    const data = j.data || [];
    const total = j.meta?.total_count ?? data.length;
    if (total > data.length) {
      problems.push(`${job.comp.id} ${job.date}: ${data.length}/${total} (مقطوع)`);
    }
    results.push(...data);
  };

  for (const job of jobs) {
    try {
      await runJob(job);
    } catch (e) {
      failed.push(job);
    }
  }

  // دورة تانية لللي فشل، بفاصل أطول شوية
  const stillFailing = [];
  for (const job of failed) {
    try {
      await new Promise((r) => setTimeout(r, 4000));
      await runJob(job);
    } catch (e) {
      stillFailing.push(`${job.comp.id} ${job.date}: ${e.message}`);
    }
  }
  problems.push(...stillFailing);
  if (failed.length) {
    console.error(`retry pass: ${failed.length} failed, ${stillFailing.length} still failing`);
  }
  return { matches: results, problems };
}

async function loadStandings() {
  const map = {};
  const comps = config.competitions.filter((c) => c.standings);
  await Promise.all(comps.map(async (comp) => {
    try {
      let j;
      const cached = RAW_DIR ? path.join(RAW_DIR, 'st', `${comp.id}.json`) : null;
      if (cached && fs.existsSync(cached)) {
        j = JSON.parse(fs.readFileSync(cached, 'utf8'));
      } else {
        const url = `${config.api.base}/standings?competition=${encodeURIComponent(comp.id)}`;
        j = await fetchJson(url);
      }
      const t = j.data?.table || [];
      if (t.length) map[comp.id] = { season: j.data.season, updatedAt: j.data.updatedAt, rows: t };
    } catch (e) {
      console.error(`standings ${comp.id}: ${e.message}`);
    }
  }));
  return map;
}

// ---------- تطبيع ----------
const compById = new Map(config.competitions.map((c) => [c.id, c]));
const bigTeams = new Set(config.big_teams);

function teamName(t) {
  const ar = teamsAr[t?.name];
  return { ar: ar || t?.name || '', latin: t?.name || '', translated: Boolean(ar) };
}

function slugify(s) {
  return String(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function matchSlug(m) {
  const d = cairoDateKey(new Date(m.kickoffAt));
  return `${slugify(m.homeTeam.name)}-vs-${slugify(m.awayTeam.name)}-${d}`;
}

function normalize(raw) {
  const seen = new Set();
  const list = [];
  for (const m of raw) {
    if (!m || !m.id || seen.has(m.id)) continue;
    const comp = compById.get(m.competitionId);
    if (!comp) continue;
    seen.add(m.id);
    const kick = new Date(m.kickoffAt);
    if (Number.isNaN(kick.getTime())) continue;
    const p = cairoParts(kick);
    const home = teamName(m.homeTeam);
    const away = teamName(m.awayTeam);
    list.push({
      id: m.id,
      slug: matchSlug(m),
      comp_id: comp.id,
      comp_slug: comp.slug,
      comp_ar: comp.name_ar,
      round: m.round || '',
      kickoff_utc: kick.toISOString(),
      date_key: `${p.year}-${p.month}-${p.day}`,
      time_local: `${p.hour}:${p.minute}`,
      weekday_local: p.weekday,
      home: home.ar, home_latin: home.latin, home_known: home.translated,
      away: away.ar, away_latin: away.latin, away_known: away.translated,
      status: m.status,
      score: m.score || null,
      featured: Boolean(bigTeams.has(m.homeTeam.name) || bigTeams.has(m.awayTeam.name) || comp.slug === 'champions-league'),
    });
  }
  list.sort((a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc));
  // صفحات الماتشات الكبيرة: حد أقصى
  let featuredCount = 0;
  for (const m of list) {
    m.has_page = m.featured && featuredCount < config.featured_cap;
    if (m.has_page) featuredCount++;
  }
  return list;
}

// ---------- تنفيذ ----------
const { matches: rawMatches, problems } = await loadMatches();
const matches = normalize(rawMatches);
const standings = await loadStandings();

const dataDir = path.join(SITE_DIR, 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'fixtures.json'), JSON.stringify({
  generated_at: new Date().toISOString(),
  timezone: TZ,
  source: { name: 'OpenFoot API', url: 'https://openfootapi.com', key: USING_DEMO_KEY ? 'demo' : 'free' },
  window: { from: dates[0], to: dates[dates.length - 1] },
  competitions: config.competitions.map((c) => ({ id: c.id, slug: c.slug, name_ar: c.name_ar })),
  count: matches.length,
  matches,
}, null, 0));

fs.writeFileSync(path.join(dataDir, 'standings.json'), JSON.stringify({
  generated_at: new Date().toISOString(),
  standings,
}, null, 0));

const ctx = {
  config, teamsAr, matches, standings, dates, todayKey,
  usingDemoKey: USING_DEMO_KEY, problems,
  buildTime: new Date(),
};

const written = await renderSite(ctx, { outDir: SITE_DIR, root: OUT_ROOT });

console.log(JSON.stringify({
  ok: true,
  matches: matches.length,
  days: dates.length,
  featured_pages: matches.filter((m) => m.has_page).length,
  files_written: written.files,
  demo_key: USING_DEMO_KEY,
  problems: problems.slice(0, 10),
}, null, 2));
