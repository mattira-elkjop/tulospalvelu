# Lagets poängliga / Joukkueen pistepörssi

Intern poängliga för juniorhockeylag. Statistiken hämtas från tulospalvelu.leijonat.fi med en knapp. Egna matcher (träning, turnering) och +/- kan läggas till för hand. Listorna är gjorda för att skärmdumpas till lagets WhatsApp-grupp. Användaren är lagledare/förälder, skriver på svenska och vill att appen finns på svenska och finska.

- Live: https://mattira-elkjop.github.io/tulospalvelu/ (GitHub Pages, gren `main`, rotmappen)
- Repo: https://github.com/mattira-elkjop/tulospalvelu (publikt)
- Testlag: MIF, U13 Valkoinen lohko 3b, säsong 2026–2027 (`season=2027, subSerieId=4378, teamId=1368627176, serieId=1787`)

## Regler som inte får brytas

- **Inga spelarnamn i repot**, varken i kod, testdata eller dokumentation (användarens krav, repot är publikt). Truppen hämtas från tulospalvelu. Testdata är påhittad ("Testi Alfa", "Spelare 5"). Exporterade CSV-filer innehåller namn och ignoreras av git.
- Appens texter finns på svenska och finska. Ny text skrivs alltid som `T("svenska","suomi")`.
- Appen ska vara en självständig HTML-fil utan externa beroenden utöver Google Fonts.

## Filer

```
index.html                        kopia av appen för GitHub Pages (byggs av build.py)
version.json                      appens version (byggs av build.py, används för automatisk uppdatering)
src/filapp/js/*.js                all logik (redigera här), slås ihop i namnordning av build.py:
                                    010-grund (språk, lagring, data), 020-ikoner (ikoner, loggor),
                                    030-statistik, 040-listor (vyer, serien, lagsida), 050-spelare,
                                    060-matchvy, 070-csv, 080-tulospalvelu (+ Leijonat TV), 090-schema
                                    (schema, jämförelser, matchförberedelse), 100-handelser, 110-dela
                                    (PWA, dela som bild, uppdatering), 120-scouting, 900-klick (sist: start)
scripts/app-source.js             slår ihop js-filerna för testerna och live-check
src/filapp/Lagets_poangliga.html  HTML + CSS, koden klistras in av build.py
src/filapp/build.py               python src/filapp/build.py
test/app.test.js                  appens tester (appens kod i en sandlåda mot fejkad tulospalvelu)
test/worker.test.mjs              Workerns tester (fejkad KV och tulospalvelu)
test/register.test.mjs            karriärregistret och det nattliga jobbet (D1 ersatt av node:sqlite)
scripts/live-check.js             daglig kontroll mot riktiga tulospalvelu (GitHub Actions)
scripts/crawl.mjs                 nattligt jobb som fyller karriärregistret (GitHub Actions)
scripts/protocol.mjs              spelarrader per match ur protokoll och laguppställning (U13)
.github/workflows/test.yml         tester vid varje push + kontroll att index.html är byggd
.github/workflows/live-check.yml   live-check varje måndag 04:15 UTC (mejl vid fel)
.github/workflows/register.yml     karriärregistret varje natt 00:30 UTC (gör inget utan hemligheten INGEST_KEY)
manifest.webmanifest, sw.js, icons/  installerbar app (PWA)
wrangler.toml                     driftsättning av Workern från GitHub (Workers Builds)
proxy/worker.js                   Cloudflare Worker-proxy (driftsatt, se nedan)
proxy/server.js                   lokal server + proxy: node proxy/server.js → http://localhost:8787
```

Arbetsflöde: ändra `src/filapp/js/*.js` (och CSS i HTML-filen) → `python src/filapp/build.py` → `node --test test/*.test.js test/*.test.mjs` → commit → push. GitHub Pages uppdateras inom någon minut.

## Appen

Ren JS utan ramverk. `render()` bygger om `#app` via `innerHTML`. Klick hanteras med en delegerad lyssnare på `data-a="<action>"`. Flikar (bottennavigering med ikoner, interna namn `lista`/`matcher`/`spel`/`data`): **Statistik**, **Matcher**, **Spelare**, **Inställningar**. Säsongsväljare högst upp, språkväljare SV/FI uppe till höger (sparas i `lp_lang`, standard från webbläsarens språk).

### Utseende (omgjort 2026-12-14)

