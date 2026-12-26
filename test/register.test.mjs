// Tester för karriärregistret (längst ner i proxy/worker.js) och det nattliga jobbet (scripts/crawl.mjs).
// D1 ersätts av Nodes inbyggda SQLite, så att SQL-frågorna testas på riktigt. All data är påhittad.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../proxy/worker.js";
import { crawl, junior, compact, pacer } from "../scripts/crawl.mjs";
import { gameLines } from "../scripts/protocol.mjs";

// Minimal D1 ovanpå node:sqlite: prepare().bind().all()/run(), batch()
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { rows_written: Number(db.prepare(sql).run(...args).changes) } }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return { prepare: sql => stmt(sql), batch: async list => Promise.all(list.map(s => (/^\s*SELECT/i.test(s.sql) ? s.all() : s.run().then(r => ({ results: [], meta: r.meta }))))), raw: db };
}
const KEY = "hemlig";
const env = () => ({ DB: fakeD1(), INGEST_KEY: KEY });
const call = (e, path, init) => worker.fetch(new Request("https://proxy.test/" + path, init), e, { waitUntil: p => p });
const post = (e, body, key = KEY) => call(e, "ingest", { method: "POST", headers: { "content-type": "application/json", "x-ingest-key": key }, body: JSON.stringify(body) });

test("register: inmatning kräver nyckeln, karriären läses per spelare, ofärdig säsong syns som inte klar", async () => {
  const e = env();
  assert.equal((await post(e, { season: 2026, ssid: 5, rows: [] }, "fel")).status, 403);
  const rows = Array.from({ length: 25 }, (_, i) => [1000 + i, 7, "Lag", 10, i, 1, 2, 2012]);
  rows.push([501, 8, "Annat", 12, 6, 3, 4, 2013]);
  const r = await post(e, { season: 2026, ssid: 5, name: "U13 lohko 1", level: "U13", hash: "h1", rows });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).written, 27);
  await post(e, { season: 2025, ssid: 4, name: "U12 lohko 2", hash: "h0", rows: [[501, 9, "Gammalt", 8, 1, 0, 0, 2013]] });
  await post(e, { season: 2026, done: 1, n: 1 });
  const c = await (await call(e, "career?pid=501")).json();
  assert.deepEqual(c.rows.map(x => [x.season, x.ssid, x.team, x.g, x.sn]).sort(), [[2025, 4, "Gammalt", 1, "U12 lohko 2"], [2026, 5, "Annat", 6, "U13 lohko 1"]]);
  assert.deepEqual(c.seasons.map(s => [s.season, s.done]), [[2026, 1]]);
  // samma siffror igen skrivs inte, ändrad rad ersätts (dubbleras inte)
  assert.equal((await (await post(e, { season: 2026, ssid: 5, hash: "h1", rows })).json()).written, 1, "bara serieraden");
  assert.equal((await (await post(e, { season: 2026, ssid: 5, hash: "h2", rows: [[501, 8, "Annat", 13, 7, 3, 4, 2013]] })).json()).written, 2);
  const c2 = await (await call(e, "career?pid=501")).json();
  assert.equal(c2.rows.filter(x => x.season === 2026).length, 1);
  assert.equal(c2.rows.find(x => x.season === 2026).g, 7);
  const st = await (await call(e, "crawl-state?season=2026")).json();
  assert.deepEqual(st.series, [[5, "h2"]]);
  assert.equal(st.season.done, 1);
});

test("register: utan databas svarar Workern 404 och appen söker direkt", async () => {
  assert.equal((await call({}, "career?pid=1")).status, 404);
  assert.equal((await call({}, "crawl-state?season=2026")).status, 404);
});

