// Lokal körning med registret: appen på http://localhost:8788 och Workerns egen kod (proxy/worker.js) under
// /api/, med en SQLite-fil i stället för Cloudflare D1. Anropen till tulospalvelu är riktiga.
// Kör: node proxy/local.mjs [databasfil]   (INGEST_KEY är "lokal" om den inte sätts)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker from "./worker.js";
import { localD1 } from "../scripts/d1-local.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8788), kv = new Map();
const env = { DB: localD1(process.argv[2] || ":memory:"), INGEST_KEY: process.env.INGEST_KEY || "lokal",
  TP_CACHE: { get: async k => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) } };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost:" + PORT);
  if (u.pathname.startsWith("/api/")) {
    const body = []; for await (const c of req) body.push(c);
    const r = await worker.fetch(new Request("http://x/" + u.pathname.slice(5) + u.search, { method: req.method, headers: req.headers, ...(body.length ? { body: Buffer.concat(body) } : {}) }), env, { waitUntil: p => p })
      .catch(e => new Response(JSON.stringify({ error: String(e) }), { status: 500 }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const f = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
  if (!/^(index\.html|version\.json|sw\.js|manifest\.webmanifest|icons\/[a-z0-9-]+\.png)$/.test(f)) { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(ROOT, f), (e, d) => { res.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)], "cache-control": "no-store" }); res.end(d); });
}).listen(PORT, () => console.log("Appen med registret: http://localhost:" + PORT));
