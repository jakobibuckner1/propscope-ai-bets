{
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

// ---------- league config ----------
const STATS = {
  nba: [
    ['pts', 'Points', 'PTS'], ['reb', 'Rebounds', 'REB'], ['ast', 'Assists', 'AST'], ['tpm', 'Threes made', '3PM'],
    ['pra', 'Points + rebounds + assists', 'PRA'], ['pr', 'Points + rebounds', 'P+R'], ['pa', 'Points + assists', 'P+A'],
    ['ra', 'Rebounds + assists', 'R+A'], ['stl', 'Steals', 'STL'], ['blk', 'Blocks', 'BLK'], ['sb', 'Steals + blocks', 'STL+BLK'],
    ['tov', 'Turnovers', 'TOV'], ['fgm', 'Field goals made', 'FGM'], ['ftm', 'Free throws made', 'FTM'], ['min', 'Minutes', 'MIN'],
  ],
  nfl: [
    ['pyd', 'Passing yards', 'PASS YDS'], ['ptd', 'Passing touchdowns', 'PASS TD'], ['cmp', 'Completions', 'CMP'],
    ['patt', 'Pass attempts', 'PASS ATT'], ['int', 'Interceptions thrown', 'INT'], ['plng', 'Longest completion', 'LONG PASS'],
    ['ryd', 'Rushing yards', 'RUSH YDS'], ['ratt', 'Rush attempts', 'CARRIES'], ['rlng', 'Longest rush', 'LONG RUSH'],
    ['rec', 'Receptions', 'REC'], ['cyd', 'Receiving yards', 'REC YDS'], ['tgt', 'Targets', 'TARGETS'], ['clng', 'Longest reception', 'LONG REC'],
    ['rryd', 'Rushing + receiving yards', 'RUSH+REC'], ['pryd', 'Passing + rushing yards', 'PASS+RUSH'], ['td', 'Anytime touchdown (rush + rec)', 'ANY TD'],
  ],
};
const NFL_ORDER = {
  QB: ['pyd', 'ptd', 'cmp', 'patt', 'int', 'ryd', 'pryd', 'ratt', 'plng'],
  RB: ['ryd', 'ratt', 'rryd', 'rec', 'cyd', 'tgt', 'td', 'rlng'],
  WR: ['cyd', 'rec', 'tgt', 'rryd', 'td', 'clng', 'ryd'],
  TE: ['cyd', 'rec', 'tgt', 'rryd', 'td', 'clng'],
};
const LOG_COLS = {
  nba: ['min', 'pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'tov'],
  QB: ['cmp', 'patt', 'pyd', 'ptd', 'int', 'ryd'], RB: ['ratt', 'ryd', 'rtd', 'rec', 'cyd', 'ctd'],
  WR: ['rec', 'tgt', 'cyd', 'ctd', 'clng'], TE: ['rec', 'tgt', 'cyd', 'ctd', 'clng'],
};
const SHORT = { rtd: 'RUSH TD', ctd: 'REC TD', tpa: '3PA', fga: 'FGA', fta: 'FTA', pf: 'PF' };
const LONG = {};
for (const lg in STATS) for (const [k, l, s] of STATS[lg]) { SHORT[k] = s; LONG[k] = l; }
const GROUP = { G: 'guards', F: 'forwards', C: 'centers', QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends' };
const DERIVE = {
  nba: o => { o.pra = o.pts + o.reb + o.ast; o.pr = o.pts + o.reb; o.pa = o.pts + o.ast; o.ra = o.reb + o.ast; o.sb = o.stl + o.blk; },
  nfl: o => { o.rryd = o.ryd + o.cyd; o.pryd = o.pyd + o.ryd; o.td = o.rtd + o.ctd; },
};
const BIG_STEP = new Set(['pyd', 'ryd', 'cyd', 'rryd', 'pryd', 'plng', 'rlng', 'clng', 'pts', 'pra', 'pr', 'pa', 'min']);
const statsFor = (lg, p) => (lg === 'nba' ? STATS.nba.map(s => s[0]) : NFL_ORDER[p.g] || NFL_ORDER.WR);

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
  return new Date(day + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};
const clock = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const md = d => { const [y, m, dd] = d.split('-'); return `${+m}/${+dd}` + (y === localDay().slice(0, 4) ? '' : '/' + y.slice(2)); };
const ml = v => (v == null ? '' : v > 0 ? '+' + v : String(v));
const implied = v => (v == null ? null : v < 0 ? -v / (-v + 100) : 100 / (v + 100));
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
// Inside Claude's page frame, outside images and calls are blocked, so skip them there.
const web = () => !window.claude;
const img = src => (web() ? `<img alt="" loading="lazy" src="${src}" onerror="this.remove()">` : '');
const face = (lg, p, big) => `<span class="face${big ? ' big' : ''}">${esc(initials(p.n))}${img(`https://a.espncdn.com/i/headshots/${lg}/players/full/${esc(p.id)}.png`)}</span>`;
const logo = (lg, abbr) => `<span class="logo"><span>${esc(abbr)}</span>${img(`https://a.espncdn.com/i/teamlogos/${lg}/500/${esc(String(abbr).toLowerCase())}.png`)}</span>`;
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '');
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const icon = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.6l6.1-.8z" fill="currentColor"/></svg>',
};

// ---------- data ----------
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
    DERIVE[lg](o);
    return o;
  }));
}
const nextGame = (L, abbr) => L.today.games.find(g => g.state !== 'post' && (g.home.abbr === abbr || g.away.abbr === abbr));

