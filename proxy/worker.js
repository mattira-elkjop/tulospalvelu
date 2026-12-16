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
//   GET  /career?pid=      spelarens alla rader, svarar på under en sekund
//   GET  /crawl-state?season=  för det nattliga jobbet
//   POST /ingest           det nattliga jobbet skriver, kräver hemligheten INGEST_KEY

const UPSTREAM = "https://tulospalvelu.leijonat.fi/";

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
    if (path === "ingest" && request.method === "POST") return ingest(env, request, json);
    if (path === "career" && request.method === "GET") return career(env, url, json);
    if (path === "crawl-state" && request.method === "GET") return crawlState(env, url, json);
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
// Inga namn sparas: bara spelar-ID, säsong, serie, lag (förkortning), födelseår och siffror.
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
];
const PER_LINE_STMT = 7; // matchrader per INSERT (13 parametrar per rad)
const PER_STMT = 9; // rader per INSERT (10 parametrar per rad, D1 tillåter 100 parametrar per fråga)

const schemaReady = new WeakSet();
async function ensureSchema(db) {
  if (schemaReady.has(db)) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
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

/* GET /career?pid= : spelarens alla rader och vilka säsonger registret täcker */
async function career(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  const pid = Number(url.searchParams.get("pid"));
  if (!Number.isInteger(pid) || pid <= 0) return out(json, { error: "pid" }, 400);
  try {
    const [r, s] = await env.DB.batch([
      env.DB.prepare(`SELECT s.season, s.ssid, s.tid, s.team, s.gp, s.g, s.a, s.u, s.yob, r.name AS sn, TRIM(COALESCE(r.level, '')) AS lv,
          (COALESCE(r.hash, '') <> '' AND EXISTS (SELECT 1 FROM series o WHERE o.season = r.season AND o.hash = r.hash AND o.ssid <> r.ssid)) AS agg, r.hash AS h
        FROM stats s LEFT JOIN series r ON r.season = s.season AND r.ssid = s.ssid WHERE s.pid = ?`).bind(pid),
      env.DB.prepare("SELECT season, done, n, at FROM seasons"),
    ]);
    const rows = levelTotals(r.results || []);
    // Rader ur matchprotokollen (serier utan publicerad statistik). Tabellen saknas innan något matats in.
    let p = [];
    try {
      p = (await env.DB.prepare(`SELECT l.season, l.ssid, l.tid, MAX(l.team) AS team, COUNT(*) AS gp, SUM(l.g) AS g, SUM(l.a) AS a,
          SUM(l.u) AS u, SUM(l.mv) AS gg, SUM(l.gin) AS gpl, SUM(l.gga) AS gga, SUM(l.gsv) AS gsv, MAX(r.name) AS sn
        FROM glines l LEFT JOIN series r ON r.season = l.season AND r.ssid = l.ssid WHERE l.pid = ? GROUP BY l.season, l.ssid, l.tid`).bind(pid).all()).results || [];
    } catch (e) { p = []; }
    const has = new Set(rows.map(x => x.season + ":" + x.ssid));
    p.filter(x => !has.has(x.season + ":" + x.ssid)).forEach(x => rows.push({ ...x, yob: 0, src: "p", gq: 1 }));
    return json(JSON.stringify({ rows, seasons: s.results || [] }), 200, { "cache-control": "public, max-age=300" });
  } catch (e) {
    // Tabellerna finns inte ännu (inget har matats in)
    return out(json, { rows: [], seasons: [] });
  }
}

/* GET /crawl-state?season= : vilka serier som redan finns (för det nattliga jobbet) */
async function crawlState(env, url, json) {
  if (!env || !env.DB) return out(json, { error: "no register" }, 404);
  await ensureSchema(env.DB);
  const season = Number(url.searchParams.get("season"));
  const [a, b, c] = await env.DB.batch([
    env.DB.prepare("SELECT ssid, hash FROM series WHERE season = ?").bind(season),
    env.DB.prepare("SELECT season, done, n, at FROM seasons WHERE season = ?").bind(season),
    env.DB.prepare("SELECT gid, fp FROM games WHERE season = ?").bind(season),
  ]);
  return out(json, { series: (a.results || []).map(x => [x.ssid, x.hash]), season: (b.results || [])[0] || null,
    games: (c.results || []).map(x => [x.gid, x.fp]) });
}

/* POST /ingest : en serie ({season, ssid, name, level, hash, rows:[[pid,tid,team,gp,g,a,u,yob]]}),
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
    await db.prepare("INSERT OR REPLACE INTO seasons (season, done, n, at) VALUES (?, 1, ?, ?)").bind(season, Number(b.n) || 0, now).run();
    return out(json, { ok: true, written: 1 });
  }
  const ssid = Number(b.ssid);
  if (!Number.isInteger(ssid) || ssid <= 0) return out(json, { error: "ssid" }, 400);
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const written = res => { const w = res.reduce((n, r) => n + (r && r.meta && Number.isFinite(r.meta.rows_written) ? r.meta.rows_written : NaN), 0); return Number.isFinite(w) ? w : null; };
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
    .map(r => [num(r[0]), season, ssid, num(r[1]), String(r[2] || "").slice(0, 40), num(r[3]), num(r[4]), num(r[5]), num(r[6]), num(r[7])]);
  const stmts = [db.prepare("INSERT OR REPLACE INTO series (season, ssid, name, level, n, hash, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(season, ssid, String(b.name || "").slice(0, 120), String(b.level || "").slice(0, 60), rows.length, String(b.hash || ""), now)];
  for (let i = 0; i < rows.length; i += PER_STMT) {
    const part = rows.slice(i, i + PER_STMT);
    stmts.push(db.prepare("INSERT INTO stats (pid, season, ssid, tid, team, gp, g, a, u, yob) VALUES " + part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ") +
      " ON CONFLICT (pid, season, ssid, tid) DO UPDATE SET team = excluded.team, gp = excluded.gp, g = excluded.g, a = excluded.a, u = excluded.u, yob = excluded.yob" +
      " WHERE stats.gp IS NOT excluded.gp OR stats.g IS NOT excluded.g OR stats.a IS NOT excluded.a OR stats.u IS NOT excluded.u OR stats.team IS NOT excluded.team OR stats.yob IS NOT excluded.yob")
      .bind(...part.flat()));
  }
  const res = await db.batch(stmts);
  // rows_written från D1 (rader som faktiskt skrevs), annars antal skickade rader
  return out(json, { ok: true, written: written(res) ?? rows.length + 1 });
}