- Stil som professionella ligasajter (liiga.fi): mörkblå banner (`--banner`), kompakta tabeller (ljus rubrikrad, sorterad kolumn tonad, inga medaljfärger eller staplar), segmentväljare (`.seg`), understrukna flikar (`.tabs`), filter som kompakta rullgardiner (`filterCtrls`, `topSel`: Alla spelare / Utan nollor / Topp N slår ihop de gamla valen `top` och `hide`). Ikoner är inline-SVG (`ICONS`, `ic()`), inga externa filer.
- Matchrader (`gameRow`, `.gm`): datum (dag.månad + veckodag), hemmalag vänster, resultat i mitten med V/O/F-märke, bortalag höger, grupperat per månad. Kommande matcher (`scheduleCard`) på samma sätt med tid, rink och kalenderknapp.
- **Lagloggor** (`logo()`): tulospalvelus `HomeImg`/`AwayImg` sparas per lagförkortning i `s.tpImg` vid hämtning och visas från förbundets bild-CDN (`TP_IMG`). Bilden tas bort om den inte laddas, och då syns en färgad bricka med initialer (`teamIni`, `hueOf`). Verifierat 2026-12-14: loggorna laddas (MIF, APV m.fl.).
- Tidslinjen i matchvyn: ett kort per period, ställningen som bricka till höger (eget lags mål i accentfärg), utvisningsorsaker på svenska (`PEN_SV`, `penReason`) och finska. De svenska namnen är Svenska Ishockeyförbundets egna ur listan över utvisningskoder (engelska och svenska, historical.stats.swehockey.se/0203/html/fm/page0031.html, t.ex. Hooking = Hakning, Tripping = Slag på skridsko, Interference = Hindra spelare, Cross-checking = Tackling med klubban). Saknas namnet där används namnet i förbundets regelbok Spelregler för ishockey 2025/2026, som numera använder engelska namn för utvisningarna (Illegal hit, Interference on the goalkeeper, Misconduct penalty). Översätt inte själv. Straffslag: "Straffslag, orsak: hakning" (som finskans "RL Syy:").
- Inställningar: lagkortet (`tpDataCard`) har +/- (flyttat hit från Matcher), Hämta om hela säsongen, Byt lag, Koppla bort. Proxy ligger under Avancerat. Öppna/stängda `<details>` minns sitt läge mellan omritningar (`OPEN`, `op()`).
- **Automatisk hämtning** (`autoSync`): när appen öppnas, kommer tillbaka i förgrunden eller byter lag hämtas data om senaste hämtningen är äldre än 30 min (`TP_AUTO_MS`). Tyst: besked bara om något nytt hittades, inget felmeddelande. Knappen ↻ i huvudet hämtar direkt.
- **Nästa match / matchdag** (`previewCard`): överst i Matcher. Lag med loggor, tid (eller "tid ej klar"), plats, och en jämförelse i liiga-stil (`cmpRows`: placering, poäng, mål och insläppta per match, form). Formen kommer från `s.tpAll` (seriens alla spelade matcher i kort form `{d,h,a,hg,ag}`, sparas vid hämtning, inte i CSV). Under kortet tidigare möten (`h2hCard`, `meetings`: alla matchtyper mot samma motståndare, högst 3 här, 5 i matchvyn). Övriga kommande matcher öppnar samma kort (`S.up`). På matchdagen är kortet markerat "Matchdag".
- **Förbered matchen** (`prepCards`, `prepInsights`): knappen på nästa-match-kortet och tryck på en kommande match öppnar detaljvyn. Där finns "Inför matchen" (insikter i klartext, bara när underlaget räcker: facit mot motståndaren, perioden där vi släppt in eller gjort flest mål mot dem (minst 3 mål, minst 40 %), samma för hela säsongen om den skiljer sig, utvisningar jämfört med säsongssnittet, powerplay och boxplay mot dem, skott, motståndarens svit (3+) och målsnitt mot seriens snitt (±25 %)), "Mot X i år" (mål, skott, utvisningsminuter och PP-mål per match, mål per period, i liiga-stil), "Hela säsongen per period" (seriematcher) och alla tidigare möten. Allt räknas ur lagets egna matcher (`teamStats` på `meetings`), seriens resultat (`s.tpAll`) och tabellen, inga extra anrop. Motståndarens perioder i andra matcher finns inte (vi hämtar bara våra protokoll).
- **Matchen i siffror** (överst under Statistik i matchvyn): skott, räddningar, räddningsprocent, utvisningsminuter och PP-mål som staplar från mitten (hemmalag blått, bortalag orange, sämre värde blekt). Laget-vyn har tabellen Mot motståndarna.
- **Dela som bild** (`shareImage`, `snapCanvas`, `imgSheet`): knappen i banderollen (listor, Laget, Tabell, spelarsidan) och i matchrubriken. Vyn ritas i skärmbildsläget i en dold ruta (420 px) och målas på en canvas av appens egen kod: bakgrunder, kanter, text tecken för tecken på webbläsarens egna positioner, SVG-ikoner och diagram, och lagloggor om bildservern tillåter CORS (annars initialerna). Med en rad längst ner (appens namn, lag, datum). Förhandsvisning med Dela (telefonens delningsmeny, `navigator.share` med fil), Kopiera bilden och Spara bilden. Fungerar SVG inte (äldre Safari) ritas bilden utan dem. Skärmbildsläget (`S.shot`) finns kvar internt, men utan egen knapp.
- **Automatisk uppdatering**: `build.py` skriver en version (hash av koden) i `APP_V` och i `version.json`. Appen frågar efter `version.json` (aldrig cachad, inte heller av service workern) vid start, när den kommer tillbaka i förgrunden och var 30:e minut. Ny version: sidan laddas om direkt, utom när ett formulär är öppet (då en blå rad "Ny version av appen finns · Uppdatera"). Samma version provas bara en gång (`lp_upd`), så att en gammal kopia i GitHub Pages cache inte ger en omladdningsslinga. Service workern hämtar appen med `cache:"no-cache"`. CI kontrollerar att `version.json` är byggd.
- **Osparade ändringar** (`ownData`, `unsaved`): pillret i huvudet och raden under Säkerhetskopia visas bara när det finns egen data som inte kan hämtas igen (egna matcher, spelare och händelser, +/- ifyllt för hand, `mi` på målet). Inställningar (dölja spelare, +/- av/på, krockval, byta namn på lag, ta bort lag, koppla loss) räknas inte längre. Tidigare räknades de, och pillret visades för användare som aldrig matat in något; räknaren nollställs vid start om ingen egen data finns.
- Proxyinställningen är borttagen ur appen. `lp_proxy` kan fortfarande sättas i webbläsarens konsol vid utveckling.
- Förklaringstexter för utvecklare (källor, registret, proxy, hämtningslogik) är borttagna ur appen. Rader från appens egna protokoll eller registrets protokollrader märks med `data-src` i stället för synlig text.

### Avancerad analys (`130-analys.js`)

Av som standard (`S.adv`, `lp_adv`, per enhet, inte i CSV, räknas inte som osparad ändring). Slås på under Inställningar ("Visa avancerad analys") eller med länken "Avancerad analys ›" längst ned i Laget och på spelarsidan. Avstängd ser appen ut som förut. Korten märks "Avancerat/Edistynyt". Allt räknas ur protokoll och laguppställningar som redan hämtats, inga extra anrop.

- **Powerplay i tid:** protokollets `PeriodSummary.PeriodPPMins` ("03:00-00:31" = hemmalagets och bortalagets tid i powerplay per period, sista = totalt) sparas i `m.sheet.ps.ppm`. Förbundet räknar bort 4 mot 4 och utvisningar som slutar vid mål (kontrollerat för hand mot utvisningar och mål i två matcher). Laget: powerplay och boxplay per match och mål per 10 minuter. Matchvyn: raden Tid i powerplay. Ett värde i förlängningen i en U20-match (2:39) saknade utvisning i förlängningen; perioderna 1–3 stämmer.
- **Utvisningar per typ** (`penCat`): Klubba (hakning, slag, slag på skridsko, hög klubba, tackling med klubban …), Hålla (fasthållning, hindra), Fysiskt (hårt spel, mot huvudet, sargen, armbåge …), Uppförande, Lag (för många spelare, fördröjning), Övrigt. Engelsk orsak först, annars finsk. Bara 2–5 min räknas (ger powerplay); 10–20 min räknas för sig, straffslag inte. Egna utvisningar får `c` vid importen. MIF U13: alla 78 grupperade, ingen i Övrigt. Laget: per typ, per period, sista 2 min av en period, i ledning/oavgjort/underläge (det utvisade lagets läge).
- **Matchsituationer** (`gameStates`): första målet, efter två perioder, lett eller legat under med 2 mål någon gång, mål per läge (ställningen strax före målet), mål sista 2 min av en period, svarsmål (inom 2 min efter ett insläppt mål). Periodlängd (`perLen`) ur målvakternas minuter: 15 min i U13, annars 20.
- **Kombinationer** (`pointPairs`, `icePairs`): par som fått poäng på samma mål (minst 3). Par på isen ur `goal.ice`/`ga.ice` (officiell eller ifylld +/-), samma regel som +/- (inte powerplay, inte målvakter), bara när minst 60 % av målen har uppgiften (annars en förklaring). Spelarsidan: vilka spelaren gör poäng med.
- **Inför matchen** får första målet och powerplay-tid mot motståndaren (`advPrepInsights`).
- **Position** (`roleFD`, `playerFD`): laguppställningen per match (`getsummary` `RoleAbbrv`) anger KH/VL/OL (forward), VP/OP (back), ibland numrerat ("7. P", "13. H"). KP säger inget. Sparas per match i `m.fd = {F:[pid], D:[pid]}`. Spelaren får en position efter minst 3 matcher med position och minst 80 % samma, annars "Forward och back". Analys 2026-12-16 (21 nivåer, ca 400 matcher, 14 600 rader): position i alla matcher i U16–U20 SM och Mestis, delvis i Suomi-sarja och U15, nästan aldrig i U13–U14 och lägre divisioner. 97 % av spelarna med minst 3 matcher hade samma position i alla, och den stämde med Leijonat TV:s position för 19 av 19. Ett U20 SM-lag: 28 av 28 matcher med position, 1 av 32 spelare båda. Positionsvalet i Utespelare visas när minst hälften av utespelarna har en position (U13: aldrig). Hela serien: positionen ur `getplayers` (`H`/`P`, sparas som `r` i `tpSeries`), placeringen räknas bland forwards eller backar.

Ej tillgängligt (kontrollerat 2026-12-16): vem som drog på sig en utvisning. `SufferLinkID`/`SuffererJersey` är spelaren som **sitter av** utvisningen (samma som den utvisade i 19 av 22, annars lagstraff eller en lagkamrat som sitter av). Skott, tekningar, istid och byten per spelare (`getsummary` `Shots`, `WinFO`/`LossFO`, `Toi`, `Shifts`) fylls bara i för U20 SM-sarja, några dagar efter matchen. Alla andra juniorserier har dem tomma.

### Datamodell (localStorage `lp_data_v1`)

