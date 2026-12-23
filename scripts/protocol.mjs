// Spelarrader per match ur tulospalvelus matchprotokoll (gamereport/getgamereportdata) och
// laguppställning (game/helpers/getsummary), för serier som inte publicerar spelarstatistik (U13).
// Samma regler som appens tpImportGame/tpGkTeam (src/filapp/js/080-tulospalvelu.js):
// - spelad match = i laguppställningen (PersonID = PlayerID), målvakt i matchen = RoleAbbrv "MV"
// - mål räknas bara om lagets ställning ökar (missade straffslag loggas som mål), avgörande
//   straffslag (GoalType "VL" eller period 5) räknas inte som mål eller assist
// - utvisningar per tröjnummer, lagstraff (tröja 0) läggs inte på någon
// - målvakt: i mål enligt GK_start/GK_change/GK_out/GK_in, räddningar från GoalkeeperSummary,
//   insläppta = mål när målvakten stod i mål (inte i tom kasse)
// Inga namn används: tröjnummer kopplas till PersonID via laguppställningen.
// Rad: [pid, tid, lagförkortning, mv(0/1), mål, assist, utvisningsminuter, i mål(0/1), insläppta, räddningar]

const N = v => Number(v) || 0;

/* Målvakter för ett lag: Map tröjnummer → {sv, ga} för målvakter som stått i mål */
function gkTeam(rep, logs, teamId, rosterJ, gaT) {
  const evs = logs.filter(l => l.TeamId === teamId && /^GK_/.test(l.Type));
  const ev = evs.map(l => ({ t: N(l.GameTime), out: l.Type === "GK_out", j: N(l.GoalkeeperJersey) })).sort((a, b) => a.t - b.t);
  const inNet = t => { let c = null; ev.forEach(e => { if (e.t < t) c = e.out ? null : (e.j || null); }); return c; };
  const appeared = new Set(ev.filter(e => !e.out && e.j).map(e => e.j));
  const st = new Map(), get = j => { if (!st.has(j)) st.set(j, { sv: 0, ga: 0 }); return st.get(j); };
  appeared.forEach(get);
  const sums = rep.GoalkeeperSummary || [];
  const team = sums.find(t => (t.TeamGoalkeepers || []).some(k => appeared.has(N(k.GkJersey)))) ||
    sums.find(t => (t.TeamGoalkeepers || []).some(k => rosterJ.has(N(k.GkJersey)) && rosterJ.get(N(k.GkJersey)).mv));
  ((team && team.TeamGoalkeepers) || []).forEach(k => {
    const j = N(k.GkJersey), tot = (k.GkSaves || []).find(x => N(x.Period) === 0), sv = tot ? N(tot.Saves) : 0;
    if (sv > 0 || appeared.has(j)) get(j).sv = sv;
  });
  gaT.forEach(t => { const j = inNet(t); if (j) get(j).ga++; });
  return st;
}

