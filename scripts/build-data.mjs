#!/usr/bin/env node
// Builds the static JSON files the PropScope app reads, from ESPN's public
// (keyless) JSON endpoints. Run once a day:
//   node scripts/build-data.mjs [outDir]        (default: app/data)
// Completed seasons are cached in .cache/ so later runs fetch less.

import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'app/data'));
const CACHE = path.resolve(process.env.PROPSCOPE_CACHE || path.join(ROOT, '.cache'));
// Every pick ever shown, and how it did. The workflow keeps it on the pick-history branch.
const HISTORY = path.resolve(process.env.PROPSCOPE_HISTORY || path.join(ROOT, '.history/history.json'));
const SEEDS = path.join(path.dirname(HISTORY), 'seed');
const ONLY = (process.env.LEAGUES || 'nba,nfl,nhl,mlb,wnba').split(',');
const LIMIT = +process.env.PLAYER_LIMIT || 0; // for quick test runs
const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const WEB = 'https://site.web.api.espn.com/apis/common/v3/sports';

const LEAGUES = {
  nba: {
    sport: 'basketball', league: 'nba', slate: 'day', days: 6, label: 'span',
    gnames: { G: 'guards', F: 'forwards', C: 'centers' },
    picks: { pts: [11.5], reb: [4.5], ast: [3.5], tpm: [1.5], pra: [19.5] },
    role: (a, g) => a.min >= 24,
    groups: { PG: 'G', SG: 'G', G: 'G', SF: 'F', PF: 'F', F: 'F', C: 'C' },
    cols: ['min', 'pts', 'reb', 'ast', 'tpm', 'tpa', 'fgm', 'fga', 'ftm', 'fta', 'stl', 'blk', 'tov', 'pf'],
    names: {
      minutes: [['min']], points: [['pts']], totalRebounds: [['reb']], assists: [['ast']],
      steals: [['stl']], blocks: [['blk']], turnovers: [['tov']], fouls: [['pf']],
      'fieldGoalsMade-fieldGoalsAttempted': [['fgm', 0], ['fga', 1]],
      'threePointFieldGoalsMade-threePointFieldGoalsAttempted': [['tpm', 0], ['tpa', 1]],
      'freeThrowsMade-freeThrowsAttempted': [['ftm', 0], ['fta', 1]],
    },
    labels: {
      MIN: [['min']], PTS: [['pts']], REB: [['reb']], AST: [['ast']], STL: [['stl']], BLK: [['blk']],
      TO: [['tov']], PF: [['pf']], FG: [['fgm', 0], ['fga', 1]], '3PT': [['tpm', 0], ['tpa', 1]], FT: [['ftm', 0], ['fta', 1]],
    },
    derived: { pra: r => r.pts + r.reb + r.ast, pr: r => r.pts + r.reb, pa: r => r.pts + r.ast, ra: r => r.reb + r.ast, sb: r => r.stl + r.blk },
    defense: ['pts', 'reb', 'ast', 'tpm', 'pra', 'pr', 'pa', 'ra', 'stl', 'blk', 'sb', 'tov', 'fgm', 'ftm'],
    watch: ['pts', 'reb', 'ast', 'tpm', 'pra'],
    summary: [['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST']],
  },
  nfl: {
    sport: 'football', league: 'nfl', slate: 'week', days: 7, label: 'year',
    gnames: { QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends' },
    picks: { pyd: [179.5, ['QB']], ryd: [34.5, ['RB', 'QB']], cyd: [34.5, ['WR', 'TE', 'RB']], rec: [2.5, ['WR', 'TE', 'RB']] },
    role: (a, g) => (g === 'QB' ? a.patt >= 20 : g === 'RB' ? a.ratt >= 8 || a.tgt >= 4 : a.tgt >= 4),
    groups: { QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE' },
    cols: ['cmp', 'patt', 'pyd', 'ptd', 'int', 'plng', 'ratt', 'ryd', 'rtd', 'rlng', 'rec', 'tgt', 'cyd', 'ctd', 'clng'],
    names: {
      completions: [['cmp']], passingAttempts: [['patt']], passingYards: [['pyd']], passingTouchdowns: [['ptd']],
      interceptions: [['int']], longPassing: [['plng']], rushingAttempts: [['ratt']], rushingYards: [['ryd']],
      rushingTouchdowns: [['rtd']], longRushing: [['rlng']], receptions: [['rec']], receivingTargets: [['tgt']],
      receivingYards: [['cyd']], receivingTouchdowns: [['ctd']], longReception: [['clng']],
    },
    labels: {},
    derived: { rryd: r => r.ryd + r.cyd, pryd: r => r.pyd + r.ryd, td: r => r.rtd + r.ctd },
    defense: ['pyd', 'ptd', 'cmp', 'patt', 'int', 'ryd', 'ratt', 'rec', 'tgt', 'cyd', 'rryd', 'pryd', 'td'],
    watch: ['pyd', 'ryd', 'cyd', 'rec', 'td'],
    watchGroups: { pyd: ['QB'], ryd: ['RB', 'QB'], cyd: ['WR', 'TE', 'RB'], rec: ['WR', 'TE', 'RB'], td: ['RB', 'WR', 'TE'] },
    summary: { QB: [['pyd', 'PASS YDS'], ['ptd', 'PASS TD']], RB: [['ryd', 'RUSH YDS'], ['rec', 'REC']], WR: [['cyd', 'REC YDS'], ['rec', 'REC']], TE: [['cyd', 'REC YDS'], ['rec', 'REC']] },
  },
  nhl: {
    sport: 'hockey', league: 'nhl', slate: 'day', days: 6, label: 'span',
    gnames: { F: 'forwards', D: 'defensemen', G: 'goalies' },
    picks: { sog: [1.5, ['F', 'D']] },
    role: (a, g) => a.toi >= (g === 'D' ? 19 : 16),
    groups: { C: 'F', LW: 'F', RW: 'F', F: 'F', D: 'D', G: 'G' },
    cols: ['g', 'a', 'pts', 'pm', 'pim', 'sog', 'ppg', 'ppa', 'shg', 'toi', 'gs', 'ga', 'sa', 'sv'],
    names: {
      goals: [['g']], assists: [['a']], points: [['pts']], plusMinus: [['pm']], penaltyMinutes: [['pim']], shotsTotal: [['sog']],
      powerPlayGoals: [['ppg']], powerPlayAssists: [['ppa']], shortHandedGoals: [['shg']], timeOnIcePerGame: [['toi', 'clock']],
      gameStarted: [['gs']], goalsAgainst: [['ga']], shotsAgainst: [['sa']], saves: [['sv']],
    },
    labels: {},
    derived: { ppp: r => r.ppg + r.ppa },
    defense: ['g', 'a', 'pts', 'sog', 'ppp', 'pim', 'sv', 'ga', 'sa'],
    watch: ['pts', 'sog', 'g', 'sv'],
    watchGroups: { pts: ['F', 'D'], sog: ['F', 'D'], g: ['F', 'D'], sv: ['G'] },
    summary: { F: [['pts', 'PTS'], ['sog', 'SOG']], D: [['pts', 'PTS'], ['sog', 'SOG']], G: [['sv', 'SV'], ['ga', 'GA']] },
  },
  mlb: {
    sport: 'baseball', league: 'mlb', slate: 'day', days: 6, label: 'year',
    gnames: { H: 'hitters', P: 'pitchers' },
    picks: { hrr: [1.5, ['H']] },
    role: (a, g) => a.ab >= 3.3,
    groups: { SP: 'P', RP: 'P', P: 'P' }, groupDefault: 'H',
    cols: ['ab', 'r', 'h', 'd2', 'd3', 'hr', 'rbi', 'bb', 'so', 'sb', 'outs', 'ha', 'ra', 'er', 'hra', 'bba', 'k', 'pc', 'bf'],
    names: {},
    namesBy: {
      H: { atBats: [['ab']], runs: [['r']], hits: [['h']], doubles: [['d2']], triples: [['d3']], homeRuns: [['hr']], RBIs: [['rbi']], walks: [['bb']], strikeouts: [['so']], stolenBases: [['sb']] },
      P: { innings: [['outs', 'ip']], hits: [['ha']], runs: [['ra']], earnedRuns: [['er']], homeRuns: [['hra']], walks: [['bba']], strikeouts: [['k']], pitches: [['pc']], battersFaced: [['bf']] },
    },
    labels: {},
    derived: { s1: r => r.h - r.d2 - r.d3 - r.hr, tb: r => r.h + r.d2 + 2 * r.d3 + 3 * r.hr, hrr: r => r.h + r.r + r.rbi },
    defense: ['h', 'tb', 'hrr', 'r', 'rbi', 'hr', 'bb', 'so', 'sb', 'k', 'outs', 'ha', 'er', 'bba'],
    watch: ['tb', 'hrr', 'hr', 'k'],
    watchGroups: { tb: ['H'], hrr: ['H'], hr: ['H'], k: ['P'] },
    summary: { H: [['h', 'H'], ['hr', 'HR']], P: [['k', 'K'], ['er', 'ER']] },
  },
};
LEAGUES.wnba = { ...LEAGUES.nba, league: 'wnba', label: 'year', role: a => a.min >= 22 };

const META_COLS = ['e', 'd', 'o', 'h', 'w', 'sc', 's', 'st'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const etFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const etDate = d => (d ? etFmt.format(new Date(d)) : '');
const ymd = d => etDate(d).replaceAll('-', '');
const round1 = x => Math.round(x * 10) / 10;
let requests = 0;

async function getJSON(url, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      requests++;
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; PropScope data builder)' } });
      if (r.status === 404 || r.status === 400) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return await r.json();
    } catch (e) {
      if (i >= tries - 1) throw e;
      await sleep(600 * 2 ** i);
    }
  }
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const k = next++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

async function cached(key, fresh, load) {
  const file = path.join(CACHE, key + '.json');
  if (!fresh) { try { return JSON.parse(await readFile(file, 'utf8')); } catch {} }
  const v = await load();
  if (!fresh && v) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(v)); }
  return v;
}

