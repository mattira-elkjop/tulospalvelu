# Lagets poängliga / Joukkueen pistepörssi

Intern poängliga för juniorhockeylag, på svenska och finska. Appen hämtar matcher, mål, assist, utvisningar, deltagare och +/- direkt från [tulospalvelu.leijonat.fi](https://tulospalvelu.leijonat.fi) med en knapp, och visar listor gjorda för att skärmdumpas till lagets WhatsApp-grupp.

**Öppna appen:** https://mattira-elkjop.github.io/tulospalvelu/

- **Seriematcher** hämtas automatiskt och är låsta, så att de alltid stämmer med tulospalvelu. +/- kan fyllas i för hand där serien inte för det.
- **Träningsmatcher och turneringar** läggs till för hand. Listorna kan filtreras på matchtyp och period.
- **Serier utan resultat** (t.ex. U10 Leijonaliiga) hämtas från spelschemat, och ni fyller i slutresultatet själva.
- **Matchvyn** visar händelserna i en tidslinje. Har matchen sänts på Leijonat TV får mål och utvisningar en ▶-länk som öppnar videon strax före händelsen, i Leijonat TV-appen om den finns på telefonen. Videon kräver inloggning och prenumeration på Leijonat TV.
- **Följ spelare och scouting:** tryck på en spelare i serielistan (alla lag) eller sök på namn under Spelare. Spelarsidan visar karriären säsong för säsong (lag, serie, mål, assist, utvisningar) och kan hämta spelarens mål, assist och utvisningar som klipp från Leijonat TV. Följda spelare sparas bara på telefonen. Karriären kommer från ett register som fylls varje natt (Cloudflare D1, utan namn) och svarar direkt. Säsonger som inte finns där ännu söks i närområdet, eller i hela landet om man väljer det. För serier som inte publicerar spelarstatistik (U13 under säsongen) räknar registret statistiken ur matchprotokollen.
- Datan sparas i webbläsaren och kan exporteras och importeras som CSV.

## Utveckling

```
node proxy/server.js          # appen på http://localhost:8787
python src/filapp/build.py    # bygger HTML-filen och index.html från src/filapp/js/*.js
node --test test/*.test.js test/*.test.mjs             # tester
```

Tulospalvelu har inget officiellt API och tillåter inte anrop från andra webbsidor (CORS). Därför går anropen via en liten proxy, [proxy/worker.js](proxy/worker.js), som körs som en gratis Cloudflare Worker. Anropen är odokumenterade och kan sluta fungera om tjänsten ändras.

Datamodell, regler och hur hämtningen fungerar finns i [CLAUDE.md](CLAUDE.md).
