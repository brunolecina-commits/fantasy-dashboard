// Live: the week's matchup scored in the browser from ESPN's public box scores and play-by-play (no login involved).
// Lineups, week totals and expected points come from the site's own data; everything that moves comes from here.
const d3 = window.d3;
const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const norm = a => ({ UTA: 'UTAH', GSW: 'GS', NYK: 'NY', NOP: 'NO', SAS: 'SA', WAS: 'WSH', PHO: 'PHX', BRK: 'BKN' })[String(a).toUpperCase()] || String(a).toUpperCase();
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F', 'UTIL'], phi = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const mins = c => { const [m, s] = String(c || '0').split(':').map(Number); return s == null || Number.isNaN(s) ? (m || 0) / 60 : m + s / 60; }; // "8:06" or "34.2" (seconds)
const left = (period, clock) => (period > 4 ? 0 : Math.max(0, ((4 - period) * 12 + mins(clock)) / 48)); // share of regulation still to play

// ---- turning ESPN's numbers into this league's points. w = { statId: points }
const boxPoints = (s, w) => { const g = i => w[i] || 0;
  return s.pts * g(0) + s.blk * g(1) + s.stl * g(2) + s.ast * g(3) + s.oreb * g(4) + s.dreb * g(5) + s.reb * g(6) + s.pf * g(9) + s.to * g(11) + s.fgm * g(13) + s.fga * g(14) + s.ftm * g(15) + s.fta * g(16) + s.tpm * g(17) + s.tpa * g(18); };
