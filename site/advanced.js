// Advanced stats tab and the season trend chart (with team overlays and Expand).
// app.js passes in its shared helpers so there is one copy of each.
const d3 = window.d3;
const { default: drawOwnership } = await import('./ownership.js' + new URL(import.meta.url).search);
export default function (env) {
const { rows, meta, MY, P, setParams, txt, makeTable, teamCell, teamName, ftCol, dayLbl, bestLineup, effDay, derived } = env;
const $ = s => document.querySelector(s);
const ok = (id) => rows(id).length > 0, failed = () => false, failBox = () => {};
// teams overlaid on the points-per-week chart (param "cmp", comma-separated ids)
function cmpIds(main) { const seen = new Set(); return String(P().cmp || '').split(',').map(Number).filter(n => n && n !== main && !seen.has(n) && seen.add(n)); }

// ---------- ADVANCED STATS ----------
// League-wide season charts on their own tab. Finished weeks only (the live week is left out until it ends).
function drawAdvanced() {
  const host = $('#adv'); if (!host) return;
  host.replaceChildren();
  if (failed('matchups') || failed('teams')) { failBox(host); return; }
  if (!ok('matchups') || !ok('teams') || !ok('meta')) return;
  const m = meta(), cur = m.week, my = MY();
  const tm = rows('teams');
  const mu = rows('matchups').filter(r => r.week >= 1 && r.week < cur && r.pts != null);
  const weeks = [...new Set(mu.map(r => r.week))].sort((a, b) => a - b);
  if (!weeks.length) { host.append(txt('p', 'No finished weeks yet.', 'fx-note')); return; }
  const f0 = d3.format(','), f1 = d3.format('.1f'), f2 = d3.format('.2f');
  const sgn = (v, f) => (v > 0 ? '+' : v < 0 ? '−' : '±') + (f || f0)(Math.abs(f ? v : Math.round(v)));
  const opps = tm.length - 1;
  const T = tm.map(t => {
    const g = mu.filter(r => r.team_id === t.team_id).sort((a, b) => a.week - b.week);
    let w = 0, l = 0, apw = 0, apl = 0;
    g.forEach(r => {
      if (r.pts > r.opp_pts) w++; else if (r.pts < r.opp_pts) l++;
      const wk = mu.filter(x => x.week === r.week && x.team_id !== t.team_id);
      apw += wk.filter(x => x.pts < r.pts).length; apl += wk.filter(x => x.pts > r.pts).length;
    });
    return { id: t.team_id, name: t.team, abbr: t.abbrev || t.team, mgr: t.manager, n: g.length, w, l, apw, apl,
      xw: apw / opps, pf: d3.mean(g, r => r.pts), pa: d3.mean(g, r => r.opp_pts), sd: d3.deviation(g, r => r.pts) || 0,
      margin: d3.mean(g, r => r.pts - r.opp_pts), g };
  });
  const byId = new Map(T.map(d => [d.id, d]));
  const lgPF = d3.mean(T, d => d.pf);
  const cap = (sel) => sel.attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--fs-caption)');
  const corr = (xs, ys) => { const a = d3.mean(xs), b = d3.mean(ys); let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { const dx = x - a, dy = ys[i] - b; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }); return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0; };
  const fit = (xs, ys) => { const a = d3.mean(xs), b = d3.mean(ys); const den = d3.sum(xs, x => (x - a) ** 2); const s = den ? d3.sum(xs, (x, i) => (x - a) * (ys[i] - b)) / den : 0; return { s, b: b - s * a }; };
  const rWord = (r) => { const a = Math.abs(r); return (a >= 0.7 ? 'strong' : a >= 0.4 ? 'moderate' : a >= 0.2 ? 'weak' : 'almost no') + (a >= 0.2 ? (r > 0 ? ' positive' : ' negative') : '') + ' link'; };
  const recStr = (d) => d.w + '–' + d.l;

  // tooltip helper: first line muted (matches the rest of the dashboard)
  const mkTip = (box) => {
    const tip = txt('div', null, 'fx-tip'); box.append(tip);
    return {
      show(ev, lines) {
        tip.replaceChildren(...lines.map((l, i) => txt('div', l, i === 0 ? 'd' : '')));
        const [px, py] = d3.pointer(ev, box); tip.style.opacity = 1;
        tip.style.left = Math.max(0, Math.min(px + 14, box.clientWidth - tip.offsetWidth - 4)) + 'px';
        tip.style.top = Math.max(0, py - tip.offsetHeight - 10) + 'px';
      },
      hide() { tip.style.opacity = 0; }
    };
  };
  const card = (parent, title, note, src, wide) => {
    const c = txt('div', null, 'fx-card' + (wide ? ' fx-adv-wide' : ''));
    c.append(txt('h3', title, 'fx-ct'));
    if (note) c.append(txt('p', note, 'fx-note'));
    parent.append(c);
    const box = txt('div', null, 'fx-chart'); box.dataset.source = src; c.append(box);
    return { c, box };
  };
  const legend = (c, items) => {
    const leg = txt('div', null, 'fx-legend');
    items.forEach(([css, label]) => { const s = txt('span'); const i = document.createElement('i'); i.style.cssText = css; s.append(i, label); leg.append(s); });
    c.insertBefore(leg, c.querySelector('.fx-chart'));
  };

  // ---- headline tiles
  const games = mu.filter(r => r.home);
  const allScores = mu.slice();
  const hiW = allScores.reduce((a, b) => b.pts > a.pts ? b : a), loW = allScores.reduce((a, b) => b.pts < a.pts ? b : a);
  const close = games.reduce((a, b) => Math.abs(b.pts - b.opp_pts) < Math.abs(a.pts - a.opp_pts) ? b : a);
  const blow = games.reduce((a, b) => Math.abs(b.pts - b.opp_pts) > Math.abs(a.pts - a.opp_pts) ? b : a);
  const toughest = T.slice().sort((a, b) => b.pa - a.pa)[0];
  const luckiest = T.slice().sort((a, b) => (b.w - b.xw) - (a.w - a.xw))[0];
  const tiles = txt('div', null, 'fx-tr-tiles fx-adv-wide'); tiles.dataset.source = 'matchups';
  const tileT = (label, val, sub, title) => { const d = txt('div', null, 'fx-tr-tile'); if (title) d.title = title; d.append(txt('span', label, 'l'), txt('b', val), txt('span', sub || '', 'd')); tiles.append(d); };
  tileT('League avg / week', f0(Math.round(lgPF)), weeks.length + ' finished week' + (weeks.length === 1 ? '' : 's'));
  tileT('Highest week', f0(hiW.pts), byId.get(hiW.team_id).abbr + ' · week ' + hiW.week);
  tileT('Lowest week', f0(loW.pts), byId.get(loW.team_id).abbr + ' · week ' + loW.week, 'Week 1 was only six days long, so it runs low');
  tileT('Closest game', f0(Math.abs(close.pts - close.opp_pts)) + ' pts', byId.get(close.team_id).abbr + ' vs ' + byId.get(close.opp_id).abbr + ' · wk ' + close.week);
  tileT('Biggest blowout', f0(Math.abs(blow.pts - blow.opp_pts)) + ' pts', byId.get(blow.team_id).abbr + ' vs ' + byId.get(blow.opp_id).abbr + ' · wk ' + blow.week);
  tileT('Toughest schedule', toughest.abbr, f0(Math.round(toughest.pa)) + ' against / week');
  tileT('Luckiest record', luckiest.abbr, sgn(luckiest.w - luckiest.xw, f1) + ' wins vs all-play');
  host.append(tiles);

  // ---- generic scatter
  const scatter = (box, pts, o) => {
    const W = Math.max(280, box.clientWidth || 400), H = o.H || 300, mg = { t: 18, r: 24, b: 44, l: 56 };
    const ext = (a, f) => { const lo = d3.min(a), hi = d3.max(a), d = (hi - lo) || Math.abs(hi) || 1; return [lo - d * f, hi + d * f]; };
    let xd = ext(pts.map(p => p.x), 0.14), yd = ext(pts.map(p => p.y), 0.16);
    if (o.diag) { const lo = Math.min(xd[0], yd[0]), hi = Math.max(xd[1], yd[1]); xd = [lo, hi]; yd = [lo, hi]; }
    if (o.yMin != null) yd[0] = Math.min(yd[0], o.yMin);
    const x = d3.scaleLinear(xd, [mg.l, W - mg.r]).nice(5), y = d3.scaleLinear(yd, [H - mg.b, mg.t]).nice(5);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria || '');
    const xt = x.ticks(5), yt = y.ticks(5);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', d => y(d)).attr('y2', d => y(d)).attr('stroke', 'var(--chart-grid)');
    svg.append('g').selectAll('line').data(xt).join('line').attr('y1', mg.t).attr('y2', H - mg.b).attr('x1', d => x(d)).attr('x2', d => x(d)).attr('stroke', 'var(--chart-grid)').attr('opacity', 0.6);
    cap(svg.append('g').selectAll('text').data(yt).join('text').attr('x', mg.l - 8).attr('y', d => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.yfmt || f0));
    cap(svg.append('g').selectAll('text').data(xt).join('text').attr('x', d => x(d)).attr('y', H - mg.b + 16).attr('text-anchor', 'middle').text(o.xfmt || f0));
    cap(svg.append('text').attr('x', (mg.l + W - mg.r) / 2).attr('y', H - 6).attr('text-anchor', 'middle').text(o.xl));
    cap(svg.append('text').attr('transform', `translate(14,${(mg.t + H - mg.b) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(o.yl));
    const dashed = (sel) => sel.attr('stroke', 'var(--color-fg-muted)').attr('stroke-width', 1.25).attr('stroke-dasharray', '4 4');
    if (o.refX != null) dashed(svg.append('line').attr('x1', x(o.refX)).attr('x2', x(o.refX)).attr('y1', mg.t).attr('y2', H - mg.b));
    if (o.refY != null) dashed(svg.append('line').attr('y1', y(o.refY)).attr('y2', y(o.refY)).attr('x1', mg.l).attr('x2', W - mg.r));
    if (o.diag) {
      const [lo, hi] = x.domain();
      dashed(svg.append('line').attr('x1', x(lo)).attr('y1', y(lo)).attr('x2', x(hi)).attr('y2', y(hi)));
      if (o.diagLabel) cap(svg.append('text').attr('x', x(hi) - 4).attr('y', y(hi) + 14).attr('text-anchor', 'end').text(o.diagLabel));
    }
    if (o.fitLine) {
      const { s, b } = fit(pts.map(p => p.x), pts.map(p => p.y)); const [lo, hi] = x.domain();
      svg.append('line').attr('x1', x(lo)).attr('y1', y(s * lo + b)).attr('x2', x(hi)).attr('y2', y(s * hi + b)).attr('stroke', 'var(--color-fg-muted)').attr('stroke-width', 2).attr('opacity', 0.55);
    }
    if (o.quads) {
      const q = (W < 480 && o.quadsShort) || o.quads, pad = 6;
      cap(svg.append('text').attr('x', W - mg.r - pad).attr('y', mg.t + 12).attr('text-anchor', 'end').text(q[0]));
      cap(svg.append('text').attr('x', mg.l + pad).attr('y', mg.t + 12).text(q[1]));
      cap(svg.append('text').attr('x', mg.l + pad).attr('y', H - mg.b - pad).text(q[2]));
      cap(svg.append('text').attr('x', W - mg.r - pad).attr('y', H - mg.b - pad).attr('text-anchor', 'end').text(q[3]));
    }
    const ord = pts.slice().sort((a, b) => (a.id === my) - (b.id === my));
    svg.append('g').selectAll('circle').data(ord).join('circle').attr('cx', p => x(p.x)).attr('cy', p => y(p.y)).attr('r', p => p.id === my ? 8 : 6.5)
      .attr('fill', p => ftCol(p.id)).attr('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    // place labels right of the dot (left near the edge), nudging down/up to avoid overlaps
    const placed = [];
    const lab = ord.map(p => {
      const px = x(p.x), py = y(p.y), left = px > W - mg.r - 50, w = 7 * String(p.label).length + 4;
      const tries = [[0, left], [13, left], [-13, left], [0, !left], [13, !left], [-13, !left], [26, left], [-26, left]];
      let best = tries[0];
      for (const t of tries) {
        const lx = t[1] ? px - 11 - w : px + 11, ly = py + t[0];
        const hit = placed.some(b => lx < b.x + b.w && lx + w > b.x && Math.abs(ly - b.y) < 12) || ord.some(q => q !== p && Math.abs(x(q.x) - (lx + w / 2)) < w / 2 + 4 && Math.abs(y(q.y) - ly) < 8);
        if (!hit) { best = t; break; }
      }
      const lx = best[1] ? px - 11 - w : px + 11, ly = py + best[0];
      placed.push({ x: lx, y: ly, w });
      return { p, x: best[1] ? px - 11 : px + 11, y: ly, anchor: best[1] ? 'end' : 'start' };
    });
    svg.append('g').selectAll('text').data(lab).join('text')
      .attr('x', l => l.x).attr('y', l => l.y).attr('dy', '0.32em')
      .attr('text-anchor', l => l.anchor)
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', l => l.p.id === my ? 700 : 500).text(l => l.p.label);
    const tip = mkTip(box);
    svg.append('g').selectAll('circle').data(ord).join('circle').attr('cx', p => x(p.x)).attr('cy', p => y(p.y)).attr('r', 16).attr('fill', 'transparent')
      .on('mousemove', (ev, p) => tip.show(ev, p.tip)).on('mouseleave', () => tip.hide());
    return svg;
  };

  const SEC = {};
  [['outlook', 'Playoff outlook'], ['moves', 'Players & moves'], ['records', 'Records & luck'], ['weekly', 'Weekly scoring'], ['rosters', 'Rosters, lineups & moves'], ['players', 'Players']].forEach(([k, t]) => {
    const s = txt('section', null, 'fx-adv-sec'); s.append(txt('h2', t, 'fx-adv-h')); const g = txt('div', null, 'fx-adv-grid'); s.append(g); host.append(s); SEC[k] = g;
  });

  // 1. PF vs PA
  {
    const { c, box } = card(SEC.records, 'Points for vs points against', 'Each dot is a team, per finished week. Right = scores more; up = has faced higher-scoring opponents (a tougher schedule). Dashed lines are the league average.', 'matchups');
    const pts = T.map(d => ({ id: d.id, x: d.pf, y: d.pa, label: d.abbr, tip: [d.name + ' · ' + recStr(d), 'For: ' + f0(Math.round(d.pf)) + ' / week', 'Against: ' + f0(Math.round(d.pa)) + ' / week', 'Diff: ' + sgn(d.pf - d.pa) + ' / week'] }));
    scatter(box, pts, { xl: 'Points for per week', yl: 'Points against per week', refX: lgPF, refY: lgPF, aria: 'Scatter of points for vs points against',
      quads: ['Good team, tough schedule', 'Weak team, tough schedule', 'Weak team, easy schedule', 'Good team, easy schedule'], quadsShort: ['Good, tough sched.', 'Weak, tough sched.', 'Weak, easy sched.', 'Good, easy sched.'] });
  }

  // 2. Luck: actual wins vs all-play expected wins
  {
    const { c, box } = card(SEC.records, 'Luck: actual wins vs expected wins', 'Expected wins = how often a team\'s weekly score would have beaten every other team that week (all-play), turned into wins. Teams above zero have won more than their scores deserve.', 'matchups');
    legend(c, [['width:10px;height:10px;border-radius:50%;background:var(--color-fg-muted)', 'Expected wins'], [`width:10px;height:10px;border-radius:50%;background:${ftCol(my)}`, 'Actual wins (team color)']]);
    const list = T.slice().sort((a, b) => (b.w - b.xw) - (a.w - a.xw));
    const W = Math.max(300, box.clientWidth || 400), rowH = 28, mg = { t: 10, r: 52, b: 30, l: 120 }, H = mg.t + mg.b + rowH * list.length;
    const x = d3.scaleLinear([0, d3.max(T, d => Math.max(d.n, d.w))], [mg.l, W - mg.r]).nice();
    const y = d3.scaleBand(list.map(d => d.id), [mg.t, H - mg.b]).padding(0.3);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Actual vs expected wins');
    svg.append('g').selectAll('line').data(x.ticks(5)).join('line').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
    cap(svg.append('g').selectAll('text').data(x.ticks(5)).join('text').attr('x', d => x(d)).attr('y', H - 10).attr('text-anchor', 'middle').text(d3.format('d')));
    const cy = d => y(d.id) + y.bandwidth() / 2;
    svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', cy).attr('dy', '0.32em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', d => d.id === my ? 700 : 400).text(d => d.abbr + ' ' + recStr(d));
    svg.append('g').selectAll('line').data(list).join('line').attr('x1', d => x(d.xw)).attr('x2', d => x(d.w)).attr('y1', cy).attr('y2', cy).attr('stroke', d => ftCol(d.id)).attr('stroke-width', 3).attr('opacity', 0.45);
    svg.append('g').selectAll('circle').data(list).join('circle').attr('cx', d => x(d.xw)).attr('cy', cy).attr('r', 6).attr('fill', 'var(--color-fg-muted)').attr('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    svg.append('g').selectAll('circle').data(list).join('circle').attr('cx', d => x(d.w)).attr('cy', cy).attr('r', 7).attr('fill', d => ftCol(d.id)).attr('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    svg.append('g').selectAll('text').data(list).join('text').attr('x', W - mg.r + 8).attr('y', cy).attr('dy', '0.32em')
      .attr('class', d => (d.w - d.xw) >= 0.05 ? 'up' : (d.w - d.xw) <= -0.05 ? 'down' : '').attr('fill', d => (d.w - d.xw) >= 0.05 ? 'var(--color-ok)' : (d.w - d.xw) <= -0.05 ? 'var(--color-bad)' : 'var(--color-fg-muted)')
      .style('font-size', 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums').text(d => sgn(d.w - d.xw, f1));
    const tip = mkTip(box);
    svg.append('g').selectAll('rect').data(list).join('rect').attr('x', 0).attr('width', W).attr('y', d => y(d.id) - 4).attr('height', y.bandwidth() + 8).attr('fill', 'transparent')
      .on('mousemove', (ev, d) => tip.show(ev, [d.name, 'Record ' + recStr(d) + ' · expected ' + f1(d.xw) + ' wins', 'All-play ' + d.apw + '–' + d.apl + ' (' + Math.round(100 * d.apw / Math.max(1, d.apw + d.apl)) + '%)', 'Luck ' + sgn(d.w - d.xw, f1) + ' wins']))
      .on('mouseleave', () => tip.hide());
  }

  // 3. What wins? PF→wins and PA→wins
  {
    const { c, box } = card(SEC.records, 'What wins in this league?', 'Each dot is a team. The line is the best fit; r runs from −1 to +1 and measures how tightly the two move together.', 'matchups', true);
    box.classList.add('fx-adv-pair');
    const mk = (key, label, xl) => {
      const sub = txt('div', null, 'fx-adv-sub'); box.append(sub);
      const xs = T.map(d => d[key]), ys = T.map(d => d.w), r = corr(xs, ys);
      sub.append(txt('div', label + ' · r = ' + f2(r) + ' (' + rWord(r) + ')', 'fx-adv-subh'));
      const inner = txt('div', null, 'fx-chart'); sub.append(inner);
      scatter(inner, T.map(d => ({ id: d.id, x: d[key], y: d.w, label: d.abbr, tip: [d.name, xl + ': ' + f0(Math.round(d[key])), 'Wins: ' + d.w + ' of ' + d.n] })),
        { xl, yl: 'Wins', yfmt: d3.format('d'), fitLine: true, H: 260, yMin: 0, aria: label });
    };
    mk('pf', 'Points scored vs wins', 'Points for per week');
    mk('pa', 'Points allowed vs wins', 'Points against per week');
  }

  // 4. Weekly heatmap (rank within the week)
  {
    const { c, box } = card(SEC.weekly, 'Week-by-week scoreboard', 'Every team\'s score each finished week. Darker = ranked higher that week (1st is darkest). W/L is the matchup result.', 'matchups', true);
    const list = T.slice().sort((a, b) => b.pf - a.pf);
    const W = Math.max(320, box.clientWidth || 600), mg = { t: 26, r: 8, b: 8, l: 120 }, rowH = 30;
    const H = mg.t + mg.b + rowH * list.length;
    const x = d3.scaleBand(weeks, [mg.l, W - mg.r]).padding(0.06), y = d3.scaleBand(list.map(d => d.id), [mg.t, H - mg.b]).padding(0.08);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Weekly scores heatmap');
    cap(svg.append('g').selectAll('text').data(weeks).join('text').attr('x', w => x(w) + x.bandwidth() / 2).attr('y', 16).attr('text-anchor', 'middle').text(w => (x.bandwidth() > 70 ? 'Week ' : 'Wk ') + w));
    svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', d => d.id === my ? 700 : 400).text(d => d.abbr);
    const cells = [];
    list.forEach(d => d.g.forEach(r => { const wk = mu.filter(z => z.week === r.week); cells.push({ d, r, rank: 1 + wk.filter(z => z.pts > r.pts).length, n: wk.length, avg: d3.mean(wk, z => z.pts) }); }));
    const op = (c) => 0.95 - (c.rank - 1) / Math.max(1, c.n - 1) * 0.85;
    const base = '#3b6fd8';
    svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', c => x(c.r.week)).attr('y', c => y(c.d.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 4)
      .attr('fill', base).attr('fill-opacity', op).attr('stroke', c => c.d.id === my ? 'var(--color-fg)' : 'none').attr('stroke-width', 1.5);
    svg.append('g').selectAll('text').data(cells).join('text').attr('x', c => x(c.r.week) + x.bandwidth() / 2).attr('y', c => y(c.d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'middle')
      .attr('fill', c => op(c) > 0.55 ? '#fff' : 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums')
      .text(c => f0(c.r.pts) + (x.bandwidth() > 64 ? ' ' + (c.r.pts > c.r.opp_pts ? 'W' : c.r.pts < c.r.opp_pts ? 'L' : 'T') : ''));
    const tip = mkTip(box);
    svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', c => x(c.r.week)).attr('y', c => y(c.d.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('fill', 'transparent')
      .on('mousemove', (ev, c) => tip.show(ev, ['Week ' + c.r.week + ' · ' + c.d.name, f0(c.r.pts) + '–' + f0(c.r.opp_pts) + ' vs ' + byId.get(c.r.opp_id).abbr + ' · ' + (c.r.pts > c.r.opp_pts ? 'Won' : c.r.pts < c.r.opp_pts ? 'Lost' : 'Tied'), '#' + c.rank + ' of ' + c.n + ' · ' + sgn(c.r.pts - c.avg) + ' vs league avg']))
      .on('mouseleave', () => tip.hide());
  }

  // 5. Consistency strip
  {
    const { c, box } = card(SEC.weekly, 'Consistency: every weekly score', 'Grey dots are each finished week; the colored bar is the team\'s average. The ± number is the typical swing (standard deviation) — smaller means steadier.', 'matchups');
    const list = T.slice().sort((a, b) => b.pf - a.pf);
    const W = Math.max(300, box.clientWidth || 400), rowH = 28, mg = { t: 10, r: 56, b: 30, l: 70 }, H = mg.t + mg.b + rowH * list.length;
    const all = mu.map(r => r.pts);
    const x = d3.scaleLinear([d3.min(all) * 0.95, d3.max(all) * 1.03], [mg.l, W - mg.r]).nice(4);
    const y = d3.scaleBand(list.map(d => d.id), [mg.t, H - mg.b]).padding(0.3);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Weekly score spread by team');
    svg.append('g').selectAll('line').data(x.ticks(4)).join('line').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
    cap(svg.append('g').selectAll('text').data(x.ticks(4)).join('text').attr('x', d => x(d)).attr('y', H - 10).attr('text-anchor', 'middle').text(f0));
    svg.append('line').attr('x1', x(lgPF)).attr('x2', x(lgPF)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--color-fg-muted)').attr('stroke-dasharray', '4 4');
    const cy = d => y(d.id) + y.bandwidth() / 2;
    svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', cy).attr('dy', '0.32em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', d => d.id === my ? 700 : 400).text(d => d.abbr);
    svg.append('g').selectAll('line').data(list).join('line').attr('x1', d => x(d3.min(d.g, r => r.pts))).attr('x2', d => x(d3.max(d.g, r => r.pts))).attr('y1', cy).attr('y2', cy).attr('stroke', 'var(--chart-grid)').attr('stroke-width', 2);
    const dots = []; list.forEach(d => d.g.forEach(r => dots.push({ d, r })));
    const tip = mkTip(box);
    svg.append('g').selectAll('circle').data(dots).join('circle').attr('cx', o => x(o.r.pts)).attr('cy', o => cy(o.d)).attr('r', 5).attr('fill', 'var(--color-fg-muted)').attr('fill-opacity', 0.55).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5);
    svg.append('g').selectAll('rect').data(list).join('rect').attr('x', d => x(d.pf) - 2).attr('width', 4).attr('y', d => y(d.id) - 3).attr('height', y.bandwidth() + 6).attr('rx', 2).attr('fill', d => ftCol(d.id));
    svg.append('g').selectAll('text').data(list).join('text').attr('x', W - mg.r + 8).attr('y', cy).attr('dy', '0.32em').attr('fill', 'var(--color-fg-muted)')
      .style('font-size', 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums').text(d => '± ' + f0(Math.round(d.sd)));
    svg.append('g').selectAll('circle').data(dots).join('circle').attr('cx', o => x(o.r.pts)).attr('cy', o => cy(o.d)).attr('r', 11).attr('fill', 'transparent')
      .on('mousemove', (ev, o) => tip.show(ev, [o.d.name + ' · week ' + o.r.week, f0(o.r.pts) + ' pts (' + sgn(o.r.pts - o.d.pf) + ' vs own avg)', 'vs ' + byId.get(o.r.opp_id).abbr + ': ' + (o.r.pts > o.r.opp_pts ? 'W' : 'L') + ' ' + f0(o.r.pts) + '–' + f0(o.r.opp_pts)]))
      .on('mouseleave', () => tip.hide());
  }

  // 6. Average margin (diverging)
  {
    const { c, box } = card(SEC.weekly, 'Average margin per week', 'How much each team wins or loses by on average. Big positive = dominating; big negative = getting blown out.', 'matchups');
    const list = T.slice().sort((a, b) => b.margin - a.margin);
    const W = Math.max(300, box.clientWidth || 400), rowH = 28, mg = { t: 10, r: 16, b: 30, l: 70 }, H = mg.t + mg.b + rowH * list.length;
    const mx = d3.max(list, d => Math.abs(d.margin)) * 1.25 || 1;
    const x = d3.scaleLinear([-mx, mx], [mg.l, W - mg.r]).nice(4), y = d3.scaleBand(list.map(d => d.id), [mg.t, H - mg.b]).padding(0.25);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Average margin per week');
    svg.append('g').selectAll('line').data(x.ticks(4)).join('line').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
    cap(svg.append('g').selectAll('text').data(x.ticks(4)).join('text').attr('x', d => x(d)).attr('y', H - 10).attr('text-anchor', 'middle').text(d => (d > 0 ? '+' : d < 0 ? '−' : '') + f0(Math.abs(d))));
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--color-fg-muted)');
    svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', d => d.id === my ? 700 : 400).text(d => d.abbr);
    svg.append('g').selectAll('rect').data(list).join('rect').attr('x', d => Math.min(x(0), x(d.margin))).attr('width', d => Math.max(1, Math.abs(x(d.margin) - x(0)))).attr('y', d => y(d.id)).attr('height', y.bandwidth()).attr('rx', 4)
      .attr('fill', d => d.margin >= 0 ? 'var(--color-ok)' : 'var(--color-bad)').attr('fill-opacity', 0.8);
    svg.append('g').selectAll('text.v').data(list).join('text').attr('x', d => d.margin >= 0 ? x(d.margin) + 6 : x(d.margin) - 6).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em')
      .attr('text-anchor', d => d.margin >= 0 ? 'start' : 'end').attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums').text(d => sgn(d.margin));
    const tip = mkTip(box);
    svg.append('g').selectAll('rect.h').data(list).join('rect').attr('x', 0).attr('width', W).attr('y', d => y(d.id) - 3).attr('height', y.bandwidth() + 6).attr('fill', 'transparent')
      .on('mousemove', (ev, d) => tip.show(ev, [d.name + ' · ' + recStr(d), 'Avg margin ' + sgn(d.margin) + ' / week', 'Best: ' + sgn(d3.max(d.g, r => r.pts - r.opp_pts)) + ' · worst: ' + sgn(d3.min(d.g, r => r.pts - r.opp_pts))]))
      .on('mouseleave', () => tip.hide());
  }

  // 7. Season race (cumulative points, by day)
  if (ok('daily')) {
    const { c, box } = card(SEC.weekly, 'Season race: total points', 'Running total of fantasy points scored, day by day, including this week so far. Your team and the leader are highlighted; hover for everyone.', 'daily', true);
    const last = m.today_day - 1;
    const days = d3.range(1, last + 1);
    const dl = rows('daily').filter(r => r.day <= last);
    const byT = d3.group(dl, r => r.team_id);
    const series = T.map(d => { let s = 0; const pts = days.map(dd => { const r = (byT.get(d.id) || []).find(z => z.day === dd); s += r ? r.points : 0; return { day: dd, v: s }; }); return { d, pts, end: s }; });
    const leader = series.slice().sort((a, b) => b.end - a.end)[0];
    legend(c, [[`background:${ftCol(my)};height:3px;width:16px;border-radius:2px`, byId.get(my).name], ...(leader.d.id !== my ? [[`background:${ftCol(leader.d.id)};height:3px;width:16px;border-radius:2px`, leader.d.name + ' (leader)']] : []), ['background:var(--color-fg-muted);height:2px;width:16px;opacity:.5', 'Everyone else']]);
    const W = Math.max(320, box.clientWidth || 600), H = 300, mg = { t: 16, r: 70, b: 30, l: 56 };
    const x = d3.scaleLinear([1, last], [mg.l, W - mg.r]), y = d3.scaleLinear([0, d3.max(series, s => s.end) * 1.05], [H - mg.b, mg.t]).nice(5);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Cumulative points by day');
    svg.append('g').selectAll('line').data(y.ticks(5)).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', d => y(d)).attr('y2', d => y(d)).attr('stroke', 'var(--chart-grid)');
    cap(svg.append('g').selectAll('text').data(y.ticks(5)).join('text').attr('x', mg.l - 8).attr('y', d => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(d3.format('~s')));
    const wkStarts = [1].concat(d3.range(2, cur + 1).map(w => 7 * w - 7)).filter(d => d <= last);
    svg.append('g').selectAll('line').data(wkStarts.slice(1)).join('line').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)').attr('opacity', 0.7);
    cap(svg.append('g').selectAll('text').data(wkStarts).join('text').attr('x', (d, i) => x((d + (wkStarts[i + 1] || last + 1)) / 2)).attr('y', H - 10).attr('text-anchor', 'middle').text((d, i) => 'Wk ' + (i + 1)));
    const line = d3.line().x(p => x(p.day)).y(p => y(p.v));
    const hl = (s) => s.d.id === my || s.d.id === leader.d.id;
    svg.append('g').selectAll('path').data(series.filter(s => !hl(s))).join('path').attr('d', s => line(s.pts)).attr('fill', 'none').attr('stroke', 'var(--color-fg-muted)').attr('stroke-width', 1.5).attr('opacity', 0.35);
    svg.append('g').selectAll('path').data(series.filter(hl)).join('path').attr('d', s => line(s.pts)).attr('fill', 'none').attr('stroke', s => ftCol(s.d.id)).attr('stroke-width', s => s.d.id === my ? 3 : 2.5);
    const ends = series.filter(hl).map(s => ({ s, y: y(s.end) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    const endY = new Map(ends.map(e => [e.s, e.y]));
    svg.append('g').selectAll('text').data(series.filter(hl)).join('text').attr('x', W - mg.r + 6).attr('y', s => endY.get(s)).attr('dy', '0.32em')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-weight', 600).text(s => s.d.abbr + ' ' + d3.format('.3~s')(s.end));
    const guide = svg.append('line').attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--color-fg-muted)').attr('opacity', 0);
    const tip = mkTip(box);
    svg.append('rect').attr('x', mg.l).attr('width', W - mg.l - mg.r).attr('y', mg.t).attr('height', H - mg.t - mg.b).attr('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [px] = d3.pointer(ev); const dd = Math.max(1, Math.min(last, Math.round(x.invert(px))));
        guide.attr('x1', x(dd)).attr('x2', x(dd)).attr('opacity', 0.6);
        const ranked = series.map(s => ({ s, v: s.pts[dd - 1].v })).sort((a, b) => b.v - a.v);
        tip.show(ev, [dayLbl(dd), ...ranked.map((o, i) => (i + 1) + '. ' + o.s.d.abbr + '  ' + f0(o.v) + (o.s.d.id === my ? '  ◀' : ''))]);
      }).on('mouseleave', () => { tip.hide(); guide.attr('opacity', 0); });
  }

  // 8. Actual vs full-strength projection (health / execution)
  if (ok('daily')) {
    const { c, box } = card(SEC.rosters, 'Actual vs full-strength projection', 'Points per day vs what each full roster should have scored if everyone were healthy (ESPN projections, best legal lineup). Below the dashed line = injuries, DNPs and cold nights cost you. Projections run high for everyone.', 'daily');
    const last = m.today_day - 1;
    const dl = rows('daily').filter(r => r.day <= last && r.proj_full != null && r.proj_full > 0);
    const pts = T.map(d => { const rs = dl.filter(r => r.team_id === d.id); const a = d3.mean(rs, r => r.points), p = d3.mean(rs, r => r.proj_full); return { id: d.id, x: p, y: a, label: d.abbr, tip: [d.name, 'Actual: ' + f1(a) + ' / day', 'Full strength: ' + f1(p) + ' / day', Math.round(100 * a / p) + '% of projection'] }; }).filter(p => p.x && p.y);
    const r = corr(pts.map(p => p.x), pts.map(p => p.y));
    c.insertBefore(txt('div', 'r = ' + f2(r) + ' (' + rWord(r) + ' between roster strength and actual scoring)', 'fx-adv-subh'), box);
    scatter(box, pts, { xl: 'Full-strength projection per day', yl: 'Actual points per day', diag: true, diagLabel: 'scored = projection', fitLine: false, aria: 'Actual vs projected scoring' });
  }

  // ================= MORE ADVANCED STATS =================
  const am = rows('matchups');
  const reg = m.regular_weeks || 19, poN = m.playoff_teams || 4;
  const adj = (r, k) => (r.week === 1 ? r[k || 'pts'] * 7 / 6 : r[k || 'pts']); // week 1 was 6 days
  const tmean = new Map(T.map(d => [d.id, d3.mean(d.g, r => adj(r))]));
  const lgM = d3.mean([...tmean.values()]);
  const pct = (p) => (p >= 0.995 && p < 1 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : Math.round(p * 100) + '%');
  const ord = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  const lbl = (sel) => sel.attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)');
  const base = '#3b6fd8';
  const cat = (i) => ['#3b6fd8', '#e9a23b', '#2a9d8f', '#d62e6b'][i];
  const short = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
  const weekOf = (day) => (day <= 6 ? 1 : Math.floor(day / 7) + 1);

  // horizontal bars, one row per item; items: {id, label, v | segs:[{v, fill, op}], vlabel, tip}
  const hbar = (box, list, o = {}) => {
    const W = Math.max(280, box.clientWidth || 400), narrow = W < 420, rowH = o.rowH || 28;
    const mg = { t: 8, r: o.r ?? 56, b: o.axis === false ? 6 : 28, l: narrow && o.lNarrow ? o.lNarrow : (o.l ?? 70) };
    const H = mg.t + mg.b + rowH * list.length;
    const tot = (d) => (d.segs ? d3.sum(d.segs, s => s.v) : d.v);
    const x = d3.scaleLinear([0, o.max ?? (d3.max(list, tot) || 1)], [mg.l, W - mg.r]); if (o.max == null) x.nice(4);
    const y = d3.scaleBand(d3.range(list.length), [mg.t, H - mg.b]).padding(0.25), cy = (i) => y(i) + y.bandwidth() / 2;
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria || '');
    const ticks = x.ticks(4);
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', v => x(v)).attr('x2', v => x(v)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
    if (o.axis !== false) cap(svg.append('g').selectAll('text').data(ticks).join('text').attr('x', v => x(v)).attr('y', H - 8).attr('text-anchor', 'middle').text(o.xfmt || f0));
    const maxCh = Math.floor((mg.l - 14) / 6.6);
    lbl(svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', (d, i) => cy(i)).attr('dy', '0.32em').attr('text-anchor', 'end'))
      .style('font-weight', d => (d.id === my ? 700 : 400)).text(d => short(d.label, maxCh));
    const segs = [];
    list.forEach((d, i) => { let acc = 0; const ss = d.segs || [{ v: d.v, fill: d.fill }]; ss.forEach((s, k) => { if (s.v > 0) segs.push({ i, x0: acc, x1: acc + s.v, fill: s.fill, op: s.op ?? 1, gap: k < ss.length - 1 && ss.slice(k + 1).some(z => z.v > 0) }); acc += s.v; }); });
    svg.append('g').selectAll('rect').data(segs).join('rect').attr('x', s => x(s.x0)).attr('width', s => Math.max(1, x(s.x1) - x(s.x0) - (s.gap ? 2 : 0)))
      .attr('y', s => y(s.i)).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', s => s.fill).attr('fill-opacity', s => s.op);
    svg.append('g').selectAll('text').data(list).join('text').attr('x', d => x(tot(d)) + 6).attr('y', (d, i) => cy(i)).attr('dy', '0.32em')
      .attr('fill', 'var(--color-fg)').style('font-size', 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums').text(d => (d.vlabel != null ? d.vlabel : f0(Math.round(tot(d)))));
    const tip = mkTip(box);
    svg.append('g').selectAll('rect.h').data(list).join('rect').attr('x', 0).attr('width', W).attr('y', (d, i) => y(i) - 3).attr('height', y.bandwidth() + 6).attr('fill', 'transparent')
      .on('mousemove', (ev, d) => tip.show(ev, d.tip)).on('mouseleave', () => tip.hide());
    return svg;
  };
  const swatch = (fill, op) => `width:10px;height:10px;border-radius:2px;background:${fill};opacity:${op ?? 1}`;

  // ---- O1. Playoff odds by seed (same season simulation as the Standings page, from analyze.mjs)
  const sim = new Map(derived().filter(t => t.seeds).map(t => [t.team_id, t]));
  if (cur <= reg && sim.size) {
    const { c, box } = card(SEC.outlook, 'Playoff odds by seed', 'Chance each team finishes in each playoff spot, from 10,000 simulations of the rest of the season. This week starts from the live score. Top ' + poN + ' make it; ties are broken on points for. Hover or tap a team for its exact odds at every seed.', 'derived');
    const res = T.map(d => ({ d, s: sim.get(d.id) })).filter(o => o.s).sort((a, b) => b.s.playoff - a.s.playoff || b.s.exp_wins - a.s.exp_wins);
    const shade = [1, 0.72, 0.5, 0.32, 0.2, 0.12];
    legend(c, d3.range(poN).map(k => [swatch(base, shade[k]), ord(k + 1) + ' seed']));
    hbar(box, res.map(({ d, s }) => ({ id: d.id, label: d.abbr + ' ' + recStr(d), segs: s.seeds.slice(0, poN).map((v, k) => ({ v: v * 100, fill: base, op: shade[k] })), vlabel: pct(s.playoff),
      tip: [d.name, 'Playoffs: ' + pct(s.playoff) + ' · title: ' + pct(s.title), s.seeds.slice(0, poN).map((v, k) => ord(k + 1) + ' ' + pct(v)).join(' · '), 'Projected record ' + f1(s.exp_wins) + '–' + f1(reg - s.exp_wins), 'Most likely finish: ' + ord(1 + s.seeds.indexOf(d3.max(s.seeds)))] })),
    { max: 100, xfmt: v => v + '%', l: 110, r: 46, aria: 'Playoff odds by team and seed' });
    const me = res.find(o => o.d.id === my);
    if (me) tileT('Your playoff odds', pct(me.s.playoff), 'proj. ' + f1(me.s.exp_wins) + '–' + f1(reg - me.s.exp_wins));
  }

  // ---- O2. Schedule: faced so far vs still to face
  {
    const fut = am.filter(r => r.week > cur && r.week <= reg);
    if (fut.length) {
      const { c, box } = card(SEC.outlook, 'Strength of schedule: so far vs the rest', 'Grey dot = average score of the opponents each team has actually faced. Colored dot = average scoring of the opponents still left (weeks ' + (cur + 1) + '–' + reg + '), based on what those teams have scored so far. Right = tougher. Week 1 is scaled to a 7-day week.', 'matchups');
      legend(c, [['width:10px;height:10px;border-radius:50%;background:var(--color-fg-muted)', 'Faced so far'], [`width:10px;height:10px;border-radius:50%;background:${ftCol(my)}`, 'Still to face (team color)']]);
      const list = T.map(d => { const left = fut.filter(r => r.team_id === d.id); return { d, past: d3.mean(d.g, r => adj(r, 'opp_pts')), next: d3.mean(left, r => tmean.get(r.opp_id)), left }; }).filter(o => o.next != null).sort((a, b) => b.next - a.next);
      const W = Math.max(300, box.clientWidth || 400), rowH = 28, mg = { t: 10, r: 52, b: 30, l: 70 }, H = mg.t + mg.b + rowH * list.length;
      const vals = list.flatMap(o => [o.past, o.next]);
      const x = d3.scaleLinear([d3.min(vals) - 20, d3.max(vals) + 20], [mg.l, W - mg.r]).nice(4), y = d3.scaleBand(list.map(o => o.d.id), [mg.t, H - mg.b]).padding(0.3);
      const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Schedule strength so far and remaining');
      svg.append('g').selectAll('line').data(x.ticks(4)).join('line').attr('x1', v => x(v)).attr('x2', v => x(v)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
      cap(svg.append('g').selectAll('text').data(x.ticks(4)).join('text').attr('x', v => x(v)).attr('y', H - 10).attr('text-anchor', 'middle').text(f0));
      svg.append('line').attr('x1', x(lgM)).attr('x2', x(lgM)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--color-fg-muted)').attr('stroke-dasharray', '4 4');
      const cy = o => y(o.d.id) + y.bandwidth() / 2;
      lbl(svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', cy).attr('dy', '0.32em').attr('text-anchor', 'end')).style('font-weight', o => o.d.id === my ? 700 : 400).text(o => o.d.abbr);
      svg.append('g').selectAll('line.c').data(list).join('line').attr('x1', o => x(o.past)).attr('x2', o => x(o.next)).attr('y1', cy).attr('y2', cy).attr('stroke', o => ftCol(o.d.id)).attr('stroke-width', 3).attr('opacity', 0.4);
      svg.append('g').selectAll('circle.p').data(list).join('circle').attr('cx', o => x(o.past)).attr('cy', cy).attr('r', 6).attr('fill', 'var(--color-fg-muted)').attr('stroke', 'var(--color-panel)').attr('stroke-width', 2);
      svg.append('g').selectAll('circle.n').data(list).join('circle').attr('cx', o => x(o.next)).attr('cy', cy).attr('r', 7).attr('fill', o => ftCol(o.d.id)).attr('stroke', 'var(--color-panel)').attr('stroke-width', 2);
      cap(svg.append('g').selectAll('text.v').data(list).join('text').attr('x', W - mg.r + 8).attr('y', cy).attr('dy', '0.32em').style('font-variant-numeric', 'tabular-nums')).text(o => sgn(o.next - lgM));
      const tip = mkTip(box);
      svg.append('g').selectAll('rect').data(list).join('rect').attr('x', 0).attr('width', W).attr('y', o => y(o.d.id) - 4).attr('height', y.bandwidth() + 8).attr('fill', 'transparent')
        .on('mousemove', (ev, o) => tip.show(ev, [o.d.name, 'Faced so far: ' + f0(Math.round(o.past)) + ' / week', 'Still to face: ' + f0(Math.round(o.next)) + ' / week (' + sgn(o.next - lgM) + ' vs league avg)', 'Next: ' + o.left.slice().sort((a, b) => a.week - b.week).slice(0, 3).map(r => 'wk ' + r.week + ' ' + byId.get(r.opp_id).abbr).join(', ')]))
        .on('mouseleave', () => tip.hide());
    }
  }

  // ---- O3. Playoff schedule (needs po_semi / po_final from the pull)
  if (ok('players') && rows('players').some(p => p.po_semi != null)) {
    const { c, box } = card(SEC.outlook, 'Playoff schedule: NBA games in the playoff weeks', 'Total NBA games for each team\'s top 10 players (by ESPN projection) in the semifinal (Mar 1–14) and final (Mar 15–28). More games = more chances to score. Based on current rosters.', 'players');
    legend(c, [[swatch(base, 1), 'Semifinal'], [swatch(base, 0.45), 'Final']]);
    const pl = rows('players');
    const list = T.map(d => { const top = pl.filter(p => p.team_id === d.id).sort((a, b) => (b.proj_avg || 0) - (a.proj_avg || 0)).slice(0, 10); return { d, top, s: d3.sum(top, p => p.po_semi || 0), f: d3.sum(top, p => p.po_final || 0) }; })
      .sort((a, b) => (b.s + b.f) - (a.s + a.f));
    hbar(box, list.map(o => ({ id: o.d.id, label: o.d.abbr, segs: [{ v: o.s, fill: base }, { v: o.f, fill: base, op: 0.45 }], vlabel: f0(o.s + o.f),
      tip: [o.d.name, 'Semifinal: ' + o.s + ' games · final: ' + o.f, 'Avg per player: ' + f1((o.s + o.f) / Math.max(1, o.top.length)), ...(o.d.id === my ? o.top.map(p => p.player + ': ' + p.po_semi + ' + ' + p.po_final) : [])] })),
    { aria: 'Playoff-week games by team' });
  }

  // ---- R1. Standings after each week (bump chart)
  if (weeks.length >= 2) {
    const { c, box } = card(SEC.records, 'Standings after each week', 'League position at the end of every finished week (wins, then points for). Dashed line = playoff cut. Hover a dot for the details.', 'matchups');
    const hist = weeks.map(wk => { const st = T.map(d => { const g = d.g.filter(r => r.week <= wk); return { d, wk, w: g.filter(r => r.pts > r.opp_pts).length, l: g.filter(r => r.pts < r.opp_pts).length, pf: d3.sum(g, r => r.pts) }; }).sort((a, b) => b.w - a.w || b.pf - a.pf); st.forEach((s, i) => { s.rank = i + 1; }); return st; });
    const series = T.map(d => ({ d, pts: hist.map(st => st.find(s => s.d.id === d.id)) }));
    const n = T.length, W = Math.max(300, box.clientWidth || 400), mg = { t: 12, r: 52, b: 30, l: 40 }, H = mg.t + mg.b + 26 * (n - 1) + 10;
    const x = d3.scalePoint(weeks, [mg.l + 8, W - mg.r]), y = d3.scaleLinear([1, n], [mg.t + 5, H - mg.b - 5]);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Standings position by week');
    svg.append('g').selectAll('line').data(d3.range(1, n + 1)).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', r => y(r)).attr('y2', r => y(r)).attr('stroke', 'var(--chart-grid)').attr('opacity', 0.6);
    cap(svg.append('g').selectAll('text').data(d3.range(1, n + 1)).join('text').attr('x', mg.l - 6).attr('y', r => y(r)).attr('dy', '0.32em').attr('text-anchor', 'end').text(ord));
    cap(svg.append('g').selectAll('text.w').data(weeks).join('text').attr('x', w => x(w)).attr('y', H - 10).attr('text-anchor', 'middle').text(w => 'Wk ' + w));
    svg.append('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', y(poN + 0.5)).attr('y2', y(poN + 0.5)).attr('stroke', 'var(--color-fg-muted)').attr('stroke-dasharray', '4 4');
    const line = d3.line().x(p => x(p.wk)).y(p => y(p.rank)).curve(d3.curveBumpX);
    const srt = series.slice().sort((a, b) => (a.d.id === my) - (b.d.id === my));
    const paths = svg.append('g').selectAll('path').data(srt).join('path').attr('d', s => line(s.pts)).attr('fill', 'none').attr('stroke', s => ftCol(s.d.id))
      .attr('stroke-width', s => s.d.id === my ? 3.5 : 2).attr('opacity', s => s.d.id === my ? 1 : 0.45);
    const dots = srt.flatMap(s => s.pts.map(p => ({ s, p })));
    svg.append('g').selectAll('circle').data(dots).join('circle').attr('cx', o => x(o.p.wk)).attr('cy', o => y(o.p.rank)).attr('r', o => o.s.d.id === my ? 5 : 4).attr('fill', o => ftCol(o.s.d.id)).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5);
    lbl(svg.append('g').selectAll('text.e').data(srt).join('text').attr('x', W - mg.r + 8).attr('y', s => y(s.pts[s.pts.length - 1].rank)).attr('dy', '0.32em')).style('font-weight', s => s.d.id === my ? 700 : 400).text(s => s.d.abbr);
    const tip = mkTip(box);
    svg.append('g').selectAll('circle.h').data(dots).join('circle').attr('cx', o => x(o.p.wk)).attr('cy', o => y(o.p.rank)).attr('r', 11).attr('fill', 'transparent')
      .on('mousemove', (ev, o) => { paths.attr('opacity', s => s.d.id === o.s.d.id ? 1 : 0.15); tip.show(ev, ['After week ' + o.p.wk, ord(o.p.rank) + ' · ' + o.s.d.name, o.p.w + '–' + o.p.l + ' · ' + f0(o.p.pf) + ' points for']); })
      .on('mouseleave', () => { paths.attr('opacity', s => s.d.id === my ? 1 : 0.45); tip.hide(); });
  }

  // ---- R2. Close games
  {
    const TH = 75;
    const { c, box } = card(SEC.records, 'Close games (decided by under ' + TH + ')', 'Record in tight matchups only. These usually come down to a late scratch or one hot night, so a big edge here is part skill (lineup moves) and part luck.', 'matchups');
    const list = T.map(d => { const g = d.g.filter(r => Math.abs(r.pts - r.opp_pts) < TH); return { d, g, w: g.filter(r => r.pts > r.opp_pts).length, l: g.filter(r => r.pts < r.opp_pts).length }; })
      .sort((a, b) => (b.w - b.l) - (a.w - a.l) || b.w - a.w);
    if (!list.some(o => o.g.length)) box.append(txt('p', 'No games decided by under ' + TH + ' yet.', 'fx-note'));
    else {
      const W = Math.max(300, box.clientWidth || 400), rowH = 28, mg = { t: 22, r: 44, b: 10, l: 70 }, H = mg.t + mg.b + rowH * list.length;
      const mx = Math.max(1, d3.max(list, o => Math.max(o.w, o.l)));
      const x = d3.scaleLinear([-mx, mx], [mg.l, W - mg.r]), y = d3.scaleBand(list.map(o => o.d.id), [mg.t, H - mg.b]).padding(0.25);
      const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Close game record by team');
      cap(svg.append('text').attr('x', x(-mx / 2)).attr('y', 12).attr('text-anchor', 'middle').text('Close losses'));
      cap(svg.append('text').attr('x', x(mx / 2)).attr('y', 12).attr('text-anchor', 'middle').text('Close wins'));
      svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--color-fg-muted)');
      lbl(svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 10).attr('y', o => y(o.d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end')).style('font-weight', o => o.d.id === my ? 700 : 400).text(o => o.d.abbr);
      svg.append('g').selectAll('rect.w').data(list.filter(o => o.w)).join('rect').attr('x', x(0) + 1).attr('width', o => x(o.w) - x(0) - 1).attr('y', o => y(o.d.id)).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', 'var(--color-ok)').attr('fill-opacity', 0.8);
      svg.append('g').selectAll('rect.l').data(list.filter(o => o.l)).join('rect').attr('x', o => x(-o.l)).attr('width', o => x(0) - x(-o.l) - 1).attr('y', o => y(o.d.id)).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', 'var(--color-bad)').attr('fill-opacity', 0.8);
      lbl(svg.append('g').selectAll('text.v').data(list).join('text').attr('x', W - mg.r + 8).attr('y', o => y(o.d.id) + y.bandwidth() / 2).attr('dy', '0.32em')).style('font-variant-numeric', 'tabular-nums').text(o => o.g.length ? o.w + '–' + o.l : '—');
      const tip = mkTip(box);
      svg.append('g').selectAll('rect.h').data(list).join('rect').attr('x', 0).attr('width', W).attr('y', o => y(o.d.id) - 3).attr('height', y.bandwidth() + 6).attr('fill', 'transparent')
        .on('mousemove', (ev, o) => tip.show(ev, [o.d.name + ' · close games ' + o.w + '–' + o.l, ...(o.g.length ? o.g.map(r => 'Wk ' + r.week + ' vs ' + byId.get(r.opp_id).abbr + ': ' + (r.pts > r.opp_pts ? 'W ' : 'L ') + f0(r.pts) + '–' + f0(r.opp_pts)) : ['None yet'])]))
        .on('mouseleave', () => tip.hide());
    }
  }

  // ---- R3. All-play head-to-head grid
  {
    const { c, box } = card(SEC.records, 'All-play grid: every team vs every team', 'Read across a row: how that team\'s weekly score did against each other team\'s score in the same week, whoever they actually played. Green = usually outscored them, red = usually got outscored.', 'matchups', true);
    const list = T.slice().sort((a, b) => b.apw - a.apw);
    const score = new Map(mu.map(r => [r.team_id + '|' + r.week, r.pts]));
    const rec = (a, b) => { let w = 0, l = 0; const det = []; weeks.forEach(wk => { const sa = score.get(a.id + '|' + wk), sb = score.get(b.id + '|' + wk); if (sa == null || sb == null) return; if (sa > sb) w++; else if (sa < sb) l++; det.push('Wk ' + wk + ': ' + f0(sa) + ' vs ' + f0(sb)); }); return { w, l, det }; };
    const W = Math.max(300, box.clientWidth || 600), narrow = W < 560;
    const mg = { t: 24, r: narrow ? 4 : 70, b: 6, l: narrow ? 46 : 110 };
    const cw = (W - mg.l - mg.r) / list.length, rh = Math.max(26, Math.min(34, cw * 0.8)), H = mg.t + mg.b + rh * list.length;
    const x = d3.scaleBand(list.map(d => d.id), [mg.l, W - mg.r]).padding(0.06), y = d3.scaleBand(list.map(d => d.id), [mg.t, H - mg.b]).padding(0.08);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'All-play head-to-head grid');
    cap(svg.append('g').selectAll('text').data(list).join('text').attr('x', d => x(d.id) + x.bandwidth() / 2).attr('y', 14).attr('text-anchor', 'middle').style('font-weight', d => d.id === my ? 700 : 400).text(d => short(d.abbr, narrow ? 4 : 6)));
    lbl(svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 8).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end')).style('font-weight', d => d.id === my ? 700 : 400).text(d => narrow ? short(d.abbr, 5) : d.abbr + ' ' + d.apw + '–' + d.apl);
    const cells = []; list.forEach(a => list.forEach(b => { if (a.id !== b.id) cells.push({ a, b, ...rec(a, b) }); }));
    const nW = weeks.length;
    svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', o => x(o.b.id)).attr('y', o => y(o.a.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 3)
      .attr('fill', o => o.w > o.l ? 'var(--color-ok)' : o.w < o.l ? 'var(--color-bad)' : 'var(--chart-grid)')
      .attr('fill-opacity', o => o.w === o.l ? 1 : 0.15 + 0.6 * Math.abs(o.w - o.l) / Math.max(1, nW));
    svg.append('g').selectAll('rect.me').data(list.filter(d => d.id === my)).join('rect').attr('x', mg.l - 2).attr('y', d => y(d.id) - 2).attr('width', W - mg.r - mg.l + 4).attr('height', y.bandwidth() + 4).attr('rx', 4).attr('fill', 'none').attr('stroke', 'var(--color-fg)').attr('stroke-width', 1.5);
    cap(svg.append('g').selectAll('text.d').data(list).join('text').attr('x', d => x(d.id) + x.bandwidth() / 2).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'middle').text('—'));
    lbl(svg.append('g').selectAll('text.v').data(cells).join('text').attr('x', o => x(o.b.id) + x.bandwidth() / 2).attr('y', o => y(o.a.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'middle'))
      .style('font-variant-numeric', 'tabular-nums').style('font-size', narrow ? '11px' : null).text(o => o.w + '–' + o.l);
    if (!narrow) { cap(svg.append('text').attr('x', W - mg.r + 10).attr('y', 14).text('All-play')); lbl(svg.append('g').selectAll('text.t').data(list).join('text').attr('x', W - mg.r + 10).attr('y', d => y(d.id) + y.bandwidth() / 2).attr('dy', '0.32em')).style('font-variant-numeric', 'tabular-nums').text(d => Math.round(100 * d.apw / Math.max(1, d.apw + d.apl)) + '%'); }
    const tip = mkTip(box);
    svg.append('g').selectAll('rect.h').data(cells).join('rect').attr('x', o => x(o.b.id)).attr('y', o => y(o.a.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('fill', 'transparent')
      .on('mousemove', (ev, o) => tip.show(ev, [o.a.abbr + ' vs ' + o.b.abbr, o.a.abbr + ' outscored them ' + o.w + ' of ' + (o.w + o.l) + ' weeks', ...o.det]))
      .on('mouseleave', () => tip.hide());
  }

  // ---- W1. Points by day of the week
  if (ok('daily')) {
    const dl = rows('daily').filter(r => r.day < m.today_day && r.points != null);
    if (dl.length) {
      const { c, box } = card(SEC.weekly, 'Points by day of the week', 'Average fantasy points per team on each weekday so far. Mostly driven by how many NBA games are on that night, so it shows where streamers matter most.', 'daily', true);
      legend(c, [[swatch(ftCol(my)), teamName ? teamName(my) : 'You'], [swatch('var(--color-fg-muted)', 0.55), 'League average']]);
      const wdOf = (d) => new Date(Date.UTC(2026, 9, 19 + d, 12)).getUTCDay();
      const order = [1, 2, 3, 4, 5, 6, 0], names = { 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat' };
      const agg = order.map(wd => { const rs = dl.filter(r => wdOf(r.day) === wd), mine = rs.filter(r => r.team_id === my); return { wd, lg: d3.mean(rs, r => r.points) || 0, me: d3.mean(mine, r => r.points) || 0, n: mine.length, best: d3.max(mine, r => r.points) }; });
      const W = Math.max(300, box.clientWidth || 600), H = 240, mg = { t: 12, r: 10, b: 28, l: 44 };
      const x = d3.scaleBand(order, [mg.l, W - mg.r]).padding(0.25), x2 = d3.scaleBand(['me', 'lg'], [0, x.bandwidth()]).padding(0.08);
      const y = d3.scaleLinear([0, d3.max(agg, a => Math.max(a.lg, a.me)) || 1], [H - mg.b, mg.t]).nice(4);
      const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Average points by weekday');
      svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', v => y(v)).attr('y2', v => y(v)).attr('stroke', 'var(--chart-grid)');
      cap(svg.append('g').selectAll('text').data(y.ticks(4)).join('text').attr('x', mg.l - 8).attr('y', v => y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(f0));
      lbl(svg.append('g').selectAll('text.x').data(order).join('text').attr('x', wd => x(wd) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle')).text(wd => names[wd]);
      const bars = agg.flatMap(a => [{ a, k: 'me', v: a.me }, { a, k: 'lg', v: a.lg }]);
      svg.append('g').selectAll('rect').data(bars).join('rect').attr('x', b => x(b.a.wd) + x2(b.k)).attr('width', x2.bandwidth()).attr('y', b => y(b.v)).attr('height', b => Math.max(0, y(0) - y(b.v))).attr('rx', 3)
        .attr('fill', b => b.k === 'me' ? ftCol(my) : 'var(--color-fg-muted)').attr('fill-opacity', b => b.k === 'me' ? 1 : 0.55);
      const tip = mkTip(box);
      svg.append('g').selectAll('rect.h').data(agg).join('rect').attr('x', a => x(a.wd)).attr('width', x.bandwidth()).attr('y', mg.t).attr('height', H - mg.t - mg.b).attr('fill', 'transparent')
        .on('mousemove', (ev, a) => tip.show(ev, [names[a.wd], 'You: ' + f0(Math.round(a.me)) + ' avg over ' + a.n + ' days' + (a.best != null ? ' (best ' + f0(a.best) + ')' : ''), 'League: ' + f0(Math.round(a.lg)) + ' avg', 'Gap: ' + sgn(a.me - a.lg)]))
        .on('mouseleave', () => tip.hide());
    }
  }

  // ---- shared: game logs, activity, rosters
  const gl = ok('game_log') ? rows('game_log').filter(r => r.day < m.today_day) : [];
  const d0 = gl.length ? d3.min(gl, r => r.day) : null;
  const pj = new Map((ok('players') ? rows('players') : []).map(p => [p.player_id, p]));
  const fromLbl = d0 && d0 > 1 ? ' Counted from ' + dayLbl(d0) + ' (start of the saved game logs).' : '';
  const startedSlot = (r) => r.slot !== 'BE' && r.slot !== 'IR';

  // ---- L1. Lineup efficiency (hindsight best lineup each day)
  if (gl.length && typeof bestLineup === 'function') {
    const { c, box } = card(SEC.rosters, 'Lineup efficiency: points left on the bench', 'Each day, the best legal lineup in hindsight from the players each team had (not on IR) vs the lineup they actually started. The bar is the points that lineup would have added. Some of it is unavoidable (locks, late scratches).' + fromLbl, 'game_log');
    const res = T.map(d => {
      let act = 0, opt = 0, bench = 0;
      d3.group(gl.filter(r => r.team_id === d.id && r.slot !== 'IR'), r => r.day).forEach(rs => {
        act += d3.sum(rs.filter(startedSlot), r => r.pts);
        bench += d3.sum(rs.filter(r => r.slot === 'BE'), r => Math.max(0, r.pts));
        opt += d3.sum(bestLineup(rs.filter(r => r.pts > 0).map(r => ({ positions: (pj.get(r.player_id) || r).positions, v: r.pts }))), p => p.v);
      });
      return { d, act, opt: Math.max(opt, act), bench };
    }).map(o => ({ ...o, left: o.opt - o.act, eff: o.opt ? o.act / o.opt : 1 })).sort((a, b) => b.left - a.left);
    hbar(box, res.map(o => ({ id: o.d.id, label: o.d.abbr, v: o.left, fill: ftCol(o.d.id), vlabel: f0(Math.round(o.left)) + ' · ' + Math.round(o.eff * 100) + '%',
      tip: [o.d.name, 'Started: ' + f0(o.act) + ' · best possible: ' + f0(o.opt), 'Left on the table: ' + f0(o.left) + ' (' + Math.round(o.eff * 100) + '% efficient)', 'All bench points: ' + f0(o.bench)] })),
    { r: 84, aria: 'Points left on the bench by team' });
  }

  // ---- L2. Games lost to injury / DNP (needs games_missed from the pull)
  if (tm.some(t => t.pts_missed != null)) {
    const { c, box } = card(SEC.rosters, 'Games lost to injuries and DNPs', 'Games a rostered player sat out while his NBA team played, valued at his ESPN projection per game. A rough measure of how much bad luck with health each team has had (includes players stashed on IR).', 'teams');
    const pl = ok('players') ? rows('players') : [];
    const list = tm.map(t => ({ t, d: byId.get(t.team_id), v: t.pts_missed || 0, n: t.games_missed || 0, worst: pl.filter(p => p.team_id === t.team_id && p.games_missed > 0).sort((a, b) => b.games_missed - a.games_missed).slice(0, 3) })).sort((a, b) => b.v - a.v);
    hbar(box, list.map(o => ({ id: o.t.team_id, label: o.d ? o.d.abbr : o.t.abbrev, v: o.v, fill: ftCol(o.t.team_id),
      tip: [o.t.team, o.n + ' games missed · about ' + f0(o.v) + ' projected points', ...o.worst.map(p => p.player + ': ' + p.games_missed + ' games')] })),
    { aria: 'Points lost to missed games by team' });
  }

  // ---- L3. Star dependence
  if (ok('player_pool')) {
    const pool = rows('player_pool');
    const { c, box } = card(SEC.rosters, 'Star power: share of points from the top 3', 'Season fantasy points of each team\'s three best current players as a share of the whole current roster\'s total. High = top-heavy (one injury hurts a lot); low = deep. Totals include points scored before a trade or pickup.', 'player_pool');
    const list = T.map(d => { const ps = pool.filter(p => p.team_id === d.id).sort((a, b) => b.total_pts - a.total_pts); const tot = d3.sum(ps, p => p.total_pts) || 1; const top = ps.slice(0, 3); return { d, top, share: d3.sum(top, p => p.total_pts) / tot, tot }; }).sort((a, b) => b.share - a.share);
    legend(c, [[swatch(ftCol(my)), 'Top 3 players (team color)'], [swatch('var(--chart-grid)'), 'Rest of the roster']]);
    hbar(box, list.map(o => ({ id: o.d.id, label: o.d.abbr, segs: [{ v: o.share * 100, fill: ftCol(o.d.id) }, { v: 100 - o.share * 100, fill: 'var(--chart-grid)' }], vlabel: Math.round(o.share * 100) + '%',
      tip: [o.d.name, 'Top 3 = ' + Math.round(o.share * 100) + '% of ' + f0(o.tot) + ' roster points', ...o.top.map(p => p.player + ': ' + f0(p.total_pts) + ' (' + f1(p.avg) + '/g)')] })),
    { max: 100, xfmt: v => v + '%', r: 44, aria: 'Top-3 share of points by team' });
  }

  // ---- L4. Where the points come from: drafted / pickups / trades
  if (gl.length && ok('activity')) {
    const { c, box } = card(SEC.rosters, 'Where each team\'s points come from', 'Points scored in starting slots, split by how the player got onto that team: kept from the draft, picked up off waivers or free agency, or traded for.' + fromLbl, 'game_log activity');
    const acts = rows('activity').filter(a => a.to_id != null && (a.kind.startsWith('Add') || a.kind === 'Trade')).map(a => ({ ...a, eff: effDay(a.time) }));
    const nameOf = new Map([...pj.values()].map(p => [p.player_id, p.player]));
    gl.forEach(r => { if (r.player && !nameOf.has(r.player_id)) nameOf.set(r.player_id, r.player); });
    const how = (r) => { const nm = nameOf.get(r.player_id); let best = null; acts.forEach(a => { if (a.player === nm && a.to_id === r.team_id && a.eff <= r.day && (!best || a.eff >= best.eff)) best = a; }); return !best ? 'draft' : best.kind === 'Trade' ? 'trade' : 'pickup'; };
    const K = [['draft', 'Drafted', cat(0)], ['pickup', 'Pickups', cat(1)], ['trade', 'Trades', cat(2)]];
    legend(c, K.map(k => [swatch(k[2]), k[1]]));
    const list = T.map(d => { const s = { draft: 0, pickup: 0, trade: 0 }, top = { draft: new Map(), pickup: new Map(), trade: new Map() };
      gl.filter(r => r.team_id === d.id && startedSlot(r)).forEach(r => { const k = how(r); s[k] += r.pts; top[k].set(r.player_id, (top[k].get(r.player_id) || 0) + r.pts); });
      const tot = s.draft + s.pickup + s.trade || 1; return { d, s, tot, top }; }).sort((a, b) => (b.s.pickup + b.s.trade) / b.tot - (a.s.pickup + a.s.trade) / a.tot);
    const best = (mp) => [...mp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id, v]) => short(nameOf.get(id) || id, 22) + ' ' + f0(v)).join(', ');
    hbar(box, list.map(o => ({ id: o.d.id, label: o.d.abbr, segs: K.map(k => ({ v: 100 * o.s[k[0]] / o.tot, fill: k[2] })), vlabel: Math.round(100 * (o.s.pickup + o.s.trade) / o.tot) + '% new',
      tip: [o.d.name, ...K.map(k => k[1] + ': ' + f0(o.s[k[0]]) + ' (' + Math.round(100 * o.s[k[0]] / o.tot) + '%)' + (o.top[k[0]].size ? ' · ' + best(o.top[k[0]]) : ''))] })),
    { max: 100, xfmt: v => v + '%', r: 70, aria: 'Points by acquisition type' });
  }

  // ---- L5. Team build: category profile
  if (ok('player_pool')) {
    const pool = rows('player_pool');
    const { c, box } = card(SEC.rosters, 'Team build: stat categories', 'Per-game averages added up for each team\'s top 10 current players (by fantasy average). Darker = higher in the league for that stat (for turnovers, darker = fewer). Shows what each roster is built on.', 'player_pool', true);
    const CATS = [['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['tpm', '3PM'], ['tov', 'TO'], ['min', 'MIN']];
    const list = T.slice().sort((a, b) => b.pf - a.pf).map(d => { const top = pool.filter(p => p.team_id === d.id).sort((a, b) => b.avg - a.avg).slice(0, 10); const v = {}; CATS.forEach(([k]) => { v[k] = d3.sum(top, p => p[k] || 0); }); return { d, v }; });
    const rank = {}; CATS.forEach(([k]) => { const s = list.map(o => o.v[k]).sort((a, b) => k === 'tov' ? a - b : b - a); rank[k] = (v) => 1 + s.indexOf(v); });
    const W = Math.max(300, box.clientWidth || 600), narrow = W < 500, mg = { t: 24, r: 4, b: 6, l: narrow ? 46 : 120 }, rowH = 30, H = mg.t + mg.b + rowH * list.length;
    const x = d3.scaleBand(CATS.map(c0 => c0[0]), [mg.l, W - mg.r]).padding(0.06), y = d3.scaleBand(list.map(o => o.d.id), [mg.t, H - mg.b]).padding(0.08);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Stat category profile by team');
    cap(svg.append('g').selectAll('text').data(CATS).join('text').attr('x', c0 => x(c0[0]) + x.bandwidth() / 2).attr('y', 14).attr('text-anchor', 'middle').text(c0 => c0[1]));
    lbl(svg.append('g').selectAll('text').data(list).join('text').attr('x', mg.l - 8).attr('y', o => y(o.d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end')).style('font-weight', o => o.d.id === my ? 700 : 400).text(o => o.d.abbr);
    const n = list.length, cells = list.flatMap(o => CATS.map(([k, lab]) => ({ o, k, lab, v: o.v[k], r: rank[k](o.v[k]) })));
    const op = (cl) => 0.95 - (cl.r - 1) / Math.max(1, n - 1) * 0.85;
    svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', cl => x(cl.k)).attr('y', cl => y(cl.o.d.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 3)
      .attr('fill', base).attr('fill-opacity', op).attr('stroke', cl => cl.o.d.id === my ? 'var(--color-fg)' : 'none').attr('stroke-width', 1.5);
    svg.append('g').selectAll('text').data(cells).join('text').attr('x', cl => x(cl.k) + x.bandwidth() / 2).attr('y', cl => y(cl.o.d.id) + y.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'middle')
      .attr('fill', cl => op(cl) > 0.55 ? '#fff' : 'var(--color-fg)').style('font-size', narrow ? '11px' : 'var(--fs-caption)').style('font-variant-numeric', 'tabular-nums').text(cl => cl.k === 'pts' || cl.k === 'min' ? f0(Math.round(cl.v)) : f1(cl.v));
    const tip = mkTip(box);
    svg.append('g').selectAll('rect.h').data(cells).join('rect').attr('x', cl => x(cl.k)).attr('y', cl => y(cl.o.d.id)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('fill', 'transparent')
      .on('mousemove', (ev, cl) => tip.show(ev, [cl.o.d.name, cl.lab + ': ' + f1(cl.v) + ' per game (top 10)', ord(cl.r) + ' of ' + n + (cl.k === 'tov' ? ' (fewest = 1st)' : '')]))
      .on('mouseleave', () => tip.hide());
  }

  // ---- L6. Roster moves vs results
  if (ok('activity')) {
    const acts = rows('activity').filter(a => a.time >= '2026-10-20');
    const { c, box } = card(SEC.rosters, 'Roster moves vs results', 'Pickups made since opening night vs points scored per week. Does working the waiver wire pay off in this league?', 'activity matchups');
    const pts = T.map(d => { const a = acts.filter(x => x.team_id === d.id); const adds = a.filter(x => x.kind.startsWith('Add')).length, tr = new Set(a.filter(x => x.kind === 'Trade').map(x => x.time)).size;
      return { id: d.id, x: adds, y: d.pf, label: d.abbr, tip: [d.name, adds + ' pickups · ' + tr + ' trade' + (tr === 1 ? '' : 's'), f0(Math.round(d.pf)) + ' points / week · ' + recStr(d)] }; });
    const r = corr(pts.map(p => p.x), pts.map(p => p.y));
    c.insertBefore(txt('div', 'r = ' + f2(r) + ' (' + rWord(r) + ' between pickups and scoring)', 'fx-adv-subh'), box);
    scatter(box, pts, { xl: 'Pickups made', yl: 'Points for per week', xfmt: d3.format('d'), fitLine: true, aria: 'Pickups vs points scored' });
  }

  // ---- L7. Trade ledger
  if (gl.length && ok('activity')) {
    const trades = d3.groups(rows('activity').filter(a => a.kind === 'Trade' && a.to_id != null), a => a.time).sort((a, b) => a[0] < b[0] ? 1 : -1);
    if (trades.length) {
      const { c, box } = card(SEC.moves, 'Trade ledger: who\'s winning each trade', 'Fantasy points each player has scored in a starting slot for his new team from the trade until he left that team (games = starts where he scored).' + fromLbl, 'activity game_log', true);
      const idOf = new Map(); [...pj.values()].forEach(p => idOf.set(p.player, p.player_id)); gl.forEach(r => { if (r.player) idOf.set(r.player, r.player_id); });
      const wrap = txt('div', null, 'fx-adv-trades'); box.append(wrap);
      trades.forEach(([time, list], ti) => {
        const eff = effDay(time), sides = d3.groups(list, a => a.to_id).map(([tid, ps]) => {
          const got = ps.map(a => { const id = idOf.get(a.player); const rs = gl.filter(r => r.player_id === id && r.team_id === tid && r.day >= eff && startedSlot(r)); const st = (env.own && env.own()?.stints || []).find(s => s.id === id && s.team === tid && s.time === a.time); if (st) return { name: a.player, pts: st.pts, n: st.g }; return { name: a.player, pts: d3.sum(rs, r => r.pts), n: rs.filter(r => r.pts !== 0).length }; });
          return { tid, got, tot: d3.sum(got, g => g.pts) };
        });
        const row = txt('div', null, 'fx-adv-trade');
        row.append(txt('div', 'Week ' + weekOf(eff) + ' · ' + dayLbl(eff), 'fx-adv-subh'));
        const lead = d3.max(sides, s => s.tot);
        const cols = txt('div', null, 'fx-adv-trade-sides');
        sides.forEach(s => {
          const col = txt('div', null, 'fx-adv-trade-side' + (s.tot === lead && sides.length > 1 && sides.some(z => z.tot < lead) ? ' lead' : ''));
          const h = txt('div', null, 'h'); const dot = document.createElement('i'); dot.style.background = ftCol(s.tid); h.append(dot, txt('b', (byId.get(s.tid) || {}).name || teamName(s.tid)), txt('span', ' got', 'muted')); col.append(h);
          s.got.forEach(g => { const li = txt('div', null, 'p'); li.append(txt('span', g.name), txt('span', f0(g.pts) + ' pts · ' + g.n + ' game' + (g.n === 1 ? '' : 's') + (g.n ? ' · ' + f1(g.pts / g.n) + ' avg' : ''), 'muted')); col.append(li); });
          col.append(txt('div', 'Total ' + f0(s.tot) + (s.tot === lead && sides.some(z => z.tot < lead) ? ' · ahead by ' + f0(lead - d3.min(sides, z => z.tot)) : ''), 't'));
          cols.append(col);
        });
        row.append(cols);
        if (ti < 5) wrap.append(row);
        else { let more = box.querySelector('.fx-more'); if (!more) { more = txt('details', null, 'fx-more'); more.append(txt('summary', 'Show the other ' + (trades.length - 5) + ' trades'), txt('div', null, 'fx-adv-trades')); box.append(more); } more.lastChild.append(row); }
      });
    }
  }

  // ---- who scored for whom, trades, pickups, bench, records
  const own = env.own && env.own();
  if (own && own.stints) drawOwnership({ M: own, sec: SEC.moves, records: SEC.records, card, env, my, cur, mu, gl, T });
  const led = [...SEC.moves.children].find(c => c.textContent.startsWith('Trade ledger')); if (led) SEC.moves.append(led); // long, so it goes last
  if (!SEC.moves.children.length) SEC.moves.parentElement.remove();

  // ---- P1. Fantasy points per minute leaders
  if (ok('player_games') && ok('player_pool')) {
    const pg = rows('player_games'), pp = new Map(rows('player_pool').map(p => [p.player_id, p]));
    const own = (p) => (p.team_id ? (byId.get(p.team_id) || {}).abbr : p.fantasy_team === 'Waivers' ? 'W' : 'FA');
    const agg = d3.rollups(pg, v => ({ n: v.length, f: d3.sum(v, g => g.fpts), mn: d3.sum(v, g => g.min) }), g => g.player_id)
      .map(([id, a]) => ({ p: pp.get(id), ...a, fpm: a.f / a.mn })).filter(o => o.p && o.n >= 5 && o.mn / o.n >= 15).sort((a, b) => b.fpm - a.fpm).slice(0, 15);
    if (agg.length) {
      const { c, box } = card(SEC.players, 'Most efficient: fantasy points per minute', 'Top 15 by fantasy points per minute over each player\'s recent games (at least 5 games, 15+ minutes a night). High rate on modest minutes = upside if the role grows. Bar color = fantasy team; grey = free agent.', 'player_games player_pool');
      const nar = (box.clientWidth || 400) < 420, nm = (p) => (nar ? p.player.split(' ').slice(1).join(' ') || p.player : p.player);
      hbar(box, agg.map(o => ({ id: o.p.team_id, label: nm(o.p) + ' · ' + own(o.p), v: o.fpm, fill: o.p.team_id ? ftCol(o.p.team_id) : 'var(--color-fg-muted)', vlabel: f2(o.fpm),
        tip: [o.p.player + ' (' + o.p.nba_team + ') · ' + (o.p.fantasy_team || ''), f2(o.fpm) + ' fantasy pts / min', f1(o.f / o.n) + ' pts in ' + f1(o.mn / o.n) + ' min over ' + o.n + ' games'] })),
      { l: 190, lNarrow: 130, r: 40, xfmt: f1, aria: 'Fantasy points per minute leaders' });
    }
  }

  // ---- P2. Your players: game-to-game range
  if (ok('player_games') && ok('player_pool')) {
    const pg = rows('player_games');
    const mine = rows('player_pool').filter(p => p.team_id === my).map(p => { const gs = pg.filter(g => g.player_id === p.player_id).sort((a, b) => a.day - b.day); const v = gs.map(g => g.fpts).sort(d3.ascending);
      return { p, gs, med: d3.median(v), lo: d3.quantile(v, 0.2), hi: d3.quantile(v, 0.8), mpg: d3.mean(gs, g => g.min) }; }).filter(o => o.gs.length).sort((a, b) => b.med - a.med);
    if (mine.length) {
      const { c, box } = card(SEC.players, 'Your players: floor, median, ceiling', 'Every recent game for each of your players (dots). The shaded band covers the middle 60% of games (floor to ceiling); the tick is the median. Wide band = boom-or-bust.', 'player_games player_pool');
      const W = Math.max(300, box.clientWidth || 400), narrow = W < 420, rowH = 28, mg = { t: 8, r: 64, b: 28, l: narrow ? 104 : 176 }, H = mg.t + mg.b + rowH * mine.length;
      const x = d3.scaleLinear([Math.min(0, d3.min(mine, o => d3.min(o.gs, g => g.fpts))), d3.max(mine, o => d3.max(o.gs, g => g.fpts)) || 1], [mg.l, W - mg.r]).nice(4);
      const y = d3.scaleBand(mine.map(o => o.p.player_id), [mg.t, H - mg.b]).padding(0.3), cy = o => y(o.p.player_id) + y.bandwidth() / 2;
      const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Game-to-game range for your players');
      svg.append('g').selectAll('line').data(x.ticks(4)).join('line').attr('x1', v => x(v)).attr('x2', v => x(v)).attr('y1', mg.t).attr('y2', H - mg.b).attr('stroke', 'var(--chart-grid)');
      cap(svg.append('g').selectAll('text').data(x.ticks(4)).join('text').attr('x', v => x(v)).attr('y', H - 8).attr('text-anchor', 'middle').text(f0));
      const maxCh = Math.floor((mg.l - 14) / 6.6);
      lbl(svg.append('g').selectAll('text').data(mine).join('text').attr('x', mg.l - 10).attr('y', cy).attr('dy', '0.32em').attr('text-anchor', 'end')).text(o => short(o.p.player, maxCh));
      svg.append('g').selectAll('rect').data(mine).join('rect').attr('x', o => x(o.lo)).attr('width', o => Math.max(2, x(o.hi) - x(o.lo))).attr('y', o => y(o.p.player_id)).attr('height', y.bandwidth()).attr('rx', 4).attr('fill', ftCol(my)).attr('fill-opacity', 0.22);
      const dots = mine.flatMap(o => o.gs.map(g => ({ o, g })));
      svg.append('g').selectAll('circle').data(dots).join('circle').attr('cx', q => x(q.g.fpts)).attr('cy', q => cy(q.o)).attr('r', 4).attr('fill', 'var(--color-fg-muted)').attr('fill-opacity', 0.6).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1);
      svg.append('g').selectAll('rect.m').data(mine).join('rect').attr('x', o => x(o.med) - 2).attr('width', 4).attr('y', o => y(o.p.player_id) - 3).attr('height', y.bandwidth() + 6).attr('rx', 2).attr('fill', ftCol(my));
      lbl(svg.append('g').selectAll('text.v').data(mine).join('text').attr('x', W - mg.r + 8).attr('y', cy).attr('dy', '0.32em')).style('font-variant-numeric', 'tabular-nums').text(o => f0(Math.round(o.lo)) + '–' + f0(Math.round(o.hi)));
      const tip = mkTip(box);
      svg.append('g').selectAll('circle.h').data(dots).join('circle').attr('cx', q => x(q.g.fpts)).attr('cy', q => cy(q.o)).attr('r', 9).attr('fill', 'transparent')
        .on('mousemove', (ev, q) => tip.show(ev, [q.o.p.player + ' · ' + dayLbl(q.g.day), q.g.fpts + ' pts in ' + q.g.min + ' min', 'Median ' + f1(q.o.med) + ' · floor ' + f0(Math.round(q.o.lo)) + ' · ceiling ' + f0(Math.round(q.o.hi)), q.o.gs.length + ' games · ' + f1(q.o.mpg) + ' min avg']))
        .on('mouseleave', () => tip.hide());
    }
  }

  // drop empty sections
  Object.values(SEC).forEach(g => { if (!g.children.length) g.parentElement.remove(); });
}

// ---------- TEAM SEASON TREND ----------
function seasonTrend(host, tid) {
  host.replaceChildren();
  if (failed('matchups')) { failBox(host); return; }
  if (!ok('matchups') || !ok('meta') || !ok('teams')) return;
  const cur = meta().week;
  const all = rows('matchups').filter(r => r.week >= 1 && r.week <= cur);
  const weeks = [...new Set(all.map(r => r.week))].sort((a, b) => a - b);
  if (!weeks.length) { host.append(txt('p', 'No weeks played yet.', 'fx-note')); return; }
  const done = (w) => w < cur;
  const nTeams = new Set(all.map(r => r.team_id)).size;
  const mine = weeks.map(w => {
    const wk = all.filter(x => x.week === w), r = wk.find(x => x.team_id === tid) || {};
    const pts = wk.map(x => x.pts);
    const beat = pts.filter(p => p < r.pts).length, tie = pts.filter(p => p === r.pts).length - 1;
    const res = r.pts > r.opp_pts ? 'W' : r.pts < r.opp_pts ? 'L' : 'T';
    return { w, pts: r.pts || 0, opp: r.opp_pts || 0, opp_id: r.opp_id, done: done(w), avg: d3.mean(pts), lo: d3.min(pts), hi: d3.max(pts),
      rank: 1 + pts.filter(p => p > r.pts).length, n: pts.length, beat, lost: pts.length - 1 - beat - tie, res };
  });
  const fin = mine.filter(d => d.done), live = mine.find(d => !d.done);
  const cmp = cmpIds(tid).filter(t => all.some(r => r.team_id === t));
  const ov = cmp.map(t => ({ t, col: ftCol(t), pts: weeks.map(w => { const r = all.find(x => x.week === w && x.team_id === t) || {}; return { w, v: r.pts || 0, done: done(w), res: r.pts > r.opp_pts ? 'W' : r.pts < r.opp_pts ? 'L' : 'T' }; }) }));
  const f0 = d3.format(','), sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + f0(Math.abs(Math.round(v)));
  const resWord = (d) => d.done ? ({ W: 'Won', L: 'Lost', T: 'Tied' })[d.res] : ({ W: 'Leading', L: 'Trailing', T: 'Tied' })[d.res];

  // ---- tiles
  const wins = fin.filter(d => d.res === 'W').length, losses = fin.filter(d => d.res === 'L').length;
  const apW = d3.sum(fin, d => d.beat), apL = d3.sum(fin, d => d.lost), luck = wins - d3.sum(fin, d => d.beat / (d.n - 1));
  const leagueAvg = (key) => { const m = new Map(); all.filter(r => done(r.week)).forEach(r => m.set(r.team_id, [...(m.get(r.team_id) || []), r[key]])); return [...m].map(([t, a]) => [t, d3.mean(a)]).sort((x, y) => y[1] - x[1]); };
  const rk = (key) => leagueAvg(key).findIndex(([t]) => t === tid) + 1;
  let streak = ''; for (let i = fin.length - 1; i >= 0; i--) { if (!streak || fin[i].res === streak[0]) streak += fin[i].res; else break; }
  const best = fin.length ? fin.reduce((a, b) => b.pts > a.pts ? b : a) : null, worst = fin.length ? fin.reduce((a, b) => b.pts < a.pts ? b : a) : null;
  const tiles = txt('div', null, 'fx-tr-tiles'); tiles.dataset.source = 'matchups';
  const tileT = (label, val, sub, cls, title) => { const d = txt('div', null, 'fx-tr-tile'); if (title) d.title = title; d.append(txt('span', label, 'l'), txt('b', val, cls || ''), txt('span', sub || '', 'd')); tiles.append(d); };
  if (live) tileT('This week', f0(live.pts) + '–' + f0(live.opp), resWord(live) + ' ' + teamName(live.opp_id), live.res === 'W' ? 'up' : live.res === 'L' ? 'down' : '');
  if (fin.length) {
    tileT('Record', wins + '–' + losses, streak ? 'Streak ' + streak.length + streak[0] : '', '', 'Finished weeks only');
    tileT('Points / week', f0(Math.round(d3.mean(fin, d => d.pts))), '#' + rk('pts') + ' of ' + nTeams);
    tileT('Against / week', f0(Math.round(d3.mean(fin, d => d.opp))), '#' + rk('opp_pts') + ' most faced', '', 'How much opponents scored against this team. #1 = toughest schedule so far');
    tileT('All-play', apW + '–' + apL, 'Luck ' + (luck >= 0 ? '+' : '−') + Math.abs(luck).toFixed(1) + ' wins', '', 'Record vs every team every week. Luck = real wins minus wins expected from that');
    tileT('Best week', f0(best.pts), 'Week ' + best.w);
    if (fin.length > 1) tileT('Worst week', f0(worst.pts), 'Week ' + worst.w);
  }
  host.append(tiles);

  // ---- chart
  const big = String(P().big || '') === '1', oppx = String(P().oppx || '') === '1';
  // expanded: the chart moves to a full-window layer on <body> (a fixed layer inside the page's cards gets clipped)
  document.querySelectorAll('body > .fx-trend-wrap.fx-big').forEach(e => e.remove());
  document.documentElement.style.overflow = big ? 'hidden' : '';
  const cwrap = txt('div', null, 'fx-trend-wrap' + (big ? ' fx-big' : '')); (big ? document.body : host).append(cwrap);
  // a week that has just started (everyone on 0) is left off the chart so it doesn't drag every line to zero
  const liveEmpty = live && !all.some(r => r.week === cur && r.pts > 0);
  const cw = weeks.filter(w => done(w) || !liveEmpty), cm = mine.filter(d => cw.includes(d.w)), clive = liveEmpty ? null : live;
  // how a team scored in the week it played `vs`, against its own average in its other finished weeks
  const gapVs = (t, vs) => {
    const own = all.filter(r => r.team_id === t && done(r.week)), r = own.find(x => x.opp_id === vs);
    if (!r) return null;
    const rest = own.filter(x => x.week !== r.week).map(x => x.pts);
    if (!rest.length) return null;
    const avg = d3.mean(rest);
    return { w: r.week, v: r.pts, avg, gap: r.pts - avg, best: rest.every(p => r.pts > p), won: r.pts > r.opp_pts, opp: r.opp_pts };
  };
  const head = txt('div', null, 'fx-tr-head');
  const ttl = txt('div', null, 'fx-tr-ttl'); ttl.append(txt('h3', 'Points per week', 'fx-ct'));
  const bigB = txt('button', big ? '✕ Close' : '⤢ Expand', 'fx-big-btn'); bigB.type = 'button'; bigB.title = big ? 'Back to normal size (Esc)' : 'Make the chart bigger';
  bigB.addEventListener('click', () => setParams({ big: big ? null : 1 })); ttl.append(bigB);
  head.append(ttl);
  const leg = txt('div', null, 'fx-legend'), col = ftCol(tid);
  const sw = (css, label) => { const s = txt('span'); const i = document.createElement('i'); i.style.cssText = css; s.append(i, label); leg.append(s); };
  sw(`background:${col};height:3px;width:16px;border-radius:2px`, teamName(tid));
  sw('border-top:2px dashed var(--color-fg-muted);width:16px', 'League avg');
  sw('background:var(--chart-grid);width:14px;height:10px;border-radius:2px', 'League range');
  sw('width:10px;height:10px;border-radius:50%;background:var(--color-ok)', 'Win');
  sw('width:10px;height:10px;border-radius:50%;background:var(--color-bad)', 'Loss');
  if (clive) sw(`width:8px;height:8px;border-radius:50%;border:2px solid ${col};background:var(--color-panel)`, 'This week (so far)');
  if (ov.length || oppx) sw('border-left:2px solid var(--color-fg);height:12px;width:8px', 'Gap: score vs ' + teamName(tid) + ' minus that team\'s usual');
  head.append(leg); cwrap.append(head);
  // overlay picker: tap a team to lay its line over this chart
  const pick = txt('div', null, 'fx-cmp'); pick.append(txt('span', 'Overlay:'));
  const ob = txt('button'); ob.type = 'button'; ob.setAttribute('aria-pressed', oppx); ob.style.setProperty('--c', 'var(--color-bad)');
  ob.append(document.createElement('i'), 'Each opponent vs their usual'); ob.title = 'For every week, how much the team ' + teamName(tid) + ' faced scored compared with its average in its other weeks';
  ob.addEventListener('click', () => setParams({ oppx: oppx ? null : 1 })); pick.append(ob);
  rows('teams').filter(t => t.team_id !== tid).sort((a, b) => (b.team_id === MY()) - (a.team_id === MY()) || a.team.localeCompare(b.team)).forEach(t => {
    const on = cmp.includes(t.team_id), b = txt('button'); b.type = 'button'; b.setAttribute('aria-pressed', on); b.style.setProperty('--c', ftCol(t.team_id));
    b.append(document.createElement('i'), t.team); b.title = (on ? 'Remove ' : 'Overlay ') + t.team;
    b.addEventListener('click', () => { const s = cmpIds(tid); setParams({ cmp: (on ? s.filter(x => x !== t.team_id) : [...s, t.team_id]).join(',') || null }); });
    pick.append(b);
  });
  if (cmp.length || oppx) { const c = txt('button', 'Clear', 'clr'); c.type = 'button'; c.addEventListener('click', () => setParams({ cmp: null, oppx: null })); pick.append(c); }
  cwrap.append(pick);
  const box = txt('div', null, 'fx-chart fx-trend'); box.dataset.source = 'matchups'; cwrap.append(box);
  const cov = ov.map(o => ({ ...o, pts: o.pts.filter(d => cw.includes(d.w)), g: gapVs(o.t, tid) }));
  const opps = oppx ? fin.map(d => ({ ...gapVs(d.opp_id, tid), t: d.opp_id })).filter(g => g.w != null) : [];
  const W = Math.max(300, box.clientWidth || cwrap.clientWidth - 40);
  const H = big ? Math.max(380, Math.round(window.innerHeight - cwrap.getBoundingClientRect().height - 140)) : (cov.length || oppx ? 320 : 240);
  const mg = { t: 28, r: big ? 90 : 70, b: 28, l: 48 };
  const pad = Math.min(60, (W - mg.l - mg.r) / (cw.length * 2));
  const x = d3.scalePoint(cw, [mg.l + pad, W - mg.r - pad]);
  const extra = [...cov.flatMap(o => o.pts.map(d => d.v)), ...cov.filter(o => o.g).map(o => o.g.avg), ...opps.flatMap(g => [g.v, g.avg])];
  const hi = Math.max(d3.max(cm, d => Math.max(d.hi, d.pts)), d3.max(extra) ?? 0), lo = Math.min(d3.min(cm, d => Math.min(d.lo, d.pts)), d3.min(extra) ?? Infinity);
  const y = d3.scaleLinear([Math.max(0, lo - (hi - lo) * 0.15 - 40), hi + (hi - lo) * 0.1 + 40], [H - mg.b, mg.t]).nice(5);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Points per week for ' + teamName(tid));
  const cap = (sel) => sel.attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--fs-caption)');
  const yt = y.ticks(big ? 6 : 4);
  svg.append('g').selectAll('line').data(yt).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', d => y(d)).attr('y2', d => y(d)).attr('stroke', 'var(--chart-grid)');
  cap(svg.append('g').selectAll('text').data(yt).join('text').attr('x', mg.l - 8).attr('y', d => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(d3.format(',')));
  cap(svg.append('g').selectAll('text').data(cw).join('text').attr('x', w => x(w)).attr('y', H - 8).attr('text-anchor', 'middle').text(w => 'Week ' + w));
  const band = d3.area().x(d => x(d.w)).y0(d => y(d.lo)).y1(d => y(d.hi));
  if (cw.length > 1) svg.append('path').attr('d', band(cm)).attr('fill', 'var(--chart-grid)').attr('opacity', 0.7);
  const line = d3.line().x(d => x(d.w)).y(d => y(d.v));
  svg.append('path').attr('d', line(cm.map(d => ({ w: d.w, v: d.avg })))).attr('fill', 'none').attr('stroke', 'var(--color-fg-muted)').attr('stroke-width', 1.5).attr('stroke-dasharray', '4 4');
  const lastDone = fin[fin.length - 1];
  const fs = big ? 13 : 11, sgnS = (v) => (v >= 0 ? '+' : '−') + f0(Math.abs(Math.round(v)));
  // gap marker: a tick at the team's usual score, a bar up/down to what it scored that week, and the difference
  const gapMark = (g, gc, dx) => {
    const gx = x(g.w) + dx, a = svg.append('g');
    a.append('line').attr('x1', gx - 9).attr('x2', gx + 9).attr('y1', y(g.avg)).attr('y2', y(g.avg)).attr('stroke', gc).attr('stroke-width', 2);
    a.append('line').attr('x1', gx).attr('x2', gx).attr('y1', y(g.avg)).attr('y2', y(g.v)).attr('stroke', gc).attr('stroke-width', 2.5);
    a.append('line').attr('x1', gx).attr('x2', x(g.w)).attr('y1', y(g.v)).attr('y2', y(g.v)).attr('stroke', gc).attr('stroke-width', 1).attr('stroke-dasharray', '2 2');
    a.append('circle').attr('cx', gx).attr('cy', y(g.v)).attr('r', 3.5).attr('fill', gc);
    const ty = (y(g.avg) + y(g.v)) / 2;
    a.append('text').attr('x', gx - 6).attr('y', ty).attr('text-anchor', 'end').attr('dy', '0.32em').attr('fill', 'var(--color-fg)').style('font-size', fs + 'px').style('font-weight', 700).style('font-variant-numeric', 'tabular-nums')
      .style('paint-order', 'stroke').attr('stroke', 'var(--color-panel)').attr('stroke-width', 3).text(sgnS(g.gap) + (g.best ? ' ★' : ''));
  };
  cov.forEach(o => {
    const f = o.pts.filter(d => d.done), lv = o.pts.find(d => !d.done), g = svg.append('g');
    if (f.length > 1) g.append('path').attr('d', line(f)).attr('fill', 'none').attr('stroke', o.col).attr('stroke-width', 2).attr('opacity', 0.9);
    if (lv && f.length) g.append('path').attr('d', line([f[f.length - 1], lv])).attr('fill', 'none').attr('stroke', o.col).attr('stroke-width', 1.5).attr('stroke-dasharray', '3 4').attr('opacity', 0.7);
    g.selectAll('circle').data(o.pts).join('circle').attr('cx', d => x(d.w)).attr('cy', d => y(d.v)).attr('r', 4)
      .attr('fill', d => d.done ? o.col : 'var(--color-panel)').attr('stroke', d => d.done ? 'var(--color-panel)' : o.col).attr('stroke-width', d => d.done ? 1.5 : 2);
    const end = f[f.length - 1] || o.pts[0];
    if (end) g.append('text').attr('x', x(end.w) + 10).attr('y', y(end.v)).attr('dy', '0.32em').attr('fill', o.col).style('font-size', fs + 'px').style('font-weight', 600).text(teamName(o.t).split(/[' ]/)[0]);
  });
  const ovG = new Set(cov.filter(o => o.g).map(o => o.g.w));
  opps.filter(g => !ovG.has(g.w)).forEach(g => gapMark(g, g.gap > 0 ? 'var(--color-bad)' : 'var(--color-ok)', -24));
  cov.forEach(o => { if (o.g && cw.includes(o.g.w)) gapMark(o.g, o.col, -24); });
  if (fin.length > 1) svg.append('path').attr('d', line(fin.map(d => ({ w: d.w, v: d.pts })))).attr('fill', 'none').attr('stroke', col).attr('stroke-width', 2.5);
  if (clive && lastDone) svg.append('path').attr('d', line([{ w: lastDone.w, v: lastDone.pts }, { w: clive.w, v: clive.pts }])).attr('fill', 'none').attr('stroke', col).attr('stroke-width', 2).attr('stroke-dasharray', '3 4').attr('opacity', 0.8);
  svg.append('g').selectAll('circle').data(cm).join('circle').attr('cx', d => x(d.w)).attr('cy', d => y(d.pts)).attr('r', d => d.done ? 6 : 5)
    .attr('fill', d => !d.done ? 'var(--color-panel)' : d.res === 'W' ? 'var(--color-ok)' : d.res === 'L' ? 'var(--color-bad)' : 'var(--color-fg-muted)')
    .attr('stroke', d => d.done ? 'var(--color-panel)' : col).attr('stroke-width', 2);
  svg.append('g').selectAll('text').data(cm).join('text').attr('x', d => x(d.w)).attr('y', d => y(d.pts) - 12).attr('text-anchor', 'middle')
    .attr('fill', 'var(--color-fg)').style('font-size', big ? '13px' : 'var(--fs-caption)').style('font-weight', 600).style('font-variant-numeric', 'tabular-nums')
    .style('paint-order', 'stroke').attr('stroke', 'var(--color-panel)').attr('stroke-width', 3).text(d => f0(d.pts));
  const tip = txt('div', null, 'fx-tip'); box.append(tip);
  const step = cw.length > 1 ? x.step() : W;
  const dot = (c) => { const i = document.createElement('i'); i.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${c}`; return i; };
  svg.append('g').selectAll('rect').data(cm).join('rect').attr('x', d => x(d.w) - step / 2).attr('width', step).attr('y', 0).attr('height', H).attr('fill', 'transparent')
    .on('mousemove', (ev, d) => {
      const og = d.done ? gapVs(d.opp_id, tid) : null;
      tip.replaceChildren(txt('div', 'Week ' + d.w + ' vs ' + teamName(d.opp_id) + (d.done ? '' : ' · so far'), 'd'),
        txt('div', f0(d.pts) + '–' + f0(d.opp) + ' · ' + resWord(d) + ' by ' + f0(Math.abs(Math.round(d.pts - d.opp)))),
        txt('div', '#' + d.rank + ' of ' + d.n + ' · league avg ' + f0(Math.round(d.avg)) + ' (' + sgn(d.pts - d.avg) + ')', 'd'),
        ...(og ? [txt('div', teamName(d.opp_id) + ' usually scores ' + f0(Math.round(og.avg)) + ' → ' + sgnS(og.gap) + ' this week' + (og.best ? ' (their best week)' : ''), 'd')] : []),
        ...cov.map(o => { const v = o.pts.find(q => q.w === d.w); const r = txt('div'); if (!v) return r; r.append(dot(o.col), teamName(o.t) + ' ' + f0(v.v) + (v.done ? ' (' + v.res + ')' : '') + ' · ' + sgn(v.v - d.pts) + ' vs ' + teamName(tid)); return r; }));
      const [px, py] = d3.pointer(ev, box); tip.style.opacity = 1;
      tip.style.left = Math.max(0, Math.min(px + 12, box.clientWidth - tip.offsetWidth - 4)) + 'px'; tip.style.top = Math.max(0, py - tip.offsetHeight - 8) + 'px';
    }).on('mouseleave', () => { tip.style.opacity = 0; });
  // the story in words: each team's week against the main team vs its usual
  const rowsG = [...new Map([...cov.filter(o => o.g).map(o => [o.t, o.g]), ...opps.map(g => [g.t, g])]).entries()].sort((a, b) => a[1].w - b[1].w);
  const notPlayed = cov.filter(o => !o.g).map(o => teamName(o.t));
  if (rowsG.length || notPlayed.length) {
    const sum = txt('div', null, 'fx-gap-sum');
    sum.append(txt('h4', 'Against ' + teamName(tid) + ' vs their usual', 'fx-ct'));
    const tb = document.createElement('table'); tb.className = 'fx fx-gap-tbl';
    const hr = document.createElement('tr'); ['Wk', 'Team', 'Scored vs ' + teamName(tid), 'Their usual', 'Gap', 'Result'].forEach((h, i) => hr.append(txt('th', h, i > 1 && i < 5 ? 'num' : ''))); const th = document.createElement('thead'); th.append(hr); tb.append(th);
    const body = document.createElement('tbody');
    rowsG.forEach(([t, g]) => {
      const tr = document.createElement('tr'); const nm = txt('td'); nm.append(dot(ftCol(t)), teamName(t));
      tr.append(txt('td', String(g.w), 'num'), nm, txt('td', f0(g.v) + (g.best ? ' ★ best' : ''), 'num'), txt('td', f0(Math.round(g.avg)), 'num'),
        txt('td', sgnS(g.gap), 'num ' + (g.gap > 0 ? 'down' : 'up')), txt('td', (g.won ? 'They won ' : 'They lost ') + f0(g.v) + '–' + f0(g.opp)));
      body.append(tr);
    });
    tb.append(body); const tw = txt('div', null, 'fx-tbl-wrap'); tw.append(tb); sum.append(tw);
    const tot = rowsG.map(r => r[1]);
    if (tot.length > 1) {
      const above = tot.filter(g => g.gap > 0).length, bests = tot.filter(g => g.best).length;
      sum.append(txt('p', tot.length + ' teams listed: ' + above + ' scored above their usual against ' + teamName(tid) + ', averaging ' + sgnS(d3.mean(tot, g => g.gap)) + '. ' + bests + ' had their best week of the season against them.', 'fx-note'));
    }
    if (notPlayed.length) sum.append(txt('p', notPlayed.join(', ') + ' haven\'t played ' + teamName(tid) + ' yet.', 'fx-note'));
    sum.append(txt('p', '"Their usual" = that team\'s average in its other finished weeks. ★ = their highest score of the season.', 'fx-note'));
    cwrap.append(sum);
  }

  // ---- table
  host.append(txt('h3', 'Week by week', 'fx-ct fx-tr-sub'));
  const { table, tbody } = makeTable([['week', 'Wk', 'num'], ['opp', 'Opponent'], ['score', 'Score', 'num'], ['res', 'Result'], ['rank', 'Rank', 'num'], ['allplay', 'All-play', 'num'], ['vsavg', 'vs avg', 'num']]);
  table.className = 'fx fx-tr-tbl';
  mine.slice().reverse().forEach(d => {
    const tr = document.createElement('tr'); tr.dataset.key = tid + '-' + d.w;
    const pill = txt('span', d.done ? d.res : 'Live', 'fx-res ' + (d.done ? d.res : 'live'));
    const rtd = txt('td'); rtd.append(pill, txt('span', ' ' + sgn(d.pts - d.opp), 'fx-note-i'));
    tr.append(txt('td', String(d.w), 'num'), teamCell(teamName(d.opp_id), d.opp_id), txt('td', f0(d.pts) + '–' + f0(d.opp), 'num'), rtd,
      txt('td', d.rank + '/' + d.n, 'num'), txt('td', d.beat + '–' + d.lost, 'num'), txt('td', sgn(d.pts - d.avg), 'num ' + (d.pts > d.avg ? 'up' : d.pts < d.avg ? 'down' : '')));
    tbody.append(tr);
  });
  const wrap = txt('div', null, 'fx-tbl-wrap'); wrap.append(table); host.append(wrap);
  host.append(txt('p', 'All-play = record if this team played all ' + (nTeams - 1) + ' others every week. This week is in progress and not counted in the tiles.', 'fx-note'));
}

return { drawAdvanced, seasonTrend };
}
