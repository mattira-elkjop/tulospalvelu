// Matchregistret: hela matcher utan namn (proxy/worker.js), det nattliga jobbet (scripts/matches.mjs) och
// spärrlistan. D1 ersätts av Nodes SQLite. All data är påhittad.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { packGame, unpackGame, metaOf, matchFp, zip, unzip, MATCH_V } from "../proxy/worker.js";
import { localD1 } from "../scripts/d1-local.mjs";
import { gameLines, boxLines } from "../scripts/protocol.mjs";
import { crawlMatches, totals, compareTotals, eraseHidden } from "../scripts/matches.mjs";

const KEY = "hemlig", SEASON = 2027, DAY = 864e5;
const fiDate = ms => { const d = new Date(ms).toISOString().slice(0, 10).split("-"); return `${d[2]}.${d[1]}.${d[0]}`; };
export const P = (id, nr, role = "KP", o = {}) => ({ PersonID: id, JerseyNr: nr, RoleAbbrv: role, FirstName: "Testi", LastName: "HEMLIGNAMN" + id, DateOfBirth: "2013-05-05", Img: "bild" + id, Goals: 0, Assists: 0, PenMin: 0, GA: "", Saves: "", ...o });
/* Tulospalvelus svar för en match, med namn överallt där de finns på riktigt */
function upstream(id, o = {}) {
  const date = o.date || "10.10.2026", hg = o.hg ?? 2, ag = o.ag ?? 1, nm = "HEMLIGNAMN Testi";
  const logs = [
    { Type: "GK_start", TeamId: 1, Period: 1, GameTime: 0, GoalkeeperJersey: 30, GoalkeeperName: nm, PreviousGoalkeeperJersey: 0, PreviousGoalkeeperName: " ", PlayerLinkID: "549049624021955236061764" },
    { Type: "GK_start", TeamId: 2, Period: 1, GameTime: 0, GoalkeeperJersey: 1, GoalkeeperName: nm },
    { Type: "Goal", TeamId: 2, Period: 1, GameTime: 50, Key: "Goal_0", ScorerJersey: 9, ScorerName: nm, HomeTeamGoals: 0, AwayTeamGoals: 0, GoalType: "RL0", GoalSpecialTypeEN: "Penalty shot - no goal" },
    { Type: "Goal", TeamId: 1, Period: 1, GameTime: 100, Key: "Goal_1", ScorerJersey: 7, ScorerName: nm, FirstAssistJersey: 8, FirstAssistName: nm, SecondAssistJersey: 0, HomeTeamGoals: 1, AwayTeamGoals: 0, GoalType: "YV", Plus: "7 8", Minus: "9" },
    { Type: "Penalty", TeamId: 1, Period: 2, GameTime: 1000, Key: "Penalty_2", Jersey: 7, Name: nm, PenaltyMinutesNumber: 2, PenaltyReasonsFI: "Koukkaaminen", PenaltyReasonsEN: "Hooking", SuffererNames: nm },
    { Type: "Timeout", TeamId: 1, Period: 2, GameTime: 1200 },
    { Type: "Goal", TeamId: 2, Period: 2, GameTime: 1300, Key: "Goal_3", ScorerJersey: 9, HomeTeamGoals: 1, AwayTeamGoals: 1, GoalType: "" },
    { Type: "GK_out", TeamId: 2, Period: 3, GameTime: 2600, GoalkeeperJersey: 1 },
    { Type: "Goal", TeamId: 1, Period: 3, GameTime: 2650, Key: "Goal_4", ScorerJersey: 8, HomeTeamGoals: 2, AwayTeamGoals: 1, GoalType: "TM" },
    { Type: "Goal", TeamId: 1, Period: 3, GameTime: 2690, Key: "Goal_5", ScorerJersey: 8, GoalType: "" },
  ];
  const rep = { GamesUpdate: [{ Id: id, SubSerieID: o.ssid || 77, SubSerieName: "Testserie", LevelName: "U13 Valkoinen", StartDate: date, StartTime: "12:30:00", GameTime: 2700, Arena: "Testhallen", Spectators: 20,
    HomeTeam: { Name: "Hem", Goals: hg, Id: 1 }, AwayTeam: { Name: "Borta", Goals: ag, Id: 2 }, GameStatus: o.status ?? 2, FinishedType: 1 }],
    GameLogsUpdate: logs, Referees: [{ RefereeRole: "Päätuomari", RefereeName: nm }],
    PeriodSummary: { PlayedPeriods: 3, PeriodGoals: [{ Goals: "1-0" }, { Goals: "0-1" }, { Goals: "1-0" }, { Goals: "2-1" }], PeriodSaves: [{ Saves: "5-6" }], PeriodPenMins: [{ PenMins: "2-0" }], PeriodPPGoals: [{ PPGoals: "1-0" }], PeriodPPMins: [{ PPMins: "00:00-02:00" }] },
    GoalkeeperSummary: [{ TeamName: "Hem", TeamGoalkeepers: [{ GkName: nm, GkJersey: 30, GkSaves: [{ Period: 1, Saves: 5 }, { Period: 0, Saves: 12 }] }] }, { TeamName: "Borta", TeamGoalkeepers: [{ GkName: nm, GkJersey: 1, GkSaves: [{ Period: 0, Saves: 20 }] }] }] };
  const sum = { HomeTeamGameRoster: { Players: [P(101, 30, "MV"), P(107, 7, "OL"), P(108, 8)] }, AwayTeamGameRoster: { Players: [P(201, 1, "MV"), P(209, 9, "VP")] } };
  return { rep, sum };
}
const sched = (id, o = {}) => ({ GameID: id, SubSerieID: o.ssid || 77, SubSerieName: "Testserie", LevelName: "U13 Valkoinen", GameDate: o.date || "10.10.2026", GameTime: "12:30:00", HomeTeam: 1, AwayTeam: 2, HomeTeamAbbrv: "Hem", AwayTeamAbbrv: "Borta",
  HomeGoals: o.hg ?? 2, AwayGoals: o.ag ?? 1, GameStatus: o.status ?? 2, FinishedType: 1, GameEffTime: 2700, RinkName: "Testhallen", Spectator: 20, DeniedStats: o.ds || 0, DeniedResults: 0 });

