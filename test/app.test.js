// Tester för appens logik. Kör: node --test test/
// Appens kod (src/filapp/js/*.js, ihopslagen) körs i en sandlåda med en minimal DOM och en fejkad tulospalvelu.
// All testdata är påhittad. Lägg aldrig in riktiga spelarnamn här.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = require("../scripts/app-source.js")();
const EXPOSE = `
;globalThis.API={S,cur,sync,tpSync,resolveConflict,computeStats,leaderboard,score,toCSV,parseImport,
 viewPlayer,playerGames,streaks,pById,teamStats,viewTeam,icsText,scheduleCard,upcoming,saveEvent,openEditor,fMatches,filterLabel,locked,T,render,viewLista,viewMatches,viewMatch,setMid,
 views,seriesRankOf,shareText,ownData,unsaved,previewCard,teamForm,meetings,sheetStats,penReason,
 careerLoad,careerReg,REG,ownCareerRows,clipsLoad,viewScout,scoutInfo,searchPlayers,tpSeasonNow,viewPlayers,get SC(){return SC},get FOL(){return FOL},
 linkSave,fiOtt,exclSheet,exclCount,exclBtn,penRsnMap,INFO,INFO_ALL,infoSheet,infoShow,advTeamCards,gameStateCard,careerTotals,pctCard,brkCard,brkLoad,brkNames,BRKN,penCat,ppSecs,advTeam,advPlayerCards,gameStates,pointPairs,icePairs,pairsCards,roleFD,playerFD,ltvDedup,boxOwn,hasFD,viewSeries,unpackGame,regGame,sheetNames,viewData,
 get D(){return D},set D(v){D=v},setSid:v=>{sid=v},setLang:v=>{LANG=v},getPlayers:()=>players};`;

const TID = 100, OPP = 200;
const tpSeason = { season: 2027, ssid: 1, tid: TID, serieId: 9 };
const P = (id, first, last, nr, role = "KP") => ({ PlayerID: id, PersonID: id, FirstName: first, LastName: last, JerseyNr: nr, RoleAbbrv: role });
const ROSTER = [P(1, "Testi", "ALFA", 5), P(2, "Testi", "BETA", 11), P(3, "Testi", "GAMMA", 90, "MV"), P(4, "Testi", "DELTA", 7)];
const game = (id, date, o = {}) => ({ GameID: id, GameDate: date, GameTime: "12:00:00", HomeTeam: TID, AwayTeam: OPP, HomeTeamAbbrv: "Hem", AwayTeamAbbrv: "Borta", HomeGoals: 0, AwayGoals: 0, GameStatus: 2, DeniedResults: 0, GameEffTime: 2700, ...o });
const goal = (key, team, period, t, h, a, scorer, o = {}) => ({ Type: "Goal", Key: key, TeamId: team, Period: period, GameTime: t, HomeTeamGoals: h, AwayTeamGoals: a, ScorerJersey: scorer, ScorerName: "", FirstAssistJersey: 0, FirstAssistName: " ", SecondAssistJersey: 0, SecondAssistName: " ", GoalType: "", GoalSpecialTypeEN: "", Plus: "", Minus: "", ...o });
const pen = (team, t, jersey, min) => ({ Type: "Penalty", TeamId: team, Period: 1, GameTime: t, Jersey: jersey, Name: "", PenaltyMinutesNumber: min, PenaltyReasonsFI: "Koukkaus" });

/* Standardserie: två spelade matcher, en kommande */
function baseData() {
  const games = [
    game(1001, "10.10.2026", { HomeGoals: 2, AwayGoals: 1 }),
    game(1002, "17.10.2026", { HomeGoals: 1, AwayGoals: 1 }),
    game(1003, "01.01.2099", { GameStatus: 0 }),
  ];
  const reports = {
    1001: [goal("Goal_1", TID, 1, 100, 1, 0, 5, { FirstAssistJersey: 11 }), goal("Goal_2", OPP, 2, 1500, 1, 1, 33), goal("Goal_3", TID, 3, 2500, 2, 1, 7), pen(TID, 300, 11, 2)],
    // Matchen 1002: #11 bär #12, missat straffslag (ställningen ändras inte) och ett lagstraff (tröja 0)
    1002: [goal("Goal_4", TID, 1, 200, 1, 0, 12), goal("Goal_5", OPP, 2, 1400, 1, 0, 9, { GoalType: "RL0", GoalSpecialTypeEN: "Penalty shot - no goal" }), goal("Goal_6", OPP, 3, 2600, 1, 1, 9), pen(TID, 900, 0, 2)],
  };
  const rosters = {
    1001: [ROSTER[0], ROSTER[1], ROSTER[2], ROSTER[3]],
    1002: [ROSTER[0], { ...ROSTER[1], JerseyNr: 12 }, ROSTER[2]],
  };
  return { games, reports, rosters };
}

function makeApp(data, opts = {}) {
  const store = new Map(Object.entries(opts.storage || {}));
  const calls = [];
  const listeners = {};
  const el = { innerHTML: "", contains: () => false, insertBefore() {}, scrollIntoView() {} };
  const ctx = {
    console, URL, URLSearchParams, Blob: class {}, File: class {},
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    navigator: { language: opts.lang || "sv", userAgent: opts.ua || "" },
    location: { protocol: "https:", hostname: "example.test", origin: "https://example.test" },
    window: { scrollY: 0, scrollTo() {} },
    document: { querySelector: () => el, addEventListener: (type, fn) => (listeners[type] = listeners[type] || []).push(fn), activeElement: null, body: { classList: { toggle() {} } }, documentElement: { lang: "" }, title: "", getElementById: () => null, createElement: () => ({}) },
    setTimeout: () => 0, clearTimeout: () => {},
    // Webbläsarens uppackning (gzip), bara när testet har ett matchregister
    ...(data.reg ? { Response, Blob, DecompressionStream, atob, Uint8Array } : {}),
    fetch: async url => {
      const u = new URL(url), p = u.pathname.replace(/^\/+/, ""), q = Object.fromEntries(u.searchParams);
      calls.push(p);
      let body;
      if (data.tp && data.tp[p]) body = data.tp[p](q);
      else if (p === "helpers/getgames") body = [{ Games: data.games }];
      else if (p === "helpers/getteamserieroster") body = { Players: data.squad || ROSTER };
      else if (p === "gamereport/getgamereportdata") body = { GamesUpdate: [{ Id: Number(q.gameid) }], GameLogsUpdate: data.reports[q.gameid] || [], GoalkeeperSummary: (data.gk || {})[q.gameid] || [], PeriodSummary: (data.ps || {})[q.gameid] };
      else if (p === "game/helpers/getsummary") body = { HomeTeamGameRoster: { Players: data.rosters[q.gameid] || [] }, AwayTeamGameRoster: { Players: [] } };
      else if (p === "serie/helpers/getsubserie") body = data.sub || { playerStatistics: false, showStandings: false, winPoints: 2, serieId: 9 };
      else if (p === "serie/helpers/getstandings" && data.standings) body = data.standings;
      else if (p === "helpers/getplayers" && data.players) body = { Players: data.players };
      else if (p === "broadcast/" && data.ltv) body = data.ltv.b[q["external-broadcast-id"]] || [];
      else if (p === "match-event" && data.ltv) body = data.ltv.ev[q["broadcast-id"]] || [];
      else return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body)) };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + EXPOSE, ctx);
  const A = ctx.API;
  A.cur().tp = { ...tpSeason };
  A.calls = calls;
  A.store = store;
  // simulera tryck på en knapp med data-a och data-*, eller ändring i ett fält
  A.click = dataset => (listeners.click || []).forEach(fn => fn({ target: { closest: sel => (sel === "[data-a]" ? { dataset } : null) } }));
  A.change = (id, value) => (listeners.change || []).forEach(fn => fn({ target: { id, value, blur() {} } }));
  return A;
}
const plain = x => JSON.parse(JSON.stringify(x));
const byNr = (A, nr) => A.cur().players.filter(p => p.nr === nr);
const stat = (A, nr, ms) => A.computeStats(ms).find(r => r.p.nr === nr);
const matchByGid = (A, gid) => A.cur().matches.find(m => m.gid === gid);

test("hämtning: resultat, missat straffslag, nummerbyte och lagstraff", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.matches.length, 2);
  assert.deepEqual([...A.score(matchByGid(A, 1001))], [2, 1]);
  assert.deepEqual([...A.score(matchByGid(A, 1002))], [1, 1], "missat straffslag räknas inte");
  assert.equal(s.players.length, 4, "#12 i en match blir inte en ny spelare (person-ID)");
  const beta = stat(A, 11);
  assert.equal(beta.gp, 2); assert.equal(beta.g, 1); assert.equal(beta.a, 1); assert.equal(beta.u, 2);
  assert.equal(s.pens.length, 1, "lagstraffet läggs inte på någon spelare");
  assert.equal(s.tpNext.length, 1);
  assert.equal(A.D.changes, 0, "hämtad data räknas inte som osparad");
});

test("hämtade matcher är låsta men +/- kan fyllas i och finns kvar efter ny hämtning", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const m = matchByGid(A, 1001), s = A.cur();
  assert.equal(A.locked(m), true);
  A.setMid(m.id); A.sync();
  // försök lägga till ett mål i en låst match: ska ignoreras
  A.openEditor("g"); A.S.ev.pick = [byNr(A, 5)[0].id, null, null]; A.saveEvent();
  assert.equal(s.goals.filter(x => x.mid === m.id).length, 2);
  // fyll i På isen för första målet
  s.pm = true;
  const g1 = s.goals.find(x => x.k === "Goal_1");
  A.openEditor("g", g1.id, true); A.S.ev.ice = [byNr(A, 7)[0].id]; A.saveEvent();
  assert.equal(s.goals.find(x => x.k === "Goal_1").ice.length, 3, "målskytt + assist + vald spelare");
  await A.tpSync(true);
  assert.equal(A.cur().goals.find(x => x.k === "Goal_1").ice.length, 3, "+/- finns kvar efter omhämtning");
  assert.equal(stat(A, 7).pm, 1);
});

test("officiell +/- från tulospalvelu används och slår på +/-", async () => {
  const d = baseData();
  d.reports[1001][0].Plus = "5 11 7";
  d.reports[1001][1].Minus = "5 90";
  const A = makeApp(d);
  await A.tpSync(false);
  assert.equal(A.cur().pm, true);
  // Goal_1: +1 för 5, 11, 7. Goal_2 (insläppt): −1 för 5 (90 är målvakt i matchen och får ingen +/-,
  // som i tulospalvelu, där målvakter aldrig står i +/- -listorna). Goal_3 saknar +/- i protokollet.
  assert.equal(stat(A, 5).pm, 0); assert.equal(stat(A, 7).pm, 1); assert.equal(stat(A, 11).pm, 1); assert.equal(stat(A, 90).pm, 0);
});

test("krock med egen match: välj tulospalvelus, behåll min eller olika matcher", async () => {
  for (const choice of ["tp", "mine", "both"]) {
    const A = makeApp(baseData());
    const s = A.cur();
    s.matches.push({ id: "own", date: "2026-10-10", opp: "Borta", players: [], type: "serie", res: [3, 0] });
    await A.tpSync(false);
    assert.equal(A.S.conflicts.length, 1, choice);
    assert.equal(matchByGid(A, 1001), undefined, "importeras inte förrän användaren valt");
    A.resolveConflict(0, choice);
    const own = A.cur().matches.find(m => m.id === "own");
    if (choice === "tp") { assert.equal(own, undefined); assert.ok(matchByGid(A, 1001)); }
    if (choice === "mine") { assert.ok(own); assert.equal(matchByGid(A, 1001), undefined); assert.ok(A.cur().tpSkip.includes(1001)); }
    if (choice === "both") { assert.ok(own); assert.ok(matchByGid(A, 1001)); }
    await A.tpSync(false);
    assert.equal(A.S.conflicts.length, 0, "ingen ny fråga vid nästa hämtning: " + choice);
  }
});

test("filter: matchtyp och senaste N matcher", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const s = A.cur(), alfa = byNr(A, 5)[0].id;
  s.matches.push({ id: "tr1", date: "2026-10-20", opp: "Vänner", players: [alfa], type: "tr" });
  s.goals.push({ id: "gt", mid: "tr1", scorer: alfa, a1: null, a2: null, ice: [], ts: 1 });
  A.sync();
  // #5 har ett seriemål (Goal_1) och ett mål i träningsmatchen
  A.S.ftype = "all"; assert.equal(stat(A, 5, A.fMatches()).g, 2);
  A.S.ftype = "serie"; assert.equal(stat(A, 5, A.fMatches()).g, 1, "träningsmatch bortvald");
  A.S.ftype = "tr"; assert.equal(stat(A, 5, A.fMatches()).g, 1);
  A.S.ftype = "all"; A.S.fper = "1";
  assert.equal(A.fMatches()[0].id, "tr1", "senaste matchen");
  assert.match(A.filterLabel(), /senaste 1/);
  assert.match(A.viewLista(), /senaste 1 matcherna/, "filtret syns i rubriken");
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /id="f-type"|id="f-per"|id="topn"/, "filterväljarna syns inte i skärmbildsläget");
});

test("serie utan resultat: matcher från schemat, eget slutresultat", async () => {
  const d = { games: [game(2001, "05.10.2026", { DeniedResults: 1, GameStatus: 0 }), game(2002, "01.01.2099", { DeniedResults: 1, GameStatus: 0 })], reports: {}, rosters: {} };
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.matches.length, 1, "bara spelade (passerade) matcher");
  const m = s.matches[0];
  assert.equal(m.nores, true); assert.equal(A.locked(m), false);
  assert.equal(A.score(m), null);
  m.res = [4, 2];
  assert.deepEqual([...A.score(m)], [4, 2]);
  assert.equal(s.tpNores, true);
  assert.ok(!A.calls.includes("gamereport/getgamereportdata"), "inga protokoll hämtas");
  await A.tpSync(false);
  assert.deepEqual([...A.score(s.matches[0])], [4, 2], "resultatet finns kvar efter ny hämtning");
});

test("dölj spelare och koppla loss match", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const s = A.cur();
  byNr(A, 5)[0].hide = true; A.sync();
  A.S.hide = false;
  assert.equal(A.leaderboard().some(r => r.p.nr === 5), false);
  await A.tpSync(false);
  assert.equal(byNr(A, 5).length, 1, "dold spelare läggs inte till igen");
  const m = matchByGid(A, 1001);
  s.tpSkip.push(m.gid); m.xgid = m.gid; delete m.gid;
  assert.equal(A.locked(m), false);
  await A.tpSync(true);
  assert.equal(s.matches.filter(x => x.xgid === 1001 || x.gid === 1001).length, 1, "bortkopplad match hämtas inte igen");
});

