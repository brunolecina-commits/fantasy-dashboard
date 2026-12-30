// Ownership history ("stints") and the draft-day-vs-now comparison. Used by analyze.mjs; writes nothing itself.
import { bestLineup, expected, avgOf } from "./site/lib.js";

const TZ = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const DAY0 = Date.UTC(2026, 9, 19); // day 0 = Oct 19, 2026
const dayOf = iso => { const [y, m, d] = TZ.format(new Date(iso)).split("-").map(Number); return Math.round((Date.UTC(y, m - 1, d) - DAY0) / 864e5); };
export const weekOf = d => d <= 6 ? 1 : Math.floor((d + 7) / 7);
const r1 = x => +x.toFixed(1), sum = a => a.reduce((x, y) => x + y, 0);

export function build({ meta, teams, matchups, daily, players, pool, log, activity, draft, info, games, ev, nbaDays }) {
  const ids = teams.map(t => t.team_id), today = meta.today_day;
  // one record per player: name, NBA team, positions, season line
  const P = {};
  for (const [id, x] of Object.entries(info)) P[id] = { name: x[0], nba: x[1], pos: x[2], avg: x[3], gp: x[4], tot: x[5], proj: x[6], status: x[7] || "Healthy" };
  for (const p of pool) P[p.player_id] = { ...P[p.player_id], name: p.player, nba: p.nba_team, pos: p.positions, avg: p.avg, gp: p.games_played, tot: p.total_pts, proj: p.proj_avg || 0, status: p.status };
  for (const p of players) P[p.player_id] = { ...P[p.player_id], name: p.player, nba: p.nba_team, pos: p.positions, avg: p.avg, gp: p.games_played, proj: p.proj_avg || 0, status: p.status };
  for (const g of log) if (!P[g.player_id]) P[g.player_id] = { name: g.player || String(g.player_id), nba: "", pos: g.positions || "", avg: 0, gp: 0, tot: 0, proj: g.proj_avg || 0, status: "Healthy" };
  for (const p of Object.values(P)) if (p.tot == null) p.tot = r1((p.avg || 0) * (p.gp || 0));
  const idBy = {}; for (const [id, p] of Object.entries(P)) if (!(p.name in idBy) || p.gp) idBy[p.name] = +id;
  const val = id => ev[id]?.ev ?? expected({ games_played: P[id].gp, avg: P[id].avg, proj_avg: P[id].proj }, avgOf((games[id] || []).filter(g => g[2] > 0).slice(-5).map(g => g[1])));

  // ---- stints: replay the draft, then every move in order
  const evs = {}; for (const a of activity) (evs[a.event] = evs[a.event] || []).push(a);
  const order = Object.values(evs).sort((a, b) => a[0].time < b[0].time ? -1 : 1);
  const stints = [], open = {};
  const start = (id, team, day, how, extra) => { const s = { id, team, from: Math.max(1, day), d: day, to: null, how, ...extra, g: 0, pts: 0, bg: 0, bpts: 0 }; stints.push(s); open[id] = s; return s; };
  const end = (id, day, out, extra) => { const s = open[id]; if (!s) return; s.to = day; s.out = out; Object.assign(s, extra); delete open[id]; };
  for (const [ov, rd, , team, id] of draft) start(id, team, 0, "Draft", { pick: ov, round: rd });
  const nTrades = {}, nAdds = {}, trades = [];
  for (const e of order) {
    const day = dayOf(e[0].time), tr = e.filter(a => a.kind === "Trade");
    if (tr.length) trades.push({ day, sides: [...new Set(tr.flatMap(a => [a.from_id, a.to_id]))].map(t => ({ team: t, got: tr.filter(a => a.to_id === t).map(a => a.player) })) });
    for (const a of e) {
      const id = idBy[a.player]; if (id == null) continue;
      if (a.kind === "Trade") {
        const got = tr.filter(x => x.to_id === a.from_id).map(x => x.player), gave = tr.filter(x => x.from_id === a.to_id).map(x => x.player);
        nTrades[id] = (nTrades[id] || 0) + 1; end(id, day, "Trade", { outTo: a.to_id, outFor: got }); start(id, a.to_id, day, "Trade", { inFrom: a.from_id, inFor: gave, time: a.time });
      } else if (a.kind === "Drop") end(id, day, "Drop");
      else { nAdds[id] = (nAdds[id] || 0) + 1; if (open[id]) end(id, day, "Drop"); start(id, a.team_id, day, a.kind === "Add" ? "Add" : "Waiver"); }
    }
  }
  // put every logged game on the stint that owned him that day
  let lost = 0;
  const byId = {}; stints.forEach(s => (byId[s.id] = byId[s.id] || []).push(s));
  for (const g of log) {
    const on = !["BE", "IR"].includes(g.slot), c = (byId[g.player_id] || []).filter(s => s.team === g.team_id && s.from - 1 <= g.day && (s.to == null || g.day <= s.to + 1));
    const s = c.sort((a, b) => (g.day < a.from) - (g.day < b.from) || b.from - a.from)[0];
    if (!s) { lost++; continue; }
    if (!g.pts) continue; // sat out
    if (on) { s.g++; s.pts += g.pts; } else { s.bg++; s.bpts += g.pts; }
  }
  // sanity: whoever ESPN says owns a player now should be the open stint
  const wrong = players.filter(p => open[p.player_id]?.team !== p.team_id).map(p => p.player);

  // ---- draft day vs now
  const drafted = Object.fromEntries(ids.map(i => [i, draft.filter(d => d[3] === i).map(d => d[4])]));
  const now = Object.fromEntries(ids.map(i => [i, players.filter(p => p.team_id === i).map(p => p.player_id)]));
  const G = {}; for (const id of draft.map(d => d[4])) G[id] = new Map((games[id] || []).filter(g => g[2] > 0).map(g => [g[0], g[1]]));
  const line = (list, v) => bestLineup(list.map(id => ({ pos: P[id].pos.split(","), v: v(id), id })));
  const dayPts = {}; daily.forEach(d => dayPts[d.team_id + ":" + d.day] = d.points || 0);
  const lastDay = today - 1; // finished days only
  // what the draft roster would have scored: each day the ten best by ESPN's preseason projection among those who played
  const keep = {}; for (const i of ids) { keep[i] = []; for (let d = 1; d <= lastDay; d++) { const up = drafted[i].filter(id => G[id].has(d)); keep[i][d] = sum(line(up, id => P[id].proj || 1).used.map(u => G[id_(u)].get(d))); } }
  function id_(u) { return u.id; }
  // the same lineup rule applied to the players each team really had, so the gap between the two is down to moves alone
  const had = {}; for (const g of log) if (g.pts && g.slot !== "IR") ((had[g.team_id] = had[g.team_id] || {})[g.day] = had[g.team_id][g.day] || []).push(g);
  const same = Object.fromEntries(ids.map(i => { const a = []; for (let d = 1; d <= lastDay; d++) a[d] = sum(bestLineup((had[i]?.[d] || []).map(g => ({ pos: P[g.player_id].pos.split(","), v: P[g.player_id].proj || 1, pts: g.pts }))).used.map(u => u.pts)); return [i, a]; }));
  const wkSum = (f, w) => { let s = 0; for (let d = w === 1 ? 1 : 7 * w - 7; d <= 7 * w - 1; d++) s += f(d); return s; };
  const weeks = []; for (let w = 1; w < meta.week; w++) weeks.push(w);
  const perWeek = list => { // rest of the regular season, everyone healthy
    const a = Math.max(today, meta.week_start_day), b = 7 * meta.regular_weeks - 1; let t = 0;
    for (let d = a; d <= b; d++) t += line(list.filter(id => (nbaDays[P[id].nba] || []).includes(d)), val).total;
    return t / (b - a + 1) * 7;
  };
  const roster = list => { const top = list.slice().sort((x, y) => val(y) - val(x));
    return { n: list.length, night: r1(line(list, val).total), avgSum: r1(line(list, id => P[id].avg).total), avg: r1(avgOf(list.map(id => P[id].avg))), proj: r1(avgOf(list.map(id => P[id].proj || 0))), tot: Math.round(sum(list.map(id => P[id].tot || 0))), gp: sum(list.map(id => P[id].gp || 0)), best: r1(avgOf(top.slice(0, 3).map(val))), out: list.filter(id => P[id].status === "OUT").length, week: Math.round(perWeek(top.slice(0, 13))) }; };
  const T = {};
  for (const i of ids) {
    const act = d => dayPts[i + ":" + d] || 0, opp = w => matchups.find(m => m.team_id === i && m.week === w);
    const wk = weeks.map(w => { const o = opp(w), k = wkSum(d => keep[i][d] || 0, w); return { w, real: Math.round(o.pts), keep: k, opp: o.opp_id, oppPts: Math.round(o.opp_pts), oppKeep: wkSum(d => keep[o.opp_id][d] || 0, w) }; });
    const rec = f => [wk.filter(x => f(x) > 0).length, wk.filter(x => f(x) < 0).length];
    let run = 0; const curve = []; for (let d = 1; d <= lastDay; d++) { run += act(d) - keep[i][d]; curve.push(Math.round(run)); }
    let real = 0, kept = 0, auto = 0; for (let d = 1; d <= lastDay; d++) { real += act(d); kept += keep[i][d]; auto += same[i][d]; }
    T[i] = { drafted: drafted[i], now: now[i], d: roster(drafted[i]), n: roster(now[i]), real: Math.round(real), kept, auto, curve, weeks: wk,
      recReal: rec(x => x.real - x.oppPts), recKeep: rec(x => x.keep - x.oppPts), recAll: rec(x => x.keep - x.oppKeep), still: drafted[i].filter(id => now[i].includes(id)).length };
  }
  const used = new Set([...draft.map(d => d[4]), ...players.map(p => p.player_id), ...stints.map(s => s.id)]);
  const plist = Object.fromEntries([...used].map(id => [id, { n: P[id].name, t: P[id].nba, p: P[id].pos, a: P[id].avg || 0, g: P[id].gp || 0, s: Math.round(P[id].tot || 0), j: P[id].proj || 0, v: r1(val(id)), st: P[id].status }]));
  const picks = Object.fromEntries(draft.map(d => [d[4], [d[0], d[1], d[3]]]));
  return { P: plist, picks, stints, nTrades, nAdds, trades, T, lastDay, check: { lost, wrong } };
}