/* Leijonat TV: ltv.map gid → händelser. Namn finns i svaren, precis som på riktigt. */
const ltvAnswer = (ltv, u) => {
  ltv.n++;
  if (ltv.down) return new Response("nej", { status: 503 });
  if (/broadcast\//.test(u.pathname)) { const id = Number(u.searchParams.get("external-broadcast-id")); return new Response(JSON.stringify(ltv.map.has(id) ? [{ id: "s" + id, extId: String(id), streamStart: "2026-10-10T09:30:00.250Z", homeTeam: { name: "HEMLIGNAMN" } }] : [])); }
  return new Response(JSON.stringify(ltv.map.get(Number(u.searchParams.get("broadcast-id").slice(1)))));
};
const LTV = [["GOAL", "HOME", 1, 100, "09:33:01.123", 107, [108]], ["PENALTY", "HOME", 2, 1000, "09:55:00.000", 107, []], ["GOAL", "AWAY", 2, 1300, "10:02:00.500", 209, []], ["CLOCK", "HOME", 2, 1300, "10:02:00.500", 209, []]]
  .map(([eventType, teamType, period, timeInSecs, t, pid, as], i) => ({ id: "x" + i, extId: String(900 + i), eventType, teamType, period, timeInSecs, timeStamp: "2026-10-10T" + t + "Z", name: eventType === "PENALTY" ? "Koukkaaminen" : undefined,
    actionPlayer: { extId: String(pid), firstName: "Testi", lastName: "HEMLIGNAMN" }, assistingPlayers: as.map(x => ({ extId: String(x), lastName: "HEMLIGNAMN" })) }));
/* Worker + fejkad tulospalvelu. games: Map gid → {rep, sum}, fail: gid → statuskod */
function setup() {
  const env = { DB: localD1(), INGEST_KEY: KEY }, games = new Map(), fail = new Map(), calls = [], ltv = { map: new Map(), down: false, n: 0 };
  globalThis.fetch = async url => {
    if (/livearenasports/.test(url)) return ltvAnswer(ltv, new URL(url));
    const u = new URL(url), id = Number(u.searchParams.get("gameid")); calls.push(u.pathname.slice(1) + ":" + id);
    if (fail.has(id)) return new Response("nej", { status: fail.get(id) });
    const x = games.get(id), none = { GamesUpdate: null, GameLogsUpdate: null };
    return new Response(JSON.stringify(/getgamereportdata/.test(url) ? (x && x.rep) || none : (x && x.sum) || { HomeTeamGameRoster: { Players: [] }, AwayTeamGameRoster: { Players: [] } }));
  };
  const call = (path, init) => worker.fetch(new Request("https://proxy.test/" + path, init), env, { waitUntil: p => p });
  const fill = (body, key = KEY) => call("match-fill", { method: "POST", headers: { "x-ingest-key": key }, body: JSON.stringify(body) });
  return { env, games, fail, calls, ltv, call, fill, get: async p => (await call(p)).json() };
}
const open = async x => JSON.parse(await unzip(x.z));
const dump = env => JSON.stringify(["matches", "match_series"].map(t => env.DB.raw.prepare("SELECT * FROM " + t).all()));

test("matchen packas utan namn, och de uppackade siffrorna är desamma som i protokollet", async () => {
  const { rep, sum } = upstream(1), g = sched(1), p = packGame({ ...g, ...metaOf(rep) }, rep, sum), t = JSON.stringify(p);
  assert.ok(!/HEMLIG|Testi|2013-05|bild|549049/i.test(t), "inga namn, födelsedatum, bilder eller LinkID");
  const u = unpackGame(JSON.parse(t));
  assert.deepEqual(gameLines(u.g, u.rep, u.sum), gameLines(g, rep, sum));
  assert.equal(matchFp(u.g), "2-2-1-1");
  assert.equal(u.g.GameDate, "2026-10-10");
  const L = u.rep.GameLogsUpdate;
  assert.deepEqual([L[2].HomeTeamGoals, L[2].AwayTeamGoals], [0, 0], "ställningen 0–0 är inte detsamma som att den saknas");
  assert.deepEqual([L.at(-1).HomeTeamGoals, L.at(-1).AwayTeamGoals], [null, null], "saknad ställning");
  assert.deepEqual([L[3].Plus, L[3].Minus, L[3].GoalType, L[3].Key, L[2].GoalSpecialTypeEN], ["7 8", "9", "YV", "Goal_1", "Penalty shot - no goal"]);
  assert.equal(await unzip(await zip(t + "åäö")), t + "åäö");
});

test("GET match: hämtas och sparas när den saknas, sedan svarar registret utan anrop", async () => {
  const s = setup(); s.games.set(5, upstream(5));
  const r = await s.get("match?season=2027&gid=5&fp=2-2-1-1");
  assert.equal(s.calls.length, 2);
  assert.equal(r.game.fp, "2-2-1-1");
  const p = await open(r.game);
  assert.deepEqual([p.m.h, p.m.a, p.m.ss], [[1, "Hem"], [2, "Borta"], 77]);
  assert.ok(!/HEMLIG|Testi/i.test(JSON.stringify(p) + dump(s.env)));
  await s.get("match?season=2027&gid=5&fp=2-2-1-1");
  assert.equal(s.calls.length, 2, "andra gången ur registret");
  const t = await s.get("matches?season=2027&tid=2");
  assert.deepEqual(t.games.map(x => x.gid), [5]);
  assert.equal((await s.get("matches?season=2027&tid=3")).games.length, 0);
  assert.equal((await s.get("matches?season=2027&tid=1&ssid=78")).games.length, 0);
  assert.equal((await s.get("matches?season=2027&ssid=77")).games.length, 1);
  assert.equal((await s.call("matches?season=2027")).status, 400);
});

test("GET match: ändrat resultat och färska matcher hämtas om, men inte hur ofta som helst", async () => {
  const s = setup(), age = ms => s.env.DB.raw.prepare("UPDATE matches SET at = at - ?").run(ms);
  s.games.set(5, upstream(5));
  await s.get("match?season=2027&gid=5&fp=2-2-1-1");
  s.games.set(5, upstream(5, { hg: 3 }));
  await s.get("match?season=2027&gid=5&fp=2-3-1-1");
  assert.equal(s.calls.length, 2, "nyss hämtad: väntar tio minuter");
  age(11 * 6e4);
  assert.equal((await s.get("match?season=2027&gid=5&fp=2-3-1-1")).game.fp, "2-3-1-1");
  assert.equal(s.calls.length, 4);
  // spelad i dag: kontrolleras igen efter en timme även om resultatet är detsamma
  s.games.set(6, upstream(6, { date: fiDate(Date.now()) }));
  await s.get("match?season=2027&gid=6&fp=2-2-1-1");
  const n = s.calls.length; age(30 * 6e4);
  await s.get("match?season=2027&gid=6&fp=2-2-1-1"); assert.equal(s.calls.length, n);
  age(40 * 6e4);
  await s.get("match?season=2027&gid=6&fp=2-2-1-1"); assert.equal(s.calls.length, n + 2);
});

test("GET match: opålitliga svar sparas inte och en sparad match försvinner inte när tulospalvelu svarar fel", async () => {
  const s = setup();
  s.games.set(5, upstream(5, { status: 1 }));
  assert.equal((await s.call("match?season=2027&gid=5")).status, 404, "pågående match");
  assert.equal((await s.call("match?season=2027&gid=99")).status, 404, "dolt eller okänt protokoll");
  s.fail.set(7, 429);
  assert.equal((await s.call("match?season=2027&gid=7")).status, 429, "appen ska kunna se att det är för många anrop");
  assert.equal((await s.get("matches?season=2027&ssid=77")).games.length, 0);
  s.games.set(8, upstream(8)); await s.get("match?season=2027&gid=8");
  s.env.DB.raw.prepare("UPDATE matches SET at = 0").run(); s.fail.set(8, 500);
  assert.equal((await s.get("match?season=2027&gid=8&fp=2-9-9-1")).game.fp, "2-2-1-1", "den sparade matchen gäller");
  assert.equal((await worker.fetch(new Request("https://x/match?season=2027&gid=8"), {}, {})).status, 404, "utan databas");
});

test("match-fill kräver nyckeln, och U11–U12 (dolt protokoll) sparas ur laguppställningen", async () => {
  const s = setup(), g = sched(9, { ds: 1 });
  s.games.set(9, { rep: null, sum: { HomeTeamGameRoster: { Players: [P(101, 30, "MV", { GA: 1, Saves: 9 }), P(107, 7, "KP", { Goals: 2, PenMin: 1 })] }, AwayTeamGameRoster: { Players: [P(209, 9, "KP", { Goals: 1 })] } } });
  assert.equal((await s.fill({ season: SEASON, game: g }, "fel")).status, 403);
  assert.equal((await s.call("match?season=2027&gid=9")).status, 404, "det öppna anropet sparar inte dolda matcher");
  const r = await (await s.fill({ season: SEASON, game: g })).json();
  assert.equal(r.ok, true);
  assert.ok(!s.calls.includes("gamereport/getgamereportdata:9") || s.calls.filter(c => c === "gamereport/getgamereportdata:9").length === 1, "jobbet frågar inte efter dolda protokoll");
  const u = unpackGame(await open((await s.get("matches?season=2027&ssid=77")).games[0]));
  assert.equal(u.rep, null);
  assert.deepEqual(boxLines(u.g, u.sum), boxLines(g, s.games.get(9).sum));
  // samma innehåll igen: bara tidsstämpeln skrivs
  assert.equal((await (await s.fill({ season: SEASON, game: g })).json()).same, 1);
});

const ctx = (s, list, o = {}) => ({ season: SEASON, now: SEASON, subs: [{ id: 77, name: "Testserie", level: "U13" }], get: async () => [{ Games: list }], official: o.official,
  fill: async b => { const r = await s.fill(b); if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status }); return r.json(); },
  state: q => s.get("match-state?" + new URLSearchParams(q)), matches: q => s.get("matches?" + new URLSearchParams(q)), timeUp: o.timeUp || (() => false), full: () => false, log: o.log || (() => {}), ...o.x });

