// Workerns version: hash av proxy/worker.js med tomt WORKER_V. Samma uträkning som src/filapp/build.py,
// som skriver in den i filen. live-check jämför den med GET /version från den driftsatta Workern.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const FILE = path.join(__dirname, "..", "proxy", "worker.js");
const RE = /const WORKER_V = "([^"]*)";/;
function workerVersion(src = fs.readFileSync(FILE, "utf8")) {
  return crypto.createHash("sha256").update(src.replace(RE, 'const WORKER_V = "";'), "utf8").digest("hex").slice(0, 12);
}
const stamped = (src = fs.readFileSync(FILE, "utf8")) => (src.match(RE) || [])[1] || "";
module.exports = { workerVersion, stamped };
