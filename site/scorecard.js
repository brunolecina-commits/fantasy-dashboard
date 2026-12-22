// Scorecard: how Claude's advice turned out. Entries live in history/advice.json; games come straight from ESPN.
const FILLER = 25 * 3.4; // points a week from a typical free agent, credited for each roster spot the smaller side leaves open
const CLOSE = 10;        // a gap under this many points a week is called even
const MIN_DAYS = 5;

// Points each side actually scored over the advice's window. e: { from, to, type, get:[[id,name]], give, stance }
export function score(e, games, today, seasonEnd = 160) {
  const last = Math.min(e.to ?? seasonEnd, today - 1), days = last - e.from + 1, done = e.to != null && today > e.to;
  const side = l => l.map(([id, name]) => { const g = (games[id] || []).filter(x => x[0] >= e.from && x[0] <= last && x[2] > 0); return { id, name, n: g.length, pts: g.reduce((a, x) => a + x[1], 0), known: id in games }; });
  const get = side(e.get), give = side(e.give);
  if (days < 1) return { get, give, days: 0, verdict: 'early' };
  const sum = l => l.reduce((a, x) => a + x.pts, 0), weeks = days / 7, fill = (get.length - give.length) * FILLER * weeks;
  const raw = sum(get) - sum(give) - fill, edge = e.stance === 'dont' ? -raw : raw, per = edge / weeks, short = days < 7;
  const early = !done && days < MIN_DAYS, missing = [...get, ...give].some(x => !x.known);
  return { get, give, days, done, edge, per, verdict: missing ? 'nodata' : early ? 'early' : Math.abs(short ? edge : per) < CLOSE ? 'even' : edge > 0 ? 'right' : 'wrong' };
}