test("nattligt jobb: bara nya, ändrade och färska matcher hämtas, och serien kontrolleras mot förbundets summor", async () => {
  const s = setup(), logs = [], today = fiDate(Date.now());
  s.games.set(1, upstream(1)); s.games.set(2, upstream(2, { date: today })); s.games.set(3, upstream(3));
  const list = [sched(1), sched(2, { date: today }), sched(3, { status: 0 })];
  // Förbundets lista: [pid, tid, lag, matcher, mål, assist, utv.min]. Spelaren 209 har ett mål för mycket där.
  const official = new Map([[77, [[107, 1, "Hem", 2, 2, 0, 4], [108, 1, "Hem", 2, 4, 2, 0], [209, 2, "Borta", 2, 3, 0, 0], [999, 1, "Hem", 0, 0, 0, 0]]]]);
  let st = await crawlMatches(ctx(s, list, { official, log: m => logs.push(m) }));
  assert.equal(st.games, 2, "inte kommande matcher");
  assert.deepEqual([st.ok, st.chk, st.diff.g], [2, 3, 1]);
  assert.match(logs[0], /2 av 3 spelare stämmer exakt \(avvikelser: matcher 0, mål 1/);
  assert.ok(!/HEMLIG|Hem\b/.test(logs[0]));
  let n = s.calls.length;
  st = await crawlMatches(ctx(s, list, { official }));
  assert.deepEqual([st.games, st.same, s.calls.length - n], [0, 1, 0], "andra gången: inga anrop");
  // Nästa natt: protokollet från i dag har rättats utan att resultatet ändrats
  s.env.DB.raw.prepare("UPDATE matches SET at = at - ?").run(20 * 36e5);
  s.games.get(2).rep.GameLogsUpdate[3].FirstAssistJersey = 0; n = s.calls.length;
  st = await crawlMatches(ctx(s, list, { official }));
  assert.deepEqual([st.games, st.again, s.calls.length - n], [0, 1, 2], "bara den färska matchen kontrolleras");
  // Ändrat resultat i en gammal match
  s.games.set(1, upstream(1, { hg: 5 }));
  st = await crawlMatches(ctx(s, [sched(1, { hg: 5 }), list[1]], { official }));
  assert.equal(st.games, 1);
});

test("nattligt jobb: avbryts tiden eller svarar tulospalvelu fel blir serien inte klar, och fortsätter nästa gång", async () => {
  const s = setup(); [1, 2].forEach(i => s.games.set(i, upstream(i)));
  s.fail.set(2, 500);
  let st = await crawlMatches(ctx(s, [sched(1), sched(2)]));
  assert.deepEqual([st.games, st.fail, st.part, st.series], [1, 1, 1, 0]);
  assert.deepEqual((await s.get("match-state?season=2027")).series, []);
  s.fail.clear();
  st = await crawlMatches(ctx(s, [sched(1), sched(2)]));
  assert.deepEqual([st.games, st.series], [1, 1], "bara den som saknades");
  // tidigare säsong som är klar: inte ens spelschemat hämtas
  let asked = 0;
  st = await crawlMatches(ctx(s, [], { x: { now: SEASON + 1, get: async () => { asked++; return []; } } }));
  assert.deepEqual([st.same, asked], [1, 0]);
});

test("spärrlistan: spelaren tas bort ur registret och kommer inte tillbaka", async () => {
  const s = setup(), post = b => s.call("ingest", { method: "POST", headers: { "x-ingest-key": KEY }, body: JSON.stringify(b) });
  s.games.set(5, upstream(5));
  await post({ season: SEASON, ssid: 1, name: "S", level: "U14", hash: "h", rows: [[107, 1, "Hem", 3, 1, 1, 0, 2013], [108, 1, "Hem", 3, 1, 1, 0, 2013]] });
  await s.get("match?season=2027&gid=5");
  assert.equal((await s.get("career?pid=107")).rows.length, 1);
  assert.equal((await s.fill({ hide: 107 }, "fel")).status, 403);
  s.env.DB.raw.exec("INSERT INTO hidden (pid, at) VALUES (107, 0)");
  const logs = [], c = { ...ctx(s, []), get: (p, q) => s.get(p + "?" + new URLSearchParams(q)), log: m => logs.push(m) };
  assert.equal(await eraseHidden(c), 1);
  assert.ok(!/107/.test(logs.join()), "vem det gäller skrivs inte i den publika loggen");
  assert.ok(!(await open((await s.get("matches?season=2027&tid=1")).games[0])).ro[0].some(x => x[0] === 107), "borttagen ur sparade matcher direkt");
  assert.equal(await eraseHidden(c), 0, "bara en gång");
  await s.fill({ season: SEASON, game: sched(5) });
  await post({ season: SEASON, ssid: 1, name: "S", level: "U14", hash: "h2", rows: [[107, 1, "Hem", 4, 1, 1, 0, 2013], [108, 1, "Hem", 4, 1, 1, 0, 2013]] });
  await post({ season: SEASON, ssid: 2, games: [{ gid: 5, fp: "x", lines: [[107, 1, "Hem", 0, 1, 0, 0, 0, 0, 0]] }] });
  assert.equal((await s.get("career?pid=107")).rows.length, 0);
  assert.equal((await s.get("career?pid=108")).rows[0].gp, 4);
  const u = unpackGame(await open((await s.get("matches?season=2027&ssid=77")).games[0]));
  assert.deepEqual(u.sum.HomeTeamGameRoster.Players.map(x => [x.PersonID, x.JerseyNr]), [[101, 30], [0, 7], [108, 8]], "matchens resultat stämmer fortfarande, men spelaren går inte att koppla");
  const M = totals([u]); assert.equal(M.has("107|1"), false); assert.equal(compareTotals(M, [[108, 1, "Hem", 1, 2, 1, 0]]).ok, 1);
});

import { crawl, nightStart, practice } from "../scripts/crawl.mjs";
test("nattligt jobb: hela kedjan sparar matcherna, och en andra start samma natt gör inte om pågående säsong", async () => {
  const s = setup(); s.games.set(1, upstream(1));
  let calls = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1);
    if (["ingest", "crawl-state", "norms", "pline-totals", "match-fill", "match-state", "matches", "career"].includes(p)) return s.call(p + u.search, init);
    calls.push(p);
    const J = b => new Response(JSON.stringify(b));
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U14 Valkoinen" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: 77, subSerieName: "Testserie" }]);
    if (p === "helpers/getplayers") return J({ Players: [{ PlayerID: 107, TeamID: 1, TeamAbbrv: "Hem", PlayerGames: 1, PlayerGoals: 1, PlayerAssists: 0, PlayerPenaltyMin: 2, Yob: "2013" }] });
    if (p === "helpers/getgames") return J([{ Games: [sched(1)] }]);
    return new Response("{}", { status: 404 });
  };
  const logs = [], opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: SEASON, seasons: 1, full: 0, key: KEY, log: m => logs.push(m) };
  await crawl(opts);
  assert.ok(logs.some(m => /Matcher 2027: 1 nya .*1 av 1 spelare stämmer exakt/.test(m)), logs.join("\n"));
  assert.equal((await s.get("matches?season=2027&ssid=77")).games.length, 1);
  calls = []; await crawl(opts);
  assert.equal(calls.length, 0, "redan uppdaterad i natt");
  // Dygnets skrivgräns gäller alla körningar tillsammans
  const wrote = (await s.get("match-state?season=2000")).series[0][2]; assert.ok(wrote > 0);
  s.env.DB.raw.exec("DELETE FROM matches; DELETE FROM match_series WHERE season = 2027");
  await crawl({ ...opts, maxRows: wrote });
  assert.equal((await s.get("matches?season=2027&ssid=77")).games.length, 0, "gränsen nådd av den förra körningen");
  await crawl(opts);
  s.env.DB.raw.prepare("UPDATE match_series SET at = at - ?").run(DAY);
  await crawl(opts);
  assert.ok(calls.includes("helpers/getgames"), "nästa natt");
  assert.equal(new Date(nightStart(Date.parse("2026-12-23T06:00:00Z"))).toISOString(), "2026-12-22T21:00:00.000Z");
  assert.equal(new Date(nightStart(Date.parse("2026-12-23T21:30:00Z"))).toISOString(), "2026-12-23T21:00:00.000Z");
});

