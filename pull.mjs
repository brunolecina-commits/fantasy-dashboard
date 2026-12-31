// Pulls the league from ESPN's fantasy API using the two login cookies (ESPN_S2, ESPN_SWID env vars)
// and prints the compact league JSON to stdout. Usage: node pull.mjs > raw.json
const S2 = process.env.ESPN_S2, SWID = process.env.ESPN_SWID;
if (!S2 || !SWID) { console.error("Missing ESPN_S2 or ESPN_SWID"); process.exit(2); }
const SEASON = 2027, LEAGUE = 2002554146;
const host = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/" + SEASON;
const base = `${host}/segments/0/leagues/${LEAGUE}`;
const cookie = `espn_s2=${S2}; SWID=${SWID}`;
const j = async (u, h) => {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(u, { headers: { Cookie: cookie, Accept: "application/json", "User-Agent": "Mozilla/5.0 fantasy-dashboard", ...(h || {}) } });
    if (r.ok) return r.json();
    if (r.status === 401 || r.status === 403) { console.error(`ESPN refused the request (${r.status}). The cookies are probably wrong or expired.`); process.exit(3); }
    if (attempt >= 3) { console.error(`ESPN request failed with status ${r.status}: ${u.split("?")[0]}`); process.exit(4); }
    await new Promise(res => setTimeout(res, 2000 * attempt));
  }
};

const L = await j(`${base}?view=mRoster&view=mTeam&view=mMatchupScore&view=mStatus&view=mSettings`);
const sp = L.scoringPeriodId, mp = L.status.currentMatchupPeriod;
const P = await j(`${host}?view=proTeamSchedules_wl`);
const pro = {}; P.settings.proTeams.forEach(t => pro[t.id] = t.abbrev);
const eligN = { 0: "PG", 1: "SG", 2: "SF", 3: "PF", 4: "C" };
const slotN = { 0: "PG", 1: "SG", 2: "SF", 3: "PF", 4: "C", 5: "G", 6: "F", 11: "UTIL", 12: "BE", 13: "IR" };
const players = {}, names = {};
for (const t of L.teams) for (const e of t.roster.entries) {
  const p = e.playerPoolEntry.player;
  const st = k => (p.stats || []).find(s => s.statSplitTypeId === 0 && s.statSourceId === k && s.seasonId === SEASON);
  const a = st(0), pr = st(1);
  names[p.id] = p.fullName;
  players[p.id] = { n: p.fullName, t: t.id, slot: slotN[e.lineupSlotId] ?? String(e.lineupSlotId), el: p.eligibleSlots.filter(x => x <= 4).map(x => eligN[x]).join(","), pro: pro[p.proTeamId] || "FA", inj: p.injuryStatus || "ACTIVE", avg: +(a?.appliedAverage || 0).toFixed(1), gp: a?.stats?.["42"] || 0, pavg: +(pr?.appliedAverage || 0).toFixed(1), g: {} };
}
// full-strength projection per team per day: best legal lineup from EVERY player rostered that day (IR and injured included)
// whose NBA team played, by ESPN's season projection per game. Actual minus this = luck, injuries counted as bad luck.
const proG = {}; P.settings.proTeams.forEach(t => proG[t.id] = t.proGamesByScoringPeriod || {});
const SL = [["PG"], ["SG"], ["SF"], ["PF"], ["C"], ["PG", "SG"], ["SF", "PF"], null, null, null];
const bestSum = (list) => { const s = list.slice().sort((a, b) => b.v - a.v), m = SL.map(() => -1); let n = 0, tot = 0;
  const can = (i, k) => !SL[k] || SL[k].some(x => s[i].pos.includes(x));
  const place = (i, seen) => { for (let k = 0; k < SL.length; k++) { if (seen[k] || !can(i, k)) continue; seen[k] = true; if (m[k] < 0 || place(m[k], seen)) { m[k] = i; return true; } } return false; };
  s.forEach((p, i) => { if (n < SL.length && place(i, [])) { n++; tot += p.v; } }); return Math.round(tot); };
