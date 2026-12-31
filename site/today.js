// "Today" panel at the top of My team: who to start, what changed on the injury list, best add/drop.
// It uses the same expected points, day-to-day discount and best-lineup rule as the rest of the site.
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F', 'UTIL', 'UTIL', 'UTIL'];
const FITS = { PG: ['PG'], SG: ['SG'], SF: ['SF'], PF: ['PF'], C: ['C'], G: ['PG', 'SG'], F: ['SF', 'PF'], UTIL: null };
const IR_SPOTS = 2;
const starting = p => p.slot !== 'BE' && p.slot !== 'IR';
const fits = (p, s) => !FITS[s] || FITS[s].some(x => p.positions.split(',').includes(x));

// Seat the chosen players, leaving each in his current slot where possible so there are few moves to make.
export function seat(list) {
  const at = new Array(SLOTS.length).fill(null), rest = [];
  list.forEach(p => { const k = starting(p) ? SLOTS.findIndex((s, i) => s === p.slot && !at[i]) : -1; if (k >= 0) at[k] = p; else rest.push(p); });
  const place = (p, seen) => {
    for (let k = 0; k < SLOTS.length; k++) if (!seen[k] && !at[k] && fits(p, SLOTS[k])) { at[k] = p; return true; }
    for (let k = 0; k < SLOTS.length; k++) { if (seen[k] || !fits(p, SLOTS[k])) continue; seen[k] = true; if (place(at[k], seen)) { at[k] = p; return true; } }
    return false;
  };
  rest.forEach(p => place(p, []));
  return at;
}

const MARGIN = 1.5; // never suggest dropping someone more than this many points a game better than the player coming in
const DTD_DAYS = 4; // a day-to-day player is discounted for this many days, then counted in full
const weigh = (p, d, today, aw) => (p.status === 'DTD' && p.slot !== 'IR' && d > today + DTD_DAYS ? 1 : aw(p));

// A player on IR who is no longer listed as out blocks every add and trade. Find the best way to activate each one.
export function activate(ctx) {
  const { plays, val, aw, bestSum, isC, from, weekEnd, canToday, today, rosterMax, centerMax } = ctx;
  let mine = ctx.mine; const steps = [];
  const sum = l => { let t = 0; for (let d = from; d <= weekEnd + 7; d++) if (d !== today || canToday) t += bestSum(l.filter(p => aw(p) > 0 && plays(p.nba_team, d)).map(p => ({ positions: p.positions, v: val(p) * weigh(p, d, today, aw) }))); return t; };
  ctx.mine.filter(p => p.slot === 'IR' && p.status !== 'OUT').sort((a, b) => val(b) - val(a)).forEach(b => {
    const act = { ...b, slot: 'BE', keep: true }, others = mine.filter(p => p.player_id !== b.player_id), active = others.filter(p => p.slot !== 'IR'), full = active.length >= rosterMax, was = sum(mine), nC = active.filter(isC).length + (isC(b) ? 1 : 0);
    const opts = (full ? active.filter(x => !x.keep && val(x) <= val(b) + MARGIN) : [null]).filter(x => nC - (x && isC(x) ? 1 : 0) <= centerMax)
      .map(x => { const l = others.filter(p => p !== x).concat(act); return { x, l, gain: sum(l) - was }; }).sort((p, q) => q.gain - p.gain);
    if (!opts.length) { steps.push({ player: b, drop: null, gain: 0, stuck: true }); return; }
    mine = opts[0].l; steps.push({ player: b, drop: opts[0].x, gain: opts[0].gain });
  });
  return { mine, steps };
}