test("Leijonat TV: händelserna sparas utan namn, och kommer tillbaka i samma form", async () => {
  const w = setup(); w.games.set(1, upstream(1)); w.games.set(2, upstream(2)); w.ltv.map.set(1, LTV);
  const a = (await w.get("match?season=2027&gid=1")).game, b = (await w.get("match?season=2027&gid=2")).game;
  assert.ok(!/HEMLIG|Testi /i.test(JSON.stringify(await open(a))));
  const u = unpackGame(await open(a)).lt;
  assert.deepEqual(u.b, { id: "s1", streamStart: "2026-10-10T09:30:00.250Z" });
  assert.deepEqual(u.evs.map(e => [e.eventType, e.teamType, e.period, e.timeInSecs, e.timeStamp, e.actionPlayer.extId, e.assistingPlayers.map(x => x.extId), e.extId, e.name]),
    LTV.slice(0, 3).map(e => [e.eventType, e.teamType, e.period, e.timeInSecs, e.timeStamp, e.actionPlayer.extId, e.assistingPlayers.map(x => x.extId), e.extId, e.name || ""]));
  assert.deepEqual(unpackGame(await open(b)).lt, { b: null, evs: [] }, "ingen sändning");
});

test("Leijonat TV svarar inte: matchen sparas ändå, sparade händelser behålls, och nattjobbet kompletterar", async () => {
  const w = setup(); for (const id of [1, 2]) { w.games.set(id, upstream(id)); w.ltv.map.set(id, LTV); }
  await w.fill({ season: SEASON, game: sched(1) });
  w.ltv.down = true;
  assert.equal((await (await w.fill({ season: SEASON, game: sched(2) })).json()).tv, 0);
  w.games.set(1, upstream(1, { hg: 3 })); await w.fill({ season: SEASON, game: sched(1, { hg: 3 }) });
  const g1 = (await w.get("matches?season=2027&tid=1")).games;
  assert.equal(unpackGame(await open(g1[0])).lt.evs.length, 3, "händelserna finns kvar fast matchen skrevs om");
  assert.equal(unpackGame(await open(g1[1])).lt, undefined);
  assert.deepEqual(await w.get("match-state?season=2027&tv=1"), { gids: [2] });
  assert.equal((await (await w.fill({ season: SEASON, tv: 2 })).json()).tv, 0);
  w.ltv.down = false; w.calls.length = 0;
  assert.equal((await (await w.fill({ season: SEASON, tv: 2 })).json()).tv, 2);
  assert.equal(w.calls.length, 0, "inga anrop till tulospalvelu");
  assert.deepEqual((await w.get("match-state?season=2027&tv=1")).gids, []);
  // spärrlistan gäller även händelserna
  w.env.DB.raw.exec("INSERT INTO hidden (pid, at) VALUES (107, 5)"); await w.fill({ season: SEASON, tv: 1 });
  const p = await open((await w.get("matches?season=2027&tid=1")).games[0]);
  assert.ok(!JSON.stringify(p.lt).includes("107")); assert.ok(JSON.stringify(p.lt).includes("108"));
  await w.fill({ season: SEASON, erase: { gid: 1, pid: 108 } });
  assert.ok(!JSON.stringify(await open((await w.get("matches?season=2027&tid=1")).games[0])).includes("108"));
});

