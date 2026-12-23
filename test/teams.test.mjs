// Lagregistret: lagen ur seriernas matcher, nattjobbet, Workerns svar och sökningen i appen. Föreningarna är påhittade.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import worker from "../proxy/worker.js";
import { localD1 } from "../scripts/d1-local.mjs";
import { crawl } from "../scripts/crawl.mjs";
import { teamsOf, rinkTown, otherLevel } from "../scripts/teams.mjs";
const SRC = createRequire(import.meta.url)("../scripts/app-source.js")();

const J = x => JSON.parse(JSON.stringify(x));
const G = (h, a, rink, ss = 1) => ({ SubSerieID: ss, HomeTeam: h[0], HomeTeamAbbrv: h[1], HomeAssociation: h[2], AwayTeam: a[0], AwayTeamAbbrv: a[1], AwayAssociation: a[2], RinkName: rink, GameStatus: 0 });
const A = [1, "S-Testi Röd", "S-TESTI JUNIORIT RY"], B = [2, "TIF", "TESTÅS IDROTTSFÖRENING RF"], C = [3, "Prov", "PROVBY HOCKEY RY"];

test("orten ur hallens namn, och lagets ort = hallen med flest hemmamatcher", () => {
  assert.deepEqual(["Seinäjoki 2", "Vaasa hh 2", "JKL hh2", "Matinkylä III", "Hakio S", "Porvoo", "", null].map(rinkTown), ["Seinäjoki", "Vaasa", "JKL", "Matinkylä", "Hakio", "Porvoo", "", ""]);
  assert.deepEqual(teamsOf([G(A, B, "Seinäjoki 2"), G(A, B, "Seinäjoki 3"), G(A, B, "Kurikka"), G(B, A, "Närpiö"), G([0, "", ""], C, "Turku")]),
    [[1, "S-Testi Röd", "S-TESTI JUNIORIT RY", "Seinäjoki"], [2, "TIF", "TESTÅS IDROTTSFÖRENING RF", "Närpiö"], [3, "Prov", "PROVBY HOCKEY RY", ""]]);
  assert.deepEqual(["U10 Leijonaliiga", "II-divisioona", "Harjoitusottelut, U15", "National Team U18", "Pohjola-leiri"].map(otherLevel), [true, true, false, false, false]);
});

