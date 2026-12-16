// Daglig kontroll mot riktiga tulospalvelu.leijonat.fi (körs av GitHub Actions).
// Kör appens egen kod (src/filapp/js/*.js) och kontrollerar att anropen fortfarande ger den data
// appen behöver. Går som standard via samma Worker som appen (TP_DEFAULT_PROXY), eftersom
// tulospalvelu svarar 403 på direkta anrop från GitHubs servrar i USA.
// LIVE_DIRECT=1 går direkt till tulospalvelu (fungerar från Finland).
// Skriver bara ut antal, aldrig spelarnamn. Kör lokalt: node scripts/live-check.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = require("./app-source.js")();
const { stamped } = require("./worker-version.js");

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
  vm.runInContext(SRC + ";globalThis.API={S,cur,sync,tpSync,computeStats,score,locked,newSeason,tp,TP_DEFAULT_PROXY,get D(){return D},setSid:v=>{sid=v}};", ctx);
  return ctx.API;
}

// Lag att kontrollera: ett med fullständig statistik (U20) och ett med protokoll men dold seriestatistik (U13).
// Säsongen räknas fram så att kontrollen fortsätter fungera kommande säsonger.
const season = (() => { const d = new Date(); return d.getMonth() >= 4 ? d.getFullYear() + 1 : d.getFullYear(); })();
const failures = [];
const check = (ok, msg) => { console.log((ok ? "OK   " : "FEL  ") + msg); if (!ok) failures.push(msg); };

/* Kör Workern i Cloudflare samma kod som repot? Workers Builds driftsätter den vid varje push till main,
   men bygget har misslyckats några gånger utan att något syntes (den gamla koden fortsatte köra).
   Efter en push tar driftsättningen någon minut, så vid olika version provas det igen (WORKER_WAIT
   minuter, standard 8). */
async function workerCheck(base) {
  const want = stamped(), tries = Number(process.env.WORKER_WAIT ?? 8);
  let got = "";
  for (let i = 0; ; i++) {
    try { const r = await fetch(base + "version", { headers: { accept: "application/json" } }); got = r.ok ? String((await r.json()).v || "") : "HTTP " + r.status; }
    catch (e) { got = e.message; }
    if (got === want || i >= tries) break;
    console.log(`Workern: ${got || "ingen version"}, repot: ${want}. Väntar på driftsättningen (${i + 1}/${tries})…`);
    await new Promise(r => setTimeout(r, 60e3));
  }
  check(got === want, got === want ? `Workern kör repots kod (version ${want})`
    : `Workern kör inte repots kod (Workern: ${got || "ingen version"}, repot: ${want}). Cloudflare: Workers & Pages → tulospalvelu-proxy → Deployments, öppna det senaste bygget och välj Retry build.`);
}

(async () => {
  const A = makeApp();
  await workerCheck(A.TP_DEFAULT_PROXY.replace(/\/*$/, "/"));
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
      // Avancerad analys: powerplay-tid (PeriodPPMins "mm:ss-mm:ss") och utvisningarnas orsak
      const ppm = full.filter(m => m.sheet.ps && Array.isArray(m.sheet.ps.ppm) && m.sheet.ps.ppm.length);
      check(ppm.length === full.length && ppm.every(m => m.sheet.ps.ppm.every(x => /^\d+:\d{2}-\d+:\d{2}$/.test(x))), `${label}: powerplay-tid i protokollen (${ppm.length}/${full.length})`);
      const pens = s.pens.filter(x => full.some(m => m.id === x.mid));
      if (pens.length) check(pens.filter(x => x.c && x.c !== "ot").length / pens.length >= 0.9, `${label}: utvisningsorsaker grupperade (${pens.filter(x => x.c && x.c !== "ot").length}/${pens.length})`);
      if (label === "U20") check(full.filter(m => m.fd).length >= full.length * 0.8, `${label}: position i laguppställningen (${full.filter(m => m.fd).length}/${full.length})`);
    } else console.log(`INFO ${label}: inga spelade matcher ännu den här säsongen`);
    check(!!s.tpTable && s.tpTable.rows.length > 1, `${label}: tabell (${s.tpTable ? s.tpTable.rows.length : 0} lag)`);
    if (needStats) check((s.tpSeries || []).length > 50, `${label}: serielista (${(s.tpSeries || []).length} spelare)`);
    // Skott, tekningar och istid per spelare: fylls i för U20 SM-sarja (några dagar efter matchen,
    // kontrollerat 2026-12-16), tomma i alla andra juniorserier. Säg till den dag de fylls i för U13.
    if (full.length) {
      const m = full[Math.max(0, full.length - 6)];
      const sum = await A.tp("game/helpers/getsummary", { gameid: m.gid, season, subSerieId: t.ssid, gamelength: 60 }).catch(() => null);
      const pl = sum ? [...((sum.HomeTeamGameRoster || {}).Players || []), ...((sum.AwayTeamGameRoster || {}).Players || [])].filter(x => x.RoleAbbrv !== "MV") : [];
      const filled = ["Shots", "WinFO", "LossFO", "Shifts", "Toi"].filter(k => pl.some(x => Number(x[k]) > 0));
      if (label === "U20") console.log(`INFO ${label}: per spelare ifyllt: ${filled.join(", ") || "inget"}`);
      else console.log(filled.length ? `NYTT ${label}: tulospalvelu fyller nu i ${filled.join(", ")} per spelare (kan användas i appen)` : `INFO ${label}: skott, tekningar och istid per spelare är fortfarande tomma`);
    }
  }
  if (failures.length) { console.error(`\n${failures.length} kontroll(er) misslyckades. Tulospalvelu kan ha ändrat sina anrop.`); process.exit(1); }
  console.log("\nAlla kontroller gick igenom.");
})().catch(e => { console.error("Kontrollen kraschade:", e.message); process.exit(1); });
