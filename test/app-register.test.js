// Appen med matchregistret: samma siffror som direkt från tulospalvelu, namn live, och tulospalvelu som reserv.
// Appen körs mot Workerns riktiga kod (proxy/worker.js) med SQLite i stället för D1. All data är påhittad.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = require("../scripts/app-source.js")();
const EXPOSE = `;globalThis.API={S,cur,sync,tpSync,computeStats,score,setMid,viewMatch,sheetNames,viewData,ltvStale,ltvLoad,clipsLoad,toCSV,parseImport,mtype,fMatches,teamStats,viewLista,resolveConflict,SC,serLoad,SER,oppLoad,OPP,prepCards,views,get players(){return players},setLang:v=>{LANG=v},get D(){return D}};`;
const TID = 100, OPP = 200, SEASON = 2027;
const P = (id, first, last, nr, role = "KP", o = {}) => ({ PersonID: id, PlayerID: id, FirstName: first, LastName: last, JerseyNr: nr, RoleAbbrv: role, DateOfBirth: "2013-01-01", Goals: 0, Assists: 0, PenMin: 0, GA: "", Saves: "", ...o });
const OWN = [P(1, "Testi", "ALFA", 5, "OL"), P(2, "Testi", "BETA", 11, "VP"), P(3, "Testi", "GAMMA", 90, "MV")];
const THEM = [P(21, "Vieras", "YKSI", 33), P(22, "Vieras", "KAKSI", 1, "MV")];