test("nattligt jobb: är Leijonat TV nere provas bara fem matcher till, och serien blir ändå klar", async () => {
  const w = setup(), list = []; for (let i = 1; i <= 9; i++) { w.games.set(i, upstream(i)); list.push(sched(i)); }
  w.ltv.down = true; const log = [];
  const run = () => crawlMatches({ season: SEASON, now: SEASON, subs: [{ id: 77 }], get: async () => [{ Games: list }], fill: async b => (await w.fill(b)).json(), state: q => w.get("match-state?" + new URLSearchParams(q)), matches: q => w.get("matches?" + new URLSearchParams(q)), timeUp: () => false, full: () => false, log: x => log.push(x) });
  await run(); assert.equal(w.ltv.n, 9 + 5); assert.match(log[0], /9 utan svar/);
  for (let i = 1; i <= 9; i++) w.ltv.map.set(i, LTV);
  w.ltv.down = false; w.calls.length = 0; await run();
  assert.match(log[1], /9 kompletterade/); assert.equal(w.calls.length, 0);
});

test("träningsnivåer: känns igen, sparas märkta och kan hämtas för sig", async () => {
  assert.deepEqual(["Harjoitusottelut, U15", "Harjoitusottelut, N12", "Harjoitusottelut, U20", "Harjoitusottelut, Mestis", "Harjoitusottelut, II-V divisioona", "U15 AA"].map(practice), [true, true, true, false, false, false]);
  const w = setup(), x = upstream(5, { ssid: 90 }); x.rep.GamesUpdate[0].LevelName = "Harjoitusottelut, U13"; w.games.set(5, x); w.games.set(1, upstream(1));
  await w.fill({ season: SEASON, game: { ...sched(5, { ssid: 90 }), LevelName: "Harjoitusottelut, U13" } }); await w.fill({ season: SEASON, game: sched(1) });
  assert.deepEqual((await w.get("matches?season=2027&tid=1&tr=1")).games.map(g => [g.gid, g.tr]), [[5, 1]]);
  assert.equal((await w.get("matches?season=2027&tid=1")).games.length, 2);
});