```js
D = { v:2, last:ISO|null, changes:Number, seasons:[{
  id, lag, serie, sasong, created, pm:Boolean,          // pm = visa/registrera +/-
  tp:{season, ssid, tid, serieId},                       // koppling till tulospalvelu (saknas för manuella lag)
  tpAt, tpNext:[...], tpNores:Boolean, tpSkip:[GameID], tpLevel:"full"|"proto"|"res"|"sched",  // senast hämtat, nästa matcher, serie utan resultat, bortvalda matcher
  tpTable:{official, lines:[rank], rows:[{id?,name,gp,w,t,l,gf,ga,pts,rank}]},  // serietabell
  tpSeries:[{id,n,t,tid,gp,g,a,u,pm,y}],                 // hela seriens spelare (bara om tulospalvelu publicerar dem), y = födelseår
  // tp.flags={stats,standings,winPoints}, tp.abbr = lagets förkortning i serien
  players:[{id, nr, name, pos:"UP"|"MV", tpid?, tpName?, hide?}],
  matches:[{id, date, opp, type:"serie"|"tr"|"cup", players:[pid], ts,
            gid?, nores?, res?:[egna,insläppta], xgid?, notGid?:[GameID],
            gk?:[{pid, sv, ga, w:0|1, sec}],                 // egna målvakter i matchen (från protokollet)
            gkd?:[pid],                                      // målvakt i matchen: uppställd som MV (laguppställningen) eller vald i en egen match
            nostats?, ores?:[egna,insläppta],               // resultatmatch: officiellt resultat utan protokoll (U11–U12)
            sheet?:{h, a, home, time, rink, spec, ft, ps:{n,g,sv,pim,pp,ppm}, refs, ev:[...], gk:[...]},  // protokollet för matchvyn
            fd?:{F:[pid], D:[pid]},                       // position i matchen (laguppställningen), avancerad analys
            ltv?:{at, id?, v?, t?:{"g71":193, "u697":1083}, err?}}],  // Leijonat TV: sändnings-id och videosekund per mål/utvisning (nyckel typ+matchsekund)
  goals:[{id, mid, k?, so?, pp?, scorer, a1, a2, ice:[pid], ts}],  // k = händelse-ID ("Goal_9"), so = avgörande straffslag, pp = powerplay
  ga:[{id, mid, k?, so?, pp?, ice:[pid], ts}],
  pens:[{id, mid, pid, min, ts, c?}]                       // c = utvisningstyp (penCat: st, ho, bo, co, te, ot)
}]}
```

Inställningar för gränssnittet ligger i separata `lp_*`-nycklar (tab, stat, top, hide, ftype, fper, view, sown, sid, mid, lang, proxy, clipper, carscope, adv, fpos, sfpos).

Följda spelare, karriärer och klipp ligger utanför lagdatan och följer inte med i CSV-filen:

```js
lp_follow = [{id, n, t, tid, season, ssid, sname, y}]   // id = tulospalvelus PlayerID, ögonblicksbild när spelaren följdes
lp_scout  = {[PlayerID]: {
  car?:   {at, y, done:[season], doneNear:[season], reg?:{n, at}, rows:[{season, ssid, sn, t, tid, gp, g, a, u}]},
          // done = säsonger sökta i hela landet, doneNear = bara i närområdet (hämtas inte igen), reg = säsonger från registret
  clips?: {at, per, n, nb, list:[{gid, s, d, o, k:"g"|"a"|"u", gt, sec}]}}}       // n matcher sökta, nb sända; gt = matchsekund, sec = videosekund
``` `changes` räknar bara egna ändringar (sådant som inte kan hämtas igen). `changed(false)` används för hämtad data.

### Vad förbundet publicerar (`tpLevel`)

| Nivå | Serier (2026–27) | Resultat | Protokoll | Seriestatistik/tabell |
|---|---|---|---|---|
| full | U14 och äldre | ✓ | ✓ | ✓ |
| proto | U13 | ✓ | ✓ | dold (tabellen räknas ut) |
| res | U11–U12 (`DeniedStats=1`) | ✓ | dolt (`getgamereportdata` ger `GamesUpdate:null`) | dold (tabellen räknas ut) |
| sched | U10 Leijonaliiga (`DeniedResults=1`) | dolt | dolt | dold |

För `res` och `sched` visar `levelInfo()` en förklaring i Lista och under Matcher (utom i skärmbildsläget), och hämtningsbeskedet säger vad som hittades och varför mål och assist saknas. Utan det trodde användaren att hämtningen misslyckats. Före v3.4 hoppades `res`-matcherna över helt utan besked.

### Fyra sorters matcher

| Sort | Känns igen på | Redigering |
|---|---|---|
| Hämtad med protokoll | `gid`, inte `nores` (`locked(m)`) | Låst. Bara +/- (På isen) kan fyllas i. "Koppla loss" gör den manuell (`xgid`, läggs i `tpSkip`). "Ta bort" lägger den i `tpSkip`. |
| Schemamatch (serie utan resultat, t.ex. U10) | `gid` + `nores` | Datum och motståndare från tulospalvelu. Resultat (`res`), deltagare och händelser fylls i för hand och skrivs aldrig över. |
| Resultatmatch (U11–U12) | `gid` + `nostats` + `ores` | Officiellt resultat (`ores`) uppdateras vid hämtning. Deltagare och händelser fylls i för hand och skrivs aldrig över. |
| Egen match | ingen `gid`, `type` tr eller cup | Fullt redigerbar. |

Resultat: `ores` om det finns, annars räknat från målen om det finns mål (eller om matchen är låst), annars `res`, annars "–".

### Matchvyn

Låsta matcher med `sheet` visar en matchrapport: rubrik (lag, resultat, periodresultat, efter förlängning/straffar, tid, rink, publik) och tre flikar. Hemmalaget har färgen `--home` (blå) och bortalaget `--away` (orange) i rubrik, tidslinje och periodtabell. Hemmalagets händelser står till vänster och bortalagets speglat till höger (`.tl.h` / `.tl.a`). Eget lag märks "Vårt lag" i rubriken. **Händelser** är en tidslinje per period med tid (mm:ss i matchtid), båda lagens mål (assist, måltyp: YV, AV, TM, VT, TV, RL, VL, SR via `GT`), missade straffslag, utvisningar med orsak (FI på finska, EN på svenska) och målvaktsbyten. Egna mål har knappen På isen när +/- är påslaget. Överst i Händelser finns filter på typ (Alla/Mål/Utvisningar/Målvakter, bara typer som finns) och spelare (`S.mflt`, nyckel lag + nummer, t.ex. `h:10`, eftersom protokollet anger nummer per match; en spelare matchar som målskytt, assist, utvisad eller målvakt). Filtret nollställs när en annan match öppnas. **Statistik** visar mål, skott på mål (motståndarens räddningar plus egna mål), räddningar, utvisningsminuter och PP-mål per period, båda lagens målvakter och domare. **Laget** visar egna utespelares mål, assist, poäng, utvisningar och +/- i matchen, samt målvakterna. **Tillbaka:** öppnas matchen från spelarsidan (`pm-open`) sparas varifrån i `S.mfrom` (flik, spelare, scrollposition), och tillbaka-knappen heter då spelarens namn och går tillbaka dit. Från matchlistan går den till listan. `m.sheet` byggs av `tpSheet` vid importen (inga extra anrop) och sparas bara lokalt, inte i CSV: matcher utan `sheet`, eller med en äldre `sheet.v` än `TP_SHEET_V`, hämtas om en gång. Höj `TP_SHEET_V` när `tpSheet` ändras. Protokollet saknar ibland namnet (bara tröjnummer, `"Name":" "`, ca 5 % av utvisningarna), och då tas namnet från matchens laguppställning (`getsummary`, båda lagen). Schema- och resultatmatcher får `tpSheetBasic` (lag, tid, rink, periodresultat om de finns) och den redigerbara vyn.

