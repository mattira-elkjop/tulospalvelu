// Nattligt jobb: fyller karriärregistret (D1 via Workern) med spelarstatistik för alla juniorserier.
// Körs av .github/workflows/register.yml. Kan också köras för hand:
//   INGEST_KEY=... node scripts/crawl.mjs
//
// Tulospalvelu svarar 403 på anrop från GitHubs servrar, så allt går via Workern. Tulospalvelu
// begränsar också antalet anrop (429), så jobbet går långsamt och pausar en minut vid 429.
// Det får ta timmar: ingen väntar på det.
//
// Ordning: pågående säsong först (bara serier som ändrats skrivs), sedan tidigare säsonger bakåt.
// Tidigare säsonger ändras inte: en serie som redan finns hämtas inte igen, och en säsong som är
// klar hoppas över helt. Jobbet slutar när tiden (BUDGET_MIN) eller dygnets skrivningar (MAX_ROWS,
// D1:s gratisgräns är 100 000 rader per dygn) tar slut, och fortsätter nästa natt.
//
// Serier som inte publicerar spelarstatistik men har matchprotokoll (U13 under säsongen): varje
// spelad match hämtas en gång (protokoll + laguppställning) och blir en rad per spelare och match
// (scripts/protocol.mjs). Bara nya matcher och matcher vars resultat ändrats hämtas.
//
// U11–U12: protokollen är dolda, men laguppställningen har spelarnas siffror (boxLines). Bara pågående
// säsong: i tidigare säsonger saknas laguppställningen för upp till hälften av matcherna, och en ofullständig
// säsong vore missvisande. De räknas inte i jämförelsegrupperna (percentil, genombrott), eftersom
// matcherna är olika långa (22–50 min) och spelas på olika stora planer.
//
// Loggen skriver bara antal, aldrig namn (repot och loggarna är publika).

import { pathToFileURL } from "node:url";
import { gameLines, boxLines, protoGames, gameFp } from "./protocol.mjs";
import { crawlMatches, eraseHidden } from "./matches.mjs";
import { teamStore, otherLevel, WEEK } from "./teams.mjs";
import { roleOf, quarterOf, levelTotals, levelSeasons, buildNorms, seasonPct, ppTable, breakouts, levelAge, OLD_LAST, OLD_V, MATCH_V } from "../proxy/worker.js";