test("nattligt jobb: juniorserier, bara ändrade serier skrivs, gamla säsonger hoppas över när de är klara", async () => {
  const e = env();
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams);
    if (p === "ingest" || p === "crawl-state") return call(e, p + (u.search || ""), init);
    const J = b => new Response(JSON.stringify(b), { status: 200 });
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U13 Valkoinen" }, { LevelID: 2, LevelName: "Mestis" }, { LevelID: 3, LevelName: "U 9 Leijonaliiga" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J(q.levelid === "1" ? [{ subSerieId: 10, subSerieName: "A" }, { subSerieId: 11, subSerieName: "B" }] : [{ subSerieId: 99, subSerieName: "fel nivå" }]);
    if (p === "helpers/getgames") return J([{ Games: [] }]);
    if (p === "helpers/getplayers") return J({ Players: q.subSerieId === "10" ? [{ PlayerID: 501, TeamID: 7, TeamAbbrv: "L", PlayerGames: 3, PlayerGoals: 1, PlayerAssists: 2, PlayerPenaltyMin: 0, Yob: "2014", FirstName: "Testi" }] : [] });
    return new Response("{}", { status: 404 });
  };
  const logs = [];
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 2, full: 0, key: KEY, log: m => logs.push(m) };
  const s1 = await crawl(opts);
  assert.equal(s1.written, 2 * (2 + 1) + 1 + 1, "två säsonger: två serier + rad, klarmarkering");
  const c = await (await call(e, "career?pid=501")).json();
  assert.deepEqual(c.rows.map(r => r.season).sort(), [2026, 2027]);
  assert.ok(!JSON.stringify(logs).includes("Testi"), "inga namn i loggen");
  const s2 = await crawl(opts);
  assert.equal(s2.written, 1, "andra natten: inget ändrat, bara pågående säsong klarmarkeras igen");
  assert.ok(logs.some(m => /Säsong 2026: klar sedan tidigare/.test(m)));
  assert.equal(junior("U13 Valkoinen"), true); assert.equal(junior("U 9 Leijonaliiga"), false); assert.equal(junior("Mestis"), false); assert.equal(junior("N16"), true);
  assert.deepEqual(compact([{ PlayerID: 1, TeamID: 2, TeamAbbrv: "X", FirstName: "Testi", Yob: "2010", RoleAbbrv: "P", DateOfBirth: "2010-08-15" }]), [[1, 2, "X", 0, 0, 0, 0, 2010, "D", 3]], "namn och födelsedatum tas inte med, bara kvartalet");
});

test("nattligt jobb: fel nyckel eller saknad nyckel i Workern stoppar innan tulospalvelu anropas", async () => {
  for (const [e, key, re] of [[env(), "fel", /olika/], [{ DB: fakeD1() }, KEY, /ingen INGEST_KEY/]]) {
    let tp = 0;
    const fetchFn = async (url, init) => { const u = new URL(url), p = u.pathname.slice(1); if (p === "ingest" || p === "crawl-state") return call(e, p + u.search, init); tp++; return new Response("[]"); };
    await assert.rejects(crawl({ fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 1, key, log: () => {} }), re);
    assert.equal(tp, 0);
  }
});

// Påhittad U13-match: hemma 1 (tröjor 1 MV, 7, 9), borta 2 (tröjor 30 MV, 31 MV reserv, 33)
const GAME = { GameID: 900, HomeTeam: 1, AwayTeam: 2, HomeTeamAbbrv: "H", AwayTeamAbbrv: "B", GameStatus: 2, HomeGoals: 2, AwayGoals: 2, FinishedType: 3, GameEffTime: 2700, SubSerieID: 77, DeniedStats: 0, DeniedResults: 0 };
const ROSTER = { HomeTeamGameRoster: { Players: [{ PersonID: 101, JerseyNr: 1, RoleAbbrv: "MV" }, { PersonID: 107, JerseyNr: 7, RoleAbbrv: "HY" }, { PersonID: 109, JerseyNr: 9, RoleAbbrv: "KE" }] },
  AwayTeamGameRoster: { Players: [{ PersonID: 230, JerseyNr: 30, RoleAbbrv: "MV" }, { PersonID: 231, JerseyNr: 31, RoleAbbrv: "MV" }, { PersonID: 233, JerseyNr: 33, RoleAbbrv: "HY" }] } };
const REPORT = { GameLogsUpdate: [
  { Type: "GK_start", TeamId: 1, GameTime: 0, Period: 1, GoalkeeperJersey: 1 },
  { Type: "GK_start", TeamId: 2, GameTime: 0, Period: 1, GoalkeeperJersey: 30 },
  { Type: "Goal", TeamId: 1, GameTime: 100, Period: 1, HomeTeamGoals: 1, AwayTeamGoals: 0, ScorerJersey: 7, FirstAssistJersey: 9, GoalType: "YV" },
  { Type: "Penalty", TeamId: 1, GameTime: 200, Period: 1, Jersey: 9, PenaltyMinutesNumber: 2 },
  { Type: "Penalty", TeamId: 2, GameTime: 210, Period: 1, Jersey: 0, PenaltyMinutesNumber: 2 },
  { Type: "Goal", TeamId: 2, GameTime: 900, Period: 2, HomeTeamGoals: 1, AwayTeamGoals: 1, ScorerJersey: 33 },
  { Type: "Goal", TeamId: 2, GameTime: 950, Period: 2, HomeTeamGoals: 1, AwayTeamGoals: 1, ScorerJersey: 33, GoalType: "RL0" },
  { Type: "GK_out", TeamId: 1, GameTime: 2600, Period: 3, GoalkeeperJersey: 1 },
  { Type: "Goal", TeamId: 2, GameTime: 2650, Period: 3, HomeTeamGoals: 1, AwayTeamGoals: 2, ScorerJersey: 33 },
  { Type: "Goal", TeamId: 1, GameTime: 2690, Period: 3, HomeTeamGoals: 2, AwayTeamGoals: 2, ScorerJersey: 9, FirstAssistJersey: 7, SecondAssistJersey: 1 },
  { Type: "Goal", TeamId: 1, GameTime: 3000, Period: 5, HomeTeamGoals: 3, AwayTeamGoals: 2, ScorerJersey: 7, GoalType: "VL" },
],
  GoalkeeperSummary: [{ TeamName: "H", TeamGoalkeepers: [{ GkJersey: 1, GkSaves: [{ Period: 0, Saves: 20 }] }] },
    { TeamName: "B", TeamGoalkeepers: [{ GkJersey: 30, GkSaves: [{ Period: 0, Saves: 25 }] }] }] };

