"""Slår ihop src/filapp/js/*.js (i namnordning) och klistrar in resultatet i Lagets_poangliga.html
(mellan <script> och </script>)
och kopierar resultatet till index.html i reporoten (för GitHub Pages).

Kör: python src/filapp/build.py
"""
from pathlib import Path
import hashlib
import json
import re

here = Path(__file__).resolve().parent
html_path = here / "Lagets_poangliga.html"
# Filerna slås ihop i namnordning utan skiljetecken (samma som scripts/app-source.js för testerna).
# Alla delar delar samma globala omfång, så funktioner kan anropas mellan filerna.
js = "".join(f.read_text(encoding="utf-8") for f in sorted((here / "js").glob("*.js"))).strip()
html = html_path.read_text(encoding="utf-8")

# Version = hash av appens kod och mallen (utan det inklistrade skriptet). Appen jämför sin version med
# version.json och laddar om sig själv när en ny version har publicerats.
template = re.sub(r"(<script>\n).*?(\n</script>)", r"\1\2", html, count=1, flags=re.S)
version = hashlib.sha256((template + js).encode("utf-8")).hexdigest()[:12]
js = js.replace('const APP_V="__BUILD__"', f'const APP_V="{version}"', 1)

new, n = re.subn(r"(<script>\n).*?(\n</script>)", lambda m: m.group(1) + js + m.group(2), html, count=1, flags=re.S)
if n != 1:
    raise SystemExit("Hittade inget <script>-block i Lagets_poangliga.html")

html_path.write_text(new, encoding="utf-8", newline="\n")
(here.parent.parent / "index.html").write_text(new, encoding="utf-8", newline="\n")
(here.parent.parent / "version.json").write_text(json.dumps({"v": version}) + "\n", encoding="utf-8", newline="\n")
print("Byggt:", html_path.name, "+ index.html + version.json", version)

# Workerns version: hash av proxy/worker.js med tomt WORKER_V (samma uträkning som scripts/worker-version.js).
worker_path = here.parent.parent / "proxy" / "worker.js"
wsrc = worker_path.read_text(encoding="utf-8")
norm = re.sub(r'const WORKER_V = "[^"]*";', 'const WORKER_V = "";', wsrc, count=1)
wv = hashlib.sha256(norm.encode("utf-8")).hexdigest()[:12]
worker_path.write_text(norm.replace('const WORKER_V = "";', f'const WORKER_V = "{wv}";', 1), encoding="utf-8", newline="\n")
print("Workern:", wv)