export function gameLines(g, rep, sum) {
  const sides = [
    { tid: g.HomeTeam, abbr: g.HomeTeamAbbrv, r: (sum && sum.HomeTeamGameRoster) || {} },
    { tid: g.AwayTeam, abbr: g.AwayTeamAbbrv, r: (sum && sum.AwayTeamGameRoster) || {} },
  ];
  const out = [];
  const logs = ((rep && rep.GameLogsUpdate) || []).slice().sort((a, b) => (a.Period - b.Period) || (a.GameTime - b.GameTime));
  let pH = 0, pA = 0;
  const goalsT = new Map(sides.map(s => [s.tid, []]));
  const counted = [];
  logs.forEach(l => {
    if (l.Type !== "Goal") return;
    const h = l.HomeTeamGoals, a = l.AwayTeamGoals, known = typeof h === "number" && typeof a === "number";
    const counts = known ? (l.TeamId === g.HomeTeam ? h > pH : a > pA) : !/no goal/i.test(l.GoalSpecialTypeEN || "");
    if (known) { pH = h; pA = a; }
    if (!counts || l.GoalType === "VL" || N(l.Period) >= 5) return;
    if (goalsT.has(l.TeamId)) goalsT.get(l.TeamId).push(N(l.GameTime));
    counted.push(l);
  });
  for (const s of sides) {
    const players = s.r.Players || [];
    if (!players.length) continue;
    const byJ = new Map();
    const rows = new Map();
    players.forEach(p => {
      const pid = N(p.PersonID);
      if (!pid) return;
      const row = rows.get(pid) || { pid, mv: 0, g: 0, a: 0, u: 0, gin: 0, gga: 0, gsv: 0 };
      if (p.RoleAbbrv === "MV") row.mv = 1;
      rows.set(pid, row);
      if (N(p.JerseyNr) > 0) byJ.set(N(p.JerseyNr), row);
    });
    const at = j => byJ.get(N(j)) || null;
    counted.filter(l => l.TeamId === s.tid).forEach(l => {
      const sc = at(l.ScorerJersey); if (sc) sc.g++;
      [l.FirstAssistJersey, l.SecondAssistJersey].forEach(j => { const x = at(j); if (x) x.a++; });
    });
    logs.filter(l => l.Type === "Penalty" && l.TeamId === s.tid).forEach(l => {
      const x = at(l.Jersey), min = N(l.PenaltyMinutesNumber); if (x && min > 0) x.u += min;
    });
    const other = sides.find(o => o.tid !== s.tid);
    const gk = gkTeam(rep || {}, logs, s.tid, new Map([...byJ].map(([j, r]) => [j, r])), goalsT.get(other.tid) || []);
    gk.forEach((v, j) => { const x = at(j); if (x) { x.gin = 1; x.gga += v.ga; x.gsv += v.sv; } });
    rows.forEach(r => out.push([r.pid, s.tid, String(s.abbr || ""), r.mv, r.g, r.a, r.u, r.gin, r.gga, r.gsv]));
  }
  return out;
}

// U11–U12: förbundet döljer protokollen (DeniedStats), men laguppställningen har mål, assist,
// utvisningsminuter, insläppta och räddningar per spelare. Samma regler som appens boxSide
// (src/filapp/js/085-u11u12.js): ett lags siffror används bara om spelarnas mål tillsammans är exakt
// lagets officiella mål, och målvaktens siffror bara om insläppta stämmer och räddningar finns.
// Ger {lines, ok}: ok = båda lagen stämde.
export function boxLines(g, sum) {
  const out = [];
  let ok = true;
  for (const [tid, abbr, r, gf, ga] of [
    [g.HomeTeam, g.HomeTeamAbbrv, sum && sum.HomeTeamGameRoster, N(g.HomeGoals), N(g.AwayGoals)],
    [g.AwayTeam, g.AwayTeamAbbrv, sum && sum.AwayTeamGameRoster, N(g.AwayGoals), N(g.HomeGoals)]]) {
    const L = ((r && r.Players) || []).filter(p => N(p.PersonID) > 0);
    if (!L.length || L.reduce((t, p) => t + N(p.Goals), 0) !== gf) { ok = false; continue; }
    const mv = L.filter(p => p.RoleAbbrv === "MV"), inNet = mv.length === 1 ? mv : mv.filter(p => N(p.GA) || N(p.Saves));
    const known = inNet.reduce((t, p) => t + N(p.GA), 0) === ga && inNet.some(p => N(p.Saves));
    L.forEach(p => {
      const k = known && inNet.includes(p);
      out.push([N(p.PersonID), tid, String(abbr || ""), p.RoleAbbrv === "MV" ? 1 : 0, N(p.Goals), N(p.Assists), N(p.PenMin), k ? 1 : 0, k ? N(p.GA) : 0, k ? N(p.Saves) : 0]);
    });
  }
  return { lines: out, ok };
}

/* Spelade matcher i en lista från helpers/getgames. hidden = ta också med matcher där protokollet är dolt (U11–U12) */
export const protoGames = (list, hidden) => (Array.isArray(list) ? list : [list]).flatMap(x => (x && x.Games) || [])
  .filter(g => g.GameStatus === 2 && !g.DeniedResults && (hidden || !g.DeniedStats));
export const gameFp = g => [g.GameStatus, g.HomeGoals, g.AwayGoals, g.FinishedType].join("-");