// ---------- state ----------
const S = {
  lg: store.get('lg', 'nba'), meta: null, tok: 0, cur: null, pendingStat: null, lines: {}, watch: {},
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
  document.querySelectorAll('[data-act=lg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === lg));
}

// ---------- live scores and lines ----------
const SPORT = { nba: 'basketball/nba', nfl: 'football/nfl' };
const LIVE = {};
function liveRefresh(L) {
  const lg = L.lg;
  if (!web() || (LIVE[lg] && Date.now() - LIVE[lg] < 60e3)) return;
  LIVE[lg] = Date.now();
  const day = L.today.games.find(g => g.state !== 'post')?.day;
  const q = lg === 'nba' && day ? '?dates=' + day.replaceAll('-', '') : '';
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 6000);
  fetch(`https://site.api.espn.com/apis/site/v2/sports/${SPORT[lg]}/scoreboard${q}`, { signal: ctl.signal })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      let changed = false;
      for (const ev of j?.events || []) {
        const g = L.today.games.find(x => x.id === String(ev.id));
        const c = ev.competitions?.[0];
        if (!g || !c) continue;
        g.state = ev.status?.type?.state || g.state;
        g.detail = ev.status?.type?.shortDetail || g.detail;
        for (const t of c.competitors || []) { const side = t.homeAway === 'home' ? g.home : g.away; side.score = t.score ?? side.score; side.rec = t.records?.[0]?.summary || side.rec; }
        const o = c.odds?.[0];
        if (o) {
          const ml = k => { const v = o.moneyline?.[k]?.close?.odds ?? o[k + 'TeamOdds']?.moneyLine; const n = /even/i.test(String(v)) ? 100 : parseInt(String(v ?? '').replace('+', ''), 10); return Number.isFinite(n) ? n : null; };
          g.odds = { line: o.details || '', total: o.overUnder ?? null, provider: o.provider?.name || '', homeML: ml('home'), awayML: ml('away') };
        }
        changed = true;
      }
      if (changed && !S.cur && S.lg === lg) {
        const open = new Set([...document.querySelectorAll('.game.open')].map(x => x.dataset.gid));
        document.querySelectorAll('.game').forEach(card => {
          const g = L.today.games.find(x => x.id === card.dataset.gid);
          if (!g) return;
          const t = document.createElement('div');
          t.innerHTML = gameCard(L, g);
          card.replaceWith(t.firstElementChild);
        });
        document.querySelectorAll('.game').forEach(card => { if (open.has(card.dataset.gid)) card.querySelector('[data-act=game]').click(); });
        const f = $('#live-note');
        if (f) f.textContent = 'Scores and lines are live as of ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.';
      }
    })
    .catch(() => {});
}