**Leijonat TV-klipp:** när en låst match med protokoll öppnas hämtar `ltvCheck` sändningen och dess händelser från Leijonat TV (se nedan) och sparar videosekunden per mål och utvisning i `m.ltv` (inga namn). Mål och utvisningar får då en ▶-länk i Leijonat TV:s egen delningsform `https://www.leijonat.tv/{sv|fi}/game/{broadcastId}?t={sek}` (`ltvHref`; utan sändnings-id, t.ex. äldre sparade klipp, `game?ext-id={GameID}&season-id={season}&t=`). På Android blir länken en intent-länk till appen (`intent://…#Intent;scheme=https;package=com.livearena.fiha.play;S.browser_fallback_url=…;end`, utan `target`), eftersom en vanlig länk från en installerad webbapp öppnas i webbläsaren och inte når Leijonat TV-appen (användaren rapporterade 2026-12-14 att appen inte öppnades). **Inte verifierat på telefon:** att appen öppnar delningsformen och läser `t=`. Klipp sparar sändningens id (`b`), och noten under matchen får "Se på Leijonat TV ↗". Händelsens klockslag är när den *registrerades*. Uppmätt mot matchklockan som syns i videon (12 händelser, tre matcher, december 2026) kom registreringen 14–77 s efter händelsen, och i 3 av 18 MIF-matcher kom enstaka händelser 2–10 min för sent. Därför (`ltvTimes`): uppskattad tid = min över denna och alla senare händelser av (registrering − matchtid) + egen matchtid (klockan går aldrig fortare än verkligheten, så en sent registrerad händelse rättas av senare händelser), och länken startar `LTV_LEAD` = 100 s före det. Mot facit startade alla uppmätta händelser 23–86 s före händelsen. Användarens krav: aldrig för sent, hellre för tidigt. Exakta tider skulle kräva Leijonat TV:s klockdata (`match-event/clock-info`, `broadcast/rules/match-event-offset`), men den kräver inloggning med Gold-paket och kan inte användas av appen. Videorna har inga avbrott (`EXT-X-DISCONTINUITY` bara i början) och är 11–27 s kortare än sändningstiden. `LTV_V` (nu 2) i `m.ltv.v`: höj när uträkningen ändras, så räknas sparade tider om. Ihopparning: Leijonat TV:s `eventType` (GOAL/PENALTY) + `timeInSecs` = protokollets typ + `GameTime` (11 av 11 för MIF–Kraft). Hämtas en gång per match, matcher från de senaste 3 dagarna och misslyckade hämtningar igen efter 6 timmar. Matcher utan sändning får inga länkar. Leijonat TV har app-länkar för Android (`assetlinks.json`, `com.livearena.fiha.play`) och iOS (`apple-app-site-association`). Videon kan inte spelas inne i vår app: sändningsdatan i API:t saknar videoadress, strömmen kräver inloggning och prenumeration hos Leijonat TV. Videon kräver inloggning och prenumeration.

### Hämtning (`tpSync`)

- Hämtar `getgames` med `teamid=0` (alla lags matcher i serien i ett anrop, behövs för tabellen), `getsubserie` (flaggor: publicerar serien statistik och tabell, poäng för vinst), truppen (`getteamserieroster`) och nästa matcher. Sedan `tpSeriesData`: officiell tabell (`getstandings`) om `showStandings`, annars uträknad från alla lags resultat. Serielista (`getplayers`, ett anrop) bara om `playerStatistics`. Totalt 3–5 anrop plus två per ny eller nyligen spelad match.
- Färdiga matcher med protokoll (`GameStatus===2`, `DeniedResults` och `DeniedStats` falska, inte i `tpSkip`) hämtas bara om de är nya, om fingeravtrycket (`tpFp`: status, resultat, FinishedType) ändrats sedan förra importen (`m.fp`), om de spelats de senaste 3 dagarna (`TP_RECENT_DAYS`), om sparformatet är äldre (`TP_SHEET_V`) eller vid "Kontrollera hela säsongen". En vanlig hämtning gör ca 7 anrop (tidigare 19). Protokoll och laguppställning efterfrågas med `?v=` (`tpVer`): fingeravtrycket för äldre matcher och fingeravtryck plus timme för nya och nyliga, så att Workerns KV-cache kan delas av alla användare. För varje match hämtas protokoll och laguppställning, och `tpImportGame` ersätter händelserna.
- Serier med `DeniedResults` (U10/U11): spelade matcher i schemat läggs in som schemamatcher (`tpScheduleGame`). Har en förening ändå rapporterat in slutresultatet (`GameStatus===2` och mål > 0, förekom i några U10-serier 2024–26) blir det en resultatmatch (`tpResultGame`). Tulospalvelu har varken resultat, trupp eller protokoll för dem (kontrollerat för U10 Leijonaliiga: alla matcher står som ej spelade, 0–0, tom tabell). Spelare läggs därför till för hand.
- **Krock:** en ny match från tulospalvelu samma dag som en egen match importeras inte direkt. Användaren väljer på ett kort i Matcher: "Använd tulospalvelus" (egen match tas bort), "Behåll min" (`tpSkip`) eller "Olika matcher" (`notGid`). För schemamatcher: "Samma match, koppla ihop" (egen match får `gid`) eller "Olika matcher". Krockarna ligger i `S.conflicts` (inte sparade). Nästa hämtning frågar igen om användaren inte valt.
- Spelare matchas i ordningen tulospalvelus person-ID (`PersonID`/`PlayerID` → `tpid`), namnet som det står i tulospalvelu (`tpName`), tröjnummer. Nummer kan skilja mellan matcher. Namnändringar i appen påverkar inte matchningen. Spelare som läggs till för hand (utan `tpid`) kan tas bort, medan spelare från tulospalvelu bara kan döljas.
- Mål räknas bara om lagets löpande ställning ökar. Missade straffslag loggas som mål med `GoalType:"RL0"` men ändrar inte ställningen.
- Avgörande straffslag (`GoalType:"VL"`, period 5) sparas med `so:true`: de räknas i matchresultatet men inte som mål, assist eller +/-.
- Mål i powerplay (`GoalType` innehåller "YV") sparas med `pp:true` och räknas inte i +/-, precis som i tulospalvelus statistik (de listar ändå vilka som var på isen).
- +/-: fälten `Plus`/`Minus` (mellanslagsseparerade tröjnummer) används när de finns, och `pm` slås då på. Annars behålls användarens egna På isen per händelse-ID (`k`) vid omhämtning. Officiell +/- vinner över egen.
- Lagstraff (tröja 0) läggs inte på någon spelare.
- Målvakter (`tpGoalies`): räddningar från `GoalkeeperSummary` (GkSaves, Period 0 = totalt). Insläppta, vinst och minuter från tidslinjen `GK_start`/`GK_change`/`GK_out` (målvakten ute)/`GK_in`. Mål i tom kasse och avgörande straffslag belastar ingen målvakt. Vinsten går till målvakten i mål vid det avgörande målet (lagets mål nr motståndarens slutsumma + 1), vid straffläggning till den som stod i mål sist. Minuter räknas till matchens slut (`GameEffTime`, eller sista målet i förlängningen eller straffläggningen). Tulospalvelu räknar inte vinster eller minuter själv (0 i deras lista), så de kan inte verifieras mot den. Låsta matcher utan `gk` hämtas om en gång (migrering).

### Målvakt i vissa matcher, utespelare i andra

