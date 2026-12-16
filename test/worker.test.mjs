// Tester för proxy/worker.js med fejkad KV och fejkad tulospalvelu. Kör: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../proxy/worker.js";

function setup(body = '{"GamesUpdate":[{"Id":1}],"GameLogsUpdate":[{"Type":"Goal","Key":"Goal_1","x":"' + "y".repeat(60) + '"}]}') {
  const store = new Map(), upstream = [];
  const env = { TP_CACHE: { get: async k => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) } };
  const ctx = { waitUntil: p => p };
  globalThis.fetch = async url => { upstream.push(url); return new Response(body, { status: 200 }); };
  const call = (path, e = env) => worker.fetch(new Request("https://proxy.test/" + path), e, ctx);
  return { store, upstream, env, call };
}

test("worker: blockerar andra sökvägar", async () => {
  const { call } = setup();
  assert.equal((await call("banners")).status, 404);
});

test("worker: versionerade protokoll cachas i KV och v skickas inte vidare", async () => {
  const { call, upstream, store } = setup();
  const r1 = await call("gamereport/getgamereportdata?gameid=1&season=2027&v=2-5-1-1");
  assert.equal(r1.headers.get("x-cache"), "miss");
  assert.equal(r1.headers.get("access-control-allow-origin"), "*");
  assert.equal(upstream[0], "https://tulospalvelu.leijonat.fi/gamereport/getgamereportdata?gameid=1&season=2027");
  await new Promise(r => setTimeout(r, 0));
  assert.equal(store.size, 1);
  const r2 = await call("gamereport/getgamereportdata?gameid=1&season=2027&v=2-5-1-1");
  assert.equal(r2.headers.get("x-cache"), "hit");
  assert.equal(upstream.length, 1, "andra anropet går inte till tulospalvelu");
  await call("gamereport/getgamereportdata?gameid=1&season=2027&v=2-6-1-1");
  assert.equal(upstream.length, 2, "ny version hämtas på nytt");
});

test("worker: utan KV eller utan version skickas allt vidare", async () => {
  const { call, upstream, store } = setup();
  const r = await call("gamereport/getgamereportdata?gameid=1&season=2027&v=x", {});
  assert.equal(r.headers.get("x-cache"), "off");
  await call("helpers/getgames?season=2027&subSerieId=1");
  assert.equal(upstream.length, 2);
  assert.equal(store.size, 0, "spelschemat cachas aldrig i KV");
});

test("worker: tomma protokoll sparas inte", async () => {
  const { call, store } = setup('{"GamesUpdate":null,"GameLogsUpdate":null}');
  await call("gamereport/getgamereportdata?gameid=9&season=2027&v=1");
  await new Promise(r => setTimeout(r, 0));
  assert.equal(store.size, 0);
});

test("worker: karriärsökning (?pid=) svarar bara med spelarens rader och skickar inte pid vidare", async () => {
  const body = JSON.stringify({ Players: [{ PlayerID: 7, PlayerGoals: 3 }, { PlayerID: 8, PlayerGoals: 1 }] });
  const { call, upstream } = setup(body);
  const r = await call("helpers/getplayers?season=2024&subSerieId=3&type=0&teamid=0&nop=9999&lang=fi&pid=7");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { Players: [{ PlayerID: 7, PlayerGoals: 3 }] });
  assert.equal(upstream[0], "https://tulospalvelu.leijonat.fi/helpers/getplayers?season=2024&subSerieId=3&type=0&teamid=0&nop=9999&lang=fi");
  const all = await call("helpers/getplayers?season=2024&subSerieId=3");
  assert.equal((await all.json()).Players.length, 2, "utan pid skickas hela svaret");
});

test("worker: målvaktslistan filtreras på spelar-ID i LinkID (målvaktslistan har ett eget PlayerID)", async () => {
  const body = JSON.stringify({ Players: [{ PlayerID: 59, LinkID: "12345678" + "40000007" + "87654321", GoalieSaves: 30 }, { PlayerID: 60, LinkID: "11111111" + "40000008" + "22222222", GoalieSaves: 9 }] });
  const { call, upstream } = setup(body);
  const r = await call("helpers/getgoalkeepers?season=2024&subSerieId=3&type=0&teamid=0&nop=9999&levelid=-1&filters%5BSortedBy%5D=GoalieGames&pid=40000007");
  assert.deepEqual((await r.json()).Players.map(p => p.GoalieSaves), [30]);
  assert.ok(!upstream[0].includes("pid="), "pid skickas inte vidare");
});

import { createRequire } from "node:module";
test("worker: /version ger versionen som build.py skrivit in, och den stämmer med filen", async () => {
  const { workerVersion, stamped } = createRequire(import.meta.url)("../scripts/worker-version.js");
  assert.match(stamped(), /^[0-9a-f]{12}$/, "kör python src/filapp/build.py");
  assert.equal(stamped(), workerVersion(), "proxy/worker.js har ändrats efter bygget: kör python src/filapp/build.py");
  const r = await worker.fetch(new Request("https://proxy.test/version"), {}, { waitUntil: () => {} });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { v: stamped() });
});