/* n matcher, varannan hemma. Match 3 är nyss spelad, match 4 har en lånad spelare i vårt lag. */
function world(o = {}) {
  const games = [], rep = {}, sum = {}, today = new Date().toISOString().slice(0, 10).split("-").reverse().join(".");
  for (let i = 1; i <= 6; i++) {
    const home = i % 2 === 1, H = home ? TID : OPP, A = home ? OPP : TID, own = [...OWN], date = i === 3 ? today : `0${i}.10.2026`;
    if (i === 4) own.push(P(9, "Laina", "PELAAJA", 77));
    games.push({ GameID: 1000 + i, SubSerieID: 1, SubSerieName: "Testserie", LevelName: "U13 Valkoinen", GameDate: date, GameTime: "12:00:00", HomeTeam: H, AwayTeam: A, HomeTeamAbbrv: home ? "Hem" : "Borta", AwayTeamAbbrv: home ? "Borta" : "Hem",
      HomeGoals: home ? 2 : 1, AwayGoals: home ? 1 : 2, GameStatus: 2, FinishedType: 1, GameEffTime: 2700, DeniedStats: 0, DeniedResults: 0, RinkName: "Hallen", Spectator: 10 });
    const g = (k, team, p, t, h, a, sc, o = {}) => ({ Type: "Goal", Key: "Goal_" + k, TeamId: team, Period: p, GameTime: t, HomeTeamGoals: h, AwayTeamGoals: a, ScorerJersey: sc, ScorerName: team === TID ? "ALFA Testi" : "YKSI Vieras", FirstAssistJersey: 0, SecondAssistJersey: 0, GoalType: "", Plus: "", Minus: "", ...o });
    const sc = (us, them) => (home ? [us, them] : [them, us]);
    rep[1000 + i] = { GamesUpdate: [{ Id: 1000 + i, SubSerieID: 1, SubSerieName: "Testserie", LevelName: "U13 Valkoinen", StartDate: date, StartTime: "12:00:00", GameTime: 2700, Arena: "Hallen", Spectators: 10, GameStatus: 2, FinishedType: 1,
      HomeTeam: { Name: home ? "Hem" : "Borta", Goals: home ? 2 : 1, Id: H }, AwayTeam: { Name: home ? "Borta" : "Hem", Goals: home ? 1 : 2, Id: A } }],
      GameLogsUpdate: [
        { Type: "GK_start", TeamId: TID, Period: 1, GameTime: 0, GoalkeeperJersey: 90, GoalkeeperName: "GAMMA Testi" }, { Type: "GK_start", TeamId: OPP, Period: 1, GameTime: 0, GoalkeeperJersey: 1, GoalkeeperName: "KAKSI Vieras" },
        g(1, TID, 1, 100 + i, ...sc(1, 0), i === 4 ? 77 : 5, { FirstAssistJersey: 11, FirstAssistName: "BETA Testi", GoalType: "YV", ...(i === 4 ? { ScorerName: "PELAAJA Laina" } : {}) }),
        { Type: "Penalty", TeamId: OPP, Period: 1, GameTime: 90, Key: "Penalty_1", Jersey: 33, Name: "YKSI Vieras", PenaltyMinutesNumber: 2, PenaltyReasonsFI: "Koukkaaminen", PenaltyReasonsEN: "Hooking" },
        { Type: "Penalty", TeamId: TID, Period: 2, GameTime: 1000, Key: "Penalty_2", Jersey: 11, Name: "BETA Testi", PenaltyMinutesNumber: 2, PenaltyReasonsFI: "Huitominen", PenaltyReasonsEN: "Slashing" },
        g(2, OPP, 2, 1500, ...sc(1, 1), 33), g(3, TID, 3, 2500, ...sc(2, 1), 11, { ScorerName: "BETA Testi" })],
      Referees: [{ RefereeRole: "Päätuomari", RefereeName: "TUOMARI Testi" }],
      PeriodSummary: { PlayedPeriods: 3, PeriodGoals: ["1-0", "0-1", "1-0", "2-1"].map(Goals => ({ Goals })), PeriodSaves: ["3-4", "3-4", "3-4", "9-12"].map(Saves => ({ Saves })), PeriodPenMins: [{ PenMins: "2-2" }], PeriodPPGoals: [{ PPGoals: "1-0" }], PeriodPPMins: [{ PPMins: "00:10-02:00" }] },
      GoalkeeperSummary: [{ TeamName: "Hem", TeamGoalkeepers: [{ GkName: "GAMMA Testi", GkJersey: 90, GkSaves: [{ Period: 0, Saves: 9 }] }] }, { TeamName: "Borta", TeamGoalkeepers: [{ GkName: "KAKSI Vieras", GkJersey: 1, GkSaves: [{ Period: 0, Saves: 12 }] }] }] };
    sum[1000 + i] = { HomeTeamGameRoster: { Players: home ? own : THEM }, AwayTeamGameRoster: { Players: home ? THEM : own } };
  }
  /* En träningsmatch i en egen serie: finns inte i lagets spelschema */
  if (o.practice) {
    const g = { ...games[0], GameID: 1900, SubSerieID: 90, SubSerieName: "Harjoitusottelut U13", LevelName: "Harjoitusottelut, U13", GameDate: "20.09.2026" };
    rep[1900] = JSON.parse(JSON.stringify(rep[1001])); Object.assign(rep[1900].GamesUpdate[0], { Id: 1900, SubSerieID: 90, SubSerieName: g.SubSerieName, LevelName: g.LevelName, StartDate: g.GameDate }); sum[1900] = sum[1001];
    return { games, rep, sum, practice: g };
  }
  return { games, rep, sum };
}
/* Leijonat TV: alla matcher sänds, målet och utvisningen av spelare 2 */
const ltvCalls = { n: 0 };
function ltv(u) {
  ltvCalls.n++;
  if (/broadcast\//.test(u.pathname)) { const id = u.searchParams.get("external-broadcast-id"); return [{ id: "s" + id, extId: id, streamStart: "2026-10-01T09:00:00.000Z" }]; }
  const E = (eventType, timeInSecs, reg, pid, as = []) => ({ eventType, teamType: "HOME", period: 1, timeInSecs, timeStamp: new Date(Date.parse("2026-10-01T09:00:00Z") + reg * 1000).toISOString(), extId: String(timeInSecs), actionPlayer: { extId: String(pid), lastName: "ALFA" }, assistingPlayers: as.map(x => ({ extId: String(x) })) });
  return [E("GOAL", 100, 700, 1, [2]), E("PENALTY", 1000, 1900, 2), E("GOAL", 2500, 4000, 2)];
}

async function setup(o = {}) {
  const { default: worker } = await import("../proxy/worker.js"), { localD1 } = await import("../scripts/d1-local.mjs");
  const W = world(o), up = [], kv = new Map(), env = { DB: o.noDb ? undefined : localD1(), INGEST_KEY: "k", TP_CACHE: { get: async k => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) } };
  globalThis.fetch = async url => { // tulospalvelu, som Workern ser den
    if (/livearena/.test(url)) return new Response(JSON.stringify(ltv(new URL(url))));
    const u = new URL(url), p = u.pathname.slice(1), id = u.searchParams.get("gameid"); up.push(p + (id ? ":" + id : ""));
    const b = p === "helpers/getgames" ? [{ Games: W.games }] : p === "helpers/getteamserieroster" ? { Players: Number(u.searchParams.get("teamid")) === OPP ? THEM.slice(0, 1) : OWN } : p === "gamereport/getgamereportdata" ? W.rep[id] : p === "game/helpers/getsummary" ? W.sum[id]
      : p === "serie/helpers/getsubserie" ? { playerStatistics: false, showStandings: false, winPoints: 2, serieId: 9 } : null;
    return new Response(JSON.stringify(b), { status: b ? 200 : 404 });
  };
  const wcall = (p, init) => worker.fetch(new Request("https://w.test/" + p, init), env, { waitUntil: x => x });
  const app = (opt = {}) => {
    const store = new Map(), calls = [], el = { innerHTML: "", contains: () => false, insertBefore() {}, scrollIntoView() {} };
    const ctx = { console, URL, URLSearchParams, Blob, File: class {}, ...(opt.old ? {} : { Response, DecompressionStream, atob }), Uint8Array,
      localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, navigator: { language: "sv", userAgent: "" }, location: { protocol: "https:", hostname: "x", origin: "https://x" },
      window: { scrollY: 0, scrollTo() {} }, document: { querySelector: () => el, addEventListener() {}, activeElement: null, body: { classList: { toggle() {} } }, documentElement: {}, title: "", getElementById: () => null, createElement: () => ({}) },
      setTimeout: () => 0, clearTimeout() {},
      fetch: async (url, init) => { const u = new URL(url), p = u.pathname.slice(1); calls.push(p + (u.searchParams.get("gid") || u.searchParams.get("gameid") ? ":" + (u.searchParams.get("gid") || u.searchParams.get("gameid")) : "")); if (/livearena/.test(url)) { const b = ltv(u); return { ok: true, status: 200, json: async () => b }; } return wcall(p + u.search, init); } };
    vm.createContext(ctx); vm.runInContext(SRC + EXPOSE, ctx);
    const A = ctx.API; A.cur().tp = { season: SEASON, ssid: 1, tid: TID, serieId: 9 }; A.calls = calls; return A;
  };
  const fillAll = async ids => { for (const g of [...W.games, ...(W.practice ? [W.practice] : [])]) if (!ids || ids.includes(g.GameID)) await wcall("match-fill", { method: "POST", headers: { "x-ingest-key": "k" }, body: JSON.stringify({ season: SEASON, game: g }) }); };
  return { W, up, env, kv, app, fillAll, wcall };
}
/* Lagets data utan slumpade ID:n, så att två hämtningar kan jämföras */
function norm(A, names = true) {
  const s = A.cur(), id = new Map(); s.players.forEach(p => id.set(p.id, "p" + p.tpid)); s.matches.forEach(m => id.set(m.id, "m" + m.gid));
  const J = x => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === "string" && id.has(v) ? id.get(v) : v)));
  const drop = ({ id: _, ...x }) => x, blank = sh => { const x = JSON.parse(JSON.stringify(sh)); delete x.nn; if (!names) { x.refs = []; x.ev.forEach(e => { e.n = ""; [e.a1, e.a2].forEach(a => a && (a[1] = "")); }); x.gk.forEach(q => (q.n = "")); } return x; };
  return J({ pm: s.pm, table: s.tpTable, players: s.players.map(drop).sort((a, b) => a.tpid - b.tpid), matches: s.matches.map(drop).map(({ ltv, ...m }) => ({ ...m, sheet: blank(m.sheet) })).sort((a, b) => a.gid - b.gid), goals: s.goals.map(drop), ga: s.ga.map(drop), pens: s.pens.map(drop) });
}