export function readBox(sum, w) {
  const out = {};
  (sum.boxscore?.players || []).forEach(t => { const st = t.statistics?.[0]; if (!st) return;
    st.athletes.forEach(a => { const id = Number(a.athlete.id); if (!a.stats?.length) { out[id] = { pts: 0, played: false }; return; }
      const v = k => a.stats[st.keys.indexOf(k)], n = k => Number(v(k)) || 0, m = k => String(v(k) || '0-0').split('-').map(Number);
      const [fgm, fga] = m('fieldGoalsMade-fieldGoalsAttempted'), [tpm, tpa] = m('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), [ftm, fta] = m('freeThrowsMade-freeThrowsAttempted');
      const s = { pts: n('points'), reb: n('rebounds'), oreb: n('offensiveRebounds'), dreb: n('defensiveRebounds'), ast: n('assists'), stl: n('steals'), blk: n('blocks'), to: n('turnovers'), pf: n('fouls'), fgm, fga, tpm, tpa, ftm, fta };
      out[id] = { pts: boxPoints(s, w), played: true, s, min: n('minutes'), on: !!a.active };
    }); });
  return out;
}
export function readPlays(sum, w) { // [{ t, id, v, text, period, clock }] one entry per player credited
  const g = i => w[i] || 0, out = [];
  (sum.plays || []).forEach(p => { const ids = (p.participants || []).map(x => Number(x.athlete?.id)), type = String(p.type?.text || ''), x = p.text || '', q = p.period?.number || 1, add = (id, v) => { if (id && v) out.push({ t: Date.parse(p.wallclock), id, v, text: x.replace(/ 's /g, "'s "), period: q, clock: p.clock?.displayValue || '' }); };
    if (/^Free Throw/.test(type)) add(ids[0], / makes /.test(x) ? g(0) + g(15) + g(16) : g(16));
    else if (p.shootingPlay) {
      const three = p.pointsAttempted === 3 || p.scoreValue === 3, miss = g(14) + (three ? g(18) : 0);
      if (p.scoringPlay) { add(ids[0], p.scoreValue * g(0) + g(13) + miss + (three ? g(17) : 0)); if (/assists\)/.test(x)) add(ids[1], g(3)); }
      else { add(ids[0], miss); if (/ blocks /.test(x)) add(ids[1], g(1)); }
    } else if (/Rebound/.test(type)) add(ids[0], g(6) + (/Offensive/.test(type) ? g(4) : g(5)));
    else if (/Turnover|Traveling/i.test(type) || /turnover/i.test(x)) { add(ids[0], g(11)); if (/steals\)/.test(x)) add(ids[1], g(2)); }
  });
  return out.filter(e => e.t);
}
const clockTrack = sum => (sum.plays || []).filter(p => p.wallclock).map(p => [Date.parse(p.wallclock), left(p.period?.number || 1, p.clock?.displayValue)]);

export default function (env) {
  const { $, rows, meta, MY, P, setParams, txt, teamName, abbr, pairCols, ev, weekProj, placeTip, ftCol, onTick } = env;
  const f0 = v => d3.format(',')(Math.round(v)), sg = v => (v > 0 ? '+' : '−') + Math.abs(v), pct = v => Math.round(100 * v) + '%';
  const X = { day: null, games: new Map(), box: new Map(), plays: new Map(), track: new Map(), final: new Set(), at: 0, fail: 0, seen: new Map() }; let busy = false, timer = null, n = 0;
  const w = () => Object.fromEntries((meta().scoring || []).map(([i, v]) => [i, v]));
  const starters = t => rows('players').filter(p => p.team_id === t && !['BE', 'IR'].includes(p.slot)).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  const gameOf = p => X.games.get(norm(p.nba_team)), boxOf = p => { const g = gameOf(p); return g && X.box.get(g.id)?.[p.player_id]; };
  const expect = p => (p.status === 'OUT' ? 0 : p.status === 'DTD' ? 0.75 : 1) * (ev(p.player_id) || 0);
  const oppOf = t => rows('matchups').find(m => m.week === meta().week && m.team_id === t)?.opp_id;
  const plays = p => rows('nba_schedule').some(g => g.day === meta().today_day && g.nba_team === p.nba_team);
  const ready = () => X.at > 0 && X.day === meta().today;

  // a team right now: today's points, the week so far, what is still expected
  function team(t) {
    const m = meta(), ps = starters(t), today = d3.sum(ps, p => boxOf(p)?.pts || 0), pulled = rows('daily').find(d => d.team_id === t && d.day === m.today_day)?.points || 0;
    const base = (rows('matchups').find(x => x.week === m.week && x.team_id === t)?.pts || 0) - pulled, later = d3.sum(Object.entries(weekProj(t) || {}), ([d, v]) => (Number(d) > m.today_day ? v : 0));
    const rem = d3.sum(ps, p => { const g = gameOf(p); return g ? expect(p) * g.left : 0; });
    return { t, ps, today, base, pulled: base + pulled, later, pts: base + today, rem, final: base + today + rem + later, live: ps.filter(p => gameOf(p)?.state === 'in').length, togo: ps.filter(p => gameOf(p)?.state === 'pre' && p.status !== 'OUT').length };
  }
  const winp = (a, b, ra, rb) => phi((a - b) / Math.sqrt((0.2 * ra) ** 2 + (0.2 * rb) ** 2 + 100));
  function pair(a) { const A = team(a), B = team(oppOf(a)); return { A, B, win: winp(A.final, B.final, A.rem + A.later, B.rem + B.later) }; }

  async function get(u) { const c = new AbortController(), k = setTimeout(() => c.abort(), 12000); try { const r = await fetch(API + u, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(k); } }
  async function tick(force) {
    if (busy || document.hidden || !meta() || !(meta().scoring || []).length) return;
    busy = true;
    try {
      const day = meta().today, sb = await get('scoreboard?dates=' + day.replace(/-/g, ''));
      if (X.day !== day) { X.day = day; [X.games, X.box, X.plays, X.track, X.final, X.seen].forEach(c => c.clear()); }
      const list = (sb.events || []).map(e => { const c = e.competitions[0], s = e.status, st = s.type.state, tm = c.competitors.map(q => ({ a: norm(q.team.abbreviation), s: Number(q.score) || 0, home: q.homeAway === 'home' })).sort((q) => (q.home ? 1 : -1));
        return { id: e.id, state: st, tm, tip: Date.parse(e.date), off: /postponed|canceled/i.test(s.type.name || s.type.description || ''), left: st === 'pre' ? 1 : st === 'post' ? 0 : left(s.period, s.displayClock), label: st === 'pre' ? new Date(e.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' }) : st === 'post' ? 'Final' : /half/i.test(s.type.description || '') ? 'Halftime' : (s.period > 4 ? 'OT' : 'Q' + s.period) + ' ' + s.displayClock }; });
      X.games.clear(); list.forEach(g => { if (g.off) g.left = 0; g.tm.forEach(q => X.games.set(q.a, g)); });
      const on = env.tab() === 'live', a = on ? sel() : MY(), need = new Set([a, oppOf(a), MY(), oppOf(MY())].flatMap(t => starters(t).map(p => gameOf(p)?.id)));
      const want = list.filter(g => g.state !== 'pre' && !X.final.has(g.id) && (need.has(g.id) || (on && (force || n % 4 === 0 || !X.box.has(g.id)))));
      const got = await Promise.allSettled(want.map(async g => { const s = await get('summary?event=' + g.id), k = w(); X.box.set(g.id, readBox(s, k)); X.plays.set(g.id, readPlays(s, k)); X.track.set(g.id, clockTrack(s)); if (g.state === 'post') X.final.add(g.id); }));
      if (want.length && got.every(r => r.status === 'rejected')) throw got[0].reason;
      X.at = Date.now(); X.fail = 0; n++;
    } catch { X.fail++; }
    busy = false; onTick(); if (env.tab() === 'live') draw();
  }
  const anyLive = () => [...X.games.values()].some(g => g.state === 'in'), soon = () => [...X.games.values()].some(g => g.state === 'pre' && g.tip - Date.now() < 3e5);
  function plan() { clearTimeout(timer); const on = env.tab() === 'live', gap = X.fail ? 30 : anyLive() || soon() ? (on ? 15 : 60) : on ? 60 : 300; timer = setTimeout(async () => { await tick(); plan(); }, gap * 1000); }
  document.addEventListener('visibilitychange', async () => { if (!document.hidden && Date.now() - X.at > 10000) { await tick(); plan(); } });

  const sel = () => { const t = Number(P().lteam); return rows('teams').some(q => q.team_id === t) ? t : MY(); };

  // ---- win chance through the day, rebuilt from the play-by-play
  function curve(M) {
    const side = new Map([...M.A.ps.map(p => [p.player_id, 0]), ...M.B.ps.map(p => [p.player_id, 1])]), T = [M.A, M.B];
    const evs = [...X.plays.values()].flat().filter(e => side.has(e.id)).sort((a, b) => a.t - b.t);
    const gs = [...new Set(T.flatMap(q => q.ps.map(gameOf)).filter(g => g && g.state !== 'pre'))].map(g => ({ g, tr: X.track.get(g.id) || [], i: 0 })).filter(q => q.tr.length); if (!gs.length) return [];
    const t0 = d3.min(gs, q => q.tr[0][0]), t1 = Math.max(d3.max(gs, q => q.tr[q.tr.length - 1][0]), t0 + 6e4), N = 160, pts = [0, 0], out = []; let k = 0;
    for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; while (k < evs.length && evs[k].t <= t) { pts[side.get(evs[k].id)] += evs[k].v; k++; }
      const lf = new Map(); gs.forEach(q => { while (q.i < q.tr.length && q.tr[q.i][0] <= t) q.i++; lf.set(q.g.id, q.i ? q.tr[q.i - 1][1] : 1); });
      const r = T.map(q => d3.sum(q.ps, p => { const g = gameOf(p); return g && !g.off ? expect(p) * (lf.get(g.id) ?? 1) : 0; })), fin = T.map((q, j) => q.base + pts[j] + r[j] + q.later);
      out.push({ t, a: T[0].base + pts[0], b: T[1].base + pts[1], w: winp(fin[0], fin[1], r[0] + T[0].later, r[1] + T[1].later) }); }
    out[out.length - 1] = { t: t1, a: M.A.pts, b: M.B.pts, w: M.win }; // the box score has the last word
    return out;
  }
  const hm = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' });
  function chart(box, M, cols) {
    const c = curve(M); box.replaceChildren(); if (c.length < 2) { box.append(txt('p', 'The win chance line starts when the first of these players tips off.', 'fx-note')); return; }
    const W = Math.max(280, box.clientWidth || 420), H = 190, m = { t: 12, r: 46, b: 24, l: 38 }, x = d3.scaleLinear([c[0].t, c[c.length - 1].t], [m.l, W - m.r]), y = d3.scaleLinear([0, 1], [H - m.b, m.t]), last = c[c.length - 1];
    const s = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', `${teamName(M.A.t)} win chance today, from ${pct(c[0].w)} to ${pct(last.w)}`);
    s.append('g').selectAll('line').data([0, .25, .5, .75, 1]).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).attr('stroke', d => (d === .5 ? 'var(--chart-ref)' : 'var(--chart-grid)')).attr('stroke-dasharray', d => (d === .5 ? '3 3' : null));
    s.append('g').selectAll('text').data([0, .5, 1]).join('text').attr('x', m.l - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').attr('fill', 'var(--color-fg-muted)').style('font-size', '12px').text(pct);
    const span = last.t - c[0].t, step = [6e5, 18e5, 36e5, 72e5, 108e5].find(q => span / q <= (W < 380 ? 4 : 5)) || 144e5, times = d3.range(Math.ceil(c[0].t / step) * step, last.t + 1, step); // round clock times
    s.append('g').selectAll('text').data(times).join('text').attr('x', x).attr('y', H - 6).attr('text-anchor', 'middle').attr('fill', 'var(--color-fg-muted)').style('font-size', '12px').text(hm);
    s.append('path').attr('d', d3.line().x(p => x(p.t)).y(p => y(p.w))(c)).attr('fill', 'none').attr('stroke', cols[0]).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round');
    s.append('circle').attr('cx', x(last.t)).attr('cy', y(last.w)).attr('r', 4).attr('fill', cols[0]).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5);
    s.append('text').attr('x', x(last.t) + 8).attr('y', y(last.w)).attr('dy', '0.32em').attr('fill', 'var(--color-fg)').style('font-size', '14px').style('font-weight', 600).text(pct(last.w));
    const tip = txt('div', null, 'fx-tip'), cr = s.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke', 'var(--chart-muted)').attr('visibility', 'hidden'); box.append(tip);
    s.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent').on('pointermove pointerdown', e => { const t = x.invert(d3.pointer(e)[0]), p = c[Math.max(0, Math.min(c.length - 1, d3.bisector(q => q.t).left(c, t)))]; cr.attr('x1', x(p.t)).attr('x2', x(p.t)).attr('visibility', 'visible'); tip.replaceChildren(txt('div', hm(p.t), 'd'), txt('div', pct(p.w) + ' to win'), txt('div', f0(p.a) + ' to ' + f0(p.b))); placeTip(tip, box, e); }).on('pointerleave', () => { tip.style.opacity = 0; cr.attr('visibility', 'hidden'); });
  }

  // ---- the page
  const short = s => { const q = s.split(' '); return q.length > 1 ? q[0][0] + '. ' + q.slice(1).join(' ') : s; };
  function who(p, cls) {
    const d = txt('div', null, 'pl ' + cls), g = p && gameOf(p), b = p && boxOf(p); if (!p) { d.append(txt('span', 'Empty', 'nm')); d.classList.add('off'); return d; }
    const nm = txt('span', null, 'nm'); nm.append(txt('span', p.player, 'full'), txt('span', short(p.player), 'short')); nm.title = p.player;
    const us = norm(p.nba_team), i = g ? g.tm.findIndex(q => q.a === us) : -1, st = txt('span', null, 'st');
    if (!ready()) st.textContent = plays(p) ? 'Plays today' : 'No game today';
    else if (!g || g.off) { st.textContent = g ? 'Postponed' : 'No game today'; d.classList.add('off'); }
    else { const me = g.tm[i], op = g.tm[1 - i]; if (g.state === 'in') { d.classList.add('in'); st.append(txt('b', g.label)); st.append(` ${us} ${me.s}–${op.s}`, txt('span', ' ' + op.a, 'full')); } else st.textContent = g.state === 'pre' ? `${g.label} ${me.home ? 'vs' : 'at'} ${op.a}` : `Final ${us} ${me.s}–${op.s} ${op.a}`; }
    const s = b?.s, ln = s ? [s.pts + ' pts', s.reb + ' reb', s.ast + ' ast', s.stl && s.stl + ' stl', s.blk && s.blk + ' blk', s.to && s.to + ' to', `${s.fgm}/${s.fga} fg`].filter(Boolean).join(', ') : p.status === 'OUT' && g ? 'Out' : p.status === 'DTD' && g?.state === 'pre' ? 'Day-to-day' : g && g.state !== 'pre' && b && !b.played ? (g.state === 'post' ? "Didn't play" : 'Not in yet') : '';
    d.append(nm, st, txt('span', ln, 'ln')); return d;
  }
  function score(p, cls) {
    const d = txt('div', null, 'sc ' + cls); if (!p) return d; const g = gameOf(p), b = boxOf(p), go = g && !g.off && g.state !== 'pre', pts = b?.pts || 0;
    const big = txt('b', go ? String(Math.round(pts)) : '–'), old = X.seen.get(p.player_id); if (go) { if (old != null && old !== pts) big.className = pts > old ? 'rise' : 'fall'; X.seen.set(p.player_id, pts); }
    d.append(big); if (g && !g.off && g.state !== 'post' && p.status !== 'OUT') { const s = txt('span', 'proj ' + Math.round(pts + expect(p) * g.left)); s.title = 'Points so far plus his usual rate for the time left'; d.append(s); }
    return d;
  }
  function draw() {
    const host = $('#live-body'); if (!host || !meta()) return;
    const m = meta(), a = sel(), b = oppOf(a), pick = $('#live-pick'), feedTop = $('.fx-feed')?.scrollTop || 0;
    const pairs = rows('matchups').filter(x => x.week === m.week && x.home).map(x => (x.opp_id === MY() ? [x.opp_id, x.team_id] : [x.team_id, x.opp_id])).sort((p, q) => (q[0] === MY()) - (p[0] === MY()));
    if (pick.options.length !== pairs.length) pick.replaceChildren(...pairs.map(([x, y]) => new Option(`${teamName(x)} vs ${teamName(y)}`, x)));
    pick.value = String(pairs.find(q => q.includes(a))?.[0]);
    // status line
    const gs = [...new Set(X.games.values())], c = s => gs.filter(g => g.state === s && !g.off).length, bar = $('#live-status'); bar.replaceChildren();
    if (!(m.scoring || []).length) bar.append('Live scoring starts after the next site update.');
    else if (!ready()) bar.append(X.fail ? "ESPN's live scores aren't loading. Trying again every 30 seconds." : 'Loading live scores…');
    else { const dot = txt('i', null, 'dot' + (c('in') && !X.fail ? ' on' : '')), age = Math.round((Date.now() - X.at) / 1000); bar.append(dot, txt('b', c('in') ? 'Live' : c('pre') ? 'Waiting for tip-off' : gs.length ? "Today's games are done" : 'No NBA games today'), ' ' + [c('in') && c('in') + (c('in') === 1 ? ' game on' : ' games on'), c('pre') && c('pre') + ' to come', c('post') && c('post') + ' final'].filter(Boolean).join(', ') + '. ', txt('span', X.fail ? 'Lost contact with ESPN, last updated ' + hm(X.at) : 'Updated ' + (age < 5 ? 'just now' : age + ' s ago'), 'muted')); bar.lastChild.id = 'live-age'; }
    host.replaceChildren(); if (b == null) { host.append(txt('p', 'No matchup this week.', 'fx-note')); return; }
    const M = pair(a), cols = pairCols(a, b);

    // lineups, slot against slot
    const card = txt('div', null, 'fx-card fx-wide fx-live-main'), top = txt('div', null, 'fx-vs-top');
    [[M.A, 'a', cols[0]], [M.B, 'b', cols[1]]].forEach(([q, k, col]) => { const d = txt('div', null, k); d.style.borderColor = col; d.append(txt('span', teamName(q.t), 'n'), txt('b', ready() ? f0(q.today) : '–'), txt('span', 'today', 'l'), txt('span', ready() ? `${f0(q.pts)} this week, on pace for ${f0(q.final)}` : `${f0(q.pulled)} this week at the last update`, 'w'), txt('span', !ready() ? '' : [q.live && q.live + ' playing now', q.togo && q.togo + ' still to play'].filter(Boolean).join(', ') || 'Nobody left today', 'w')); top.append(d); });
    const vs = txt('div', null, 'fx-vs'), slots = ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F', 'UTIL', 'UTIL', 'UTIL'], qa = M.A.ps.slice(), qb = M.B.ps.slice(), take = (q, s) => { const i = q.findIndex(p => p.slot === s); return i < 0 ? null : q.splice(i, 1)[0]; };
    slots.forEach(s => { const x = take(qa, s), y = take(qb, s), r = txt('div', null, 'row'); r.append(who(x, 'a'), score(x, 'a'), txt('div', s, 'slot'), score(y, 'b'), who(y, 'b')); vs.append(r); });
    card.append(top, vs);
    const bench = t => rows('players').filter(p => p.team_id === t && p.slot === 'BE' && (boxOf(p)?.played)).sort((p, q) => boxOf(q).pts - boxOf(p).pts), ba = bench(a), bb = bench(b);
    if (ba.length || bb.length) card.append(txt('p', 'On the bench today: ' + [[a, ba], [b, bb]].filter(q => q[1].length).map(([t, l]) => `${abbr(t)} ${l.map(p => p.player + ' ' + Math.round(boxOf(p).pts)).join(', ')}`).join('. ') + '.', 'fx-note'));

    // win chance and the play feed
    const side = txt('div', null, 'fx-live-side'), wc = txt('div', null, 'fx-card fx-wide'), cb = txt('div', null, 'fx-chart'); wc.append(txt('h3', teamName(a) + ', chance to win the week')); wc.append(cb);
    const fc = txt('div', null, 'fx-card fx-wide'), own = new Map([...M.A.ps.map(p => [p.player_id, [p, 0]]), ...M.B.ps.map(p => [p.player_id, [p, 1]])]);
    fc.append(txt('h3', 'Play by play')); const feed = [...X.plays.values()].flat().filter(e => own.has(e.id)).sort((p, q) => q.t - p.t).slice(0, 60), ul = txt('ol', null, 'fx-feed');
    feed.forEach(e => { const [p, s] = own.get(e.id), li = txt('li'), d = txt('div'); li.style.borderColor = cols[s]; const own1 = e.text.startsWith(p.player), ln = txt('span', null, 't'); ln.append(txt('b', p.player), own1 ? e.text.slice(p.player.length) : ': ' + e.text); d.append(ln, txt('span', `${e.period > 4 ? 'OT' : 'Q' + e.period} ${e.clock}, ${abbr(p.team_id)}`, 'w')); li.append(txt('span', sg(e.v), 'v ' + (e.v > 0 ? 'up' : 'down')), d); ul.append(li); });
    fc.append(feed.length ? ul : txt('p', 'Every play that scores for either lineup shows up here.', 'fx-note')); side.append(wc, fc);
    const grid = txt('div', null, 'fx-live-grid'); grid.append(card, side); host.append(grid); chart(cb, M, cols); ul.scrollTop = feedTop;

    // the rest of the league, and the NBA scores behind it all
    if (!ready()) return; // nothing below is worth showing without live scores
    host.append(txt('h2', 'Every matchup', 'fx-sec')); const all = txt('div', null, 'fx-live-all');
    pairs.forEach(([x, y]) => { const q = pair(x), bt = document.createElement('button'); bt.type = 'button'; bt.className = 'fx-card' + (x === a || y === a ? ' sel' : ''); bt.setAttribute('aria-pressed', String(x === a || y === a));
      [[q.A, q.win], [q.B, 1 - q.win]].forEach(([k, v]) => { const r = txt('span', null, 'r' + (k.pts < Math.max(q.A.pts, q.B.pts) ? ' behind' : '')), dt = document.createElement('i'); dt.className = 'fx-tdot'; dt.style.background = ftCol(k.t); r.append(dt, txt('span', teamName(k.t), 'n'), txt('b', f0(k.pts)), txt('span', '+' + f0(k.today) + ' today', 'd'), txt('span', pct(v), 'p')); bt.append(r); });
      bt.addEventListener('click', () => { setParams({ lteam: x }); tick(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }); all.append(bt); });
    host.append(all);
    if (gs.length) { host.append(txt('h2', 'NBA games today', 'fx-sec')); const g2 = txt('div', null, 'fx-live-nba'), mine = new Set(M.A.ps.map(p => gameOf(p)?.id)), theirs = new Set(M.B.ps.map(p => gameOf(p)?.id));
      gs.sort((p, q) => ({ in: 0, pre: 1, post: 2 })[p.state] - ({ in: 0, pre: 1, post: 2 })[q.state] || p.tip - q.tip).forEach(g => { const d = txt('div', null, 'fx-card g ' + g.state), cnt = k => k.ps.filter(p => gameOf(p)?.id === g.id).length; d.append(txt('span', g.off ? 'Postponed' : g.label, 'h')); g.tm.forEach((q, i) => { const r = txt('span', null, 'r' + (g.state === 'post' && q.s < g.tm[1 - i].s ? ' behind' : '')); r.append(txt('span', q.a), txt('b', g.state === 'pre' ? '' : String(q.s))); d.append(r); }); if (mine.has(g.id) || theirs.has(g.id)) d.append(txt('span', [cnt(M.A) && `${abbr(a)} ${cnt(M.A)}`, cnt(M.B) && `${abbr(b)} ${cnt(M.B)}`].filter(Boolean).join(', ') + ' playing', 'd')); g2.append(d); }); host.append(g2); }
  }
  $('#live-pick').addEventListener('change', e => { const t = Number(e.target.value), o = oppOf(t); setParams({ lteam: o === MY() ? o : t }); tick(true); });
  setInterval(() => { const s = $('#live-age'); if (s && !document.hidden && !X.fail && ready()) s.textContent = 'Updated ' + Math.round((Date.now() - X.at) / 1000) + ' s ago'; }, 1000);
  return {
    draw, // drawing the page; the timer does the rest
    async wake() { if (!meta()) return; if (Date.now() - X.at > 10000) await tick(true); plan(); },
    now(t) { return ready() && !X.fail && [...X.games.values()].some(g => g.state !== 'pre') ? { ...pair(t), on: anyLive() } : null; }, // for the scoreboard on every page
  };
}