// ---------- home ----------
async function renderHome() {
  const tok = ++S.tok, lg = S.lg;
  S.cur = null;
  app.innerHTML = '<p class="empty">Loading the numbers…</p>';
  let L;
  try { L = await league(lg); } catch (e) { if (tok === S.tok) showError(e); return; }
  if (tok !== S.tok) return;
  const name = lg.toUpperCase();
  const { games, watch } = L.today;
  const open = games.filter(g => g.state !== 'post');
  const firstDay = (open[0] || games[0])?.day;
  const main = lg === 'nfl' ? games : games.filter(g => g.day === firstDay);
  const later = lg === 'nfl' ? [] : games.filter(g => g.day !== firstDay && g.day > (firstDay || ''));
  const days = list => [...new Set(list.map(g => g.day))];
  const dayBlock = (list, withHead) => days(list).map(d => `${withHead ? `<h3 class="day">${esc(dayName(d))}</h3>` : ''}<div class="games">${list.filter(g => g.day === d).map(g => gameCard(L, g)).join('')}</div>`).join('');
  const title = lg === 'nfl' ? (games[0]?.week ? `Week ${games[0].week}` : 'This week') : firstDay ? (dayName(firstDay) === 'Today' ? 'Tonight' : dayName(firstDay)) : 'Games';
  const ws = Object.keys(watch || {});
  const wk = ws.includes(S.watch[lg]) ? S.watch[lg] : ws[0];
  const rec = store.get('recent', []), sav = saved.get();
  const chipList = list => list.map(x => `<a class="chip" href="#${x.lg}-${esc(x.id)}">${esc(x.n)}<small>${esc(x.t)}</small></a>`).join('');

  app.innerHTML = `
  <section class="hero" style="margin-top:0">
    <h1>How often does he clear it? <em>${name}</em></h1>
    <div class="sbar">${icon.search}<input id="q" type="search" placeholder="Search any ${name} player" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" aria-label="Search players"></div>
    <div class="results" id="results"></div>
  </section>
  ${sav.length ? `<section class="saved"><div class="sh"><h2>Starred</h2></div><div class="chips">${chipList(sav)}</div></section>` : ''}
  ${rec.length ? `<section class="saved"><div class="sh"><h2>Recent</h2><button class="chip" data-act="clear-recent" style="min-height:32px">Clear</button></div><div class="chips">${chipList(rec)}</div></section>` : ''}
  <section>
    <div class="sh"><h2>${esc(title)}</h2><span>${main.length ? `${main.length} game${main.length > 1 ? 's' : ''}` : ''}</span></div>
    ${main.length ? dayBlock(main, lg === 'nfl') : `<p class="empty">No ${name} games in the next few days.</p>`}
    ${later.length ? `<details class="more"><summary>Later this week (${later.length})</summary>${dayBlock(later, true)}</details>` : ''}
  </section>
  ${ws.length ? `<section>
    <div class="sh"><h2>Players to watch</h2><span>last 10 avg</span></div>
    <div class="chips" role="group" aria-label="Stat">${ws.map(k => `<button class="chip" data-act="wtab" data-v="${k}" aria-pressed="${k === wk}">${esc(SHORT[k])}</button>`).join('')}</div>
    <div class="wl" id="wl">${watchRows(lg, watch[wk], wk)}</div>
  </section>` : ''}
  ${footer()}`;
  $('#q').addEventListener('input', search);
  liveRefresh(L);
}

function gameCard(L, g) {
  const lg = L.lg;
  const row = (t, mlv) => {
    const p = implied(mlv);
    return `<div class="tr">${logo(lg, t.abbr)}<span class="tn">${esc(L.team[t.abbr]?.short || t.abbr)} <small>${esc(t.rec)}</small></span>
      ${g.state === 'pre' ? `<span class="ml">${esc(ml(mlv))}${p ? `<small>${Math.round(p * 100)}%</small>` : ''}</span>` : `<span class="ml"></span>`}
      <span class="score">${g.state === 'pre' ? '' : esc(t.score)}</span></div>`;
  };
  const when = g.state === 'pre' ? `${esc(clock(g.date))}${g.tv ? ' · ' + esc(g.tv) : ''}` : g.state === 'in' ? `<span class="live">Live</span> · ${esc(g.detail)}` : esc(g.detail || 'Final');
  const o = g.odds;
  return `<article class="card game" data-gid="${esc(g.id)}">
    <div class="gh"><span>${when}</span></div>
    ${row(g.away, o?.awayML)}${row(g.home, o?.homeML)}
    <div class="gf"><span>${o ? esc([o.line, o.total ? 'O/U ' + o.total : ''].filter(Boolean).join(' · ')) : 'No line yet'}</span>
    <button type="button" data-act="game" data-gid="${esc(g.id)}" aria-expanded="false">Players</button></div>
    <div class="gpl"></div>
  </article>`;
}