function num(v, part) {
  if (v == null) return null;
  let s = String(v).trim();
  if (part === 'ip') { const [w, f] = s.split('.'); const o = (+w || 0) * 3 + (+f || 0); return Number.isFinite(o) ? o : null; }
  if (part === 'clock') { const [m, sec] = s.split(':'); const t = (+m || 0) + (+sec || 0) / 60; return Number.isFinite(t) ? Math.round(t * 10) / 10 : null; }
  if (part != null) s = s.split('-')[part] ?? '';
  const n = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// Turn one ESPN gamelog response into compact rows: [...META_COLS, ...L.cols]
function parseGamelog(j, L, season, group) {
  if (!j || !j.seasonTypes) return [];
  const at = {}, names = L.namesBy?.[group] || L.names;
  (j.names || []).forEach((nm, i) => { for (const [k, p] of names[nm] || []) at[k] ??= [i, p]; });
  (j.labels || []).forEach((lb, i) => { for (const [k, p] of L.labels[lb] || []) at[k] ??= [i, p]; });
  const rows = [], seen = new Set();
  for (const st of j.seasonTypes) {
    const dn = st.displayName || '';
    if (/pre.?season/i.test(dn)) continue;
    const stype = /post|playoff|play.?in/i.test(dn) ? 3 : 2;
    for (const cat of st.categories || []) {
      for (const ev of cat.events || []) {
        const id = ev.eventId;
        if (!id || seen.has(id) || !Array.isArray(ev.stats)) continue;
        const m = j.events?.[id];
        if (!m) continue;
        seen.add(id);
        const res = m.gameResult || '';
        rows.push([
          String(id), etDate(m.gameDate), m.opponent?.abbreviation || '?', m.atVs === '@' ? 0 : 1,
          res, m.score || '', season, stype,
          ...L.cols.map(k => (at[k] ? num(ev.stats[at[k][0]], at[k][1]) : null)),
        ]);
      }
    }
  }
  return rows;
}

function rowObj(row, L) {
  const o = {};
  META_COLS.forEach((k, i) => (o[k] = row[i]));
  L.cols.forEach((k, i) => (o[k] = row[META_COLS.length + i] ?? 0));
  for (const [k, f] of Object.entries(L.derived)) o[k] = f(o);
  return o;
}

function parseEvent(ev) {
  const c = ev.competitions?.[0] || {};
  const side = ha => {
    const t = (c.competitors || []).find(x => x.homeAway === ha) || {};
    return { id: t.team?.id, abbr: t.team?.abbreviation, name: t.team?.displayName, score: t.score ?? '', rec: t.records?.[0]?.summary || '' };
  };
  const o = c.odds?.[0];
  const ml = (team, key) => {
    const v = team?.moneyLine ?? o?.moneyline?.[key]?.close?.odds ?? o?.moneyline?.[key]?.open?.odds;
    if (v == null || v === '') return null;
    if (/even/i.test(String(v))) return 100;
    const n = parseInt(String(v).replace('+', ''), 10);
    return Number.isFinite(n) ? n : null;
  };
  return {
    id: String(ev.id), date: ev.date, day: etDate(ev.date), week: ev.week?.number ?? null,
    state: ev.status?.type?.state || 'pre', detail: ev.status?.type?.shortDetail || '',
    home: side('home'), away: side('away'),
    tv: c.broadcasts?.flatMap(b => b.names || [])?.[0] || c.geoBroadcasts?.[0]?.media?.shortName || '',
    odds: o ? {
      line: o.details || '', total: o.overUnder ?? null, provider: o.provider?.name || '',
      homeML: ml(o.homeTeamOdds, 'home'), awayML: ml(o.awayTeamOdds, 'away'),
    } : null,
  };
}

// ---------- grading from a game's box score ----------
// Same rules as the app's live grading in app.js.
const BOX = {
  pts: (m, lg) => (lg === 'nhl' ? m.goals + m.assists : m.points),
  reb: m => m.rebounds, ast: m => m.assists, pra: m => m.points + m.rebounds + m.assists,
  tpm: m => m['threePointFieldGoalsMade-threePointFieldGoalsAttempted'],
  pyd: m => m.passingYards, ryd: m => m.rushingYards, cyd: m => m.receivingYards, rec: m => m.receptions,
  sog: m => m.shotsTotal, hrr: m => m.hits + m.runs + m.RBIs,
};
function boxLine(sum, pid) {
  let m = null, dnp = false;
  for (const team of sum?.boxscore?.players || []) for (const st of team.statistics || []) {
    const a = (st.athletes || []).find(x => String(x.athlete?.id) === String(pid));
    if (!a) continue;
    if (a.didNotPlay || !a.stats?.length) { dnp = true; continue; }
    m ??= {};
    (st.keys || []).forEach((key, i) => { if (!(key in m)) m[key] = parseFloat(/[-/]/.test(key) ? String(a.stats[i]).split(/[-/]/)[0] : a.stats[i]); });
  }
  return { m, dnp };
}
function gradePick(p, sum) {
  const st = sum?.header?.competitions?.[0]?.status?.type;
  if (!st) return null;
  if (/POSTPONED|CANCEL|SUSPENDED|FORFEIT/.test(st.name || '')) return { status: 'void', note: st.description || 'Not played' };
  const { m } = boxLine(sum, p.id);
  const v = m && BOX[p.k] ? BOX[p.k](m, p.lg) : NaN;
  const ok = Number.isFinite(v);
  if (!st.completed) return { status: 'live', v: ok ? v : null };
  if (!ok) return { status: 'void', note: 'Did not play' };
  return { status: v === p.line ? 'push' : (p.side === 'over' ? v > p.line : v < p.line) ? 'hit' : 'miss', v };
}

// ---------- picks of the day ----------
// No sportsbook prop lines are available, so each pick uses an estimate of the book's line: the .5 mark
// where the season splits closest to 50/50 with recent games counting more, the way books lean on
// recent form. Since that line already reflects form, picks are ranked mostly on what it doesn't:
// the matchup, head to head and home/road splits, with recent form against the line as a check.
const PICK_LABEL = {
  pts: ['points', 'PTS'], reb: ['rebounds', 'REB'], ast: ['assists', 'AST'], tpm: ['threes made', '3PM'], pra: ['points + rebounds + assists', 'PRA'],
  pyd: ['passing yards', 'PASS YDS'], ryd: ['rushing yards', 'RUSH YDS'], cyd: ['receiving yards', 'REC YDS'], rec: ['receptions', 'REC'],
  sog: ['shots on goal', 'SOG'], tb: ['total bases', 'TB'], hrr: ['hits + runs + RBIs', 'H+R+RBI'],
};
const ALLPICKS = [], LOGOS = {}, BREAKDOWN = {};
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const fmt = v => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(round1(v)));
const cap = w => w[0].toUpperCase() + w.slice(1);

