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
  vm.runInContext(SRC + ";globalThis.API={S,cur,sync,tpSync,computeStats,score,locked,newSeason,tp,TP_DEFAULT_PROXY,normDate,get D(){return D},setSid:v=>{sid=v}};", ctx);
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


/* Skott, tekningar, istid och byten per spelare (getsummary: Shots, WinFO, LossFO, Toi, Shifts) fylls
   bara i för U20 SM-sarja, några dagar efter matchen (kontrollerat 2026-12-16). Alla andra juniorserier
   har fälten tomma. Kontrollen tittar på de senaste spelade matcherna (äldre än 4 dagar) i en serie per
   nivå och säger till den dag någon nivå under U20 börjar fylla i dem. Då kan appen visa skott och
   tekningar per spelare där. */
const news = [];
const PP_FIELDS = ["Shots", "WinFO", "LossFO", "Shifts", "Toi"];
const PP_LEVELS = [/^U13 Valkoinen/, /^U14 Valkoinen/, /^U15 Sininen/, /^U16 SM/, /^U18 SM/, /^U20 SM/];
async function perPlayerProbe(A) {
  const levels = await A.tp("helpers/getlevels", { season });
  for (const re of PP_LEVELS) {
    const lv = levels.find(l => re.test(l.LevelName));
    if (!lv) { console.log(`INFO per spelare: nivån ${re.source.slice(1)} finns inte den här säsongen`); continue; }
    let games = [], ssid = null;
    try {
      const ds = await A.tp("helpers/getdistricts", { season, levelId: lv.LevelID });
      const subs = await A.tp("serie/helpers/getsubseries", { season, levelid: lv.LevelID, districtid: ds[0].DistrictID });
      for (const sub of subs.slice(0, 4)) {
        const gs = await A.tp("helpers/getgames", { season, subSerieId: sub.subSerieId, teamid: 0, districtid: 0, gamedays: 3, dog: "", levelid: -1, dwl: 0 });
        const old = new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10);
        games = (Array.isArray(gs) ? gs : []).flatMap(l => l.Games || []).filter(g => g.GameStatus === 2 && !g.DeniedStats && !g.DeniedResults && A.normDate(g.GameDate) < old)
          .sort((a, b) => A.normDate(b.GameDate).localeCompare(A.normDate(a.GameDate))).slice(0, 3);
        if (games.length) { ssid = sub.subSerieId; break; }
      }
    } catch (e) { console.log(`INFO per spelare ${lv.LevelName}: kunde inte hämta matcher (${e.message})`); continue; }
    if (!games.length) { console.log(`INFO per spelare ${lv.LevelName}: inga spelade matcher med protokoll ännu`); continue; }
    const filled = new Set();
    for (const g of games) {
      const sum = await A.tp("game/helpers/getsummary", { gameid: g.GameID, season, subSerieId: ssid, gamelength: 60 }).catch(() => null);
      const pl = sum ? [...((sum.HomeTeamGameRoster || {}).Players || []), ...((sum.AwayTeamGameRoster || {}).Players || [])].filter(x => x.RoleAbbrv !== "MV") : [];
      for (const k of PP_FIELDS) if (pl.some(x => Number(x[k]) > 0 || (typeof x[k] === "string" && /[1-9]/.test(x[k])))) filled.add(k);
    }
    const f = [...filled];
    if (/^U20 SM/.test(lv.LevelName)) console.log(`INFO per spelare ${lv.LevelName}: ifyllt ${f.join(", ") || "inget"} (${games.length} matcher)`);
    else if (f.length) { const t = `${lv.LevelName}: tulospalvelu fyller nu i ${f.join(", ")} per spelare (${games.length} matcher kontrollerade). Skott, tekningar och istid per spelare kan nu visas i appen för den nivån.`; console.log("NYTT " + t); news.push(t); }
    else console.log(`INFO per spelare ${lv.LevelName}: skott, tekningar och istid fortfarande tomma (${games.length} matcher)`);
  }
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
  for (const [label, re, needStats] of [["U20", /^U20 SM/, true], ["U13", /^U13 Valkoinen/, false], ["U12", /^U12/, false]]) {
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
    if (label === "U12") {
      // Protokollen är dolda: spelarnas siffror kommer ur laguppställningen och ska stämma med resultatet
      const hid = s.matches.filter(m => m.gid && (m.box || m.nostats)), ok = hid.filter(m => m.box);
      if (hid.length) check(ok.length >= hid.length * 0.8, `${label}: spelarstatistik som stämmer med resultatet (${ok.length}/${hid.length} matcher, tidslinje i ${ok.filter(m => m.sheet.ev.length).length})`);
      else console.log(`INFO ${label}: inga spelade matcher ännu den här säsongen`);
    } else if (full.length) {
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
  }
  await perPlayerProbe(A);
  if (news.length) {
    // Läses av arbetsflödet, som öppnar ett ärende på GitHub (GitHub mejlar om nya ärenden).
    fs.writeFileSync(path.join(__dirname, "..", "live-news.md"), "Kontrollen mot tulospalvelu hittade något nytt:\n\n" + news.map(x => "- " + x).join("\n") + "\n");
    if (process.env.GITHUB_ACTIONS) for (const x of news) console.log("::warning title=Nytt i tulospalvelu::" + x);
  }
  if (failures.length) { console.error(`\n${failures.length} kontroll(er) misslyckades. Tulospalvelu kan ha ändrat sina anrop.`); process.exit(1); }
  console.log("\nAlla kontroller gick igenom.");
})().catch(e => { console.error("Kontrollen kraschade:", e.message); process.exit(1); });