test("protokoll: rader per spelare och match (mål som räknas, straffslag, lagstraff, målvakter)", () => {
  const L = Object.fromEntries(gameLines(GAME, REPORT, ROSTER).map(r => [r[0], r.slice(1)]));
  // [tid, lag, mv, mål, assist, utv, i mål, insläppta, räddningar]
  assert.deepEqual(L[107], [1, "H", 0, 1, 1, 0, 0, 0, 0], "avgörande straffslag räknas inte");
  assert.deepEqual(L[109], [1, "H", 0, 1, 1, 2, 0, 0, 0]);
  assert.deepEqual(L[101], [1, "H", 1, 0, 1, 0, 1, 1, 20], "målet i tom kasse belastar inte målvakten");
  assert.deepEqual(L[233], [2, "B", 0, 2, 0, 0, 0, 0, 0], "missat straffslag (ställningen ökar inte) räknas inte");
  assert.deepEqual(L[230], [2, "B", 1, 0, 0, 0, 1, 2, 25]);
  assert.deepEqual(L[231], [2, "B", 1, 0, 0, 0, 0, 0, 0], "reservmålvakt: uppställd, inte i mål");
  assert.equal(Object.keys(L).length, 6);
});

test("nattligt jobb: serie utan spelarstatistik räknas ur protokollen, bara nya eller ändrade matcher hämtas", async () => {
  const e = env();
  let game = { ...GAME }, calls = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams);
    if (p === "ingest" || p === "crawl-state") return call(e, p + (u.search || ""), init);
    calls.push(p);
    const J = b => new Response(JSON.stringify(b), { status: 200 });
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U13 Valkoinen" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: 77, subSerieName: "U13 lohko 1" }]);
    if (p === "helpers/getplayers") return J({ Players: [] });
    if (p === "helpers/getgames") return J([{ Games: [game, { ...GAME, GameID: 901, GameStatus: 1 }] }]);
    if (p === "gamereport/getgamereportdata") return J(REPORT);
    if (p === "game/helpers/getsummary") return J(ROSTER);
    return new Response("{}", { status: 404 });
  };
  const logs = [];
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 1, key: KEY, log: m => logs.push(m) };
  await crawl(opts);
  assert.equal(calls.filter(c => c === "gamereport/getgamereportdata").length, 1, "bara spelade matcher");
  let c = await (await call(e, "career?pid=230")).json();
  assert.deepEqual(c.rows.map(r => [r.season, r.ssid, r.sn, r.team, r.gp, r.gg, r.gpl, r.gga, r.gsv, r.src]), [[2027, 77, "U13 lohko 1", "B", 1, 1, 1, 2, 25, "p"]]);
  assert.equal(c.seasons[0].done, 1);
  assert.ok(logs.some(m => /Ur protokollen: 1 matcher \(6 rader\)/.test(m)));
  // natt 2: inget ändrat, inga protokoll hämtas
  calls = [];
  await crawl(opts);
  assert.equal(calls.filter(c => c.startsWith("game")).length, 0);
  // resultatet rättas: matchen hämtas om, de gamla raderna ersätts
  game = { ...GAME, HomeGoals: 3 };
  calls = [];
  await crawl(opts);
  assert.equal(calls.filter(c => c === "gamereport/getgamereportdata").length, 1);
  c = await (await call(e, "career?pid=107")).json();
  assert.equal(c.rows[0].gp, 1, "inte dubbelt");
  // publiceras statistiken senare vinner den (protokollraden visas inte)
  await post(e, { season: 2027, ssid: 77, hash: "x", rows: [[107, 1, "H", 30, 9, 9, 0, 2014]] });
  c = await (await call(e, "career?pid=107")).json();
  assert.deepEqual(c.rows.map(r => [r.gp, r.src || ""]), [[30, ""]]);
});

