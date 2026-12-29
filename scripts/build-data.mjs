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
const ALLPICKS = [], LOGOS = {};
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const fmt = v => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(round1(v)));
const cap = w => w[0].toUpperCase() + w.slice(1);

function findPicks(key, L, { players, objs, games, defense, teams, season, now }) {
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
  const nT = Object.keys(defense.teams).length;
  const cut = etDate(new Date(t - 21 * 864e5));
  const frac = ([h, n]) => (n ? h / n : 0);
  const out = [];
  for (const p of players) {
    const nx = next[p.t];
    if (!nx || p.inj) continue;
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
        const score = 0.22 * (frac(r10) - lift) + 0.13 * (frac(r5) - lift) + 0.27 * m
          + 0.17 * (h2h[1] >= 2 ? frac(h2h) : 0.5) + 0.16 * (ven[1] >= 4 ? frac(ven) : 0.5) + 0.05 * z;
        if (!best || score > best.score) best = { k, side, line, r5, r10, rs, ven, h2h, def, m, avg10, score };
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
    extra.sort((a, b) => b[0] - a[0]);
    why.push(...extra.slice(0, 2).map(x => x[1]));
    let risk = '';
    if (h2h[1] >= 2 && frac(h2h) <= 0.4) risk = `Only ${h2h[0]} of ${h2h[1]} ${side} against the ${opp} over the last two seasons.`;
    else if (ven[1] >= 4 && frac(ven) < 0.5) risk = `Just ${ven[0]} of ${ven[1]} ${side} in ${where} games.`;
    else if (def && m < 0.5) risk = `Middle-of-the-pack matchup: the ${opp} rank ${ordinal(rankFrom)} in ${lab} ${side === 'over' ? 'allowed' : 'held'} to ${L.gnames[p.g]}.`;
    out.push({
      lg: key, id: p.id, n: p.n, t: p.t, tl: tlogo[p.t], est: 1, p: p.p, o: nx.o, h: nx.h, date: nx.g.date, gid: nx.g.id,
      k, lab: PICK_LABEL[k][1], side, line, score: Math.round(best.score * 100),
      r5, r10, rs: thisSeason ? rs : null, h2h: h2h[1] ? h2h : null, why, risk,
    });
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

  ALLPICKS.push(...findPicks(key, L, { players, objs, games, defense, teams, season, now }));

  // Index: one entry per player with a short recent-form summary
  const index = players.map(p => {
    let rs = objs.get(p.id).filter(r => r.s === season);
    if (!rs.length) rs = objs.get(p.id);
    const l10 = rs.slice(0, 10);
    const sum = Array.isArray(L.summary) ? L.summary : L.summary[p.g];
    const s = sum.map(([k, lab]) => `${round1(l10.reduce((a, r) => a + r[k], 0) / (l10.length || 1))} ${lab}`).join(' · ');
    return { id: p.id, n: p.n, t: p.t, p: p.p, g: p.g, j: p.j, inj: p.inj, s, last: rs[0]?.d || '' };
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
await writeFile(path.join(OUT, 'picks.json'), JSON.stringify({ updated: meta.updated, picks }));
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
  if (byKey.has(key) || replaced(p)) return;
  const e = { key, lg: p.lg, id: p.id, n: p.n, t: p.t, tl: p.tl || '', est: p.est || 0, o: p.o, h: p.h, date: p.date, gid: p.gid, k: p.k, lab: p.lab, side: p.side, line: p.line, score: p.score, rank: i + 1, shown, status: 'pending' };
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
