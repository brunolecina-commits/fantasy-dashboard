// Trade machine: what a trade is worth to BOTH teams, day by day from the real NBA schedule through the fantasy final.
// It works out forced drops (13-player and 4-center limits) and fills any opened spot with the best free agent.
const REG_END = 132, SEMI = [133, 146], FINAL = [147, 160], IR_SPOTS = 2, BACK = 14; // BACK: days until injured players are assumed healthy

// ctx: { plays(nba, day), val, aw, bestSum, isC, today, from, healthyLater, rosterMax, centerMax, free }
export function simulate(ctx, roster, out, inc, forced = []) {
  const { plays, val, aw, bestSum, isC, today, from, healthyLater, rosterMax, centerMax } = ctx, last = FINAL[1];
  const w = (p, d) => (healthyLater && d >= today + BACK ? 1 : aw(p));
  const byDay = l => { const a = new Array(last + 1).fill(0); for (let d = from; d <= last; d++) a[d] = bestSum(l.filter(p => plays(p.nba_team, d) && w(p, d) > 0).map(p => ({ positions: p.positions, v: val(p) * w(p, d) }))); return a; };
  const total = l => byDay(l).reduce((x, y) => x + y, 0), act = l => l.filter(p => p.slot !== 'IR'), nC = l => act(l).filter(isC).length;
  let after = roster.filter(p => !out.includes(p));
  inc.forEach(p => { const ir = p.slot === 'IR' && p.status === 'OUT' && after.filter(x => x.slot === 'IR').length < IR_SPOTS; after = after.concat({ ...p, slot: ir ? 'IR' : 'BE' }); });
  const drops = [], adds = []; let guard = 0;
  while ((act(after).length > rosterMax || nC(after) > centerMax) && guard++ < 8) {
    const need = nC(after) > centerMax, cand = act(after).filter(p => !need || isC(p)), want = cand.find(p => p.player_id === forced[drops.length]);
    let pick = want;
    if (!pick) { const t = total(after); let best = Infinity; cand.forEach(p => { const s = t - total(after.filter(x => x !== p)) + val(p); if (s < best) { best = s; pick = p; } }); } // least harm; the lesser player breaks near-ties
    drops.push({ player: pick, options: cand }); after = after.filter(x => x !== pick);
  }
  const size = Math.min(rosterMax, act(roster).length); let pool = ctx.free.slice();
  while (act(after).length < size && pool.length) {
    let pick = null, best = -1; pool.filter(p => nC(after) + (isC(p) ? 1 : 0) <= centerMax).forEach(p => { const s = total(after.concat({ ...p, slot: 'BE' })); if (s > best) { best = s; pick = p; } });
    if (!pick) break; adds.push(pick); after = after.concat({ ...pick, slot: 'BE' }); pool = pool.filter(p => p !== pick);
  }
  return { before: byDay(roster), after: byDay(after), roster: after, drops, adds, size: act(after).length, centers: nC(after) };
}