test("nattligt jobb: U11–U12 ur laguppställningen, bara siffror som stämmer med resultatet och bara pågående säsong", async () => {
  const e = env(), H = [{ PersonID: 101, RoleAbbrv: "MV", GA: 1, Saves: 9 }, { PersonID: 107, RoleAbbrv: "KP", Goals: 2, Assists: 1, PenMin: 1 }];
  const G = { ...GAME, HomeGoals: 2, AwayGoals: 1, DeniedStats: 1 };
  const calls = [], posted = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1);
    if (p === "ingest" && init && init.body) posted.push(JSON.parse(init.body));
    if (["ingest", "crawl-state", "pline-totals", "norms"].includes(p)) return call(e, p + (u.search || ""), init);
    calls.push(u.searchParams.get("season") + " " + p);
    const J = b => new Response(JSON.stringify(b), { status: 200 });
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U12 sarja" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: 77, subSerieName: "U12 lohko 1" }]);
    if (p === "helpers/getplayers") return J({ Players: [] });
    if (p === "helpers/getgames") return J([{ Games: [G] }]);
    if (p === "game/helpers/getsummary") return J({ HomeTeamGameRoster: { Players: H }, AwayTeamGameRoster: { Players: [{ PersonID: 233, RoleAbbrv: "KP", Goals: 0 }] } });
    return new Response("{}", { status: 404 });
  };
  await crawl({ fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 2, key: KEY, log: () => {} });
  assert.ok(!calls.some(c => /getgamereportdata/.test(c)), "dolda protokoll efterfrågas inte");
  assert.equal(calls.filter(c => c === "2027 game/helpers/getsummary").length, 1);
  assert.equal(calls.filter(c => c === "2026 game/helpers/getsummary").length, 0);
  let c = await (await call(e, "career?pid=107")).json();
  assert.deepEqual(c.rows.map(r => [r.season, r.gp, r.g, r.a, r.u, r.lv]), [[2027, 1, 2, 1, 1, "U12 sarja"]]);
  c = await (await call(e, "career?pid=101")).json();
  assert.deepEqual(c.rows.map(r => [r.gg, r.gpl, r.gga, r.gsv]), [[1, 1, 1, 9]]);
  c = await (await call(e, "career?pid=233")).json();
  assert.equal(c.rows.length, 0, "bortalagets mål stämmer inte (0, officiellt 1)");
});

test("register: nivåns hela lista i varje delserie räknas en gång och ersätter spelarens andra rader på nivån", async () => {
  const e = env();
  // Delserierna 21–23 ger samma lista (hela nivåns, även medaljmatcherna), 24 är medaljmatcherna, 30 en annan nivå
  const all = [[501, 7, "Lag", 25, 6, 4, 2, 2012], [502, 7, "Lag", 20, 1, 1, 0, 2012]];
  for (const ssid of [21, 22, 23]) await post(e, { season: 2026, ssid, name: "U14 B, lohko " + ssid, level: "U14 Valkoinen ", hash: "nivå", rows: all });
  await post(e, { season: 2026, ssid: 24, name: "U14 B mitalipelit", level: "U14 Valkoinen", hash: "m", rows: [[501, 7, "Lag", 5, 2, 1, 0, 2012]] });
  await post(e, { season: 2026, ssid: 30, name: "U15 C, lohko 1", level: "U15 Keltainen", hash: "x", rows: [[501, 7, "Lag", 3, 1, 0, 0, 2012]] });
  await post(e, { season: 2026, done: 1, n: 5 });
  const c = await (await call(e, "career?pid=501")).json();
  assert.deepEqual(c.rows.map(x => [x.ssid, x.sn, x.gp, x.agg || 0]).sort((a, b) => a[0] - b[0]), [[21, "U14 Valkoinen", 25, 1], [30, "U15 C, lohko 1", 3, 0]],
    "en rad för nivån (inte tre), medaljmatcherna ingår redan, annan nivå finns kvar");
});

test("nattligt jobb: samma lista i flera delserier skrivs bara en gång", async () => {
  const e = env();
  const list = [{ PlayerID: 501, TeamID: 7, TeamAbbrv: "L", PlayerGames: 3, PlayerGoals: 1, PlayerAssists: 2, PlayerPenaltyMin: 0, Yob: "2012" },
    { PlayerID: 502, TeamID: 7, TeamAbbrv: "L", PlayerGames: 3, PlayerGoals: 0, PlayerAssists: 0, PlayerPenaltyMin: 0, Yob: "2012" }];
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams);
    if (p === "ingest" || p === "crawl-state") return call(e, p + (u.search || ""), init);
    const J = b => new Response(JSON.stringify(b), { status: 200 });
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U14 Valkoinen" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([10, 11, 12].map(id => ({ subSerieId: id, subSerieName: "U14 B, lohko " + id })));
    if (p === "helpers/getplayers") return J({ Players: list });
    return new Response("{}", { status: 404 });
  };
  const s = await crawl({ fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 1, full: 0, key: KEY, log: () => {} });
  assert.equal(s.written, 3 + 2 + 1, "tre serierader, två spelarrader en gång, klarmarkering");
  const c = await (await call(e, "career?pid=501")).json();
  assert.equal(c.rows.length, 1); assert.equal(c.rows[0].sn, "U14 Valkoinen");
});