// Best add/drop pairs from now to the end of next week. ctx: { mine, free, plays, val, aw, bestSum, isC, from, weekEnd, canToday, today, rosterMax, centerMax }
export function bestSwaps(ctx) {
  const { mine, free, plays, val, aw, bestSum, isC, from, weekEnd, canToday, today, rosterMax, centerMax } = ctx;
  const days = []; for (let d = from; d <= weekEnd + 7; d++) days.push(d);
  const it = d => p => ({ positions: p.positions, v: val(p) * weigh(p, d, today, aw) }), active = mine.filter(p => p.slot !== 'IR'), room = active.length < rosterMax;
  const sum = (list, d) => bestSum(list.filter(p => aw(p) > 0 && plays(p.nba_team, d)).map(it(d)));
  const base = new Map(days.map(d => [d, sum(mine, d)])), nC = active.filter(isC).length;
  const drops = active.filter(p => p.status !== 'OUT' && !p.keep); // keep = just brought off IR
  return free.filter(p => p.status !== 'OUT').map(a => {
    let best = null;
    (room ? [null] : drops.filter(x => val(x) <= val(a) + MARGIN)).forEach(x => {
      if (nC - (x && isC(x) ? 1 : 0) + (isC(a) ? 1 : 0) > centerMax) return;
      let now = 0, next = 0; const after = mine.filter(p => p !== x).concat(a), without = x ? mine.filter(p => p !== x) : mine;
      days.forEach(d => { const late = d === today && (!canToday || a.fantasy_team === 'Waivers'); const g = sum(late ? without : after, d) - base.get(d); if (d <= weekEnd) now += g; else next += g; });
      if (!best || now + next > best.now + best.next) best = { add: a, drop: x, now, next };
    });
    return best;
  }).filter(r => r && r.now + r.next > 1).sort((p, q) => q.now + q.next - p.now - p.next);
}