Rollen gäller per match (`roleIn(m,p)`): målvakt om spelaren står i `m.gk` (stod i mål), annars om spelaren finns i `m.gkd`, annars (äldre data utan `gkd`) efter positionen `p.pos`. `m.gkd` kommer från laguppställningen per match (`getsummary`, `RoleAbbrv:"MV"`, även reserver) eller från valet "Målvakt i matchen" i formuläret för egna matcher, schema- och resultatmatcher (spelare med positionen MV väljs direkt). Verifierat mot riktig data (MIF U13, 2026-12-14): en spelare var MV i 11 matcher och KP i 5, med #90 eller #1 som målvakt och #33 som utespelare (person-ID kopplar ihop numren).

`computeStats` räknar utespelarstatistik (`gp, g, a, u, pm`) bara i matcher som utespelare och målvaktsstatistik bara i matcher som målvakt: `gdr` (matcher som målvakt, även reserv), `ggp` (i mål), `sv, gga, gsh` (skott med kända räddningar, `pct = sv/gsh`), `gw, gsec`, och mål, assist och utvisningsminuter som målvakt (`gg, gas, gu`, `gpts`). `tgp` = alla matcher. Målvaktsmatcher ger ingen +/- (tulospalvelu listar aldrig målvakter i `Plus`/`Minus`, kontrollerat i 54 listor i U20). Egen match med en vald målvakt (`gkManual`): insläppta och vinst från resultatet, inga räddningar eller minuter. Med flera valda målvakter räknas bara matchen. Gäller aldrig låsta matcher.

Utespelarlistan visar spelare med matcher som utespelare (eller positionen UP och inga målvaktsmatcher), målvaktslistan spelare med målvaktsmatcher (eller positionen MV). Målvaktslistan får kolumnen P (mål + assist som målvakt) när någon har poäng. Spelarsidan för en spelare med båda rollerna: totalkort (matcher, varav som utespelare och som målvakt), kortet Som utespelare (poängkurvan bara för de matcherna), kortet Som målvakt (med poäng, utvisningsminuter och reservmatcher) och två matchtabeller. Matchvyns flik Laget: målvakten i matchen står bland målvakterna med sina poäng och utvisningar, inte bland utespelarna. Spelarfliken: "16 matcher (11 som målvakt)". `TP_SHEET_V` = 4 hämtade om matcherna en gång så att `gkd` fylls i, 5 för powerplay-tid, utvisningstyp och position.

### Vyer i Lista

**Utespelare** (egen statistik, målvakter (`pos:"MV"`) visas inte här), **Målvakter** (matcher i mål, vinster, minuter, räddningar, insläppta, räddnings%, med samma filter för matchtyp och period), **Hela serien** (bara om serien publicerar spelarstatistik, t.ex. U20: alla spelare i serien, vårt lag markerat, valet "Bara vårt lag") och **Tabell** (officiell eller uträknad, eget lag markerat, slutspelsstreck från `StandingLines`). I Laget visas varje spelares placering i serien ("Serien 43/582") när serielistan finns och inget periodfilter eller träningsfilter är valt. För U13 finns ingen serielista (förbundet publicerar den inte), och vi hämtar avsiktligt inte alla lags matcher för att räkna fram den, eftersom det skulle bli hundratals anrop. Där finns bara tabellen.

### Filter i Lista

**Läge (utespelare):** Alla lägen / Powerplay / Boxplay (`S.fsit`, `pp`/`sh` på målen, från `GoalType` YV respektive AV). Visas bara om säsongen har sådana mål. I läget räknas bara mål och assist som gjordes i det läget, och Utv och +/- döljs. I egna matcher väljs läget när målet läggs in. Verifierat: alla YV-mål gjordes när motståndaren hade en aktiv utvisning, och alla AV-mål när det egna laget hade det (MIF U13: 8 + 8, U20-laget: 16 + 5). Tulospalvelus serielista har fälten `PlayerGoalsPP`/`PlayerGoalsSH`, men de är 0 för alla spelare och kan inte användas.


Matchtyp (Alla/Serie/Träning/Turnering, visas bara om säsongen har flera typer) och period (Hela säsongen/Senaste 5/Senaste 10 spelade matcher). Aktiva filter syns i rubriken så att de följer med på skärmbilden. Skärmbildsläget visar bara rubrik och tabell. Utvärderat och avstått: hemma/borta, motståndare och position (för lite nytta i juniorlag, och fler val gör listan svårare att läsa).

### Statistikregler

- Spelade matcher = antal (filtrerade) matcher där spelaren finns i `match.players`.
- +/- räknas bara när `season.pm` är sant: +1 för varje spelare i `goal.ice`, −1 för varje spelare i `ga.ice`.
- Sortering: poäng → mål → färre matcher; mål → poäng → färre matcher; assist → poäng → färre matcher; utvisningsminuter → fler matcher; +/- → fler matcher. Lika värde ger delad placering.
- Dolda spelare syns inte i listorna, men deras statistik finns kvar.

### CSV (semikolon, UTF-8 med BOM)

Kolumner: `typ;lag;serie;sasong;match;datum;motstandare;nr;namn;pos;assist1_nr;assist2_nr;minuter;spelare_nr;tp_id;matchtyp;resultat;dold`

- `installning`: `namn`=plusminus (nr 0/1), tp_season/tp_serieid/tp_lagid/tp_serie (nr), tp_bortvalda (GameID:n i `spelare_nr`).
- `spelare`: nr, namn, pos, `tp_id`=person-ID, `dold`=1.
- `match`: match (nyckel m1, m2 …), datum, motstandare, spelare_nr, `tp_id`=GameID, `matchtyp` serie/serie0/serie1/tr/cup (serie0 = schemamatch, serie1 = resultatmatch där `resultat` är det officiella), `resultat` t.ex. 5-3.
- `mal`: match, nr, assist1_nr, assist2_nr, spelare_nr (på isen), `tp_id`=händelse-ID, `pos`=VL (avgörande straffslag), YV (powerplay) eller AV (boxplay). `slappt`: match, spelare_nr, tp_id, pos. `utvisning`: match, nr, minuter.
- `malvakt`: match, nr, `resultat`=räddningar-insläppta (t.ex. 23-1), `minuter`=minuter i mål (decimaler), `pos`=V vid vinst. Tomt `resultat` = målvakt i matchen utan protokollsiffror (vald i en egen match, eller reserv), blir `gkd`.
- `spelare_nr` är mellanslagsseparerade nummer (komma är decimaltecken i finsk Excel). Det gamla v1-formatet stöds inte längre.

### Lagsida, spelarsida och spelschema