import { roleOf, quarterOf, levelSeasons, buildNorms, pctFor, pctIn, breakouts, MIN_N } from "../proxy/worker.js";

test("percentiler: position, kvartal, säsong per nivå, grupper och genombrott", () => {
  assert.deepEqual(["H", "P", "MV", "KP", ""].map(roleOf), ["F", "D", "G", "", ""]);
  assert.deepEqual(["2012-01-31", "2012-04-01", "2012-09-30", "2012-12-01", "", "1.2.2012"].map(quarterOf), [1, 2, 3, 4, 0, 0]);
  // Två delserier på samma nivå summeras, protokollrader räknar bara matcher som utespelare
  const L = levelSeasons([
    { pid: 1, season: 2027, ssid: 10, tid: 7, team: "L", lv: "U14 Valkoinen ", gp: 6, g: 2, a: 1, u: 0, yob: 2012, pos: "F", q: 2 },
    { pid: 1, season: 2027, ssid: 11, tid: 7, team: "L", lv: "U14 Valkoinen", gp: 10, g: 5, a: 5, u: 4, yob: 2012, pos: "", q: 2 },
    { pid: 2, season: 2027, ssid: 20, tid: 8, team: "M", lv: "U13 Valkoinen", gp: 10, gg: 8, g: 0, a: 1, u: 0, yob: 0, src: "p" },
  ]);
  assert.deepEqual(L.map(x => [x.pid, x.lv, x.gp, x.g, x.a, x.pos, x.q, x.ssid, x.src]), [[1, "U14 Valkoinen", 16, 7, 6, "F", 2, 11, ""], [2, "U13 Valkoinen", 2, 0, 1, "G", 0, 20, "p"]]);
  // Mittrang: lika värden räknas till hälften
  assert.equal(pctIn([0, 0, 50, 100], 0), 25); assert.equal(pctIn([0, 0, 50, 100], 100), 88);
  // Grupper: minst MIN_N spelare. Position bara där den finns, annars födelseår, annars hela nivån.
  const mk = (pid, yob, pos, p, gp = 10) => ({ pid, season: 2027, lv: "U16 SM-sarja", gp, g: p, a: 0, u: 0, yob, pos, q: 1, ssid: 1, tid: 1, team: "X", src: "" });
  const S = [];
  for (let i = 0; i < MIN_N; i++) S.push(mk(100 + i, 2011, "F", i));
  for (let i = 0; i < 10; i++) S.push(mk(200 + i, 2011, "D", i), mk(300 + i, 2010, "D", i));
  S.push(mk(400, 2011, "G", 0), mk(401, 2011, "F", 50, 4)); // målvakt och för få matcher räknas inte
  const N = buildNorms(S);
  assert.deepEqual(Object.keys(N).sort(), ["U16 SM-sarja|2011|", "U16 SM-sarja|2011|F", "U16 SM-sarja||"]);
  assert.equal(N["U16 SM-sarja|2011|"].n, 40); assert.equal(N["U16 SM-sarja||"].n, 50);
  assert.equal(pctFor(mk(100, 2011, "F", 29), N).ck, "pos");
  assert.equal(pctFor(mk(1, 2011, "D", 9), N).ck, "yob", "backarna 2011 är för få: hela årskullen");
  assert.equal(pctFor(mk(1, 2010, "D", 9), N).ck, "lv", "2010 är för få: hela nivån");
  assert.equal(pctFor(mk(1, 2011, "F", 5, 4), N), null, "för få matcher");
  // Genombrott: ökningen jämförs med den förväntade för samma nivåbyte
  const best = new Map(), prev = {};
  for (let i = 0; i < 20; i++) { best.set(i, { x: { lv: "B", gp: 10, yob: 2011, pos: "", ssid: 1, tid: 1, team: "X", g: 0, a: 0 }, p: { p: 80 } }); prev[i] = [40, 10, "A"]; }
  best.set(99, { x: { lv: "B", gp: 10, yob: 2011, pos: "", ssid: 1, tid: 1, team: "X", g: 9, a: 9 }, p: { p: 95 } }); prev[99] = [10, 10, "A"];
  // Förra säsongen jämförd med hela nivån (spelade i en äldre klass): inget genombrott
  best.set(98, { x: { lv: "B", gp: 10, yob: 2011, pos: "", ssid: 1, tid: 1, team: "X", g: 9, a: 9 }, p: { p: 99 } }); prev[98] = [1, 10, "A", 0];
  best.set(97, { x: { lv: "B", gp: 10, yob: 2011, pos: "", ssid: 1, tid: 1, team: "X", g: 9, a: 9 }, p: { p: 99, ck: "lv" } }); prev[97] = [1, 10, "A", 1];
  const b = breakouts(best, prev);
  assert.deepEqual(b.map(x => x[0]), [99], "+40 är väntat vid bytet A → B, +85 är ett genombrott");
  assert.equal(b[0][13], 40);
});