function gamePlayers(L, g) {
  const lead = p => parseFloat(p.s) || 0;
  const col = abbr => {
    const list = L.players.filter(p => p.t === abbr).sort((a, b) => lead(b) - lead(a)).slice(0, 9);
    return `<div><h3>${esc(L.team[abbr]?.short || abbr)}</h3>${list.map(p => `<a href="#${L.lg}-${esc(p.id)}"><span>${esc(p.n)}${p.inj ? ` <span class="inj">${esc(p.inj)}</span>` : ''}</span><small>${esc(p.s)}</small></a>`).join('')}</div>`;
  };
  return col(g.away.abbr) + col(g.home.abbr);
}

function watchRows(lg, list, k) {
  if (!list?.length) return '<p class="empty">No one to show for this stat yet.</p>';
  return list.map((w, i) => {
    const mx = Math.max(...w.l5, 1);
    return `<a class="wrow" href="#${lg}-${esc(w.id)}" data-stat="${k}">
      <span class="rk">${i + 1}</span>
      <span class="who"><b>${esc(w.n)}</b><small>${esc(w.t)} ${w.h ? 'vs' : '@'} ${esc(w.o)} · ${esc(w.p)}</small></span>
      <span class="spark" aria-label="last 5: ${esc(w.l5.join(', '))}">${w.l5.map(v => `<i style="height:${Math.max(6, (100 * Math.max(0, v)) / mx)}%"></i>`).join('')}</span>
      <span class="avg"><b>${r1(w.avg)}</b><small>${esc(SHORT[k])}</small></span></a>`;
  }).join('');
}

async function search(e) {
  const q = norm(e.target.value).trim();
  const box = $('#results');
  if (!q) { box.innerHTML = ''; return; }
  const toks = q.split(/\s+/);
  const other = S.lg === 'nba' ? 'nfl' : 'nba';
  const Ls = [await league(S.lg)];
  try { Ls.push(await league(other)); } catch {}
  if (norm(e.target.value).trim() !== q) return;
  const hits = [];
  for (const L of Ls) {
    L.players.forEach((p, i) => {
      const words = L.names[i].split(' ');
      const ok = toks.every(t => words.some(w => w.startsWith(t))) || L.names[i].includes(q);
      if (ok) hits.push({ L, p, score: (L.lg === S.lg ? 0 : 10) + (words[0].startsWith(toks[0]) ? 0 : 1) + (p.inj ? 0.5 : 0) });
    });
  }
  hits.sort((a, b) => a.score - b.score || a.p.n.localeCompare(b.p.n));
  box.innerHTML = hits.slice(0, 15).map(({ L, p }) => `<a class="pl" href="#${L.lg}-${esc(p.id)}">${face(L.lg, p)}
      <span class="who"><b>${esc(p.n)}${p.inj ? ` <span class="inj">${esc(p.inj)}</span>` : ''}</b><small>${esc(p.t)} · ${esc(p.p)} · ${esc(p.s)}</small></span><em>${L.lg.toUpperCase()}</em></a>`).join('')
    || '<p class="empty" style="padding:12px;color:#fff">No player by that name.</p>';
}