- **Laget** (vy i Lista, `teamStats`/`viewTeam`): V–O–F, mål, vinst%, form (senaste 5), hemma/borta, mål per period, powerplay% och boxplay%, skott och utvisningsminuter per match, största vinst och förlust. Filtren gäller. Powerplay-tillfällen = motståndarens utvisningar på 2/4/5 min, och samtidiga lika långa utvisningar tar ut varandra (ungefärligt). Rekordet stämmer med tabellen (U13, U20).
- **Spelarsida** (`viewPlayer`, öppnas från raderna i Utespelare/Målvakter/Serien och från Spelare): nyckeltal, poäng per match, PP-poäng, placering i serien, poängsvit (nu/längsta), bästa match, poängkurva (SVG, en serie, tooltip per punkt) och match för match (tryck öppnar matchrapporten). Målvakter: i mål, vinster, rädd%, minuter.
- **Följda spelare och scouting** (`viewScout`, `knownPlayers`, `careerLoad`, `clipsLoad`): alla rader i Serien går att trycka på (egna spelare öppnar spelarsidan, andra lags spelare scoutsidan, `S.fp`, tillbaka via `S.fpFrom`). Serien har också ett lagval (`S.steam`). Scoutsidan och den egna spelarsidan har ☆ Följ spelaren, Karriär och Klipp. Scoutsidan har också "Följ laget" (blir ett nytt lag i appen och hämtas). Under Spelare finns Följda spelare och ett namnsök bland alla spelare appen känner till (alla lag i hämtade serier, egna trupper, följda). Tulospalvelu har inget namnsök eller karriäranrop.
  - **Spelar-ID:** tulospalvelus `PlayerID` (serielistan och truppen) = `PersonID` (laguppställningen per match) = `actionPlayer.extId`/`assistingPlayers[].extId` i Leijonat TV. Samma nummer alla säsonger (U18 SM 2027: 381 av 452 spelare fanns med samma ID i U16/U18 2026, U18-match: 42 av 42 mot Leijonat TV). `LinkID` byts per serie och kan inte användas.
  - **Karriärregistret** (snabbvägen, svar på under en sekund): Workern har en D1-databas (`DB`, gratis) med alla juniorseriers spelarstatistik i hela landet, utan namn (spelar-ID, säsong, serie, lag, födelseår, siffror). `GET career?pid=` ger spelarens rader och vilka säsonger som är klara. När en spelare öppnas (scoutsidan eller egen spelarsida) frågar appen registret direkt (`careerReg`, en gång per spelare och besök, `REG[id]` = busy/ok/none) och visar raderna utan knapptryck. Knappen söker bara säsonger som registret inte har klara och som inte redan sökts direkt (`carMissing`), och visar hur många de är ("Sök saknade säsonger (5)"). Har registret alla säsonger finns ingen knapp. Registret vinner över tidigare direktsökta rader för samma säsong (`regMerge`). Utan databas svarar Workern 404 och appen söker allt direkt. Registret fylls av `scripts/crawl.mjs` (`register.yml`, varje natt, upp till 5,5 h): pågående säsong först (bara ändrade serier skrivs, fingeravtryck per serie), sedan tidigare säsonger bakåt (10 säsonger, nivåer U11–U20 och N). En säsong markeras klar när alla serier gått igenom, och klara tidigare säsonger hoppas över. Skrivningen går via `POST ingest` med hemligheten `INGEST_KEY` (header `x-ingest-key`). Jobbet stannar vid 80 000 skrivna rader per natt (D1 gratis: 100 000) och fortsätter nästa natt. Tulospalvelu svarar 403 till GitHubs servrar, så jobbet går via Workern. Loggen visar bara antal.
  - **Nivåns hela lista i varje delserie** (`levelTotals` i Workern, `careerTotals` i appen): i U14 Valkoinen (18 av 24 delserier) och U14 Sininen (13 av 19) 2025–26 ger `getplayers` hela nivåns spelarlista (2 671 resp. 1 552 spelare, alla nivåns matcher inklusive medaljmatcherna) för varje delserie. Före rättelsen 2026-12-16 fick en U14-spelare upp till 32 rader för säsongen i karriären och summan räknades flera gånger. Nu: delserier med samma hash (samma lista) är nivålistor (`agg`). Spelarens rad därifrån räknas en gång med nivåns namn och ersätter spelarens andra rader på samma nivå i samma lag (medaljmatcherna ingår redan). Rättar data som redan finns i registret när frågan körs (ingen omskrivning). Det nattliga jobbet skriver bara raderna för den första delserien med en viss lista (de andra sparas utan rader), vilket sparar ca 45 000 skrivningar per säsong. Direktsökta rader får nivåns namn (`lv`) och känns igen på samma siffror i minst 3 delserier på samma nivå och i samma lag. Kräver att Workern driftsätts på nytt.
  - **Egna lag i karriären** (`ownCareerRows`, `careerRows`): förbundet publicerar ingen spelarstatistik för U13 under säsongen (`playerStatistics:false`, tom lista, kontrollerat för U13 Valkoinen 2026–27), så registret har inga rader för dem. Förra säsongens U13 Valkoinen finns däremot i registret. För spelare som finns i ett lag i appen (`tpid`) räknas en rad per lag och säsong från appens seriematcher med protokoll (matcher, mål, assist, utvisningsminuter, samma siffror som spelarsidan), märkt "från matchprotokollen i appen". Raden sparas inte och används bara om karriären saknar samma säsong och serie (registret vinner). Raden behövs fortfarande för matcher som registret inte hunnit läsa in (registret vinner när det har serien).
  - **Registret ur matchprotokollen** (serier som inte publicerar spelarstatistik men har protokoll, i praktiken U13 under säsongen; U12 och yngre har inga protokoll, U14 och äldre publicerar statistiken): när `getplayers` är tom hämtar jobbet seriens spelade matcher (`getgames`, `GameStatus 2`, inte `DeniedStats`/`DeniedResults`) och för varje ny eller ändrad match protokoll och laguppställning. `scripts/protocol.mjs` (`gameLines`) räknar en rad per spelare och match med samma regler som appens `tpImportGame`/`tpGkTeam`: [pid, lag, MV i uppställningen, mål, assist, utv.min, i mål, insläppta, räddningar]. D1-tabellerna `glines` (primärnyckel pid, gid) och `games` (säsong, gid, fingeravtryck = status, resultat, avgörande). Serien får fingeravtrycket "p" + matchlistan, så oförändrade serier kostar bara två anrop. Ändrad match: gamla rader tas bort (`old`). `career` summerar `glines` per serie och lag (`src:"p"`, `gq:1`, `gg`, `gpl`, `gga`, `gsv`) och använder dem bara där `stats` saknar serien (publiceras statistiken senare vinner den). Appen märker raderna "räknat ur matchprotokollen" och hämtar inte målvaktslistan för dem (`careerGk`). Kontrollerat 2026-12-14: MIF U13 lohko 3b, 20 matcher, alla 18 spelare exakt samma matcher, mål, assist, utv.min och målvaktssiffror som appens egen statistik. Säsongen 2026–27 hittills: U13 Valkoinen 872 och U13 Sininen 548 spelade matcher.
  - **Närområdet:** säsonger som inte finns i registret söks direkt, som standard bara i närområdet (`S.carScope`, `lp_carscope`): serier där någon av klubbarna (`TeamAssociationId`) i spelarens nuvarande serie spelar, plus klubbar spelaren redan hittats i. Det kollas med seriens tabell (`getstandings`, litet svar) innan spelarstatistiken (stort svar) hämtas. Distrikten i tulospalvelu hjälper inte: alla juniornivåer har ett enda distrikt (SJL, hela förbundet), så regionen syns bara i klubbarna. Valet Hela landet söker alla serier (för spelare som flyttat).
  - **Karriär (direktsökning):** säsong för säsong från pågående och bakåt (högst 10 säsonger, så länge åldern är minst 12). Ålder = säsong − födelseår (`Yob` i serielistan, annars från seriens namn, "U13" → säsong − 13). Nivåer vars namn börjar med U eller N och ett tal mellan åldern och åldern + 2 (spelar uppåt). Alla distrikt och alla serier på nivån, sedan `helpers/getplayers` med `pid` per serie. Workern svarar bara med spelarens rader. Spelare byter ofta klubb (testspelaren i U18 SM bytte mellan 2024 och 2027), så sökningen kan inte begränsas till klubben (därav närområdet med valet Hela landet). En säsong tar 65–85 serier. Säsonger som hämtats utan fel sparas i `done` och hämtas inte igen, pågående säsong hämtas alltid.
  - **Begränsning:** tulospalvelu svarar 429 när anropen kommer för tätt. Gränsen verkar bero på hur tunga svaren är: ett 60-tal små serier gick igenom i full fart, men stora serier (U16/U18 SM, 400 kB) gav 429 efter 5–7 anrop även med 2,4 s mellanrum, och spärren varade ca 30 s (mätt 2026-12-14). `tpRetry`: full fart tills första 429, sedan 30 s paus och ett anrop per 2,5 s, upp till 12 försök per anrop. Första hämtningen kan ta flera minuter per säsong. Workerns cache gör att samma serie inte kostar något hos tulospalvelu igen (30 dagar för tidigare säsonger, en timme för pågående).
  - **Målvakter i karriären:** serielistan (`getplayers`) räknar målvaktens matcher som spelade matcher och har inga räddningar, och rollen där är inte pålitlig (målvakter kan stå som KP). Därför hämtas målvaktslistan (`helpers/getgoalkeepers`, se tabellen) för varje serie där spelaren hittats (`careerGk`, tidigare säsonger en gång, `gq`, pågående alltid vid Hämta karriären), även för rader från registret (i bakgrunden när spelaren öppnas): `gg` (matcher som målvakt), `gpl` (i mål), `gga`, `gsv`. Målvaktslistan har ett eget PlayerID. Spelarens vanliga ID står i `LinkID` (8 slumpsiffror + PlayerID + 8 slumpsiffror, `linkPid`), kontrollerat för alla målvakter i U14–U20 2026–27 utan avvikelse. Karriärkortet visar Som utespelare (matcher = `gp − gg`) och Som målvakt (M, I mål, insläppta, räddningar, %). Mål, assist och utvisningar delas inte upp per roll av tulospalvelu: har spelaren inga matcher som utespelare i serien hör de till målvakten, annars står de bland utespelarstatistiken (märkt med *). Vinster och minuter publiceras inte (0). Skannat 2026-12-14: 38 spelare med båda rollerna i U14–U18, där `GoalieGames` < `PlayerGames`. Kräver att Workern driftsätts på nytt (annars svarar den 404 och raden hämtas nästa gång).
  - **Klipp:** lagets spelade matcher i serien (`helpers/getgames`, och förra säsongens serier från karriären om valt), sedan sändning och händelser från Leijonat TV per match (två anrop). Händelser där spelarens ID är målskytt (`g`), assist (`a`) eller utvisad (`u`), videotid med samma `ltvTimes` som matchvyn. Tidsval: senaste 5 eller 10 matcherna, hela säsongen, säsongen och förra säsongen (kräver karriären). Leijonat TV:s `match-event` kan inte filtreras på spelare (`ext-player-id` ignoreras).
  - Verifierat mot riktig data: en MIF-spelares 10 senaste matcher gav 4 klipp, vilket stämmer med protokollen (1 mål, 2 assist, 1 utvisning).