test("nivåernas åldersgräns ur nya och gamla namn, samma regel i appen och i jobbet", async () => {
  const { levelAge } = await import("../proxy/worker.js"), { junior, busyHours } = await import("../scripts/crawl.mjs"), fs = await import("node:fs");
  const N = { "U15 AA": 15, "U 9 Leijonaliiga": 9, "N16": 16, "Nuorten SM-Liiga": 20, "B-nuorten Mestis": 18, "B2-nuorten SM-sarja": 17, "C-nuorten Aluesarja": 16, "C2 AAA": 15, "D1 AA": 14, "D2 A": 13, "E1": 12, "E1 AA": 12, "E2": 11,
    "A-tyttöjen SM-sarja": 20, "B-tyttöjen aluesarja": 18, "C-tyttöjen SM-sarja": 16, "D-tytöt": 14, "E-tytöt": 12, "F-tytöt": 0, "F1 Leijonaliiga": 0, "Mestis": 0, "II-divisioona": 0, "National Team U20": 0, "Naisten Liiga": 0, "Harjoitusottelut, U15": 0, "Liiton C-D- junioriturnaukset": 0 };
  for (const [n, a] of Object.entries(N)) assert.equal(levelAge(n), a, n);
  assert.equal(junior("D1 AA"), true); assert.equal(junior("F1 Leijonaliiga"), false);
  const cut = f => { const s = fs.readFileSync(new URL(f, import.meta.url), "utf8"), a = s.indexOf("function levelAge(name) {"); return s.slice(a, s.indexOf("\n}\n", a)); };
  assert.equal(cut("../src/filapp/js/120-scouting.js"), cut("../proxy/worker.js"));
  assert.deepEqual([12, 13, 20, 21].map(h => busyHours(Date.UTC(2026, 0, 1, h, 30))), [false, true, true, false]);
});