test("nattligt jobb: alla lag sparas, bara ändrade serier skrivs, och övriga nivåer gås igenom en gång i veckan", async () => {
  const env = { DB: localD1(), INGEST_KEY: "k" }, calls = [], logs = [];
  const L = { 1: "U13 Test", 2: "U9 Leijonaliiga", 3: "Harjoitusottelut, U13" };
  const games = { 11: [G(A, B, "Seinäjoki", 11), G(B, C, "Närpiö", 99)], 12: [G(B, C, "Närpiö", 12)], 13: [G(A, C, "Turku", 13)] };
  const f = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(1), q = u.searchParams, R = b => new Response(JSON.stringify(b));
    if (["ingest", "crawl-state", "norms", "pline-totals", "match-fill", "match-state", "matches", "teams"].includes(p)) return worker.fetch(new Request("https://w.test/" + p + u.search, init), env, {});
    calls.push(p + (q.get("subSerieId") ? ":" + q.get("subSerieId") : ""));
    if (p === "helpers/getlevels") return R(Object.entries(L).map(([LevelID, LevelName]) => ({ LevelID: +LevelID, LevelName })));
    if (p === "helpers/getdistricts") return R([{ DistrictID: 9 }]);
    if (p === "serie/helpers/getsubseries") return R([{ subSerieId: 10 + +q.get("levelid"), subSerieName: "lohko " + q.get("levelid") }]);
    if (p === "helpers/getgames") return R([{ Games: games[q.get("subSerieId")] }]);
    return R({ Players: [] });
  };
  const run = () => crawl({ fetch: f, sleep: async () => {}, gap: 0, season: 2027, seasons: 1, full: 0, key: "k", once: false, busy: () => true, log: m => logs.push(m) });
  const list = async () => { const r = await worker.fetch(new Request("https://w.test/teams?season=2027"), env, {}); return r.json(); };
  await run();
  const d = await list();
  assert.deepEqual(d.series, [[11, "U13 Test", "lohko 1", [[1, A[1], A[2], "Seinäjoki"], [2, B[1], B[2], ""]]], [12, "U9 Leijonaliiga", "lohko 2", [[2, B[1], B[2], "Närpiö"], [3, C[1], C[2], ""]]]],
    "bara seriens egna matcher, inga träningsserier");
  assert.ok(d.at > 0); assert.ok(logs.some(m => /Lagregistret 2027: 2 serier, 2 sparade$/.test(m)), logs.join("\n"));
  logs.length = calls.length = 0; games[11].push(G(C, A, "Turku", 11)); await run();
  assert.ok(logs.some(m => /Lagregistret 2027: 1 serier, 1 sparade$/.test(m)), logs.join("\n"));
  assert.ok(!calls.includes("helpers/getgames:12"), "U9 hämtas inte igen samma vecka");
  assert.equal((await list()).series[0][3].length, 3);
  assert.ok(!logs.join().includes("TESTÅS") && !logs.join().includes("Prov"));
  // Utan nyckel går det inte att skriva, utan databas finns ingen lista
  assert.equal((await worker.fetch(new Request("https://w.test/match-fill", { method: "POST", body: JSON.stringify({ season: 2027, teams: { ssid: 5, t: [] } }) }), env, {})).status, 403);
  assert.equal((await worker.fetch(new Request("https://w.test/teams?season=2027"), {}, {})).status, 404);
});

/* Appen med ett lagregister */
function app(series) {
  const store = new Map(), calls = [], el = { innerHTML: "", contains: () => false }, ctx = { console, URL, URLSearchParams, Blob, setTimeout: () => 0, clearTimeout() {}, navigator: { language: "sv" }, location: { protocol: "https:", hostname: "x", origin: "https://x" },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, window: { scrollY: 0, scrollTo() {} },
    document: { querySelector: () => el, addEventListener() {}, activeElement: null, body: { classList: { toggle() {} } }, documentElement: {}, getElementById: () => null },
    fetch: async u => { const p = new URL(u); calls.push(p.pathname + p.search); const b = /\/teams$/.test(p.pathname) ? series && { at: 1, series } : /getlevels/.test(p.pathname) ? [{ LevelID: 1, LevelName: "U13 Test" }] : null; return { ok: !!b, status: b ? 200 : 404, json: async () => b, text: async () => JSON.stringify(b) }; } };
  vm.createContext(ctx); vm.runInContext(SRC + ";globalThis.API={S,cur,openLink,linkCard,lagFind,lagHits,lagPick,teamIndex,TEAMS,get D(){return D},setLang:v=>{LANG=v}};", ctx);
  ctx.API.calls = calls; return ctx.API;
}
const wait = () => new Promise(r => setTimeout(r, 20));
const SER = [
  [21, "U13 Valkoinen", "U13 Valkoinen, lohko 3b", [[1, "S-Testi Valkoinen", "S-TESTI JUNIORIT RY", "Seinäjoki"], [2, "TIF", "TESTÅS IDROTTSFÖRENING RF", "Närpiö"], [3, "Salon Testi", "SALON TESTI RY", "Salo"]]],
  [22, "U12 sarja", "U12 lohko 3", [[4, "S-Testi röd", "S-TESTI JUNIORIT RY", "Seinäjoki"], [5, "Blå <b>", "PROVBY RY", "Matinkylä"]]],
  [23, "U10 Leijonaliiga", "U10 lohko 3a", [[6, "TIF Bears", "TESTÅS IDROTTSFÖRENING RF", "Kurikka"]]],
  [24, "U16 Mestis", "U16 Mestis, lohko 1", [[7, "TIF", "TESTÅS IDROTTSFÖRENING RF", "Närpiö"]]],
];