- **Spelschema** (`scheduleCard`, `icsText`): alla kommande matcher (`s.tpNext`), kalenderfil (.ics, iCalendar med VTIMEZONE Europe/Helsinki, heldag när tid saknas) per match eller för hela schemat.

### Installerbar app och drift

- **PWA**: `manifest.webmanifest`, `sw.js` (nätet först för appen, sparad kopia utan nät, anrop till Workern cachas aldrig), ikoner i `icons/`. Registreras bara över http(s), inte när HTML-filen öppnas som fil. `navigator.storage.persist()` begärs. Rutan "Appen på hemskärmen" under Data. Android är testat av användaren, iPhone inte (ingen enhet).
- **Workern** driftsätts från GitHub via `wrangler.toml` när den kopplats till repot (Workers & Pages → tulospalvelu-proxy → Settings → Builds). Den är en enda fil (`proxy/worker.js`), så att den också kan klistras in i Cloudflare-panelen. D1-databasen för karriärregistret läggs in i `wrangler.toml` (`[[d1_databases]]`, binding `DB`), annars tar `wrangler deploy` bort kopplingen. KV-cache (`TP_CACHE`, KV-utrymmet `tulospalvelu-cache`, id i `wrangler.toml`) för versionerade protokoll och laguppställningar, 30 dagar.
- **CI**: `test.yml` (tester och byggkontroll) och `live-check.yml` (kontroll mot tulospalvelu varje måndag och när kontrollen ändras, via Workern eftersom tulospalvelu svarar 403 på direkta anrop från GitHubs servrar i USA, skriver bara antal). Testkommandot listar filerna uttryckligen (`node --test test/*.test.js test/*.test.mjs`), eftersom katalogargument beter sig olika mellan Node-versioner.

## tulospalvelu.leijonat.fi

Inget officiellt API, men öppna interna JSON-endpoints (GET, `accept: application/json`, ingen nyckel, kan ändras utan förvarning, HTTP 429 vid för många anrop). Säsong `2027` = 2026–2027.

| Syfte | Endpoint | Parametrar |
|---|---|---|
| Nivåer | `helpers/getlevels` | `season` |
| Distrikt | `helpers/getdistricts` | `season, levelId` |
| Serier | `serie/helpers/getsubseries` | `season, levelid, districtid` |
| Seriens lag + serieId | `serie/helpers/getsubserie` | `season, subSerieId, teamid=0` |
| Trupp | `helpers/getteamserieroster` | `season, teamid, serieId, lang` |
| Matcher | `helpers/getgames` | `season, subSerieId, teamid, districtid=0, gamedays=3, dog=, levelid=-1, dwl=0` |
| Protokoll | `gamereport/getgamereportdata` | `gameid, season` |
| Laguppställning per match | `game/helpers/getsummary` | `gameid, season, subSerieId, gamelength` (`HomeTeamGameRoster.Players[]`: `PersonID`, `JerseyNr`, `RoleAbbrv`) |
| Seriens spelarstatistik | `helpers/getplayers` | `season, subSerieId, type=0, teamid=0, nop=9999` (tom om serien inte publicerar). `teamid` filtrerar på lag (23 kB i stället för 380 kB). `pid` läses bara av Workern. |
| Officiell tabell | `serie/helpers/getstandings` | `season, subSerieId` (poäng 0 om serien inte visar tabell) |
| Målvaktsstatistik | `helpers/getgoalkeepers` | `season, subSerieId, type=0, teamid=0, nop=9999, levelid` (vilket tal som helst utom 0, t.ex. -1) och `filters[SortedBy]=GoalieGames` (annars tom lista). Tom om serien inte publicerar (U13). Eget PlayerID, spelarens ID i `LinkID`. `GoalieGames` = uppställd, `GoaliePlayedGames` = i mål. `pid` läses bara av Workern. |

Iakttaget 2026-12-14, inte använt: `getplayers` med `type=1` fyller i `PlayerGoalsPP`, `PlayerWinGoal` och utvisningar per längd (med `type=0` är de 0).

Finns inte: spelarens karriär, namnsök, spelarstatistik utan `subSerieId` (500). Förbundets spelarkort (leijonat.fi/pelaajat?lkq=LinkID) är pausade och bakom Cloudflares robotskydd. `helpers/getextsearchgames` (klubbens alla matcher) använder andra match-ID:n än övriga anrop och kan inte kopplas till serier.

**CORS:** tjänsten skickar inga CORS-headers. Därför går alla anrop via `proxy/worker.js`, **driftsatt på https://tulospalvelu-proxy.matti-rantakangas.workers.dev/** (konstanten `TP_DEFAULT_PROXY`). Workern släpper bara igenom endpointsen ovan. Den uppdateras inte automatiskt från repot: ändras `worker.js` måste den klistras in och driftsättas igen i Cloudflare-panelen. Vid utveckling kan en annan proxy sättas med `localStorage.lp_proxy` (inget val i appen).

## Leijonat TV (api.livearenasports.com)

Leijonat TV körs på plattformen LiveArena Sports (site-id `FIHA`). Odokumenterat API, men sändningar och händelser kan läsas utan inloggning och tjänsten tillåter CORS, så appen anropar den direkt (inte via Workern). Header `site-id: FIHA`.