test("nattligt jobb: jämförelsegrupper, percentiler i karriären och genombrott, utan namn och födelsedatum", async () => {
  const e = env();
  const players = season => Array.from({ length: 40 }, (_, i) => ({ PlayerID: 600 + i, TeamID: 7 + (i % 4), TeamAbbrv: "L" + (i % 4), PlayerGames: 10,
    PlayerGoals: i === 0 ? (season === 2027 ? 60 : 0) : i, PlayerAssists: 0, PlayerPenaltyMin: 0, Yob: "2012", RoleAbbrv: i % 2 ? "H" : "P",
    DateOfBirth: "2012-0" + (1 + (i % 9)) + "-15", FirstName: "Testi", LastName: "Pelaaja" + i }));
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams);
    if (["ingest", "crawl-state", "norms", "pline-totals"].includes(p)) return call(e, p + (u.search || ""), init);
    const J = b => new Response(JSON.stringify(b), { status: 200 });
    if (p === "helpers/getlevels") return J([{ LevelID: 1, LevelName: "U14 Valkoinen" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: Number(q.season) * 10, subSerieName: "U14 Valkoinen, lohko 1" }]);
    if (p === "helpers/getplayers") return J({ Players: players(Number(q.season)) });
    return new Response("{}", { status: 404 });
  };
  const logs = [];
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 2, full: 2, key: KEY, log: m => logs.push(m) };
  await crawl(opts);
  // Registret: position och kvartal, inget datum, inga namn
  const cols = e.DB.raw.prepare("SELECT name FROM pragma_table_info('stats')").all().map(r => r.name);
  assert.ok(cols.includes("pos") && cols.includes("q"));
  assert.ok(!JSON.stringify(e.DB.raw.prepare("SELECT * FROM stats").all()).match(/2012-0|Testi|Pelaaja/), "inget födelsedatum eller namn i registret");
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT pos, q FROM stats WHERE pid = 601 AND season = 2027").get() }, { pos: "F", q: 1 });
  assert.ok(!JSON.stringify(e.DB.raw.prepare("SELECT d FROM norms").all()).match(/Testi|Pelaaja|2012-0/));
  // Karriären: percentiler per säsong
  const c = await (await call(e, "career?pid=600")).json();
  assert.equal(c.q, 1);
  assert.deepEqual(c.pct.map(x => [x.season, x.lv, x.ck, x.n]), [[2027, "U14 Valkoinen", "yob", 40], [2026, "U14 Valkoinen", "yob", 40]]);
  assert.ok(c.pct[0].p >= 95 && c.pct[1].p <= 5, "från sist till först");
  assert.deepEqual([c.pct[0].g, c.pct[0].a, c.pct[0].gp], [60, 0, 10], "spelarens egna siffror, percentilerna i pg och pa");
  assert.ok(c.pct[0].pg >= 95);
  assert.ok(!("pos" in c.rows[0]) && !("q" in c.rows[0]));
  // Genombrott för 2027 (räknas när 2026 är klar i samma körning)
  const b = await (await call(e, "breakouts?season=2027")).json();
  assert.deepEqual(b.list.map(x => x[0]), [600]);
  assert.ok(!JSON.stringify(b).match(/Testi|Pelaaja/));
  assert.ok(logs.some(m => /Säsong 2027: 1 jämförelsegrupper/.test(m)) || logs.some(m => /jämförelsegrupper/.test(m)));
  assert.ok(!JSON.stringify(logs).match(/Testi|Pelaaja/), "inga namn i loggen");
  // Andra natten: 2026 är klar med grupper och hoppas över, genombrotten för 2027 räknas mot den sparade tabellen
  logs.length = 0;
  const s2 = await crawl(opts);
  assert.ok(logs.some(m => /Säsong 2026: klar sedan tidigare/.test(m)));
  assert.equal((await (await call(e, "breakouts?season=2027")).json()).list.length, 1);
  assert.ok(s2.written < 20, "oförändrade rader skrivs inte om: " + s2.written);
  // Nyckeln krävs för jobbets egna anrop
  assert.equal((await call(e, "norms?season=2026&k=~pp")).status, 403);
});