function footer() {
  const m = S.meta;
  const when = m?.updated ? new Date(m.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return `<footer>
    <p>Stats, schedules and lines from ESPN${when ? `, updated ${esc(when)}` : ''}. <span id="live-note"></span></p>
    <p>PropScope shows past results. It doesn't predict or sell picks. For research and entertainment, 21+. Gambling problem? Call 1-800-GAMBLER.</p>
  </footer>`;
}

function showError(e) {
  app.innerHTML = `<div class="err"><b>Couldn't load the data.</b><br>${esc(e.message || e)}<br><button class="chip" style="margin-top:10px" data-act="retry">Try again</button></div>`;
}

// ---------- player ----------
async function renderPlayer(lg, id) {
  const tok = ++S.tok;
  app.innerHTML = '<p class="empty">Loading game log…</p>';
  let L, p, games;
  try {
    L = await league(lg);
    p = L.byId.get(id);
    if (p) games = await gameLog(lg, p);
  } catch (e) { if (tok === S.tok) showError(e); return; }
  if (tok !== S.tok) return;
  if (!p) { app.innerHTML = `<p class="empty">That player isn't in today's data. <a href="#${lg}" style="color:var(--accent)">Back to ${lg.toUpperCase()}</a></p>`; return; }
  remember(lg, p);
  const key = lg + '-' + id;
  const list = statsFor(lg, p);
  const ng = nextGame(L, p.t);
  const ngOpp = ng ? (ng.home.abbr === p.t ? ng.away.abbr : ng.home.abbr) : null;
  if (S.cur !== key) {
    S.ui = { stat: list[0], side: 'over', range: 'L10', split: 'all', opp: ngOpp || L.teams.find(t => t.abbr !== p.t)?.abbr, bar: null };
    S.cur = key;
  }
  if (S.pendingStat && list.includes(S.pendingStat)) S.ui.stat = S.pendingStat;
  S.pendingStat = null;
  if (!list.includes(S.ui.stat)) S.ui.stat = list[0];
  const ctx = { L, lg, p, games, list, ng, ngOpp, key };
  S.ctx = ctx;

  let nextHTML;
  if (ng) {
    const home = ng.home.abbr === p.t, o = ng.odds;
    const myML = o ? (home ? o.homeML : o.awayML) : null;
    const when = ng.state === 'in' ? 'Live now' : `${dayName(ng.day)} ${clock(ng.date)}`;
    nextHTML = `<div class="card next"><b>${home ? 'vs' : '@'} ${esc(L.team[ngOpp]?.short || ngOpp)}</b><span>${esc(when)}${ng.tv ? ' · ' + esc(ng.tv) : ''}</span>
      ${o ? `<span>${esc([o.line, o.total ? 'O/U ' + o.total : '', myML != null ? `${p.t} ML ${ml(myML)}` : ''].filter(Boolean).join(' · '))}</span>` : ''}</div>`;
  } else nextHTML = `<div class="card next"><span>No game on the schedule in the next few days.</span></div>`;

  const isSaved = saved.has(lg, id);
  app.innerHTML = `
  <div class="ph">
    <button class="back" data-act="back" aria-label="Back">${icon.back}</button>
    ${face(lg, p, true)}
    <div class="who"><h1>${esc(p.n)}</h1><p>${esc(L.team[p.t]?.name || p.t)} · ${esc(p.p)}${p.j ? ' · #' + esc(p.j) : ''}${p.inj ? `<span class="inj">${esc(p.inj)}</span>` : ''}</p></div>
    <button class="star" data-act="star" aria-pressed="${isSaved}" aria-label="Star player">${icon.star}</button>
  </div>
  ${nextHTML}
  <div class="ctl">
    <div class="chips" id="stats" role="group" aria-label="Stat">${list.map(k => `<button class="chip" data-act="stat" data-v="${k}" aria-pressed="${k === S.ui.stat}">${esc(SHORT[k])}</button>`).join('')}</div>
    <div class="lr">
      <span class="lbl" id="lbl"></span>
      <div class="seg" role="group" aria-label="Side"><button data-act="side" data-v="over" aria-pressed="${S.ui.side === 'over'}">Over</button><button data-act="side" data-v="under" aria-pressed="${S.ui.side === 'under'}">Under</button></div>
      <div class="step"><button data-act="step" data-v="-1" aria-label="Lower line">−</button><input id="line" type="number" inputmode="decimal" step="0.5" aria-label="Line"><button data-act="step" data-v="1" aria-label="Raise line">+</button></div>
    </div>
  </div>
  <div id="dyn"></div>
  ${footer()}`;
  $('#line').addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v)) { S.lines[lineKey()] = v; paint(); }
  });
  scrollTo(0, 0);
  syncLine();
  paint();
}