// ---------- news and context ----------
// ESPN's injury report (each note sums up what beat reporters, team sites and coaches said, with credit),
// team news from the last few days, and DraftKings' game lines from the scoreboard. A failure here
// never stops the build; the picks just go without that context.
const OUT_RE = /\b(is out|are out|will not play|won't play|ruled out|will miss|not available|unavailable|doubtful|will sit|sidelined|suspended|not expected to play)\b/i;
const PLAY_RE = /\b(probable|will play|expected to play|available|cleared|good to go|will return to action|is active|in the lineup|will start|off the bench|will suit up)\b/i;
const PERSONAL_RE = /\b(personal reasons?|personal matter|bereavement|family (matter|reasons?|emergency)|birth of|paternity|illness|sick)\b/i;
const TEAM_NEWS_RE = /\b(coach|coaching|fired|interim|owner|ownership|general manager|GM|front office|president|trade[ds]?|acquire[ds]?|waive[ds]?|sign(s|ed|ing)?|extension|suspen\w*|injur\w*|out for|surgery|streak)\b/i;
// Off-field news that ESPN has published about a player: family loss, leave, legal trouble, discipline.
// Only published reporting about the players themselves is used; nothing from gossip accounts.
const OFF_FIELD_RE = /\b(died|dies|death|passed away|mourn\w*|funeral|bereavement|grie(f|ving)|family (matter|reasons?|emergency)|personal (reasons?|matter)|leave of absence|away from the team|arrest\w*|charged with|lawsuit|sued|legal (issue|trouble|matter)s?|police|domestic|divorce\w*|custody|paternity|birth of|newborn|hospitali[sz]ed|mental health|suspen\w*|investigation|banned)\b/i;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const etWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long' });
const lastName = n => n.split(' ').filter(w => !/^(jr|sr|ii|iii|iv|v)\.?$/i.test(w)).pop() || n;

async function loadContext(base, games, teams, now) {
  const t = now.getTime(), ctx = { inj: new Map(), news: new Map(), team: {} };
  const ij = await getJSON(`${base}/injuries`).catch(() => null);
  for (const tm of ij?.injuries || []) for (const i of tm.injuries || []) {
    const id = (i.athlete?.links || []).map(l => l.href?.match(/\/id\/(\d+)/)?.[1]).find(Boolean);
    if (id) ctx.inj.set(id, { st: i.status || '', c: (i.shortComment || '').trim(), d: i.date || '', ty: (i.details?.type || '').toLowerCase() });
  }
  const soon = games.filter(g => g.state === 'pre' && Date.parse(g.date) > t && Date.parse(g.date) < t + 30 * 36e5);
  const playing = new Set(soon.flatMap(g => [g.home.abbr, g.away.abbr]));
  const tag = arts => {
    for (const a of arts || []) {
      if (!a.headline || a.type === 'Media' || Date.parse(a.published) < t - 4 * 864e5) continue;
      const off = OFF_FIELD_RE.test(a.headline + ' ' + (a.description || ''));
      for (const c of a.categories || []) {
        if (c.type !== 'athlete' || !c.athleteId) continue;
        const k = String(c.athleteId), l = ctx.news.get(k) || [];
        if (!l.some(x => x.h === a.headline)) l.push({ h: a.headline, d: a.published, off });
        ctx.news.set(k, l);
      }
    }
  };
  await pool(teams.filter(x => playing.has(x.abbr)), 4, async tm => {
    const j = await getJSON(`${base}/news?team=${tm.id}&limit=20`).catch(() => null);
    // Team headlines for the breakdown: coaching, front office and roster moves first, then the latest.
    const tn = (j?.articles || []).filter(a => a.headline && a.type !== 'Media' && Date.parse(a.published) > t - 5 * 864e5)
      .map(a => ({ h: a.headline, d: a.published, top: TEAM_NEWS_RE.test(a.headline + ' ' + (a.description || '')) || OFF_FIELD_RE.test(a.headline + ' ' + (a.description || '')) }));
    ctx.team[tm.abbr] = [...tn.filter(a => a.top), ...tn.filter(a => !a.top)];
    tag(j?.articles);
  });
  // League-wide stories catch more news about individual players.
  tag((await getJSON(`${base}/news?limit=100`).catch(() => null))?.articles);
  for (const l of ctx.news.values()) l.sort((a, b) => b.d.localeCompare(a.d));
  // League-wide stories (power rankings, trade grades) get tagged to every team; keep team stories.
  const count = {};
  for (const l of Object.values(ctx.team)) for (const a of l) count[a.h] = (count[a.h] || 0) + 1;
  for (const [k, l] of Object.entries(ctx.team)) ctx.team[k] = l.filter(a => count[a.h] < 3).slice(0, 4).map(({ h, d }) => ({ h, d }));
  return ctx;
}

// 'out', 'q' (questionable), 'ok' (on the report but expected to play) or '' (not on it), for one game.
function availability(inj, g) {
  if (!inj) return '';
  const st = inj.st.toLowerCase(), c = inj.c.toLowerCase();
  if (/^out|doubtful|reserve|suspen/.test(st)) return 'out';
  if (st === 'active') return 'ok';
  // Day-to-day or questionable: the latest note says which way it leans, if it's about this game.
  const days = WEEKDAYS.filter(w => c.includes(w)), wd = g ? etWeekday.format(new Date(g.date)).toLowerCase() : '';
  const aboutThis = !days.length || days.includes(wd);
  if (aboutThis && OUT_RE.test(c)) return 'out';
  if (aboutThis && PLAY_RE.test(c)) return 'ok';
  return 'q';
}
const USAGE = new Set(['pts', 'pra', 'ast', 'tpm', 'cyd', 'rec']);
const SCORING = new Set(['pts', 'pra', 'ast', 'tpm', 'pyd', 'cyd', 'rec']);
const importance = a => a.min || a.toi || (a.patt || 0) + 2 * (a.tgt || 0) + (a.ratt || 0) || a.ab || 0;

function findPicks(key, L, { players, objs, games, defense, teams, season, now, ctx = { inj: new Map(), news: new Map() } }) {
  if (!L.picks) return [];
  const t = now.getTime();
  const next = {};
  for (const g of games) {
    const at = Date.parse(g.date);
    if (g.state !== 'pre' || at < t || at > t + 30 * 36e5) continue;
    next[g.home.abbr] ??= { o: g.away.abbr, h: 1, g };
    next[g.away.abbr] ??= { o: g.home.abbr, h: 0, g };
  }
  const short = Object.fromEntries(teams.map(x => [x.abbr, x.short || x.abbr]));
  const tlogo = Object.fromEntries(teams.map(x => [x.abbr, x.logo || '']));
  // The dates each team played this season, from its current players' game logs.
  const seen = {}, teamDates = {};
  for (const p of players) for (const r of objs.get(p.id)) if (r.s === season) { const k2 = p.t + '|' + r.d; seen[k2] = (seen[k2] || 0) + 1; }
  for (const [k2, n] of Object.entries(seen)) if (n >= 3) { const [tm, d] = k2.split('|'); (teamDates[tm] ??= new Set()).add(d); }
  const teamSorted = Object.fromEntries(Object.entries(teamDates).map(([tm, set]) => [tm, [...set].sort()]));
  const playedOn = (abbr, d) => teamDates[abbr]?.has(d) || games.some(g => g.day === d && g.state !== 'pre' && (g.home.abbr === abbr || g.away.abbr === abbr));
  const avail = new Map(players.map(p => [p.id, availability(ctx.inj.get(p.id) || (p.inj ? { st: p.inj, c: '' } : null), next[p.t]?.g)]));
  // Regulars who are out for this game but have been playing, so their absence isn't in recent form yet.
  const keyOut = {};
  for (const q of players) {
    if (!next[q.t] || avail.get(q.id) !== 'out') continue;
    const rows = objs.get(q.id).filter(r => r.s === season), played = new Set(rows.map(r => r.d));
    const last5 = (teamSorted[q.t] || []).slice(-5);
    if (rows.length < 5 || last5.filter(d => played.has(d)).length < 3) continue;
    const av = {};
    for (const c of L.cols) av[c] = rows.slice(0, 10).reduce((a, r) => a + (r[c] || 0), 0) / Math.min(10, rows.length);
    if (L.role && !L.role(av, q.g)) continue;
    const inj = ctx.inj.get(q.id);
    const why = inj && PERSONAL_RE.test(inj.c) ? 'personal reasons' : inj?.ty || inj?.c.match(/\(([^)]+)\)/)?.[1] || '';
    (keyOut[q.t] ??= []).push({ q, imp: importance(av), played, inj, why });
  }
  for (const l of Object.values(keyOut)) l.sort((a, b) => b.imp - a.imp);
  // How tonight's game totals compare, for a high- or low-scoring lean.
  const lines = {};
  for (const g of Object.values(next).map(x => x.g)) {
    const o = g.odds, m = String(o?.line || '').match(/^([A-Z0-9]+)\s+-([\d.]+)/);
    lines[g.id] = { total: +o?.total || 0, fav: m?.[1] || '', spread: m ? +m[2] : 0, book: o?.provider || 'Vegas' };
  }
  const totals = Object.values(lines).map(x => x.total).filter(Boolean).sort((a, b) => b - a);
  const tMean = totals.reduce((a, b) => a + b, 0) / (totals.length || 1);
  const tSd = Math.sqrt(totals.reduce((a, v) => a + (v - tMean) ** 2, 0) / (totals.length || 1)) || 1;
  const dayBefore = d => etDate(new Date(Date.parse(d + 'T12:00:00Z') - 864e5));
  const nT = Object.keys(defense.teams).length;
  const cut = etDate(new Date(t - 21 * 864e5));
  const frac = ([h, n]) => (n ? h / n : 0);
  // The latest news, nudging the score and explaining why. Weights in [w, text] order what's shown first.
  function context(p, k, side, line, hit, av, nx, rows) {
    let adj = 0;
    const him = key === 'wnba' ? 'her' : 'him', his = key === 'wnba' ? 'her' : 'his';
    const plus = [], minus = [], news = [], over = side === 'over', lab = PICK_LABEL[k][0], opp = short[nx.o] || nx.o, us = short[p.t] || p.t;
    const inj = ctx.inj.get(p.id), st = avail.get(p.id);
    if (st === 'q') {
      if (over) adj -= 0.04;
      minus.push([3, `Questionable for this game${inj?.c ? `: ${inj.c}` : '.'}`]);
    } else if (inj?.c && PERSONAL_RE.test(inj.c)) minus.push([2.9, inj.c]);
    if (inj?.c && st === 'ok') news.push({ k: 'Injury report', h: inj.c, d: inj.d });
    // Back from a layoff: the team kept playing without him.
    const missed = rows.length ? (teamSorted[p.t] || []).filter(d => d > rows[0].d).length : 0;
    if (missed >= 3) {
      if (over) adj -= 0.035;
      minus.push([2.6, `Back after missing the last ${missed} games, so ${his} minutes could be limited.`]);
    }
    // Teammates who are out tonight
    for (const o of (keyOut[p.t] || []).filter(o => o.q.id !== p.id).slice(0, 2)) {
      const name = o.q.n, tag = o.why ? ` (${o.why})` : '', n0 = plus.length + minus.length;
      const note = () => { if (o.inj?.c && (plus.length + minus.length > n0 || o.q.g === p.g || (key !== 'nhl' && USAGE.has(k)))) news.push({ k: `${us} injury report`, h: o.inj.c, d: o.inj.d }); };
      if (key === 'nfl' && o.q.p === 'QB' && p.p !== 'QB') {
        // A backup quarterback usually means less for the receivers.
        if (['cyd', 'rec'].includes(k)) { adj += over ? -0.04 : 0.02; (over ? minus : plus).push([over ? 2.8 : 1.3, `Starting QB ${name} is out${tag}, which usually hurts the passing game.`]); }
        note();
        continue;
      }
      const without = rows.filter(r => teamDates[p.t]?.has(r.d) && !o.played.has(r.d));
      if (without.length >= 3) {
        const x = without.filter(r => hit(r[k])).length, wr = x / without.length, wa = without.reduce((a, r) => a + r[k], 0) / without.length;
        if (wr >= 0.6) {
          adj += 0.05 * Math.min(1, without.length / 5);
          plus.push([1.5 + wr, `${name} is out${tag}. Without ${him} this season, ${lastName(p.n)} went ${side} ${fmt(line)} in ${x} of ${without.length} games, averaging ${fmt(wa)}.`]);
        } else if (wr <= 0.4) {
          adj -= 0.05;
          minus.push([2.8, `${name} is out${tag}, and without ${him} this season ${lastName(p.n)} went ${side} ${fmt(line)} in only ${x} of ${without.length} games.`]);
        }
      } else if (USAGE.has(k) && key !== 'nhl') {
        adj += over ? 0.01 : -0.02;
        (over ? plus : minus).push([over ? 0.9 : 2, `${name} is out${tag}, which can mean more ${lab} for teammates.`]);
      }
      note();
    }
    // Opponents missing a regular at the same position
    const oo = (keyOut[nx.o] || []).find(o => o.q.g === p.g);
    if (oo && over) {
      adj += k === 'reb' ? 0.03 : 0.015;
      plus.push([1.0, `The ${opp} will be without ${oo.q.n}${oo.why ? ` (${oo.why})` : ''}.`]);
      if (oo.inj?.c) news.push({ k: `${opp} injury report`, h: oo.inj.c, d: oo.inj.d });
    }
    // Game lines
    const gl = lines[nx.g.id];
    if (gl?.total && totals.length >= 3 && SCORING.has(k)) {
      const tz = Math.max(-1.5, Math.min(1.5, (gl.total - tMean) / tSd)), lean = over ? tz : -tz, rank = totals.indexOf(gl.total) + 1;
      adj += 0.02 * Math.max(-1, Math.min(1, lean));
      const txt = tz > 0 ? `${gl.book} expects a high-scoring game: the total is ${fmt(gl.total)}, ${rank === 1 ? 'the highest' : `${ordinal(rank)}-highest`} of ${totals.length} games.`
        : `${gl.book} expects a low-scoring game: the total is ${fmt(gl.total)}, ${rank === totals.length ? 'the lowest' : `${ordinal(totals.length - rank + 1)}-lowest`} of ${totals.length} games.`;
      if (lean >= 0.9) plus.push([1.2, txt]);
      else if (lean <= -0.9) minus.push([2.2, txt]);
    }
    if (gl?.spread && ['nba', 'wnba'].includes(key) && gl.spread >= 10 && (av.min || 0) >= 28) {
      const txt = `Big spread (${gl.fav} -${fmt(gl.spread)}): starters could sit late if it's a blowout.`;
      adj += over ? -0.03 : 0.015;
      (over ? minus : plus).push([over ? 2.4 : 1.1, txt]);
    }
    if (gl?.spread >= 6.5 && key === 'nfl') {
      const dog = gl.fav !== p.t;
      if (dog && ['pyd', 'cyd', 'rec'].includes(k)) { adj += over ? 0.015 : -0.015; (over ? plus : minus).push([1.1, `The ${us} are ${fmt(gl.spread)}-point underdogs, so they may have to throw a lot.`]); }
      if (k === 'ryd') { adj += (dog ? -1 : 1) * (over ? 0.015 : -0.015); ((dog === over) ? minus : plus).push([1.1, dog ? `As ${fmt(gl.spread)}-point underdogs, the ${us} may run less.` : `Favored by ${fmt(gl.spread)}, the ${us} could run a lot late.`]); }
    }
    // Rest
    if (['nba', 'wnba', 'nhl'].includes(key)) {
      const yd = dayBefore(etDate(nx.g.date));
      if (playedOn(p.t, yd)) { adj += over ? -0.025 : 0.01; (over ? minus : plus).push([over ? 2.3 : 0.9, `Second night of a back-to-back for the ${us}.`]); }
      if (playedOn(nx.o, yd) && over) { adj += 0.015; plus.push([0.95, `The ${opp} played last night, so their legs may be tired.`]); }
    }
    // Off-field news goes first and keeps the pick from being a best bet; it doesn't move the score,
    // since it can cut either way.
    const mine = ctx.news.get(p.id) || [], offs = mine.filter(a => a.off);
    if (offs.length) minus.push([2.7, 'Off-field news about him this week (below). Hard to say how it affects his game.'.replace(/\b(him|his)\b/g, w => (key === 'wnba' ? 'her' : w))]);
    for (const a of offs.slice(0, 2)) news.unshift({ k: 'Off the field', h: a.h, d: a.d });
    for (const a of mine.filter(a => !a.off).slice(0, 2)) news.push({ k: 'News', h: a.h, d: a.d });
    return { adj, plus, minus, news };
  }

  // A full breakdown of each game: records, recent results, rest, who's out, the line and team news.
  const breakdown = g => {
    const side = (tm, ha) => {
      const roster = players.filter(x => x.t === tm.abbr), ids = new Set(roster.map(x => x.id));
      const last5 = (teamSorted[tm.abbr] || []).slice(-5).reverse().map(d => {
        const rows = roster.flatMap(x => objs.get(x.id).filter(r => r.d === d));
        const byE = {};
        for (const r of rows) byE[r.e] = (byE[r.e] || 0) + 1;
        const e = Object.entries(byE).sort((a, b) => b[1] - a[1])[0]?.[0], r = rows.find(x => x.e === e);
        return r ? { d, o: r.o, h: r.h, w: r.w, sc: r.sc } : null;
      }).filter(Boolean);
      let streak = '';
      if (last5.length) { const w0 = last5[0].w; let n = 0; while (n < last5.length && last5[n].w === w0) n++; streak = `${w0}${n}`; }
      const lastD = (teamSorted[tm.abbr] || []).slice(-1)[0], gd = etDate(g.date);
      const rest = lastD ? Math.round((Date.parse(gd) - Date.parse(lastD)) / 864e5) - 1 : null;
      const out = [...ctx.inj.entries()].filter(([id]) => ids.has(id)).map(([id, i]) => ({ id, i, a: avail.get(id), p: roster.find(x => x.id === id) }))
        .filter(x => x.a === 'out' || x.a === 'q')
        .map(x => ({ n: x.p.n, pos: x.p.p, st: x.a === 'q' ? 'Questionable' : 'Out', ty: x.i.ty, key: !!keyOut[tm.abbr]?.some(o => o.q.id === x.id) }))
        .sort((a, b) => b.key - a.key || (a.st === 'Out') - (b.st === 'Out'));
      return { abbr: tm.abbr, name: short[tm.abbr] || tm.abbr, logo: tlogo[tm.abbr] || '', rec: tm.rec || '', ha, last5, streak, rest, out: out.slice(0, 8), more: Math.max(0, out.length - 8), news: ctx.team[tm.abbr] || [] };
    };
    return { line: g.odds?.line || '', total: g.odds?.total ?? null, book: g.odds?.provider || '', teams: [side(g.away, 'away'), side(g.home, 'home')] };
  };

  const out = [];
  for (const p of players) {
    const nx = next[p.t];
    if (!nx || avail.get(p.id) === 'out') continue;
    const all = objs.get(p.id);
    let base = all.filter(r => r.s === season), thisSeason = true;
    if (base.length < 8) { base = all.slice(0, 20); thisSeason = false; }
    if (base.length < 8 || base[0].d < cut) continue;
    // Regulars only: books rarely post props for bench players.
    const l10rows = base.slice(0, 10), av = {};
    for (const c of L.cols) av[c] = l10rows.reduce((a, r) => a + (r[c] || 0), 0) / l10rows.length;
    if (L.role && !L.role(av, p.g)) continue;
    let best = null;
    for (const [k, [minLine, okGroups]] of Object.entries(L.picks)) {
      if (okGroups && !okGroups.includes(p.g)) continue;
      const vals = base.map(r => r[k]);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      // Estimated book line: each game back counts 8% less (newest first), and the line is the .5 mark
      // where that weighted record splits closest to 50/50 (ties go to the one nearest the weighted average).
      const w = vals.map((_, i) => 0.92 ** i), W = w.reduce((a, b) => a + b, 0);
      const wavg = vals.reduce((a, v, i) => a + v * w[i], 0) / W;
      const wOver = c => vals.reduce((a, v, i) => a + (v > c ? w[i] : 0), 0) / W;
      let line = null, gap = 2;
      for (const c of new Set(vals.flatMap(v => [Math.floor(v) + 0.5, Math.floor(v) - 0.5]))) {
        if (c < 0) continue;
        const gp = Math.abs(wOver(c) - 0.5);
        if (gp < gap - 1e-9 || (Math.abs(gp - gap) < 1e-9 && Math.abs(c - wavg) < Math.abs(line - wavg))) { line = c; gap = gp; }
      }
      // Skip lopsided lines (a player who clears 0.5 points 70% of the time has no fair .5 line).
      if (line == null || line < minLine || gap > 0.12) continue;
      const sd = Math.sqrt(vals.reduce((a, v) => a + (v - avg) ** 2, 0) / vals.length) || 1;
      const l10 = base.slice(0, 10), avg10 = l10.reduce((a, r) => a + r[k], 0) / l10.length;
      const def = defense.teams[nx.o]?.[p.g]?.[k];
      for (const side of ['over', 'under']) {
        const hit = v => (side === 'over' ? v > line : v < line);
        const rate = rows => [rows.filter(r => hit(r[k])).length, rows.length];
        const r5 = rate(base.slice(0, 5)), r10 = rate(l10), rs = rate(base);
        const ven = rate(base.filter(r => r.h === nx.h)), h2h = rate(all.filter(r => r.o === nx.o));
        // 0 = the toughest matchup for this side, 1 = the friendliest
        const m = def ? (side === 'over' ? def[1] - 1 : nT - def[1]) / (nT - 1) : 0.5;
        if (frac(r10) < 0.6 || frac(r5) < 0.6 || m < 0.5) continue;
        // The line already prices in form, so a pick also needs a reason it might not: head to head,
        // the home/road split, or a clearly friendly matchup.
        const hOk = h2h[1] >= 2 && frac(h2h) >= 0.6, vOk = ven[1] >= 4 && frac(ven) >= 0.6;
        if ([hOk, vOk, m >= 0.7, frac(r10) >= 0.7].filter(Boolean).length < 2) continue;
        // ...and nothing clearly pointing the other way.
        if ((ven[1] >= 6 && frac(ven) < 0.45) || (h2h[1] >= 3 && frac(h2h) < 0.34)) continue;
        // A line that splits 55/45 starts the 55 side ahead, so take that head start off recent form.
        const lift = (side === 'over' ? wOver(line) : 1 - wOver(line)) - 0.5;
        const z = Math.max(-1, Math.min(1, (side === 'over' ? avg10 - line : line - avg10) / sd));
        let score = 0.22 * (frac(r10) - lift) + 0.13 * (frac(r5) - lift) + 0.27 * m
          + 0.17 * (h2h[1] >= 2 ? frac(h2h) : 0.5) + 0.16 * (ven[1] >= 4 ? frac(ven) : 0.5) + 0.05 * z;
        const cx = context(p, k, side, line, hit, av, nx, thisSeason ? base : []);
        score += cx.adj;
        if (!best || score > best.score) best = { k, side, line, r5, r10, rs, ven, h2h, def, m, avg10, score, cx };
      }
    }
    if (!best) continue;
    const { k, side, line, r5, r10, rs, ven, h2h, def, m, avg10 } = best;
    const lab = PICK_LABEL[k][0], opp = short[nx.o] || nx.o, where = nx.h ? 'home' : 'road';
    const why = [`Went ${side} ${fmt(line)} in ${r10[0]} of the last ${r10[1]} games${r5[0] === r5[1] ? ', including all of the last 5' : ''}, averaging ${fmt(avg10)}.`];
    const extra = [];
    const rankFrom = def ? (side === 'over' ? nT - def[1] + 1 : def[1]) : null;
    if (def && m >= 0.6) extra.push([m, `The ${opp} allow the ${rankFrom === 1 ? '' : ordinal(rankFrom) + '-'}${side === 'over' ? 'most' : 'fewest'} ${lab} to ${L.gnames[p.g]}: ${fmt(def[0])} a game, all ${L.gnames[p.g]} combined.`]);
    if (h2h[1] >= 2 && frac(h2h) >= 0.6) extra.push([frac(h2h), `${cap(side)} in ${h2h[0]} of ${h2h[1]} games against the ${opp} over the last two seasons.`]);
    if (ven[1] >= 4 && frac(ven) >= 0.65) extra.push([frac(ven), `${cap(side)} in ${ven[0]} of ${ven[1]} ${where} games${thisSeason ? ' this season' : ' lately'}.`]);
    if (thisSeason && frac(r10) - frac(rs) >= 0.25) extra.push([0.6 + frac(r10) - frac(rs), `Trending: ${side} in ${Math.round(100 * frac(rs))}% of games this season, but ${Math.round(100 * frac(r10))}% of the last 10.`]);
    extra.push(...best.cx.plus);
    extra.sort((a, b) => b[0] - a[0]);
    why.push(...extra.slice(0, 3).map(x => x[1]));
    const risks = [...best.cx.minus];
    if (h2h[1] >= 2 && frac(h2h) <= 0.4) risks.push([1.5, `Only ${h2h[0]} of ${h2h[1]} ${side} against the ${opp} over the last two seasons.`]);
    else if (ven[1] >= 4 && frac(ven) < 0.5) risks.push([1.4, `Just ${ven[0]} of ${ven[1]} ${side} in ${where} games.`]);
    else if (def && m < 0.5) risks.push([1.3, `Middle-of-the-pack matchup: the ${opp} rank ${ordinal(rankFrom)} in ${lab} ${side === 'over' ? 'allowed' : 'held'} to ${L.gnames[p.g]}.`]);
    risks.sort((a, b) => b[0] - a[0]);
    const risk = risks.slice(0, 2).map(x => x[1]).join(' ');
    const seenH = new Set(), news = best.cx.news.filter(x => !seenH.has(x.h) && seenH.add(x.h) && !risk.includes(x.h)).slice(0, 3);
    out.push({
      lg: key, id: p.id, n: p.n, t: p.t, tl: tlogo[p.t], est: 1, p: p.p, o: nx.o, h: nx.h, date: nx.g.date, gid: nx.g.id,
      k, lab: PICK_LABEL[k][1], side, line, score: Math.round(best.score * 100),
      r5, r10, rs: thisSeason ? rs : null, h2h: h2h[1] ? h2h : null, why, risk, news,
      // Best bet: every signal agrees and nothing in the news cuts against it.
      cand: !risk && frac(r10) >= 0.7 && frac(r5) >= 0.8 && m >= 0.6 && (!h2h[1] || frac(h2h) >= 0.6) && (ven[1] < 4 || frac(ven) >= 0.6) && best.cx.adj >= 0 && avail.get(p.id) !== 'q',
    });
    BREAKDOWN[key + ':' + nx.g.id] ??= breakdown(nx.g);
  }
  return out;
}