test("CSV export och import behåller koppling, ID:n, typer, resultat och +/-", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const s = A.cur(), alfa = byNr(A, 5)[0];
  s.pm = true; s.goals.find(x => x.k === "Goal_1").ice = [alfa.id];
  s.matches.push({ id: "tr1", date: "2026-10-20", opp: "Vänner", players: [alfa.id], type: "cup", res: [5, 3] });
  s.tpSkip.push(4242); byNr(A, 7)[0].hide = true; A.sync();
  const before = JSON.stringify(A.computeStats().map(r => [r.p.nr, r.gp, r.g, r.a, r.u, r.pm]));
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.warnings.length, 0, imp.warnings.join("\n"));
  const n = imp.seasons[0];
  assert.deepEqual({ ...n.tp }, { ...tpSeason });
  assert.deepEqual([...n.tpSkip], [4242]);
  assert.equal(n.players.find(p => p.nr === 5).tpid, 1);
  assert.equal(n.players.find(p => p.nr === 7).hide, true);
  assert.equal(n.goals.filter(x => x.k).length, s.goals.length);
  const cup = n.matches.find(m => m.type === "cup");
  assert.deepEqual([...cup.res], [5, 3]);
  A.D = { v: 2, last: null, changes: 0, seasons: imp.seasons }; A.setSid(n.id); A.sync();
  assert.equal(JSON.stringify(A.computeStats().map(r => [r.p.nr, r.gp, r.g, r.a, r.u, r.pm])), before);
  await A.tpSync(false);
  assert.equal(A.cur().matches.filter(m => m.gid).length, 2, "inga dubbletter efter import");
});

test("finska och svenska", async () => {
  const A = makeApp(baseData(), { lang: "fi-FI" });
  await A.tpSync(false);
  assert.equal(A.T("a", "b"), "b");
  assert.match(A.viewLista(), /Pistepörssi/);
  assert.match(A.viewMatches(), /Pelatut ottelut/);
  A.setLang("sv");
  assert.match(A.viewLista(), /Poängliga/);
});

test("serietabell uträknad från alla lags matcher (inget extra anrop)", async () => {
  const d = baseData();
  d.games.push(game(3001, "11.10.2026", { HomeTeam: 300, AwayTeam: OPP, HomeTeamAbbrv: "Tredje", AwayTeamAbbrv: "Borta", HomeGoals: 3, AwayGoals: 0 }));
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.matches.length, 2, "bara egna matcher importeras");
  assert.equal(A.calls.filter(c => c === "helpers/getgames").length, 1);
  assert.ok(!A.calls.includes("serie/helpers/getstandings") && !A.calls.includes("helpers/getplayers"), "inga serieanrop när tulospalvelu inte visar dem");
  const t = s.tpTable;
  assert.equal(t.official, false);
  // Hem: V + O = 3 p, Tredje: V = 2 p, Borta: O + F + F = 1 p
  assert.deepEqual(plain(t.rows.map(r => [r.rank, r.name, r.gp, r.pts])), [[1, "Hem", 2, 3], [2, "Tredje", 1, 2], [3, "Borta", 3, 1]]);
  assert.deepEqual(plain(A.views().map(v => v[0])), ["lag", "mv", "team", "tabell"], "ingen Hela serien-vy utan serielista");
  A.S.view = "tabell";
  const html = A.viewLista();
  assert.match(html, /class="row own"/, "eget lag markerat");
  assert.match(html, /Uträknad från resultaten/);
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /data-a="view"|data-a="shot"/, "inga väljare i skärmbildsläget");
});

test("serie med statistik: officiell tabell, hela serien och egna spelares placering", async () => {
  const d = baseData();
  d.sub = { playerStatistics: true, showStandings: true, winPoints: 3, serieId: 9 };
  d.standings = { StandingLines: ["1"], Teams: [
    { TeamAbbrv: "Borta", Games: 2, Wins: 1, OtWins: 1, Ties: 0, OtLooses: 0, Looses: 0, GoalsFor: 5, GoalsAgainst: 2, Points: 5, Ranking: 1 },
    { TeamAbbrv: "Hem", Games: 2, Wins: 1, OtWins: 0, Ties: 0, OtLooses: 1, Looses: 0, GoalsFor: 3, GoalsAgainst: 2, Points: 4, Ranking: 2 }] };
  const sp = (id, last, team, tid, gp, g, a) => ({ PlayerID: id, FirstName: "Testi", LastName: last, TeamAbbrv: team, TeamID: tid, PlayerGames: gp, PlayerGoals: g, PlayerAssists: a, PlayerPoints: g + a, PlayerPenaltyMin: 0, PlayerPlusMinus: 0 });
  d.players = [sp(501, "MUU", "Borta", OPP, 2, 4, 2), sp(1, "ALFA", "Hem", TID, 2, 1, 1), sp(502, "TOINEN", "Borta", OPP, 2, 0, 2), sp(4, "DELTA", "Hem", TID, 1, 1, 0)];
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.tpTable.official, true);
  assert.deepEqual(plain(s.tpTable.rows.map(r => [r.rank, r.name, r.w, r.l, r.pts])), [[1, "Borta", 2, 0, 5], [2, "Hem", 1, 1, 4]]);
  assert.deepEqual(plain(A.views().map(v => v[0])), ["lag", "mv", "team", "serie", "tabell"]);
  // Egen lista: #5 (tpid 1) har 2 p och är 2:a av 4 i serien
  assert.deepEqual({ ...A.seriesRankOf(1, "pts") }, { rank: 2, of: 4 });
  assert.match(A.viewLista(), /Serien 2\/4/);
  A.S.view = "serie";
  let html = A.viewLista();
  assert.equal((html.match(/class="row tap own"/g) || []).length, 2, "egna spelare markerade i serielistan");
  assert.equal((html.match(/data-a="p-open"/g) || []).length, 2, "egna spelare går att öppna från serielistan");
  assert.equal((html.match(/data-a="fp-open"/g) || []).length, 2, "andra lags spelare öppnar spelarsidan för scouting");
  assert.match(html, /Hela serien/);
  A.S.sown = true;
  html = A.viewLista();
  assert.doesNotMatch(html, /Muu/, "Bara vårt lag döljer andra lag");
  assert.match(A.shareText(), /Hela serien/);
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /id="sown"|id="topn"|data-a="view"/);
});

test("avgörande straffslag (VL) räknas i resultatet men inte i spelarstatistiken", async () => {
  const d = baseData();
  d.games[1].HomeGoals = 2; // 1002 avgörs på straffar: 2–1
  d.reports[1002].push(goal("Goal_9", TID, 5, 3900, 2, 1, 7, { GoalType: "VL" }));
  const A = makeApp(d);
  await A.tpSync(false);
  assert.deepEqual([...A.score(matchByGid(A, 1002))], [2, 1]);
  assert.equal(stat(A, 7).g, 1, "#7 får bara sitt vanliga mål i 1001");
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.seasons[0].goals.filter(x => x.so).length, 1, "flaggan följer med i CSV");
});

test("mål i powerplay (YV) räknas inte i +/-", async () => {
  const d = baseData();
  d.reports[1001][0].Plus = "5 11 7"; d.reports[1001][0].GoalType = "YV";
  d.reports[1001][2].Plus = "7 4";
  const A = makeApp(d);
  await A.tpSync(false);
  assert.equal(stat(A, 5).pm, 0, "bara YV-mål för #5");
  assert.equal(stat(A, 7).pm, 1, "#7: YV-målet räknas inte, Goal_3 räknas");
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.seasons[0].goals.filter(x => x.pp).length, 1);
});

test("målvakter: räddningar, insläppta, vinst, minuter och tom kasse", async () => {
  const d = baseData();
  const GK2 = P(5, "Testi", "EPSILON", 91, "MV");
  d.squad = [...ROSTER, GK2];
  d.rosters[1001] = [...d.rosters[1001], GK2];
  const gke = (type, t, j) => ({ Type: type, TeamId: TID, Period: t < 900 ? 1 : t < 1800 ? 2 : 3, GameTime: t, GoalkeeperJersey: j });
  const sum = list => [{ TeamName: "Hem", TeamGoalkeepers: list.map(([j, sv]) => ({ GkJersey: j, GkSaves: [{ Period: 0, Saves: sv }] })) }];
  // 1001 (2–1): #90 börjar, byts mot #91 vid 1800. Insläppt vid 1500 (#90), avgörande mål vid 2500 (#91 i mål)
  d.reports[1001].push(gke("GK_start", 0, 90), gke("GK_change", 1800, 91));
  d.gk = { 1001: sum([[90, 10], [91, 5]]), 1002: sum([[90, 20]]) };
  // 1002 (1–1): #90 tas ut vid 2550, kvitteringen vid 2600 går i tom kasse
  d.reports[1002].push(gke("GK_start", 0, 90), gke("GK_out", 2550, 0));
  const A = makeApp(d);
  await A.tpSync(false);
  const g90 = stat(A, 90), g91 = stat(A, 91);
  assert.deepEqual([g90.ggp, g90.sv, g90.gga, g90.gw, g90.gsec], [2, 30, 1, 0, 1800 + 2550]);
  assert.deepEqual([g91.ggp, g91.sv, g91.gga, g91.gw, g91.gsec], [1, 5, 0, 1, 900]);
  assert.ok(A.views().some(v => v[0] === "mv"));
  A.S.hide = false;
  assert.equal(A.leaderboard().some(r => r.p.pos === "MV"), false, "målvakter syns inte bland utespelarna");
  A.S.view = "mv";
  const html = A.viewLista();
  assert.match(html, /Målvakter/); assert.match(html, /100,0/); assert.match(html, /96,8/);
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /id="hide"|data-a="view"/);
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.warnings.length, 0, imp.warnings.join("\n"));
  const gk = imp.seasons[0].matches.flatMap(m => m.gk || []);
  assert.equal(gk.length, 3);
  assert.equal(gk.reduce((a, q) => a + q.sv, 0), 35);
  assert.equal(gk.reduce((a, q) => a + q.sec, 0), 1800 + 2550 + 900);
});

test("målvakt i vissa matcher och utespelare i andra: statistiken delas upp per roll", async () => {
  const d = baseData();
  const gke = (type, t, j) => ({ Type: type, TeamId: TID, Period: 1, GameTime: t, GoalkeeperJersey: j });
  // 1001: DELTA (#7) är utespelare och gör Goal_3. 1002: DELTA är målvakt med #30 (som i verkligheten:
  // annat nummer som målvakt), har assist på Goal_4 och 10 min utvisning. GAMMA (#90) är reserv i 1002.
  d.rosters[1002] = [ROSTER[0], { ...ROSTER[1], JerseyNr: 12 }, ROSTER[2], { ...ROSTER[3], JerseyNr: 30, RoleAbbrv: "MV" }];
  d.reports[1002][0].FirstAssistJersey = 30;
  d.reports[1002].push(gke("GK_start", 0, 30), pen(TID, 1000, 30, 10));
  d.gk = { 1002: [{ TeamName: "Hem", TeamGoalkeepers: [{ GkJersey: 30, GkSaves: [{ Period: 0, Saves: 15 }] }] }] };
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur(), delta = byNr(A, 7)[0], gamma = byNr(A, 90)[0];
  assert.equal(s.players.length, 4, "samma person med två nummer blir inte två spelare");
  const r = stat(A, 7);
  assert.deepEqual([r.tgp, r.gp, r.g, r.a, r.u], [2, 1, 1, 0, 0], "utespelare: bara matchen som utespelare");
  assert.deepEqual([r.gdr, r.ggp, r.sv, r.gga, r.gw, r.gg, r.gas, r.gu], [1, 1, 15, 1, 0, 0, 1, 10], "målvakt: assist och utvisning räknas som målvakt");
  const g = stat(A, 90);
  assert.deepEqual([g.tgp, g.gp, g.gdr, g.ggp], [2, 0, 2, 0], "reservmålvakten är målvakt i båda matcherna, men inte i mål");
  A.S.hide = false;
  assert.ok(A.leaderboard().some(x => x.p.id === delta.id), "syns bland utespelarna");
  assert.ok(!A.leaderboard().some(x => x.p.id === gamma.id), "ren målvakt syns inte bland utespelarna");
  A.S.view = "mv";
  assert.match(A.viewLista(), /P = mål och assist som målvakt/, "poängkolumn för målvakter när någon har poäng");
  const games = A.playerGames(delta);
  assert.deepEqual(plain(games.map(x => [x.gkr, x.pts, x.u])), [[false, 1, 0], [true, 1, 10]]);
  const html = A.viewPlayer(delta);
  assert.match(html, /Utespelare och målvakt/); assert.match(html, /Som utespelare/); assert.match(html, /Som målvakt/);
  assert.match(html, /Matcher som utespelare/); assert.match(html, /Matcher som målvakt/);
  assert.match(A.viewPlayer(gamma), /varalla|reserv/, "reservmatcher märks");
  // Matchvyn, fliken Laget: DELTA bland målvakterna med sin assist, inte bland utespelarna
  A.S.mtab = "lu";
  const lu = A.viewMatch(matchByGid(A, 1002));
  assert.match(lu, /0\+1 p · 10 utv\.min/);
  assert.equal((lu.split("Målvakter")[0].match(/DELTA|Delta/g) || []).length, 0, "inte i utespelartabellen");
  // Äldre sparad match utan rolluppgift: positionen avgör (GAMMA är målvakt)
  delete matchByGid(A, 1001).gkd;
  assert.equal(stat(A, 90).gdr, 2);
  // CSV: målvakt utan protokollsiffror (reserv) följer med
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.warnings.length, 0, imp.warnings.join("\n"));
  const im = imp.seasons[0].matches.find(m => m.gid === 1002), ip = nr => imp.seasons[0].players.find(p => p.nr === nr).id;
  assert.ok(im.gkd.includes(ip(90)), "reserven");
  assert.ok(im.gk.some(q => q.pid === ip(7)), "målvakten med siffror");
});

test("egen match: välj målvakt, insläppta och vinst från resultatet, flera målvakter delas inte", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const alfa = byNr(A, 5)[0], gamma = byNr(A, 90)[0], delta = byNr(A, 7)[0];
  A.click({ a: "m-new" });
  [alfa, gamma, delta].forEach(p => A.click({ a: "mf-tog", id: p.id }));
  assert.deepEqual([...A.S.mform.gk], [gamma.id], "målvakten (MV) väljs direkt");
  assert.match(A.viewMatches(), /Målvakt i matchen/);
  A.click({ a: "mf-gk", id: delta.id });
  A.S.mform.rf = "4"; A.S.mform.ra = "2";
  A.click({ a: "mf-save" });
  const m = A.cur().matches.find(x => !x.gid);
  assert.deepEqual([...m.gkd].sort(), [gamma.id, delta.id].sort());
  const ms = [m];
  assert.deepEqual([stat(A, 7, ms).gdr, stat(A, 7, ms).ggp, stat(A, 7, ms).gga, stat(A, 7, ms).gw], [1, 1, 0, 0], "två målvakter: bara matchen räknas");
  assert.equal(stat(A, 7, ms).gp, 0);
  // Bara DELTA i mål: 2 insläppta och vinsten
  A.click({ a: "m-open", id: m.id });
  A.click({ a: "mf-edit" });
  A.click({ a: "mf-gk", id: gamma.id });
  A.click({ a: "mf-save" });
  assert.deepEqual([stat(A, 7, ms).ggp, stat(A, 7, ms).gga, stat(A, 7, ms).gw, stat(A, 7, ms).pct], [1, 2, 1, -1], "räddningsprocent saknas utan räddningar");
  assert.deepEqual([stat(A, 90, ms).gp, stat(A, 90, ms).gdr], [1, 0], "GAMMA var utespelare i den här matchen");
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.warnings.length, 0, imp.warnings.join("\n"));
  const im = imp.seasons[0].matches.find(x => !x.gid);
  assert.deepEqual([...im.gkd], [imp.seasons[0].players.find(p => p.nr === 7).id]);
});

