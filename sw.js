// Service worker: gör appen installerbar och möjlig att öppna utan nät.
// - Själva appen (index.html): nätet först (förbi webbläsarens cache), sparad kopia om nätet saknas.
// - version.json (appens versionskontroll): alltid nätet, sparas aldrig.
// - Ikoner, manifest och typsnitt: sparad kopia först, uppdateras i bakgrunden.
// - Anrop till tulospalvelu (via Workern): går alltid till nätet och sparas aldrig här.
const CACHE = "poangliga-v2";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (sameOrigin && /\/version\.json$/.test(url.pathname)) return;
  if (req.mode === "navigate" || (sameOrigin && /\/(index\.html)?$/.test(url.pathname))) {
    // no-cache: fråga alltid servern (GitHub Pages låter annars webbläsaren använda sin kopia i 10 min)
    e.respondWith(fetch(req.url, { cache: "no-cache", credentials: "same-origin" }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put("./index.html", copy)); }
      return res;
    }).catch(() => caches.match("./index.html").then(r => r || caches.match("./"))));
    return;
  }
  if (sameOrigin || fonts) {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
  }
  // allt annat (Workern/tulospalvelu) går direkt till nätet
});