| Syfte | Endpoint | Parametrar |
|---|---|---|
| Sändning för en tulospalvelu-match | `broadcast/` | `external-broadcast-id={GameID}, season, page-size` → lista med `id, extId, streamStart, start, end, competition, cancelled` |
| Händelser | `match-event` | `broadcast-id, site-id=FIHA` → `eventType` (GOAL/PENALTY), `period, minutes, seconds, timeInSecs, timeStamp` (UTC), `actionPlayer`/`assistingPlayers` med `extId` = tulospalvelus PlayerID (namnen används inte) |

Stickprov U13 lohko 3b: 7 av 8 spelade matcher hade sändning och händelser. U18 SM: sändningar med händelser finns tillbaka till säsongen 2023–24. Spelaren läser `?t=` (sekunder) och startar där. Leijonat TV:s egen delningslänk har formen `/{lang}/game/{broadcastId}?t=`.

## Verifierat (2026-11-23)

- MIF U13: 14 matcher, 55–88. Spelade matcher, mål, assist och utvisningsminuter per spelare stämmer exakt mot tulospalvelus egna summeringar.
- SV och FI, filter, skärmbildsläge, egen träningsmatch med resultat och U10 Leijonaliiga (schemamatcher, eget resultat och egna spelare som finns kvar efter ny hämtning) testade i webbläsaren mot riktig data. Inga JS-fel.
- Testerna (27 st, varav 4 för Workern): (resultatmatcher U11–U12, förklaring för U10, matchvyns tidslinje och statistik, målvakter, hämtning, låsning och +/- som finns kvar, officiell +/-, krockval, filter och skärmbildsläge, serie utan resultat, dölja och koppla loss, CSV, språk, uträknad tabell, officiell tabell och serielista, straffläggning, powerplay och +/-).
- U20 SM-serien (Ässät): matcher, mål, assist, utvisningsminuter och +/- för alla 35 spelare stämmer exakt mot tulospalvelus serielista. Målvakter: matcher i mål, räddningar och insläppta stämmer exakt för alla tre mot `getgoalkeepers`. Målvaktsvinster = lagets vinster (U20 7, U13 4). Minuter per match: U13 45, U20 58–65 (målvakt ute i slutet, förlängning). MIF U13: den uträknade tabellen stämmer med matchsiffrorna.
- Matchvy mot riktig data (MIF–Kraft 5–1): skott på mål stämmer (MIF 41 = Krafts 36 räddningar + 5 mål), Krafts målvaktsbyte vid 25:29 (2–0) delar insläppta 2 + 3. U11 (EVU Blue): 10 resultatmatcher, tabell med 24 lag. U10: 6 schemamatcher med förklaring. U20: "Efter straffläggning" och målvaktsbyten i tidslinjen.
- Leijonat TV (2026-12-06): MIF–Kraft 21.11 fick ▶-länk på alla 11 mål och utvisningar (första målet 1:11 → videosekund 273), målvaktsbytet ingen. Testerna är nu 33. **Inte verifierat:** att videon träffar rätt (kräver prenumeration) och att Leijonat TV-appen tar emot `t=`.
- Följda spelare, karriär och klipp (2026-12-14): följa, sök och scoutsida testade i webbläsaren mot riktig data, inga JS-fel. Klipp för en MIF-spelares 10 senaste matcher: 4 klipp, stämmer med protokollen. Karriären för samma spelare: säsongen 2026–27 gicks igenom (82 serier, inga rader, rätt eftersom U13 Valkoinen inte publicerar spelarstatistik). 2025–26 (106 serier) avbröts: efter tidigare tester spärrade tulospalvelu nästan varje anrop (ca 3 serier per minut). Testerna är nu 37 (varav 5 för Workern). **Inte verifierat:** karriären för en äldre spelare i hela sin längd, och Workerns `pid`-filter och cache i Cloudflare (Workern måste driftsättas på nytt, utan den fungerar appen men hämtar hela svaren).
- Karriärregistret (2026-12-14): 42 tester (registrets SQL mot node:sqlite, inmatning med nyckel, ofärdig säsong används inte, jobbet skriver bara ändrade serier och hoppar över klara säsonger, inga namn i loggen, närområdet och Hela landet i appen). Jobbet mot riktiga tulospalvelu med lokal SQLite i stället för D1 (25 min, säsongen 2025–26): 27 juniornivåer, 260 serier, 235 hann sparas (66 000 rader, 15 000 spelare, 3 MB), ca 10 serier per minut, 7 gånger 429. En hel säsong tar alltså ca 30 min och 66 000 skrivna rader, så första fyllningen av 10 säsonger tar ca 8 nätter (skrivgränsen), sedan skrivs bara ändrade rader. Närområdet i appen, U18-spelare utan register: pågående säsong klar på 45 s (2 serier hittade), föregående säsong 47 serier i närområdet och ca 10 serier per minut på grund av 429. För SM-nivåer är närområdet nästan hela landet (klubbar från hela landet), så tidigare säsonger klarar inte två minuter utan registret. I drift (2026-12-14): första Actions-körningen gick igenom säsongen 2026–27 på 18 min (171 serier, klar) och fortsatte med 2025–26. `career?pid=` svarar på 0,2 s och ger samma rader som direktsökningen för en U18-spelare. D1: inmatningen läser inga rader, ca 0,2 ms per fråga. Appen mot registret i webbläsaren: U18-spelaren visade 2026–27 från registret 0,2 s efter att sidan öppnats, knappen "Sök saknade säsonger (5)". Testerna är nu 44. Efter omgörningen av utseendet (2026-12-14): 54 tester, skärmbilder av alla vyer mot riktig MIF-data via `proxy/server.js`, inga JS-fel.
- Målvakt och utespelare (2026-12-14): 48 tester. I webbläsaren mot riktig MIF U13-data via `proxy/server.js` (startas med `NODE_USE_ENV_PROXY=1` bakom en proxy): spelaren med båda rollerna fick 16 matcher, 5 som utespelare (1 assist, 16 utv.min) och 11 som målvakt (367 räddningar, 69 insläppta, 12 utv.min), samma som laguppställningar och protokoll. Inga JS-fel. Karriärens målvaktsanrop kontrollerat mot en U15-spelare (6 matcher, 21 insläppta, 171 räddningar). **Inte verifierat:** målvaktskarriären genom den driftsatta Workern (den måste driftsättas på nytt).
- Egna lag i karriären (2026-12-14): en MIF-spelare fick 2026–27 U13 Valkoinen 17 matcher 2+2 från protokollen, samma som spelarsidan. Raderna har också målvaktsfälten (`gg`, `gpl`, `gga`, `gsv`) så att karriärens uppdelning i utespelare och målvakt fungerar.
- Avancerad analys (2026-12-16): 64 tester. I webbläsaren mot riktig data via `proxy/server.js`, inga JS-fel: MIF U13 (20 matcher, powerplay-tid i alla 20, 78 utvisningar grupperade, summorna stämmer med de enkla korten: 9 PP-mål, 18 insläppta i boxplay, 69–134 i mål per läge), matchvyn (MIF–APV: 0:28 + 3:32 = 4:00 = två APV-utvisningar, 6:00 = tre MIF-utvisningar), och ett U20 SM-lag (position i 28 av 28 matcher, Backar-filtret i Utespelare och Hela serien).
- **Inte testat på riktiga telefoner.**

## Idéer som inte är gjorda

- Skott, skottprocent, tekningar och istid per spelare för U20 SM-sarja (`getsummary` har dem några dagar efter matchen, inga andra juniorserier).
- Inmatning under matchen (skott, tekningar, vilka som är på isen) för yngre serier, om någon ber om det.
- Scouting ur karriärregistret: percentiler, genombrott och nivåjämförelse (planerat, se analysen i sessionen 2026-12-16).

- Dela listor och matchrapporter som bild direkt till WhatsApp.
- Delad lagdata mellan flera ledare (Worker + KV + lagkod), men namnen hamnar då på en server.