test("serie med resultat men utan protokoll (U11–U12): officiellt resultat, tabell och förklaring", async () => {
  const d = { games: [game(4001, "10.10.2026", { HomeGoals: 6, AwayGoals: 3, DeniedStats: 1 }), game(4002, "11.10.2026", { HomeTeam: OPP, AwayTeam: TID, HomeTeamAbbrv: "Borta", AwayTeamAbbrv: "Hem", HomeGoals: 2, AwayGoals: 2, DeniedStats: 1 })], reports: {}, rosters: {} };
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.matches.length, 2, "matcherna hoppas inte över");
  assert.ok(!A.calls.includes("gamereport/getgamereportdata"), "inga protokoll efterfrågas");
  const m1 = matchByGid(A, 4001);
  assert.deepEqual([...A.score(m1)], [6, 3]);
  assert.deepEqual([...A.score(matchByGid(A, 4002))], [2, 2], "eget lags perspektiv på bortamatch");
  assert.equal(A.locked(m1), false, "spelare och mål kan fyllas i");
  assert.equal(s.tpLevel, "res");
  assert.equal(s.tpTable.rows[0].name, "Hem");
  assert.match(A.viewLista(), /Ingen spelarstatistik ännu/);
  assert.match(A.S.toast.text, /2 matcher med bara slutresultat/);
  const imp = A.parseImport(A.toCSV());
  const im = imp.seasons[0].matches.find(m => m.gid === 4001);
  assert.equal(im.nostats, true); assert.deepEqual([...im.ores], [6, 3]);
});

/* U12: hemma 3–1. Laguppställningen har siffror per spelare, Leijonat TV tidslinjen (mål 2 är rättat: den
   gamla händelsen ligger kvar med samma spelare och registreringstid) */
function u12Data() {
  const R = (id, nr, role, o = {}) => ({ ...P(id, "Testi", "SPELARE" + id, nr, role), Goals: 0, Assists: 0, PenMin: 0, GA: 0, Saves: 0, ...o });
  const g = game(4001, "10.10.2026", { HomeGoals: 3, AwayGoals: 1, DeniedStats: 1, GameEffTime: 3000, PeriodSummary: { PlayedPeriods: 2, PeriodGoals: { Home: [1, 2], Away: [1, 0] } } });
  const sum = { HomeTeamGameRoster: { Players: [R(1, 5, "KP", { Goals: 2, PenMin: 1 }), R(2, 11, "KP", { Goals: 1, Assists: 2 }), R(3, 90, "MV", { GA: 1, Saves: 12, Assists: 1 }), R(4, 7, "KP")] },
    AwayTeamGameRoster: { Players: [R(21, 9, "KP", { Goals: 1 }), R(22, 30, "MV", { GA: 3, Saves: 20 })] } };
  const E = (extId, eventType, teamType, period, timeInSecs, pid, as = [], o = {}) => ({ extId, eventType, teamType, period, timeInSecs, timeStamp: new Date(Date.parse("2026-10-10T09:05:00Z") + timeInSecs * 1000).toISOString(), actionPlayer: { extId: String(pid) }, assistingPlayers: as.map(x => ({ extId: String(x) })), ...o });
  const g2 = E(12, "GOAL", "HOME", 2, 1600, 2, [1]);
  const evs = [E(10, "GOAL", "HOME", 1, 100, 1, [2]), E(11, "GOAL", "AWAY", 1, 700, 21), g2, { ...g2, extId: 15, assistingPlayers: [{ extId: "3" }] }, E(13, "GOAL", "HOME", 2, 2900, 1, [2]), E(14, "PENALTY", "HOME", 2, 2000, 1, [], { name: "Koukkaaminen" })];
  return { games: [g], reports: {}, rosters: {}, sum, ltv: { b: { 4001: [{ id: 77, extId: "4001", streamStart: "2026-10-10T09:00:00Z" }] }, ev: { 77: evs } },
    get tp() { return { "game/helpers/getsummary": () => this.sum }; } };
}

test("U11–U12: spelarstatistik ur laguppställningen, tidslinje från Leijonat TV", async () => {
  const A = makeApp(u12Data());
  await A.tpSync(false);
  const s = A.cur(), m = matchByGid(A, 4001);
  assert.ok(!A.calls.includes("gamereport/getgamereportdata"));
  assert.equal(A.locked(m), true);
  assert.deepEqual([...A.score(m)], [3, 1]);
  const row = nr => { const r = stat(A, nr); return [r.gp, r.g, r.a, r.u]; };
  assert.deepEqual(row(5), [1, 2, 0, 1]); assert.deepEqual(row(11), [1, 1, 2, 0], "målen räknas inte dubbelt"); assert.deepEqual(row(7), [1, 0, 0, 0]);
  const mv = stat(A, 90);
  assert.deepEqual([mv.gp, mv.ggp, mv.gas, mv.sv, mv.gga, mv.gw], [0, 1, 1, 12, 1, 1]);
  assert.equal(m.sheet.ev.filter(e => e.k === "g").length, 4, "den rättade händelsen räknas en gång");
  assert.deepEqual(plain(m.sheet.ev.filter(e => e.k === "g")[2].a1[0]), 90, "den senaste versionen av målet gäller");
  assert.equal(m.ltv.id, 77);
  assert.match(A.viewLista(), /<b>1<\/b> matcher · <b>3<\/b> mål · <b>1<\/b> insläppta · <b>1<\/b> utv\.min/);
  assert.doesNotMatch(A.viewLista(), /saknar spelarstatistik|Ingen spelarstatistik/);
  A.setMid(m.id); A.S.mtab = "ev";
  assert.match(A.viewMatch(m), /Hakning/); assert.match(A.viewMatch(m), /2\. perioden/);
  A.S.mtab = "st"; assert.match(A.viewMatch(m), /inga siffror för powerplay/); assert.doesNotMatch(A.viewMatch(m), /Mål i powerplay/);
  assert.equal(A.teamStats([m]).spGames, 0, "inget powerplay räknas");
  assert.equal(A.advTeam([m]).pen.gp, 0);
  assert.equal(A.gameStates([m]).first.us.w, 1);
  assert.equal(A.ownCareerRows(1)[0].g, 2);
  assert.equal(A.ownData(), false, "inget att säkerhetskopiera");
  // samma siffror efter CSV, och +/- som fyllts i finns kvar efter ny hämtning
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.warnings.length, 0, imp.warnings.join("\n"));
  const im = imp.seasons[0].matches[0];
  assert.deepEqual(plain(im.box.map(b => [b.g, b.a, b.u])), plain(m.box.map(b => [b.g, b.a, b.u])));
  assert.ok(!im.nostats); assert.deepEqual([...im.ores], [3, 1]);
  s.goals[0].ice = [s.players[0].id];
  await A.tpSync(true);
  assert.equal(s.goals.length, 3); assert.equal(s.goals.filter(x => x.ice.length).length, 1);
  // koppla loss: samma summor, nu som händelser
  A.click({ a: "m-detach" }); A.click({ a: "m-detach" });
  assert.ok(!m.gid && !m.box); assert.deepEqual([...A.score(m)], [3, 1]);
  assert.deepEqual(row(5), [1, 2, 0, 1]); assert.deepEqual(row(11), [1, 1, 2, 0]);
});

test("U11–U12: siffror som inte stämmer används inte, och egna uppgifter skrivs inte över", async () => {
  // Tidslinjen ger ett annat antal assist: siffrorna gäller, men ingen tidslinje
  let d = u12Data(); d.ltv.ev[77] = d.ltv.ev[77].filter(e => e.extId !== 15);
  let A = makeApp(d); await A.tpSync(false);
  let m = matchByGid(A, 4001);
  assert.ok(m.box); assert.equal(m.sheet.ev.length, 0); assert.equal(A.cur().goals.length, 0);
  A.setMid(m.id); A.S.mtab = "ev";
  assert.match(A.viewMatch(m), /inte när målen gjordes/);
  assert.equal(A.gameStates([m]).gp, 0);
  A.click({ a: "m-detach" }); A.click({ a: "m-detach" });
  assert.deepEqual([stat(A, 5).g, stat(A, 11).g, stat(A, 11).a, stat(A, 90).gas], [2, 1, 2, 1], "summorna finns kvar utan tidslinje");
  // Leijonat TV svarar inte: statistiken hämtas ändå
  d = u12Data(); d.ltv = null; A = makeApp(d); await A.tpSync(false);
  assert.equal(stat(A, 5).g, 2); assert.equal(matchByGid(A, 4001).sheet.tlx, 1, "tidslinjen provas igen");
  // Spelarnas mål är inte lagets officiella mål: ingen statistik
  d = u12Data(); d.sum.HomeTeamGameRoster.Players[0].Goals = 1; A = makeApp(d); await A.tpSync(false);
  m = matchByGid(A, 4001);
  assert.equal(m.nostats, true); assert.equal(m.players.length, 0); assert.equal(stat(A, 5).g, 0);
  assert.match(A.viewLista(), /Ingen spelarstatistik ännu/);
  // Egna uppgifter i matchen: skrivs inte över förrän användaren ber om det
  d.sum = u12Data().sum; m.players = [A.cur().players[0].id];
  await A.tpSync(true);
  assert.ok(!m.box); assert.equal(m.players.length, 1);
  A.setMid(m.id); assert.match(A.viewMatch(m), /Hämta statistiken från tulospalvelu/);
  await A.tpSync(false, false, m.id);
  assert.ok(m.box); assert.equal(stat(A, 5).g, 2);
});

test("smålagsspel utan statistik: listas, räknas först när något är ifyllt, laguppställning och Leijonat TV", async () => {
  const d = u12Data();
  const day = n => { const x = new Date(Date.now() + n * 864e5); return [x.getDate(), x.getMonth() + 1, x.getFullYear()].map(v => String(v).padStart(2, "0")).join("."); };
  const small = (id, date, o = {}) => game(id, date, { SmallAreaGame: 1, DeniedStats: 1, GameStatus: 0, HomeGoals: 0, AwayGoals: 0, ...o });
  d.games.push(small(4101, "17.10.2026", { HomeGoals: 2, AwayGoals: 1, PeriodSummary: { PeriodGoals: { Home: [1, 1], Away: [0, 1] } } }), small(4102, "18.10.2026"), small(4103, day(5)));
  d.ltv.b[4101] = [{ id: 88, extId: "4101", streamStart: "2026-10-17T09:00:00Z" }]; d.ltv.ev[88] = [];
  d.ltv.b[4102] = [{ id: 89, extId: "4102" }];   // planerad men aldrig startad
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur(), m = matchByGid(A, 4101), m2 = matchByGid(A, 4102);
  assert.ok(m.small && m.nores && !A.locked(m)); assert.equal(A.score(m), null, "2–1 är inte säkert mål och används inte");
  assert.ok(!matchByGid(A, 4103), "kommande match läggs inte in"); assert.ok(s.tpNext.some(x => x.gid === 4103));
  assert.match(A.S.toast.text, /2 smålagsspel utan statistik/);
  assert.match(A.viewLista(), /<b>1<\/b> matcher · <b>3<\/b> mål/); assert.match(A.viewLista(), /2 smålagsspel \(t\.ex\. 3 mot 3\) saknar/);
  assert.equal(s.tpTable.rows.reduce((t, r) => t + r.gp, 0), 2, "inte i tabellen");
  assert.match(A.viewMatches(), /Smålag</); assert.equal(A.ownData(), false);
  // sändningen: länk bara om den startat
  A.setMid(m.id); A.viewMatch(m); await new Promise(r => setTimeout(r, 20));
  assert.match(A.viewMatch(m), /game\/88"[^>]*>Se på Leijonat TV/); assert.match(A.viewMatch(m), /Tulospalvelu har inga målskyttar/);
  A.viewMatch(m2); await new Promise(r => setTimeout(r, 20));
  assert.doesNotMatch(A.viewMatch(m2), /Se på Leijonat TV/);
  // laguppställningen fyller i formuläret, inget räknas förrän det sparas
  A.click({ a: "mf-edit" }); A.click({ a: "mf-lu" }); await new Promise(r => setTimeout(r, 20));
  assert.equal(A.S.mform.sel.length, 4); assert.match(A.viewMatches(), /4 spelare ifyllda/); assert.equal(A.S.mform.gk.length, 1); assert.equal(stat(A, 5).gp, 1);
  A.S.mform.rf = "5"; A.S.mform.ra = "4"; A.click({ a: "mf-save" });
  A.click({ a: "ev-new", t: "g" }); assert.doesNotMatch(A.viewMatch(m), /Powerplay/);
  A.click({ a: "ev-pick", id: byNr(A, 7)[0].id }); A.click({ a: "ev-save" });
  assert.deepEqual([stat(A, 7, A.fMatches()).gp, stat(A, 7, A.fMatches()).g], [2, 1]);
  assert.deepEqual([...A.score(m)], [5, 4], "ett inlagt mål ändrar inte det ifyllda resultatet");
  assert.match(A.viewLista(), /1 smålagsspel/); assert.equal(A.ownData(), true);
  // CSV och ny hämtning: det ifyllda finns kvar
  const im = A.parseImport(A.toCSV()).seasons[0].matches;
  assert.deepEqual(plain(im.map(x => !!x.small)), [false, true, true]); assert.ok(im[1].nores && im[1].players.length === 4);
  await A.tpSync(true);
  assert.equal(matchByGid(A, 4101).players.length, 4); assert.equal(s.goals.filter(x => x.mid === m.id).length, 1);
  // flyttad match utan egna uppgifter försvinner, den ifyllda blir kvar
  d.games.find(g => g.GameID === 4102).GameDate = day(9); d.games.find(g => g.GameID === 4101).GameDate = day(9);
  await A.tpSync(false);
  assert.ok(!matchByGid(A, 4102)); assert.ok(matchByGid(A, 4101));
  // avslutad i efterhand med statistik: används för en match utan egna uppgifter
  Object.assign(d.games.find(g => g.GameID === 4102), { GameDate: "18.10.2026", GameStatus: 2, HomeGoals: 3, AwayGoals: 1 });
  await A.tpSync(false);
  assert.ok(matchByGid(A, 4102).box && !matchByGid(A, 4102).small);
});

test("serie utan resultat (U10): förklaring i Lista och i hämtningsbeskedet", async () => {
  const d = { games: [game(2001, "05.10.2026", { DeniedResults: 1, GameStatus: 0 })], reports: {}, rosters: {} };
  const A = makeApp(d);
  await A.tpSync(false);
  assert.equal(A.cur().tpLevel, "sched");
  assert.match(A.viewLista(), /Inga resultat i tulospalvelu/);
  assert.match(A.viewLista(), /hämtningen har inte misslyckats/);
  assert.match(A.S.toast.text, /inga resultat eller protokoll/);
});

test("matchvyn: tidslinje med tider, båda lagen, måltyp, utvisning och statistik", async () => {
  const d = baseData();
  d.reports[1001][0].GoalType = "YV";
  d.reports[1001][0].ScorerName = "ALFA Testi";
  d.reports[1001].push(pen(OPP, 1700, 33, 2));
  const A = makeApp(d);
  await A.tpSync(false);
  const m = matchByGid(A, 1001);
  assert.ok(m.sheet && m.sheet.ev.length >= 4);
  A.setMid(m.id); A.sync();
  let html = A.viewMatch(m);
  assert.match(html, /01:40/, "tiden för första målet");
  assert.match(html, /1\. perioden/);
  assert.match(html, /Powerplay/);
  assert.match(html, /#5 Testi Alfa/);
  assert.match(html, /class="tn th">.*?<span>Hem<\/span><\/div><div class="msc">2<span>–<\/span>1<\/div><div class="tn ta">.*?<span>Borta<\/span>/, "rubrik med lagen och resultatet");
  assert.match(html, /class="tl h own"/, "hemmalagets händelser markerade");
  A.S.mtab = "st"; html = A.viewMatch(m);
  assert.match(html, /Målvakter|Ingen statistik/);
  A.S.mtab = "lu"; html = A.viewMatch(m);
  assert.match(html, /Utespelare/);
  // missat straffslag i 1002 syns som "Ej mål" och påverkar inte ställningen
  const m2 = matchByGid(A, 1002);
  A.S.mtab = "ev";
  assert.match(A.viewMatch(m2), /Ej mål/);
});

test("matchvyn: namn hämtas från laguppställningen när protokollet bara har numret", async () => {
  const d = baseData();
  const p = pen(TID, 300, 11, 2); p.Name = " ";
  d.reports[1001] = d.reports[1001].filter(x => x.Type !== "Penalty").concat(p, Object.assign(pen(OPP, 400, 44, 2), { Name: " " }));
  const A = makeApp(d);
  await A.tpSync(false);
  const m = matchByGid(A, 1001);
  const pens = m.sheet.ev.filter(e => e.k === "u");
  assert.equal(pens.find(e => e.s === "h").n, "Testi Beta", "eget lags namn från laguppställningen");
  assert.equal(pens.find(e => e.s === "a").n, "", "okänt nummer utan uppställning ger inget påhittat namn");
  assert.equal(m.sheet.v >= 2, true);
  assert.equal(stat(A, 11).u, 2, "utvisningen räknas på rätt spelare");
});

test("situationsfilter: powerplay och boxplay i utespelarlistan", async () => {
  const d = baseData();
  d.reports[1001][0].GoalType = "YV";   // #5 mål, #11 assist i powerplay
  d.reports[1001][2].GoalType = "AV TM"; // #7 mål i boxplay (tom kasse)
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.equal(s.goals.filter(x => x.pp).length, 1);
  assert.equal(s.goals.filter(x => x.sh).length, 1);
  A.S.hide = false; A.S.view = "lag";
  A.S.fsit = "pp";
  let rows = A.leaderboard().filter(r => r.pts > 0).map(r => [r.p.nr, r.g, r.a]);
  assert.deepEqual(plain(rows), [[5, 1, 0], [11, 0, 1]]);
  let html = A.viewLista();
  assert.match(html, /Powerplay/);
  assert.doesNotMatch(html, />Utv<|>RM</, "ingen kolumn för utvisningar i powerplay-läget");
  assert.match(html, /<b>1<\/b> mål i powerplay/);
  A.S.fsit = "sh";
  rows = A.leaderboard().filter(r => r.pts > 0).map(r => [r.p.nr, r.g]);
  assert.deepEqual(plain(rows), [[7, 1]]);
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /data-a="fsit"/, "knapparna syns inte i skärmbildsläget");
  assert.match(A.viewLista(), /Boxplay/, "läget syns i rubriken på skärmbilden");
  A.S.shot = false; A.S.fsit = "";
  assert.equal(A.leaderboard().find(r => r.p.nr === 5).g, 1);
  const imp = A.parseImport(A.toCSV());
  assert.equal(imp.seasons[0].goals.filter(x => x.sh).length, 1, "boxplay följer med i CSV");
});

test("smart hämtning: gamla oförändrade matcher hämtas inte om, ändrat resultat hämtas", async () => {
  const d = baseData();
  const A = makeApp(d);
  await A.tpSync(false);
  const reports = () => A.calls.filter(c => c === "gamereport/getgamereportdata").length;
  const before = reports();
  await A.tpSync(false);
  assert.equal(reports(), before, "inga protokoll hämtas om när inget ändrats (matcherna är äldre än 3 dagar)");
  d.games[0].HomeGoals = 3; // rättelse i tulospalvelu
  d.reports[1001].push(goal("Goal_7", TID, 3, 2600, 3, 1, 5));
  await A.tpSync(false);
  assert.equal(reports(), before + 1, "matchen med ändrat resultat hämtas om");
  assert.deepEqual([...A.score(matchByGid(A, 1001))], [3, 1]);
  await A.tpSync(true);
  assert.equal(reports(), before + 3, "full kontroll hämtar alla");
});

test("spelschema: alla kommande matcher och kalenderfil (.ics)", async () => {
  const d = baseData();
  d.games.push(game(1004, "05.01.2099", { GameStatus: 0, GameTime: "", HomeTeam: OPP, AwayTeam: TID, HomeTeamAbbrv: "Borta", AwayTeamAbbrv: "Hem", RinkName: "Hall; 2" }));
  d.games[2].RinkName = "Hemmahallen";
  const A = makeApp(d);
  await A.tpSync(false);
  const up = A.upcoming();
  assert.equal(up.length, 2);
  assert.match(A.scheduleCard(), /Kommande matcher/);
  const ics = A.icsText(up);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /BEGIN:VTIMEZONE\r\nTZID:Europe\/Helsinki/);
  assert.match(ics, /DTSTART;TZID=Europe\/Helsinki:20990101T120000\r\nDTEND;TZID=Europe\/Helsinki:20990101T140000/);
  assert.match(ics, /SUMMARY:Hem – Borta\r\n/);
  assert.match(ics, /LOCATION:Hemmahallen/);
  assert.match(ics, /DTSTART;VALUE=DATE:20990105\r\nDTEND;VALUE=DATE:20990106/, "match utan tid blir heldag");
  assert.match(ics, /LOCATION:Hall\\; 2/, "semikolon escapas");
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
});

