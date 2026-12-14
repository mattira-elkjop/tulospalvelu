// Lokal server för utveckling och test: serverar appen på http://localhost:8787
// och skickar /api/... vidare till tulospalvelu.leijonat.fi. Inga beroenden.
// Kör: node proxy/server.js
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 8787;
const UPSTREAM = "https://tulospalvelu.leijonat.fi/";
const APP = path.join(__dirname, "..", "src", "filapp", "Lagets_poangliga.html");
const CACHE_MS = 60 * 1000;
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
const cache = new Map();

async function proxy(apiPath, search, res) {
  if (!ALLOWED.has(apiPath)) {
    res.writeHead(404, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "not allowed" }));
  }
  const sp = new URLSearchParams(search);
  sp.delete("v"); // versionen är bara till för Workerns cache
  const pid = apiPath === "helpers/getplayers" || apiPath === "helpers/getgoalkeepers" ? sp.get("pid") : null; // som Workern: bara en spelares rader
  sp.delete("pid");
  const one = body => { if (!pid) return body; try { return JSON.stringify({ Players: (JSON.parse(body).Players || []).filter(p => String(p.PlayerID) === pid || (/^\d{17,}$/.test(String(p.LinkID || "")) && String(p.LinkID).slice(8, -8) === pid)) }); } catch (e) { return body; } };
  const url = UPSTREAM + apiPath + (sp.toString() ? "?" + sp : "");
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < CACHE_MS) {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    return res.end(one(hit.body));
  }
  try {
    const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "lagets-poangliga-proxy" } });
    const body = await r.text();
    if (r.ok) cache.set(url, { t: Date.now(), body });
    res.writeHead(r.status, { "content-type": "application/json; charset=utf-8" });
    res.end(r.ok ? one(body) : body);
  } catch (e) {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: String(e) }));
  }
}

http
  .createServer((req, res) => {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname.startsWith("/api/")) return proxy(u.pathname.slice(5), u.search, res);
    const STATIC = { "/manifest.webmanifest": "application/manifest+json", "/sw.js": "text/javascript", "/version.json": "application/json" };
    const file = STATIC[u.pathname] ? u.pathname.slice(1) : /^\/icons\/[a-z0-9-]+\.png$/.test(u.pathname) ? u.pathname.slice(1) : null;
    if (file) {
      return fs.readFile(path.join(__dirname, "..", file), (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "content-type": STATIC[u.pathname] || "image/png", "cache-control": "no-store" });
        res.end(data);
      });
    }
    if (u.pathname !== "/" && u.pathname !== "/index.html") {
      res.writeHead(404);
      return res.end();
    }
    fs.readFile(APP, (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end(String(err));
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(data);
    });
  })
  .listen(PORT, () => console.log(`Appen körs på http://localhost:${PORT}`));