const tproj = [], ex = {}; // ex: players who were on a roster on a logged day but are not rostered now
// Settled days (two or more days old) come from the saved history instead of being fetched again:
// tproj.json holds the full-strength projections, days.json every rostered player's line and who sat out.
const { existsSync, readFileSync } = await import("node:fs");
const saved = existsSync("history/tproj.json") ? JSON.parse(readFileSync("history/tproj.json", "utf8")) : [];
const savedBy = {}; saved.forEach(x => (savedBy[x[0]] = savedBy[x[0]] || []).push(x));
const cache = existsSync("history/days.json") ? JSON.parse(readFileSync("history/days.json", "utf8")) : { p: {}, days: {} };
const miss = {}; // games a rostered player sat out while his NBA team played: [team, player, games, projected points lost]
const useDay = (d, day) => {
  for (const [pid, pts, slot, tid] of day.log) {
    const rec = [pts, slot, tid];
    if (players[pid]) players[pid].g[d] = rec;
    else { const [n, pr, el, pavg] = cache.p[pid]; (ex[pid] = ex[pid] || { n, pro: pr, el, pavg, g: {} }).g[d] = rec; }
  }
  for (const [tid, pid, lost] of day.miss) { const k = tid + ":" + pid; (miss[k] = miss[k] || [tid, pid, 0, 0])[2]++; miss[k][3] += lost; }
};
for (let d = 1; d <= sp; d++) {
  const settled = d < sp - 1;
  if (settled && cache.days[d] && (savedBy[d] || []).length === L.teams.length) { tproj.push(...savedBy[d]); useDay(d, cache.days[d]); continue; }
  const D = await j(`${base}?view=mRoster&scoringPeriodId=${d}`), day = { log: [], miss: [] };
  for (const t of D.teams) { const cand = [];
    for (const e of t.roster.entries) {
      const p = e.playerPoolEntry.player, pos = p.eligibleSlots.filter(x => x <= 4).map(x => eligN[x]);
      const g = (p.stats || []).find(s => s.statSplitTypeId === 5 && s.scoringPeriodId === d && s.statSourceId === 0);
      const pavg = +((p.stats || []).find(s => s.statSplitTypeId === 0 && s.statSourceId === 1 && s.seasonId === SEASON)?.appliedAverage || 0).toFixed(1);
      const teamPlayed = (proG[p.proTeamId]?.[d] || []).length > 0;
      cache.p[p.id] = [p.fullName, pro[p.proTeamId] || "FA", pos.join(","), pavg];
      if (g) day.log.push([p.id, +(g.appliedTotal || 0).toFixed(0), slotN[e.lineupSlotId] ?? "", t.id]);
      if (d < sp && teamPlayed) { const mn = g?.stats?.["40"]; if (!(g && (mn != null ? mn > 0 : (g.appliedTotal || 0) !== 0))) day.miss.push([t.id, p.id, pavg]); }
      if (teamPlayed && pavg) cand.push({ pos, v: pavg });
    }
    tproj.push([d, t.id, bestSum(cand)]);
  }
  useDay(d, day);
  if (settled) cache.days[d] = day;
}
const pog = {}; // NBA games per pro team in the fantasy semifinal (days 133-146) and final (147-160)
P.settings.proTeams.forEach(t => { const n = (a, b) => { let k = 0; for (let d = a; d <= b; d++) k += (t.proGamesByScoringPeriod?.[d] || []).length; return k; }; pog[t.abbrev] = [n(133, 146), n(147, 160)]; });
const tips = {}; // first tip-off of each day (ms): lineups and moves lock then
P.settings.proTeams.forEach(t => { for (let d = sp; d <= sp + 14; d++) (t.proGamesByScoringPeriod?.[d] || []).forEach(g => { if (g.date && !g.startTimeTBD && (!tips[d] || g.date < tips[d])) tips[d] = g.date; }); });
const nbaDays = {}; // every remaining game day per NBA team through the fantasy final (day 160), for the trade machine
P.settings.proTeams.forEach(t => { const a = []; for (let d = sp; d <= 160; d++) if ((t.proGamesByScoringPeriod?.[d] || []).length) a.push(d); nbaDays[t.abbrev] = a; });
const games = {};
P.settings.proTeams.forEach(t => { const out = []; for (let d = sp; d <= sp + 14; d++) (t.proGamesByScoringPeriod?.[d] || []).forEach(g => { const home = g.homeProTeamId === t.id; out.push(d + (home ? "v" : "@") + pro[home ? g.awayProTeamId : g.homeProTeamId]); }); games[t.abbrev] = out.join(","); });
const S = await j(`${base}?view=mScoreboard&view=mMatchup`);
const daily = {}; S.schedule.filter(x => x.matchupPeriodId <= mp).forEach(x => [x.home, x.away].forEach(s => { if (s) daily[s.teamId] = Object.assign(daily[s.teamId] || {}, s.pointsByScoringPeriod || {}); }));
// league activity, all pages: ESPN hands out at most 200 entries at a time
const topics = [];
for (let off = 0; off < 2000; off += 200) {
  const f = { topics: { filterType: { value: ["ACTIVITY_TRANSACTIONS"] }, limit: 200, limitPerMessageSet: { value: 25 }, offset: off, sortMessageDate: { sortPriority: 1, sortAsc: false }, sortFor: { sortPriority: 2, sortAsc: false }, filterIncludeMessageTypeIds: { value: [178, 180, 179, 239, 181, 244, 245] } } };
  const got = (await j(`${base}/communication/?view=kona_league_communication`, { "x-fantasy-filter": JSON.stringify(f) })).topics || [];
  topics.push(...got.filter(t => !topics.some(u => u.id === t.id)));
  if (got.length < 200) break;
}
const A = { topics };
// the draft never changes, so it is fetched once and kept in history/draft.json: [overall pick, round, pick in round, team, player id]
let draft = existsSync("history/draft.json") ? JSON.parse(readFileSync("history/draft.json", "utf8")) : [];
if (!draft.length) {
  const r = await fetch(`${base}?view=mDraftDetail`, { headers: { Cookie: cookie, Accept: "application/json" } }).catch(() => null);
  if (r && r.ok) draft = ((await r.json()).draftDetail?.picks || []).filter(p => p.playerId > 0).map(p => [p.overallPickNumber, p.roundId, p.roundPickNumber, p.teamId, p.playerId]);
  console.error(`draft: ${draft.length} picks`);
}
const act = (A.topics || []).map(t => [t.date, t.messages.map(m => [m.messageTypeId, m.targetId, m.from ?? "", m.to ?? ""].join(":")).join("|")]);
const need = [...new Set([...act.flatMap(a => a[1].split("|").map(x => +x.split(":")[1])), ...draft.map(p => p[4])])].filter(id => !names[id]);
const extra = {};
if (need.length) { const arr = await j(`${host}/players?view=players_wl`, { "x-fantasy-filter": JSON.stringify({ filterIds: { value: need } }) }); (Array.isArray(arr) ? arr : []).forEach(p => extra[p.id] = p.fullName); }
// player pool: all rostered players + free agents/waivers, with last 10 games. Of the top 250 free agents by season total, keep the
// top 60 plus anyone owned in 5%+ of leagues or playing 18+ minutes lately, so breakouts with a low season total still show up
const kq = async (status, limit) => ((await j(`${base}?view=kona_player_info&scoringPeriodId=${sp}`, { "x-fantasy-filter": JSON.stringify({ players: { filterStatus: { value: status }, limit, sortAppliedStatTotal: { sortAsc: false, sortPriority: 1, value: "00" + SEASON }, filterStatsForTopScoringPeriodIds: { value: 10, additionalValue: ["00" + SEASON, "10" + SEASON] } } }) })).players || []);
const r1 = x => +(+x || 0).toFixed(1);
const centers = new Set(); // ESPN counts the roster limit by default position, not by eligibility
for (const t of L.teams) for (const e of t.roster.entries) if (e.playerPoolEntry.player.defaultPositionId === 5) centers.add(e.playerPoolEntry.player.id);
const pool = [...await kq(["ONTEAM"], 200), ...await kq(["FREEAGENT", "WAIVERS"], 250)].map(e => { const p = e.player; if (p.defaultPositionId === 5) centers.add(p.id); const s = k => (p.stats || []).find(x => x.id === k); const a = s("00" + SEASON), pr = s("10" + SEASON); const av = a?.averageStats || {};
  const g = (p.stats || []).filter(x => x.statSplitTypeId === 5 && x.seasonId === SEASON && x.statSourceId === 0).sort((x, y) => x.scoringPeriodId - y.scoringPeriodId).map(x => x.scoringPeriodId + ":" + Math.round(x.appliedTotal || 0) + ":" + Math.round(x.stats?.["40"] || 0)).join("|");
  return [p.id, p.fullName, e.onTeamId || 0, e.status === "ONTEAM" ? "" : e.status === "WAIVERS" ? "W" : "FA", pro[p.proTeamId] || "FA", p.eligibleSlots.filter(x => x <= 4).map(x => eligN[x]).join(","), p.injuryStatus === "ACTIVE" || !p.injuryStatus ? "" : p.injuryStatus === "DAY_TO_DAY" ? "DTD" : p.injuryStatus, r1(p.ownership?.percentOwned), e.ratings?.["0"]?.totalRanking || 0, a?.stats?.["42"] || 0, Math.round(a?.appliedTotal || 0), r1(a?.appliedAverage), r1(pr?.appliedAverage), Math.round(pr?.appliedTotal || 0), [0, 6, 3, 2, 1, 17, 11, 40].map(k => r1(av[k])).concat([r1((av[19] || 0) * 100)]).join(","), g, [0, 6, 3, 2, 1, 17, 11, 40].map(k => r1((pr?.averageStats || {})[k])).join(",")]; });