test("samma kod: unpackGame i appen och i Workern", () => {
  const cut = (f, start) => { const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8"), a = s.indexOf(start); return s.slice(a, s.indexOf("\n}\n", a)).replace("export ", ""); };
  assert.equal(cut("src/filapp/js/075-register.js", "function unpackGame(p) {"), cut("proxy/worker.js", "export function unpackGame(p) {"));
});

test("registret ger exakt samma lagdata som tulospalvelu, i ett anrop i stället för två per match", async () => {
  const w = await setup(), live = w.app({ old: true });
  await live.tpSync(false);
  assert.equal(live.cur().matches.length, 6);
  assert.ok(live.calls.every(c => !/^match/.test(c)) && live.S.excl, "webbläsare utan uppackning använder tulospalvelu direkt");
  await w.fillAll(); w.up.length = 0;
  const A = w.app(); await A.tpSync(false);
  assert.deepEqual(norm(A, false), norm(live, false));
  assert.equal(A.calls.filter(c => c === "matches").length, 1);
  assert.deepEqual(A.calls.filter(c => /:/.test(c) && !/broadcast/.test(c)), ["match:1003", "gamereport/getgamereportdata:1004", "game/helpers/getsummary:1004"],
    "bara den nyss spelade matchen kontrolleras, och matchen med en okänd spelare hämtas med namn");
  assert.ok(A.cur().players.some(p => p.name === "Laina Pelaaja"), "den lånade spelaren kom med");
  // Andra hämtningen: den lånade spelaren är känd, bara den färska matchen frågas
  A.calls.length = 0; await A.tpSync(false);
  assert.deepEqual(A.calls.filter(c => /:/.test(c)), ["match:1003"]);
});

