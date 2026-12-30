// "Players & moves" on the League stats page: who scored for whom, who got passed around, what moves were worth. Data from moves.json (moves.mjs).
const d3 = window.d3;
export default function drawOwnership({ M, sec, records, card, env, my, cur, mu, gl, T }) {
  const { P, setParams, txt, makeTable, teamCell, teamName, nameCell, openPlayer, ftCol, dayLbl, bestLineup } = env;
  const f0 = d3.format(','), f1 = d3.format('.1f'), sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + f0(Math.abs(Math.round(v))), cls = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
  const pl = id => M.P[id], ids = T.map(t => t.id), S = M.stints, plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const by = d3.group(S, s => s.id);
  const cell = id => nameCell(pl(id).n, pl(id).t, pl(id).st, pl(id).p + ' · ' + pl(id).t);
  const table = (box, cols, rs, fill, click = true) => { const { table: t, tbody } = makeTable(cols); rs.forEach(r => { const tr = document.createElement('tr'); fill(tr, r); tbody.append(tr); });
    if (click) { t.classList.add('fx-click'); t.addEventListener('click', e => { if (e.target.closest('.fx-inline')) return; const tr = e.target.closest('tbody tr[data-pid]'); if (tr) openPlayer(Number(tr.dataset.pid), tr); }); }
    const w = txt('div', null, 'fx-tbl-wrap fx-tall'); w.append(t); box.append(w); return t; };
  const path = id => { const d = txt('span', null, 'fx-path'), s = by.get(id); s.forEach((x, i) => { const e = txt('span'); e.append(swatchDot(x.team), (window.innerWidth < 700 ? T.find(t => t.id === x.team).abbr : teamName(x.team)) + (i < s.length - 1 ? ' →' : '')); d.append(e); }); if (s[s.length - 1].to != null) d.append(txt('span', '→ free agent', 'muted')); return d; };
  function swatchDot(t) { const i = document.createElement('i'); i.className = 'fx-tdot'; i.style.background = ftCol(t); return i; }
  const tdOf = (n, c) => { const td = txt('td', null, c); td.append(n); return td; };

  // ---- top scorers for each team
  const per = new Map(ids.map(i => [i, d3.rollups(S.filter(s => s.team === i), v => ({ pts: d3.sum(v, s => s.pts), g: d3.sum(v, s => s.g), b: d3.sum(v, s => s.bpts), here: v.some(s => s.to == null) }), s => s.id).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.pts - a.pts)]));
  {
    const { c, box } = card(sec, 'Top scorers for each team', 'Points scored in that team\'s starting lineup only, so someone who arrived in a trade starts from zero. Pick a team for its full list.', 'moves', true);
    const pick = ids.includes(Number(P().oteam)) ? Number(P().oteam) : my, ctl = txt('div', null, 'fx-ctl'), lab = txt('label', 'Team '), sel = document.createElement('select');
    sel.append(...ids.map(i => new Option(teamName(i), i))); sel.value = String(pick); sel.addEventListener('change', () => setParams({ oteam: Number(sel.value) })); lab.append(sel); ctl.append(lab); c.insertBefore(ctl, box);
    const hc = txt('div', null, 'fx-hc'), a = txt('div'), b = txt('div'), tot = d3.sum(per.get(pick), x => x.pts); hc.append(a, b); box.append(hc);
    a.append(txt('h3', teamName(pick))); b.append(txt('h3', 'Number one for every team'));
    table(a, [['player', 'Player'], ['pts', 'Points', 'num'], ['g', 'Starts', 'num'], ['a', 'Per start', 'num'], ['sh', 'Share', 'num', "Share of the team's points"], ['now', '']], per.get(pick).slice(0, 12), (tr, r) => { tr.dataset.pid = r.id; tr.append(cell(r.id), txt('td', f0(r.pts), 'num'), txt('td', String(r.g), 'num'), txt('td', r.g ? f1(r.pts / r.g) : '–', 'num'), txt('td', Math.round(100 * r.pts / tot) + '%', 'num'), txt('td', r.here ? '' : 'gone', 'muted')); });
    table(b, [['team', 'Team'], ['player', 'Top scorer'], ['pts', 'Points', 'num'], ['two', 'Second']], ids.slice().sort((x, y) => per.get(y)[0].pts - per.get(x)[0].pts), (tr, i) => { const [x, y] = per.get(i); if (i === my) tr.className = 'me'; tr.dataset.pid = x.id; tr.append(teamCell(teamName(i), i), txt('td', pl(x.id).n), txt('td', f0(x.pts), 'num'), txt('td', pl(y.id).n + ', ' + f0(y.pts))); });
  }

  // ---- passed around
  {
    const { box } = card(sec, 'Players on the most teams', 'Different fantasy teams each player has been on since the draft, and his route in order.', 'moves', true);
    const rs = [...by.keys()].map(id => ({ id, n: new Set(by.get(id).map(s => s.team)).size, mv: by.get(id).length - 1, pts: d3.sum(by.get(id), s => s.pts) })).sort((a, b) => b.n - a.n || b.mv - a.mv || b.pts - a.pts).slice(0, 10);
    table(box, [['player', 'Player'], ['n', 'Teams', 'num'], ['pts', 'Points', 'num', 'Scored in starting lineups, all teams'], ['path', 'Route']], rs, (tr, r) => { tr.dataset.pid = r.id; tr.append(cell(r.id), txt('td', String(r.n), 'num'), txt('td', f0(r.pts), 'num'), tdOf(path(r.id), 'fx-wraptd')); });
  }
  {
    const { box } = card(sec, 'Most traded players', 'Times each player has changed teams in a trade, including trades before opening night.', 'moves');
    const rs = Object.entries(M.nTrades).map(([id, n]) => ({ id: +id, n })).sort((a, b) => b.n - a.n || pl(b.id).v - pl(a.id).v).slice(0, 10);
    table(box, [['player', 'Player'], ['n', 'Trades', 'num'], ['now', 'Now with']], rs, (tr, r) => { const o = by.get(r.id).find(s => s.to == null); tr.dataset.pid = r.id; tr.append(cell(r.id), txt('td', String(r.n), 'num'), o ? teamCell(teamName(o.team), o.team) : txt('td', 'Free agent', 'muted')); });
  }
  {
    const { box } = card(sec, 'Most added players', 'Times each player has been picked up off free agency or waivers.', 'moves');
    const rs = Object.entries(M.nAdds).map(([id, n]) => ({ id: +id, n, t: new Set(by.get(+id).filter(s => s.how === 'Add' || s.how === 'Waiver').map(s => s.team)).size })).sort((a, b) => b.n - a.n || b.t - a.t || pl(b.id).v - pl(a.id).v).slice(0, 10);
    table(box, [['player', 'Player'], ['n', 'Pickups', 'num'], ['t', 'Teams', 'num'], ['now', 'Now with']], rs, (tr, r) => { const o = by.get(r.id).find(s => s.to == null); tr.dataset.pid = r.id; tr.append(cell(r.id), txt('td', String(r.n), 'num'), txt('td', String(r.t), 'num'), o ? teamCell(teamName(o.team), o.team) : txt('td', 'Free agent', 'muted')); });
  }

  // ---- pickups that paid off, and drops that hurt
  {
    const { box } = card(sec, 'Best pickups', 'Points in the starting lineup from one spell on the team after an add or waiver claim.', 'moves');
    table(box, [['player', 'Player'], ['pts', 'Points', 'num'], ['g', 'Starts', 'num'], ['team', 'Team'], ['d', 'Added']], S.filter(s => s.how === 'Add' || s.how === 'Waiver').sort((a, b) => b.pts - a.pts).slice(0, 10), (tr, s) => { if (s.team === my) tr.className = 'me'; tr.dataset.pid = s.id; tr.append(cell(s.id), txt('td', f0(s.pts), 'num'), txt('td', String(s.g), 'num'), teamCell(teamName(s.team), s.team), txt('td', s.d <= 0 ? 'Preseason' : dayLbl(s.d))); });
  }
  {
    const { box } = card(sec, 'The ones that got away', 'Dropped players and what they have since scored in starting lineups for other teams.', 'moves');
    const rs = S.filter(s => s.out === 'Drop').map(s => { const next = by.get(s.id), after = next.slice(next.indexOf(s) + 1), own = after.findIndex(x => x.team === s.team), oth = own < 0 ? after : after.slice(0, own); return { s, pts: d3.sum(oth, x => x.pts), to: [...new Set(oth.map(x => x.team))] }; }).sort((a, b) => b.pts - a.pts);
    const seen = new Set(), top = rs.filter(r => { const k = r.s.id + '|' + r.s.team; return r.pts > 0 && !seen.has(k) && seen.add(k); }).slice(0, 10);
    table(box, [['player', 'Player'], ['pts', 'Points since', 'num'], ['team', 'Dropped by'], ['d', 'When'], ['to', 'For']], top, (tr, r) => { if (r.s.team === my) tr.className = 'me'; tr.dataset.pid = r.s.id; tr.append(cell(r.s.id), txt('td', f0(r.pts), 'num'), teamCell(teamName(r.s.team), r.s.team), txt('td', r.s.to <= 0 ? 'Preseason' : dayLbl(r.s.to)), txt('td', r.to.map(i => T.find(t => t.id === i).abbr).join(', '))); });
  }

  // ---- trades, net
  {
    const { box } = card(sec, 'Who wins their trades', 'Points from players received, while they stayed on the team, minus points the players sent away scored for the team that got them. Trading two players for one star will look worse here than it is, because the open spot also gets used.', 'moves', true);
    const rs = ids.map(i => { const got = S.filter(s => s.how === 'Trade' && s.team === i), gave = S.filter(s => s.how === 'Trade' && s.inFrom === i), a = d3.sum(got, s => s.pts), b = d3.sum(gave, s => s.pts), best = got.slice().sort((x, y) => y.pts - x.pts)[0], miss = gave.slice().sort((x, y) => y.pts - x.pts)[0]; return { i, n: M.trades.filter(t => t.sides.some(s => s.team === i)).length, a, b, best, miss }; }).filter(r => r.n).sort((x, y) => (y.a - y.b) - (x.a - x.b));
    table(box, [['team', 'Team'], ['n', 'Trades', 'num'], ['a', 'Points received', 'num'], ['b', 'Points sent away', 'num'], ['net', 'Net', 'num'], ['best', 'Best player received'], ['miss', 'Best player sent away']], rs, (tr, r) => { if (r.i === my) tr.className = 'me'; tr.append(teamCell(teamName(r.i), r.i), txt('td', String(r.n), 'num'), txt('td', f0(r.a), 'num'), txt('td', f0(r.b), 'num'), txt('td', sg(r.a - r.b), 'num ' + cls(r.a - r.b)), txt('td', r.best ? pl(r.best.id).n + ', ' + f0(r.best.pts) : '–'), txt('td', r.miss ? pl(r.miss.id).n + ', ' + f0(r.miss.pts) : '–')); }, false);
  }

  // ---- manager habits
  {
    const { box } = card(sec, 'Manager habits', 'Moves since the draft. "Kept a pickup" is the middle number of days a dropped pickup lasted; players still on the team are left out.', 'moves', true);
    const rs = ids.map(i => { const s = S.filter(x => x.team === i), ad = s.filter(x => x.how === 'Add' || x.how === 'Waiver'), tot = d3.sum(s, x => x.pts) || 1, sh = f => Math.round(100 * d3.sum(s.filter(f), x => x.pts) / tot);
      const fav = d3.rollups(ad, v => v.length, x => x.id).sort((x, y) => y[1] - x[1])[0];
      return { i, ad: ad.length, dr: s.filter(x => x.out === 'Drop').length, tr: M.trades.filter(t => t.sides.some(x => x.team === i)).length, us: new Set(s.filter(x => x.g).map(x => x.id)).size, st: d3.median(ad.filter(x => x.out === 'Drop'), x => x.to - x.from), pd: sh(x => x.how === 'Draft'), pt: sh(x => x.how === 'Trade'), pa: sh(x => x.how === 'Add' || x.how === 'Waiver'), fav }; }).sort((a, b) => b.ad - a.ad);
    table(box, [['team', 'Team'], ['ad', 'Pickups', 'num'], ['dr', 'Drops', 'num'], ['tr', 'Trades', 'num'], ['us', 'Players started', 'num'], ['st', 'Kept a pickup', 'num'], ['pd', 'From draft', 'num', 'Share of points'], ['pt', 'From trades', 'num', 'Share of points'], ['pa', 'From pickups', 'num', 'Share of points'], ['fav', 'Most re-added']], rs, (tr, r) => { if (r.i === my) tr.className = 'me'; tr.append(teamCell(teamName(r.i), r.i), txt('td', String(r.ad), 'num'), txt('td', String(r.dr), 'num'), txt('td', String(r.tr), 'num'), txt('td', String(r.us), 'num'), txt('td', r.st == null ? '–' : plural(Math.round(r.st), 'day'), 'num'), txt('td', r.pd + '%', 'num'), txt('td', r.pt + '%', 'num'), txt('td', r.pa + '%', 'num'), txt('td', r.fav && r.fav[1] > 1 ? pl(r.fav[0]).n + ', ' + r.fav[1] + ' times' : '–')); }, false);
  }

  // ---- bench regrets
  const wk = d => (d <= 6 ? 1 : Math.floor((d + 7) / 7)), on = r => !['BE', 'IR'].includes(r.slot);
  {
    const { box } = card(sec, 'Bench regrets', 'Left: the biggest games nobody got credit for (bench only, not IR). Right: finished matchups a team lost, but would have won with its best legal lineup every day in hindsight.', 'game_log', true);
    const hc = txt('div', null, 'fx-hc'), a = txt('div'), b = txt('div'); hc.append(a, b); box.append(hc); a.append(txt('h3', 'Biggest games on the bench')); b.append(txt('h3', 'Losses a perfect lineup would have won'));
    table(a, [['player', 'Player'], ['pts', 'Points', 'num'], ['team', 'Team'], ['d', 'Day']], gl.filter(r => r.slot === 'BE' && pl(r.player_id)).sort((x, y) => y.pts - x.pts).slice(0, 10), (tr, r) => { if (r.team_id === my) tr.className = 'me'; tr.dataset.pid = r.player_id; tr.append(cell(r.player_id), txt('td', f0(r.pts), 'num'), teamCell(teamName(r.team_id), r.team_id), txt('td', dayLbl(r.day))); });
    const left = new Map(); d3.groups(gl.filter(r => r.slot !== 'IR' && pl(r.player_id) && wk(r.day) < cur), r => r.team_id, r => r.day).forEach(([t, ds]) => ds.forEach(([d, rs]) => { const best = d3.sum(bestLineup(rs.filter(r => r.pts > 0).map(r => ({ positions: pl(r.player_id).p, v: r.pts }))), p => p.v), got = d3.sum(rs.filter(on), r => r.pts), k = t + '|' + wk(d); left.set(k, (left.get(k) || 0) + Math.max(0, best - got)); }));
    const lost = mu.filter(r => r.pts < r.opp_pts && r.pts + (left.get(r.team_id + '|' + r.week) || 0) > r.opp_pts).map(r => ({ ...r, l: left.get(r.team_id + '|' + r.week) })).sort((x, y) => (x.opp_pts - x.pts) - (y.opp_pts - y.pts));
    if (!lost.length) b.append(txt('p', 'None so far.', 'fx-note'));
    else table(b, [['team', 'Team'], ['w', 'Week', 'num'], ['by', 'Lost by', 'num'], ['l', 'Left on bench', 'num'], ['o', 'To']], lost, (tr, r) => { if (r.team_id === my) tr.className = 'me'; tr.append(teamCell(teamName(r.team_id), r.team_id), txt('td', String(r.week), 'num'), txt('td', f0(Math.round(r.opp_pts - r.pts)), 'num'), txt('td', f0(Math.round(r.l)), 'num'), teamCell(teamName(r.opp_id), r.opp_id)); }, false);
  }

  // ---- record book
  {
    const { box } = card(records, 'Record book', 'The best and worst of the season. Team records use finished weeks; player records count starting lineups only.', 'matchups game_log', true);
    const st = gl.filter(r => on(r) && pl(r.player_id)), top = st.slice().sort((a, b) => b.pts - a.pts)[0], mine = st.filter(r => r.team_id === my).sort((a, b) => b.pts - a.pts)[0];
    const days = d3.rollups(st, v => d3.sum(v, r => r.pts), r => r.team_id, r => r.day).flatMap(([t, ds]) => ds.map(([d, p]) => ({ t, d, p }))).sort((a, b) => b.p - a.p);
    const wins = mu.filter(r => r.pts > r.opp_pts), losses = mu.filter(r => r.pts < r.opp_pts), streak = [];
    ids.forEach(i => { let n = 0; mu.filter(r => r.team_id === i).sort((a, b) => a.week - b.week).forEach(r => { n = r.pts > r.opp_pts ? n + 1 : 0; if (n) streak.push({ t: i, n, w: r.week }); }); }); streak.sort((a, b) => b.n - a.n);
    const hl = losses.slice().sort((a, b) => b.pts - a.pts)[0], lw = wins.slice().sort((a, b) => a.pts - b.pts)[0], hw = mu.slice().sort((a, b) => b.pts - a.pts)[0];
    const sp = S.slice().sort((a, b) => b.pts - a.pts)[0], late = Object.entries(M.picks).filter(([, x]) => x[0] > 100).map(([id, x]) => ({ id: +id, ov: x[0], t: x[2] })).sort((a, b) => pl(b.id).s - pl(a.id).s)[0];
    const R = [['Best game by a player', top && [f0(top.pts), top.team_id, pl(top.player_id).n + ', ' + dayLbl(top.day)]], ['Best game for ' + teamName(my), mine && [f0(mine.pts), my, pl(mine.player_id).n + ', ' + dayLbl(mine.day)]],
      ['Best single day by a team', days[0] && [f0(days[0].p), days[0].t, dayLbl(days[0].d)]], ['Best week', [f0(hw.pts), hw.team_id, 'Week ' + hw.week + ' against ' + teamName(hw.opp_id)]],
      ['Most points in a loss', hl && [f0(hl.pts), hl.team_id, 'Week ' + hl.week + ', lost to ' + teamName(hl.opp_id)]], ['Fewest points in a win', lw && [f0(lw.pts), lw.team_id, 'Week ' + lw.week + ' over ' + teamName(lw.opp_id)]],
      ['Longest winning streak', streak[0] && [plural(streak[0].n, 'win'), streak[0].t, 'Weeks ' + (streak[0].w - streak[0].n + 1) + '–' + streak[0].w]], ['Most points for one team', sp && [f0(sp.pts), sp.team, pl(sp.id).n + ', ' + plural(sp.g, 'start')]],
      ['Best late pick (after 100)', late && [f0(pl(late.id).s), late.t, pl(late.id).n + ', pick ' + late.ov]]].filter(r => r[1]);
    table(box, [['rec', 'Record'], ['v', '', 'num'], ['team', 'Team'], ['x', 'Details']], R, (tr, [n, [v, t, x]]) => { if (t === my) tr.className = 'me'; tr.append(txt('td', n), txt('td', v, 'num'), teamCell(teamName(t), t), txt('td', x, 'fx-wraptd')); }, false);
  }
}