// full game logs for every player in the advice scorecard, whoever owns him now: [day, points, minutes]
const adv = existsSync("history/advice.json") ? JSON.parse(readFileSync("history/advice.json", "utf8")) : [], pk0 = existsSync("history/picks.json") ? JSON.parse(readFileSync("history/picks.json", "utf8")) : { picks: [] };
const trackIds = [...new Set([...[...adv, ...pk0.picks].flatMap(e => [...e.get, ...e.give].map(x => x[0])), ...draft.map(p => p[4])])];
const dinfo = {}; // drafted players' season line, whoever owns them now: [name, NBA team, positions, average, games, total, projected average, status]
const tracked = existsSync("history/games.json") ? JSON.parse(readFileSync("history/games.json", "utf8")) : {};
const keepGames = (id, list) => { const m = new Map((tracked[id] || []).map(g => [g[0], g])); list.forEach(g => m.set(g[0], g)); tracked[id] = [...m.values()].sort((a, b) => a[0] - b[0]); };
{ // days he was on anyone's roster, from the saved season log (no minutes there: 1 = played)
  const want = new Set(trackIds); for (const [d, day] of Object.entries(cache.days)) for (const [pid, pts] of day.log) if (want.has(pid) && !(tracked[pid] || []).some(g => g[0] === +d)) keepGames(pid, [[+d, pts, pts ? 1 : 0]]); }
