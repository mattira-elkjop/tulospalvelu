// Cloudflare Worker: proxy till tulospalvelu.leijonat.fi med CORS-headers.
// Tjänsten skickar inga CORS-headers, så appen i webbläsaren kan inte anropa den direkt.
//
// Driftsätts automatiskt från GitHub (wrangler.toml i reporoten) när Workern är kopplad
// till repot i Cloudflare (Workers & Pages → tulospalvelu-proxy → Settings → Builds).
//
// Cache (valfri): om ett KV-utrymme är kopplat som TP_CACHE sparas matchprotokoll och
// laguppställningar. Appen skickar med ?v=<version> för dem. Samma version ger samma svar,
// så alla användare delar en hämtning från tulospalvelu. v skickas inte vidare till tulospalvelu.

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
  "serie/helpers/getstandings",
]);
// Svar som får cachas i KV när appen anger en version (?v=)
const VERSIONED = new Set(["gamereport/getgamereportdata", "game/helpers/getsummary"]);
const KV_TTL = 30 * 24 * 3600; // 30 dagar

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
    if (request.method !== "GET" || !ALLOWED.has(path)) return json(JSON.stringify({ error: "not allowed" }), 404);

    const ver = url.searchParams.get("v");
    url.searchParams.delete("v");
    const target = UPSTREAM + path + (url.searchParams.toString() ? "?" + url.searchParams : "");
    const kv = env && env.TP_CACHE && ver && VERSIONED.has(path) ? env.TP_CACHE : null;
    const key = kv ? path + "?" + url.searchParams + "&v=" + ver : null;

    if (kv) {
      const hit = await kv.get(key);
      if (hit) return json(hit, 200, { "x-cache": "hit" });
    }
    const upstream = await fetch(target, {
      headers: { accept: "application/json", "user-agent": "lagets-poangliga-proxy" },
    });
    const body = await upstream.text();
    // Spara bara riktiga protokoll (inte tomma svar eller fel)
    if (kv && upstream.ok && body.length > 50 && !body.startsWith('{"GamesUpdate":null'))
      ctx.waitUntil(kv.put(key, body, { expirationTtl: KV_TTL }));
    return json(body, upstream.status, { "x-cache": kv ? "miss" : "off", "cache-control": "public, max-age=60" });
  },
};
