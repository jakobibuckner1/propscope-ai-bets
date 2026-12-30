{
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

// ---------- sports ----------
// research: player game logs are built daily for it. daily/weekly: how games are grouped. kind: its own layout.
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const SPORTS = {
  nfl: { name: 'NFL', path: 'football/nfl', research: true, weekly: true },
  nba: { name: 'NBA', path: 'basketball/nba', research: true, daily: true },
  nhl: { name: 'NHL', path: 'hockey/nhl', research: true, daily: true },
  mlb: { name: 'MLB', path: 'baseball/mlb', research: true, daily: true },
  cfb: { name: 'NCAAF', path: 'football/college-football', q: 'groups=80&limit=300', weekly: true },
  cbb: { name: 'NCAAB', path: 'basketball/mens-college-basketball', q: 'groups=50&limit=300', daily: true },
  wcbb: { name: 'NCAAW', path: 'basketball/womens-college-basketball', q: 'groups=50&limit=300', daily: true },
  wnba: { name: 'WNBA', path: 'basketball/wnba', research: true, daily: true, she: true },
  soccer: {
    name: 'Soccer', kind: 'soccer', base: 'soccer/', daily: true,
    subs: [['eng.1', 'Premier League'], ['uefa.champions', 'Champions League'], ['esp.1', 'La Liga'], ['ger.1', 'Bundesliga'], ['ita.1', 'Serie A'],
      ['fra.1', 'Ligue 1'], ['usa.1', 'MLS'], ['mex.1', 'Liga MX'], ['uefa.europa', 'Europa League'], ['eng.2', 'Championship']],
  },
  ufc: { name: 'UFC', path: 'mma/ufc', kind: 'mma' },
  tennis: { name: 'Tennis', kind: 'tennis', base: 'tennis/', subs: [['atp', 'ATP'], ['wta', 'WTA']] },
  golf: { name: 'Golf', kind: 'golf', base: 'golf/', subs: [['pga', 'PGA Tour'], ['lpga', 'LPGA']] },
};
const RESEARCH = Object.keys(SPORTS).filter(k => SPORTS[k].research);

// ---------- player research config ----------
const BB = [
  ['pts', 'Points', 'PTS'], ['reb', 'Rebounds', 'REB'], ['ast', 'Assists', 'AST'], ['tpm', 'Threes made', '3PM'],
  ['pra', 'Points + rebounds + assists', 'PRA'], ['pr', 'Points + rebounds', 'P+R'], ['pa', 'Points + assists', 'P+A'],
  ['ra', 'Rebounds + assists', 'R+A'], ['stl', 'Steals', 'STL'], ['blk', 'Blocks', 'BLK'], ['sb', 'Steals + blocks', 'STL+BLK'],
  ['tov', 'Turnovers', 'TOV'], ['fgm', 'Field goals made', 'FGM'], ['ftm', 'Free throws made', 'FTM'], ['min', 'Minutes', 'MIN'],
];
const R = {
  nba: {
    stats: BB, log: ['min', 'pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'tov'],
    groups: { G: 'guards', F: 'forwards', C: 'centers' },
    derive: o => { o.pra = o.pts + o.reb + o.ast; o.pr = o.pts + o.reb; o.pa = o.pts + o.ast; o.ra = o.reb + o.ast; o.sb = o.stl + o.blk; },
  },
  nfl: {
    stats: [
      ['pyd', 'Passing yards', 'PASS YDS'], ['ptd', 'Passing touchdowns', 'PASS TD'], ['cmp', 'Completions', 'CMP'],
      ['patt', 'Pass attempts', 'PASS ATT'], ['int', 'Interceptions thrown', 'INT'], ['plng', 'Longest completion', 'LONG PASS'],
      ['ryd', 'Rushing yards', 'RUSH YDS'], ['ratt', 'Rush attempts', 'CARRIES'], ['rlng', 'Longest rush', 'LONG RUSH'],
      ['rec', 'Receptions', 'REC'], ['cyd', 'Receiving yards', 'REC YDS'], ['tgt', 'Targets', 'TARGETS'], ['clng', 'Longest reception', 'LONG REC'],
      ['rryd', 'Rushing + receiving yards', 'RUSH+REC'], ['pryd', 'Passing + rushing yards', 'PASS+RUSH'], ['td', 'Anytime touchdown (rush + rec)', 'ANY TD'],
    ],
    order: {
      QB: ['pyd', 'ptd', 'cmp', 'patt', 'int', 'ryd', 'pryd', 'ratt', 'plng'],
      RB: ['ryd', 'ratt', 'rryd', 'rec', 'cyd', 'tgt', 'td', 'rlng'],
      WR: ['cyd', 'rec', 'tgt', 'rryd', 'td', 'clng', 'ryd'],
      TE: ['cyd', 'rec', 'tgt', 'rryd', 'td', 'clng'],
    },
    log: { QB: ['cmp', 'patt', 'pyd', 'ptd', 'int', 'ryd'], RB: ['ratt', 'ryd', 'rtd', 'rec', 'cyd', 'ctd'], WR: ['rec', 'tgt', 'cyd', 'ctd', 'clng'], TE: ['rec', 'tgt', 'cyd', 'ctd', 'clng'] },
    extra: { rtd: 'RUSH TD', ctd: 'REC TD' },
    groups: { QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends' },
    pick: ['QB', 'RB', 'WR', 'WR', 'TE', 'RB', 'WR', 'TE', 'WR'],
    derive: o => { o.rryd = o.ryd + o.cyd; o.pryd = o.pyd + o.ryd; o.td = o.rtd + o.ctd; },
  },
  nhl: {
    stats: [
      ['pts', 'Points', 'PTS'], ['g', 'Goals', 'GOALS'], ['a', 'Assists', 'AST'], ['sog', 'Shots on goal', 'SOG'],
      ['ppp', 'Power play points', 'PPP'], ['pim', 'Penalty minutes', 'PIM'], ['pm', 'Plus/minus', '+/-'], ['toi', 'Time on ice (minutes)', 'TOI'],
      ['sv', 'Saves', 'SAVES'], ['ga', 'Goals against', 'GA'], ['sa', 'Shots against', 'SA'],
    ],
    order: { F: ['pts', 'g', 'a', 'sog', 'ppp', 'pim', 'toi'], D: ['pts', 'a', 'sog', 'g', 'ppp', 'pim', 'toi'], G: ['sv', 'ga', 'sa'] },
    log: { F: ['toi', 'g', 'a', 'pts', 'sog', 'ppp', 'pim'], D: ['toi', 'g', 'a', 'pts', 'sog', 'ppp', 'pim'], G: ['sa', 'sv', 'ga'] },
    extra: { ppg: 'PPG', ppa: 'PPA', shg: 'SHG', gs: 'GS' },
    groups: { F: 'forwards', D: 'defensemen', G: 'goalies' },
    pick: ['F', 'F', 'D', 'F', 'G', 'F', 'D', 'F', 'F'],
    derive: o => { o.ppp = o.ppg + o.ppa; },
  },
  mlb: {
    stats: [
      ['h', 'Hits', 'HITS'], ['tb', 'Total bases', 'TB'], ['hrr', 'Hits + runs + RBIs', 'H+R+RBI'], ['hr', 'Home runs', 'HR'],
      ['r', 'Runs', 'RUNS'], ['rbi', 'Runs batted in', 'RBI'], ['s1', 'Singles', '1B'], ['bb', 'Walks', 'BB'], ['so', 'Strikeouts (batting)', 'SO'],
      ['sb', 'Stolen bases', 'SB'], ['k', 'Strikeouts', 'K'], ['outs', 'Outs recorded', 'OUTS'], ['ha', 'Hits allowed', 'H ALLOWED'],
      ['er', 'Earned runs', 'ER'], ['bba', 'Walks allowed', 'BB ALLOWED'], ['pc', 'Pitches', 'PITCHES'],
    ],
    order: { H: ['h', 'tb', 'hrr', 'hr', 'r', 'rbi', 's1', 'bb', 'so', 'sb'], P: ['k', 'outs', 'ha', 'er', 'bba', 'pc'] },
    log: { H: ['ab', 'h', 'r', 'rbi', 'hr', 'bb', 'so'], P: ['outs', 'ha', 'er', 'bba', 'k', 'pc'] },
    extra: { ab: 'AB', d2: '2B', d3: '3B', ra: 'R', hra: 'HR', bf: 'BF' },
    groups: { H: 'hitters', P: 'pitchers' },
    pick: ['H', 'H', 'H', 'H', 'P', 'H', 'H', 'P', 'H'],
    derive: o => { o.s1 = o.h - o.d2 - o.d3 - o.hr; o.tb = o.h + o.d2 + 2 * o.d3 + 3 * o.hr; o.hrr = o.h + o.r + o.rbi; },
  },
};
R.wnba = R.nba;
const META = {};
for (const lg in R) {
  const short = { ...(R[lg].extra || {}) }, long = {};
  for (const [k, l, s] of R[lg].stats) { short[k] = s; long[k] = l; }
  META[lg] = { short, long };
}
const statsFor = (lg, p) => R[lg].order?.[p.g] || R[lg].stats.map(s => s[0]);
const logCols = (lg, p) => (Array.isArray(R[lg].log) ? R[lg].log : R[lg].log[p.g] || Object.values(R[lg].log)[0]);
const he = lg => (SPORTS[lg].she ? 'she' : 'he');

// ---------- small helpers ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('ps:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ps:' + k, JSON.stringify(v)); } catch {} },
};
const r1 = v => Math.round(v * 10) / 10;
const pct = (h, n) => (n ? Math.round((100 * h) / n) : 0);
const tone = p => (p >= 70 ? 'good' : p >= 50 ? 'ok' : 'bad');
const localDay = (d = new Date()) => d.toLocaleDateString('en-CA');
const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dayName = day => {
  const t = localDay();
  if (day === t) return 'Today';
  if (day === addDays(t, 1)) return 'Tomorrow';
  if (day === addDays(t, -1)) return 'Yesterday';
  return new Date(day + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};
const dayChip = day => {
  const t = localDay();
  if ([addDays(t, -1), t, addDays(t, 1)].includes(day)) return dayName(day);
  const d = new Date(day + 'T12:00:00');
  return `${d.toLocaleDateString([], { weekday: 'short' })} ${d.getDate()}`;
};
const clock = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const md = d => { const [y, m, dd] = d.split('-'); return `${+m}/${+dd}` + (y === localDay().slice(0, 4) ? '' : '/' + y.slice(2)); };
const ml = v => (v == null ? '' : v > 0 ? '+' + v : String(v));
const implied = v => (v == null ? null : v < 0 ? -v / (-v + 100) : 100 / (v + 100));
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const since = d => { const m = (Date.now() - Date.parse(d)) / 6e4; return !(m >= 0) ? '' : m < 60 ? `${Math.max(1, Math.round(m))}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const byDate = (a, b) => String(a.date).localeCompare(String(b.date));
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '');
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Inside Claude's page frame, outside images and calls are blocked, so skip them there.
const web = () => !window.claude;
const img = src => (web() && src ? `<img alt="" loading="lazy" src="${esc(src)}" onerror="this.remove()">` : '');
const face = (lg, p, big) => `<span class="face${big ? ' big' : ''}">${esc(initials(p.n))}${img(`https://a.espncdn.com/i/headshots/${lg}/players/full/${p.id}.png`)}</span>`;
const logo = (lg, t) => `<span class="logo"><span>${esc(t.abbr || '')}</span>${img(t.logo || (RESEARCH.includes(lg) && t.abbr ? `https://a.espncdn.com/i/teamlogos/${lg}/500/${String(t.abbr).toLowerCase()}.png` : ''))}</span>`;
const icon = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.6l6.1-.8z" fill="currentColor"/></svg>',
};

// ---------- daily data (player research) ----------
const memo = {};
function get(p) {
  return (memo[p] ??= fetch('data/' + p, { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(`Couldn't load ${p} (${r.status})`); return r.json(); })
    .catch(e => { delete memo[p]; throw e; }));
}
const LG = {};
async function league(lg) {
  if (LG[lg]) return LG[lg];
  const [players, teams, today, defense] = await Promise.all(['players', 'teams', 'today', 'defense'].map(f => get(`${lg}/${f}.json`)));
  return (LG[lg] = {
    lg, players, teams, today, defense,
    byId: new Map(players.map(p => [p.id, p])),
    team: Object.fromEntries(teams.map(t => [t.abbr, t])),
    names: players.map(p => norm(p.n)),
  });
}
const LOGS = {};
async function gameLog(lg, p) {
  const key = lg + '-' + p.id;
  if (LOGS[key]) return LOGS[key];
  const shard = await get(`${lg}/t/${p.t}.json`);
  const cols = shard.cols, rows = shard.players[p.id] || [];
  return (LOGS[key] = rows.map(r => {
    const o = {};
    cols.forEach((c, i) => (o[c] = i < 8 ? r[i] : r[i] ?? 0));
    R[lg].derive(o);
    return o;
  }));
}
const nextGame = (L, abbr) => L.today.games.find(g => g.state !== 'post' && (g.home.abbr === abbr || g.away.abbr === abbr));

// ---------- live scores, straight from ESPN on the phone ----------
const sub = lg => { const c = SPORTS[lg], v = store.get('sub:' + lg, null); return c.subs?.some(s => s[0] === v) ? v : c.subs?.[0][0]; };
const pathOf = lg => { const c = SPORTS[lg]; return c.subs ? c.base + sub(lg) : c.path; };
async function scoreboard(lg, day) {
  const qs = new URLSearchParams(SPORTS[lg].q || '');
  if (day) qs.set('dates', day.replaceAll('-', ''));
  const q = qs.toString(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(`${ESPN}${pathOf(lg)}/scoreboard${q ? '?' + q : ''}`, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
function parseGame(ev) {
  const c = ev.competitions?.[0] || {};
  const side = ha => {
    const t = (c.competitors || []).find(x => x.homeAway === ha) || {}, tm = t.team || {}, rk = t.curatedRank?.current;
    return { abbr: tm.abbreviation || '', name: tm.shortDisplayName || tm.displayName || tm.name || '', logo: tm.logo || '', score: t.score ?? '', rec: t.records?.[0]?.summary || '', rank: rk && rk <= 25 ? rk : null, winner: !!t.winner };
  };
  const o = c.odds?.[0];
  const price = (team, key) => {
    const v = team?.moneyLine ?? o?.moneyline?.[key]?.close?.odds ?? o?.moneyline?.[key]?.open?.odds;
    if (v == null || v === '') return null;
    if (/even/i.test(String(v))) return 100;
    const n = parseInt(String(v).replace('+', ''), 10);
    return Number.isFinite(n) ? n : null;
  };
  return {
    id: String(ev.id), date: ev.date, day: localDay(new Date(ev.date)),
    state: ev.status?.type?.state || 'pre', detail: ev.status?.type?.shortDetail || ev.status?.type?.detail || '',
    home: side('home'), away: side('away'), note: c.notes?.[0]?.headline || '',
    tv: c.broadcasts?.flatMap(b => b.names || [])?.[0] || c.geoBroadcasts?.[0]?.media?.shortName || '',
    odds: o ? { line: o.details || '', total: o.overUnder ?? null, homeML: price(o.homeTeamOdds, 'home'), awayML: price(o.awayTeamOdds, 'away'), drawML: price(o.drawOdds, 'draw') } : null,
  };
}
const fromData = L => g => ({ ...g, home: { ...g.home, name: L.team[g.home.abbr]?.short || g.home.abbr }, away: { ...g.away, name: L.team[g.away.abbr]?.short || g.away.abbr } });

// ---------- state ----------
const S = {
  lg: SPORTS[store.get('lg')] ? store.get('lg') : 'nfl', meta: null, tok: 0, cur: null, pendingStat: null, lines: {}, watch: {}, day: {},
  games: [], timer: 0, inApp: 0,
  ui: { stat: null, side: 'over', range: 'L10', split: 'all', opp: null, bar: null },
};
const saved = { get: () => store.get('saved', []), has: (lg, id) => saved.get().some(x => x.lg === lg && x.id === id) };
function remember(lg, p) {
  const r = store.get('recent', []).filter(x => !(x.lg === lg && x.id === p.id));
  r.unshift({ lg, id: p.id, n: p.n, t: p.t });
  store.set('recent', r.slice(0, 12));
}
function setLeague(lg) {
  S.lg = lg;
  store.set('lg', lg);
  document.querySelectorAll('#nav [data-act=lg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === lg));
  const b = $(`#nav [data-v="${lg}"]`), nav = $('#nav');
  if (b && nav) nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2;
}
const stopTimer = () => { clearTimeout(S.timer); S.timer = 0; };

// ---------- home ----------
function renderHome() {
  stopTimer();
  const tok = ++S.tok, lg = S.lg, c = SPORTS[lg];
  S.cur = null;
  const rec = store.get('recent', []), sav = saved.get();
  const chipList = list => list.map(x => `<a class="chip" href="#${esc(x.lg)}-${esc(x.id)}">${esc(x.n)}<small>${esc(x.t)}</small></a>`).join('');
  const t = localDay(), sel = S.day[lg] || t;
  const days = c.daily ? `<div class="chips days" role="group" aria-label="Day">${[-1, 0, 1, 2, 3, 4, 5].map(n => addDays(t, n)).map(d =>
    `<button class="chip" data-act="day" data-v="${d}" aria-pressed="${d === sel}">${esc(dayChip(d))}</button>`).join('')}</div>` : '';
  const subs = c.subs ? `<div class="chips subs" role="group" aria-label="League">${c.subs.map(([k, n]) => `<button class="chip" data-act="sub" data-v="${k}" aria-pressed="${k === sub(lg)}">${esc(n)}</button>`).join('')}</div>` : '';
  const title = c.weekly ? 'This week' : c.kind === 'golf' ? 'Leaderboard' : c.kind === 'mma' ? 'Fight card' : c.kind === 'tennis' || c.kind === 'soccer' ? 'Matches' : 'Games';
  app.innerHTML = `
  <section class="hero" style="margin-top:0">
    ${c.research ? `<h1>How often does ${he(lg)} clear it? <em>${esc(c.name)}</em></h1>` : `<h1>${esc(c.name)} <em>${c.kind === 'mma' || c.kind === 'tennis' || c.kind === 'golf' ? 'scores and results' : 'scores and lines'}</em></h1>`}
    <div class="sbar">${icon.search}<input id="q" type="search" placeholder="Search any player" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" aria-label="Search players"></div>
    <div class="results" id="results"></div>
  </section>
  <section id="picks"></section>
  <section id="record"></section>
  ${sav.length ? `<section class="saved"><div class="sh"><h2>Starred</h2></div><div class="chips">${chipList(sav)}</div></section>` : ''}
  ${rec.length ? `<section class="saved"><div class="sh"><h2>Recent</h2><button class="chip" data-act="clear-recent" style="min-height:32px">Clear</button></div><div class="chips">${chipList(rec)}</div></section>` : ''}
  <section>
    <div class="sh"><h2>${title}</h2><span id="gn"></span></div>
    ${subs}${days}
    <div id="games"><p class="empty">Loading live scores…</p></div>
  </section>
  ${c.research ? '<section id="watch"></section>' : ''}
  ${footer(c.research)}`;
  $('#q').addEventListener('input', search);
  get('picks.json').then(d => { if (tok === S.tok) renderPicks(d); }).catch(() => {});
  showRecord(tok);
  if (c.research) league(lg).then(L => { if (tok === S.tok) renderWatch(L); }).catch(() => {});
  loadGames(tok);
}

async function loadGames(tok) {
  const lg = S.lg, c = SPORTS[lg];
  const day = c.daily ? S.day[lg] || localDay() : null;
  let events = null, games = null;
  if (web()) { try { events = (await scoreboard(lg, day)).events || []; } catch {} }
  if (tok !== S.tok) return;
  const cached = !events && c.research;
  if (cached) {
    try { const L = await league(lg); games = L.today.games.filter(g => !day || g.day === day).map(fromData(L)).map(g => (g.state === 'in' ? { ...g, detail: g.detail + ' (saved)' } : g)); } catch {}
    if (tok !== S.tok) return;
  }
  const box = $('#games');
  if (!box) return;
  const open = new Set([...box.querySelectorAll('.game.open')].map(x => x.dataset.gid));
  const wasMore = box.querySelector('details.more')?.open;
  let html, live = false, n = 0;
  if (events && c.kind === 'mma') { html = mmaHTML(events); live = events.some(e => e.status?.type?.state === 'in'); }
  else if (events && c.kind === 'tennis') { html = tennisHTML(events); live = html.includes('class="live"'); }
  else if (events && c.kind === 'golf') { html = golfHTML(events); live = events.some(e => e.status?.type?.state === 'in'); }
  else if (events || games) {
    games ??= events.map(parseGame);
    html = timeline(lg, games, day, cached);
    live = games.some(g => g.state === 'in');
    n = games.length;
  } else html = `<div class="err">Couldn't reach live scores. Check your connection.<br><button class="chip" style="margin-top:10px" data-act="reload">Try again</button></div>`;
  S.games = games || [];
  box.innerHTML = html;
  if (wasMore && box.querySelector('details.more')) box.querySelector('details.more').open = true;
  for (const id of open) box.querySelector(`.game[data-gid="${CSS.escape(id)}"] [data-act=game]`)?.click();
  const unit = c.kind === 'soccer' ? ['match', 'matches'] : ['game', 'games'];
  $('#gn').textContent = n ? `${n} ${unit[n > 1 ? 1 : 0]}` : '';
  const note = $('#live-note');
  if (note) note.textContent = events ? `Scores from ESPN, checked ${clock(new Date().toISOString())}${live ? ', refreshing every 30 seconds' : ''}.` : cached && games ? 'Live scores are unavailable right now, so this is the saved schedule.' : '';
  // Keep it fresh while the page is open: every 30 s during live games, every 5 min otherwise.
  stopTimer();
  if (S.rec?.tok === tok) liveGrade(tok);
  if (events) S.timer = setTimeout(() => { if (tok === S.tok && !document.hidden) loadGames(tok); }, live ? 30e3 : 300e3);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.cur == null && $('#games')) loadGames(S.tok); });

function timeline(lg, games, day, stale) {
  const c = SPORTS[lg], today = localDay(), unit = c.kind === 'soccer' ? 'matches' : 'games';
  if (!games.length) return `<p class="empty">No ${unit} ${day ? (day === today ? 'today' : 'on ' + esc(dayName(day))) : 'on the schedule right now'}.${c.daily ? ' Try another day.' : ''}</p>`;
  const grid = list => `<div class="games">${list.map(g => gameCard(lg, g)).join('')}</div>`;
  const live = games.filter(g => g.state === 'in').sort(byDate);
  const up = games.filter(g => g.state === 'pre').sort(byDate);
  const fin = games.filter(g => g.state === 'post').sort((a, b) => byDate(b, a));
  let h = '';
  if (live.length) h += stale ? `<h3 class="day">In progress at the last update</h3>${grid(live)}` : `<h3 class="day lv"><i class="dot"></i>Live now</h3>${grid(live)}`;
  for (const d of [...new Set(up.map(g => g.day))]) {
    const label = d === today ? (live.length || fin.length ? 'Later today' : 'Today') : dayName(d);
    h += `<h3 class="day">${esc(label)}</h3>${grid(up.filter(g => g.day === d))}`;
  }
  // Weekly sports: today's finals stay in view, the rest of the week folds away.
  const recent = c.weekly ? fin.filter(g => g.day === today) : fin, older = c.weekly ? fin.filter(g => g.day !== today) : [];
  if (recent.length) h += `<h3 class="day">Final</h3>${grid(recent)}`;
  if (older.length) h += `<details class="more"${!live.length && !up.length && !recent.length ? ' open' : ''}><summary>Earlier this week (${older.length} final)</summary>${grid(older)}</details>`;
  return h;
}

function gameCard(lg, g) {
  const c = SPORTS[lg], soccer = c.kind === 'soccer', pre = g.state === 'pre', o = g.odds;
  const row = t => {
    const price = o ? (t === g.home ? o.homeML : o.awayML) : null, p = implied(price);
    return `<div class="tr${g.state === 'post' && t.winner ? ' won' : ''}">${logo(lg, t)}<span class="tn">${t.rank ? `<i class="rk">${t.rank}</i>` : ''}${esc(t.name || t.abbr)} <small>${esc(t.rec)}</small></span>
      <span class="ml">${pre && price != null ? `${esc(ml(price))}<small>${Math.round(p * 100)}%</small>` : ''}</span>
      <span class="score">${pre ? '' : esc(t.score)}</span></div>`;
  };
  const day = dayName(g.day);
  const when = pre ? `${day === 'Today' ? '' : esc(day) + ' · '}${esc(clock(g.date))}${g.tv ? ' · ' + esc(g.tv) : ''}` : g.state === 'in' ? `<span class="live">Live</span> · ${esc(g.detail)}` : esc(g.detail || 'Final');
  const foot = [o?.line, o?.total != null ? 'O/U ' + o.total : '', soccer && pre && o?.drawML != null ? 'Draw ' + ml(o.drawML) : ''].filter(Boolean).join(' · ');
  return `<article class="card game st-${esc(g.state)}" data-gid="${esc(g.id)}">
    <div class="gh"><span>${when}</span>${g.note ? `<span class="gn">${esc(g.note)}</span>` : ''}</div>
    ${soccer ? row(g.home) + row(g.away) : row(g.away) + row(g.home)}
    <div class="gf"><span>${esc(foot || (pre ? 'No line yet' : ''))}</span>${c.research ? `<button type="button" data-act="game" data-gid="${esc(g.id)}" aria-expanded="false">Players</button>` : ''}</div>
    ${c.research ? '<div class="gpl"></div>' : ''}
  </article>`;
}

function gamePlayers(L, g) {
  const lead = p => parseFloat(p.s) || 0;
  const pick = R[L.lg].pick;
  const col = abbr => {
    const all = L.players.filter(p => p.t === abbr).sort((a, b) => lead(b) - lead(a));
    // Mixed-stat sports: take the best few at each position instead of sorting saves against points.
    const list = pick ? pick.map(g => { const i = all.findIndex(p => p.g === g); return i < 0 ? null : all.splice(i, 1)[0]; }).filter(Boolean) : all.slice(0, 9);
    return `<div><h3>${esc(L.team[abbr]?.short || abbr)}</h3>${list.map(p => `<a href="#${L.lg}-${esc(p.id)}"><span>${esc(p.n)}${p.inj ? ` <span class="inj">${esc(p.inj)}</span>` : ''}</span><small>${esc(p.s)}</small></a>`).join('') || '<small>No players</small>'}</div>`;
  };
  return col(g.away.abbr) + col(g.home.abbr);
}

const stateOf = x => x?.status?.type?.state;
const evHead = (name, sub) => `<div class="evh"><h3>${esc(name)}</h3>${sub ? `<small>${sub}</small>` : ''}</div>`;
const evDate = iso => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function mmaHTML(events) {
  if (!events.length) return '<p class="empty">No UFC event on the schedule right now.</p>';
  return events.map(e => {
    const st = stateOf(e);
    const bouts = [...(e.competitions || [])].reverse();
    const head = [st === 'pre' ? esc(evDate(e.date)) : st === 'in' ? '<span class="live">Live</span>' : esc(e.status?.type?.detail || 'Final'), esc(e.venues?.[0]?.fullName || '')].filter(Boolean).join(' · ');
    return `<article class="card ev">${evHead(e.name, head)}${bouts.map((c, i) => {
      const f = x => (x ? `<span class="f${x.winner ? ' win' : ''}"><b>${esc(x.athlete?.displayName || 'TBA')}</b><small>${esc(x.records?.[0]?.summary || '')}${x.winner ? ' · Won' : ''}</small></span>` : '');
      const s = stateOf(c);
      return `<div class="bout"><div class="bh"><small>${i === 0 ? 'Main event · ' : ''}${esc(c.type?.abbreviation || '')}</small><small>${s === 'in' ? '<span class="live">Live</span>' : s === 'post' ? esc(c.status?.type?.detail || 'Final') : ''}</small></div>
        <div class="bf">${f(c.competitors?.[0])}<span class="vs">vs</span>${f(c.competitors?.[1])}</div></div>`;
    }).join('')}</article>`;
  }).join('') + '<p class="note">ESPN doesn\'t publish UFC betting lines, so fights show records and results.</p>';
}
function tennisHTML(events) {
  if (!events.length) return '<p class="empty">No tournament on right now.</p>';
  return events.map(e => {
    const ms = (e.groupings || []).filter(g => /singles/i.test(g.grouping?.displayName || '')).flatMap(g => g.competitions || []);
    const live = ms.filter(c => stateOf(c) === 'in'), up = ms.filter(c => stateOf(c) === 'pre').sort(byDate), fin = ms.filter(c => stateOf(c) === 'post').sort((a, b) => byDate(b, a));
    const match = c => {
      const row = x => `<div class="tp${x.winner ? ' win' : ''}"><span>${esc(x.athlete?.displayName || x.roster?.displayName || 'TBD')}</span><span class="sets">${(x.linescores || []).map(l => `<i>${l.value != null ? Math.round(l.value) : ''}</i>`).join('')}</span></div>`;
      const s = stateOf(c);
      return `<div class="match"><div class="bh"><small>${esc(c.round?.displayName || '')}</small><small>${s === 'in' ? '<span class="live">Live</span>' : s === 'pre' ? esc(dayName(localDay(new Date(c.date))) + ' ' + clock(c.date)) : 'Final'}</small></div>${(c.competitors || []).map(row).join('')}</div>`;
    };
    const sec = (t, l) => (l.length ? `<h4>${t}</h4>${l.slice(0, 30).map(match).join('')}` : '');
    const dates = [e.date, e.endDate].filter(Boolean).map(d => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric' })).join(' – ');
    return `<article class="card ev">${evHead(e.name, esc(dates))}${sec('Live now', live)}${sec('Upcoming', up)}${sec('Results', fin)}${ms.length ? '' : '<p class="note">No singles matches listed yet.</p>'}</article>`;
  }).join('') + '<p class="note">ESPN doesn\'t publish tennis betting lines, so matches show scores and results.</p>';
}
function golfHTML(events) {
  if (!events.length) return '<p class="empty">No tournament on right now.</p>';
  return events.map(e => {
    const ps = [...(e.competitions?.[0]?.competitors || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).slice(0, 60);
    const rounds = Math.min(4, Math.max(0, ...ps.map(x => x.linescores?.length || 0)));
    let pos = 0;
    const rows = ps.map((x, i) => {
      const same = j => ps[j] && ps[j].score === x.score;
      if (!same(i - 1)) pos = i + 1;
      return `<tr><td>${same(i - 1) || same(i + 1) ? 'T' : ''}${pos}</td><td>${esc(x.athlete?.displayName || '')}</td><td><b>${esc(x.score ?? '')}</b></td>${Array.from({ length: rounds }, (_, r) => `<td>${esc(x.linescores?.[r]?.value ?? '')}</td>`).join('')}</tr>`;
    }).join('');
    return `<article class="card ev">${evHead(e.name, esc(e.status?.type?.detail || e.status?.type?.description || ''))}
      <div class="scroll"><table class="lb"><thead><tr><th>Pos</th><th>Player</th><th>Score</th>${Array.from({ length: rounds }, (_, r) => `<th>R${r + 1}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></article>`;
  }).join('') + '<p class="note">ESPN doesn\'t publish golf betting lines, so this shows the leaderboard.</p>';
}

function renderWatch(L) {
  const box = $('#watch'), lg = L.lg, watch = L.today.watch || {};
  if (!box) return;
  const ws = Object.keys(watch).filter(k => watch[k]?.length);
  if (!ws.length) { box.innerHTML = ''; return; }
  const wk = ws.includes(S.watch[lg]) ? S.watch[lg] : ws[0];
  box.innerHTML = `<div class="sh"><h2>Players to watch</h2><span>last 10 avg</span></div>
    <div class="chips" role="group" aria-label="Stat">${ws.map(k => `<button class="chip" data-act="wtab" data-v="${k}" aria-pressed="${k === wk}">${esc(META[lg].short[k])}</button>`).join('')}</div>
    <div class="wl" id="wl">${watchRows(lg, watch[wk], wk)}</div>`;
}
function watchRows(lg, list, k) {
  if (!list?.length) return '<p class="empty">No one to show for this stat yet.</p>';
  return list.map((w, i) => {
    const mx = Math.max(...w.l5, 1);
    return `<a class="wrow" href="#${lg}-${esc(w.id)}" data-stat="${k}">
      <span class="rk">${i + 1}</span>
      <span class="who"><b>${esc(w.n)}</b><small>${esc(w.t)} ${w.h ? 'vs' : '@'} ${esc(w.o)} · ${esc(w.p)}</small></span>
      <span class="spark" aria-label="last 5: ${esc(w.l5.join(', '))}">${w.l5.map(v => `<i style="height:${Math.max(6, (100 * Math.max(0, v)) / mx)}%"></i>`).join('')}</span>
      <span class="avg"><b>${w.avg >= 100 ? Math.round(w.avg) : r1(w.avg)}</b><small>${esc(META[lg].short[k])}</small></span></a>`;
  }).join('');
}

async function search(e) {
  const q = norm(e.target.value).trim();
  const box = $('#results');
  if (!q) { box.innerHTML = ''; return; }
  const toks = q.split(/\s+/);
  const order = SPORTS[S.lg].research ? [S.lg, ...RESEARCH.filter(k => k !== S.lg)] : RESEARCH;
  const Ls = (await Promise.allSettled(order.map(league))).filter(r => r.status === 'fulfilled').map(r => r.value);
  if (norm(e.target.value).trim() !== q) return;
  const hits = [];
  for (const L of Ls) {
    L.players.forEach((p, i) => {
      const words = L.names[i].split(' ');
      if (toks.every(t => words.some(w => w.startsWith(t))) || L.names[i].includes(q))
        hits.push({ L, p, score: (L.lg === S.lg ? 0 : 10) + (words[0].startsWith(toks[0]) ? 0 : 1) + (p.inj ? 0.5 : 0) });
    });
  }
  hits.sort((a, b) => a.score - b.score || a.p.n.localeCompare(b.p.n));
  box.innerHTML = hits.slice(0, 15).map(({ L, p }) => `<a class="pl" href="#${L.lg}-${esc(p.id)}">${face(L.lg, p)}
      <span class="who"><b>${esc(p.n)}${p.inj ? ` <span class="inj">${esc(p.inj)}</span>` : ''}</b><small>${esc(p.t)} · ${esc(p.p)} · ${esc(p.s)}</small></span><em>${L.lg.toUpperCase()}</em></a>`).join('')
    || '<p class="empty" style="padding:12px;color:#fff">No player by that name. Player stats cover the NFL, NBA, NHL, MLB and WNBA.</p>';
}

function footer(research) {
  const m = S.meta;
  const when = m?.updated ? new Date(m.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return `<footer>
    <p>${research ? `Player stats from ESPN${when ? `, updated ${esc(when)}` : ''}. ` : ''}<span id="live-note"></span></p>
    <p>PropScope's picks are a reading of past results, not a promise, and it never sells picks. For research and entertainment, 21+. Gambling problem? Call 1-800-GAMBLER.</p>
  </footer>`;
}
function showError(e) {
  app.innerHTML = `<div class="err"><b>Couldn't load the data.</b><br>${esc(e.message || e)}<br><button class="chip" style="margin-top:10px" data-act="retry">Try again</button></div>`;
}

// ---------- picks of the day ----------
function renderPicks(d) {
  const box = $('#picks');
  if (!box) return;
  const now = Date.now();
  const all = d.picks || [], list = all.filter(p => Date.parse(p.date) > now).slice(0, 15);
  const when = d.updated ? clock(d.updated) : '';
  if (!list.length) {
    box.innerHTML = `<div class="sh"><h2>Top picks of the day</h2></div><p class="note">${all.length ? 'All of the current picks are underway; see how they do below.' : 'No picks right now.'} New picks come with the next update, every few hours.</p>`;
    return;
  }
  const rate = (lab, r) => (r ? `<span><small>${lab}</small><b class="${tone(pct(r[0], r[1]))}">${r[0]}/${r[1]}</b></span>` : '');
  const card = (p, i) => {
    const day = dayName(localDay(new Date(p.date)));
    return `<article class="pick${p.best ? ' best' : ''}"><a class="pk-link" href="#${esc(p.lg)}-${esc(p.id)}" data-pick="${esc(p.k)}|${esc(p.side)}|${esc(p.line)}">
      ${p.best ? '<span class="pk-badge">Best bet</span>' : ''}
      <div class="pk-top">
        <span class="pk-face">${face(p.lg, p, true)}<span class="pk-rank">${i + 1}</span></span>
        <span class="who"><b>${esc(p.n)}</b><small class="tm">${logo(p.lg, { abbr: p.t, logo: p.tl })}${esc(p.t)} ${p.h ? 'vs' : '@'} ${esc(p.o)}</small><small>${esc(day === 'Today' ? '' : day + ' ')}${esc(clock(p.date))} · ${esc(p.lg.toUpperCase())}</small></span>
        <span class="pk-bet ${esc(p.side)}"><small>${esc(p.side)}</small><b>${esc(p.line)}</b><small>${esc(p.lab)}</small></span>
      </div>
      <div class="pk-rates">${rate('L5', p.r5)}${rate('L10', p.r10)}${p.rs ? `<span><small>Season</small><b>${pct(p.rs[0], p.rs[1])}%</b></span>` : ''}${rate('H2H', p.h2h)}<span class="pk-score"><small>Score</small><b>${esc(p.score)}</b></span></div>
      <ul class="pk-why">${p.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
      ${p.risk ? `<p class="pk-risk"><b>Watch out:</b> ${esc(p.risk)}</p>` : ''}
      ${p.news?.length ? `<div class="pk-news">${p.news.map(x => `<p${x.k === 'Off the field' ? ' class="off"' : ''}><b>${esc(x.k)}</b> ${esc(x.h)}${x.d ? ` <small>${esc(since(x.d))}</small>` : ''}</p>`).join('')}</div>` : ''}
    </a>${fullBreakdown(p, d.games?.[p.lg + ':' + p.gid])}</article>`;
  };
  const bestN = list.filter(p => p.best).length;
  const shown = S.picksAll ? list : list.slice(0, Math.max(5, list.findLastIndex(p => p.best) + 1));
  box.innerHTML = `<div class="sh"><h2>Top ${all.length} picks of the day</h2>${list.length < all.length ? `<span>${list.length} still to play</span>` : ''}</div>
    <p class="note pk-how">PropScope's best over/under spots for upcoming games. The score (out of 100) weighs the matchup, head to head, home/road splits and recent form, then adjusts for the latest injury report, teammates who are out, Vegas game lines and rest. Fliff and other books don't publish their prop lines, so each line is an estimate of where books set it, with recent games counting most. If Fliff's line is different, tap the pick and set Fliff's number: the hit rates update.${when ? ` Updated ${esc(when)}.` : ''}</p>
    ${bestN ? `<p class="note pk-bestnote"><b>Best bet</b> marks the ${bestN === 1 ? 'pick' : `${bestN} picks`} where every signal agrees and nothing in the news cuts against it. Even those aren't sure things: books set lines so each side wins about half the time, and the best bettors hit around 55 to 60%.</p>` : ''}
    <div class="picks">${shown.map(card).join('')}</div>
    ${list.length > 5 ? `<button class="chip pk-more" data-act="picks-all">${S.picksAll ? 'Show top 5' : `Show all ${list.length}`}</button>` : ''}
    <p class="note">Picks come from past results only, with no inside information. No pick is a sure thing.</p>`;
}

// The full breakdown of a pick's game, opened from the card.
function fullBreakdown(p, g) {
  if (!g) return '';
  const res = r => `<span class="bd-g ${r.w === 'W' ? 'w' : r.w === 'L' ? 'l' : ''}" title="${esc(r.d)}">${esc(r.w || '–')}</span>`;
  const team = t => `<div class="bd-team">
      <div class="bd-head">${logo(p.lg, { abbr: t.abbr, logo: t.logo })}<b>${esc(t.name)}</b><small>${esc(t.rec)}${t.streak ? ` · ${t.streak[0] === 'W' ? 'won' : 'lost'} ${esc(t.streak.slice(1))} straight` : ''}</small></div>
      ${t.last5.length ? `<p><small>Last ${t.last5.length}</small> ${t.last5.map(res).join('')} <span class="bd-sc">${t.last5.slice(0, 3).map(r => `${r.w} ${r.h ? 'vs' : '@'} ${r.o} ${r.sc}`).map(esc).join(' · ')}</span></p>` : ''}
      ${t.rest != null ? `<p><small>Rest</small> ${t.rest <= 0 ? 'Played yesterday (back-to-back)' : `${t.rest} day${t.rest === 1 ? '' : 's'} off`}</p>` : ''}
      <p><small>Out or questionable</small> ${t.out.length ? t.out.map(o => `<span class="bd-out${o.key ? ' key' : ''}">${esc(o.n)}${o.pos ? ` (${esc(o.pos)})` : ''} <em>${esc(o.st)}${o.ty ? ', ' + esc(o.ty) : ''}</em></span>`).join(', ') + (t.more ? `, and ${t.more} more` : '') : 'Nobody listed'}</p>
      ${t.news.length ? `<ul class="bd-news">${t.news.map(n => `<li>${esc(n.h)} <small>${esc(since(n.d))}</small></li>`).join('')}</ul>` : ''}
    </div>`;
  return `<details class="pk-full"><summary>Full breakdown: ${esc(g.teams[0].abbr)} @ ${esc(g.teams[1].abbr)}</summary>
    ${g.line || g.total ? `<p class="bd-line"><small>${esc(g.book || 'Line')}</small> ${esc(g.line || '')}${g.total ? ` · O/U ${esc(g.total)}` : ''}</p>` : ''}
    ${g.teams.map(team).join('')}
    <p class="note">Bold names are regulars whose absence is new, so it isn't in recent stats yet. Injury notes and headlines come from ESPN.</p>
  </details>`;
}

// ---------- how the picks did ----------
// Grading matches scripts/build-data.mjs: the game's ESPN box score decides it.
const BOX = {
  pts: (m, lg) => (lg === 'nhl' ? m.goals + m.assists : m.points),
  reb: m => m.rebounds, ast: m => m.assists, pra: m => m.points + m.rebounds + m.assists,
  tpm: m => m['threePointFieldGoalsMade-threePointFieldGoalsAttempted'],
  pyd: m => m.passingYards, ryd: m => m.rushingYards, cyd: m => m.receivingYards, rec: m => m.receptions,
  sog: m => m.shotsTotal, hrr: m => m.hits + m.runs + m.RBIs,
};
function boxLine(sum, pid) {
  let m = null;
  for (const team of sum?.boxscore?.players || []) for (const st of team.statistics || []) {
    const a = (st.athletes || []).find(x => String(x.athlete?.id) === String(pid));
    if (!a || a.didNotPlay || !a.stats?.length) continue;
    m ??= {};
    (st.keys || []).forEach((key, i) => { if (!(key in m)) m[key] = parseFloat(/[-/]/.test(key) ? String(a.stats[i]).split(/[-/]/)[0] : a.stats[i]); });
  }
  return m;
}
function gradePick(p, sum) {
  const st = sum?.header?.competitions?.[0]?.status?.type;
  if (!st) return null;
  if (/POSTPONED|CANCEL|SUSPENDED|FORFEIT/.test(st.name || '')) return { status: 'void', note: st.description || 'Not played' };
  const m = boxLine(sum, p.id), v = m && BOX[p.k] ? BOX[p.k](m, p.lg) : NaN, ok = Number.isFinite(v);
  if (!st.completed) return { status: 'live', v: ok ? v : null };
  if (!ok) return { status: 'void', note: 'Did not play' };
  return { status: v === p.line ? 'push' : (p.side === 'over' ? v > p.line : v < p.line) ? 'hit' : 'miss', v };
}
const pickKey = p => [p.lg, p.gid, p.id, p.k, p.side].join(':');

async function showRecord(tok) {
  const [res, pk] = await Promise.all([get('results.json').catch(() => null), get('picks.json').catch(() => null)]);
  if (tok !== S.tok || (!res && !pk)) return;
  const list = (res?.picks || []).map(p => ({ ...p }));
  const have = new Set(list.map(p => p.key));
  // Picks shown since the last update whose games have started
  for (const p of pk?.picks || []) if (!have.has(pickKey(p)) && Date.parse(p.date) < Date.now()) list.push({ ...p, key: pickKey(p), status: 'pending' });
  S.rec = { tok, list, all: res?.all || [0, 0, 0, 0], boxes: S.rec?.boxes || {} };
  paintRecord();
  liveGrade(tok);
}

async function liveGrade(tok) {
  const R2 = S.rec;
  if (!R2 || R2.tok !== tok || !web()) return;
  const due = R2.list.filter(p => (p.status === 'pending' || p.live) && Date.parse(p.date) < Date.now());
  const games = [...new Set(due.map(p => p.lg + ':' + p.gid))].slice(0, 12);
  await Promise.all(games.map(g => {
    const c = R2.boxes[g];
    if (c && (c.final || c.busy || Date.now() - c.t < 55e3)) return c.busy;
    const [lg, gid] = g.split(':'), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    const busy = fetch(`${ESPN}${SPORTS[lg].path}/summary?event=${gid}`, { signal: ctl.signal, cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(sum => { R2.boxes[g] = { t: Date.now(), sum, final: !!sum?.header?.competitions?.[0]?.status?.type?.completed }; })
      .catch(() => { R2.boxes[g] = { ...c, t: Date.now(), busy: null }; })
      .finally(() => clearTimeout(t));
    R2.boxes[g] = { ...c, busy };
    return busy;
  }));
  if (tok !== S.tok || S.rec !== R2) return;
  for (const p of due) {
    const r = gradePick(p, R2.boxes[p.lg + ':' + p.gid]?.sum);
    if (!r) continue;
    if (r.status === 'live') Object.assign(p, { live: true, v: r.v });
    else Object.assign(p, r, { live: false, fresh: true });
  }
  paintRecord();
}

function paintRecord() {
  const box = $('#record'), R2 = S.rec;
  if (!box || !R2) return;
  const now = Date.now(), list = R2.list.filter(p => Date.parse(p.date) < now).sort((a, b) => byDate(b, a) || a.rank - b.rank);
  if (!list.length) {
    box.innerHTML = `<div class="sh"><h2>How the picks did</h2></div><p class="note">Results show here once the first picks' games are played.</p>`;
    return;
  }
  const tally = l => { const h = l.filter(p => p.status === 'hit').length, m = l.filter(p => p.status === 'miss').length; return { h, m, s: h + m ? `${h}-${m} (${pct(h, h + m)}%)` : '—' }; };
  const fresh = list.filter(p => p.fresh), all = { h: R2.all[0] + fresh.filter(p => p.status === 'hit').length, m: R2.all[1] + fresh.filter(p => p.status === 'miss').length };
  const voids = R2.all[3] + fresh.filter(p => p.status === 'void').length;
  const wk = tally(list.filter(p => Date.parse(p.date) > now - 7 * 864e5));
  const byLg = RESEARCH.map(lg => [lg, tally(list.filter(p => p.lg === lg))]).filter(([, t]) => t.h + t.m);
  // Do higher-scored picks hit more often?
  const bestT = tally(list.filter(p => p.best));
  const bands = [['70+', p => p.score >= 70], ['60–69', p => p.score >= 60 && p.score < 70], ['Under 60', p => p.score < 60]]
    .map(([lab, f]) => [lab, tally(list.filter(p => p.score != null && f(p)))]).filter(([, t]) => t.h + t.m);
  const row = p => {
    const st = p.live ? 'live' : p.status === 'pending' ? 'wait' : p.status;
    const icon = { hit: '✓', miss: '✗', push: '=', void: '–', live: '●', wait: '…' }[st];
    const right = st === 'live' ? `<b>${p.v ?? '–'}</b><small>so far</small>` : st === 'wait' ? '<small>Waiting</small>'
      : st === 'void' ? `<small>${esc(p.note || 'No action')}</small>` : `<b>${esc(r1(p.v))}</b><small>${st === 'hit' ? 'Hit' : st === 'miss' ? 'Miss' : 'Push'}</small>`;
    return `<a class="rrow ${st}" href="#${esc(p.lg)}-${esc(p.id)}" data-pick="${esc(p.k)}|${esc(p.side)}|${esc(p.line)}">
      <span class="rface">${face(p.lg, p)}<span class="ri" aria-label="${esc(st)}">${icon}</span></span>
      <span class="who"><b>${esc(p.n)}</b><small>${esc(p.side.toUpperCase())} ${esc(p.line)} ${esc(p.lab)}${p.score != null ? ` · <span class="rsc">Score ${esc(p.score)}</span>` : ''}${p.best ? ' · <span class="rsc best">Best bet</span>' : ''}</small><small class="tm">${logo(p.lg, { abbr: p.t, logo: p.tl })}${esc(p.t)} ${p.h ? 'vs' : '@'} ${esc(p.o)} · ${esc(p.lg.toUpperCase())}</small></span>
      <span class="rv">${right}</span></a>`;
  };
  const days = [...new Set(list.map(p => localDay(new Date(p.date))))];
  const dayBlock = d => {
    const l = list.filter(p => localDay(new Date(p.date)) === d), t = tally(l), open = l.filter(p => p.status === 'pending' || p.live).length;
    return `<h3 class="day">${esc(dayName(d))}<small>${t.h + t.m ? ` · ${t.h} of ${t.h + t.m} hit` : ''}${open ? ` · ${open} in progress` : ''}</small></h3><div class="rlist">${l.map(row).join('')}</div>`;
  };
  box.innerHTML = `<div class="sh"><h2>How the picks did</h2></div>
    <div class="rec">
      <div><small>Last 7 days</small><b class="${wk.h + wk.m ? tone(pct(wk.h, wk.h + wk.m)) : ''}">${wk.s}</b></div>
      <div><small>All time</small><b>${all.h + all.m ? `${all.h}-${all.m}` : '—'}</b></div>
      ${byLg.map(([lg, t]) => `<div><small>${esc(SPORTS[lg].name)}</small><b>${t.h}-${t.m}</b></div>`).join('')}
    </div>
    ${bands.length || bestT.h + bestT.m ? `<div class="bands">${bestT.h + bestT.m ? `<small>Best bets</small><span><b class="${tone(pct(bestT.h, bestT.h + bestT.m))}">${bestT.h}-${bestT.m}</b></span>` : ''}<small>By score</small>${bands.map(([lab, t]) => `<span>${esc(lab)} <b class="${tone(pct(t.h, t.h + t.m))}">${t.h}-${t.m}</b></span>`).join('')}</div>` : ''}
    ${days.slice(0, 2).map(dayBlock).join('')}
    ${days.length > 2 ? `<details class="more"><summary>Earlier results</summary>${days.slice(2).map(dayBlock).join('')}</details>` : ''}
    <p class="note">Every pick that made the top 15 before its game counts, even if a later update dropped it. Graded from ESPN box scores. A player who didn't play is no action and doesn't count${voids ? ` (${voids} so far)` : ''}.</p>`;
}

// ---------- player ----------
async function renderPlayer(lg, id) {
  stopTimer();
  const tok = ++S.tok;
  app.innerHTML = '<p class="empty">Loading game log…</p>';
  let L, p, games;
  try {
    L = await league(lg);
    p = L.byId.get(id);
    if (p) games = await gameLog(lg, p);
  } catch (e) { if (tok === S.tok) showError(e); return; }
  if (tok !== S.tok) return;
  if (!p) { app.innerHTML = `<p class="empty">That player isn't in today's data. <a href="#${lg}" style="color:var(--accent)">Back to ${esc(SPORTS[lg].name)}</a></p>`; return; }
  remember(lg, p);
  const key = lg + '-' + id, list = statsFor(lg, p);
  const ng = nextGame(L, p.t);
  const ngOpp = ng ? (ng.home.abbr === p.t ? ng.away.abbr : ng.home.abbr) : null;
  if (S.cur !== key) {
    S.ui = { stat: list[0], side: 'over', range: 'L10', split: 'all', opp: ngOpp || L.teams.find(t => t.abbr !== p.t)?.abbr, bar: null };
    S.cur = key;
  }
  if (S.pendingStat && list.includes(S.pendingStat)) S.ui.stat = S.pendingStat;
  S.pendingStat = null;
  const pk = S.pendingPick;
  if (pk && list.includes(pk.stat)) { S.ui.stat = pk.stat; S.ui.side = pk.side; S.ui.range = 'L10'; S.ui.split = 'all'; S.ui.bar = null; S.lines[key + '-' + pk.stat] = pk.line; }
  S.pendingPick = null;
  if (!list.includes(S.ui.stat)) S.ui.stat = list[0];
  S.ctx = { L, lg, p, games, list };

  let nextHTML;
  if (ng) {
    const home = ng.home.abbr === p.t, o = ng.odds, myML = o ? (home ? o.homeML : o.awayML) : null;
    const when = ng.state === 'in' ? 'Live now' : `${dayName(localDay(new Date(ng.date)))} ${clock(ng.date)}`;
    nextHTML = `<div class="card next"><b>${home ? 'vs' : '@'} ${esc(L.team[ngOpp]?.short || ngOpp)}</b><span>${esc(when)}${ng.tv ? ' · ' + esc(ng.tv) : ''}</span>
      ${o ? `<span>${esc([o.line, o.total ? 'O/U ' + o.total : '', myML != null ? `${p.t} ML ${ml(myML)}` : ''].filter(Boolean).join(' · '))}</span>` : ''}</div>`;
  } else nextHTML = `<div class="card next"><span>No game on the schedule in the next few days.</span></div>`;

  app.innerHTML = `
  <div class="ph">
    <button class="back" data-act="back" aria-label="Back">${icon.back}</button>
    ${face(lg, p, true)}
    <div class="who"><h1>${esc(p.n)}</h1><p>${esc(L.team[p.t]?.name || p.t)} · ${esc(p.p)}${p.j ? ' · #' + esc(p.j) : ''}${p.inj ? `<span class="inj">${esc(p.inj)}</span>` : ''}</p></div>
    <button class="star" data-act="star" aria-pressed="${saved.has(lg, id)}" aria-label="Star player">${icon.star}</button>
  </div>
  ${p.note ? `<p class="injnote"><b>Injury report:</b> ${esc(p.note)}${p.noteD ? ` <small>${esc(since(p.noteD))}</small>` : ''}</p>` : ''}
  ${nextHTML}
  <div class="ctl">
    <div class="chips" id="stats" role="group" aria-label="Stat">${list.map(k => `<button class="chip" data-act="stat" data-v="${k}" aria-pressed="${k === S.ui.stat}">${esc(META[lg].short[k])}</button>`).join('')}</div>
    <div class="lr">
      <span class="lbl" id="lbl"></span>
      <div class="seg" role="group" aria-label="Side"><button data-act="side" data-v="over" aria-pressed="${S.ui.side === 'over'}">Over</button><button data-act="side" data-v="under" aria-pressed="${S.ui.side === 'under'}">Under</button></div>
      <div class="step"><button data-act="step" data-v="-1" aria-label="Lower line">−</button><input id="line" type="number" inputmode="decimal" step="0.5" aria-label="Line"><button data-act="step" data-v="1" aria-label="Raise line">+</button></div>
    </div>
  </div>
  <div id="dyn"></div>
  ${footer(true)}`;
  $('#line').addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v)) { S.lines[lineKey()] = v; paint(); }
  });
  scrollTo(0, 0);
  syncLine();
  paint();
}

const lineKey = () => S.cur + '-' + S.ui.stat;
// The season the numbers come from: this one if the player has played in it, else the latest one.
const sznOf = () => {
  const { games, lg } = S.ctx, season = S.meta?.leagues?.[lg]?.season;
  return games.some(g => g.s === season) ? season : Math.max(0, ...games.map(g => g.s));
};
function defaultLine() {
  const { games } = S.ctx;
  let rs = games.filter(g => g.s === sznOf());
  if (rs.length < 3) rs = games;
  const l10 = rs.slice(0, 10).map(g => g[S.ui.stat]);
  const avg = l10.length ? l10.reduce((a, b) => a + b, 0) / l10.length : 0;
  return Math.max(0.5, Math.floor(avg) + 0.5);
}
const curLine = () => S.lines[lineKey()] ?? defaultLine();
function syncLine() {
  $('#line').value = curLine();
  $('#lbl').textContent = `${META[S.ctx.lg].long[S.ui.stat]}: does ${he(S.ctx.lg)} go ${S.ui.side} this line?`;
}

function paint() {
  const { L, lg, p, games, list } = S.ctx;
  const ui = S.ui, k = ui.stat, line = curLine(), M = META[lg];
  const m = S.meta?.leagues?.[lg], szn = sznOf();
  const label = m && szn === m.season ? m.label : m?.label?.includes('-') ? `${szn - 1}-${String(szn).slice(2)}` : String(szn);
  const split = games.filter(g => ui.split === 'all' || (ui.split === 'home' ? g.h === 1 : g.h === 0));
  const opp = ui.opp;
  const sets = { L5: split.slice(0, 5), L10: split.slice(0, 10), L20: split.slice(0, 20), SZN: split.filter(g => g.s === szn), H2H: split.filter(g => g.o === opp) };
  const names = { L5: 'Last 5', L10: 'Last 10', L20: 'Last 20', SZN: label, H2H: 'vs ' + (opp || '—') };
  const hit = v => (ui.side === 'over' ? v > line : v < line);
  const cls = v => (v === line ? 'push' : hit(v) ? 'hit' : 'miss');
  const tiles = Object.keys(sets).map(r => {
    const s = sets[r], h = s.filter(g => hit(g[k])).length, pc = pct(h, s.length);
    return `<button class="tile" data-act="range" data-v="${r}" aria-pressed="${ui.range === r}">
      <span class="k">${esc(names[r])}</span><span class="p ${s.length ? tone(pc) : ''}">${s.length ? pc + '%' : '—'}</span><span class="f">${s.length ? `${h} of ${s.length}` : 'no games'}</span></button>`;
  }).join('');
  const show = [...sets[ui.range]].reverse();
  const vals = show.map(g => g[k]);
  const max = Math.max(line, ...vals, 1) * 1.15;
  const bars = show.map((g, i) => {
    const v = g[k];
    return `<button class="col ${cls(v)}" data-act="bar" data-v="${i}" aria-pressed="${ui.bar === i}" aria-label="${esc(`${g.d} ${g.h ? 'vs' : 'at'} ${g.o}: ${v} ${M.short[k]}`)}">
      <span class="bw"><span class="v">${r1(v)}</span><span class="b" style="height:${(100 * Math.max(0, v)) / max}%"></span></span>
      <span class="x">${g.h ? '' : '@'}${esc(g.o)}<br>${md(g.d).split('/').slice(0, 2).join('/')}</span></button>`;
  }).join('');
  const sel = ui.bar != null && show[ui.bar];
  const detail = sel ? barDetail(lg, p, sel) : show.length ? 'Tap a bar for that game’s box score.' : '';
  const h = vals.filter(hit).length;
  $('#dyn').innerHTML = `
  <div class="tiles" role="group" aria-label="Range">${tiles}</div>
  <div class="filt">
    <div class="seg" role="group" aria-label="Games">${[['all', 'All'], ['home', 'Home'], ['away', 'Away']].map(([v, l]) => `<button data-act="split" data-v="${v}" aria-pressed="${ui.split === v}">${l}</button>`).join('')}</div>
    <small>${esc(names[ui.range])}${ui.split !== 'all' ? ', ' + ui.split + ' games' : ''}</small>
  </div>
  <div class="card chart">
    ${show.length ? `<div class="scroll" id="cs"><div class="plot">${bars}<div class="ln" style="bottom:calc(var(--xl) + var(--h) * ${line / max})"></div></div></div>` : '<p class="empty">No games match these filters.</p>'}
    <div class="bd" id="bd">${detail}</div>
  </div>
  ${show.length ? `<div class="nums">
    <div><small>Hit rate</small><b class="${tone(pct(h, show.length))}">${h}/${show.length}</b></div>
    <div><small>Average</small><b>${r1(vals.reduce((a, b) => a + b, 0) / vals.length)}</b></div>
    <div><small>Median</small><b>${r1(median(vals))}</b></div>
    <div><small>Range</small><b>${r1(Math.min(...vals))}–${r1(Math.max(...vals))}</b></div>
  </div>` : ''}
  ${matchup(L, lg, p, list)}
  ${h2h(L, lg, p, games)}
  ${logTable(lg, p, sets[ui.range], `Game log · ${names[ui.range]}`)}`;
  const cs = $('#cs');
  if (cs && ui.bar == null) cs.scrollLeft = cs.scrollWidth;
}

function barDetail(lg, p, g) {
  const M = META[lg], cols = logCols(lg, p), mins = cols.find(c => c === 'min' || c === 'toi');
  const box = cols.filter(c => c !== mins).map(c => `${r1(g[c])} ${M.short[c]}`).join(', ');
  return `<b>${new Date(g.d + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${g.h ? 'vs' : '@'} ${esc(g.o)}</b> · <span class="${esc(g.w)}">${esc(g.w)} ${esc(g.sc)}</span>${g.st === 3 ? ' · Playoffs' : ''}<br>${esc(box)}${mins ? ` in ${r1(g[mins])} min` : ''}`;
}

function matchup(L, lg, p, list) {
  const D = L.defense, ui = S.ui, opp = ui.opp, g = p.g, M = META[lg], G = R[lg].groups;
  const n = Object.keys(D.teams).length;
  const t = D.teams[opp]?.[g];
  const opts = L.teams.filter(x => x.abbr !== p.t).map(x => `<option value="${esc(x.abbr)}"${x.abbr === opp ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const rk = r => `<span class="rank ${r > (2 * n) / 3 ? 'soft' : r <= n / 3 ? 'tough' : 'mid'}">${ord(r)}</span>`;
  const stats = list.filter(k => t?.[k]);
  const cur = t?.[ui.stat];
  const seasons = D.seasons?.length > 1 ? 'this season and last' : 'this season';
  return `<section class="card mu">
    <div class="sh"><h2>Matchup</h2><select id="opp" aria-label="Opponent">${opts}</select></div>
    ${!t ? '<p class="note">No defense numbers for this team yet.</p>' : `
    <p class="big">${cur ? `${esc(G[g][0].toUpperCase() + G[g].slice(1))} facing ${esc(opp)} combine for <b>${cur[0]}</b> ${esc(M.short[ui.stat])} a game ${rk(cur[1])}` : `${esc(opp)} against ${G[g]}`}</p>
    <div class="mgrid">${stats.map(k => `<button data-act="stat" data-v="${k}" aria-pressed="${k === ui.stat}"><span class="s">${esc(M.short[k])}</span><span class="a">${t[k][0]}</span>${rk(t[k][1])}</button>`).join('')}</div>
    <p class="note">All ${G[g]} combined, per game against ${esc(opp)}, ${seasons}, regular season. 1st allows the least (tough), ${ord(n)} the most (soft). ${D.games[opp] || 0} games.</p>`}
  </section>`;
}

function h2h(L, lg, p, games) {
  const opp = S.ui.opp;
  if (!opp) return '';
  const vs = games.filter(g => g.o === opp);
  if (!vs.length) return `<section><div class="sh"><h2>Head to head</h2></div><p class="note">No games against ${esc(L.team[opp]?.name || opp)} in the last two seasons.</p></section>`;
  const W = vs.filter(g => g.w === 'W').length;
  return logTable(lg, p, vs, `Head to head vs ${opp}`, `${W}-${vs.length - W} in these games`);
}

function logTable(lg, p, rows, title, sub) {
  if (!rows.length) return '';
  const k = S.ui.stat, line = curLine(), M = META[lg];
  const base = logCols(lg, p);
  const cols = base.includes(k) ? base : [k, ...base];
  const hit = v => (S.ui.side === 'over' ? v > line : v < line);
  return `<section><div class="sh"><h2>${esc(title)}</h2><span>${esc(sub || '')}</span></div>
  <div class="card tw scroll"><table>
    <thead><tr><th>Date</th><th>Opp</th><th>Result</th>${cols.map(c => `<th class="${c === k ? 'sel' : ''}">${esc(M.short[c])}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(g => `<tr><td>${md(g.d)}</td><td>${g.h ? 'vs' : '@'} ${esc(g.o)}</td><td><span class="${esc(g.w)}">${esc(g.w)}</span> ${esc(g.sc)}</td>
      ${cols.map(c => `<td class="${c === k ? 'sel ' + (g[c] === line ? '' : hit(g[c]) ? 'hit' : 'miss') : ''}">${r1(g[c])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div></section>`;
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const a = e.target.closest('a[data-stat]');
  if (a) S.pendingStat = a.dataset.stat;
  const pa = e.target.closest('a[data-pick]');
  if (pa) { const [stat, side, line] = pa.dataset.pick.split('|'); S.pendingPick = { stat, side, line: +line }; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, v = b.dataset.v, ui = S.ui;
  if (act === 'lg') {
    setLeague(v);
    if (location.hash === '#' + v) renderHome(); else location.hash = v;
  } else if (act === 'retry') route();
  else if (act === 'picks-all') { S.picksAll = !S.picksAll; get('picks.json').then(renderPicks).catch(() => {}); }
  else if (act === 'reload') { $('#games').innerHTML = '<p class="empty">Loading live scores…</p>'; loadGames(S.tok); }
  else if (act === 'day' || act === 'sub') {
    if (act === 'day') S.day[S.lg] = v; else store.set('sub:' + S.lg, v);
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#games').innerHTML = '<p class="empty">Loading live scores…</p>';
    loadGames(S.tok);
  } else if (act === 'clear-recent') { store.set('recent', []); renderHome(); }
  else if (act === 'wtab') {
    S.watch[S.lg] = v;
    document.querySelectorAll('[data-act=wtab]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v));
    const L = await league(S.lg);
    $('#wl').innerHTML = watchRows(S.lg, L.today.watch[v], v);
  } else if (act === 'game') {
    const card = b.closest('.game'), box = card.querySelector('.gpl');
    if (!box.innerHTML) {
      try {
        const L = await league(S.lg), g = S.games.find(x => x.id === b.dataset.gid);
        box.innerHTML = g ? gamePlayers(L, g) : '';
      } catch { box.innerHTML = '<small>Players are unavailable right now.</small>'; }
    }
    card.classList.toggle('open');
    b.setAttribute('aria-expanded', card.classList.contains('open'));
  } else if (act === 'back') {
    if (S.inApp > 1) history.back(); else location.hash = S.ctx?.lg || S.lg;
  } else if (act === 'star') {
    const { lg, p } = S.ctx;
    let list = saved.get();
    list = saved.has(lg, p.id) ? list.filter(x => !(x.lg === lg && x.id === p.id)) : [{ lg, id: p.id, n: p.n, t: p.t }, ...list];
    store.set('saved', list);
    b.setAttribute('aria-pressed', saved.has(lg, p.id));
  } else if (act === 'stat') {
    ui.stat = v; ui.bar = null;
    document.querySelectorAll('#stats [data-act=stat]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v));
    const c = $(`#stats [data-v="${v}"]`), row = $('#stats');
    if (c && row) row.scrollTo({ left: c.offsetLeft - (row.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
    syncLine(); paint();
  } else if (act === 'side') {
    ui.side = v;
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    syncLine(); paint();
  } else if (act === 'step') {
    const step = curLine() >= 15 ? 1 : 0.5;
    S.lines[lineKey()] = Math.max(0, r1(curLine() + step * +v));
    syncLine(); paint();
  } else if (act === 'range') { ui.range = v; ui.bar = null; paint(); }
  else if (act === 'split') { ui.split = v; ui.bar = null; paint(); }
  else if (act === 'bar') {
    ui.bar = ui.bar === +v ? null : +v;
    const left = $('#cs')?.scrollLeft;
    paint();
    if ($('#cs')) $('#cs').scrollLeft = left;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'opp') { S.ui.opp = e.target.value; paint(); }
});

// ---------- routing ----------
function route() {
  const m = location.hash.slice(1).match(/^([a-z]+)(?:-(\d+))?$/);
  const lg = m && SPORTS[m[1]] ? m[1] : S.lg;
  setLeague(lg);
  if (m && m[2] && SPORTS[lg].research) renderPlayer(lg, m[2]); else renderHome();
}
addEventListener('hashchange', () => { S.inApp++; route(); });

async function start(prev) {
  if (prev?.ui && prev.cur) { S.ui = { ...S.ui, ...prev.ui }; S.cur = prev.cur; S.lines = prev.lines || {}; }
  window.claude?.hot?.snapshot?.(() => ({ ui: S.ui, cur: S.cur, lines: S.lines }));
  $('#nav').innerHTML = Object.entries(SPORTS).map(([k, c]) => `<button type="button" class="chip" data-act="lg" data-v="${k}" aria-pressed="false">${esc(c.name)}</button>`).join('');
  try { S.meta = await get('meta.json'); } catch {}
  route();
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch {} });
}
}
