// Daglig kontroll mot riktiga tulospalvelu.leijonat.fi (körs av GitHub Actions).
// Kör appens egen kod (src/filapp/app.js) och kontrollerar att anropen fortfarande ger den data
// appen behöver. Går som standard via samma Worker som appen (TP_DEFAULT_PROXY), eftersom
// tulospalvelu svarar 403 på direkta anrop från GitHubs servrar i USA.
// LIVE_DIRECT=1 går direkt till tulospalvelu (fungerar från Finland).
// Skriver bara ut antal, aldrig spelarnamn. Kör lokalt: node scripts/live-check.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = fs.readFileSync(path.join(__dirname, "..", "src", "filapp", "app.js"), "utf8");

function makeApp() {
  const store = new Map(process.env.LIVE_DIRECT ? [["lp_proxy", JSON.stringify("https://tulospalvelu.leijonat.fi/")]] : []);
  const el = { innerHTML: "", contains: () => false };
  const ctx = {
    console, URL, URLSearchParams,
    fetch: (u, o) => fetch(u, { ...o, headers: { ...(o && o.headers), "user-agent": "lagets-poangliga-live-check" } }),
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    navigator: { language: "sv" }, location: { protocol: "https:", hostname: "x", origin: "https://x" }, window: { scrollY: 0, scrollTo() {} },
    document: { querySelector: () => el, addEventListener() {}, activeElement: null, body: { classList: { toggle() {} } }, documentElement: {}, getElementById: () => null },
    setTimeout: () => 0, clearTimeout: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + ";globalThis.API={S,cur,sync,tpSync,computeStats,score,locked,newSeason,tp,get D(){return D},setSid:v=>{sid=v}};", ctx);
  return ctx.API;
}

// Lag att kontrollera: ett med fullständig statistik (U20) och ett med protokoll men dold seriestatistik (U13).
// Säsongen räknas fram så att kontrollen fortsätter fungera kommande säsonger.
const season = (() => { const d = new Date(); return d.getMonth() >= 4 ? d.getFullYear() + 1 : d.getFullYear(); })();
const failures = [];
const check = (ok, msg) => { console.log((ok ? "OK   " : "FEL  ") + msg); if (!ok) failures.push(msg); };

(async () => {
  const A = makeApp();
  console.log("Väg:", process.env.LIVE_DIRECT ? "direkt till tulospalvelu" : "via Workern (som appen)");
  const levels = await A.tp("helpers/getlevels", { season });
  check(Array.isArray(levels) && levels.length > 5, `nivåer (${levels.length})`);
  const find = async (re, needStats) => {
    const lv = levels.find(l => re.test(l.LevelName));
    if (!lv) return null;
    const ds = await A.tp("helpers/getdistricts", { season, levelId: lv.LevelID });
    for (const d of ds) {
      const subs = await A.tp("serie/helpers/getsubseries", { season, levelid: lv.LevelID, districtid: d.DistrictID });
      for (const sub of subs.slice(0, 3)) {
        const info = await A.tp("serie/helpers/getsubserie", { season, subSerieId: sub.subSerieId, teamid: 0 });
        if (info.teams && info.teams.length && (!needStats || info.playerStatistics)) return { ssid: sub.subSerieId, tid: info.teams[0].TeamID, serieId: info.serieId, name: lv.LevelName };
      }
    }
    return null;
  };
  for (const [label, re, needStats] of [["U20", /^U20 SM/, true], ["U13", /^U13 Valkoinen/, false]]) {
    const t = await find(re, needStats);
    check(!!t, `${label}: hittade en serie och ett lag`);
    if (!t) continue;
    const s = A.newSeason(label, "", "", []);
    s.tp = { season, ssid: t.ssid, tid: t.tid, serieId: t.serieId };
    A.D.seasons.push(s); A.setSid(s.id); A.sync();
    await A.tpSync(false);
    const errored = A.S.toast && /Kunde inte|fel|virhe/i.test(A.S.toast.text) && !/matcher|ottelu/i.test(A.S.toast.text);
    check(!errored, `${label}: hämtningen gick igenom`);
    const full = s.matches.filter(m => A.locked(m));
    check(s.players.length > 5, `${label}: truppen (${s.players.length} spelare)`);
    if (full.length) {
      check(full.every(m => m.sheet && Array.isArray(m.sheet.ev)), `${label}: matchprotokoll för ${full.length} matcher`);
      const goals = s.goals.length + s.ga.length;
      check(goals > 0, `${label}: mål i protokollen (${goals})`);
      check(full.some(m => (m.gk || []).length), `${label}: målvaktsdata`);
    } else console.log(`INFO ${label}: inga spelade matcher ännu den här säsongen`);
    check(!!s.tpTable && s.tpTable.rows.length > 1, `${label}: tabell (${s.tpTable ? s.tpTable.rows.length : 0} lag)`);
    if (needStats) check((s.tpSeries || []).length > 50, `${label}: serielista (${(s.tpSeries || []).length} spelare)`);
  }
  if (failures.length) { console.error(`\n${failures.length} kontroll(er) misslyckades. Tulospalvelu kan ha ändrat sina anrop.`); process.exit(1); }
  console.log("\nAlla kontroller gick igenom.");
})().catch(e => { console.error("Kontrollen kraschade:", e.message); process.exit(1); });
