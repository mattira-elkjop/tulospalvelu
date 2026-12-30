// Matchregistret: hela matcher utan namn (tabellen matches bakom Workern). Körs av det nattliga jobbet
// (scripts/crawl.mjs) efter spelarstatistiken.
//
// Workern hämtar, rensar och sparar varje match själv (POST match-fill). Jobbet talar bara om vilken match det
// gäller, med raden ur spelschemat, och håller takten mot tulospalvelu.
//
// En match hämtas när den saknas, när resultatet ändrats, när formatet är äldre (MATCH_V) eller när den
// spelats de senaste dagarna (protokoll rättas ibland i efterhand utan att resultatet ändras).
//
// Kontroll: när en serie är komplett räknas varje spelares matcher, mål, assist och utvisningsminuter ur
// registret och jämförs med förbundets egen spelarstatistik (i serier där den publiceras). Loggen och tabellen
// match_series visar hur många spelare som stämmer. Loggen skriver bara antal, aldrig namn.

import { gameLines, boxLines, gameFp } from "./protocol.mjs";
import { unpackGame, unzip, MATCH_V } from "../proxy/worker.js";

export const RECENT_DAYS = 3;
const KEEP = ["GameID", "SubSerieID", "SubSerieName", "LevelName", "GameDate", "GameTime", "HomeTeam", "AwayTeam", "HomeTeamAbbrv", "AwayTeamAbbrv", "HomeGoals", "AwayGoals",
  "GameStatus", "FinishedType", "GameEffTime", "RinkName", "Spectator", "SmallAreaGame", "DeniedStats", "DeniedResults", "PeriodSummary"];