export default function (env) {
  const { d3, $, rows, meta, MY, P, setParams, draw, txt, makeTable, nameCell, teamCell, teamName, avatar, val, aw, isC, lineupSum, plays, seasonPlays, hasSeason, tipOf, gamesOf, lastGames, irAlert, openPlayer, r1, tone, limits } = env;
  const TR = { a: new Set(), b: new Set(), drop: {} };
  const reset = () => { TR.drop = {}; };
  $('#tr-team').addEventListener('change', () => { TR.b.clear(); reset(); setParams({ trp: Number($('#tr-team').value) }); });
  $('#tr-clear').addEventListener('click', () => { TR.a.clear(); TR.b.clear(); reset(); draw(); });
  const sg = v => { const n = Math.round(v); return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); };

  function picks(host, tid, set) {
    const wrap = txt('div', null, 'fx-pick'); host.replaceChildren(wrap);
    rows('players').filter(p => p.team_id === tid).sort((a, b) => val(b) - val(a)).forEach(p => {
      const lab = txt('label', null, set.has(p.player_id) ? 'on' : ''), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = set.has(p.player_id);
      cb.addEventListener('change', () => { if (cb.checked) set.add(p.player_id); else set.delete(p.player_id); reset(); draw(); });
      const nm = txt('span', null, 'nm'); nm.append(txt('b', p.player), txt('small', [p.positions, p.nba_team, p.slot === 'IR' ? 'IR' : '', p.status !== 'Healthy' ? p.status : '', p.po_semi != null ? 'playoffs ' + p.po_semi + ' + ' + p.po_final + ' games' : ''].filter(Boolean).join(' · ')));
      const v = txt('span', String(r1(val(p))), 'v'); v.append(txt('small', 'exp/gm'));
      lab.append(cb, avatar(p.player, p.nba_team, p.status), nm, v); wrap.append(lab);
    });
  }

  return function drawTrade() {
    const m = meta(), my = MY(), sel = $('#tr-team'), others = rows('teams').filter(t => t.team_id !== my);
    if (sel.options.length !== others.length) sel.replaceChildren(...others.map(t => new Option(t.team + ' (' + t.manager + ')', t.team_id)));
    const B = Number(P().trp ?? others[0].team_id), nameB = teamName(B); sel.value = String(B); $('#tr-b-h').textContent = 'You get from ' + nameB;
    irAlert($('#tr-alert')); picks($('#tr-a'), my, TR.a); picks($('#tr-b'), B, TR.b);
    const res = $('#tr-res'); res.replaceChildren();
    const ra = rows('players').filter(p => p.team_id === my), rb = rows('players').filter(p => p.team_id === B), out = ra.filter(p => TR.a.has(p.player_id)), inc = rb.filter(p => TR.b.has(p.player_id));
    if (!out.length && !inc.length) { res.append(txt('p', 'Tick players on both sides to see what the trade does for each team.', 'fx-note')); return; }

    const from = Date.now() >= tipOf(m.today_day) ? m.today_day + 1 : m.today_day, healthyLater = P().trinj !== 'out';
    const free = rows('player_pool').filter(p => !p.team_id && p.status === 'Healthy').sort((x, y) => val(y) - val(x)).slice(0, 12);
    const ctx = { plays: seasonPlays, val, aw, bestSum: lineupSum, isC, today: m.today_day, from, healthyLater, rosterMax: limits.roster, centerMax: limits.centers, free };
    const a = simulate(ctx, ra, out, inc, TR.drop[my]), b = simulate({ ...ctx, free: free.filter(p => !a.adds.includes(p)) }, rb, inc, out, TR.drop[B]);
    const gain = (r, x, y) => { let t = 0; for (let d = Math.max(x, from); d <= y; d++) t += r.after[d] - r.before[d]; return t; };
    const perWeek = (r, x, y) => { const n = y - Math.max(x, from) + 1; return n > 0 ? gain(r, x, y) / n * 7 : null; };
    const wa = perWeek(a, from, FINAL[1]), wb = perWeek(b, from, FINAL[1]);

    // headline
    const side = (n, w) => (Math.abs(w) < 3 ? n + ' about break' + (n === 'You' ? '' : 's') + ' even' : n + (w > 0 ? ' gain' : ' lose') + (n === 'You' ? '' : 's') + ' about ' + Math.abs(Math.round(w)) + ' points a week');
    const h = txt('p', null, 'fx-verdict'); h.append(txt('span', side('You', wa), wa >= 3 ? 'up' : wa <= -3 ? 'down' : ''), '. ', side(nameB, wb) + '.'); res.append(h);

    // points by period
    const wins = [['now', 'Rest of this week', from, m.week_end_day], ['next', 'Next week', m.week_end_day + 1, m.week_end_day + 7]];
    if (hasSeason()) wins.push(['ros', 'Later weeks (per week)', m.week_end_day + 8, REG_END, true], ['semi', 'Semifinal (2 weeks)', ...SEMI], ['fin', 'Final (2 weeks)', ...FINAL]);
    const { table, tbody } = makeTable([['team', 'Points gained or lost'], ...wins.map(([k, l]) => [k, l, 'num']), ['size', 'Roster', 'num'], ['c', 'Centers', 'num']]);
    [[my, a], [B, b]].forEach(([id, r]) => { const tr = document.createElement('tr'); if (id === my) tr.className = 'me'; tr.append(teamCell(teamName(id), id));
      wins.forEach(([, , x, y, pw]) => { const s = Math.max(x, from), v = y < s ? null : pw ? perWeek(r, x, y) : gain(r, x, y), td = txt('td', v == null ? '–' : sg(v), 'num ' + (v == null ? '' : tone(sg(v))));
        if (v != null) { const f = pw ? 7 / (y - s + 1) : 1; td.title = Math.round(d3.sum(r.before.slice(s, y + 1)) * f) + ' → ' + Math.round(d3.sum(r.after.slice(s, y + 1)) * f) + ' expected points'; } tr.append(td); });
      tr.append(txt('td', r.size + ' / ' + limits.roster, 'num'), txt('td', r.centers + ' / ' + limits.centers, 'num' + (r.centers >= limits.centers ? ' warn' : ''))); tbody.append(tr); });
    const wrap = txt('div', null, 'fx-tbl-wrap'); wrap.append(table); res.append(wrap);

    // forced drops and filled spots
    [[my, a], [B, b]].forEach(([id, r]) => {
      r.drops.forEach((d, k) => { const p = txt('p', (id === my ? 'You' : nameB) + ' must drop ', 'fx-warn-line'), s = txt('select'); s.setAttribute('aria-label', 'Player to drop');
        d.options.slice().sort((x, y) => val(x) - val(y)).forEach(o => s.append(new Option(o.player + ' (' + r1(val(o)) + ')', o.player_id, false, o === d.player)));
        s.addEventListener('change', () => { const f = r.drops.slice(0, k).map(x => x.player.player_id); f[k] = Number(s.value); TR.drop[id] = f; draw(); });
        p.append(s, ' to stay legal. The numbers above include it.'); res.append(p); });
      if (r.adds.length) res.append(txt('p', (id === my ? 'You open' : nameB + ' opens') + ' ' + r.adds.length + ' roster spot' + (r.adds.length > 1 ? 's' : '') + '. The numbers assume the best free agent' + (r.adds.length > 1 ? 's' : '') + ' for that roster: ' + r.adds.map(p => p.player + ' (' + r1(val(p)) + ')').join(', ') + '.', 'fx-note')); });
    const stuck = rb.filter(p => p.slot === 'IR' && p.status !== 'OUT');
    if (stuck.length) res.append(txt('p', nameB + ' has ' + stuck.map(p => p.player).join(' and ') + ' on IR but no longer out, which blocks trades until that is fixed.', 'fx-warn-line'));

    // the players
    { const cnt = (p, x, y) => { let n = 0; for (let d = Math.max(x, from); d <= y; d++) if (plays(p.nba_team, d)) n++; return n; };
      const { table: t2, tbody: tb } = makeTable([['player', 'Player'], ['to', 'Goes to'], ['exp', 'Expected', 'num'], ['avg', 'Avg', 'num'], ['proj', 'ESPN proj', 'num'], ['last5', 'Last 5 games (pts / min)'], ['g', 'Games this wk · next', 'num'], ['semi', 'Semifinal games', 'num'], ['fin', 'Final games', 'num']]); t2.classList.add('fx-click');
      [...inc.map(p => [p, my]), ...out.map(p => [p, B])].forEach(([p, to]) => { const tr = document.createElement('tr'); tr.dataset.pid = p.player_id;
        tr.append(nameCell(p.player, p.nba_team, p.status, p.positions + ' · ' + p.nba_team + (p.status === 'Healthy' ? '' : ' · ' + (p.status === 'OUT' ? 'out' : p.status === 'DTD' ? 'day-to-day' : p.status))), teamCell(teamName(to), to), txt('td', String(r1(val(p))), 'num'), txt('td', String(p.avg), 'num'), txt('td', String(p.proj_avg || '–'), 'num'), lastGames(txt('td'), gamesOf(p.player_id), 5),
          txt('td', cnt(p, from, m.week_end_day) + ' · ' + cnt(p, m.week_end_day + 1, m.week_end_day + 7), 'num'), txt('td', p.po_semi == null ? '–' : String(p.po_semi), 'num'), txt('td', p.po_final == null ? '–' : String(p.po_final), 'num')); tb.append(tr); });
      t2.addEventListener('click', e => { if (e.target.closest('.fx-inline')) return; const tr = e.target.closest('tbody tr[data-pid]'); if (tr) openPlayer(Number(tr.dataset.pid), tr); });
      const w2 = txt('div', null, 'fx-tbl-wrap fx-tr-players'); w2.append(t2); res.append(w2); }

    // injuries switch
    const ctl = txt('div', 'After two weeks, count injured players as ', 'fx-ctl'), s = txt('div', null, 'fx-seg');
    [['back', 'Healthy again'], ['out', 'Still out']].forEach(([v, l]) => { const bt = txt('button', l); bt.type = 'button'; bt.setAttribute('aria-pressed', String((v === 'out') !== healthyLater)); bt.addEventListener('click', () => setParams({ trinj: v === 'out' ? 'out' : null })); s.append(bt); });
    ctl.append(s); res.append(ctl);
    const sum = l => d3.sum(l, val).toFixed(1);
    res.append(txt('p', 'Player for player you send ' + sum(out) + ' expected points a game and get ' + sum(inc) + ' back, which is roughly how the other manager will see it. The table is what counts: every day\'s best legal lineup before and after, from the real NBA schedule. It assumes both managers set perfect lineups and that nobody\'s form changes.', 'fx-note'));
  };
}