test("motståndarens och domarnas namn hämtas när matchen öppnas, och blir desamma som direkt från tulospalvelu", async () => {
  const w = await setup(), live = w.app({ old: true }); await live.tpSync(false); await w.fillAll();
  const A = w.app(); await A.tpSync(false);
  const m = A.cur().matches.find(x => x.gid === 1001), L = live.cur().matches.find(x => x.gid === 1001);
  assert.equal(m.sheet.nn, 1);
  assert.ok(m.sheet.ev.filter(e => e.s === "h").every(e => e.n), "egna namn finns direkt");
  assert.ok(m.sheet.ev.filter(e => e.s === "a" && e.k !== "gk").every(e => !e.n));
  A.calls.length = 0; A.setMid(m.id); A.sync();
  const html = A.viewMatch(m); assert.match(html, /#33/); assert.ok(!/undefined|null/.test(html));
  await new Promise(r => setTimeout(r, 30));
  assert.equal(A.calls.filter(c => /:1001/.test(c) && !/broadcast/.test(c)).length, 2);
  assert.equal(m.sheet.nn, undefined);
  assert.equal(JSON.stringify(m.sheet), JSON.stringify(L.sheet));
  assert.match(A.viewMatch(m), /Vieras Yksi/);
  A.calls.length = 0; A.sheetNames(m); assert.equal(A.calls.length, 0, "bara en gång");
});

test("saknas matchen i registret sparar Workern den, och nästa användare får den direkt", async () => {
  const w = await setup(), A = w.app(); await A.tpSync(false);
  assert.equal(A.cur().matches.length, 6);
  assert.equal(w.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM matches").get().n, 6);
  assert.ok(!/ALFA|BETA|YKSI|TUOMARI|Testi|Vieras/i.test(JSON.stringify(w.env.DB.raw.prepare("SELECT * FROM matches").all())));
  w.up.length = 0; const B = w.app(); await B.tpSync(false);
  assert.deepEqual(norm(B, false), norm(A, false));
  assert.equal(w.up.filter(c => /:/.test(c)).length, 0, "inga protokoll från tulospalvelu alls (den lånade spelarens match låg i cachen)");
});

test("utan register, med gammalt format eller annat resultat hämtas matcherna från tulospalvelu som förut", async () => {
  const no = await setup({ noDb: true }), A = no.app(); await A.tpSync(false);
  assert.equal(A.cur().matches.length, 6); assert.equal(A.cur().goals.length, 12);
  const w = await setup(); await w.fillAll();
  w.env.DB.raw.exec("UPDATE matches SET v = 0, at = " + Date.now());
  const B = w.app(); await B.tpSync(false); assert.equal(B.cur().matches.length, 6);
  w.env.DB.raw.exec("UPDATE matches SET v = 1, z = 'trasig'");
  const C = w.app(); await C.tpSync(false); assert.equal(C.cur().matches.length, 6, "trasig rad");
  // rättat resultat i spelschemat innan registret hunnit med
  w.W.games[0].HomeGoals = 3; w.W.rep[1001].GameLogsUpdate.push({ ...w.W.rep[1001].GameLogsUpdate.at(-1), Key: "Goal_9", GameTime: 2600, HomeTeamGoals: 3 }); w.kv.clear();
  await C.tpSync(false);
  assert.deepEqual([...C.score(C.cur().matches.find(m => m.gid === 1001))], [3, 1]);
  // Hämta om hela säsongen går alltid direkt till tulospalvelu
  C.calls.length = 0; await C.tpSync(true);
  assert.ok(!C.calls.some(c => /^match:/.test(c))); assert.equal(C.calls.filter(c => /getgamereportdata/.test(c)).length, 6);
});

test("inställningar: hur uppgifterna hanteras, på båda språken", async () => {
  const A = (await setup()).app();
  assert.match(A.viewData(), /Så hanteras uppgifterna[\s\S]*inga namn/);
  A.setLang("fi"); assert.match(A.viewData(), /Näin tietoja käsitellään[\s\S]*ei nimiä/);
});

test("klipptiderna kommer ur registret, desamma som direkt från Leijonat TV", async () => {
  const w = await setup(); await w.fillAll();
  const A = w.app(); await A.tpSync(false);
  const m = A.cur().matches.find(x => x.gid === 1001), live = await A.ltvLoad(m, SEASON);
  assert.equal(m.ltv.id, "s1001"); assert.deepEqual({ ...m.ltv.t }, { ...live.t }); assert.equal(m.ltv.v, live.v);
  assert.ok(!A.ltvStale(m), "inget nytt anrop när matchen öppnas");
});

test("träningsmatcher: hämtas ur registret som matchtyp Träning, och ett val om egen match finns samma dag", async () => {
  const w = await setup({ practice: 1 }); await w.fillAll();
  const A = w.app(); await A.tpSync(false);
  const T = () => A.cur().matches.filter(m => m.type === "tr");
  assert.equal(A.cur().matches.length, 7); assert.equal(T().length, 1);
  assert.deepEqual([...A.score(T()[0])], [2, 1]); assert.ok(T()[0].ltv.id);
  // Matchtypsfiltret: alla, bara serie eller bara träning, för spelarna och för laget
  const goals = t => { A.S.ftype = t; const ms = A.fMatches(); return [ms.length, A.computeStats(ms).reduce((n, r) => n + r.g, 0), A.teamStats(ms).gp ?? ms.length]; };
  assert.deepEqual(goals("all"), [7, 14, 7]); assert.deepEqual(goals("serie"), [6, 12, 6]); assert.deepEqual(goals("tr"), [1, 2, 1]);
  assert.match(A.viewLista(), /Matchtyp[\s\S]*Träning/); A.S.ftype = "all";
  A.calls.length = 0; await A.tpSync(false); assert.equal(T().length, 1);
  assert.deepEqual(A.calls.filter(c => /^match/.test(c)), ["match:1003", "matches"]);
  await A.tpSync(true); assert.equal(T().length, 1, "Hämta om hela säsongen"); assert.equal(A.cur().matches.length, 7);
  const csv = A.parseImport(A.toCSV()), I = csv.seasons.find(s => s.tp).matches.find(m => m.gid === 1900);
  assert.equal(I.type, "tr");
  const B = w.app(); B.cur().matches.push({ id: "egen", date: "2026-09-20", opp: "Borta", type: "tr", players: [], ts: 1 });
  await B.tpSync(false);
  assert.equal(B.S.conflicts.length, 1); assert.equal(B.cur().matches.filter(m => m.gid === 1900).length, 0);
  B.resolveConflict(0, "tp"); assert.equal(B.cur().matches.filter(m => m.type === "tr").length, 1); assert.equal(B.cur().matches.find(m => m.type === "tr").gid, 1900);
});

test("klippsökning ur registret: samma klipp utan anrop till Leijonat TV, bara matcher spelaren var med i, och träningsmatcher", async () => {
  const w = await setup({ practice: 1 });
  const O = w.app({ old: true }); await O.tpSync(false); await O.clipsLoad(9); // spelare 9 var bara med i match 1004
  const slim = L => JSON.parse(JSON.stringify(L.filter(c => c.gid !== 1900).map(c => [c.gid, c.k, c.gt, c.sec, c.b, c.w])));
  await O.clipsLoad(2); const live = slim(O.SC[2].clips.list);
  assert.equal(live.length, 18); // 3 klipp i 6 matcher
  await w.fillAll(); const A = w.app(); await A.tpSync(false); ltvCalls.n = 0;
  await A.clipsLoad(2);
  assert.equal(ltvCalls.n, 0); assert.deepEqual(slim(A.SC[2].clips.list), live);
  assert.equal(A.SC[2].clips.list.filter(c => c.gid === 1900).length, 3); assert.equal(A.SC[2].clips.n, 7);
  await A.clipsLoad(9); assert.equal(A.SC[9].clips.n, 1, "bara matchen spelaren var uttagen till");
});

/* U13: förbundet publicerar ingen spelarlista, den räknas ur alla lags matcher */
test("seriens poängliga och motståndaren räknas ur registret, med samma regler som våra egna siffror", async () => {
  const w = await setup(); await w.fillAll();
  const A = w.app(), s = A.cur(); await A.tpSync(false); A.sync();
  assert.ok(A.views().some(v => v[0] === "serie"));
  A.S.view = "serie"; A.S.hide = false; assert.match(A.viewLista(), /Räknar ut seriens poängliga/);
  for (let i = 0; i < 50 && A.SER.busy; i++) await new Promise(r => setTimeout(r, 20));
  const L = JSON.parse(JSON.stringify(s.tpSeries)), by = id => L.find(r => r.id === id);
  assert.equal(L.length, 6);
  for (const r of A.computeStats(s.matches)) { const x = by(r.p.tpid); assert.deepEqual([x.gp, x.g, x.a, x.u, x.tid], [r.tgp, r.g + r.gg, r.a + r.gas, r.u + r.gu, TID]); }
  assert.deepEqual(by(21), { id: 21, n: "Vieras Yksi", t: "Borta", tid: OPP, gp: 6, g: 6, a: 0, u: 12, pm: 0, y: 0, r: "" });
  assert.equal(by(22).n, "Vieras Kaksi", "saknas i truppen: namnet kommer ur en laguppställning");
  assert.match(A.viewLista(), /Vieras Yksi/); assert.match(A.viewLista(), /räknas ur alla lags matcher/);
  // Oförändrade resultat: räknas inte om, och listan finns kvar efter nästa hämtning
  A.calls.length = 0; await A.tpSync(false); A.viewLista(); assert.equal(s.tpSeries.length, 6); assert.ok(!A.calls.includes("matches") || !A.SER.busy);
  assert.equal([...A.players].map(p => p.tpid).sort().join(), s.players.map(p => p.tpid).sort().join(), "det tillfälliga laget lämnar inget efter sig");
  assert.equal(A.D.seasons.length, 1);

  // Motståndaren inför matchen
  const g = { opp: "Borta", ot: OPP, home: true, h: "Hem", a: "Borta", date: "2027-01-01" };
  assert.match(A.prepCards(g), /Hämtar motståndarens matcher/);
  for (let i = 0; i < 50 && [...A.OPP.values()][0].busy; i++) await new Promise(r => setTimeout(r, 20));
  const o = [...A.OPP.values()][0];
  assert.deepEqual([o.R.gp, o.R.w, o.R.l, o.R.gf, o.R.ga, o.R.ppo, o.R.pko, o.R.ppga], [6, 0, 6, 6, 12, 6, 6, 6]);
  assert.deepEqual(JSON.parse(JSON.stringify(o.gk)), [{ nr: 1, name: "Vieras Kaksi", gp: 6, ga: 12, sv: 72, sh: 84 }]);
  const html = A.prepCards(g); assert.match(html, /Borta den här säsongen/); assert.match(html, /#33 Vieras Yksi/); assert.ok(!/undefined|NaN|null/.test(html));
  A.setLang("fi"); assert.match(A.prepCards(g), /Borta tällä kaudella/);
});

test("utan register finns varken seriens uträknade lista eller motståndarens kort", async () => {
  const w = await setup({ noDb: true }), A = w.app(); await A.tpSync(false); A.sync();
  assert.ok(!A.views().some(v => v[0] === "serie"));
  A.calls.length = 0; const html = A.prepCards({ opp: "Borta", ot: OPP, home: true, h: "Hem", a: "Borta", date: "2027-01-01" });
  assert.match(html, /Inför matchen/); assert.ok(!/Hämtar motståndarens|Borta den här säsongen <span/.test(html)); assert.equal(A.calls.length, 0);
});

/* U11–U12: protokollen är dolda, siffrorna kommer ur laguppställningarna som nattjobbet läst in */
test("seriens poängliga för U11–U12: ur laguppställningarna, utan anrop per match", async () => {
  const w = await setup();
  for (const g of w.W.games) {
    g.DeniedStats = 1; w.W.rep[g.GameID] = null;
    const own = [{ ...OWN[0], Goals: 1 }, { ...OWN[1], Goals: 1, Assists: 1, PenMin: 1 }, { ...OWN[2], GA: 1, Saves: 9 }], them = [{ ...THEM[0], Goals: 1 }, { ...THEM[1], GA: 2, Saves: 12 }], home = g.HomeTeam === TID;
    if (g.GameID === 1006) them[0].Goals = 0; // motståndarens mål stämmer inte med resultatet: lagets siffror används inte
    w.W.sum[g.GameID] = { HomeTeamGameRoster: { Players: home ? own : them }, AwayTeamGameRoster: { Players: home ? them : own } };
  }
  const A = w.app(), s = A.cur(); await A.tpSync(false); A.sync();
  assert.equal(s.tpLevel, "res"); A.S.view = "serie"; A.S.hide = false;
  const done = async () => { for (let i = 0; i < 50 && A.SER.busy; i++) await new Promise(r => setTimeout(r, 20)); };
  A.calls.length = 0; A.viewLista(); await done();
  assert.deepEqual(A.calls.filter(c => /^match/.test(c)), ["matches"], "matcherna kan inte hämtas en och en");
  assert.match(A.viewLista(), /inte inlästa ännu/);
  await w.fillAll(); A.SER.err = {}; A.calls.length = 0; A.viewLista(); await done();
  assert.deepEqual(A.calls.filter(c => /^match/.test(c)), ["matches"]);
  const row = id => { const r = s.tpSeries.find(x => x.id === id); return [r.n, r.gp, r.g, r.a, r.u]; };
  assert.deepEqual(row(1), ["Testi Alfa", 6, 6, 0, 0]); assert.deepEqual(row(2), ["Testi Beta", 6, 6, 6, 6]);
  assert.deepEqual(row(21), ["Vieras Yksi", 5, 5, 0, 0]);
  assert.deepEqual([...s.tpSerN], [5, 6]); const html = A.viewLista();
  assert.match(html, /5 av 6 matcher är med i sin helhet/); assert.match(html, /stämmer de inte med resultatet/);
  // Allt som finns är inläst: räknas inte om vid nästa besök
  A.SER.err = {}; A.calls.length = 0; A.viewLista(); assert.equal(A.SER.busy, null); assert.equal(A.calls.length, 0);
});