export default function (env) {
  const { d3, rows, meta, MY, txt, tile, makeTable, nameCell, dayLbl, plays, val, aw, isC, bestLineup, lineupSum, projDay, teamName, r1, openPlayer, status, tipOf, riseTag, rising, limits } = env;
  const cache = { key: null, swaps: null };
  const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' });
  const word = s => ({ OUT: 'out', DTD: 'day-to-day', Healthy: 'healthy' }[s] || s.toLowerCase());
  const bad = s => (s === 'OUT' ? 2 : s === 'DTD' ? 1 : 0);
  return function drawToday(host) {
    host.replaceChildren();
    const m = meta(), my = MY(), mine = rows('players').filter(p => p.team_id === my), sched = rows('nba_schedule');
    const tip = tipOf(m.today_day), hasToday = sched.some(g => g.day === m.today_day), locked = !hasToday || Date.now() >= tip;
    let day = m.today_day; if (locked) { day++; while (day < m.today_day + 8 && !sched.some(g => g.day === day)) day++; }
    const isToday = day === m.today_day, when = isToday ? 'today' : dayLbl(day);
    const opp = (rows('week_board').find(r => r.team_id === my) || {}).opp_id, tp = rows('team_power').find(r => r.team_id === my) || {}, left = limits.adds - (tp.adds_used ?? 0);
    const game = p => sched.find(g => g.day === day && g.nba_team === p.nba_team);

    const items = mine.filter(p => aw(p) > 0 && plays(p.nba_team, day)).map(p => ({ ...p, v: val(p) * aw(p) }));
    const best = bestLineup(items), now = items.filter(starting), total = d3.sum(best, p => p.v), gain = total - d3.sum(now, p => p.v);
    const tiles = txt('div', null, 'tiles'), dayTip = tipOf(day);
    tiles.append(tile(isToday ? 'Lineup and moves lock today' : (hasToday ? 'Today is locked. Next lock ' : 'No games today. Next lock ') + dayLbl(day), txt('b', clock(dayTip))),
      tile('Your best lineup, ' + when, txt('b', String(Math.round(total)))));
    if (opp && day <= m.week_end_day) tiles.append(tile(teamName(opp) + ', ' + when, txt('b', String(Math.round(projDay(opp, day))))));
    tiles.append(tile('Starts to fill', txt('b', best.length + ' / ' + SLOTS.length)), tile('Adds left this week', txt('b', String(left), left <= 1 ? 'down' : '')));
    // the tiles go under the advice: what to do is the point of this page

    // ---- who to start ----
    const grid = txt('div', null, 'fx-today'), a = txt('div'), b = txt('div'); grid.append(a, b); host.append(grid);
    a.append(txt('h3', 'Who to start ' + when, 'fx-ct'));
    const seats = seat(best), inIds = new Set(best.map(p => p.player_id)), sit = now.filter(p => !inIds.has(p.player_id)), come = best.filter(p => !starting(p));
    const moves = seats.map((p, i) => [p, SLOTS[i]]).filter(([p, s]) => p && p.slot !== s);
    if (!best.length) a.append(txt('p', 'None of your available players has a game.', 'fx-note'));
    else {
      const line = txt('p', null, 'fx-do');
      if (gain < 0.05) line.append(txt('b', 'Your lineup is already set right.', 'up'));
      else line.append(txt('b', '+' + Math.round(gain) + ' points to gain. ', 'up'), 'Start ' + come.map(p => p.player).join(', ') + (sit.length ? ' and sit ' + sit.map(p => p.player).join(', ') : '') + '.');
      a.append(line);
      const { table, tbody } = makeTable([['slot', 'Slot'], ['player', 'Player'], ['exp', 'Expected', 'num']].concat(gain >= 0.05 ? [['move', 'Change']] : [])); table.classList.add('fx-click', 'fx-lineup', 'fx-today-lineup');
      seats.forEach((p, i) => { const tr = document.createElement('tr'); tr.append(txt('td', SLOTS[i], 'muted'));
        if (!p) return;
        const g = game(p); tr.dataset.pid = p.player_id;
        const mv = gain >= 0.05 && p.slot !== SLOTS[i] ? (p.slot === 'BE' ? 'From bench' : 'From ' + p.slot) : '';
        tr.append(nameCell(p.player, p.nba_team, p.status, p.nba_team + (g ? (g.home ? ' vs ' : ' @ ') + g.opp : '') + (p.status === 'DTD' ? ' · day-to-day' : '')), txt('td', String(r1(p.v)), 'num')); if (gain >= 0.05) tr.append(txt('td', mv, mv ? 'warn' : 'muted')); tbody.append(tr); });
      a.append(table);
      const empty = SLOTS.filter((s, i) => !seats[i]);
      if (empty.length) a.append(txt('p', empty.length + (empty.length > 1 ? ' slots stay' : ' slot stays') + ' empty (' + empty.join(', ') + '): nobody else who can fill them has a game.', 'fx-note'));
      const bench = items.filter(p => !inIds.has(p.player_id)), dtd = best.filter(p => p.status === 'DTD');
      if (bench.length) a.append(txt('p', 'Playing but not worth a slot: ' + bench.map(p => p.player + ' (' + r1(p.v) + ')').join(', ') + '.', 'fx-note'));
      if (dtd.length) a.append(txt('p', dtd.map(p => p.player).join(' and ') + (dtd.length > 1 ? ' are' : ' is') + ' day-to-day (counted at 75%). You can\'t swap after the first tip, so check the news before ' + clock(dayTip) + '.', 'fx-warn-line'));
    }

    // ---- injuries ----
    b.append(txt('h3', 'Injury changes, last 3 days', 'fx-ct'));
    const irUsed = mine.filter(p => p.slot === 'IR').length, stash = mine.filter(p => p.slot !== 'IR' && p.status === 'OUT');
    stash.slice(0, Math.max(0, IR_SPOTS - irUsed)).forEach(p => b.append(txt('p', p.player + ' is out and you have an open IR spot. Move him there to free a roster spot.', 'fx-warn-line')));
    const own = new Map(rows('players').map(p => [p.player_id, p])), st = status() || { log: [], since: null };
    const log = st.log.filter(x => { const p = own.get(x.id); return p && (p.team_id === my || p.team_id === opp) && Date.now() - x.t < 3 * 864e5; }).sort((x, y) => (own.get(y.id).team_id === my) - (own.get(x.id).team_id === my) || y.t - x.t);
    // one line per player: where he started and where he is now, so three changes don't take three rows
    const seen = new Map(); log.forEach(x => { const o = seen.get(x.id); if (!o) seen.set(x.id, { ...x }); else o.from = x.from; });
    const list1 = [...seen.values()].filter(x => x.from !== x.to);
    if (list1.length) [[my, 'Yours'], [opp, opp ? teamName(opp) : '']].forEach(([id, label]) => { const xs = list1.filter(x => own.get(x.id).team_id === id); if (!id || !xs.length) return;
      const ul = txt('ul', null, 'fx-inj'); xs.forEach(x => { const li = txt('li'), l = txt('span'); l.append(txt('b', own.get(x.id).player), ' ' + word(x.from) + ' to ', txt('span', word(x.to), bad(x.to) > bad(x.from) ? 'down' : 'up')); li.append(l, txt('span', new Date(x.t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' }), 'when')); ul.append(li); });
      b.append(txt('h4', label, 'fx-inj-h'), ul); });
    else b.append(txt('p', 'No changes for you or ' + (opp ? teamName(opp) : 'your opponent') + (st.since && Date.now() - st.since < 3 * 864e5 ? ' since tracking began ' + dayLbl(Math.floor((st.since - Date.UTC(2026, 9, 19, 5)) / 864e5)) : ' in the last 3 days') + '.', 'fx-note'));
    [[my, 'Yours'], [opp, opp ? teamName(opp) : '']].forEach(([id, label]) => { if (!id) return;
      const hurt = rows('players').filter(p => p.team_id === id && bad(p.status)).sort((x, y) => val(y) - val(x)); const p = txt('p', null, 'fx-hurt'); p.append(txt('b', label + ' now: '), hurt.length ? hurt.map(x => x.player + ' (' + word(x.status) + ')').join(', ') : 'everyone healthy'); b.append(p); });

    // ---- add/drop ----
    const up = rising().slice(0, 4);
    if (up.length) { const p = txt('p', null, 'fx-hurt'); p.append(txt('b', 'Free agents with rising minutes: '), up.map(r => r.p.player + ' (' + Math.round(r.m3) + ' min' + (r.up == null ? '' : ', up ' + Math.round(r.up)) + ')').join(', ') + '. Full list under Moves, Pickups.'); b.append(p); }
    const c = txt('div', null, 'fx-today-add'); a.append(c); const strip = txt('div', null, 'fx-today-strip'); strip.append(tiles); host.append(strip); c.append(txt('h3', 'Best add and drop right now', 'fx-ct'));
    if (left <= 0) { c.append(txt('p', 'You have used all ' + limits.adds + ' adds this week. They reset Monday.', 'fx-note')); return; }
    const key = m.pulled_at + '|' + locked;
    if (cache.key !== key) { cache.key = key; const ctx = { mine, free: rows('player_pool').filter(p => !p.team_id && p.status !== 'OUT').sort((x, y) => val(y) - val(x)).slice(0, 80), plays, val, aw, bestSum: lineupSum, isC, from: locked ? m.today_day + 1 : m.today_day, weekEnd: m.week_end_day, canToday: !locked, today: m.today_day, rosterMax: limits.roster, centerMax: limits.centers }; cache.act = activate(ctx); cache.swaps = bestSwaps({ ...ctx, mine: cache.act.mine }); }
    cache.act.steps.forEach(s => c.append(txt('p', 'First: ' + s.player.player + ' is on IR but no longer listed as out, so ESPN blocks your adds. ' + (s.stuck ? 'Move him off IR or drop him.' : 'Move him off IR' + (s.drop ? ' and drop ' + s.drop.player + ' to make room' : '') + ' (' + (s.gain >= 0 ? '+' : '−') + Math.abs(Math.round(s.gain)) + ' through next week, no add used). The swaps below assume you did that.'), 'fx-warn-line')));
    const list = cache.swaps.slice(0, 6), sg = v => (Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : '') + Math.abs(Math.round(v));
    if (!list.length) { c.append(txt('p', 'No free agent improves your lineup through next week. Keep the add.', 'fx-note')); return; }
    const { table, tbody } = makeTable([['player', 'Add'], ['drop', 'Drop'], ['tot', 'Total', 'num'], ['now', 'This week', 'num'], ['next', 'Next week', 'num'], ['exp', 'Expected', 'num']]); table.classList.add('fx-click');
    list.forEach(r => { const tr = document.createElement('tr'); tr.dataset.pid = r.add.player_id;
      const sub = txt('span', r.add.positions + ' · ' + r.add.nba_team + (r.add.fantasy_team === 'Waivers' ? ' · waivers' : ''), 'sub'), tag = riseTag(r.add); if (tag) sub.append(tag);
      tr.append(nameCell(r.add.player, r.add.nba_team, r.add.status, sub), r.drop ? nameCell(r.drop.player, r.drop.nba_team, r.drop.status, 'Expected ' + r1(val(r.drop))) : txt('td', 'Nobody (open spot)', 'muted'),
        txt('td', sg(r.now + r.next), 'num up'), txt('td', sg(r.now), 'num'), txt('td', sg(r.next), 'num'), txt('td', String(r1(val(r.add))), 'num')); tbody.append(tr); });
    const w = txt('div', null, 'fx-tbl-wrap'); w.append(table); c.append(w);
    c.append(txt('p', 'Points added to your best lineup after the drop, one swap at a time' + (locked ? ', starting tomorrow since today is locked' : '') + '. It never suggests dropping someone clearly better per game than the player you add. The gains don\'t add up if you make several. Waiver players are counted from tomorrow.', 'fx-note'));
    host.onclick = e => { if (e.target.closest('.fx-inline')) return; const tr = e.target.closest('tbody tr[data-pid]'); if (tr) openPlayer(Number(tr.dataset.pid), tr); };
  };
}