export default function (env) {
  const { $, meta, txt, tile, makeTable, data } = env;
  const WORD = { right: 'Right', wrong: 'Wrong', even: 'About even', early: 'Too early', nodata: 'No data' }, CLS = { right: 'W', wrong: 'L', even: 'T', early: 'live', nodata: 'live' };
  const sg = v => (Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : '±') + Math.abs(Math.round(v)).toLocaleString('en-US');
  const when = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const badge = v => txt('span', WORD[v], 'fx-res ' + CLS[v]);
  const people = l => { const s = txt('span', null, 'fx-sc-side'); if (!l.length) s.append(txt('span', 'Nobody', 'muted')); l.forEach(x => { const d = txt('span', x.name); d.append(txt('small', x.known ? x.pts + ' pts, ' + x.n + (x.n === 1 ? ' game' : ' games') : 'no data')); s.append(d); }); return s; };
  const cell = n => { const td = txt('td'); td.append(n); return td; };
  const num = (v, s) => { const td = txt('td', s, 'num ' + (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '')); if (v != null) td.dataset.sort = v; return td; };

  function table(host, list, mine) {
    const cols = [['when', 'Date']].concat(mine ? [['type', 'Call']] : [], [['res', 'Result'], ['per', 'Points a week', 'num', 'How many points a week the advice was worth, right or wrong'], ['edge', 'Total so far', 'num'], ['get', 'Get'], ['give', 'Give up']], mine ? [['did', 'You did it?']] : []);
    const { table: t, tbody } = makeTable(cols);
    list.forEach(({ e, s }) => { const tr = document.createElement('tr'); tr.append(txt('td', when(e.date), 'muted'));
      if (mine) { const c = txt('td', { trade: 'Trade', add: 'Pickup', lineup: 'Lineup' }[e.type] + (e.stance === 'dont' ? ': don\'t' : ''), 'fx-sc-call'); if (e.note) c.append(txt('small', e.note)); tr.append(c); }
      tr.append(cell(badge(s.verdict)), num(s.verdict === 'early' ? null : s.days < 7 ? null : s.per, s.verdict === 'early' || s.days < 7 ? '–' : sg(s.per)), num(s.edge, s.edge == null ? '–' : sg(s.edge)), cell(people(s.get)), cell(people(s.give)));
      if (mine) tr.append(txt('td', { yes: 'Yes', no: 'No', partly: 'Partly', open: 'Not yet' }[e.followed] || '–', e.followed === 'yes' ? '' : 'muted')); tbody.append(tr); });
    const w = txt('div', null, 'fx-tbl-wrap fx-tall'); w.append(t); host.replaceChildren(w);
  }

  return function drawScorecard() {
    const D = data() || { advice: [], picks: [], weeks: {}, games: {} }, today = meta().today_day;
    const run = l => l.map(e => ({ e, s: score(e, D.games, today) })).sort((a, b) => b.e.date.localeCompare(a.e.date) || (b.e.id ?? 0) - (a.e.id ?? 0));
    const all = run(D.advice), judged = all.filter(x => ['right', 'wrong', 'even'].includes(x.s.verdict)), n = (l, v) => l.filter(x => x.s.verdict === v).length, tot = l => l.reduce((a, x) => a + x.s.edge, 0);
    const did = judged.filter(x => x.e.followed === 'yes'), skip = judged.filter(x => x.e.followed === 'no' || x.e.followed === 'partly');
    const rec = l => n(l, 'right') + '–' + n(l, 'wrong') + (n(l, 'even') ? '–' + n(l, 'even') : '');
    const head = $('#sc-head'), t = txt('div', null, 'tiles');
    const pt = l => { const b = txt('b', l.length ? sg(tot(l)) : '–', l.length ? (tot(l) > 0 ? 'up' : 'down') : ''); return b; };
    t.append(tile('Right, wrong, even', txt('b', rec(judged))), tile('Calls you followed', txt('b', rec(did))), tile('Points from those', pt(did)), tile('Calls you skipped', txt('b', rec(skip))), tile('Trades', txt('b', rec(judged.filter(x => x.e.type === 'trade')))), tile('Pickups and lineup', txt('b', rec(judged.filter(x => x.e.type !== 'trade')))), tile('Too early to say', txt('b', String(n(all, 'early')))));
    head.replaceChildren(t);
    table($('#sc-list'), all, true);
    const ph = $('#sc-picks'), pk = run(D.picks);
    if (pk.length) table(ph, pk, false); else ph.replaceChildren(txt('p', 'The site saves its first pick with tomorrow\'s first update.', 'fx-note'));
    // matchup calls
    const wh = $('#sc-weeks'), ms = env.rows('matchups'), nm = id => env.teamName(id), rowsW = [];
    Object.entries(D.weeks || {}).forEach(([w, P]) => { w = Number(w); if (w >= meta().week) return; ms.filter(x => x.week === w && x.home && x.opp_id != null && P[x.team_id] && P[x.opp_id]).forEach(x => { const a = P[x.team_id], fav = a[1] >= 0.5 ? x.team_id : x.opp_id, win = x.pts > x.opp_pts ? x.team_id : x.opp_id; rowsW.push({ w, x, fav, p: Math.max(a[1], 1 - a[1]), ok: fav === win, err: (Math.abs(a[0] - x.pts) + Math.abs(P[x.opp_id][0] - x.opp_pts)) / 2 }); }); });
    if (!rowsW.length) { const w0 = Object.keys(D.weeks || {}).map(Number).sort((a, b) => a - b)[0]; wh.replaceChildren(txt('p', 'The site saves its Monday morning forecast for every matchup' + (w0 ? ', starting with week ' + w0 : ', starting next week') + '. The first results show up once that week is over.', 'fx-note')); return; }
    const { table: t2, tbody } = makeTable([['wk', 'Week', 'num'], ['fav', 'Predicted winner'], ['p', 'Confidence', 'num'], ['res', 'Result'], ['err', 'Average miss on score', 'num']]);
    rowsW.sort((a, b) => b.w - a.w).forEach(r => { const tr = document.createElement('tr'); tr.append(txt('td', String(r.w), 'num'), env.teamCell(nm(r.fav), r.fav), txt('td', Math.round(r.p * 100) + '%', 'num'), cell(badge(r.ok ? 'right' : 'wrong')), txt('td', String(Math.round(r.err)), 'num')); tbody.append(tr); });
    const w = txt('div', null, 'fx-tbl-wrap'); w.append(t2); wh.replaceChildren(txt('p', rowsW.filter(r => r.ok).length + ' of ' + rowsW.length + ' winners called right.', 'fx-do'), w);
  };
}