test("register: en äldre databas utan position och kvartal får kolumnerna, och karriären fungerar", async () => {
  const e = env();
  e.DB.raw.exec(`CREATE TABLE stats (pid INTEGER NOT NULL, season INTEGER NOT NULL, ssid INTEGER NOT NULL, tid INTEGER NOT NULL,
     team TEXT, gp INTEGER, g INTEGER, a INTEGER, u INTEGER, yob INTEGER, PRIMARY KEY (pid, season, ssid, tid)) WITHOUT ROWID;
     CREATE TABLE seasons (season INTEGER PRIMARY KEY, done INTEGER, n INTEGER, at INTEGER);
     INSERT INTO stats VALUES (5, 2026, 1, 2, 'X', 3, 1, 1, 0, 2012); INSERT INTO seasons VALUES (2026, 1, 1, 0);`);
  const c = await (await call(e, "career?pid=5")).json();
  assert.equal(c.rows.length, 1); assert.deepEqual(c.pct, []);
  const r = await post(e, { season: 2026, ssid: 1, name: "S", level: "U14", hash: "h", rows: [[5, 2, "X", 4, 1, 1, 0, 2012, "F", 2]] });
  assert.equal(r.status, 200);
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT gp, pos, q FROM stats WHERE pid = 5").get() }, { gp: 4, pos: "F", q: 2 });
});

test("gamla säsonger (till 2019–20) med gamla nivånamn: läses om en gång, och räknas inte som klara innan dess", async () => {
  const e = env(), logs = []; let calls = 0;
  // Som i dag: säsongen är markerad klar, men bara landslagsnivån U18 kom med
  await post(e, { season: 2020, ssid: 5, name: "U18", level: "U18", hash: "x", rows: [[501, 8, "FIN", 2, 0, 0, 0, 2002]] }); await post(e, { season: 2020, done: 1, n: 1 }); await post(e, { season: 2021, done: 1, n: 1 });
  const done = async () => Object.fromEntries((await (await call(e, "career?pid=501")).json()).seasons.map(s => [s.season, s.done]));
  assert.deepEqual(await done(), { 2020: 0, 2021: 1 });
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams), J = b => new Response(JSON.stringify(b));
    if (p === "ingest" || p === "crawl-state") return call(e, p + (u.search || ""), init);
    calls++;
    if (p === "helpers/getlevels") return J(q.season === "2021" ? [] : [{ LevelID: 1, LevelName: "U18" }, { LevelID: 2, LevelName: "C2 AA" }, { LevelID: 3, LevelName: "E1" }, { LevelID: 4, LevelName: "F1 Leijonaliiga" }]);
    if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return J([{ subSerieId: 4 + Number(q.levelid), subSerieName: "S" + q.levelid }]);
    if (p === "helpers/getplayers") { assert.notEqual(q.subSerieId, "5", "serien fanns redan"); return J({ Players: q.subSerieId === "6" ? [{ PlayerID: 501, TeamID: 7, TeamAbbrv: "L", PlayerGames: 20, PlayerGoals: 9, Yob: "2005" }] : [] }); }
    assert.fail("oväntat anrop: " + p); // inga protokoll för gamla säsonger
  };
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2021, seasons: 2, full: 0, key: KEY, matches: false, log: m => logs.push(m) };
  await crawl(opts);
  assert.ok(logs.some(m => /Säsong 2020: 3 nivåer, 3 serier.*klar/.test(m)), logs.join("\n"));
  const c = await (await call(e, "career?pid=501")).json();
  assert.deepEqual(c.rows.filter(r => r.season === 2020).map(r => [r.lv, r.gp]).sort(), [["C2 AA", 20], ["U18", 2]]);
  assert.equal((await done())[2020], 1);
  calls = 0; await crawl({ ...opts }); assert.equal(calls, 1, "bara pågående säsongs nivåer: 2020 är klar");
});

test("takten mot tulospalvelu: ned vid 429, stegvis upp igen, lär sig gränsen", () => {
  const p = pacer(1500), ok = n => { for (let i = 0; i < n; i++) p.ok(); };
  ok(1000); assert.equal(p.gap, 1500, "aldrig fortare än grundtakten");
  p.hit(); assert.equal(p.gap, 4000);
  ok(39); assert.equal(p.gap, 4000); ok(1); assert.equal(p.gap, 3500);
  ok(120); assert.equal(p.gap, 2000); ok(100); assert.equal(p.gap, 2000, "stannar strax under takten som gav spärren");
  p.hit(); assert.equal(p.gap, 4000); ok(39); assert.equal(p.gap, 4000, "räkningen börjar om");
  ok(1 + 200); assert.equal(p.gap, 2500);
  ok(400); assert.equal(p.gap, 2000, "efter lång tid utan spärr provas lite fortare"); ok(800); assert.equal(p.gap, 1500); ok(5000); assert.equal(p.gap, 1500);
  for (let i = 0; i < 20; i++) { p.hit(); ok(3); } assert.equal(p.gap, 4000, "spärr på spärr: aldrig långsammare än fyra sekunder");
  ok(396); assert.equal(p.gap, 4000); ok(1); assert.equal(p.gap, 3500);
  // En server som bara tål ett anrop per 2,2 s: takten hittar dit, med få spärrar
  const q = pacer(1500); let hits = 0, t = 0; const N = 8000;
  for (let i = 0; i < N; i++) { t += q.gap; if (q.gap < 2200) { q.hit(); hits++; t += 60000; } else q.ok(); }
  assert.ok(hits <= 25, hits + " spärrar"); assert.ok(t / N < 3200, "snitt " + t / N);
});