const lineKey = () => S.cur + '-' + S.ui.stat;
function defaultLine() {
  const { games, L, lg } = S.ctx;
  const season = S.meta?.leagues?.[lg]?.season;
  let rs = games.filter(g => g.s === season);
  if (rs.length < 3) rs = games;
  const l10 = rs.slice(0, 10).map(g => g[S.ui.stat]);
  const avg = l10.length ? l10.reduce((a, b) => a + b, 0) / l10.length : 0;
  return Math.max(0.5, Math.floor(avg) + 0.5);
}
const curLine = () => S.lines[lineKey()] ?? defaultLine();
function syncLine() {
  $('#line').value = curLine();
  $('#lbl').textContent = `${LONG[S.ui.stat]}: does he go ${S.ui.side} this line?`;
}

function paint() {
  const { L, lg, p, games, list } = S.ctx;
  const ui = S.ui, k = ui.stat, line = curLine();
  const season = S.meta?.leagues?.[lg]?.season ?? Math.max(...games.map(g => g.s));
  const sznGames = games.some(g => g.s === season) ? season : Math.max(...games.map(g => g.s), 0);
  const label = S.meta?.leagues?.[lg] && sznGames === season ? S.meta.leagues[lg].label : String(sznGames);
  const split = games.filter(g => ui.split === 'all' || (ui.split === 'home' ? g.h === 1 : g.h === 0));
  const opp = ui.opp;
  const sets = {
    L5: split.slice(0, 5), L10: split.slice(0, 10), L20: split.slice(0, 20),
    SZN: split.filter(g => g.s === sznGames), H2H: split.filter(g => g.o === opp),
  };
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
    return `<button class="col ${cls(v)}" data-act="bar" data-v="${i}" aria-pressed="${ui.bar === i}" aria-label="${esc(`${g.d} ${g.h ? 'vs' : 'at'} ${g.o}: ${v} ${SHORT[k]}`)}">
      <span class="bw"><span class="v">${r1(v)}</span><span class="b" style="height:${(100 * Math.max(0, v)) / max}%"></span></span>
      <span class="x">${g.h ? '' : '@'}${esc(g.o)}<br>${md(g.d).split('/').slice(0, 2).join('/')}</span></button>`;
  }).join('');
  const sel = ui.bar != null && show[ui.bar];
  const detail = sel ? barDetail(lg, p, sel) : show.length ? 'Tap a bar for that game’s box score.' : '';
  const h = vals.filter(hit).length;

  app.querySelector('#dyn').innerHTML = `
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
    <div><small>Range</small><b>${Math.min(...vals)}–${Math.max(...vals)}</b></div>
  </div>` : ''}
  ${matchup(L, lg, p, list)}
  ${h2h(L, lg, p, games)}
  ${logTable(lg, p, sets[ui.range], `Game log · ${names[ui.range]}`)}`;
  const cs = $('#cs');
  if (cs && ui.bar == null) cs.scrollLeft = cs.scrollWidth;
}

function barDetail(lg, p, g) {
  const cols = lg === 'nba' ? LOG_COLS.nba : LOG_COLS[p.g] || LOG_COLS.WR;
  const box = cols.filter(c => c !== 'min').map(c => `${r1(g[c])} ${SHORT[c]}`).join(', ');
  return `<b>${new Date(g.d + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${g.h ? 'vs' : '@'} ${esc(g.o)}</b> · <span class="${g.w}">${esc(g.w)} ${esc(g.sc)}</span>${g.st === 3 ? ' · Playoffs' : ''}<br>${esc(box)}${lg === 'nba' ? ` in ${g.min} min` : ''}`;
}

function matchup(L, lg, p, list) {
  const D = L.defense, ui = S.ui, opp = ui.opp, g = p.g;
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
    <p class="big">${cur ? `${esc(opp)} gives up <b>${cur[0]}</b> ${esc(SHORT[ui.stat])} a game to ${GROUP[g]} ${rk(cur[1])}` : `${esc(opp)} defense against ${GROUP[g]}`}</p>
    <div class="mgrid">${stats.map(k => `<button data-act="stat" data-v="${k}" aria-pressed="${k === ui.stat}"><span class="s">${esc(SHORT[k])}</span><span class="a">${t[k][0]}</span>${rk(t[k][1])}</button>`).join('')}</div>
    <p class="note">Per game allowed to ${GROUP[g]}, ${seasons}, regular season. 1st allows the least (tough), ${ord(n)} the most (soft). ${D.games[opp] || 0} games.</p>`}
  </section>`;
}

function h2h(L, lg, p, games) {
  const opp = S.ui.opp;
  const vs = games.filter(g => g.o === opp);
  if (!opp) return '';
  if (!vs.length) return `<section><div class="sh"><h2>Head to head</h2></div><p class="note">No games against ${esc(L.team[opp]?.name || opp)} in the last two seasons.</p></section>`;
  const W = vs.filter(g => g.w === 'W').length;
  return logTable(lg, p, vs, `Head to head vs ${opp}`, `${W}-${vs.length - W} in these games`);
}

function logTable(lg, p, rows, title, sub) {
  if (!rows.length) return '';
  const k = S.ui.stat, line = curLine();
  const base = lg === 'nba' ? LOG_COLS.nba : LOG_COLS[p.g] || LOG_COLS.WR;
  const cols = base.includes(k) ? base : [k, ...base];
  const hit = v => (S.ui.side === 'over' ? v > line : v < line);
  return `<section><div class="sh"><h2>${esc(title)}</h2><span>${esc(sub || '')}</span></div>
  <div class="card tw scroll"><table>
    <thead><tr><th>Date</th><th>Opp</th><th>Result</th>${cols.map(c => `<th class="${c === k ? 'sel' : ''}">${esc(SHORT[c])}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(g => `<tr><td>${md(g.d)}</td><td>${g.h ? 'vs' : '@'} ${esc(g.o)}</td><td><span class="${g.w}">${esc(g.w)}</span> ${esc(g.sc)}</td>
      ${cols.map(c => `<td class="${c === k ? 'sel ' + (g[c] === line ? '' : hit(g[c]) ? 'hit' : 'miss') : ''}">${r1(g[c])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div></section>`;
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const a = e.target.closest('a[data-stat]');
  if (a) S.pendingStat = a.dataset.stat;
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, v = b.dataset.v, ui = S.ui;
  if (act === 'lg') {
    setLeague(v);
    if (location.hash === '#' + v) renderHome(); else location.hash = v;
  } else if (act === 'retry') route();
  else if (act === 'clear-recent') { store.set('recent', []); renderHome(); }
  else if (act === 'wtab') {
    S.watch[S.lg] = v;
    document.querySelectorAll('[data-act=wtab]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v));
    const L = await league(S.lg);
    $('#wl').innerHTML = watchRows(S.lg, L.today.watch[v], v);
  } else if (act === 'game') {
    const card = b.closest('.game'), L = await league(S.lg);
    const g = L.today.games.find(x => x.id === b.dataset.gid);
    const box = card.querySelector('.gpl');
    if (!box.innerHTML) box.innerHTML = gamePlayers(L, g);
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
    $(`#stats [data-v="${v}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    syncLine(); paint();
  } else if (act === 'side') {
    ui.side = v;
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    syncLine(); paint();
  } else if (act === 'step') {
    const step = BIG_STEP.has(ui.stat) ? 1 : 0.5;
    S.lines[lineKey()] = Math.max(0, r1(curLine() + step * +v));
    syncLine(); paint();
  } else if (act === 'range') { ui.range = v; ui.bar = null; paint(); }
  else if (act === 'split') { ui.split = v; ui.bar = null; paint(); }
  else if (act === 'bar') {
    ui.bar = ui.bar === +v ? null : +v;
    const cs = $('#cs'), left = cs?.scrollLeft;
    paint();
    if (cs && $('#cs')) $('#cs').scrollLeft = left;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'opp') { S.ui.opp = e.target.value; paint(); }
});

// ---------- routing ----------
S.inApp = 0;
function route() {
  const m = location.hash.slice(1).match(/^(nba|nfl)(?:-(\d+))?$/);
  const lg = m ? m[1] : S.lg;
  setLeague(lg);
  if (m && m[2]) renderPlayer(lg, m[2]); else renderHome();
}
addEventListener('hashchange', () => { S.inApp++; route(); });

async function start(prev) {
  if (prev?.ui && prev.cur) { S.ui = { ...S.ui, ...prev.ui }; S.cur = prev.cur; S.lines = prev.lines || {}; }
  window.claude?.hot?.snapshot?.(() => ({ ui: S.ui, cur: S.cur, lines: S.lines }));
  try { S.meta = await get('meta.json'); } catch (e) { showError(e); return; }
  route();
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch {} });
}
}