test("sökningen: lag, förening, ort på båda språken, med eller utan åldersgrupp", () => {
  const A = app(SER), L = A.teamIndex(SER), f = q => J(A.lagFind(L, q).map(t => t.tid));
  assert.deepEqual(f("tif"), [2, 7, 6], "exakt namn först, sedan efter ålder");
  assert.deepEqual(f("TIF U13"), [2]); assert.deepEqual(f("u 13 tif"), [2]); assert.deepEqual(f("tif 16"), [7]);
  assert.deepEqual(f("Seinäjoki"), [4, 1]); assert.deepEqual(f("seinajoki u12"), [4]);
  for (const q of ["S-Testi", "s testi", "stesti", "s-t"]) assert.deepEqual(f(q), [4, 1], q);
  assert.deepEqual(f("Närpes"), [6, 2, 7], "svenska ortnamn, och U10-laget får föreningens ort"); assert.deepEqual(f("Esbo"), [5]); assert.deepEqual(f("matinkylä"), [5]);
  assert.deepEqual(f("kurikka"), []); assert.deepEqual(f("u13 lohko 3b"), [1, 3, 2]); assert.deepEqual(f("t"), []); assert.deepEqual(f(""), []); assert.deepEqual(f("finns inte"), []);
});

test("lägga till lag: sökrutan, ett tryck lägger till laget, och ett lag som redan finns öppnas", async () => {
  const A = app(SER); A.openLink("new"); await wait();
  assert.match(A.linkCard(), /id="lk-q"[\s\S]*Välj via nivå och serie[\s\S]*id="lk-level"/);
  A.S.link.q = "s-testi u13"; let html = A.linkCard();
  assert.match(html, /<b>S-Testi Valkoinen<\/b><small>U13 Valkoinen, lohko 3b · Seinäjoki<\/small><small>S-Testi Juniorit<\/small>/);
  A.S.link.q = "blå"; assert.match(A.linkCard(), /Blå &lt;b&gt;/);
  A.S.link.q = "zzz"; assert.match(A.linkCard(), /Inga lag hittades/); A.setLang("fi"); assert.match(A.linkCard(), /Joukkueita ei löytynyt/); A.setLang("sv");
  const n = A.D.seasons.length, season = A.S.link.season; A.lagPick("21", "1"); await wait();
  assert.equal(A.D.seasons.length, n + 1); assert.equal(A.S.link, null);
  const s = A.cur(); assert.deepEqual([s.lag, s.serie, s.tp.season, s.tp.ssid, s.tp.tid], ["S-Testi Valkoinen", "U13 Valkoinen, lohko 3b", season, 21, 1]);
  A.S.sync = null; A.openLink("new"); await wait(); A.S.link.q = "s-testi"; assert.match(A.linkCard(), /Finns redan/);
  assert.equal(A.calls.filter(c => /\/teams/.test(c)).length, 1, "listan hämtas en gång");
  A.lagPick(21, 1); assert.equal(A.D.seasons.length, n + 1); assert.equal(A.cur().id, s.id); assert.equal(A.S.link, null);
  // Byta lag: först vad som händer, sedan knappen
  A.openLink("link"); await wait(); A.lagPick(22, 4); html = A.linkCard();
  assert.match(html, /S-Testi röd/); assert.match(html, /ersätts av det nya lagets/); assert.match(html, /Koppla och hämta/); assert.equal(A.cur().tp.tid, 1);
});

test("utan lagregister finns valen via nivå och serie som förut", async () => {
  const A = app(null); A.openLink("new"); await wait();
  const html = A.linkCard(); assert.ok(!/lk-q/.test(html)); assert.match(html, /id="lk-season"[\s\S]*id="lk-level"[\s\S]*id="lk-team"/);
});
