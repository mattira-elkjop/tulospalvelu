// Tester för karriärregistret (längst ner i proxy/worker.js) och det nattliga jobbet (scripts/crawl.mjs).
// D1 ersätts av Nodes inbyggda SQLite, så att SQL-frågorna testas på riktigt. All data är påhittad.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../proxy/worker.js";
import { crawl, junior, compact } from "../scripts/crawl.mjs";

// Minimal D1 ovanpå node:sqlite: prepare().bind().all()/run(), batch()
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { rows_written: Number(db.prepare(sql).run(...args).changes) } }),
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
    if (p === "helpers/getplayers") return J({ Players: q.subSerieId === "10" ? [{ PlayerID: 501, TeamID: 7, TeamAbbrv: "L", PlayerGames: 3, PlayerGoals: 1, PlayerAssists: 2, PlayerPenaltyMin: 0, Yob: "2014", FirstName: "Testi" }] : [] });
    return new Response("{}", { status: 404 });
  };
  const logs = [];
  const opts = { fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 2, key: KEY, log: m => logs.push(m) };
  const s1 = await crawl(opts);
  assert.equal(s1.written, 2 * (2 + 1) + 1 + 1, "två säsonger: två serier + rad, klarmarkering");
  const c = await (await call(e, "career?pid=501")).json();
  assert.deepEqual(c.rows.map(r => r.season).sort(), [2026, 2027]);
  assert.ok(!JSON.stringify(logs).includes("Testi"), "inga namn i loggen");
  const s2 = await crawl(opts);
  assert.equal(s2.written, 1, "andra natten: inget ändrat, bara pågående säsong klarmarkeras igen");
  assert.ok(logs.some(m => /Säsong 2026: klar sedan tidigare/.test(m)));
  assert.equal(junior("U13 Valkoinen"), true); assert.equal(junior("U 9 Leijonaliiga"), false); assert.equal(junior("Mestis"), false); assert.equal(junior("N16"), true);
  assert.deepEqual(compact([{ PlayerID: 1, TeamID: 2, TeamAbbrv: "X", FirstName: "Testi", Yob: "2010" }]), [[1, 2, "X", 0, 0, 0, 0, 2010]], "namn tas inte med");
});

test("nattligt jobb: fel nyckel eller saknad nyckel i Workern stoppar innan tulospalvelu anropas", async () => {
  for (const [e, key, re] of [[env(), "fel", /olika/], [{ DB: fakeD1() }, KEY, /ingen INGEST_KEY/]]) {
    let tp = 0;
    const fetchFn = async (url, init) => { const u = new URL(url), p = u.pathname.slice(1); if (p === "ingest" || p === "crawl-state") return call(e, p + u.search, init); tp++; return new Response("[]"); };
    await assert.rejects(crawl({ fetch: fetchFn, sleep: async () => {}, gap: 0, season: 2027, seasons: 1, key, log: () => {} }), re);
    assert.equal(tp, 0);
  }
});