export const slim = g => Object.fromEntries(KEEP.filter(k => g[k] !== undefined).map(k => [k, g[k]]));
const iso = d => { const m = String(d || "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : String(d || "").slice(0, 10); };
export const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

/* Summor per spelare och lag ur uppackade matcher: Map "pid|tid" → [matcher, mål, assist, utv.min] */
export function totals(games) {
  const M = new Map();
  for (const { g, rep, sum } of games) for (const r of rep ? gameLines(g, rep, sum) : boxLines(g, sum).lines) {
    const k = r[0] + "|" + r[1], x = M.get(k) || [0, 0, 0, 0];
    x[0]++; x[1] += r[4]; x[2] += r[5]; x[3] += r[6];
    M.set(k, x);
  }
  return M;
}
/* Jämför med förbundets lista (compact-rader: [pid, tid, lag, matcher, mål, assist, utv.min, …]).
   Förbundet lägger alla en spelares matcher i serien på en rad, även när spelaren spelat för två lag i serien
   (vanligt i föreningar med två lag på samma nivå), så jämförelsen görs per spelare och inte per lag.
   Ger {ok, chk, nl, diff:{gp,g,a,u}} där chk = spelare som finns i förbundets lista med minst en match.
   noLine: Map lag-ID → antal matcher där tulospalvelu saknar lagets laguppställning. Saknar en spelare i ett sådant
   lag högst så många matcher räknas spelaren i nl, inte som en avvikelse. */
export function compareTotals(T, official, noLine = new Map()) {
  const r = { ok: 0, chk: 0, nl: 0, diff: { gp: 0, g: 0, a: 0, u: 0 } }, own = new Map(), off = new Map(), miss = new Map();
  const add = (M, pid, v) => { const x = M.get(pid) || [0, 0, 0, 0]; v.forEach((n, i) => (x[i] += n)); M.set(pid, x); };
  for (const [k, v] of T) add(own, Number(k.split("|")[0]), v);
  for (const o of official) if (o[3] > 0) { add(off, o[0], o.slice(3, 7)); miss.set(o[0], (miss.get(o[0]) || 0) + (noLine.get(o[1]) || 0)); }
  for (const [pid, o] of off) {
    const x = own.get(pid) || [0, 0, 0, 0], d = o.map((n, i) => x[i] - n);
    if (d[0] < 0 && -d[0] <= miss.get(pid) && d.every(v => v <= 0)) { r.nl++; continue; }
    r.chk++;
    if (d.every(v => v === 0)) r.ok++;
    ["gp", "g", "a", "u"].forEach((k, i) => { if (d[i]) r.diff[k]++; });
  }
  return r;
}

/* Matcher där laguppställningen är tom hos tulospalvelu: Map lag-ID → antal */
export function withoutLineup(games) {
  const M = new Map();
  for (const { g, sum } of games) for (const [tid, r] of [[g.HomeTeam, sum && sum.HomeTeamGameRoster], [g.AwayTeam, sum && sum.AwayTeamGameRoster]]) if (!((r && r.Players) || []).length) M.set(tid, (M.get(tid) || 0) + 1);
  return M;
}

/* Seriens märke i match_series. b = matcherna i delserier som inte finns i listan över serier är med (2026-12-27):
   mellanserien i U16 SM (4442) och slutspelet i U20 Mestis (5074) syns bara i grundseriens spelschema. */
const MARK = "v" + MATCH_V + "b";

/* c = {season, now (pågående säsong), subs:[{id,name,level}], official:Map ssid → rader (eller en funktion som hämtar dem), get, fill, state, matches, timeUp, full, log, today,
   teams: lagregistret (scripts/teams.mjs), som får varje series matcher} */
export async function crawlMatches(c) {
  const { season, now, subs, official } = c, cur = season === now;
  const st = { series: 0, same: 0, games: 0, again: 0, fail: 0, none: 0, left: 0, ok: 0, chk: 0, nl: 0, part: 0, tv: [0, 0, 0], diff: { gp: 0, g: 0, a: 0, u: 0 } };
  const cut = new Date((c.today ?? Date.now()) - RECENT_DAYS * 864e5).toISOString().slice(0, 10);
  const S0 = (await c.state({ season })).series || [], have = new Map(S0.map(x => [x[0], x[1]])), prev = new Map(S0.map(x => [x[0], x]));
  const known = new Set(subs.map(x => x.id)), taken = new Map(); // taken: gömd delserie → serien som tar hand om den
  for (let i = 0; i < subs.length; i++) {
    const sub = subs[i];
    if (c.timeUp() || c.full()) { st.left += subs.length - i; break; }
    if (!cur && String(have.get(sub.id) || "").startsWith(MARK)) { st.same++; continue; }
    let list;
    try { const d = await c.get("helpers/getgames", { season, subSerieId: sub.id, teamid: 0, districtid: 0, gamedays: 3, dog: "", levelid: -1, dwl: 0 }); list = (Array.isArray(d) ? d : [d]).flatMap(x => (x && x.Games) || []); }
    catch (e) { st.fail++; continue; }
    if (c.teams) await c.teams.seen(sub, list);
    const L = list.filter(g => g.GameStatus === 2 && !g.DeniedResults && (!g.SubSerieID || g.SubSerieID === sub.id || (!known.has(g.SubSerieID) && (taken.get(g.SubSerieID) ?? sub.id) === sub.id)));
    const ids = [...new Set([sub.id, ...L.map(g => g.SubSerieID || sub.id)])];
    ids.slice(1).forEach(x => taken.set(x, sub.id));
    const hash = MARK + fnv(JSON.stringify(L.map(g => [g.GameID, gameFp(g)]).sort((a, b) => a[0] - b[0])));
    const recent = L.some(g => iso(g.GameDate) >= cut);
    if (have.get(sub.id) === hash && !recent) { st.same++; continue; }
    const got = new Map();
    if (L.length) for (const id of ids) for (const x of (await c.state({ season, ssid: id })).games || []) got.set(x[0], x);
    let whole = true;
    for (const g of L) {
      const o = got.get(g.GameID), again = o && o[1] === gameFp(g) && o[3] === MATCH_V;
      if (again && !(iso(g.GameDate) >= cut && Date.now() - o[2] > 6 * 36e5)) continue;
      if (c.timeUp() || c.full()) { whole = false; break; }
      try { const r = await c.fill({ season, game: { ...slim(g), SubSerieID: g.SubSerieID || sub.id } }); if (again) { if (!r.same) st.again++; } else { st.games++; st.tv[r.tv || 0]++; } }
      // 404: tulospalvelu har ingen färdigspelad match bakom raden i schemat (då finns inget att spara).
      // 410: tomt protokoll och ingen laguppställning. I en tidigare säsong provas den inte igen, i pågående kan uppgifterna komma.
      catch (e) { if (e.ingest) throw e; if (e.status === 404 || (e.status === 410 && !cur)) { st.none++; continue; } whole = false; st.fail++; }
    }
    if (!whole) { st.part++; continue; }
    if (have.get(sub.id) === hash) { st.same++; continue; }
    // Äldre märke, inga gömda matcher och allt stämde: bara märket byts
    const o0 = prev.get(sub.id);
    if (ids.length === 1 && o0 && o0[1] === hash.replace(MARK, "v" + MATCH_V) && o0[3] === o0[4]) { await c.fill({ season, series: { ssid: sub.id, hash, n: L.length, ok: o0[3], chk: o0[4] } }); st.same++; continue; }
    let k = { ok: 0, chk: 0 };
    let off = null;
    try { off = !L.length || !official ? null : typeof official === "function" ? await official(sub.id) : official.get(sub.id); } catch (e) { off = null; }
    // Ibland är listan hela nivåns (lag som inte spelar i serien): den går inte att jämföra med en serie
    const teams = new Set(L.flatMap(g => [g.HomeTeam, g.AwayTeam]));
    if (off && off.some(o => o[3] > 0 && !teams.has(o[1]))) off = null;
    if (off && off.length && L.length) {
      const gids = new Set(L.map(g => g.GameID)), U = [];
      for (const id of ids) for (const x of (await c.matches({ season, ssid: id })).games || []) if (gids.has(x.gid)) U.push(unpackGame(JSON.parse(await unzip(x.z))));
      k = compareTotals(totals(U), off, withoutLineup(U));
      st.ok += k.ok; st.chk += k.chk; st.nl += k.nl; Object.keys(st.diff).forEach(d => (st.diff[d] += k.diff[d]));
    }
    await c.fill({ season, series: { ssid: sub.id, hash, n: L.length, ok: k.ok, chk: k.chk } });
    st.series++;
  }
  // Leijonat TV svarade inte: bara händelserna hämtas igen. Fem fel i rad = tjänsten är nere (eller stängd för oss).
  const again = st.games || st.series || st.same ? (await c.state({ season, tv: 1 })).gids || [] : [];
  for (let i = 0, bad = 0; i < again.length && bad < 5 && !c.timeUp() && !c.full(); i++) {
    const tv = (await c.fill({ season, tv: again[i] })).tv; bad = tv ? 0 : bad + 1; if (tv) st.late = (st.late || 0) + 1;
  }
  // Alla serier genomgångna utan fel: ssid 0 markerar när (match-state svarar med doneAt)
  if (!st.left && !st.part && !st.fail && subs.length) await c.fill({ season, series: { ssid: 0, hash: "v" + MATCH_V, n: subs.length, ok: st.ok, chk: st.chk } });
  c.log(`Matcher ${season}: ${st.games} nya eller ändrade, ${st.again} rättade i efterhand, ${st.series} serier klara, ${st.same} oförändrade` +
    (st.part ? `, ${st.part} påbörjade` : "") + (st.left ? `, ${st.left} serier kvar till nästa gång` : "") + `, ${st.fail} fel` + (st.none ? `, ${st.none} saknar uppgifter i tulospalvelu` : "") +
    (st.games ? `. Leijonat TV: ${st.tv[2]} med händelser, ${st.tv[1]} inte sända, ${st.tv[0]} utan svar` : "") + (st.late ? `, ${st.late} kompletterade` : "") +
    (st.chk ? `. Kontroll mot förbundets summor: ${st.ok} av ${st.chk} spelare stämmer exakt (avvikelser: matcher ${st.diff.gp}, mål ${st.diff.g}, assist ${st.diff.a}, utvisningar ${st.diff.u})` : "") +
    (st.nl ? `. ${st.nl} spelare i lag där tulospalvelu saknar laguppställning är inte jämförda` : ""));
  return st;
}

/* Spärrlistan: spelare som bett om att inte finnas i registret (läggs in för hand i D1, tabellen hidden).
   Loggen säger bara hur många, aldrig vilka. */
export async function eraseHidden(c) {
  const pids = (await c.fill({ hidden: 1 })).pids || [];
  for (const pid of pids) {
    const teams = new Set(((await c.get("career", { pid })).rows || []).map(x => x.season + ":" + x.tid));
    for (const t of teams) {
      const [season, tid] = t.split(":").map(Number);
      for (const x of (await c.matches({ season, tid })).games || []) {
        const p = JSON.parse(await unzip(x.z));
        if (p.ro.some(L => L.some(r => r[0] === pid)) || (p.lt && p.lt.ev.some(e => e[5] === pid || (e[6] || []).includes(pid)))) await c.fill({ season, erase: { gid: x.gid, pid } });
      }
    }
    await c.fill({ hide: pid });
  }
  if (pids.length) c.log(`Spärrlistan: ${pids.length} spelare borttagna ur registret`);
  return pids.length;
}