test("lagsida: rekord, form, hemma/borta, perioder och specialteams", async () => {
  const d = baseData();
  // 1001: Hem 2–1 (hemma). Motståndaren tar utvisning vid 300 (powerplay för Hem) och Hem gör PP-mål.
  d.reports[1001][0].GoalType = "YV";
  d.reports[1001] = d.reports[1001].filter(x => x.Type !== "Penalty").concat(pen(OPP, 60, 33, 2), pen(TID, 900, 11, 2), pen(OPP, 900, 44, 2));
  const A = makeApp(d);
  await A.tpSync(false);
  const R = A.teamStats(A.cur().matches);
  assert.deepEqual([R.gp, R.w, R.t, R.l, R.gf, R.ga], [2, 1, 1, 0, 3, 2]);
  assert.deepEqual([R.home.gp, R.away.gp], [2, 0]);
  assert.equal(R.form.length, 2);
  assert.equal(R.ppo, 1, "två samtidiga utvisningar tar ut varandra, en ger powerplay");
  assert.equal(R.ppg, 1);
  assert.equal(R.pko, 1, "lagstraffet i 1002 ger motståndaren powerplay");
  assert.equal(R.ppga, 0);
  A.S.view = "team";
  const html = A.viewLista();
  assert.match(html, /Hemma och borta/);
  assert.match(html, /100,0 %/, "powerplay 1 av 1");
  A.S.shot = true;
  assert.doesNotMatch(A.viewLista(), /data-a="view"|id="f-per"/);
});

test("spelarsida: match för match, svit, poängkurva och målvakt", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const beta = byNr(A, 11)[0];
  const games = A.playerGames(beta);
  assert.equal(games.length, 2);
  assert.deepEqual(plain(games.map(x => x.pts)), [1, 1], "1001: assist, 1002: mål");
  const st = A.streaks(games);
  assert.deepEqual([st.cur, st.best], [2, 2]);
  let html = A.viewPlayer(beta);
  assert.match(html, /Match för match/);
  assert.match(html, /<svg class="pchart"/);
  assert.match(html, /Poängsvit nu/);
  assert.match(html, /data-a="pm-open"/, "matcherna går att öppna");
  A.S.shot = true;
  assert.doesNotMatch(A.viewPlayer(beta), /data-a="p-back"|data-a="shot"/);
  A.S.shot = false;
  const gk = byNr(A, 90)[0];
  assert.match(A.viewPlayer(gk), /Rädd%/);
});

test("spelarsidan visar inte lägesfiltret (powerplay) som etikett", async () => {
  const d = baseData();
  d.reports[1001][0].GoalType = "YV";
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.view = "lag"; A.S.fsit = "pp";
  assert.match(A.viewLista(), /class="flt">Powerplay/, "listan visar läget");
  const html = A.viewPlayer(byNr(A, 11)[0]);
  assert.doesNotMatch(html, /class="flt">[^<]*Powerplay/, "spelarsidan visar det inte");
  assert.match(html, /<b>2<\/b><span>Poäng/, "spelarsidans siffror gäller alla lägen");
});

test("serie utan resultat (U10): inrapporterat slutresultat tas in som officiellt resultat", async () => {
  const d = { games: [
    game(2101, "05.10.2026", { DeniedResults: 1, GameStatus: 2, HomeGoals: 5, AwayGoals: 3 }),
    game(2102, "06.10.2026", { DeniedResults: 1, GameStatus: 0 }),
  ], reports: {}, rosters: {} };
  const A = makeApp(d);
  await A.tpSync(false);
  const r = matchByGid(A, 2101), sc = matchByGid(A, 2102);
  assert.equal(r.nostats, true); assert.deepEqual([...A.score(r)], [5, 3]);
  assert.equal(sc.nores, true); assert.equal(A.score(sc), null);
  assert.ok(!A.calls.includes("gamereport/getgamereportdata"), "inga protokoll efterfrågas");
  // senare rapporteras resultat även för den andra matchen
  d.games[1].GameStatus = 2; d.games[1].HomeGoals = 2; d.games[1].AwayGoals = 4;
  await A.tpSync(false);
  assert.deepEqual([...A.score(matchByGid(A, 2102))], [2, 4]);
});

