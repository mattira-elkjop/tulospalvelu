// Cloudflare Worker: proxy till tulospalvelu.leijonat.fi med CORS-headers.
// Tjänsten skickar inga CORS-headers, så appen i webbläsaren kan inte anropa den direkt.
//
// Driftsätts automatiskt från GitHub (wrangler.toml i reporoten) när Workern är kopplad
// till repot i Cloudflare (Workers & Pages → tulospalvelu-proxy → Settings → Builds).
//
// Cache (valfri): om ett KV-utrymme är kopplat som TP_CACHE sparas matchprotokoll och
// laguppställningar. Appen skickar med ?v=<version> för dem. Samma version ger samma svar,
// så alla användare delar en hämtning från tulospalvelu. v skickas inte vidare till tulospalvelu.
//
// Karriärsökning: helpers/getplayers och helpers/getgoalkeepers med ?pid=<PlayerID> svarar bara med den
// spelarens rader.
// Appen går igenom alla serier på en åldersnivå, så hela svaret (upp till 400 kB per serie) stannar
// här. Hela svaret sparas i Cloudflares cache (Cache API, inte KV): 30 dagar för tidigare säsonger
// (de ändras inte),
// en timme för den pågående. pid skickas inte vidare till tulospalvelu.
//
// Karriärregistret (valfritt, D1-databas kopplad som DB, se längst ner):
//   GET  /version          Workerns version (live-check jämför med repot)
//   GET  /career?pid=      spelarens alla rader, svarar på under en sekund
//   GET  /crawl-state?season=  för det nattliga jobbet
//   GET  /breakouts?season=    genombrott (spelar-ID och siffror, inga namn)
//   POST /ingest           det nattliga jobbet skriver, kräver hemligheten INGEST_KEY
//   GET  /norms, /pline-totals  bara för det nattliga jobbet (kräver INGEST_KEY)
//
// Matchregistret (samma databas, se "Matchregistret" längst ner): hela matcher utan namn
//   GET  /matches?season=&tid=[&ssid=][&tr=1]   lagets alla matcher i ett svar (tr=1: bara träningsmatcher)
//   GET  /matches?season=&ssid=          seriens alla matcher
//   GET  /match?season=&gid=[&fp=]       en match. Saknas den (eller är resultatet ändrat) hämtas den och sparas
//   GET  /teams?season=                  alla lag och deras serier (sökrutan när man lägger till ett lag)
//   GET  /match-state, POST /match-fill  bara för det nattliga jobbet (skrivningen kräver INGEST_KEY)

const UPSTREAM = "https://tulospalvelu.leijonat.fi/";
// Workerns version = hash av den här filen (med tomt värde här), skrivs av python src/filapp/build.py.
// GET /version svarar med den, och live-check jämför med repot: så syns det om Cloudflare kör en äldre
// kod (Workers Builds har misslyckats några gånger utan att något märktes).
const WORKER_V = "2026f7ca08e1";

// Bara de här interna JSON-endpointsen släpps igenom.
const ALLOWED = new Set([
  "helpers/getlevels",
  "helpers/getdistricts",
  "serie/helpers/getsubseries",
  "serie/helpers/getsubserie",
  "helpers/getgames",
  "helpers/getteamserieroster",
  "gamereport/getgamereportdata",
  "game/helpers/getsummary",
  "helpers/getplayers",
  "helpers/getgoalkeepers",
  "serie/helpers/getstandings",
]);
// Svar som kan filtreras på en spelare med ?pid= (karriären)
const PER_PLAYER = new Set(["helpers/getplayers", "helpers/getgoalkeepers"]);
// Svar som får cachas i KV när appen anger en version (?v=)
const VERSIONED = new Set(["gamereport/getgamereportdata", "game/helpers/getsummary"]);
const KV_TTL = 30 * 24 * 3600; // 30 dagar
// Pågående säsong i tulospalvelu (säsongen 2026–27 heter 2027 och börjar i maj)
const seasonNow = () => { const d = new Date(); return d.getUTCMonth() >= 4 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(); };
const UA = { accept: "application/json", "user-agent": "lagets-poangliga-proxy" };

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "accept",
};
const json = (body, status, extra) =>
  new Response(body, { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", ...(extra || {}) } });

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+/, "").replace(/^api\//, "");
    if (path === "version") return json(JSON.stringify({ v: WORKER_V }), 200, { "cache-control": "no-store" });
    if (path === "ingest" && request.method === "POST") return ingest(env, request, json);
    if (path === "career" && request.method === "GET") return career(env, url, json);
    if (path === "crawl-state" && request.method === "GET") return crawlState(env, url, json);
    if (path === "matches" && request.method === "GET") return matchesGet(env, url, json);
    if (path === "match" && request.method === "GET") return matchGet(env, url, json);
    if (path === "teams" && request.method === "GET") return teamsGet(env, url, json);
    if (path === "match-state" && request.method === "GET") return matchState(env, url, json);
    if (path === "match-fill" && request.method === "POST") return matchFill(env, request, json);
    if (path === "breakouts" && request.method === "GET") return breakoutsGet(env, url, json);
    if ((path === "norms" || path === "pline-totals") && request.method === "GET") return crawlerGet(path, env, url, request, json);
    if (request.method !== "GET" || !ALLOWED.has(path)) return json(JSON.stringify({ error: "not allowed" }), 404);

    const ver = url.searchParams.get("v");
    url.searchParams.delete("v");
    const pid = PER_PLAYER.has(path) ? url.searchParams.get("pid") : null;
    url.searchParams.delete("pid");
    const target = UPSTREAM + path + (url.searchParams.toString() ? "?" + url.searchParams : "");
    if (pid) return onePlayer(target, pid, Number(url.searchParams.get("season")) < seasonNow(), ctx);
    const kv = env && env.TP_CACHE && ver && VERSIONED.has(path) ? env.TP_CACHE : null;
    const key = kv ? path + "?" + url.searchParams + "&v=" + ver : null;

    if (kv) {
      const hit = await kv.get(key);
      if (hit) return json(hit, 200, { "x-cache": "hit" });
    }
    const upstream = await fetch(target, { headers: UA });
    const body = await upstream.text();
    // Spara bara riktiga protokoll (inte tomma svar eller fel)
    if (kv && upstream.ok && body.length > 50 && !body.startsWith('{"GamesUpdate":null'))
      ctx.waitUntil(kv.put(key, body, { expirationTtl: KV_TTL }));
    return json(body, upstream.status, { "x-cache": kv ? "miss" : "off", "cache-control": "public, max-age=60" });
  },
};

// Målvaktslistan (helpers/getgoalkeepers) har ett eget, annat PlayerID. Spelarens vanliga PlayerID finns
// i LinkID: 8 slumpsiffror + PlayerID + 8 slumpsiffror (kontrollerat 2026-12-14 för alla målvakter i
// U14–U20-serierna, ingen avvikelse).
const linkPid = l => { const s = String(l || ""); return /^\d{17,}$/.test(s) ? s.slice(8, -8) : ""; };

// Statistik för en spelare i en serie: hela svaret cachas, bara spelarens rader skickas till appen.
async function onePlayer(target, pid, past, ctx) {
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const key = new Request(target);
  const hit = cache ? await cache.match(key) : null;
  let body;
  if (hit) body = await hit.text();
  else {
    const up = await fetch(target, { headers: UA });
    body = await up.text();
    if (!up.ok) return json(body, up.status);
    if (cache) ctx.waitUntil(cache.put(key, new Response(body, { headers: { "cache-control": "public, max-age=" + (past ? 30 * 86400 : 3600) } })));
  }
  let players = [];
  try { players = (JSON.parse(body).Players || []).filter(p => String(p.PlayerID) === String(pid) || linkPid(p.LinkID) === String(pid)); } catch (e) {}
  return json(JSON.stringify({ Players: players }), 200, { "x-cache": hit ? "hit" : "miss" });
}