for (let i = 0; i < trackIds.length; i += 25) { // ESPN refuses long logs, so step down until it answers; a failure here never stops an update
  for (const n of [60, 40, 30, 20, 10]) {
    const r = await fetch(`${base}?view=kona_player_info&scoringPeriodId=${sp}`, { headers: { Cookie: cookie, Accept: "application/json", "x-fantasy-filter": JSON.stringify({ players: { filterIds: { value: trackIds.slice(i, i + 25) }, filterStatsForTopScoringPeriodIds: { value: n, additionalValue: ["00" + SEASON, "10" + SEASON] } } }) } }).catch(() => null);
    if (!r || !r.ok) { console.error(`scorecard logs: ${n} days refused (${r ? r.status : "no answer"})`); continue; }
    ((await r.json()).players || []).forEach(e => {
      const p = e.player, q = k => (p.stats || []).find(x => x.id === k), a = q("00" + SEASON), pr = q("10" + SEASON);
      dinfo[p.id] = [p.fullName, pro[p.proTeamId] || "FA", p.eligibleSlots.filter(x => x <= 4).map(x => eligN[x]).join(","), r1(a?.appliedAverage), a?.stats?.["42"] || 0, r1(a?.appliedTotal), r1(pr?.appliedAverage), p.injuryStatus === "ACTIVE" || !p.injuryStatus ? "" : p.injuryStatus === "DAY_TO_DAY" ? "DTD" : p.injuryStatus];
      keepGames(e.player.id, (e.player.stats || []).filter(x => x.statSplitTypeId === 5 && x.seasonId === SEASON && x.statSourceId === 0).map(x => [x.scoringPeriodId, Math.round(x.appliedTotal || 0), Math.round(x.stats?.["40"] || 0)]));
    });
    console.error(`scorecard logs: got ${n} days`); break;
  }
}
let fa = 0;
const poolKept = pool.filter(r => { if (r[2]) return true; if (fa++ < 60 || r[7] >= 5) return true;
  const g = r[15].split("|").filter(Boolean).map(x => x.split(":").map(Number)).filter(x => x[2] > 0), l3 = g.slice(-3);
  return l3.length > 0 && l3[l3.length - 1][0] >= sp - 14 && l3.reduce((a, x) => a + x[2], 0) / l3.length >= 18; });
