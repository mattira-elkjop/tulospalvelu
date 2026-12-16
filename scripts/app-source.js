// Appens källkod: filerna i src/filapp/js/ ihopslagna i namnordning (samma som build.py gör).
// Används av testerna och live-check, som kör appens kod i en sandlåda.
const fs = require("fs"), path = require("path");
const DIR = path.join(__dirname, "..", "src", "filapp", "js");
module.exports = () => fs.readdirSync(DIR).filter(f => f.endsWith(".js")).sort().map(f => fs.readFileSync(path.join(DIR, f), "utf8")).join("");
