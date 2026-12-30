// Draft day vs now: every team's draft compared with its roster today. Numbers come from moves.json (moves.mjs).
const d3 = window.d3;
export default function (env) {
  const { $, meta, MY, P, setParams, txt, makeTable, nameCell, teamCell, teamName, ftCol, dayLbl, openPlayer, placeTip, data } = env;
  const f0 = d3.format(','), f1 = d3.format('.1f'), sg = (v, f = f0) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v)), cls = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
  const rec = r => r[0] + '–' + r[1];
  const clickable = table => { table.classList.add('fx-click'); table.addEventListener('click', e => { if (e.target.closest('.fx-inline')) return; const tr = e.target.closest('tbody tr[data-pid]'); if (tr) openPlayer(Number(tr.dataset.pid), tr); }); };
  const wrap = (host, table) => { const w = txt('div', null, 'fx-tbl-wrap fx-tall'); w.append(table); host.append(w); return w; };
  const sel = $('#dr-team');
  sel.addEventListener('change', () => setParams({ dteam: Number(sel.value) }));

  // "for Jalen Williams, Tyrese Maxey"
  const list = a => (a || []).join(', ');
  const day = d => (d <= 0 ? 'before the season' : dayLbl(d));

  return function drawDraft() {
    const M = data(); ['#dr-top', '#dr-straight', '#dr-man', '#dr-if', '#dr-picks', '#dr-built', '#dr-league', '#dr-steals'].forEach(s => $(s).replaceChildren());
    if (!M || !M.T) { $('#dr-top').append(txt('p', 'The draft comparison appears after the next update.', 'fx-note')); return; }
    const ids = Object.keys(M.T).map(Number), my = MY(), tid = ids.includes(Number(P().dteam)) ? Number(P().dteam) : my, t = M.T[tid], me = tid === my, pl = id => M.P[id];
    if (sel.options.length !== ids.length) sel.replaceChildren(...ids.map(i => new Option(teamName(i), i)));
    sel.value = String(tid);
    const you = me ? 'you' : teamName(tid), Your = me ? 'Your' : teamName(tid) + "'s", gain = t.real - t.kept;
    const cell = (id, sub) => { const p = pl(id); return nameCell(p.n, p.t, p.st, sub || (p.p + ' · ' + p.t)); };
    const row = id => { const tr = document.createElement('tr'); tr.dataset.pid = id; return tr; };

    // ---- headline
    const top = $('#dr-top'), v = txt('p', null, 'fx-verdict');
    const same = t.recKeep.join() === t.recReal.join();
    v.append((me ? 'Your' : 'Their') + ' moves have ' + (gain >= 0 ? 'added ' : 'cost '), txt('span', f0(Math.abs(gain)) + ' points', cls(gain)), '. ' + (me ? "You're " : 'They are ') + rec(t.recReal) + '; the draft-day team would be ', txt('span', rec(t.recKeep), same ? '' : cls(t.recKeep[0] - t.recReal[0])), same ? ' too.' : '.');
    top.append(v);
    const tiles = txt('div', null, 'fx-tr-tiles'), tl = (l, b, d, c) => { const x = txt('div', null, 'fx-tr-tile'); x.append(txt('span', l, 'l'), txt('b', b, c || ''), txt('span', d, 'd')); tiles.append(x); };
    const wk = Math.max(1, t.weeks.length);
    tl('Points from moves', sg(gain), sg(Math.round(gain / wk)) + ' a week', cls(gain));
    tl('Total points', f0(t.real), f0(t.kept) + ' if nothing changed');
    tl('Still on the team', t.still + ' of ' + t.drafted.length, 'drafted players');
    tl('Rest of season', f0(t.n.week) + ' a week', f0(t.d.week) + ' for the draft team');
    top.append(tiles);

    // ---- straight up
    {
      const { table, tbody } = makeTable([['m', ''], ['d', 'Draft day', 'num'], ['n', 'Now', 'num'], ['x', 'Change', 'num']]);
      const add = (label, a, b, f, tip, low) => { const tr = document.createElement('tr'), x = b - a, td = txt('td', label); if (tip) td.title = tip; tr.append(td, txt('td', f(a), 'num'), txt('td', f(b), 'num'), txt('td', x ? sg(x, f) : '–', 'num ' + (low == null ? cls(x) : cls(-x)))); tbody.append(tr); };
      add('Points so far', t.kept, t.real, f0, 'What the draft roster would have scored against what was really scored');
      add('Best lineup, per game', t.d.night, t.n.night, f1, 'The ten best starters by expected points, everyone healthy');
      add('Average, per player', t.d.avg, t.n.avg, f1, 'Season average, mean of the whole roster');
      add('Top 3 players, average', t.d.best, t.n.best, f1, 'Expected points of the three best');
      add('ESPN projection, per player', t.d.proj, t.n.proj, f1, 'Mean projected average across the roster');
      add('Season total, whole roster', t.d.tot, t.n.tot, f0, "Every point these players have scored this season, whoever's team they were on");
      add('Games played, whole roster', t.d.gp, t.n.gp, f0, 'Games these players have played this season');
      add('Out injured today', t.d.out, t.n.out, f0, null, true);
      add('Rest of season, per week', t.d.week, t.n.week, f0, 'Best lineup on the real NBA schedule with everyone healthy and the best 13 players');
      add('Players on the roster', t.d.n, t.n.n, f0, 'Includes IR');
      [...tbody.rows].slice(-1)[0].cells[3].className = 'num';
      wrap($('#dr-straight'), table);
    }

    // ---- man for man, best against best
    {
      const by = l => l.slice().sort((a, b) => pl(b).v - pl(a).v), A = by(t.drafted), B = by(t.now), n = Math.max(A.length, B.length), mx = d3.max([...A, ...B], id => pl(id).v);
      const host = txt('div', null, 'fx-mm'); host.append(txt('div', 'Draft day', 'h a'), txt('div', '#', 'h k'), txt('div', 'Now', 'h b'));
      let wd = 0, wn = 0;
      for (let i = 0; i < n; i++) {
        const a = A[i], b = B[i], va = a ? pl(a).v : 0, vb = b ? pl(b).v : 0; if (a && b) { if (va > vb) wd++; else if (vb > va) wn++; }
        const side = (id, val, k, win) => { const s = txt('div', null, k + (win ? ' win' : '')); if (id == null) return s; const p = pl(id), nm = txt('span', p.n, 'n'), bar = document.createElement('i'); bar.style.width = (100 * val / mx) + '%'; if (win) bar.style.background = ftCol(tid); s.append(nm, txt('b', f1(val)), bar); s.title = p.n + ': ' + f1(val) + ' expected per game, averaging ' + f1(p.a) + (p.st !== 'Healthy' ? ' (' + p.st + ')' : ''); return s; };
        host.append(side(a, va, 'a', a != null && b != null && va > vb), txt('div', String(i + 1), 'k'), side(b, vb, 'b', a != null && b != null && vb > va));
      }
      $('#dr-man').append(txt('p', 'Now wins ' + wn + ' of ' + Math.min(A.length, B.length) + ' spots, draft day wins ' + wd + (Math.min(A.length, B.length) - wn - wd ? ', and the rest are even' : '') + '.', 'fx-mm-sum'), host);
    }

    // ---- what if
    {
      const host = $('#dr-if'), box = txt('div', null, 'fx-chart'); host.append(box);
      const W = Math.max(280, box.clientWidth || 600), H = 230, mg = { t: 14, r: 56, b: 26, l: 52 }, c = t.curve.map((v2, i) => ({ d: i + 1, v: v2 }));
      const x = d3.scaleLinear([1, Math.max(2, c.length)], [mg.l, W - mg.r]), y = d3.scaleLinear([Math.min(0, d3.min(c, p => p.v)), Math.max(1, d3.max(c, p => p.v))], [H - mg.b, mg.t]).nice(4);
      const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Points gained from moves, day by day');
      svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', y).attr('y2', y).attr('stroke', d => (d === 0 ? 'var(--chart-ref)' : 'var(--chart-grid)'));
      svg.append('g').selectAll('text').data(y.ticks(4)).join('text').attr('x', mg.l - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').attr('fill', 'var(--color-fg-muted)').style('font-size', '11px').text(d => sg(d) || '0');
      const wks = t.weeks.map(w => w.w).concat(meta().week), st = Math.ceil(wks.length / Math.max(2, Math.floor((W - 110) / 44)));
      svg.append('g').selectAll('text').data(wks.filter((_, i) => i % st === 0)).join('text').attr('x', w => x(w === 1 ? 1 : 7 * w - 7)).attr('y', H - 7).attr('text-anchor', 'middle').attr('fill', 'var(--color-fg-muted)').style('font-size', '11px').text(w => 'Wk ' + w);
      svg.append('path').attr('d', d3.line().x(p => x(p.d)).y(p => y(p.v))(c)).attr('fill', 'none').attr('stroke', ftCol(tid)).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round');
      const last = c[c.length - 1];
      if (last) { svg.append('circle').attr('cx', x(last.d)).attr('cy', y(last.v)).attr('r', 4).attr('fill', ftCol(tid)).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5); svg.append('text').attr('x', x(last.d) + 8).attr('y', y(last.v)).attr('dy', '0.32em').attr('fill', 'var(--color-fg)').style('font-size', '12px').style('font-weight', 600).text(sg(last.v)); }
      const tip = txt('div', null, 'fx-tip'); box.append(tip); const cross = svg.append('line').attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-muted)').attr('visibility', 'hidden');
      svg.append('rect').attr('x', mg.l).attr('width', W - mg.l - mg.r).attr('y', mg.t).attr('height', H - mg.t - mg.b).attr('fill', 'transparent').on('pointermove pointerdown', ev => { const p = c[Math.max(0, Math.min(c.length - 1, Math.round(x.invert(d3.pointer(ev)[0])) - 1))]; if (!p) return; cross.attr('x1', x(p.d)).attr('x2', x(p.d)).attr('visibility', 'visible'); tip.replaceChildren(txt('div', dayLbl(p.d), 'd'), txt('div', sg(p.v) + ' points vs the draft team')); placeTip(tip, box, ev); }).on('pointerleave', () => { tip.style.opacity = 0; cross.attr('visibility', 'hidden'); });
      const { table, tbody } = makeTable([['w', 'Week', 'num'], ['opp', 'Opponent'], ['opts', 'They scored', 'num'], ['real', me ? 'You scored' : 'Scored', 'num'], ['keep', 'Draft team', 'num'], ['dif', 'Moves', 'num'], ['r', 'Result'], ['q', 'With draft team']]);
      t.weeks.forEach(w => { const tr = document.createElement('tr'), a = w.real > w.oppPts, b = w.keep > w.oppPts; tr.append(txt('td', String(w.w), 'num'), teamCell(teamName(w.opp), w.opp), txt('td', f0(w.oppPts), 'num'), txt('td', f0(w.real), 'num'), txt('td', f0(w.keep), 'num'), txt('td', sg(w.real - w.keep), 'num ' + cls(w.real - w.keep)), txt('td', a ? 'Won' : 'Lost', a ? 'up' : 'down')); tr.append(txt('td', (b ? 'Won' : 'Lost') + (a !== b ? ' ← changed' : ''), b ? 'up' : 'down')); tbody.append(tr); });
      wrap(host, table);
    }

    // ---- what happened to each pick
    {
      const { table, tbody } = makeTable([['pick', 'Pick', 'num'], ['player', 'Player'], ['avg', 'Avg', 'num'], ['tot', 'Season', 'num', 'Every fantasy point he has scored this season'], ['me', me ? 'For you' : 'For them', 'num', 'Points in the starting lineup of the team that drafted him'], ['oth', 'For others', 'num', "Points in other teams' starting lineups"], ['now', 'Now with'], ['how', 'What happened']]);
      t.drafted.forEach(id => { const p = pl(id), s = M.stints.filter(q => q.id === id), mine = d3.sum(s.filter(q => q.team === tid), q => q.pts), oth = d3.sum(s.filter(q => q.team !== tid), q => q.pts), cur = s.find(q => q.to == null), first = s[0], tr = row(id);
        const what = first.to == null ? 'Kept' : first.out === 'Trade' ? 'Traded for ' + list(first.outFor) + ' (' + day(first.to) + ')' : 'Dropped (' + day(first.to) + ')';
        const back = first.to != null && s.slice(1).filter(q => q.team === tid).length ? ', later came back' : '';
        tr.append(txt('td', String(M.picks[id][0]), 'num'), cell(id), txt('td', f1(p.a), 'num'), txt('td', f0(p.s), 'num'), txt('td', f0(mine), 'num'), txt('td', f0(oth), 'num'), cur ? teamCell(teamName(cur.team), cur.team) : txt('td', 'Free agent', 'muted'), txt('td', what + back, 'fx-wraptd')); tbody.append(tr); });
      clickable(table); wrap($('#dr-picks'), table);
    }

    // ---- how the current roster was built
    {
      const { table, tbody } = makeTable([['player', 'Player'], ['avg', 'Avg', 'num'], ['me', me ? 'For you' : 'For them', 'num', 'Points in the starting lineup, all spells on this team'], ['how', 'How he got here']]);
      t.now.slice().sort((a, b) => pl(b).v - pl(a).v).forEach(id => { const p = pl(id), s = M.stints.filter(q => q.id === id && q.team === tid), cur = s.find(q => q.to == null) || s[s.length - 1], tr = row(id); if (!cur) return;
        const how = cur.how === 'Draft' ? 'Drafted, pick ' + cur.pick : cur.how === 'Trade' ? 'Trade with ' + teamName(cur.inFrom) + ' for ' + list(cur.inFor) + ' (' + day(cur.d) + ')' : (cur.how === 'Waiver' ? 'Waiver claim (' : 'Free agent (') + day(cur.d) + ')';
        tr.append(cell(id), txt('td', f1(p.a), 'num'), txt('td', f0(d3.sum(s, q => q.pts)), 'num'), txt('td', how, 'fx-wraptd')); tbody.append(tr); });
      clickable(table); wrap($('#dr-built'), table);
    }

    // ---- every team
    {
      const { table, tbody } = makeTable([['team', 'Team'], ['g', 'Points from moves', 'num'], ['real', 'Scored', 'num'], ['kept', 'Draft team', 'num'], ['r', 'Record'], ['rk', 'Draft team vs real scores', '', 'Record if only this team had kept its draft'], ['ra', 'If nobody made a move', '', 'Record if all ten teams had kept their drafts'], ['dw', 'Draft / wk', 'num', 'Rest of season, everyone healthy'], ['nw', 'Now / wk', 'num', 'Rest of season, everyone healthy'], ['s', 'Kept', 'num', 'Drafted players still on the team']]);
      table.classList.add('fx-click');
      ids.map(i => [i, M.T[i]]).sort((a, b) => (b[1].real - b[1].kept) - (a[1].real - a[1].kept)).forEach(([i, q]) => { const tr = document.createElement('tr'), g = q.real - q.kept; tr.dataset.team = i; tr.className = (i === my ? 'me' : '') + (i === tid ? ' sel' : ''); tr.append(teamCell(teamName(i), i), txt('td', sg(g), 'num ' + cls(g)), txt('td', f0(q.real), 'num'), txt('td', f0(q.kept), 'num'), txt('td', rec(q.recReal)), txt('td', rec(q.recKeep)), txt('td', rec(q.recAll)), txt('td', f0(q.d.week), 'num'), txt('td', f0(q.n.week), 'num'), txt('td', q.still + '/' + q.drafted.length, 'num')); tbody.append(tr); });
      table.addEventListener('click', e => { const tr = e.target.closest('tbody tr[data-team]'); if (tr) setParams({ dteam: Number(tr.dataset.team) }); });
      wrap($('#dr-league'), table);
    }

    // ---- steals and busts: where he was picked against where he ranks in points among everyone drafted
    {
      const all = Object.entries(M.picks).map(([id, [ov, , team]]) => ({ id: +id, ov, team, s: pl(id).s })).sort((a, b) => b.s - a.s); all.forEach((p, i) => { p.rk = i + 1; p.up = p.ov - p.rk; });
      const half = (title, rs) => { const d = txt('div'); d.append(txt('h3', title)); const { table, tbody } = makeTable([['player', 'Player'], ['by', 'Drafted by'], ['ov', 'Pick', 'num'], ['rk', 'Points rank', 'num'], ['s', 'Season', 'num']]); rs.forEach(p => { const tr = row(p.id); if (p.team === my) tr.className = 'me'; tr.append(cell(p.id), teamCell(teamName(p.team), p.team), txt('td', String(p.ov), 'num'), txt('td', String(p.rk), 'num ' + cls(p.up)), txt('td', f0(p.s), 'num')); tbody.append(tr); }); clickable(table); wrap(d, table); return d; };
      const o = all.slice().sort((a, b) => b.up - a.up), hc = txt('div', null, 'fx-hc'); hc.append(half('Biggest steals', o.slice(0, 8)), half('Biggest letdowns', o.slice(-8).reverse())); $('#dr-steals').append(hc);
    }
  };
}