test("historik: säsongerna fylls bakåt en gång, aldrig på matchtid, och matcher som inte finns stoppar inte", async () => {
  const s = setup(), calls = [], logs = [];
  const at = (id, season) => { const x = upstream(id, { date: "10.10." + (season - 1) }); return x; };
  s.games.set(1, at(1, 2027)); s.games.set(2, at(2, 2026)); s.games.set(3, at(3, 2025));
  s.fail.set(4, 404); // står i schemat men finns inte
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams), season = +q.season;
    if (["ingest", "crawl-state", "norms", "pline-totals", "match-fill", "match-state", "matches", "career"].includes(p)) return s.call(p + u.search, init);
    calls.push(p + ":" + season); const J = b => new Response(JSON.stringify(b));
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U14 AA" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: 77, subSerieName: "Testserie" }]);
    // 2025: listan gäller hela nivån (ett lag som inte spelar i serien) och kan inte jämföras
    if (p === "helpers/getplayers") return J({ Players: [{ PlayerID: 107, TeamID: 1, TeamAbbrv: "Hem", PlayerGames: 1, PlayerGoals: 1, PlayerPenaltyMin: 2, Yob: "2013" }, ...(season === 2025 ? [{ PlayerID: 999, TeamID: 50, PlayerGames: 3 }] : [])] });
    if (p === "helpers/getgames") return J([{ Games: season === 2027 ? [sched(1)] : season === 2026 ? [sched(2, { date: "10.10.2025" }), sched(4, { date: "11.10.2025" })] : [sched(3, { date: "10.10.2024" })] }]);
    return new Response("{}", { status: 404 });
  };
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: SEASON, seasons: 1, full: 0, key: KEY, histFrom: 2025, busy: () => true, log: m => logs.push(m) };
  await crawl(opts);
  assert.equal((await s.get("matches?season=2026&tid=1")).games.length, 0, "matchtid: ingen historik");
  await crawl({ ...opts, busy: () => false });
  assert.equal((await s.get("matches?season=2026&tid=1")).games.length, 1); assert.equal((await s.get("matches?season=2025&tid=1")).games.length, 1);
  assert.ok(logs.some(m => /Matcher 2026: 1 nya .*1 saknar uppgifter i tulospalvelu.*1 av 1 spelare/.test(m)), logs.join("\n"));
  assert.ok(logs.some(m => /Matcher 2025: 1 nya/.test(m) && !/Kontroll/.test(m)), "nivålistan jämförs inte");
  calls.length = 0; await crawl({ ...opts, busy: () => false });
  assert.deepEqual(calls, [], "klara säsonger kostar inga anrop");
});

test("kontrollen mot förbundets summor räknar per spelare, även för den som spelat för två lag i serien", () => {
  const T = new Map([["5|1", [3, 1, 0, 2]], ["5|2", [2, 0, 4, 0]], ["6|1", [1, 0, 0, 0]]]);
  assert.deepEqual(compareTotals(T, [[5, 1, "A", 5, 1, 4, 2], [6, 1, "A", 2, 0, 0, 0], [7, 1, "A", 0, 0, 0, 0]]), { ok: 1, chk: 2, nl: 0, diff: { gp: 1, g: 0, a: 0, u: 0 } });
});

/* Mellanserien i U16 SM och slutspelet i U20 Mestis finns inte i listan över serier, bara i grundseriens spelschema */
test("nattligt jobb: gömda delserier läses in med grundserien, en gång, och räknas i kontrollen", async () => {
  const s = setup(), logs = []; [1, 2, 3].forEach(i => s.games.set(i, upstream(i))); s.games.set(4, upstream(4, { ssid: 901 })); s.games.set(5, upstream(5, { ssid: 78 }));
  const L77 = [sched(1), sched(2), sched(4, { ssid: 901 }), sched(5, { ssid: 78 })], L78 = [sched(5, { ssid: 78 }), sched(4, { ssid: 901 })];
  const off = n => [[107, 1, "Hem", n, n, 0, 2 * n], [108, 1, "Hem", n, 2 * n, n, 0], [101, 1, "Hem", n, 0, 0, 0]];
  const x = { now: SEASON + 1, subs: [{ id: 77 }, { id: 78 }], get: async (p, q) => [{ Games: q.subSerieId === 77 ? L77 : L78 }] }, official = new Map([[77, off(3)], [78, off(1)]]);
  // Som före rättelsen: serie 77 är klar utan den gömda matchen och stämde inte, serie 78 stämde
  const { fnv } = await import("../scripts/matches.mjs"), { gameFp } = await import("../scripts/protocol.mjs"), old = L => "v1" + fnv(JSON.stringify(L.map(g => [g.GameID, gameFp(g)])));
  for (const g of [L77[0], L77[1], L78[0]]) await s.fill({ season: SEASON, game: g });
  await s.fill({ season: SEASON, series: { ssid: 77, hash: old(L77.slice(0, 2)), n: 2, ok: 0, chk: 3 } }); await s.fill({ season: SEASON, series: { ssid: 78, hash: old(L78.slice(0, 1)), n: 1, ok: 3, chk: 3 } });
  let asked = 0, st = await crawlMatches(ctx(s, null, { official: async id => { asked++; return official.get(id); }, log: m => logs.push(m), x }));
  assert.deepEqual([st.games, st.ok, st.chk, st.fail], [1, 3, 3, 0], logs[0]);
  assert.equal(asked, 1, "serien som redan stämde jämförs inte igen");
  assert.deepEqual((await s.get("matches?season=2027&ssid=901")).games.map(g => g.gid), [4], "sparas under sin egen serie");
  const S = (await s.get("match-state?season=2027")).series.filter(y => y[0]);
  assert.deepEqual(S.map(y => [y[0], y[1].slice(0, 3), ...y.slice(2)]), [[77, "v1b", 3, 3, 3], [78, "v1b", 1, 3, 3]], "matchen räknas inte i båda serierna");
  st = await crawlMatches(ctx(s, null, { official, x: { ...x, get: async () => assert.fail("klar säsong hämtas inte igen") } }));
  assert.equal(st.same, 2);
  // Pågående säsong: ny gömd match hittas, oförändrat kostar inga matchanrop
  s.games.set(6, upstream(6, { ssid: 901 })); L77.push(sched(6, { ssid: 901 })); official.set(77, off(4));
  st = await crawlMatches(ctx(s, null, { official, x: { ...x, now: SEASON } })); assert.deepEqual([st.games, st.ok, st.chk], [1, 3, 3]);
  const n = s.calls.length; st = await crawlMatches(ctx(s, null, { official, x: { ...x, now: SEASON } })); assert.deepEqual([st.games, st.same, s.calls.length - n], [0, 2, 0]);
});