const WORKER = (process.env.WORKER || "https://tulospalvelu-proxy.matti-rantakangas.workers.dev/").replace(/\/*$/, "/");
const KEY = process.env.INGEST_KEY || "";
const BUDGET_MS = Number(process.env.BUDGET_MIN || 330) * 60e3;
const MAX_ROWS = Number(process.env.MAX_ROWS || 80000);
const GAMES_PER_POST = 10;
const SEASONS = Number(process.env.SEASONS || 10);
const MIN_U = 11, MAX_U = 20; // juniornivåer (U11–U20, N-nivåer för flickor)
// Registrets format. 2 = position och födelsekvartal i raderna, jämförelsegrupper (norms). De senaste
// FULL säsongerna hämtas om tills de har formatet och grupperna (tidigare säsonger hoppas över som förut).
export const REG_V = 2;
const FULL = Number(process.env.FULL_SEASONS || 3);
/* Matchregistrets historik: hela matcher tillbaka till säsongen 2020–21. Äldre säsonger saknar ofta laguppställningen. */
const HIST = Number(process.env.HIST_FROM || 2021);
/* Historiken hämtas inte 13–21 UTC, när matcherna spelas och folk använder tulospalvelu och appen som mest */
export const busyHours = t => { const h = new Date(t).getUTCHours(); return h >= 13 && h < 21; };

export const seasonNow = (d = new Date()) => (d.getUTCMonth() >= 4 ? d.getUTCFullYear() + 1 : d.getUTCFullYear());
/* Senaste klockan 21 UTC (23–24 finsk tid), då kvällens matcher är slut: nattens körning räknas därifrån */
export const nightStart = t => { const d = new Date(t); d.setUTCHours(21, 0, 0, 0); return d.getTime() > t ? d.getTime() - 864e5 : d.getTime(); };
export const junior = name => { const a = levelAge(name); return a >= MIN_U && a <= MAX_U; };
/* Förbundets träningsnivåer ("Harjoitusottelut, U15"): har protokoll men ingen statistik. Bara i matchregistret. */
export const practice = name => { const m = String(name || "").match(/^\s*harj\S*,?\s*[UN]\s?(\d+)/i); return !!m && +m[1] >= MIN_U && +m[1] <= MAX_U; };
export const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
// [pid, tid, lag, matcher, mål, assist, utv.min, födelseår, position F/D/G, födelsekvartal 1–4]. Födelsedatumet sparas aldrig.
export const compact = players => (players || []).map(p => [p.PlayerID, p.TeamID, p.TeamAbbrv, p.PlayerGames || 0, p.PlayerGoals || 0, p.PlayerAssists || 0, p.PlayerPenaltyMin || 0, Number(p.Yob) || 0, roleOf(p.RoleAbbrv), quarterOf(p.DateOfBirth)]);

/* Hur många delserier som har samma spelarlista (fler än en = hela nivåns lista, kan inte jämföras per serie) */
const cntOf = (hashOf, ssid) => { const h = hashOf.get(ssid); let n = 0; for (const x of hashOf.values()) if (x === h) n++; return n; };
const ingestError = status => Object.assign(new Error("Kan inte skriva till registret: " + (
  status === 404 ? "Workern har ingen INGEST_KEY eller ingen databas (Cloudflare: Workern → Settings → Variables and Secrets, namn INGEST_KEY, typ Secret)"
    : status === 403 ? "INGEST_KEY i GitHub och i Cloudflare är olika" : "Workern svarade " + status)), { ingest: true });

/* Takten mot tulospalvelu. Vid en spärr (429) går den ned till ett anrop var fjärde sekund och ökar sedan stegvis
   igen, men bara till strax under takten som gav spärren (floor). Går det bra länge provas lite fortare igen.
   Får vi spärrar hela tiden blir det alltså fyra sekunder, aldrig mer än grundtakten åt andra hållet. */
const SLOW = 4000, STEP = 500, UP_AFTER = 40, PROBE_AFTER = 400;
export function pacer(base) {
  const p = { gap: base, floor: base, n: 0,
    hit() { p.floor = Math.max(p.floor, Math.min(SLOW, p.gap + STEP)); p.gap = Math.max(base, SLOW); p.n = 0; },
    ok() {
      p.n++;
      if (p.gap > p.floor) { if (p.n >= UP_AFTER) { p.gap = Math.max(p.floor, p.gap - STEP); p.n = 0; } }
      else if (p.floor > base && p.n >= PROBE_AFTER) { p.floor = p.gap = Math.max(base, p.floor - STEP); p.n = 0; }
    } };
  return p;
}

export async function crawl(opts = {}) {
  const fetchFn = opts.fetch || fetch, sleep = opts.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const log = opts.log || console.log, now = opts.season || seasonNow(), t0 = Date.now();
  const budget = opts.budgetMs ?? BUDGET_MS, maxRows = opts.maxRows ?? MAX_ROWS, nSeasons = opts.seasons ?? SEASONS;
  const st = { calls: 0, n429: 0, written: 0, last: 0 }, pace = pacer(opts.gap ?? 1500);
  const timeUp = () => Date.now() - t0 > budget;
  /* Skrivna rader i dag (UTC, som D1 räknar), även av dygnets tidigare körningar: räknaren ligger i match_series
     under säsong 2000 med datumet som serie. Vid ett nytt dygn börjar den om. */
  const day = () => Number(new Date().toISOString().slice(0, 10).replace(/-/g, "")), quota = { day: day(), base: 0, from: 0, saved: 0 };
  const today = () => { if (quota.day !== day()) Object.assign(quota, { day: day(), base: 0, from: st.written, saved: st.written }); return quota.base + st.written - quota.from; };
  const full = () => today() >= maxRows;

  async function get(path, params) {
    for (let i = 0; ; i++) {
      const w = st.last + pace.gap - Date.now();
      if (w > 0) await sleep(w);
      st.last = Date.now();
      const r = await fetchFn(WORKER + path + "?" + new URLSearchParams(params), { headers: { accept: "application/json" } });
      st.calls++;
      if (r.status === 429) {
        st.n429++;
        if (i >= 10) throw Object.assign(new Error("429"), { status: 429 });
        pace.hit();
        await sleep(60e3);
        continue;
      }
      if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
      pace.ok();
      return r.json();
    }
  }
  async function getKey(path, params) {
    const r = await fetchFn(WORKER + path + "?" + new URLSearchParams(params), { headers: { accept: "application/json", "x-ingest-key": KEY || opts.key } });
    if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
    return r.json();
  }
  async function post(body) {
    const r = await fetchFn(WORKER + "ingest", { method: "POST", headers: { "content-type": "application/json", "x-ingest-key": KEY || opts.key }, body: JSON.stringify(body) });
    if (!r.ok) throw ingestError(r.status);
    const j = await r.json();
    st.written += j.written || 0;
  }

  /* Säsongens juniornivåer och alla deras serier */
  async function listSubs(season, want = junior) {
    const levels = ((await get("helpers/getlevels", { season })) || []).filter(l => want(l.LevelName));
    const subs = [];
    for (const l of levels) {
      if (timeUp()) break;
      const ds = (await get("helpers/getdistricts", { season, levelId: l.LevelID })) || [];
      for (const d of ds.length ? ds.map(x => x.DistrictID) : [0])
        for (const x of (await get("serie/helpers/getsubseries", { season, levelid: l.LevelID, districtid: d })) || [])
          if (!subs.some(o => o.id === x.subSerieId)) subs.push({ id: x.subSerieId, name: x.subSerieName, level: l.LevelName });
    }
    return { levels, subs };
  }
  /* Matchregistret (scripts/matches.mjs). fill hämtar en match från tulospalvelu genom Workern, i samma takt som get. */
  const post429 = async (path, body) => {
    for (let i = 0; ; i++) {
      if (body.game) { const w = st.last + pace.gap - Date.now(); if (w > 0) await sleep(w); st.last = Date.now(); st.calls++; }
      const r = await fetchFn(WORKER + path, { method: "POST", headers: { "content-type": "application/json", "x-ingest-key": KEY || opts.key }, body: JSON.stringify(body) });
      if (r.status === 429 && i < 10) { st.n429++; pace.hit(); await sleep(60e3); continue; }
      if (r.status === 403) throw ingestError(403);
      if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
      if (body.game) pace.ok();
      const j = await r.json();
      st.written += j.written || 0;
      if (st.written - quota.saved > 2000) await saveQuota();
      return j;
    }
  };
  const saveQuota = async () => { const n = today(); quota.saved = st.written; await post429("match-fill", { season: 2000, series: { ssid: quota.day, n } }); };
  /* Lagregistret: pågående och de två senaste säsongerna (de som går att välja i appen) */
  const teamReg = async season => {
    if (season < now - 2) return null;
    try { const have = await getKey("teams", { season }); return { at: have.at, ...teamStore({ season, have, fill: b => post429("match-fill", b) }) }; }
    catch (e) { if (e.status !== 404) throw e; return null; }
  };
  const matchPhase = async (season, subs, official, teams) => {
    try { await crawlMatches({ season, now, subs, official, teams: teams && { seen: (sub, L) => practice(sub.level) ? null : teams.seen(sub, L) }, log, timeUp, full, today: opts.today, get, fill: b => post429("match-fill", b), state: q => getKey("match-state", q), matches: q => getKey("matches", q) }); }
    // En äldre Worker utan matchregistret: resten av jobbet ska fungera ändå
    catch (e) { if (e.status !== 404) throw e; log("Matchregistret finns inte i Workern ännu, hoppas över"); }
  };

  /* Lagen på de nivåer som matchregistret inte har (U9–U10, vuxna): ungefär en gång i veckan */
  async function teamPhase(season, teams) {
    let fail = 0;
    if (Date.now() - teams.at > WEEK && !full()) {
      try {
        const { subs } = await listSubs(season, n => !junior(n) && otherLevel(n));
        for (const sub of subs) {
          if (timeUp() || full()) { fail++; break; }
          try { const d = await get("helpers/getgames", { season, subSerieId: sub.id, teamid: 0, districtid: 0, gamedays: 3, dog: "", levelid: -1, dwl: 0 }); await teams.seen(sub, (Array.isArray(d) ? d : [d]).flatMap(x => (x && x.Games) || [])); }
          catch (e) { if (e.ingest) throw e; fail++; }
        }
        // Enstaka fel får vänta en vecka, annars skulle en trasig serie göra att allt hämtas varje natt
        if (!timeUp() && !full() && fail <= 3) await post429("match-fill", { season, teams: { ssid: 0, t: [] } });
      } catch (e) { if (e.ingest) throw e; fail++; }
    }
    log(`Lagregistret ${season}: ${teams.st.n} serier, ${teams.st.saved} sparade` + (fail ? `, ${fail} fel` : ""));
  }

  const nFull = opts.full ?? FULL;
  let later = null; // nästa säsongs percentiler, om genombrotten väntar på den här säsongens
  for (let season = now; season > now - nSeasons && !timeUp() && !full(); season--) {
    let state;
    if (season === now) {
      // Kontrollera skrivningen innan något hämtas från tulospalvelu (fel nyckel ska inte kosta anrop)
      const r = await fetchFn(WORKER + "ingest", { method: "POST", headers: { "content-type": "application/json", "x-ingest-key": KEY || opts.key }, body: "{}" });
      if (r.status === 404 || r.status === 403) throw ingestError(r.status);
      if (opts.matches !== false) {
        try {
          await eraseHidden({ log, get, fill: b => post429("match-fill", b), matches: q => getKey("matches", q) });
          // Jobbet startas flera gånger per natt (GitHub försenar eller hoppar över schemalagda körningar).
          // Har pågående säsong redan gåtts igenom i natt fortsätter det direkt med äldre säsonger.
          const m = await getKey("match-state", { season });
          quota.base = ((((await getKey("match-state", { season: 2000 })).series || []).find(x => x[0] === quota.day)) || [])[2] || 0;
          if (opts.once !== false && m.doneAt > nightStart(opts.today ?? Date.now())) { log(`Säsong ${season}: redan uppdaterad i natt`); later = null; continue; }
        } catch (e) { if (e.status !== 404) throw e; } // äldre Worker utan matchregistret
      }
    }
    try { state = await get("crawl-state", { season }); }
    catch (e) { if (e.status === 404) { log("Registret är inte kopplat till Workern (ingen D1-databas). Inget att göra."); return st; } throw e; }
    const isFull = season > now - nFull;
    const old = season <= OLD_LAST;
    const ready = state.season && state.season.done && (!old || state.season.v >= OLD_V) && (!isFull || (state.season.v >= REG_V && state.norms > 0));
    if (season < now && ready) { log(`Säsong ${season}: klar sedan tidigare`); later = null; continue; }
    const have = new Map(state.series || []), haveG = new Map(state.games || []);
    // Samma spelarlista i flera delserier (hela nivåns lista, t.ex. U14 Valkoinen 2025–26): raderna
    // skrivs bara för den första, de andra sparas med samma hash utan rader (Workern räknar dem en gång).
    const owner = new Map();
    for (const [id, h] of have) if (h && !String(h).startsWith("p") && !owner.has(h)) owner.set(h, id);
    const { levels, subs } = await listSubs(season);
    let done = 0, saved = 0, same = 0, fail = 0, rows = 0, pser = 0, pgames = 0, plines = 0, dups = 0, held = 0, nomatch = 0, shared = 0; const broken = [];
    const mem = [], statSubs = new Set(), hashOf = new Map(); // hela säsongens rader till jämförelsegrupperna
    /* Serie utan spelarstatistik: matcherna ur protokollen. Ger true när alla matcher är sparade. */
    async function fromProtocols(sub) {
      const list = protoGames(await get("helpers/getgames", { season, subSerieId: sub.id, teamid: 0, districtid: 0, gamedays: 3, dog: "", levelid: -1, dwl: 0 }), season === now)
        .filter(g => !g.SubSerieID || g.SubSerieID === sub.id || !subs.some(o => o.id === g.SubSerieID)); // gömda delserier hör till serien (se matches.mjs)
      const hash = "p" + fnv(JSON.stringify(list.map(g => [g.GameID, gameFp(g)]).sort((a, b) => a[0] - b[0])));
      if (have.get(sub.id) === hash) return "same";
      let buf = [], ok = true;
      const flush = async () => { if (buf.length) { await post({ season, ssid: sub.id, games: buf }); buf = []; } };
      for (const g of list) {
        const fp = gameFp(g);
        if (haveG.get(g.GameID) === fp) continue;
        if (timeUp()) { ok = false; break; }
        try {
          const rep = g.DeniedStats ? null : await get("gamereport/getgamereportdata", { gameid: g.GameID, season });
          const sum = await get("game/helpers/getsummary", { gameid: g.GameID, season, subSerieId: sub.id, gamelength: g.GameEffTime || 0 });
          const box = g.DeniedStats ? boxLines(g, sum) : null, lines = box ? box.lines : gameLines(g, rep, sum);
          // Inget lag stämmer med resultatet: spara inget, matchen provas igen när serien fått nya matcher
          if (box && !lines.length) { nomatch++; continue; }
          buf.push({ gid: g.GameID, fp, old: haveG.has(g.GameID) ? 1 : 0, lines });
          haveG.set(g.GameID, fp); pgames++; plines += lines.length;
        } catch (e) { ok = false; }
        if (buf.length >= GAMES_PER_POST) await flush();
      }
      await flush();
      if (!ok) return "partial";
      if (list.length) pser++;
      await post({ season, ssid: sub.id, name: sub.name, level: sub.level, hash, rows: [] });
      return "saved";
    }
    for (const sub of subs) {
      if (timeUp()) break;
      if (season < now && !isFull && have.has(sub.id)) { same++; done++; continue; }
      try {
        const d = await get("helpers/getplayers", { season, subSerieId: sub.id, type: 0, teamid: 0, nop: 9999, lang: "fi" });
        const R = compact(d && d.Players);
        if (!R.length) {
          // Gamla säsonger: bara den publicerade statistiken (protokollen saknar ofta laguppställning)
          if (old) { await post({ season, ssid: sub.id, name: sub.name, level: sub.level, hash: "", rows: [] }); done++; continue; }
          if (full()) { held++; continue; }
          const r = await fromProtocols(sub);
          if (r === "same") same++; else if (r === "saved") saved++; else fail++;
          if (r !== "partial") done++;
          continue;
        }
        const hash = fnv(JSON.stringify(R));
        statSubs.add(sub.id); hashOf.set(sub.id, hash);
        R.forEach(r => mem.push({ pid: r[0], season, ssid: sub.id, tid: r[1], team: r[2], lv: String(sub.level || "").trim(), gp: r[3], g: r[4], a: r[5], u: r[6], yob: r[7], pos: r[8], q: r[9] }));
        if (have.get(sub.id) === hash) { same++; done++; continue; }
        if (full()) { held++; continue; } // dygnets skrivningar är slut: raderna skrivs nästa natt, grupperna räknas ändå
        const dup = owner.has(hash) && owner.get(hash) !== sub.id;
        await post({ season, ssid: sub.id, name: sub.name, level: sub.level, hash, rows: dup ? [] : R });
        if (!dup) { owner.set(hash, sub.id); rows += R.length; } else dups++;
        saved++; done++;
      } catch (e) {
        if (e.ingest) throw e;
        if (season < now && e.status >= 500) broken.push(sub); else fail++;
      }
    }
    /* Tulospalvelu svarar 500 varje gång för enstaka gamla serier (D1 AA 2019–20, 3959). Har alla andra serier på
       nivån (minst tre) samma lista är det hela nivåns, och raderna är redan sparade. Annars är serien ett fel. */
    for (const sub of broken) {
      const hs = subs.filter(o => o.level === sub.level && !broken.includes(o)).map(o => String(hashOf.get(o.id) ?? have.get(o.id) ?? ""));
      if (hs.length < 3 || !hs[0] || hs[0].startsWith("p") || hs.some(h => h !== hs[0]) || full()) { fail++; continue; }
      await post({ season, ssid: sub.id, name: sub.name, level: sub.level, hash: hs[0], rows: [] });
      hashOf.set(sub.id, hs[0]); shared++; done++;
    }
    const complete = done === subs.length && levels.length > 0;
    /* Jämförelsegrupper och genombrott: bara när hela säsongen hämtats (alla serier, inga fel) */
    let normsOk = false, nb = -1;
    if (isFull && levels.length > 0 && fail === 0 && done + held === subs.length && !timeUp()) {
      const at = Date.now();
      let prot = [];
      try { prot = ((await getKey("pline-totals", { season })).rows || []).filter(r => !statSubs.has(r[1]) && !/^[UN]\s?1[12](?!\d)/i.test(r[9] || "")); } catch (e) { prot = []; }
      const all = mem.concat(prot.map(r => ({ pid: r[0], season, ssid: r[1], tid: r[2], team: r[3], gp: r[4], g: r[5], a: r[6], u: r[7], gg: r[8], lv: r[9], yob: 0, src: "p" })));
      const cnt = new Map();
      for (const h of hashOf.values()) cnt.set(h, (cnt.get(h) || 0) + 1);
      const byP = new Map();
      for (const r of all) { if (!byP.has(r.pid)) byP.set(r.pid, []); byP.get(r.pid).push({ ...r, agg: cnt.get(hashOf.get(r.ssid)) > 1 ? 1 : 0, h: hashOf.get(r.ssid) || "" }); }
      const flat = [];
      for (const [pid, L] of byP) {
        const y = Math.max(0, ...L.map(r => r.yob || 0)); // protokollraderna har inget födelseår
        levelTotals(L).forEach(r => flat.push({ ...r, pid, yob: r.yob || y }));
      }
      const seasons = levelSeasons(flat), norms = buildNorms(seasons), best = seasonPct(seasons, norms), pp = ppTable(best);
      const ks = Object.keys(norms);
      for (let i = 0; i < ks.length; i += 40) await post({ season, at, norms: Object.fromEntries(ks.slice(i, i + 40).map(k => [k, norms[k]])) });
      await post({ season, at, norms: { "~pp": { n: best.size, ...pp } } });
      let prev = null;
      try { prev = (await getKey("norms", { season: season - 1, k: "~pp" })).d; } catch (e) { prev = null; }
      if (prev) { const b = breakouts(best, prev); nb = b.length; await post({ season, at, norms: { "~brk": { n: b.length, list: b } } }); }
      // Förra varvets säsong (den nyare) väntade på den här säsongens percentiler
      if (later) { const b = breakouts(later.best, pp); await post({ season: later.season, at: later.at, norms: { "~brk": { n: b.length, list: b } } }); }
      await post({ season, normsDone: at });
      later = { season, best, at };
      normsOk = true;
      log(`Säsong ${season}: ${ks.length} jämförelsegrupper, ${best.size} spelare med percentil` + (nb >= 0 ? `, ${nb} genombrott` : ""));
    } else later = null;
    const doneNow = complete && held === 0 && (!isFull || normsOk);
    if (doneNow) await post({ season, done: 1, n: subs.length, v: old ? OLD_V : isFull ? REG_V : 1 });
    log(`Säsong ${season}: ${levels.length} nivåer, ${subs.length} serier, ${saved} sparade (${rows} rader), ${same} oförändrade, ${fail} fel` +
      (shared ? `, ${shared} med fel har nivåns gemensamma lista` : "") + (held ? `, ${held} väntar (dygnets skrivningar slut)` : "") + (doneNow ? ", klar" : ", fortsätter nästa gång") +
      (pgames ? `. Ur protokollen: ${pgames} matcher (${plines} rader) i ${pser} serier` : "") + (nomatch ? `, ${nomatch} U11–U12-matcher stämde inte med resultatet` : ""));
    if (season === now && opts.matches !== false) {
      const off = new Map();
      const one = new Set([...hashOf.keys()].filter(id => cntOf(hashOf, id) === 1));
      for (const r of mem) if (one.has(r.ssid)) { if (!off.has(r.ssid)) off.set(r.ssid, []); off.get(r.ssid).push([r.pid, r.tid, r.team, r.gp, r.g, r.a, r.u]); }
      const tr = await listSubs(season, practice).catch(() => { log("Träningsnivåerna kunde inte hämtas"); return { subs: [] }; });
      const teams = await teamReg(season);
      await matchPhase(season, [...subs, ...tr.subs], off, teams);
      if (teams) await teamPhase(season, teams);
    }
  }
  /* Matchregistrets historik, en säsong i taget bakåt */
  const pause = () => timeUp() || (opts.busy ?? busyHours)(Date.now());
  if (opts.matches !== false) for (let season = now - 1; season >= (opts.histFrom ?? HIST) && !pause() && !full(); season--) {
    try {
      if ((await getKey("match-state", { season })).doneV === "v" + MATCH_V) continue;
      const subs = [...(await listSubs(season)).subs, ...(await listSubs(season, practice)).subs];
      const teams = await teamReg(season);
      await crawlMatches({ season, now, subs, teams: teams && { seen: (sub, L) => practice(sub.level) ? null : teams.seen(sub, L) }, log, timeUp: pause, full, today: opts.today, get, fill: b => post429("match-fill", b), state: q => getKey("match-state", q), matches: q => getKey("matches", q),
        official: async ssid => compact((await get("helpers/getplayers", { season, subSerieId: ssid, type: 0, teamid: 0, nop: 9999, lang: "fi" })).Players) });
    } catch (e) { if (e.ingest) throw e; if (e.status === 404) break; log(`Matcher ${season}: avbrutet (${e.message}), fortsätter nästa gång`); }
  }
  if (opts.matches !== false && st.written > quota.saved) await saveQuota().catch(e => { if (e.status !== 404) throw e; });
  log(`Totalt: ${st.calls} anrop, ${st.n429} gånger 429 (takt på slutet ${pace.gap / 1000} s), ${st.written} skrivna rader, ${Math.round((Date.now() - t0) / 60e3)} min`);
  return st;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!KEY) { console.log("INGEST_KEY saknas (hemlighet i GitHub). Registret är inte uppsatt ännu, så jobbet gör inget."); process.exit(0); }
  crawl().catch(e => { console.error("Fel: " + e.message); process.exit(1); });
}