test("matchvyn: ▶-länkar till Leijonat TV för mål och utvisningar", async () => {
  const d = baseData();
  const start = Date.parse("2026-10-10T09:55:00Z");
  const at = s => new Date(start + s * 1000).toISOString();
  d.ltv = {
    b: { 1001: [{ id: "b1", extId: "1001", streamStart: new Date(start).toISOString(), cancelled: false }] },
    ev: { b1: [
      { eventType: "GOAL", timeInSecs: 100, timeStamp: at(400) },
      { eventType: "PENALTY", timeInSecs: 300, timeStamp: at(700) },
      { eventType: "GOAL", timeInSecs: 2500, timeStamp: at(5000), actionPlayer: { name: "ska inte sparas" } },
      { eventType: "TIMEOUT", timeInSecs: 1000, timeStamp: at(2000) },
    ] },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  const m = matchByGid(A, 1001), m2 = matchByGid(A, 1002);
  A.setMid(m.id); A.S.tab = "matcher";
  A.viewMatch(m);
  await new Promise(r => setImmediate(r));
  assert.deepEqual(plain(m.ltv.t), { g100: 300, u300: 600, g2500: 4900 }, "videotid = klockslag − sändningsstart − 100 s");
  assert.ok(!JSON.stringify(m.ltv).includes("ska inte sparas"), "inga namn sparas");
  const html = A.viewMatch(m);
  assert.equal((html.match(/class="ltv"/g) || []).length, 3, "två mål och en utvisning får länk, målet i period 2 saknar händelse");
  assert.match(html, /leijonat\.tv\/sv\/game\/b1\?t=300"/, "delningsformen med sändningens id");
  assert.match(html, /Se på Leijonat TV ↗/);
  // gammal match hämtas inte igen
  const n = A.calls.filter(c => c === "broadcast/").length;
  A.viewMatch(m); await new Promise(r => setImmediate(r));
  assert.equal(A.calls.filter(c => c === "broadcast/").length, n);
  // match utan sändning: ingen länk
  A.setMid(m2.id); A.viewMatch(m2); await new Promise(r => setImmediate(r));
  assert.equal(m2.ltv.id, undefined);
  assert.doesNotMatch(A.viewMatch(m2), /class="ltv"|Leijonat TV ↗/);
});

test("Leijonat TV: sent registrerad händelse rättas med senare händelser, gamla tider räknas om", async () => {
  const d = baseData();
  const start = Date.parse("2026-10-10T09:55:00Z"), at = s => new Date(start + s * 1000).toISOString();
  d.ltv = {
    b: { 1001: [{ id: "b1", extId: "1001", streamStart: new Date(start).toISOString() }] },
    // målet vid 100 registrerades 10 min för sent (1000 s), utvisningen vid 300 i tid (700 s)
    ev: { b1: [{ eventType: "GOAL", timeInSecs: 100, timeStamp: at(1000) }, { eventType: "PENALTY", timeInSecs: 300, timeStamp: at(700) }] },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  const m = matchByGid(A, 1001);
  m.ltv = { at: Date.now(), id: "b1", t: { g100: 980 } }; // sparat med gamla uträkningen (version 1)
  A.setMid(m.id); A.viewMatch(m); await new Promise(r => setImmediate(r));
  assert.equal(m.ltv.v, 2, "räknas om");
  assert.equal(m.ltv.t.g100, 700 - 200 - 100, "senast 200 s matchtid före utvisningens registrering, minus 100 s");
  assert.equal(m.ltv.t.u300, 600);
});

test("tillbaka från en match som öppnats från spelarsidan går till spelarsidan", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const p = byNr(A, 5)[0], m = matchByGid(A, 1001);
  A.S.tab = "spel"; A.S.pid = p.id;
  A.click({ a: "pm-open", id: m.id });
  assert.equal(A.S.tab, "matcher"); assert.equal(A.S.mid, m.id); assert.equal(A.S.pid, null);
  assert.match(A.viewMatch(m), new RegExp('data-a="m-back">.*' + p.name + "</button>"));
  A.click({ a: "m-back" });
  assert.equal(A.S.tab, "spel"); assert.equal(A.S.pid, p.id, "tillbaka på spelarsidan"); assert.equal(A.S.mid, null);
  // öppnad från matchlistan: tillbaka till listan
  A.click({ a: "tab", v: "matcher" });
  A.click({ a: "m-open", id: m.id });
  assert.match(A.viewMatch(m), /data-a="m-back">.*Alla matcher<\/button>/);
  A.click({ a: "m-back" });
  assert.equal(A.S.tab, "matcher"); assert.equal(A.S.mid, null); assert.equal(A.S.pid, null);
});

test("matchvyn: filter på händelsetyp och spelare", async () => {
  const d = baseData();
  d.reports[1001].push({ Type: "GK_change", TeamId: OPP, Period: 2, GameTime: 1600, GoalkeeperJersey: 30, GoalkeeperName: "", PreviousGoalkeeperJersey: 1 });
  const A = makeApp(d);
  await A.tpSync(false);
  const m = matchByGid(A, 1001);
  A.click({ a: "m-open", id: m.id });
  const n = html => (html.match(/class="tl /g) || []).length;
  assert.equal(n(A.viewMatch(m)), 5, "tre mål, en utvisning, ett målvaktsbyte");
  assert.match(A.viewMatch(m), /data-a="mflt-k" data-v="gk"/);
  A.click({ a: "mflt-k", v: "g" });
  assert.equal(n(A.viewMatch(m)), 3);
  A.click({ a: "mflt-k", v: "u" });
  assert.equal(n(A.viewMatch(m)), 1);
  A.click({ a: "mflt-k", v: "" });
  // #11 hos hemmalaget: assist på första målet och utvisningen
  assert.match(A.viewMatch(m), /<option value="h:11"/);
  A.change("mflt-p", "h:11");
  assert.equal(n(A.viewMatch(m)), 2);
  A.click({ a: "mflt-k", v: "g" });
  assert.equal(n(A.viewMatch(m)), 1);
  A.change("mflt-p", "a:30");
  assert.match(A.viewMatch(m), /Inga händelser matchar filtret/);
  // ny match nollställer filtret
  A.click({ a: "m-open", id: matchByGid(A, 1002).id });
  assert.deepEqual(plain(A.S.mflt), { k: "", p: "" });
});

/* ---------- följda spelare, karriär och klipp ---------- */
// Serie med statistik för alla lag (påhittade spelare). 501 spelar i motståndarlaget.
function statsData() {
  const d = baseData();
  d.sub = { playerStatistics: true, showStandings: false, winPoints: 2, serieId: 9 };
  const sp = (id, last, team, tid, gp, g, a, yob) => ({ PlayerID: id, FirstName: "Testi", LastName: last, TeamAbbrv: team, TeamID: tid, PlayerGames: gp, PlayerGoals: g, PlayerAssists: a, PlayerPenaltyMin: 2, PlayerPlusMinus: 0, Yob: String(yob) });
  d.players = [sp(501, "MUU", "Borta", OPP, 2, 4, 2, 2013), sp(1, "ALFA", "Hem", TID, 2, 1, 1, 2014), sp(4, "DELTA", "Hem", TID, 1, 1, 0, 2014)];
  return d;
}

test("följa spelare: från serielistan, sök bland hämtade serier, sparas bara lokalt", async () => {
  const A = makeApp(statsData());
  await A.tpSync(false);
  A.S.tab = "lista"; A.S.view = "serie";
  A.click({ a: "fp-open", id: "501" });
  assert.equal(A.S.fp, 501);
  let html = A.viewScout(A.scoutInfo(501));
  assert.match(html, /Testi Muu/);
  assert.match(html, /Född 2013/);
  assert.match(html, /☆ Följ spelaren/);
  assert.match(html, /data-a="fp-team"/, "motståndarlaget kan följas");
  A.click({ a: "fp-follow", id: "501" });
  assert.deepEqual(plain(A.FOL.map(f => [f.id, f.t, f.y])), [[501, "Borta", 2013]]);
  assert.match(JSON.parse(A.store.get("lp_follow"))[0].n, /Muu/, "följlistan sparas i webbläsaren");
  assert.ok(!A.toCSV().includes("Muu"), "följda spelare hamnar inte i CSV-filen");
  assert.match(A.viewScout(A.scoutInfo(501)), /★ Följer/);
  A.click({ a: "fp-back" });
  assert.equal(A.S.fp, null); assert.equal(A.S.tab, "lista");
  // sök
  assert.deepEqual(plain(A.searchPlayers("muu").map(x => x.id)), [501]);
  assert.deepEqual(plain(A.searchPlayers("testi d").map(x => x.id)), [4]);
  assert.equal(A.searchPlayers("m").length, 0, "minst två tecken");
  A.S.q = "alfa"; A.S.tab = "spel";
  html = A.viewPlayers();
  assert.match(html, /Följda spelare/);
  assert.match(html, /data-a="fp-open" data-id="1"/);
  // det egna lagets spelare: karriär och klipp på spelarsidan
  const own = A.cur().players.find(p => p.tpid === 1);
  assert.match(A.viewPlayer(own), /Hämtar karriären…/, "registret frågas först");
  await A.careerReg(1);
  assert.equal(A.REG[1], "none", "inget register (fejkad tulospalvelu)");
  assert.match(A.viewPlayer(own), /Hämta karriären[\s\S]*Hämta klipp/);
  // pågående säsong från lagets matchprotokoll i appen (registret saknar U13 under säsongen)
  const ownRows = A.ownCareerRows(1);
  assert.deepEqual(plain(ownRows.map(r => [r.season, r.gp, r.g, r.a, r.own])), [[A.cur().tp.season, 2, 1, 0, true]]);
  assert.match(A.viewPlayer(own), /data-src="app"[\s\S]*<td>2<\/td><td>1<\/td><td>0<\/td>/, "raden räknad ur appens protokoll");
  // finns serien redan i karriären (registret) vinner den raden
  A.SC[1] = { car: { at: 1, y: 2014, rows: [{ season: A.cur().tp.season, ssid: A.cur().tp.ssid, sn: "Reg", t: "MIF", tid: 1, gp: 9, g: 9, a: 9, u: 0 }], done: [], doneNear: [] } };
  assert.doesNotMatch(A.viewPlayer(own), /data-src="app"/);
  delete A.SC[1];
  // följ motståndarlaget: blir ett nytt lag
  const n = A.D.seasons.length;
  A.click({ a: "fp-open", id: "501" });
  A.click({ a: "fp-team", id: "501" });
  await new Promise(r => setImmediate(r));
  assert.equal(A.D.seasons.length, n + 1);
  assert.deepEqual(plain(A.cur().tp), { season: 2027, ssid: 1, tid: OPP, serieId: 9, flags: { stats: true, standings: false, winPoints: 2 }, abbr: "Borta" });
});

test("karriär: alla serier på åldersnivån gås igenom, bara spelarens rader, gamla säsonger sparas", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow(), yob = now - 14;
  d.players.find(p => p.PlayerID === 501).Yob = String(yob);
  const seen = { pid: [], levels: [] };
  d.tp = {
    "helpers/getlevels": () => [{ LevelID: 1, LevelName: "U14 AA" }, { LevelID: 2, LevelName: "U16 SM-sarja" }, { LevelID: 3, LevelName: "U20 SM-sarja" }, { LevelID: 4, LevelName: "Mestis" }],
    "helpers/getdistricts": q => (q.levelId === "1" ? [{ DistrictID: 9 }, { DistrictID: 3 }] : []),
    "serie/helpers/getsubseries": q => { seen.levels.push(q.levelid + ":" + q.districtid); return [{ subSerieId: Number(q.levelid) * 1000 + Number(q.districtid), subSerieName: "Serie " + q.levelid + "/" + q.districtid }]; },
    "helpers/getplayers": q => {
      if (q.subSerieId !== "1") seen.pid.push(q.pid); // serie 1 är lagets egen serie (vanlig hämtning)
      const row = (team, g) => ({ PlayerID: 501, TeamAbbrv: team, TeamID: 7, PlayerGames: 10, PlayerGoals: g, PlayerAssists: 1, PlayerPenaltyMin: 4, Yob: String(yob) });
      const other = { PlayerID: 999, TeamAbbrv: "X", TeamID: 8, PlayerGames: 1, PlayerGoals: 9, PlayerAssists: 9, PlayerPenaltyMin: 0 };
      if (q.season === String(now) && q.subSerieId === "1009") return { Players: [row("Borta", 5), other] };
      if (q.season === String(now - 1) && q.subSerieId === "1003") return { Players: [row("Annat lag", 3)] };
      if (q.season === String(now) && q.subSerieId === "2000") return { Players: [row("Borta", 1)] };
      if (q.subSerieId === "1") return { Players: d.players };
      return { Players: [other] };
    },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.carScope = "all";
  await A.careerLoad(501);
  const car = A.SC[501].car;
  assert.equal(car.y, yob);
  assert.deepEqual(plain(car.rows.map(r => [r.season, r.ssid, r.t, r.g])), [[now, 1009, "Borta", 5], [now, 2000, "Borta", 1], [now - 1, 1003, "Annat lag", 3]]);
  assert.deepEqual(plain(car.done.sort()), [now - 2, now - 1, now], "ålder 14, 13 och 12; 11 år hämtas inte");
  assert.ok(seen.pid.every(x => x === "501"), "Workern får spelarens id (?pid=) och skickar bara hens rader");
  assert.ok(!seen.levels.some(x => x.startsWith("4:")), "seniorserier ingår inte för en 14-åring");
  assert.ok(seen.levels.includes("2:0"), "U16 ingår för en 14-åring (spelar uppåt), nivå utan distrikt söks med distrikt 0");
  assert.ok(!seen.levels.some(x => x.startsWith("3:")), "U20 ingår inte");
  const html = A.viewScout(A.scoutInfo(501));
  assert.match(html, /Karriär/);
  assert.match(html, /Annat lag/);
  assert.match(html, /Totalt/);
  // ny hämtning: bara pågående säsong gås igenom igen
  const before = seen.pid.length;
  await A.careerLoad(501);
  const per = seen.pid.length - before;
  assert.ok(per > 0 && per <= 4, "tidigare säsonger hämtas inte igen (" + per + " anrop)");
  assert.ok(!JSON.stringify(A.SC).includes("Testi"), "inga namn i karriärdatan");
});

test("klipp: spelarens mål, assist och utvisningar från Leijonat TV med tidsval", async () => {
  const d = statsData();
  const start = Date.parse("2026-10-10T09:55:00Z");
  const at = s => new Date(start + s * 1000).toISOString();
  d.ltv = {
    b: { 1001: [{ id: "b1", extId: "1001", streamStart: new Date(start).toISOString(), cancelled: false }] },
    ev: { b1: [
      { eventType: "GOAL", timeInSecs: 100, timeStamp: at(400), actionPlayer: { extId: "1", firstName: "x" }, assistingPlayers: [] },
      { eventType: "PENALTY", timeInSecs: 300, timeStamp: at(700), actionPlayer: { extId: "1" } },
      { eventType: "GOAL", timeInSecs: 1500, timeStamp: at(1900), actionPlayer: { extId: "4" }, assistingPlayers: [{ extId: "1" }] },
      { eventType: "GOAL", timeInSecs: 2500, timeStamp: at(5000), actionPlayer: { extId: "4" }, assistingPlayers: [] },
    ] },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.clipPer = "5";
  await A.clipsLoad(1);
  const c = A.SC[1].clips;
  assert.equal(c.n, 2, "två spelade matcher");
  assert.equal(c.nb, 1, "en av dem sänd");
  assert.deepEqual(plain(c.list.map(e => [e.k, e.gt, e.sec])), [["g", 100, 300], ["u", 300, 600], ["a", 1500, 1800]]);
  assert.ok(!JSON.stringify(c).includes("firstName"), "inga namn sparas");
  const own = A.cur().players.find(p => p.tpid === 1);
  const html = A.viewPlayer(own);
  assert.equal((html.match(/class="clip /g) || []).length, 3);
  assert.match(html, /leijonat\.tv\/sv\/game\/b1\?t=600"/);
  assert.match(html, /3 klipp i 2 matcher/);
  // rubriken visar båda lagen med spelarens lag i fetstil, och serien
  const g0 = c.list[0];
  assert.ok(g0.h && g0.a && g0.sn && g0.w, "hemmalag, bortalag, serie och spelarens sida sparas");
  const b = k => g0.w === k ? `<b>${g0[k]}</b>` : g0[k];
  assert.ok(html.includes(`${b("h")} – ${b("a")}<small>${g0.sn}</small>`));
  // äldre sparade klipp har bara motståndaren
  A.SC[1].clips.list = c.list.map(({ h, a, w, sn, ...e }) => ({ ...e, o: "Gamla" }));
  assert.match(A.viewPlayer(own), /mot Gamla/);
  // tidsval: senaste 1 match ger färre anrop
  A.S.clipPer = "5";
  const nb = A.calls.filter(x => x === "broadcast/").length;
  await A.clipsLoad(4);
  assert.equal(A.calls.filter(x => x === "broadcast/").length - nb, 2);
  assert.deepEqual(plain(A.SC[4].clips.list.map(e => e.k)), ["g", "g"]);
});

test("klipp: söks i alla spelarens lag samma säsong, minst laget som är valt i appen", async () => {
  const d = statsData(), T0 = tpSeason.tid, S0 = tpSeason.season;
  const g = (id, day, ssid, sn, h, a) => ({ GameID: id, GameDate: day, GameStatus: 2, HomeTeam: h[0], AwayTeam: a[0], HomeTeamAbbrv: h[1], AwayTeamAbbrv: a[1], SubSerieName: sn });
  const A = makeApp(d);
  await A.tpSync(false);
  const ME = [T0, "Vi"], B = [77, "Lag B"], C = [78, "Lag C"], X = [99, "Mot"];
  const day = i => `2026-10-${String(i).padStart(2, "0")}`;
  const own = [...Array(12)].map((_, i) => g(5000 + i, day(i + 10), tpSeason.ssid, "Serie 1", ME, X));
  // lag C spelar i samma serie som det valda laget
  const same = [g(5100, day(9), tpSeason.ssid, "Serie 1", X, C)];
  const other = [...Array(12)].map((_, i) => g(6000 + i, day(i + 10), 700, "Serie 2", X, B));
  const asked = [];
  d.tp = {
    career: () => ({ seasons: [{ season: S0, done: 1, at: 1 }], rows: [
      { season: S0, ssid: tpSeason.ssid, sn: "Serie 1", team: "Vi", tid: T0, gp: 12, g: 1, a: 0, u: 0, yob: 2014 },
      { season: S0, ssid: tpSeason.ssid, sn: "Serie 1", team: "Lag C", tid: 78, gp: 1, g: 1, a: 0, u: 0, yob: 2014 },
      { season: S0, ssid: 700, sn: "Serie 2", team: "Lag B", tid: 77, gp: 1, g: 1, a: 0, u: 0, yob: 2014 }] }),
    "helpers/getgames": q => [{ Games: Number(q.subSerieId) === 700 ? other : own.concat(same) }],
    "broadcast/": q => { asked.push(Number(q["external-broadcast-id"])); return [{ id: "b" + q["external-broadcast-id"], extId: q["external-broadcast-id"], streamStart: "2026-10-10T09:55:00Z", cancelled: false }]; },
    "match-event": q => ["b6000", "b5100", "b5011"].includes(q["broadcast-id"]) ? [{ eventType: "GOAL", extId: "8", timeInSecs: 99, timeStamp: "2026-10-10T10:00:00Z", actionPlayer: { extId: "1" }, assistingPlayers: [] },
      { eventType: "GOAL", extId: "9", timeInSecs: 100, timeStamp: "2026-10-10T10:00:00Z", actionPlayer: { extId: "1" }, assistingPlayers: [] }] : [],   // rättat mål: samma registreringstid
  };
  A.S.clipPer = "5";
  await A.clipsLoad(1);   // registret har inte svarat när sökningen startar
  const c = A.SC[1].clips;
  assert.deepEqual(plain(c.list.map(e => [e.gid, e.w, e.h, e.a, e.sn])), [[5011, "h", "Vi", "Mot", "Serie 1"], [6000, "a", "Mot", "Lag B", "Serie 2"], [5100, "a", "Mot", "Lag C", "Serie 1"]]);
  assert.equal(asked.filter(x => x < 5100).length, 5, "valt lag: de senaste 5");
  assert.equal(asked.filter(x => x >= 6000).length, 12, "1 match i lag B: alla lagets matcher söks");
  assert.ok(c.list.every(e => e.gt === 100), "bara den rättade händelsen");
  const html = A.viewPlayer(A.cur().players.find(p => p.tpid === 1));
  assert.match(html, /Mot – <b>Lag B<\/b><small>Serie 2<\/small>/);
  assert.match(html, /Senaste 5 per lag/);
  assert.match(html, /Sökt i lagen: .*Lag C.*Lag B|Sökt i lagen: .*Lag B.*Lag C/);
  // en serie som inte svarar stoppar inte de andra
  const gg = d.tp["helpers/getgames"];
  d.tp["helpers/getgames"] = q => { if (Number(q.subSerieId) === 700) throw new Error("fel"); return gg(q); };
  await A.clipsLoad(1);
  assert.deepEqual(plain(A.SC[1].clips.list.map(e => e.gid)), [5011, 5100]);
});

test("karriär: registret i Workern används för de säsonger det täcker, resten söks direkt", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow();
  const calls = [];
  d.tp = {
    career: q => ({
      rows: [
        { season: now - 1, ssid: 77, tid: 7, team: "Annat lag", gp: 20, g: 9, a: 4, u: 6, yob: now - 14, sn: "U13 lohko 2" },
        { season: now - 1, ssid: 78, tid: 8, team: "Tredje lag", gp: 5, g: 1, a: 1, u: 0, yob: now - 14, sn: "U14 lohko 1" },
        { season: now - 2, ssid: 66, tid: 7, team: "Annat lag", gp: 18, g: 5, a: 5, u: 0, yob: now - 14, sn: "U12 lohko 1" },
        { season: now - 3, ssid: 55, tid: 7, team: "X", gp: 1, g: 1, a: 1, u: 0, yob: now - 14, sn: "ej klar" },
      ],
      seasons: [{ season: now - 1, done: 1, at: 1 }, { season: now - 2, done: 1, at: 2 }, { season: now - 3, done: 0, at: 3 }],
    }),
    "helpers/getlevels": q => { calls.push(q.season); return [{ LevelID: 1, LevelName: "U14 AA" }]; },
    "helpers/getdistricts": () => [{ DistrictID: 9 }],
    "serie/helpers/getsubseries": () => [{ subSerieId: 1, subSerieName: "Egen serie" }],
    "helpers/getplayers": q => (q.pid ? { Players: d.players.filter(p => String(p.PlayerID) === q.pid) } : { Players: d.players }),
  };
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.carScope = "all";
  await A.careerLoad(501);
  const car = A.SC[501].car;
  assert.deepEqual(plain(calls), [String(now)], "bara pågående säsong söks direkt (ålder 12 = now-2 finns i registret)");
  assert.deepEqual(plain(car.rows.map(r => [r.season, r.ssid, r.g])), [[now, 1, 4], [now - 1, 77, 9], [now - 1, 78, 1], [now - 2, 66, 5]], "ofärdig säsong i registret används inte");
  assert.equal(car.y, now - 14, "födelseåret från registret");
  assert.equal(car.reg.n, 2);
  const h = A.viewScout(A.scoutInfo(501));
  assert.match(h, new RegExp("<td>" + (now - 2) + "–" + String(now - 1).slice(2) + "</td>"), "registrets säsong visas i karriären");
  const st = h.match(/<tr class="stot">.*?<\/tr>/g) || [];
  assert.equal(st.length, 1, "delsumma bara för säsongen med två lag");
  assert.match(st[0], /<td>25<\/td><td>10<\/td><td>5<\/td><td class="b">15<\/td><td>6<\/td>/, "25 matcher, 10+5, 6 utv.min");
  assert.match(st[0], /0,60 poäng per match/);
});

test("karriär: målvaktsstatistik från målvaktslistan (eget ID, spelaren i LinkID), båda rollerna", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow();
  const gkCalls = [];
  const lid = pid => "12345678" + pid + "87654321";
  d.tp = {
    career: () => ({
      rows: [
        // now-1: bara målvakt (matcher = matcher som målvakt). now-2: 20 matcher, varav 8 som målvakt.
        { season: now - 1, ssid: 77, tid: 7, team: "Annat lag", gp: 12, g: 0, a: 1, u: 2, yob: now - 14, sn: "U14 lohko 2" },
        { season: now - 2, ssid: 66, tid: 7, team: "Annat lag", gp: 20, g: 3, a: 5, u: 4, yob: now - 14, sn: "U13 lohko 1" },
      ],
      seasons: [{ season: now - 1, done: 1, at: 1 }, { season: now - 2, done: 1, at: 2 }],
    }),
    "helpers/getlevels": () => [{ LevelID: 1, LevelName: "U14 AA" }],
    "helpers/getdistricts": () => [{ DistrictID: 9 }],
    "serie/helpers/getsubseries": () => [{ subSerieId: 1, subSerieName: "Egen serie" }],
    "helpers/getplayers": q => (q.pid ? { Players: d.players.filter(p => String(p.PlayerID) === q.pid) } : { Players: d.players }),
    "helpers/getgoalkeepers": q => {
      gkCalls.push(q.subSerieId + ":" + q.pid + ":" + q["filters[SortedBy]"] + ":" + q.levelid);
      const all = { 77: [{ PlayerID: 9001, LinkID: lid(501), TeamID: 7, GoalieGames: 12, GoaliePlayedGames: 10, GoalieGoalsAgainst: 20, GoalieSaves: 180 }],
        66: [{ PlayerID: 9001, LinkID: lid(501), TeamID: 7, GoalieGames: 8, GoaliePlayedGames: 6, GoalieGoalsAgainst: 10, GoalieSaves: 90 }, { PlayerID: 9002, LinkID: lid(502), TeamID: 7, GoalieGames: 9 }] }[q.subSerieId] || [];
      return { Players: all };
    },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.carScope = "all";
  await A.careerLoad(501);
  const car = A.SC[501].car;
  assert.deepEqual(plain(gkCalls.sort()), ["1:501:GoalieGames:-1", "66:501:GoalieGames:-1", "77:501:GoalieGames:-1"]);
  assert.deepEqual(plain(car.rows.filter(r => r.gg).map(r => [r.ssid, r.gg, r.gpl, r.gga, r.gsv])), [[77, 12, 10, 20, 180], [66, 8, 6, 10, 90]]);
  const html = A.viewScout(A.scoutInfo(501));
  assert.match(html, /Som målvakt/); assert.match(html, /Som utespelare/);
  assert.match(html, /90,0/, "räddningsprocent 180/(180+20)");
  assert.match(html, /<td>12<\/td><td>3<\/td><td>5<\/td><td class="b">8<\/td>/, "utespelare now-2: 20 − 8 = 12 matcher");
  assert.match(html, /delar inte upp mål, assist och utvisningar per roll/);
  // Andra gången: tidigare säsonger frågas inte igen, pågående säsong alltid
  gkCalls.length = 0;
  await A.careerLoad(501);
  assert.deepEqual(plain(gkCalls), ["1:501:GoalieGames:-1"]);
});

test("karriär: närområdet = serier där klubbarna i spelarens serie spelar, hela landet går att välja", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow(), yob = now - 13;
  d.players.find(p => p.PlayerID === 501).Yob = String(yob);
  const got = [];
  const team = assoc => ({ TeamAbbrv: "T", TeamAssociationId: assoc });
  d.tp = {
    "helpers/getlevels": () => [{ LevelID: 1, LevelName: "U13 Valkoinen" }],
    "helpers/getdistricts": () => [{ DistrictID: 9 }],
    "serie/helpers/getsubseries": q => (q.season === String(now) ? [{ subSerieId: 1, subSerieName: "Egen" }, { subSerieId: 2, subSerieName: "Långt bort" }] : [{ subSerieId: 3, subSerieName: "Nära" }, { subSerieId: 4, subSerieName: "Långt bort" }]),
    "serie/helpers/getstandings": q => ({ Teams: q.subSerieId === "1" || q.subSerieId === "3" ? [team(10), team(11)] : [team(90), team(91)] }),
    "helpers/getplayers": q => { if (q.pid) got.push(q.season + ":" + q.subSerieId); return { Players: q.pid ? [] : d.players }; },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  await A.careerLoad(501);
  assert.deepEqual(plain(got.sort()), [`${now - 1}:3`, `${now}:1`], "bara serier med klubbarna 10/11 hämtas");
  assert.deepEqual(plain(A.SC[501].car.doneNear.sort()), [now - 1, now]);
  assert.deepEqual(plain(A.SC[501].car.done), []);
  // hela landet: tidigare säsong söks igen, nu i alla serier
  got.length = 0;
  A.change("car-scope", "all");
  assert.equal(A.S.carScope, "all");
  await A.careerLoad(501);
  assert.deepEqual(plain(got.sort()), [`${now - 1}:3`, `${now - 1}:4`, `${now}:1`, `${now}:2`]);
  assert.match(A.viewScout(A.scoutInfo(501)), /id="car-scope"[\s\S]*hela landet/);
});

test("karriär: registret visas direkt när spelaren öppnas, knappen söker bara saknade säsonger", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow(), yob = now - 14;
  let reg = 0, direct = 0, gk = 0;
  const regRows = [
    { season: now, ssid: 1, tid: 7, team: "Lag", gp: 5, g: 4, a: 1, u: 0, yob, sn: "U14" },
    { season: now - 1, ssid: 77, tid: 7, team: "Annat lag", gp: 20, g: 9, a: 4, u: 6, yob, sn: "U13 lohko 2" },
  ];
  let seasons = [{ season: now, done: 1, at: 5 }, { season: now - 1, done: 1, at: 5 }];
  d.tp = {
    career: () => { reg++; return { rows: regRows, seasons }; },
    "helpers/getlevels": () => { direct++; return []; },
    // målvaktslistan (litet anrop per serie) hämtas i bakgrunden, bara en gång per serie
    "helpers/getgoalkeepers": q => { gk++; return { Players: q.subSerieId === "77" ? [{ PlayerID: 9, LinkID: "12345678" + "501" + "87654321", TeamID: 7, GoalieGames: 20, GoaliePlayedGames: 18, GoalieGoalsAgainst: 40, GoalieSaves: 400 }] : [] }; },
  };
  const A = makeApp(d);
  await A.tpSync(false);
  const x = () => A.scoutInfo(501);
  // första visningen: frågar registret i bakgrunden
  assert.match(A.viewScout(x()), /Hämtar karriären…/);
  await A.careerReg(501);
  assert.equal(reg, 1);
  const c = A.SC[501].car;
  assert.deepEqual(plain(c.rows.map(r => [r.season, r.ssid])), [[now, 1], [now - 1, 77]]);
  assert.equal(c.y, yob);
  assert.equal(gk, 2);
  assert.deepEqual(plain(c.rows.map(r => [r.gq, r.gg])), [[1, 0], [1, 20]]);
  let h = A.viewScout(x());
  assert.match(h, /U13 lohko 2/);
  assert.match(h, /Som målvakt/, "ren målvakt den säsongen (20 av 20 matcher)");
  assert.match(h, /Sök saknade säsonger \(1\)/, "åldern 12 (now-2) saknas");
  assert.match(h, new RegExp("Saknas än: " + (now - 3) + "–" + String(now - 2).slice(2)));
  // samma besök: inget nytt anrop
  await A.careerReg(501);
  assert.equal(reg, 1);
  assert.equal(direct, 0, "inget hämtas från tulospalvelu utan knappen");
  // registret täcker allt: ingen knapp
  seasons = seasons.concat([{ season: now - 2, done: 1, at: 5 }]);
  delete A.REG[501];
  await A.careerReg(501);
  assert.equal(gk, 2, "målvaktssiffrorna behålls när registret läses igen");
  h = A.viewScout(x());
  assert.doesNotMatch(h, /Saknas än:/, "inga säsonger saknas");
  assert.doesNotMatch(h, /data-a="car-load"/);
});

test("karriär: rader ur protokollen från registret har målvaktssiffror, målvaktslistan hämtas inte", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow();
  let gkCalls = 0;
  d.tp = {
    career: () => ({ rows: [{ season: now, ssid: 4378, tid: 7, team: "Annat", gp: 16, g: 0, a: 1, u: 28, gg: 11, gpl: 11, gga: 69, gsv: 367, yob: 0, sn: "U13 Valkoinen", src: "p", gq: 1 }],
      seasons: [{ season: now, done: 1, at: 5 }] }),
    "helpers/getgoalkeepers": () => { gkCalls++; return { Players: [] }; },
    "helpers/getlevels": () => [],
  };
  const A = makeApp(d);
  await A.tpSync(false);
  await A.careerReg(501);
  const r = A.SC[501].car.rows.find(x => x.ssid === 4378);
  assert.deepEqual(plain([r.src, r.gq, r.gg, r.gpl, r.gga, r.gsv]), ["p", 1, 11, 11, 69, 367]);
  A.S.carScope = "all";
  await A.careerLoad(501);
  assert.equal(gkCalls, 0, "målvaktslistan hämtas inte för rader ur protokollen");
  const h = A.viewScout(A.scoutInfo(501));
  assert.match(h, /data-src="p"/, "raden räknad ur protokollen i registret");
  assert.match(h, /Som målvakt/);
});

test("byggd app har samma version som version.json (automatisk uppdatering)", () => {
  const root = path.join(__dirname, "..");
  const v = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8")).v;
  assert.match(v, /^[0-9a-f]{12}$/);
  assert.ok(fs.readFileSync(path.join(root, "index.html"), "utf8").includes(`const APP_V="${v}"`), "index.html och version.json kommer från samma bygge");
  assert.ok(SRC.includes('const APP_V="__BUILD__"'), "appens kod har platshållaren, build.py fyller i versionen");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /version\\.json/, "service workern sparar aldrig version.json");
});

test("osparade ändringar: bara egen data räknas, inte inställningar", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const s = A.cur(), p = byNr(A, 5)[0];
  A.click({ a: "phide", id: p.id });
  A.change("pm-toggle", "");
  assert.equal(A.unsaved(), false, "dölja spelare och +/- av/på är inställningar");
  s.pm = true;
  const m = matchByGid(A, 1001); A.setMid(m.id); A.sync();
  const g1 = s.goals.find(x => x.k === "Goal_1");
  A.openEditor("g", g1.id, true); A.S.ev.ice = [byNr(A, 7)[0].id]; A.saveEvent();
  assert.equal(A.unsaved(), true, "+/- ifyllt för hand kan inte hämtas igen");
});

test("nästa match: tabell, form och tidigare möten, och matchen i siffror", async () => {
  const d = baseData();
  const A = makeApp(d);
  await A.tpSync(false);
  const s = A.cur();
  assert.ok(Array.isArray(s.tpAll) && s.tpAll.length === 2, "seriens spelade matcher sparas i kort form");
  assert.deepEqual(A.teamForm("Borta").map(x => x.r), ["L", "T"]);
  assert.equal(A.meetings("Borta").R.w, 1);
  const g = s.tpNext[0];
  const h = A.previewCard(g, true);
  assert.match(h, /Nästa match|Matchdag/);
  assert.match(h, /Placering/);
  assert.match(h, /class="frm"/);
  assert.match(h, /Mot Borta den här säsongen/);
  assert.match(h, /class="hsc">3<i>–<\/i>2<small>mål totalt/);
  assert.match(h, /Hem: 1 vinst, 1 oavgjorda, 0 förluster/);
});

test("förbered matchen: insikter och statistik mot motståndaren", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const g = A.cur().tpNext[0];
  assert.match(A.previewCard(g, true), /data-a="up-open"[^>]*>Förbered matchen/);
  const h = A.previewCard(g, false, true);
  assert.match(h, /Inför matchen/);
  assert.match(h, /Hittills mot Borta: 1 vinst, 1 oavgjorda, 0 förluster\. Mål Hem 3, Borta 2\./);
  assert.match(h, /Mot Borta i år/);
  A.setLang("fi");
  assert.match(A.previewCard(g, false, true), /Ennen ottelua/);
});

test("Leijonat TV: Android får en intent-länk till appen med webbadressen som reserv", async () => {
  const A = makeApp(baseData(), { ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7)" });
  await A.tpSync(false);
  const m = matchByGid(A, 1001);
  m.ltv = { at: Date.now(), v: 2, id: "b1", t: { g200: 300 } };
  A.setMid(m.id);
  const html = A.viewMatch(m);
  assert.match(html, /href="intent:\/\/www\.leijonat\.tv\/sv\/game\/b1#Intent;scheme=https;package=com\.livearena\.fiha\.play;S\.browser_fallback_url=https%3A%2F%2Fwww\.leijonat\.tv%2Fsv%2Fgame%2Fb1;end">Se på Leijonat TV/);
  assert.doesNotMatch(html, /intent:[^"]*" target=/, "intent-länkar öppnas inte i en ny flik");
});

test("utvisningsorsaker: förbundets svenska namn, finska från protokollet", () => {
  const A = makeApp(baseData());
  const r = (en, fi) => ({ en, fi });
  assert.equal(A.penReason(r("Hooking", "Koukkaaminen")), "Hakning");
  assert.equal(A.penReason(r("Tripping", "Kampitus")), "Slag på skridsko");
  assert.equal(A.penReason(r("Interference on Skater", "Estäminen")), "Hindra spelare");
  assert.equal(A.penReason(r("Cross-Checking", "Poikittainen maila")), "Tackling med klubban");
  assert.equal(A.penReason(r("Illegal Hit", "Sääntöjen vastainen taklaus")), "Illegal Hit", "regelbokens namn när listan saknar ett svenskt");
  assert.equal(A.penReason(r("PS Cause: Hooking", "RL Syy: Koukkaaminen")), "Straffslag, orsak: hakning");
  A.setLang("fi");
  assert.equal(A.penReason(r("Hooking", "Koukkaaminen")), "Koukkaaminen");
});

/* ---------- avancerad analys ---------- */
const penX = (team, t, jersey, min, en, fi = "", period = 1) => ({ Type: "Penalty", TeamId: team, Period: period, GameTime: t, Jersey: jersey, Name: "", PenaltyMinutesNumber: min, PenaltyReasonsEN: en, PenaltyReasonsFI: fi });
function advData() {
  const d = baseData();
  d.reports[1001] = [
    penX(OPP, 50, 9, 2, "Tripping", "Kampitus"),
    goal("Goal_1", TID, 1, 100, 1, 0, 5, { FirstAssistJersey: 11, GoalType: "YV" }),
    penX(TID, 300, 11, 2, "Hooking", "Koukkaaminen"),
    penX(TID, 1100, 7, 2, "", "Kiinnipitäminen"),          // bara finsk orsak, sista 2 min av period 1 (20 min)
    penX(TID, 1100, 7, 10, "Misconduct", "Käytösrangaistus"), // personligt straff, räknas för sig
    goal("Goal_2", OPP, 2, 1500, 1, 1, 33),
    penX(OPP, 1600, 9, 2, "Roughing", "Väkivaltaisuus", 2),   // 1–1, oavgjort
    goal("Goal_3", TID, 3, 2500, 2, 1, 7),
    penX(TID, 2600, 5, 2, "Too Many Players", "Liian monta pelaajaa jäällä", 3), // vi leder 2–1
  ];
  d.ps = { 1001: { PlayedPeriods: 3, PeriodGoals: [{ Goals: "1-0" }, { Goals: "0-1" }, { Goals: "1-0" }, { Goals: "2-1" }], PeriodSaves: [{ Saves: "5-4" }, { Saves: "6-5" }, { Saves: "9-6" }, { Saves: "20-15" }], PeriodPPMins: [{ PPMins: "01:00-02:00" }, { PPMins: "02:00-00:00" }, { PPMins: "00:00-02:00" }, { PPMins: "03:00-04:00" }] } };
  d.gk = { 1001: [{ TeamName: "Hem", TeamGoalkeepers: [{ GkJersey: 90, GkSaves: [{ Period: 0, Saves: 20 }] }] }] };
  d.reports[1001].unshift({ Type: "GK_start", TeamId: TID, Period: 1, GameTime: 0, GoalkeeperJersey: 90 });
  d.games[0].GameEffTime = 3600;
  return d;
}

test("avancerad analys: utvisningstyper (engelska, finska, straffslag, okänd)", () => {
  const A = makeApp(baseData());
  assert.equal(A.penCat({ en: "Tripping" }), "st");
  assert.equal(A.penCat({ en: "PS Cause: Hooking" }), "st", "straffslagets orsak");
  assert.equal(A.penCat({ en: "Interference on Skater" }), "ho");
  assert.equal(A.penCat({ en: "Checking to the Head or Neck" }), "bo");
  assert.equal(A.penCat({ en: "Unsportsmanlike conduct" }), "co");
  assert.equal(A.penCat({ en: "Too Many Players" }), "te");
  assert.equal(A.penCat({ en: "", fi: "Kiinnipitäminen" }), "ho", "finsk orsak när engelska saknas");
  assert.equal(A.penCat({ en: "Something new" }), "ot");
  assert.deepEqual([...A.ppSecs("03:00-00:31")], [180, 31]);
  assert.equal(A.ppSecs("–"), null);
});

test("avancerad analys: powerplay-tid och utvisningar per typ och läge", async () => {
  const A = makeApp(advData());
  await A.tpSync(false);
  const s = A.cur(), m = matchByGid(A, 1001);
  assert.deepEqual([...m.sheet.ps.ppm], ["01:00-02:00", "02:00-00:00", "00:00-02:00", "03:00-04:00"], "PeriodPPMins sparas");
  assert.deepEqual([...s.pens.filter(x => x.mid === m.id).map(x => x.c)], ["st", "ho", "co", "te"], "typ sparas på egna utvisningar");
  const R = A.advTeam([m]);
  assert.equal(R.pp.gp, 1); assert.equal(R.pp.sec, 180); assert.equal(R.pp.secA, 240, "hemmalag: första talet är vårt");
  assert.equal(R.pp.g, 1, "YV-målet");
  assert.deepEqual([...R.pen.n], [3, 2], "2–5 min: våra 3, deras 2");
  assert.deepEqual([...R.pen.big], [1, 0], "10 min räknas för sig");
  assert.deepEqual([...R.pen.cats.st], [1, 1]); assert.deepEqual([...R.pen.cats.ho], [1, 0]); assert.deepEqual([...R.pen.cats.bo], [0, 1]); assert.deepEqual([...R.pen.cats.te], [1, 0]);
  assert.deepEqual([...R.pen.last2], [1, 0], "utvisningen 18:20 i period 1 (20-minutersperioder)");
  assert.deepEqual([...R.pen.state.lead], [3, 0], "alla våra tre i ledning (1–0, 1–0, 2–1)");
  assert.deepEqual([...R.pen.state.tie], [0, 2], "deras två vid 0–0 och 1–1");
});

test("avancerad analys: av som standard, länken slår på, korten syns i Laget, matchvyn och spelarsidan", async () => {
  const A = makeApp(advData());
  await A.tpSync(false);
  A.S.view = "team";
  let html = A.viewTeam();
  assert.equal(A.S.adv, false);
  assert.ok(html.includes('data-a="adv-on"') && html.includes("Avancerad analys"), "länken när det är avstängt");
  assert.ok(!html.includes("Utvisningar per typ"));
  A.click({ a: "adv-on" });
  assert.equal(A.S.adv, true); assert.equal(A.store.get("lp_adv"), "true");
  html = A.viewTeam();
  assert.ok(html.includes("Powerplay och boxplay i tid") && html.includes("3:00") && html.includes("Utvisningar per typ") && html.includes("När utvisningarna kommer"));
  assert.ok(!html.includes('data-a="adv-on"'));
  const m = matchByGid(A, 1001);
  A.setMid(m.id); A.S.mtab = "st";
  assert.ok(A.viewMatch(m).includes("Tid i powerplay"));
  const p = byNr(A, 7)[0];
  assert.ok(A.viewPlayer(p).includes("Utvisningar per typ"));
  A.S.adv = false;
  assert.ok(!A.viewMatch(m).includes("Tid i powerplay"), "matchvyn utan avancerad analys");
  assert.ok(A.viewPlayer(p).includes('data-a="adv-on"'));
});

function stateData() {
  const d = baseData();
  d.games.splice(2, 0, game(1004, "24.10.2026", { HomeGoals: 3, AwayGoals: 2 }));
  d.reports[1004] = [goal("Goal_7", OPP, 1, 100, 0, 1, 9), goal("Goal_8", OPP, 1, 200, 0, 2, 9),
    goal("Goal_9", TID, 1, 300, 1, 2, 5, { FirstAssistJersey: 11 }), goal("Goal_10", TID, 1, 350, 2, 2, 5, { FirstAssistJersey: 11 }),
    goal("Goal_11", TID, 3, 2000, 3, 2, 11, { FirstAssistJersey: 5, SecondAssistJersey: 7 })];
  d.rosters[1004] = ROSTER;
  return d;
}
test("avancerad analys: matchsituationer (första målet, efter två perioder, läge, svar, vändning)", async () => {
  const A = makeApp(stateData());
  await A.tpSync(false);
  const G = A.gameStates(A.fMatches());
  assert.equal(G.gp, 3);
  assert.deepEqual(plain(G.first.us), { w: 1, t: 1, l: 0 });
  assert.deepEqual(plain(G.first.them), { w: 1, t: 0, l: 0 }, "vändningen mot 0–2");
  assert.deepEqual(plain(G.after2.tie), { w: 2, t: 0, l: 0 }, "1001 (1–1) och 1004 (2–2)");
  assert.deepEqual(plain(G.after2.lead), { w: 0, t: 1, l: 0 }, "1002 ledde 1–0, slutade 1–1");
  assert.deepEqual([...G.goals.tie], [4, 1], "missat straffslag räknas inte");
  assert.deepEqual([...G.goals.lead], [0, 2]);
  assert.deepEqual([...G.goals.trail], [2, 1], "1–2 och 2–2 i underläge, deras 0–2");
  assert.equal(G.resp.gf, 1, "1–2 kom 100 s efter 0–2");
  assert.equal(G.resp.ga, 0);
  assert.deepEqual(plain(G.back), { w: 1, t: 0, l: 0 });
  assert.deepEqual(plain(G.blown), { w: 0, t: 0, l: 0 });
  assert.deepEqual([...G.last2], [0, 1], "1–1 i 1002 kom 43:20 (15-minutersperioder)");
});
test("avancerad analys: poängkombinationer och par på isen (bara med 60 % ifyllt)", async () => {
  const A = makeApp(stateData());
  await A.tpSync(false);
  const s = A.cur(), id = nr => byNr(A, nr)[0].id;
  const top = A.pointPairs(A.fMatches())[0];
  assert.deepEqual([...top.ids].sort(), [id(5), id(11)].sort()); assert.equal(top.n, 4);
  s.pm = true;
  assert.equal(A.icePairs(A.fMatches()).tot, 10);
  let html = A.pairsCards(A.fMatches()).join("");
  assert.ok(html.includes("Vanligaste kombinationerna"));
  assert.ok(html.includes("minst 60 %") && html.includes("nu 0 %"), "förklaring i stället för siffror");
  s.goals.forEach(g => { g.ice = [id(5), id(11)]; });
  s.ga.forEach(g => { g.ice = [id(5), id(7)]; });
  const I = A.icePairs(A.fMatches());
  assert.equal(I.cover, 1);
  const p511 = I.list.find(x => x.ids.includes(id(5)) && x.ids.includes(id(11))), p57 = I.list.find(x => x.ids.includes(id(5)) && x.ids.includes(id(7)));
  assert.equal(p511.f, 6); assert.equal(p511.a, 0); assert.equal(p57.f, 0); assert.equal(p57.a, 4);
  html = A.pairsCards(A.fMatches()).join("");
  assert.ok(html.includes("Par på isen") && html.includes("+6") && html.includes("-4"));
  A.S.adv = true;
  assert.ok(A.viewPlayer(byNr(A, 11)[0]).includes("Gör poäng tillsammans med"));
});

test("avancerad analys: position (forward/back) ur laguppställningen, bara när den är säker", async () => {
  const d = baseData();
  // tre matcher: #5 forward i alla, #11 back i alla, #7 forward två gånger och back en gång (spelar båda)
  d.games.splice(2, 0, game(1004, "24.10.2026", { HomeGoals: 0, AwayGoals: 0 }));
  d.reports[1004] = [];
  const R = (nr5, nr11, nr7) => [{ ...ROSTER[0], RoleAbbrv: nr5 }, { ...ROSTER[1], RoleAbbrv: nr11 }, ROSTER[2], { ...ROSTER[3], RoleAbbrv: nr7 }];
  d.rosters = { 1001: R("KH", "VP", "VL"), 1002: R("OL", "7. P", "OL"), 1004: R("13. H", "OP", "VP") };
  const A = makeApp(d);
  assert.equal(A.roleFD("KH"), "F"); assert.equal(A.roleFD("7. P"), "D"); assert.equal(A.roleFD("13. H"), "F");
  assert.equal(A.roleFD("KP"), null, "KP säger inget om positionen"); assert.equal(A.roleFD("MV"), null);
  await A.tpSync(false);
  const p = nr => byNr(A, nr)[0];
  assert.equal(A.playerFD(p(5)), "F"); assert.equal(A.playerFD(p(11)), "D");
  assert.equal(A.playerFD(p(7)), "FD", "2 av 3 är under 80 %");
  assert.equal(A.playerFD(p(90)), null, "målvakten får ingen position");
  assert.equal(A.hasFD(), false, "bara med avancerad analys");
  A.S.adv = true;
  assert.equal(A.hasFD(), true);
  A.S.fpos = "D";
  const ids = A.leaderboard().map(r => r.p.nr);
  assert.ok(ids.includes(11) && ids.includes(7) && !ids.includes(5), "backar + de som spelar båda");
  assert.ok(A.filterLabel().includes("Backar"));
  A.S.pid = p(5).id;
  assert.ok(A.viewPlayer(p(5)).includes("Forward"));
  // en match till med bara KP: #7 har fortfarande 3 matcher med position
  A.S.fpos = ""; A.S.adv = false;
  assert.ok(!A.viewPlayer(p(5)).includes("Forward"), "utan avancerad analys: Utespelare som förut");
});
test("avancerad analys: positionsval i Hela serien ur seriens spelarlista", async () => {
  const d = baseData();
  d.sub = { playerStatistics: true, showStandings: false, winPoints: 2, serieId: 9 };
  d.players = [
    { PlayerID: 1, FirstName: "Testi", LastName: "ALFA", TeamAbbrv: "Hem", TeamID: TID, PlayerGames: 2, PlayerGoals: 1, PlayerAssists: 0, RoleAbbrv: "H" },
    { PlayerID: 2, FirstName: "Testi", LastName: "BETA", TeamAbbrv: "Hem", TeamID: TID, PlayerGames: 2, PlayerGoals: 1, PlayerAssists: 1, RoleAbbrv: "P" },
    { PlayerID: 50, FirstName: "Testi", LastName: "EPSILON", TeamAbbrv: "Borta", TeamID: OPP, PlayerGames: 2, PlayerGoals: 3, PlayerAssists: 0, RoleAbbrv: "H" },
  ];
  const A = makeApp(d);
  await A.tpSync(false);
  A.S.view = "serie";
  assert.ok(!A.viewSeries().includes('id="sf-pos"'));
  A.S.adv = true;
  assert.ok(A.viewSeries().includes('id="sf-pos"'));
  A.S.sfpos = "D";
  const html = A.viewSeries();
  assert.ok(/beta/i.test(html), "backen"); assert.ok(!/alfa/i.test(html) && !/epsilon/i.test(html), "inga forwards"); assert.ok(html.includes("Backar"), "rubriken");
  assert.ok(/<div class="rk r1">1<\/div><div class="nm"><span>Testi Beta/i.test(html), "placeringen räknas bland backarna");
});

test("karriär: nivåns hela lista i varje delserie (direktsökning) räknas en gång", () => {
  const A = makeApp(baseData());
  const r = (ssid, sn, lv, gp, g, a, o = {}) => ({ season: 2026, ssid, sn, lv, t: "L", tid: 7, gp, g, a, u: 2, ...o });
  const rows = [r(1, "U14 B, lohko 1a", "U14 Valkoinen", 25, 6, 4), r(2, "U14 B, lohko 1b", "U14 Valkoinen", 25, 6, 4), r(3, "U14 B, lohko 2", "U14 Valkoinen", 25, 6, 4),
    r(4, "U14 B mitalipelit", "U14 Valkoinen", 5, 2, 1), r(5, "U15 C, lohko 1", "U15 Keltainen", 3, 1, 0),
    // två delserier med samma siffror är inte nog (kan vara en slump)
    r(6, "U16 lohko 1", "U16 Suomi-sarja", 2, 0, 0, { season: 2025 }), r(7, "U16 jatkosarja", "U16 Suomi-sarja", 2, 0, 0, { season: 2025 })];
  const out = A.careerTotals(rows).map(x => [x.ssid, x.sn, x.gp]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(plain(out), [[1, "U14 Valkoinen", 25], [5, "U15 C, lohko 1", 3], [6, "U16 lohko 1", 2], [7, "U16 jatkosarja", 2]]);
  assert.equal(A.careerTotals([r(5, "x", "", 3, 1, 0)]).length, 1, "rader utan nivå (äldre sparade) lämnas orörda");
});

test("jämnåriga och genombrott: bara med avancerad analys, namnen hämtas när listan visas", async () => {
  const d = statsData();
  const A0 = makeApp(d), now = A0.tpSeasonNow();
  const pct = [{ season: now, lv: "U14 Valkoinen", yob: 2012, pos: "F", gp: 20, g: 15, a: 10, ck: "pos", n: 180, p: 91, pg: 88, pa: 79 },
    { season: now - 1, lv: "U13 AA", yob: 2012, pos: "", gp: 18, g: 5, a: 5, ck: "yob", n: 420, p: 55 }];
  const brk = [[501, "U13 Valkoinen", 2014, "", 1, OPP, "Borta", 10, 9, 7, 92, 40, "U12 AA", 5, 0],
    [777, "U13 Valkoinen", 2014, "", 4378, 7, "Prot", 9, 6, 6, 85, 30, "U12 AA", 0, 1],
    [888, "U16 SM-sarja", 2011, "D", 55, 8, "SM", 20, 3, 12, 80, 20, "U16 Mestis", -10, 0]];
  const gp = [];
  d.tp = {
    career: () => ({ rows: [{ season: now, ssid: 1, tid: OPP, team: "Borta", gp: 2, g: 4, a: 2, u: 2, yob: 2012, sn: "U13 lohko 2" }], seasons: [{ season: now, done: 1, at: 5 }], pct, q: 2 }),
    "helpers/getgoalkeepers": () => ({ Players: [] }),
    breakouts: q => ({ season: Number(q.season), at: 1, list: Number(q.season) === now ? brk : [] }),
    "helpers/getplayers": q => { if (q.pid) { gp.push(q.pid); return { Players: d.players.filter(p => String(p.PlayerID) === q.pid) }; } return { Players: d.players }; },
    "helpers/getteamserieroster": q => ({ Players: q.teamid === "7" ? [{ PlayerID: 777, FirstName: "testi", LastName: "PROTO", JerseyNr: 3 }] : [] }),
  };
  const A = makeApp(d);
  await A.tpSync(false);
  A.cur().serie = "U13 Valkoinen, lohko 3b";
  await A.careerReg(501);
  const x = () => A.scoutInfo(501);
  assert.doesNotMatch(A.viewScout(x()), /Jämfört med jämnåriga/, "av som standard");
  assert.doesNotMatch(A.viewPlayers(), /Genombrott/);
  A.S.adv = true;
  let h = A.viewScout(x());
  assert.match(h, /Jämfört med jämnåriga/);
  assert.match(h, /födda 2012, forwards · 180 spelare/);
  assert.match(h, /<b>91<\/b> <small class="up">▲ 36<\/small><br><small class="mu nw">\d,\d\d<\/small>/, "percentil, ändring mot förra säsongen och snittet per match");
  assert.match(h, /2:a kvartalet \(apr–jun\)/);
  assert.match(h, /<td><b>88<\/b><br><small class="mu nw">[\d,]+<\/small><\/td><td><b>79<\/b>/, "percentil för mål och assist per match");
  assert.match(h, /Percentil · per match/);
  assert.doesNotMatch(h, /2012-0\d-/, "inget födelsedatum");
  // Genombrott: nivån som det egna laget spelar på väljs först
  await A.brkLoad(now);
  h = A.viewPlayers();
  assert.match(h, /Genombrott/);
  assert.match(h, /<option value="U13 Valkoinen" selected>/);
  assert.match(h, /40 → 92/);
  assert.doesNotMatch(h, /80 → /, "andra nivåer visas inte");
  await A.brkNames(now, brk.slice(0, 2));
  assert.deepEqual(gp, ["501"], "serielistan per spelare (Workern filtrerar)");
  assert.equal(A.BRKN.get(501), "Testi Muu"); assert.equal(A.BRKN.get(777), "Testi Proto", "truppen för serier utan statistik");
  h = A.viewPlayers();
  assert.match(h, /data-a="fp-open" data-id="777"/);
  assert.match(A.viewScout(A.scoutInfo(777)), /Testi Proto/, "scoutsidan öppnas för en spelare från listan");
  A.S.adv = false;
  A.S.lang = "fi"; A.setLang("fi"); A.S.adv = true;
  assert.match(A.viewPlayers(), /Läpimurrot/);
  assert.match(A.viewScout(x()), /Verrattuna ikätovereihin/);
});

test("byta lag: det gamla lagets spelare och matcher försvinner, egen data blir kvar som eget lag", async () => {
  const OTHER = 300, OSQ = [P(31, "Testi", "UUSI", 3), P(32, "Testi", "TOINEN", 4)];
  const mk = () => {
    const d = baseData();
    d.games = d.games.concat([game(2001, "12.10.2026", { HomeTeam: OTHER, HomeTeamAbbrv: "Ny", AwayTeam: 400, AwayTeamAbbrv: "X", HomeGoals: 1 })]);
    d.reports[2001] = [goal("Goal_9", OTHER, 1, 100, 1, 0, 3)];
    d.rosters[2001] = OSQ;
    d.tp = { "helpers/getteamserieroster": q => ({ Players: q.teamid === String(OTHER) ? OSQ : ROSTER }) };
    return d;
  };
  const sw = async A => {
    A.S.link = { mode: "link", season: 2027, ssid: "1", serieId: 9, subName: "U13 Ny serie", tid: String(OTHER), teams: [{ TeamID: OTHER, TeamAbbrv: "Ny" }], levels: [], districts: [], subs: [] };
    await A.linkSave();
  };
  // Utan egen data: laget töms och hämtas på nytt
  let A = makeApp(mk());
  await A.tpSync(false);
  assert.ok(A.getPlayers().some(p => p.tpid === 1));
  await sw(A);
  assert.equal(A.D.seasons.length, 1);
  const s = A.cur();
  assert.deepEqual(plain(s.players.map(p => p.tpid).sort()), [31, 32], "bara det nya lagets spelare");
  assert.deepEqual(plain(s.matches.map(m => m.gid)), [2001], "bara det nya lagets matcher");
  assert.deepEqual(plain([s.lag, s.serie, s.tp.tid]), ["Ny", "U13 Ny serie", OTHER]);
  assert.equal(A.computeStats().find(r => r.p.tpid === 31).g, 1, "statistiken räknas för det nya laget");
  assert.equal(A.computeStats().length, 2);
  // Med egen data (en egen träningsmatch): det gamla laget blir kvar orört, det nya läggs till
  A = makeApp(mk());
  await A.tpSync(false);
  const old = A.cur();
  old.matches.push({ id: "own1", date: "2026-10-20", opp: "Träning", type: "tr", players: [old.players[0].id], ts: 1 });
  const nOld = old.matches.length, oldPlayers = old.players.length;
  await sw(A);
  assert.equal(A.D.seasons.length, 2);
  assert.equal(A.D.seasons[0].matches.length, nOld, "det gamla laget är orört");
  assert.equal(A.D.seasons[0].players.length, oldPlayers);
  assert.equal(A.cur().id, A.D.seasons[1].id, "det nya laget är valt");
  assert.deepEqual(plain(A.cur().players.map(p => p.tpid).sort()), [31, 32]);
  // Samma lag, annan serie: spelarna och matcherna finns kvar
  A = makeApp(mk());
  await A.tpSync(false);
  const n = A.getPlayers().length;
  A.S.link = { mode: "link", season: 2027, ssid: "2", serieId: 9, subName: "Jatkosarja", tid: String(TID), teams: [{ TeamID: TID, TeamAbbrv: "Hem" }], levels: [], districts: [], subs: [] };
  await A.linkSave();
  assert.equal(A.getPlayers().length, n);
  assert.equal(A.cur().serie, "Jatkosarja");
});

test("förklaringar: (i) och understrukna rader öppnar en förklaring för varje mått, inte på delade bilder", async () => {
  const A = makeApp(advData());
  await A.tpSync(false);
  A.S.adv = true;
  const html = [...A.advTeamCards(A.fMatches()), A.gameStateCard(A.fMatches())].join("");
  const refs = [...html.matchAll(/data-a="info" data-k="(\w+)"(?: data-m="(\w+)")?/g)].map(x => [x[1], x[2]]);
  assert.ok(refs.some(r => r[0] === "ppt" && !r[1]), "(i) i rubriken");
  assert.ok(refs.some(r => r[0] === "gs" && r[1] === "resp"), "raderna går att trycka på");
  for (const lang of ["sv", "fi"]) {
    A.setLang(lang);
    for (const [k, m] of refs) {
      const I = A.INFO[k]();
      assert.ok(I && I.t, `förklaring finns för ${k}`);
      if (m) assert.ok(I.items.some(x => x.m === m), `förklaring finns för ${k}/${m}`);
    }
    for (const k of Object.keys(A.INFO)) for (const x of A.INFO[k]().items) {
      assert.ok(x.n && x.what, `${k}/${x.m} har namn och beskrivning`);
      // Texterna är för användare utan förkunskaper: inga interna begrepp från utvecklingen
      assert.doesNotMatch([x.what, x.src, x.how, x.use].join(" "), /registr|rekister|Worker|endpoint|cache|percentilsteg|kohort/i, `${k}/${x.m}`);
    }
    A.S.info = { k: "all" };
    const all = A.infoSheet();
    for (const k of A.INFO_ALL) assert.ok(all.includes(A.INFO[k]().t.replace(/&/g, "&amp;")) || all.includes(A.INFO[k]().t), `översikten har ${k}`);
  }
  A.setLang("sv");
  A.infoShow("gs", "resp");
  assert.match(A.infoSheet(), /class="ii hl" id="ii-gs-resp"/, "raden man tryckte på är markerad");
  A.S.shot = true;
  const shot = [...A.advTeamCards(A.fMatches()), A.gameStateCard(A.fMatches())].join("");
  assert.doesNotMatch(shot, /data-a="info"/, "inga knappar på skärmbilden");
  assert.ok(shot.includes("Svarsmål inom 2 min"), "texten finns kvar");
});

test("finska: lagnamn i sammansättning (APV-otteluissa, S-Kiekko Valkoinen -otteluissa)", () => {
  const A = makeApp(baseData());
  assert.equal(A.fiOtt("APV", "otteluissa"), "APV-otteluissa");
  assert.equal(A.fiOtt("S-Kiekko Valkoinen", "ottelut"), "S-Kiekko Valkoinen -ottelut");
});

test("utvisningar per typ: tryck på en typ visar orsakerna", async () => {
  const A = makeApp(advData());
  await A.tpSync(false);
  A.S.adv = true; A.S.view = "team";
  const s = A.cur(), m = matchByGid(A, 1001);
  assert.deepEqual(plain(s.pens.filter(x => x.mid === m.id)[0].r), { en: "Hooking", fi: "Koukkaaminen" }, "orsaken sparas");
  let html = A.viewTeam();
  assert.ok(html.includes('data-a="pen-x"') && html.includes('aria-expanded="false"'));
  assert.ok(!html.includes('class="psub"'));
  A.click({ a: "pen-x", k: "t:st" });
  html = A.viewTeam();
  assert.ok(html.includes('class="psub"') && html.includes("Slag på skridsko") && html.includes("Hakning"), "orsakerna under Klubba");
  A.click({ a: "pen-x", k: "t:st" });
  assert.ok(!A.viewTeam().includes('class="psub"'), "stängs igen");
  // äldre data utan r: orsaken hittas i protokollet
  s.pens.forEach(x => delete x.r);
  const mp = A.penRsnMap(s, s.pens);
  assert.equal(mp.size, 4, "alla fyra egna utvisningar hittas i protokollet");
  A.click({ a: "pen-x", k: "t:st" });
  assert.ok(A.viewTeam().includes("Hakning"), "fungerar utan sparad orsak");
  A.S.shot = true;
  assert.ok(!A.viewTeam().includes('data-a="pen-x"'), "ingen knapp på skärmbilden");
  A.S.shot = false;
});

test("välj matcher: borträknade matcher bara under besöket och syns i rubriken", async () => {
  const A = makeApp(baseData());
  await A.tpSync(false);
  const all = A.fMatches().length;
  assert.ok(all >= 2);
  assert.equal(A.exclCount(), 0);
  assert.ok(A.exclBtn().includes('data-a="excl-open"'));
  A.click({ a: "excl-open" });
  assert.equal(A.S.exclOpen, true);
  const m = matchByGid(A, 1001);
  let sh = A.exclSheet();
  assert.ok(sh.includes("Matcher i statistiken") && sh.includes('data-a="excl-t"') && !sh.includes('data-a="excl-all"'));
  A.click({ a: "excl-t", id: m.id });
  assert.equal(A.fMatches().length, all - 1);
  assert.ok(!A.fMatches().some(x => x.id === m.id));
  assert.ok(A.filterLabel().includes("1 match borträknad"));
  assert.ok(A.exclSheet().includes('data-a="excl-all"') && A.exclSheet().includes('class="gm off"'));
  assert.ok(A.exclBtn().includes(`${all - 1} av ${all}`));
  assert.ok(![...A.store.entries()].some(([k, v]) => /excl/.test(k + v)), "valet sparas inte");
  const B = makeApp(baseData(), { storage: Object.fromEntries(A.store) });
  assert.equal(B.fMatches().length, all, "nästa gång appen öppnas räknas alla matcher");
  assert.equal(B.exclCount(), 0);
  A.click({ a: "excl-all" });
  assert.equal(A.fMatches().length, all);
  assert.ok(!A.filterLabel().includes("borträknad"));
  A.click({ a: "excl-x" });
  assert.equal(A.S.exclOpen, false);
});