test("nattligt jobb: lag utan laguppställning hos tulospalvelu är inte en avvikelse, men bara så många matcher som saknas", async () => {
  const s = setup(), logs = [], b = upstream(2); b.sum = { ...b.sum, HomeTeamGameRoster: { Players: [] } }; s.games.set(1, upstream(1)); s.games.set(2, b);
  const official = new Map([[77, [[107, 1, "Hem", 2, 2, 0, 4], [108, 1, "Hem", 3, 4, 2, 0], [101, 1, "Hem", 2, 0, 0, 0], [209, 2, "Borta", 2, 3, 0, 0]]]]);
  const st = await crawlMatches(ctx(s, [sched(1), sched(2)], { official, log: m => logs.push(m) }));
  assert.deepEqual([st.nl, st.ok, st.chk, st.diff.gp, st.diff.g], [2, 0, 2, 1, 2], "108 saknar två matcher men laget bara en uppställning, 209 har ett mål för mycket");
  assert.match(logs[0], /2 spelare i lag där tulospalvelu saknar laguppställning är inte jämförda/);
});

test("databasen: ett lags eller en series matcher läses med index, inte hela säsongen (gränsen är 5 miljoner lästa rader per dygn)", async () => {
  const w = setup(), db = w.env.DB, raw = db.raw, seen = [], prep = db.prepare.bind(db);
  await w.fill({ season: SEASON, series: { ssid: 1, hash: "x", n: 0, ok: 0, chk: 0 } });
  const ins = raw.prepare("INSERT INTO matches (season, gid, ssid, d, h, a, fp, v, at, tr, tv, z) VALUES (?, ?, ?, 'd', ?, ?, 'f', 1, 1, 0, 2, 'z')");
  for (let i = 1; i <= 600; i++) ins.run(SEASON, i, 1 + i % 20, i % 50 + 1, (i * 7) % 50 + 1);
  db.prepare = q => { if (/FROM matches/.test(q)) seen.push(q); return prep(q); };
  assert.equal((await w.get("matches?season=2027&tid=5")).games.length, new Set([...Array(600)].map((_, i) => i + 1).filter(i => i % 50 + 1 === 5 || (i * 7) % 50 + 1 === 5)).size);
  assert.equal((await w.get("matches?season=2027&ssid=5")).games.length, 30);
  assert.equal((await w.get("match-state?season=2027&ssid=5")).games.length, 30);
  assert.equal(seen.length, 3);
  for (const q of seen) for (const x of raw.prepare("EXPLAIN QUERY PLAN " + q).all().filter(y => /matches/.test(y.detail))) assert.match(x.detail, /INDEX matches_[has] \(season=\? AND (h|a|ssid)=\?\)/, q);
});

test("nattligt jobb: en match utan protokoll och laguppställning stoppar inte en tidigare säsong, men provas igen i pågående", async () => {
  const run = async (now, broken, two = sched(2)) => {
    const s = setup(), logs = []; s.games.set(1, upstream(1)); s.games.set(2, upstream(2)); if (broken === "summary") s.games.get(2).rep = { GamesUpdate: null, GameLogsUpdate: null };
    const real = globalThis.fetch; globalThis.fetch = async u => (/getsummary/.test(u) && /gameid=2(&|$)/.test(u) ? new Response("fel", { status: 500 }) : real(u));
    const st = await crawlMatches(ctx(s, [sched(1), two], { log: m => logs.push(m), x: { now } })), m = await s.get("match-state?season=2027");
    return { st: [st.games, st.none, st.fail, st.series], done: !!m.doneV, log: logs[0] };
  };
  let r = await run(SEASON + 1, "summary");
  assert.deepEqual([r.st, r.done], [[1, 1, 0, 1], true]); assert.match(r.log, /0 fel, 1 saknar uppgifter i tulospalvelu/);
  r = await run(SEASON, "summary"); assert.deepEqual([r.st, r.done], [[1, 0, 1, 0], false], "pågående säsong: provas igen");
  r = await run(SEASON + 1, ""); assert.deepEqual([r.st, r.done], [[1, 0, 1, 0], false], "protokollet finns: tillfälligt fel, provas igen");
  // Dolda protokoll (N12 Junior Aurora Cup): ena laget saknas i schemat
  const half = { ...sched(2, { ds: 1 }), AwayTeam: null, AwayTeamAbbrv: null };
  r = await run(SEASON + 1, "", half); assert.deepEqual([r.st, r.done], [[1, 1, 0, 1], true]);
  r = await run(SEASON, "", half); assert.deepEqual([r.st, r.done], [[1, 0, 1, 0], false], "pågående säsong: provas igen");
  r = await run(SEASON + 1, "", sched(2, { ds: 1 })); assert.deepEqual([r.st, r.done], [[1, 0, 1, 0], false], "båda lagen finns: tillfälligt fel, provas igen");
});