async function buildLeague(key) {
  const L = LEAGUES[key];
  const base = `${SITE}/${L.sport}/${L.league}`;
  const t0 = Date.now();

  // Season and schedule window
  const now = new Date();
  const sb0 = await getJSON(`${base}/scoreboard`);
  const yr = now.getUTCFullYear(), mo = now.getUTCMonth() + 1;
  const season = sb0?.leagues?.[0]?.season?.year || (key === 'nba' ? (mo >= 8 ? yr + 1 : yr) : (mo >= 3 ? yr : yr - 1));
  const prev = season - 1;
  // ESPN refuses date ranges, so NBA is fetched a day at a time; NFL uses the current week.
  const boards = L.slate === 'week' ? [sb0]
    : await Promise.all(Array.from({ length: L.days }, (_, i) => getJSON(`${base}/scoreboard?dates=${ymd(new Date(now.getTime() + i * 864e5))}`).catch(() => null)));
  const seenG = new Set();
  const games = boards.flatMap(b => b?.events || []).filter(e => !seenG.has(e.id) && seenG.add(e.id))
    .map(parseEvent).sort((a, b) => a.date.localeCompare(b.date));

  // Teams and rosters
  const tj = await getJSON(`${base}/teams?limit=50`);
  const teams = (tj?.sports?.[0]?.leagues?.[0]?.teams || []).map(({ team: t }) => ({
    id: t.id, abbr: t.abbreviation, name: t.displayName, short: t.shortDisplayName, nick: t.name,
    color: t.color ? '#' + t.color : '', alt: t.alternateColor ? '#' + t.alternateColor : '', logo: t.logos?.[0]?.href || '',
  })).sort((a, b) => a.abbr.localeCompare(b.abbr));
  if (!teams.length) throw new Error(`${key}: no teams returned`);
  LOGOS[key] = Object.fromEntries(teams.map(t => [t.abbr, t.logo]));

  const rosters = await pool(teams, 6, async t => {
    const j = await getJSON(`${base}/teams/${t.id}/roster`);
    let a = j?.athletes || [];
    if (a.length && Array.isArray(a[0]?.items)) a = a.flatMap(g => g.items || []);
    return a.map(p => ({
      id: String(p.id), n: p.displayName || p.fullName || '', t: t.abbr,
      p: p.position?.abbreviation || '', j: p.jersey || '', inj: p.injuries?.[0]?.status || '',
    })).filter(p => p.id && (L.groups[p.p] || L.groupDefault));
  });
  let players = rosters.flat().map(p => ({ ...p, g: L.groups[p.p] || L.groupDefault }));
  if (LIMIT) players = players.slice(0, LIMIT);
  console.log(`${key}: season ${season}, ${teams.length} teams, ${players.length} players, ${games.length} games in window`);

  // Game logs: this season always fresh, last season from cache
  let done = 0;
  await pool(players, 8, async p => {
    const url = s => `${WEB}/${L.sport}/${L.league}/athletes/${p.id}/gamelog?season=${s}`;
    const [cur, old] = await Promise.all([
      getJSON(url(season)).catch(() => null),
      cached(`${key}/${prev}/${p.id}`, false, () => getJSON(url(prev)).then(j => parseGamelog(j, L, prev, p.g)).catch(() => null)),
    ]);
    p.rows = [...parseGamelog(cur, L, season, p.g), ...(old || [])].sort((a, b) => b[1].localeCompare(a[1]));
    if (++done % 100 === 0) console.log(`  ${key}: ${done}/${players.length} game logs`);
  });
  players = players.filter(p => p.rows.length);

  // Defense vs position: what each team allowed, per game, to each position group
  const objs = new Map(players.map(p => [p.id, p.rows.map(r => rowObj(r, L))]));
  const defRows = s => players.flatMap(p => objs.get(p.id).filter(r => r.s === s && r.st === 2).map(r => ({ ...r, g: p.g })));
  let dr = defRows(season);
  const perTeam = new Map();
  for (const r of dr) { if (!perTeam.has(r.o)) perTeam.set(r.o, new Set()); perTeam.get(r.o).add(r.e); }
  const gp = [...perTeam.values()].map(s => s.size).sort((a, b) => a - b);
  const median = gp[gp.length >> 1] || 0;
  const defSeasons = median < 6 ? [season, prev] : [season];
  if (median < 6) dr = [...dr, ...defRows(prev)];
  const groups = [...new Set(Object.values(L.groups))];
  const evs = {}, sums = {};
  for (const r of dr) {
    (evs[r.o] ??= new Set()).add(r.e);
    const s = ((sums[r.o] ??= {})[r.g] ??= {});
    for (const k of L.defense) s[k] = (s[k] || 0) + (r[k] || 0);
  }
  const abbrs = teams.map(t => t.abbr).filter(a => evs[a]?.size);
  const defense = { seasons: defSeasons, groups, stats: L.defense, games: {}, teams: {} };
  for (const a of abbrs) {
    defense.games[a] = evs[a].size;
    defense.teams[a] = {};
    for (const g of groups) defense.teams[a][g] = {};
  }
  for (const g of groups) for (const k of L.defense) {
    const vals = abbrs.map(a => [a, (sums[a]?.[g]?.[k] || 0) / evs[a].size]).sort((x, y) => x[1] - y[1]);
    vals.forEach(([a, v], i) => (defense.teams[a][g][k] = [round1(v), i + 1]));
  }

  // Players to watch: top recent averages among teams still to play in the slate
  const today = etDate(now);
  const open = games.filter(g => g.state !== 'post');
  const slateDay = open[0]?.day;
  const slate = L.slate === 'day' ? open.filter(g => g.day === slateDay) : open;
  const oppOf = {};
  for (const g of slate) { oppOf[g.home.abbr] ??= { o: g.away.abbr, h: 1, gid: g.id }; oppOf[g.away.abbr] ??= { o: g.home.abbr, h: 0, gid: g.id }; }
  const recentCut = etDate(new Date(now.getTime() - 24 * 864e5));
  const watch = {};
  for (const k of L.watch) {
    const okGroups = L.watchGroups?.[k];
    watch[k] = players
      .filter(p => oppOf[p.t] && !/^out$/i.test(p.inj) && (!okGroups || okGroups.includes(p.g)))
      .map(p => {
        let rs = objs.get(p.id).filter(r => r.s === season);
        if (rs.length < 3) rs = objs.get(p.id);
        if (!rs.length || rs[0].d < recentCut) return null;
        const l10 = rs.slice(0, 10);
        return { id: p.id, n: p.n, t: p.t, p: p.p, ...oppOf[p.t], avg: round1(l10.reduce((s, r) => s + r[k], 0) / l10.length), l5: rs.slice(0, 5).map(r => r[k]).reverse() };
      })
      .filter(x => x && x.avg > 0)
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 10);
  }

  const ctx = await loadContext(base, games, teams, now);
  for (const p of players) {
    const i = ctx.inj.get(p.id);
    if (i) Object.assign(p, { inj: i.st, note: i.c, noteD: i.d });
  }
  console.log(`${key}: news: ${ctx.inj.size} on the injury report, news for ${ctx.news.size} players`);
  ALLPICKS.push(...findPicks(key, L, { players, objs, games, defense, teams, season, now, ctx }));

  // Index: one entry per player with a short recent-form summary
  const index = players.map(p => {
    let rs = objs.get(p.id).filter(r => r.s === season);
    if (!rs.length) rs = objs.get(p.id);
    const l10 = rs.slice(0, 10);
    const sum = Array.isArray(L.summary) ? L.summary : L.summary[p.g];
    const s = sum.map(([k, lab]) => `${round1(l10.reduce((a, r) => a + r[k], 0) / (l10.length || 1))} ${lab}`).join(' · ');
    return { id: p.id, n: p.n, t: p.t, p: p.p, g: p.g, j: p.j, inj: p.inj, ...(p.note ? { note: p.note, noteD: p.noteD } : {}), s, last: rs[0]?.d || '' };
  }).sort((a, b) => a.n.localeCompare(b.n));

  // Write files
  const dir = path.join(OUT, key);
  await mkdir(path.join(dir, 't'), { recursive: true });
  const write = (f, v) => writeFile(path.join(dir, f), JSON.stringify(v));
  await write('teams.json', teams);
  await write('players.json', index);
  await write('defense.json', defense);
  await write('today.json', { today, slateDay: slateDay || null, games, watch });
  for (const t of teams) {
    const mine = players.filter(p => p.t === t.abbr);
    await write(`t/${t.abbr}.json`, { cols: [...META_COLS, ...L.cols], players: Object.fromEntries(mine.map(p => [p.id, p.rows])) });
  }
  console.log(`${key}: done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return { season, prev, label: L.label === 'span' ? `${season - 1}-${String(season).slice(2)}` : String(season), players: index.length, games: games.length };
}

const meta = { updated: new Date().toISOString(), source: 'ESPN', leagues: {} };
for (const k of ONLY) meta.leagues[k] = await buildLeague(k);
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));
// Best first, at most 2 from one game. Exactly the 15 shown go on the record.
ALLPICKS.sort((a, b) => b.score - a.score || b.r10[0] - a.r10[0]);
const perGame = {}, picks = [];
for (const p of ALLPICKS) {
  const g = p.lg + p.gid;
  perGame[g] = (perGame[g] || 0) + 1;
  if (perGame[g] <= 2 && picks.length < 15) picks.push(p);
}
// Up to 3 best bets among the 15, best score first.
picks.filter(p => p.cand).slice(0, 3).forEach(p => (p.best = 1));
for (const p of ALLPICKS) delete p.cand;
const games = Object.fromEntries([...new Set(picks.map(p => p.lg + ':' + p.gid))].map(k => [k, BREAKDOWN[k]]));
await writeFile(path.join(OUT, 'picks.json'), JSON.stringify({ updated: meta.updated, picks, games }));
console.log(`picks: ${ALLPICKS.length} candidates, kept ${picks.length}`);

// ---------- pick history and results ----------
// A pick goes on the record once it has been shown in the top 15 before its game, even if a later
// update drops it, so misses can't quietly disappear. Each one is graded from the game's box score.
let hist = { picks: [] };
try { hist = JSON.parse(await readFile(HISTORY, 'utf8')); } catch {}
// Dec 29, 2026: picks switched to estimated book lines with more weight on the matchup. The old-style
// picks for games that hadn't started yet were replaced before any of them tipped off, so they don't count.
const REDO_AT = Date.parse('2026-12-29T20:30:00Z');
const replaced = p => !p.est && Date.parse(p.date) > REDO_AT;
hist.picks = hist.picks.filter(p => !replaced(p));
const byKey = new Map(hist.picks.map(p => [p.key, p]));
const record = (list, shown) => list.forEach((p, i) => {
  const key = [p.lg, p.gid, p.id, p.k, p.side].join(':');
  // A pick shown as a best bet before its game counts as one, even if it was on the list earlier without the tag.
  if (byKey.has(key)) { const e = byKey.get(key); if (p.best && e.status === 'pending') e.best = 1; return; }
  if (replaced(p)) return;
  const e = { key, lg: p.lg, id: p.id, n: p.n, t: p.t, tl: p.tl || '', est: p.est || 0, best: p.best || 0, o: p.o, h: p.h, date: p.date, gid: p.gid, k: p.k, lab: p.lab, side: p.side, line: p.line, score: p.score, rank: i + 1, shown, status: 'pending' };
  byKey.set(key, e);
  hist.picks.push(e);
});
// Builds that went live before this one, recovered by the workflow (or kept from before the record began).
const seeds = [];
for (const d of await readdir(SEEDS).catch(() => [])) {
  try {
    const m = JSON.parse(await readFile(path.join(SEEDS, d, 'data/meta.json'), 'utf8'));
    const pk = JSON.parse(await readFile(path.join(SEEDS, d, 'data/picks.json'), 'utf8'));
    seeds.push([m.updated, pk.picks || []]);
  } catch {}
}
seeds.sort((a, b) => a[0].localeCompare(b[0]));
for (const [u, list] of seeds) record(list.filter(p => Date.parse(p.date) > Date.parse(u)).slice(0, 15), u);
record(picks, meta.updated);

const nowT = Date.now(), due = hist.picks.filter(p => p.status === 'pending' && Date.parse(p.date) < nowT - 36e5);
const gameKeys = [...new Set(due.map(p => p.lg + ':' + p.gid))];
const boxes = {};
await pool(gameKeys, 4, async g => {
  const [lg, gid] = g.split(':'), L = LEAGUES[lg];
  if (L) boxes[g] = await getJSON(`${SITE}/${L.sport}/${L.league}/summary?event=${gid}`).catch(() => null);
});
let graded = 0;
for (const p of due) {
  const r = gradePick(p, boxes[p.lg + ':' + p.gid]);
  if (r && r.status !== 'live') { Object.assign(p, r, { graded: new Date(nowT).toISOString() }); graded++; }
  else if (Date.parse(p.date) < nowT - 4 * 864e5) Object.assign(p, { status: 'void', note: 'No result found' });
}
hist.picks.sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank);
await mkdir(path.dirname(HISTORY), { recursive: true });
await writeFile(HISTORY, JSON.stringify(hist));
const tally = list => ['hit', 'miss', 'push', 'void'].map(s => list.filter(p => p.status === s).length);
const recent = hist.picks.filter(p => Date.parse(p.date) > nowT - 30 * 864e5 && Date.parse(p.date) < nowT)
  .map(p => ({ ...p, tl: p.tl || LOGOS[p.lg]?.[p.t] || '' }));
await writeFile(path.join(OUT, 'results.json'), JSON.stringify({ updated: meta.updated, all: tally(hist.picks), picks: recent }));
console.log(`results: ${hist.picks.length} picks on record, ${graded} graded this run, record ${tally(hist.picks).join('-')} (hit-miss-push-void)`);
console.log(`wrote ${OUT} (${requests} requests)`);