test("det nattliga jobbet: efter en spärr går takten upp igen", async () => {
  let n = 0; const waits = [], logs = [];
  const f = async url => { n++; if (n === 3) return new Response("", { status: 429 });
    const u = String(url), j = /getlevels/.test(u) ? [{ LevelID: 1, LevelName: "U14 Valkoinen" }] : /getdistricts/.test(u) ? [{ DistrictID: 1 }] : /getsubseries/.test(u) ? Array.from({ length: 200 }, (_, i) => ({ subSerieId: i + 1, subSerieName: "S" + i })) : {};
    return new Response(JSON.stringify(j)); };
  await crawl({ fetch: f, sleep: async ms => { waits.push(ms); }, gap: 1500, season: 2027, seasons: 1, full: 0, key: KEY, matches: false, log: m => logs.push(m) });
  const near = v => waits.filter(w => w > v - 400 && w <= v).length;
  assert.equal(waits.filter(w => w === 60e3).length, 1); assert.ok(near(4000) >= 30 && near(4000) <= 45, "fyra sekunder: " + near(4000)); assert.ok(near(2000) > 100, "två sekunder: " + near(2000));
  assert.match(logs.at(-1), /1 gånger 429 \(takt på slutet 2 s\)/);
});

test("det nattliga jobbet: en serie som alltid ger 500 stoppar inte säsongen om nivån har en gemensam lista", async () => {
  const P = (id, g) => ({ PlayerID: id, TeamID: 7, TeamAbbrv: "L", PlayerGames: 20, PlayerGoals: g, Yob: "2006" });
  // lists: seriens spelare, null = 500 från tulospalvelu
  const run = async (lists, before) => {
    const e = env(), logs = [];
    if (before) await before(e);
    const f = async (url, init) => {
      const u = new URL(url), p = u.pathname.slice(1), q = Object.fromEntries(u.searchParams), J = b => new Response(JSON.stringify(b));
      if (p === "ingest" || p === "crawl-state") return call(e, p + (u.search || ""), init);
      if (p === "helpers/getlevels") return J(q.season === "2021" ? [] : [{ LevelID: 1, LevelName: "D1 AA" }]);
      if (p === "helpers/getdistricts") return J([{ DistrictID: 9 }]);
      if (p === "serie/helpers/getsubseries") return J(lists.map((x, i) => ({ subSerieId: i + 1, subSerieName: "lohko " + (i + 1) })));
      if (p === "helpers/getplayers") { const L = lists[q.subSerieId - 1]; return L ? J({ Players: L }) : new Response("{}", { status: 500 }); }
      assert.fail("oväntat anrop: " + p);
    };
    const go = () => crawl({ fetch: f, sleep: async () => {}, gap: 0, season: 2021, seasons: 2, full: 0, key: KEY, matches: false, log: m => logs.push(m) });
    await go();
    const c = await (await call(e, "career?pid=501")).json();
    return { e, go, logs, done: (c.seasons.find(s => s.season === 2020) || {}).done || 0, rows: c.rows.filter(r => r.season === 2020) };
  };
  const all = [P(501, 9), P(502, 1)];
  const a = await run([null, all, all, all]);
  assert.equal(a.done, 1); assert.deepEqual(a.rows.map(r => [r.gp, r.g]), [[20, 9]], "räknas en gång");
  assert.match(a.logs.join("\n"), /0 fel, 1 med fel har nivåns gemensamma lista, klar/);
  // Som i drift: de andra serierna sparades en tidigare natt
  const b = await run([all, all, all, all]), st = (await (await call(b.e, "crawl-state?season=2020")).json()).series;
  const d = await run([null, all, all, all], async e => { for (const [id, hash] of st.slice(1)) await post(e, { season: 2020, ssid: id, name: "x", level: "D1 AA", hash, rows: id === 2 ? [[501, 7, "L", 20, 9, 0, 0, 2006]] : [] }); });
  assert.equal(d.done, 1); assert.deepEqual(d.rows.map(r => r.g), [9]);
  // Olika listor, för få serier eller tomma listor: serien är ett fel och säsongen inte klar
  for (const lists of [[null, all, all, [P(501, 3)]], [null, all, all], [null, [], [], []], [null, null, null, null]]) {
    const x = await run(lists); assert.equal(x.done, 0); assert.match(x.logs.join("\n"), /[14] fel, fortsätter nästa gång/);
  }
});