/* ---------- Karriärregistret ---------- */
// Spelarstatistik per säsong och serie för alla juniorserier, i Cloudflare D1.
//
// Fylls av det nattliga jobbet (scripts/crawl.mjs via GitHub Actions) genom POST /ingest med den
// hemliga nyckeln INGEST_KEY. Appen läser en spelares alla rader med GET /career?pid=<PlayerID>.
// Inga namn sparas: bara spelar-ID, säsong, serie, lag (förkortning), födelseår, födelsekvartal (aldrig
// datumet), position (F/D/G) och siffror.
//
// Gratisplanen för D1: 100 000 skrivna rader och 5 miljoner lästa rader per dygn, 500 MB.
// Tabellen stats har spelar-ID först i primärnyckeln, så en karriär läses utan att söka igenom
// tabellen. En rad skrivs bara om siffrorna ändrats (pågående säsong skickas om varje natt, och
// D1 räknar bara rader som faktiskt skrivs). Rader tas aldrig bort.
// Uppmätt 2026-12-14 (säsongen 2025–26 lokalt): 260 juniorserier, 66 000 rader, 15 000 spelare, 3 MB.
//
// Serier som inte publicerar spelarstatistik men har matchprotokoll (U13 under säsongen) får en rad
// per spelare och match i glines (räknad ur protokoll och laguppställning, scripts/protocol.mjs).
// games håller reda på vilka matcher som finns (fingeravtryck: status, resultat, avgörande).
// career summerar glines per serie och lag, och de raderna används bara där stats saknar serien.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stats (pid INTEGER NOT NULL, season INTEGER NOT NULL, ssid INTEGER NOT NULL, tid INTEGER NOT NULL,
     team TEXT, gp INTEGER, g INTEGER, a INTEGER, u INTEGER, yob INTEGER, PRIMARY KEY (pid, season, ssid, tid)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS series (season INTEGER NOT NULL, ssid INTEGER NOT NULL, name TEXT, level TEXT, n INTEGER,
     hash TEXT, at INTEGER, PRIMARY KEY (season, ssid)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS seasons (season INTEGER PRIMARY KEY, done INTEGER, n INTEGER, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS games (season INTEGER NOT NULL, gid INTEGER NOT NULL, ssid INTEGER, fp TEXT, at INTEGER,
     PRIMARY KEY (season, gid)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS glines (pid INTEGER NOT NULL, gid INTEGER NOT NULL, season INTEGER, ssid INTEGER, tid INTEGER,
     team TEXT, mv INTEGER, g INTEGER, a INTEGER, u INTEGER, gin INTEGER, gga INTEGER, gsv INTEGER, PRIMARY KEY (pid, gid)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS norms (season INTEGER NOT NULL, k TEXT NOT NULL, n INTEGER, d TEXT, at INTEGER,
     PRIMARY KEY (season, k)) WITHOUT ROWID`,
];
// Kolumner som lagts till efteråt (version 2 av registret): position (F/D/G) och födelsekvartal (1–4).
// Födelsedatumet sparas aldrig, bara kvartalet. ALTER ger fel om kolumnen redan finns, därför en i taget.
const COLUMNS = ["ALTER TABLE stats ADD COLUMN pos TEXT", "ALTER TABLE stats ADD COLUMN q INTEGER", "ALTER TABLE seasons ADD COLUMN v INTEGER"];
const PER_LINE_STMT = 7; // matchrader per INSERT (13 parametrar per rad)
const PER_STMT = 8; // rader per INSERT (12 parametrar per rad, D1 tillåter 100 parametrar per fråga)

const schemaReady = new WeakSet();
/* Spelare som inte vill finnas i registret (tabellen hidden, se matchFill) */
const hiddenSet = async db => { try { return new Set(((await db.prepare("SELECT pid FROM hidden").all()).results || []).map(x => x.pid)); } catch (e) { return new Set(); } };
async function ensureSchema(db) {
  if (schemaReady.has(db)) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  for (const c of COLUMNS) { try { await db.prepare(c).run(); } catch (e) { /* finns redan */ } }
  schemaReady.add(db);
}

const out = (json, body, status = 200) => json(JSON.stringify(body), status);

/* Vissa nivåer (t.ex. U14 Valkoinen och Sininen 2025–26) ger hela nivåns spelarlista i varje delserie,
   med alla nivåns matcher (även medaljmatcherna). Sådana delserier har samma hash (agg). Spelarens rad
   ur den listan räknas en gång, med nivåns namn, och ersätter spelarens andra rader på samma nivå i
   samma lag (de ingår redan i nivåns siffror). Samma regel finns i appen (careerTotals). */
export function levelTotals(rows) {
  const keep = new Map(), lv = new Set();
  rows.filter(x => x.agg).sort((a, b) => a.ssid - b.ssid).forEach(x => {
    const k = x.season + "|" + x.h + "|" + x.tid;
    if (keep.has(k)) return;
    keep.set(k, { ...x, sn: x.lv || x.sn, agg: 1 });
    if (x.lv) lv.add(x.season + "|" + x.tid + "|" + x.lv);
  });
  const rest = rows.filter(x => !x.agg && !(x.lv && lv.has(x.season + "|" + x.tid + "|" + x.lv)));
  return [...keep.values(), ...rest].map(({ h, agg, ...x }) => (agg ? { ...x, agg: 1 } : x));
}

/* ---------- Jämförelse med jämnåriga (percentiler) och genombrott ----------
   Jämförelsegrupp: samma säsong och nivå (LevelName) och samma födelseår, och samma position (forward
   eller back) där serielistan anger den (bara de högsta nivåerna). En spelares säsong på en nivå är
   summan över nivåns delserier (alkusarja, jatkosarja, mitalipelit …). Med i gruppen: minst MIN_GP
   matcher, inte målvakt. En grupp används när den har minst MIN_N spelare, annars den större gruppen
   (utan position, sedan hela nivån). Percentil = andelen i gruppen med lägre värde + halva andelen med
   samma värde (0–100). Värden per match gånger 100, avrundade, så att gruppen och spelaren räknas lika.
   Genombrott: se breakouts. Analys 2026-12-16 (säsongerna 2024–25 och 2025–26):
   nivåernas namn byts mellan säsongerna, och en omräkning mellan nivåer hade för stora fel (median 26 %),
   därför jämförs bara inom gruppen.
   Används både av det nattliga jobbet (scripts/crawl.mjs, räknar grupperna) och av /career. */
export const MIN_GP = 5, MIN_N = 30, BRK_GP = 8, BRK_JUMP = 30, BRK_MIN = 70;
export const roleOf = r => ({ H: "F", P: "D", MV: "G" })[String(r || "").trim().toUpperCase()] || "";
export const quarterOf = d => { const m = String(d || "").match(/^\d{4}-(\d{2})-/), n = m ? Number(m[1]) : 0; return n >= 1 && n <= 12 ? Math.ceil(n / 3) : 0; };

/* rows: {pid, season, ssid, tid, team, lv, gp, g, a, u, yob, pos, q, src?, gg?} efter levelTotals.
   Rader ur matchprotokollen (src "p") räknar bara matcherna som utespelare, och spelaren räknas som
   målvakt (G) om hälften av matcherna var som målvakt. */
export function levelSeasons(rows) {
  const M = new Map();
  for (const r of rows) {
    const lv = String(r.lv || "").trim();
    if (!lv) continue;
    const p = r.src === "p", gp = Math.max(0, (r.gp || 0) - (p ? r.gg || 0 : 0));
    const pos = p ? ((r.gg || 0) * 2 > (r.gp || 0) ? "G" : "") : r.pos || "";
    const k = r.pid + "|" + r.season + "|" + lv;
    let x = M.get(k);
    if (!x) M.set(k, x = { pid: r.pid, season: r.season, lv, gp: 0, g: 0, a: 0, u: 0, yob: 0, q: 0, pn: {}, best: null, src: "p" });
    x.gp += gp; x.g += r.g || 0; x.a += r.a || 0; x.u += r.u || 0;
    if (r.yob > 0) x.yob = r.yob;
    if (r.q > 0) x.q = r.q;
    if (pos) x.pn[pos] = (x.pn[pos] || 0) + (r.gp || 0) + 1;
    if (!p) x.src = "";
    if (!x.best || gp > x.best.gp) x.best = { gp, ssid: r.ssid, tid: r.tid, team: r.team || "" };
  }
  return [...M.values()].map(({ pn, best, ...x }) => {
    const pos = Object.keys(pn).sort((a, b) => pn[b] - pn[a])[0] || "";
    return { ...x, pos, ssid: best.ssid, tid: best.tid, team: best.team };
  });
}
export const cohortKeys = x => [x.yob && (x.pos === "F" || x.pos === "D") ? x.lv + "|" + x.yob + "|" + x.pos : "", x.yob ? x.lv + "|" + x.yob + "|" : "", x.lv + "||"].filter(Boolean);
const per = (n, gp) => Math.round((100 * n) / gp);
const metrics = x => ({ p: per(x.g + x.a, x.gp), g: per(x.g, x.gp), a: per(x.a, x.gp) });
const counts = x => x.gp >= MIN_GP && x.pos !== "G";
/* Grupperna för en säsong: {k: {n, p:[sorterade], g:[…], a:[…]}}, bara grupper med minst MIN_N spelare */
export function buildNorms(seasons) {
  const C = new Map();
  for (const x of seasons) {
    if (!counts(x)) continue;
    const m = metrics(x);
    for (const k of cohortKeys(x)) {
      let c = C.get(k);
      if (!c) C.set(k, c = { p: [], g: [], a: [] });
      c.p.push(m.p); c.g.push(m.g); c.a.push(m.a);
    }
  }
  const out = {}, num = (a, b) => a - b;
  for (const [k, c] of C) if (c.p.length >= MIN_N) out[k] = { n: c.p.length, p: c.p.sort(num), g: c.g.sort(num), a: c.a.sort(num) };
  return out;
}
export const pctIn = (arr, v) => { let lo = 0, eq = 0; for (const y of arr) { if (y < v) lo++; else if (y === v) eq++; } return arr.length ? Math.round((100 * (lo + eq / 2)) / arr.length) : 0; };
/* Spelarens percentiler på en nivå, eller null (för få matcher, målvakt, ingen grupp) */
export function pctFor(x, norms) {
  if (!counts(x)) return null;
  const k = cohortKeys(x).find(c => norms[c]);
  if (!k) return null;
  const c = norms[k], m = metrics(x);
  return { ck: k.endsWith("||") ? "lv" : k.endsWith("|") ? "yob" : "pos", n: c.n, p: pctIn(c.p, m.p), g: pctIn(c.g, m.g), a: pctIn(c.a, m.a) };
}
/* Varje spelares huvudnivå under säsongen (flest matcher) med percentil: Map pid → {x, p} */
export function seasonPct(seasons, norms) {
  const best = new Map();
  for (const x of seasons) {
    const p = pctFor(x, norms);
    if (!p) continue;
    const o = best.get(x.pid);
    if (!o || x.gp > o.x.gp) best.set(x.pid, { x, p });
  }
  return best;
}
/* Kompakt form för nästa säsongs genombrott: {pid: [percentil, matcher, nivå, 1 = jämfört med jämnåriga]} */
export const ppTable = best => Object.fromEntries([...best].map(([pid, { x, p }]) => [pid, [p.p, x.gp, x.lv, p.ck === "lv" ? 0 : 1]]));
/* Genombrott. Percentilen ändras av sig själv när spelaren byter nivå (U20 SM-sarja → Mestis gav i
   median +29, U18 Suomi-sarja → SM-sarja −56) och dras mot mitten (förra percentilen under 25: median +17,
   över 75: −11; analys 2025 → 2026, 9 170 spelare). Därför jämförs ökningen med den förväntade: medianen
   för spelare med samma nivåbyte och liknande percentil förra säsongen (fyra steg om 25), annars samma
   nivåbyte, annars samma byte av åldersklass (U-talet, t.ex. U15 → U13 = två klasser ned) med och utan
   percentilsteget, annars bara percentilsteget (minst 10 spelare i jämförelsen). Utan åldersklassen
   hamnade spelare som spelat i en äldre klass förra säsongen och nu spelar i sin egen överst. Genombrott = minst BRK_JUMP över
   det förväntade och minst BRK_MIN nu (ca 6 % av spelarna med minst BRK_GP matcher båda säsongerna).
   Ger [pid, nivå, födelseår, position, ssid, tid, lag, matcher, mål, assist, percentil, förra percentilen,
   förra nivån, förväntad ändring, 1 = räknat ur matchprotokollen], störst ökning över det förväntade först. */
export function breakouts(best, prev) {
  const pairs = [];
  for (const [pid, { x, p }] of best) {
    const o = prev && prev[pid];
    // Bara percentiler mot jämnåriga båda säsongerna: en spelare som spelat i en äldre klass jämfördes förra
    // säsongen med hela nivån (äldre spelare) och får annars ett skenbart genombrott i sin egen årskull.
    if (o && x.gp >= BRK_GP && o[1] >= BRK_GP && p.ck !== "lv" && o[3] !== 0) pairs.push({ pid: Number(pid), x, p: p.p, o0: o[0], ol: o[2], d: p.p - o[0] });
  }
  const step = v => Math.min(3, Math.floor(v / 25)), age = lv => { const m = String(lv || "").match(/^[UN]\s?(\d+)/i); return m ? Number(m[1]) : 0; };
  const du = z => (age(z.x.lv) && age(z.ol) ? age(z.x.lv) - age(z.ol) : "?");
  const keys = z => ["t|" + z.ol + ">" + z.x.lv + "|" + step(z.o0), "t|" + z.ol + ">" + z.x.lv, "u|" + du(z) + "|" + step(z.o0), "u|" + du(z), "b|" + step(z.o0)];
  const G = new Map();
  pairs.forEach(z => keys(z).forEach(k => { if (!G.has(k)) G.set(k, []); G.get(k).push(z.d); }));
  const med = L => [...L].sort((a, b) => a - b)[L.length >> 1];
  const expect = z => { for (const k of keys(z)) { const L = G.get(k); if (L && L.length >= 10) return med(L); } return 0; };
  const out = [];
  for (const z of pairs) {
    const e = expect(z);
    if (z.p >= BRK_MIN && z.d - e >= BRK_JUMP)
      out.push([z.pid, z.x.lv, z.x.yob, z.x.pos, z.x.ssid, z.x.tid, z.x.team, z.x.gp, z.x.g, z.x.a, z.p, z.o0, z.ol, e, z.x.src === "p" ? 1 : 0]);
  }
  return out.sort((a, b) => b[10] - b[11] - b[13] - (a[10] - a[11] - a[13]) || b[10] - a[10] || a[0] - b[0]);
}

/* GET /career?pid= : spelarens alla rader och vilka säsonger registret täcker */
async function career(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  const pid = Number(url.searchParams.get("pid"));
  if (!Number.isInteger(pid) || pid <= 0) return out(json, { error: "pid" }, 400);
  try {
    await ensureSchema(env.DB);
    const [r, s] = await env.DB.batch([
      env.DB.prepare(`SELECT s.season, s.ssid, s.tid, s.team, s.gp, s.g, s.a, s.u, s.yob, s.pos, s.q, r.name AS sn, TRIM(COALESCE(r.level, '')) AS lv,
          (COALESCE(r.hash, '') <> '' AND EXISTS (SELECT 1 FROM series o WHERE o.season = r.season AND o.hash = r.hash AND o.ssid <> r.ssid)) AS agg, r.hash AS h
        FROM stats s LEFT JOIN series r ON r.season = s.season AND r.ssid = s.ssid WHERE s.pid = ?`).bind(pid),
      env.DB.prepare("SELECT season, done, n, at, v FROM seasons"),
    ]);
    const rows = levelTotals(r.results || []);
    // Rader ur matchprotokollen (serier utan publicerad statistik). Tabellen saknas innan något matats in.
    let p = [];
    try {
      p = (await env.DB.prepare(`SELECT l.season, l.ssid, l.tid, MAX(l.team) AS team, COUNT(*) AS gp, SUM(l.g) AS g, SUM(l.a) AS a,
          SUM(l.u) AS u, SUM(l.mv) AS gg, SUM(l.gin) AS gpl, SUM(l.gga) AS gga, SUM(l.gsv) AS gsv, MAX(r.name) AS sn, MAX(TRIM(COALESCE(r.level, ''))) AS lv
        FROM glines l LEFT JOIN series r ON r.season = l.season AND r.ssid = l.ssid WHERE l.pid = ? GROUP BY l.season, l.ssid, l.tid`).bind(pid).all()).results || [];
    } catch (e) { p = []; }
    const has = new Set(rows.map(x => x.season + ":" + x.ssid));
    p.filter(x => !has.has(x.season + ":" + x.ssid)).forEach(x => rows.push({ ...x, yob: 0, src: "p", gq: 1 }));
    const pct = await playerPct(env.DB, pid, rows);
    const q = Math.max(0, ...rows.map(x => Number(x.q) || 0));
    rows.forEach(x => { delete x.pos; delete x.q; });
    return json(JSON.stringify({ rows, seasons: (s.results || []).map(({ v, ...x }) => (x.season <= OLD_LAST && !(v >= OLD_V) ? { ...x, done: 0 } : x)), pct, q }), 200, { "cache-control": "public, max-age=300" });
  } catch (e) {
    // Tabellerna finns inte ännu (inget har matats in)
    return out(json, { rows: [], seasons: [] });
  }
}

/* Spelarens percentiler per säsong och nivå (grupperna räknas av det nattliga jobbet, tabellen norms).
   Rader ur protokollen saknar födelseår: födelseåret tas från spelarens andra rader. */
async function playerPct(db, pid, rows) {
  const yob = Math.max(0, ...rows.map(x => Number(x.yob) || 0));
  const L = levelSeasons(rows.map(x => ({ ...x, pid, yob: Number(x.yob) || yob }))).filter(x => x.gp >= MIN_GP && x.pos !== "G");
  if (!L.length) return [];
  const want = [...new Set(L.flatMap(x => cohortKeys(x).map(k => x.season + "\t" + k)))].slice(0, 90);
  let got = [];
  try {
    const res = await db.batch(want.map(w => { const [season, k] = w.split("\t"); return db.prepare("SELECT season, k, n, d FROM norms WHERE season = ? AND k = ?").bind(Number(season), k); }));
    got = res.flatMap(r => r.results || []);
  } catch (e) { return []; }
  const N = {};
  got.forEach(r => { try { (N[r.season] = N[r.season] || {})[r.k] = JSON.parse(r.d); } catch (e) {} });
  // p, pg, pa = percentil för poäng, mål och assist per match; g och a = spelarens mål och assist
  return L.map(x => { const p = pctFor(x, N[x.season] || {}); return p && { season: x.season, lv: x.lv, yob: x.yob, pos: x.pos, gp: x.gp, g: x.g, a: x.a, ck: p.ck, n: p.n, p: p.p, pg: p.g, pa: p.a }; })
    .filter(Boolean).sort((a, b) => b.season - a.season || b.gp - a.gp);
}

/* GET /breakouts?season= : säsongens genombrott (ingen nyckel, inga namn) */
async function breakoutsGet(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  const season = Number(url.searchParams.get("season"));
  if (!Number.isInteger(season)) return out(json, { error: "season" }, 400);
  try {
    const hid = await hiddenSet(env.DB);
    const r = await env.DB.prepare("SELECT d, at FROM norms WHERE season = ? AND k = '~brk'").bind(season).first();
    return json(JSON.stringify({ season, at: r ? r.at : 0, list: r ? (JSON.parse(r.d).list || []).filter(x => !hid.has(x[0])) : [] }), 200, { "cache-control": "public, max-age=900" });
  } catch (e) { return out(json, { season, at: 0, list: [] }); }
}

/* Bara för det nattliga jobbet (nyckeln krävs):
   GET /norms?season=&k=   en rad ur norms (t.ex. ~pp: förra säsongens percentiler till genombrotten)
   GET /pline-totals?season=  summor per spelare, serie och lag ur matchprotokollen (serier utan statistik) */
async function crawlerGet(path, env, url, request, json) {
  if (!env || !env.DB || !env.INGEST_KEY) return out(json, { error: "no register" }, 404);
  if (request.headers.get("x-ingest-key") !== env.INGEST_KEY) return out(json, { error: "forbidden" }, 403);
  await ensureSchema(env.DB);
  const season = Number(url.searchParams.get("season"));
  if (path === "norms") {
    const r = await env.DB.prepare("SELECT n, d, at FROM norms WHERE season = ? AND k = ?").bind(season, String(url.searchParams.get("k") || "")).first();
    return out(json, r ? { n: r.n, d: JSON.parse(r.d), at: r.at } : { d: null });
  }
  const r = await env.DB.prepare(`SELECT l.pid, l.ssid, l.tid, MAX(l.team) AS team, COUNT(*) AS gp, SUM(l.g) AS g, SUM(l.a) AS a, SUM(l.u) AS u, SUM(l.mv) AS gg,
      MAX(TRIM(COALESCE(r.level, ''))) AS lv FROM glines l LEFT JOIN series r ON r.season = l.season AND r.ssid = l.ssid
      WHERE l.season = ? GROUP BY l.pid, l.ssid, l.tid`).bind(season).all();
  return out(json, { rows: (r.results || []).map(x => [x.pid, x.ssid, x.tid, x.team, x.gp, x.g, x.a, x.u, x.gg, x.lv]) });
}

/* GET /crawl-state?season= : vilka serier som redan finns (för det nattliga jobbet) */
async function crawlState(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  await ensureSchema(env.DB);
  const season = Number(url.searchParams.get("season"));
  const [a, b, c, d] = await env.DB.batch([
    env.DB.prepare("SELECT ssid, hash FROM series WHERE season = ?").bind(season),
    env.DB.prepare("SELECT season, done, n, at, v FROM seasons WHERE season = ?").bind(season),
    env.DB.prepare("SELECT gid, fp FROM games WHERE season = ?").bind(season),
    env.DB.prepare("SELECT COUNT(*) AS n FROM norms WHERE season = ?").bind(season),
  ]);
  return out(json, { series: (a.results || []).map(x => [x.ssid, x.hash]), season: (b.results || [])[0] || null,
    games: (c.results || []).map(x => [x.gid, x.fp]), norms: ((d.results || [])[0] || {}).n || 0 });
}

/* POST /ingest : en serie ({season, ssid, name, level, hash, rows:[[pid,tid,team,gp,g,a,u,yob,pos,q]]}), pos = F/D/G, q = födelsekvartal,
   matcher ur protokollen ({season, ssid, games:[{gid, fp, old, lines:[[pid,tid,team,mv,g,a,u,gin,gga,gsv]]}]})
   eller en färdig säsong ({season, done:1, n}). Kräver headern x-ingest-key. */
async function ingest(env, request, json) {
  if (!env || !env.DB || !env.INGEST_KEY) return out(json, { error: "no register" }, 404);
  if (request.headers.get("x-ingest-key") !== env.INGEST_KEY) return out(json, { error: "forbidden" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return out(json, { error: "json" }, 400); }
  const season = Number(b && b.season);
  if (!Number.isInteger(season) || season < 2000) return out(json, { error: "season" }, 400);
  await ensureSchema(env.DB);
  const db = env.DB, now = Date.now();
  if (b.done) {
    await db.prepare("INSERT OR REPLACE INTO seasons (season, done, n, at, v) VALUES (?, 1, ?, ?, ?)").bind(season, Number(b.n) || 0, now, Number(b.v) || 1).run();
    return out(json, { ok: true, written: 1 });
  }
  const hid = await hiddenSet(db);
  if (hid.size) {
    if (Array.isArray(b.rows)) b.rows = b.rows.filter(r => !Array.isArray(r) || !hid.has(Number(r[0])));
    if (Array.isArray(b.games)) b.games.forEach(g => { if (g && Array.isArray(g.lines)) g.lines = g.lines.filter(r => !Array.isArray(r) || !hid.has(Number(r[0]))); });
    if (b.norms && b.norms["~pp"]) hid.forEach(pid => { delete b.norms["~pp"][pid]; });
  }
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const written = res => { const w = res.reduce((n, r) => n + (r && r.meta && Number.isFinite(r.meta.rows_written) ? r.meta.rows_written : NaN), 0); return Number.isFinite(w) ? w : null; };
  /* Jämförelsegrupper, percentiler (~pp) och genombrott (~brk): {season, norms:{k:{…}}}. normsDone = jobbets
     starttid: grupper från tidigare körningar som inte skickats nu tas bort. */
  if (b.norms && typeof b.norms === "object") {
    const ks = Object.keys(b.norms).slice(0, 60);
    const res = ks.length ? await db.batch(ks.map(k => db.prepare("INSERT OR REPLACE INTO norms (season, k, n, d, at) VALUES (?, ?, ?, ?, ?)")
      .bind(season, String(k).slice(0, 120), Number(b.norms[k] && b.norms[k].n) || 0, JSON.stringify(b.norms[k]), Number(b.at) || now))) : [];
    return out(json, { ok: true, written: written(res) ?? ks.length });
  }
  if (b.normsDone) {
    const r = await db.prepare("DELETE FROM norms WHERE season = ? AND at < ?").bind(season, Number(b.normsDone)).run();
    return out(json, { ok: true, written: (r && r.meta && r.meta.rows_written) || 0 });
  }
  const ssid = Number(b.ssid);
  if (!Number.isInteger(ssid) || ssid <= 0) return out(json, { error: "ssid" }, 400);
  if (Array.isArray(b.games)) {
    const stmts = [];
    let n = 0;
    for (const gm of b.games.slice(0, 50)) {
      const gid = Number(gm && gm.gid);
      if (!Number.isInteger(gid) || gid <= 0) continue;
      // Ändrad match (rättat resultat): ta bort de gamla raderna först (sällsynt, läser hela tabellen)
      if (gm.old) stmts.push(db.prepare("DELETE FROM glines WHERE gid = ? AND season = ?").bind(gid, season));
      const L = (Array.isArray(gm.lines) ? gm.lines : []).filter(r => Array.isArray(r) && Number(r[0]) > 0)
        .map(r => [num(r[0]), gid, season, ssid, num(r[1]), String(r[2] || "").slice(0, 40), num(r[3]), num(r[4]), num(r[5]), num(r[6]), num(r[7]), num(r[8]), num(r[9])]);
      for (let i = 0; i < L.length; i += PER_LINE_STMT) {
        const part = L.slice(i, i + PER_LINE_STMT);
        stmts.push(db.prepare("INSERT OR REPLACE INTO glines (pid, gid, season, ssid, tid, team, mv, g, a, u, gin, gga, gsv) VALUES " +
          part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")).bind(...part.flat()));
      }
      stmts.push(db.prepare("INSERT OR REPLACE INTO games (season, gid, ssid, fp, at) VALUES (?, ?, ?, ?, ?)").bind(season, gid, ssid, String(gm.fp || ""), now));
      n += L.length + 1;
    }
    const res = stmts.length ? await db.batch(stmts) : [];
    return out(json, { ok: true, written: written(res) ?? n });
  }
  const rows = (Array.isArray(b.rows) ? b.rows : [])
    .filter(r => Array.isArray(r) && Number(r[0]) > 0)
    .map(r => [num(r[0]), season, ssid, num(r[1]), String(r[2] || "").slice(0, 40), num(r[3]), num(r[4]), num(r[5]), num(r[6]), num(r[7]),
      /^[FDG]$/.test(r[8]) ? r[8] : "", Math.min(4, Math.max(0, num(r[9])))]);
  const stmts = [db.prepare("INSERT OR REPLACE INTO series (season, ssid, name, level, n, hash, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(season, ssid, String(b.name || "").slice(0, 120), String(b.level || "").slice(0, 60), rows.length, String(b.hash || ""), now)];
  for (let i = 0; i < rows.length; i += PER_STMT) {
    const part = rows.slice(i, i + PER_STMT);
    stmts.push(db.prepare("INSERT INTO stats (pid, season, ssid, tid, team, gp, g, a, u, yob, pos, q) VALUES " + part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ") +
      " ON CONFLICT (pid, season, ssid, tid) DO UPDATE SET team = excluded.team, gp = excluded.gp, g = excluded.g, a = excluded.a, u = excluded.u, yob = excluded.yob, pos = excluded.pos, q = excluded.q" +
      " WHERE stats.gp IS NOT excluded.gp OR stats.g IS NOT excluded.g OR stats.a IS NOT excluded.a OR stats.u IS NOT excluded.u OR stats.team IS NOT excluded.team OR stats.yob IS NOT excluded.yob" +
      " OR stats.pos IS NOT excluded.pos OR stats.q IS NOT excluded.q")
      .bind(...part.flat()));
  }
  const res = await db.batch(stmts);
  // rows_written från D1 (rader som faktiskt skrevs), annars antal skickade rader
  return out(json, { ok: true, written: written(res) ?? rows.length + 1 });
}

/* ---------- Matchregistret ----------
   En rad per spelad match: protokollet och laguppställningen i kompakt form, komprimerat (gzip + base64,
   ca 1,2 kB). Inga namn (spelare, målvakter, domare), inga födelsedatum och inga bilder: spelarna finns bara
   som spelar-ID och tröjnummer. Appen hämtar namnen från tulospalvelu när de behövs.

   Workern hämtar, rensar och sparar matchen själv (fillGame). Inget som skickas in utifrån sparas, utom
   uppgifter ur spelschemat från det nattliga jobbet (med nyckeln), som behövs för U11–U12 där protokollet
   är dolt. Det öppna anropet /match sparar bara matcher med protokoll, eftersom lag, resultat och serie då
   finns i själva protokollet.

   Appen packar upp matchen till samma form som tulospalvelus egna svar (unpackGame, samma kod i
   src/filapp/js/075-register.js), så att alla räkneregler är desamma vart matchen än hämtats ifrån.
   Skrivna rader i D1: 4 för en ny match (raden + tre index), 1 när en match uppdateras. */
export const MATCH_V = 1; // höj när packGame ändras: det nattliga jobbet hämtar om matcherna
const MATCH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS matches (season INTEGER NOT NULL, gid INTEGER NOT NULL, ssid INTEGER, d TEXT, h INTEGER, a INTEGER,
     fp TEXT, v INTEGER, hash TEXT, at INTEGER, tr INTEGER, tv INTEGER, z TEXT, PRIMARY KEY (season, gid)) WITHOUT ROWID`, // tr = träningsmatch, tv = TV_*
  "CREATE INDEX IF NOT EXISTS matches_h ON matches (season, h)",
  "CREATE INDEX IF NOT EXISTS matches_a ON matches (season, a)",
  "CREATE INDEX IF NOT EXISTS matches_s ON matches (season, ssid)",
  // Vilka serier som är klara (hash = seriens spelade matcher) och resultatet av kontrollen mot förbundets summor
  `CREATE TABLE IF NOT EXISTS match_series (season INTEGER NOT NULL, ssid INTEGER NOT NULL, hash TEXT, n INTEGER, ok INTEGER, chk INTEGER,
     at INTEGER, PRIMARY KEY (season, ssid)) WITHOUT ROWID`,
  // Spelare som bett om att inte finnas i registret
  // Läggs in för hand i Cloudflare (D1 → Console): INSERT INTO hidden (pid, at) VALUES (<spelar-ID>, 0)
  // Nästa natt tar jobbet bort spelarens rader och ID:t ur matcherna (at = när det gjordes).
  "CREATE TABLE IF NOT EXISTS hidden (pid INTEGER PRIMARY KEY, at INTEGER)",
  // Lagregistret: en rad per serie, t = [[lag-ID, lag, förening, ort]] (scripts/teams.mjs). ssid 0 = när alla nivåer gicks igenom
  `CREATE TABLE IF NOT EXISTS teams (season INTEGER NOT NULL, ssid INTEGER NOT NULL, lv TEXT, sn TEXT, t TEXT, at INTEGER,
     PRIMARY KEY (season, ssid)) WITHOUT ROWID`,
];
const matchReady = new WeakSet();
async function ensureMatches(db) {
  if (matchReady.has(db)) return;
  await db.batch(MATCH_SCHEMA.map(s => db.prepare(s)));
  matchReady.add(db);
}

const I = v => Number(v) || 0, STR = v => String(v ?? "").trim();
const isoDate = d => { const m = STR(d).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : STR(d).slice(0, 10); };
const trim0 = a => { let n = a.length; while (n && (a[n - 1] === 0 || a[n - 1] === "" || a[n - 1] == null)) n--; return a.slice(0, n); };
const GKT = { GK_start: "s", GK_change: "c", GK_out: "o", GK_in: "i", Timeout: "t" };
/* Uppgifterna om matchen ur protokollet (samma fält som spelschemats rad i helpers/getgames), eller null */
export function metaOf(rep) {
  const u = rep && Array.isArray(rep.GamesUpdate) && rep.GamesUpdate[0];
  if (!u || !u.HomeTeam || !u.AwayTeam) return null;
  return { GameID: u.Id, SubSerieID: u.SubSerieID, SubSerieName: u.SubSerieName, LevelName: u.LevelName, GameDate: u.StartDate, GameTime: u.StartTime,
    HomeTeam: u.HomeTeam.Id, AwayTeam: u.AwayTeam.Id, HomeTeamAbbrv: u.HomeTeam.Name, AwayTeamAbbrv: u.AwayTeam.Name, HomeGoals: u.HomeTeam.Goals, AwayGoals: u.AwayTeam.Goals,
    GameStatus: u.GameStatus, FinishedType: u.FinishedType, GameEffTime: u.GameTime, RinkName: u.Arena, Spectator: u.Spectators, SmallAreaGame: 0, DeniedStats: 0, DeniedResults: 0 };
}
/* Samma fingeravtryck som appens tpFp */
export const matchFp = g => [g.GameStatus, g.HomeGoals, g.AwayGoals, g.FinishedType].join("-");
/* Match utan namn. Bara uppräknade fält tas med, så ett nytt fält hos tulospalvelu kan aldrig följa med av misstag. */
export function packGame(g, rep, sum, hidden, lt) {
  const T = [g.HomeTeam, g.AwayTeam], side = id => (id === T[0] ? 0 : id === T[1] ? 1 : -1);
  const ps = (rep && rep.PeriodSummary) || {}, col = (a, k) => (Array.isArray(a) ? a : []).map(x => STR((x || {})[k]));
  const goals = v => (typeof v === "number" ? v : -1); // -1 = ställningen saknas (0 klipps bort i slutet av raden)
  const ev = ((rep && rep.GameLogsUpdate) || []).map(l => {
    const s = side(l.TeamId), p = I(l.Period), t = I(l.GameTime);
    if (l.Type === "Goal") return trim0(["g", s, p, t, STR(l.Key), I(l.ScorerJersey), I(l.FirstAssistJersey), I(l.SecondAssistJersey), STR(l.GoalType),
      goals(l.HomeTeamGoals), goals(l.AwayTeamGoals), STR(l.Plus), STR(l.Minus), STR(l.GoalSpecialTypeEN)]);
    if (l.Type === "Penalty") return trim0(["u", s, p, t, STR(l.Key), I(l.Jersey), I(l.PenaltyMinutesNumber), STR(l.PenaltyReasonsFI), STR(l.PenaltyReasonsEN)]);
    return GKT[l.Type] ? trim0([GKT[l.Type], s, p, t, I(l.GoalkeeperJersey), I(l.PreviousGoalkeeperJersey)]) : null;
  }).filter(Boolean);
  const ro = r => ((r && r.Players) || []).map(x => {
    const pid = I(x.PersonID);
    return trim0([hidden && hidden.has(pid) ? 0 : pid, I(x.JerseyNr), STR(x.RoleAbbrv), I(x.Goals), I(x.Assists), I(x.PenMin), I(x.GA), I(x.Saves), I(x.Shots), I(x.WinFO), I(x.LossFO), I(x.Toi), I(x.Shifts), I(x.TimeOnIce)]);
  });
  const pg = (g.PeriodSummary || {}).PeriodGoals || {}, H = Array.isArray(pg.Home) ? pg.Home : [], A = Array.isArray(pg.Away) ? pg.Away : [];
  return {
    v: MATCH_V,
    m: { i: I(g.GameID), ss: I(g.SubSerieID), sn: STR(g.SubSerieName), lv: STR(g.LevelName), d: isoDate(g.GameDate), t: STR(g.GameTime).slice(0, 5), h: [T[0], STR(g.HomeTeamAbbrv)], a: [T[1], STR(g.AwayTeamAbbrv)],
      s: [I(g.HomeGoals), I(g.AwayGoals)], f: I(g.FinishedType), e: I(g.GameEffTime), r: STR(g.RinkName), sp: I(g.Spectator), ...(g.SmallAreaGame ? { sa: 1 } : {}), ...(g.DeniedStats ? { ds: 1 } : {}) },
    ...(rep && rep.GamesUpdate ? { ev, ps: { n: I(ps.PlayedPeriods), g: col(ps.PeriodGoals, "Goals"), sv: col(ps.PeriodSaves, "Saves"), pim: col(ps.PeriodPenMins, "PenMins"),
      pp: col(ps.PeriodPPGoals, "PPGoals"), ppm: col(ps.PeriodPPMins, "PPMins"), sh: col(ps.PeriodSHGoals, "SHGoals") },
      gk: (rep.GoalkeeperSummary || []).map(t => [STR(t.TeamName), (t.TeamGoalkeepers || []).map(k => [I(k.GkJersey), (k.GkSaves || []).map(x => [I(x.Period), I(x.Saves)])])]) }
      : { pg: H.map((x, i) => [I(x), I(A[i])]) }),
    ro: [ro(sum && sum.HomeTeamGameRoster), ro(sum && sum.AwayTeamGameRoster)],
    ...(lt === undefined ? {} : { lt: hideLtv(lt, hidden) }),
  };
}
/* Leijonat TV:s mål och utvisningar till en match, utan namn: 0 = ingen sändning, annars
   {b: sändningens id, ss: start (ms), ev: [[g|u, sida, period, matchsekund, registrerad (ms efter start), spelar-ID, [assist-ID], extId, längd, orsak]]}.
   Behövs för klippens starttider och för U11–U12, där protokollet är dolt. Uträkningen görs i appen (ltvTimes, ltvTimeline). */
export function packLtv(b, evs) {
  const ss = Date.parse(b.streamStart) || 0, K = { GOAL: "g", PENALTY: "u" };
  return { b: STR(b.id), ss, ev: (Array.isArray(evs) ? evs : []).filter(e => e && K[e.eventType] && (e.teamType === "HOME" || e.teamType === "AWAY")).map(e =>
    trim0([K[e.eventType], e.teamType === "HOME" ? 0 : 1, I(e.period), I(e.timeInSecs), (Date.parse(e.timeStamp) || 0) - ss, I((e.actionPlayer || {}).extId),
      (e.assistingPlayers || []).map(x => I(x.extId)), I(e.extId), I(e.durationInSecs), e.eventType === "PENALTY" ? STR(e.name) : ""])) };
}
const hideLtv = (lt, hidden) => (lt && hidden && hidden.size ? { ...lt, ev: lt.ev.map(e => [...e.slice(0, 5), hidden.has(e[5]) ? 0 : e[5], (e[6] || []).map(x => (hidden.has(x) ? 0 : x)), ...e.slice(7)]) } : lt);
const LTV = "https://api.livearenasports.com/";
/* undefined = Leijonat TV svarade inte (provas igen av det nattliga jobbet) */
async function fetchLtv(gid, season) {
  const get = async (path, q) => {
    const r = await fetch(LTV + path + "?" + new URLSearchParams(q), { headers: { "site-id": "FIHA", accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("ltv " + r.status);
    const d = await r.json();
    if (!Array.isArray(d)) throw new Error("ltv");
    return d;
  };
  try {
    const b = (await get("broadcast/", { "external-broadcast-id": gid, season, "page-size": 24 })).find(x => String(x.extId) === String(gid) && !x.cancelled);
    return b ? packLtv(b, await get("match-event", { "broadcast-id": b.id, "site-id": "FIHA" })) : 0;
  } catch (e) { return undefined; }
}
const tvOf = p => (p.lt === undefined ? 0 : p.lt ? 2 : 1); // kolumnen tv: 0 = svarade inte, 1 = ingen sändning, 2 = sändning
/* Tillbaka till tulospalvelus form (utan namn): {g, rep, sum}. Samma kod finns i appen (075-register.js). */
export function unpackGame(p) {
  const m = p.m, T = [m.h[0], m.a[0]], KG = { s: "GK_start", c: "GK_change", o: "GK_out", i: "GK_in", t: "Timeout" };
  const g = { GameID: m.i, SubSerieID: m.ss, SubSerieName: m.sn, LevelName: m.lv, GameDate: m.d, GameTime: m.t ? m.t + ":00" : "", HomeTeam: T[0], AwayTeam: T[1], HomeTeamAbbrv: m.h[1], AwayTeamAbbrv: m.a[1],
    HomeGoals: m.s[0], AwayGoals: m.s[1], GameStatus: 2, FinishedType: m.f, GameEffTime: m.e, RinkName: m.r, Spectator: m.sp, SmallAreaGame: m.sa || 0, DeniedStats: m.ds || 0, DeniedResults: 0,
    ...(p.pg && p.pg.length ? { PeriodSummary: { PlayedPeriods: p.pg.length, PeriodGoals: { Home: p.pg.map(x => x[0]), Away: p.pg.map(x => x[1]) } } } : {}) };
  const obj = (a, k) => (a || []).map(x => ({ [k]: x }));
  const rep = p.ev ? {
    GamesUpdate: [{ Id: m.i, StartTime: m.t, Arena: m.r, Spectators: m.sp, FinishedType: m.f }],
    GameLogsUpdate: p.ev.map(e => {
      const b = { TeamId: T[e[1]], Period: e[2], GameTime: e[3] };
      if (e[0] === "g") return { Type: "Goal", ...b, Key: e[4] || null, ScorerJersey: e[5] || 0, FirstAssistJersey: e[6] || 0, SecondAssistJersey: e[7] || 0, GoalType: e[8] || "",
        HomeTeamGoals: e[9] === -1 ? null : e[9] || 0, AwayTeamGoals: e[10] === -1 ? null : e[10] || 0, Plus: e[11] || "", Minus: e[12] || "", GoalSpecialTypeEN: e[13] || "" };
      if (e[0] === "u") return { Type: "Penalty", ...b, Key: e[4] || null, Jersey: e[5] || 0, PenaltyMinutesNumber: e[6] || 0, PenaltyReasonsFI: e[7] || "", PenaltyReasonsEN: e[8] || "" };
      if (e[0] === "t") return { Type: KG.t, ...b };
      return { Type: KG[e[0]], ...b, GoalkeeperJersey: e[4] || 0, PreviousGoalkeeperJersey: e[5] || 0 };
    }),
    Referees: [],
    PeriodSummary: { PlayedPeriods: p.ps.n, PeriodGoals: obj(p.ps.g, "Goals"), PeriodSaves: obj(p.ps.sv, "Saves"), PeriodPenMins: obj(p.ps.pim, "PenMins"), PeriodPPGoals: obj(p.ps.pp, "PPGoals"), PeriodPPMins: obj(p.ps.ppm, "PPMins"), PeriodSHGoals: obj(p.ps.sh, "SHGoals") },
    GoalkeeperSummary: (p.gk || []).map(t => ({ TeamName: t[0], TeamGoalkeepers: t[1].map(k => ({ GkJersey: k[0], GkSaves: k[1].map(x => ({ Period: x[0], Saves: x[1] })) })) })),
  } : null;
  const ro = (L, tid) => ({ Players: (L || []).map(x => ({ PersonID: x[0], TeamID: tid, JerseyNr: x[1] || 0, RoleAbbrv: x[2] || "", Goals: x[3] || 0, Assists: x[4] || 0, PenMin: x[5] || 0, GA: x[6] || 0, Saves: x[7] || 0,
    Shots: x[8] || 0, WinFO: x[9] || 0, LossFO: x[10] || 0, Toi: x[11] || 0, Shifts: x[12] || 0, TimeOnIce: x[13] || 0 })) });
  const lt = p.lt === undefined ? undefined : !p.lt ? { b: null, evs: [] } : { b: { id: p.lt.b, streamStart: p.lt.ss ? new Date(p.lt.ss).toISOString() : null }, evs: p.lt.ev.map(e => ({
    eventType: e[0] === "g" ? "GOAL" : "PENALTY", teamType: e[1] ? "AWAY" : "HOME", period: e[2] || 0, timeInSecs: e[3] || 0, timeStamp: new Date(p.lt.ss + (e[4] || 0)).toISOString(),
    actionPlayer: { extId: String(e[5] || "") }, assistingPlayers: (e[6] || []).map(x => ({ extId: String(x) })), extId: String(e[7] || ""), durationInSecs: e[8] || 0, name: e[9] || "" })) };
  return { g, rep, sum: { HomeTeamGameRoster: ro(p.ro[0], T[0]), AwayTeamGameRoster: ro(p.ro[1], T[1]) }, lt };
}
const fnv1 = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
/* gzip + base64: raden skickas som den är till appen, som packar upp den (Workern gör inget tungt vid läsning) */
export async function zip(s) {
  const b = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let t = "";
  for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(t);
}
export async function unzip(z) {
  return new Response(new Blob([Uint8Array.from(atob(z), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

/* Hämtar en match från tulospalvelu, rensar bort namnen och sparar den. sched = raden ur spelschemat (bara
   från det nattliga jobbet), krävs när protokollet är dolt (U11–U12).
   Ger {status, row?, p?, written} där status är 200, 404 (ingen färdigspelad match) eller tulospalvelus felkod. */
const upGet = async (path, params) => {
  const r = await fetch(UPSTREAM + path + "?" + new URLSearchParams(params), { headers: UA });
  if (!r.ok) { await r.text().catch(() => ""); return { status: r.status }; }
  try { return { status: 200, d: JSON.parse(await r.text()) }; } catch (e) { return { status: 502 }; }
};
async function fillGame(db, season, gid, sched, old) {
  let rep = null, meta = sched || null;
  if (!sched || !sched.DeniedStats) {
    const r = await upGet("gamereport/getgamereportdata", { gameid: gid, season });
    if (r.status !== 200) return { status: r.status, written: 0 };
    rep = r.d;
    const m = metaOf(rep);
    if (!m && !sched) return { status: 404, written: 0 };
    // Spelschemats rad har samma uppgifter men också periodresultat och smålagsspel
    meta = m ? { ...(sched || {}), ...m } : sched;
  }
  if (!meta || I(meta.GameID) !== gid || meta.GameStatus !== 2 || meta.DeniedResults) return { status: 404, written: 0 };
  let [s, lt] = await Promise.all([upGet("game/helpers/getsummary", { gameid: gid, season, subSerieId: meta.SubSerieID, gamelength: I(meta.GameEffTime) }), fetchLtv(gid, season)]);
  // 410: matchen står i schemat utan uppgifter: laguppställningen ger fel och protokollet är tomt, eller dolt när
  // ena laget saknas i schemat (nattjobbet avgör om den provas igen)
  const bare = rep ? !metaOf(rep) : !(I(meta.HomeTeam) && I(meta.AwayTeam));
  if (s.status !== 200) return { status: s.status >= 500 && bare ? 410 : s.status, written: 0 };
  // Svarade inte Leijonat TV behålls de händelser som redan finns
  if (lt === undefined && old && old.tv) try { lt = JSON.parse(await unzip(old.z)).lt; } catch (e) { lt = undefined; }
  const p = packGame(meta, rep, s.d, await hiddenSet(db), lt), txt = JSON.stringify(p), hash = fnv1(txt), fp = matchFp(meta), now = Date.now();
  if (old && old.hash === hash && old.fp === fp && old.v === MATCH_V) {
    const r = await db.prepare("UPDATE matches SET at = ? WHERE season = ? AND gid = ?").bind(now, season, gid).run();
    return { status: 200, p, row: { ...old, at: now }, written: (r.meta && r.meta.rows_written) || 1, same: 1 };
  }
  const row = { gid, ssid: p.m.ss, d: p.m.d, h: p.m.h[0], a: p.m.a[0], fp, v: MATCH_V, hash, at: now, tr: isPractice(p.m.lv) ? 1 : 0, tv: tvOf(p), z: await zip(txt) };
  const r = await db.prepare(`INSERT INTO matches (season, gid, ssid, d, h, a, fp, v, hash, at, tr, tv, z) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (season, gid) DO UPDATE SET ssid = excluded.ssid, d = excluded.d, h = excluded.h, a = excluded.a, fp = excluded.fp, v = excluded.v, hash = excluded.hash, at = excluded.at, tr = excluded.tr, tv = excluded.tv, z = excluded.z`)
    .bind(season, gid, row.ssid, row.d, row.h, row.a, fp, MATCH_V, hash, now, row.tr, row.tv, row.z).run();
  return { status: 200, p, row, written: (r.meta && r.meta.rows_written) || 4 };
}
/* Nivåns åldersgräns ur namnet: "U15 AA" = 15. Till och med säsongen 2019–20 hette nivåerna B-nuorten, C2 AA,
   D1 AAA osv. (kontrollerat mot spelarnas födelseår). 0 = ingen juniornivå. Samma kod i appen (120-scouting.js). */
export function levelAge(name) {
  const n = String(name || "").trim(), m = n.match(/^[UN]\s?(\d+)/i);
  if (m) return Number(m[1]);
  const o = n.match(/^(Nuorten\b|B2|C2|D1|D2|E1|E2|[A-E]-(?:nuorten|tyt))/i);
  return o ? { nuorten: 20, b2: 17, c2: 15, d1: 14, d2: 13, e1: 12, e2: 11, "b-nuorten": 18, "c-nuorten": 16, "a-tyt": 20, "b-tyt": 18, "c-tyt": 16, "d-tyt": 14, "e-tyt": 12 }[o[1].toLowerCase()] || 0 : 0;
}
/* De gamla nivånamnen lästes inte före registrets version 3: de säsongerna räknas som klara först då */
export const OLD_LAST = 2020, OLD_V = 3;
/* Förbundets nivåer för träningsmatcher heter "Harjoitusottelut, U15" osv. */
export const isPractice = lv => /^\s*harj/i.test(String(lv || ""));
const ROW = "gid, ssid, d, fp, v, at, tr, z", FULLROW = ROW + ", hash, tv";
const pub = r => ({ gid: r.gid, ssid: r.ssid, d: r.d, fp: r.fp, v: r.v, at: r.at, ...(r.tr ? { tr: 1 } : {}), z: r.z });
const posInt = v => { const n = Number(v); return v !== null && v !== "" && Number.isInteger(n) && n > 0 ? n : 0; };

/* GET /matches : lagets eller seriens alla matcher (tr=1: bara träningsmatcherna). Bara läsning, inga anrop till tulospalvelu. */
async function matchesGet(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  const q = k => posInt(url.searchParams.get(k)), season = q("season"), tid = q("tid"), ssid = q("ssid");
  if (!season || (!tid && !ssid)) return out(json, { error: "season, tid/ssid" }, 400);
  await ensureMatches(env.DB);
  // INDEXED BY: utan det väljer SQLite primärnyckeln och läser hela säsongen (gratisplanen: 5 miljoner lästa rader per dygn)
  const st = tid
    ? env.DB.prepare(`SELECT ${ROW} FROM matches INDEXED BY matches_h WHERE season = ?1 AND h = ?2 UNION SELECT ${ROW} FROM matches INDEXED BY matches_a WHERE season = ?1 AND a = ?2`).bind(season, tid)
    : env.DB.prepare(`SELECT ${ROW} FROM matches INDEXED BY matches_s WHERE season = ? AND ssid = ?`).bind(season, ssid);
  let L = (await st.all()).results || [];
  if (tid && ssid) L = L.filter(x => x.ssid === ssid);
  if (q("tr")) L = L.filter(x => x.tr);
  L.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.gid - b.gid));
  return out(json, { v: MATCH_V, games: L.map(pub) });
}

/* GET /match : en match. fp = spelschemats fingeravtryck (som appen ser det). Finns matchen med samma resultat
   svarar registret. Annars, och för matcher från de senaste dagarna när raden är äldre än en timme (protokoll
   rättas ibland i efterhand), hämtas den från tulospalvelu och sparas. Samma match hämtas högst var tionde minut. */
const RECENT_MS = 4 * 864e5, REFRESH_MS = 36e5, RETRY_MS = 6e5;
async function matchGet(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  const season = posInt(url.searchParams.get("season")), gid = posInt(url.searchParams.get("gid")), fp = url.searchParams.get("fp") || "";
  if (!season || !gid) return out(json, { error: "season, gid" }, 400);
  await ensureMatches(env.DB);
  const old = await env.DB.prepare("SELECT " + FULLROW + " FROM matches WHERE season = ? AND gid = ?").bind(season, gid).first();
  const age = old ? Date.now() - old.at : Infinity;
  const need = !old || ((fp && fp !== old.fp) || old.v !== MATCH_V ? age > RETRY_MS : Date.now() - Date.parse(old.d) < RECENT_MS && age > REFRESH_MS);
  if (!need) return out(json, { v: MATCH_V, game: pub(old) });
  const r = await fillGame(env.DB, season, gid, null, old);
  if (r.status === 200) return out(json, { v: MATCH_V, game: pub(r.row) });
  return old ? out(json, { v: MATCH_V, game: pub(old) }) : out(json, { error: "upstream" }, r.status);
}

/* GET /teams?season=   {at, series:[[ssid, nivå, serie, [[lag-ID, lag, förening, ort]]]]}. Hela listan i ett svar:
   appen söker i den själv, så ingen sökning skickas hit. */
async function teamsGet(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  await ensureMatches(env.DB);
  const R = (await env.DB.prepare("SELECT ssid, lv, sn, t, at FROM teams WHERE season = ? ORDER BY ssid").bind(posInt(url.searchParams.get("season"))).all()).results || [];
  return json(`{"at":${(R.find(x => x.ssid === 0) || {}).at || 0},"series":[${R.filter(x => x.ssid).map(x => `[${x.ssid},${JSON.stringify(x.lv)},${JSON.stringify(x.sn)},${x.t}]`).join(",")}]}`, 200, { "cache-control": "no-cache" });
}

/* Bara för det nattliga jobbet.
   GET /match-state?season=        seriernas läge: [[ssid, hash, antal, ok, chk]] och doneAt = när hela säsongen senast gicks igenom
   GET /match-state?season=&ssid=  seriens matcher: [[gid, fp, at, v]]
   GET /match-state?season=&tv=1   matcher där Leijonat TV inte svarade, högst 500: [gid] */
async function matchState(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  await ensureMatches(env.DB);
  const season = posInt(url.searchParams.get("season")), ssid = posInt(url.searchParams.get("ssid"));
  if (url.searchParams.get("tv")) return out(json, { gids: ((await env.DB.prepare("SELECT gid FROM matches WHERE season = ? AND tv = 0 ORDER BY gid DESC LIMIT 500").bind(season).all()).results || []).map(x => x.gid) });
  if (ssid) return out(json, { v: MATCH_V, games: ((await env.DB.prepare("SELECT gid, fp, at, v FROM matches INDEXED BY matches_s WHERE season = ? AND ssid = ?").bind(season, ssid).all()).results || []).map(x => [x.gid, x.fp, x.at, x.v]) });
  const [a, b] = await env.DB.batch([env.DB.prepare("SELECT ssid, hash, n, ok, chk, at FROM match_series WHERE season = ?").bind(season), env.DB.prepare("SELECT COUNT(*) AS n FROM matches WHERE season = ?").bind(season)]);
  const all = (a.results || []).find(x => x.ssid === 0); // ssid 0 = hela säsongen genomgången
  return out(json, { v: MATCH_V, doneAt: all ? all.at : 0, doneV: all ? all.hash : "", series: (a.results || []).filter(x => x.ssid).map(x => [x.ssid, x.hash, x.n, x.ok, x.chk]), n: ((b.results || [])[0] || {}).n || 0 });
}
/* POST /match-fill (nyckeln krävs):
   {season, game:{raden ur spelschemat}}         hämta och spara en match, svarar med matchen utan namn (p)
   {season, tv:gid}                              hämta bara händelserna från Leijonat TV till en sparad match
   {season, series:{ssid, hash, n, ok, chk}}     serien är klar (ok av chk spelare stämde mot förbundets summor)
   {season, teams:{ssid, lv, sn, t}}             seriens lag till lagregistret
   {hidden:1}                                    spelare i spärrlistan som inte är borttagna ännu: {pids}
   {season, erase:{gid, pid}}                    ta bort spelarens ID ur en sparad match (målet och numret finns kvar)
   {hide:pid}                                    ta bort spelarens rader och markera som klar */
async function matchFill(env, request, json) {
  if (!env || !env.DB || !env.INGEST_KEY) return out(json, { error: "no register" }, 404);
  if (request.headers.get("x-ingest-key") !== env.INGEST_KEY) return out(json, { error: "forbidden" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return out(json, { error: "json" }, 400); }
  await ensureSchema(env.DB); await ensureMatches(env.DB);
  const db = env.DB, now = Date.now();
  if (posInt(b.hide)) {
    await db.batch([db.prepare("INSERT OR REPLACE INTO hidden (pid, at) VALUES (?, ?)").bind(b.hide, now), db.prepare("DELETE FROM stats WHERE pid = ?").bind(b.hide), db.prepare("DELETE FROM glines WHERE pid = ?").bind(b.hide)]);
    return out(json, { ok: true });
  }
  if (b.hidden) return out(json, { pids: ((await db.prepare("SELECT pid FROM hidden WHERE at = 0").all()).results || []).map(x => x.pid) });
  const season = posInt(b.season);
  if (!season || season < 2000) return out(json, { error: "season" }, 400);
  if (b.series) {
    const s = b.series;
    await db.prepare("INSERT OR REPLACE INTO match_series (season, ssid, hash, n, ok, chk, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(season, I(s.ssid), STR(s.hash).slice(0, 40), I(s.n), I(s.ok), I(s.chk), now).run();
    return out(json, { ok: true, written: 1 });
  }
  if (b.teams) {
    const x = b.teams, t = (Array.isArray(x.t) ? x.t : []).filter(r => Array.isArray(r) && posInt(r[0])).map(r => [r[0], ...[1, 2, 3].map(i => STR(r[i]).slice(0, 120))]);
    await db.prepare("INSERT OR REPLACE INTO teams (season, ssid, lv, sn, t, at) VALUES (?, ?, ?, ?, ?, ?)").bind(season, I(x.ssid), STR(x.lv).slice(0, 80), STR(x.sn).slice(0, 120), JSON.stringify(t), now).run();
    return out(json, { ok: true, written: 1 });
  }
  if (b.erase) {
    const pid = posInt(b.erase.pid), r = await db.prepare("SELECT z FROM matches WHERE season = ? AND gid = ?").bind(season, I(b.erase.gid)).first();
    if (!pid || !r) return out(json, { error: "game" }, 400);
    const p = JSON.parse(await unzip(r.z));
    p.ro = p.ro.map(L => L.map(x => (x[0] === pid ? [0, ...x.slice(1)] : x)));
    if (p.lt) p.lt = hideLtv(p.lt, new Set([pid]));
    const txt = JSON.stringify(p);
    await db.prepare("UPDATE matches SET z = ?, hash = ? WHERE season = ? AND gid = ?").bind(await zip(txt), fnv1(txt), season, I(b.erase.gid)).run();
    return out(json, { ok: true, written: 1 });
  }
  if (posInt(b.tv)) {
    const r = await db.prepare("SELECT z FROM matches WHERE season = ? AND gid = ?").bind(season, b.tv).first();
    if (!r) return out(json, { error: "game" }, 400);
    const lt = await fetchLtv(b.tv, season);
    if (lt === undefined) return out(json, { ok: true, written: 0, tv: 0 });
    const p = JSON.parse(await unzip(r.z));
    p.lt = hideLtv(lt, await hiddenSet(db));
    const txt = JSON.stringify(p);
    await db.prepare("UPDATE matches SET z = ?, hash = ?, tv = ? WHERE season = ? AND gid = ?").bind(await zip(txt), fnv1(txt), tvOf(p), season, b.tv).run();
    return out(json, { ok: true, written: 1, tv: tvOf(p) });
  }
  const gid = posInt(b.game && b.game.GameID);
  if (!gid) return out(json, { error: "game" }, 400);
  const old = await db.prepare("SELECT " + FULLROW + " FROM matches WHERE season = ? AND gid = ?").bind(season, gid).first();
  const r = await fillGame(db, season, gid, b.game, old);
  return out(json, r.status === 200 ? { ok: true, written: r.written, same: r.same || 0, tv: tvOf(r.p), p: r.p } : { error: "upstream" }, r.status);
}