const acq = L.settings.acquisitionSettings || {};
// ESPN's weekly add limit: a flat number, or that many per day with NBA games (a week with a night off allows one fewer)
const w1 = mp === 1 ? 1 : 7 * mp - 7, w2 = 7 * mp - 1; let gameDays = 0;
for (let d = w1; d <= w2; d++) if (P.settings.proTeams.some(t => (t.proGamesByScoringPeriod?.[d] || []).length)) gameDays++;
const addLimit = acq.matchupAcquisitionLimit > 0 ? acq.matchupAcquisitionLimit * (acq.matchupLimitPerScoringPeriod ? gameDays : 1) : null;
process.stdout.write(JSON.stringify({ lg: L.settings.name, addLimit, scoring: (L.settings.scoringSettings?.scoringItems || []).map(x => [x.statId, x.pointsOverrides?.["16"] ?? x.points]), sp, mp, reg: L.settings.scheduleSettings.matchupPeriodCount, po: L.settings.scheduleSettings.playoffTeamCount, at: Date.now(),
  teams: L.teams.map(t => [t.id, (t.name || "").trim(), t.abbrev, t.record.overall.wins, t.record.overall.losses, t.record.overall.pointsFor]),
  sched: L.schedule.map(m => [m.matchupPeriodId, m.home?.teamId, m.away?.teamId, m.home?.totalPointsLive ?? m.home?.totalPoints, m.away?.totalPointsLive ?? m.away?.totalPoints]),
  daily, tracked, draft, dinfo, tips, nbaDays, centers: [...centers],
  pl: Object.entries(players).map(([id, p]) => [+id, p.n, p.t, p.slot, p.el, p.pro, p.inj === "ACTIVE" ? "" : p.inj === "DAY_TO_DAY" ? "DTD" : p.inj, p.avg, p.gp, p.pavg, Object.entries(p.g).filter(([d, g]) => g[0] !== 0 || g[1] !== "IR").map(([d, g]) => d + ":" + g[0] + ":" + g[1] + ":" + g[2]).join("|")]),
  games, act, names: extra, pool: poolKept, tproj, pog, miss: Object.values(miss).map(v => [v[0], v[1], v[2], Math.round(v[3])]), cache,
  ex: Object.entries(ex).map(([id, p]) => [+id, p.n, p.pro, p.el, p.pavg, Object.entries(p.g).filter(([d, g]) => g[0] !== 0 || g[1] !== "IR").map(([d, g]) => d + ":" + g[0] + ":" + g[1] + ":" + g[2]).join("|")]) }));
