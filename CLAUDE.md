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
src/filapp/app.js                 all logik (redigera här)
src/filapp/Lagets_poangliga.html  HTML + CSS, app.js klistras in av build.py
src/filapp/build.py               python src/filapp/build.py
test/app.test.js                  appens tester (app.js i en sandlåda mot fejkad tulospalvelu)
test/worker.test.mjs              Workerns tester (fejkad KV och tulospalvelu)
scripts/live-check.js             daglig kontroll mot riktiga tulospalvelu (GitHub Actions)
.github/workflows/test.yml         tester vid varje push + kontroll att index.html är byggd
.github/workflows/live-check.yml   live-check varje måndag 04:15 UTC (mejl vid fel)
manifest.webmanifest, sw.js, icons/  installerbar app (PWA)
wrangler.toml                     driftsättning av Workern från GitHub (Workers Builds)
proxy/worker.js                   Cloudflare Worker-proxy (driftsatt, se nedan)
proxy/server.js                   lokal server + proxy: node proxy/server.js → http://localhost:8787
```

Arbetsflöde: ändra `app.js` (och CSS i HTML-filen) → `python src/filapp/build.py` → `node --test test/*.test.js test/*.test.mjs` → commit → push. GitHub Pages uppdateras inom någon minut.

## Appen

Ren JS utan ramverk. `render()` bygger om `#app` via `innerHTML`. Klick hanteras med en delegerad lyssnare på `data-a="<action>"`. Flikar: **Lista**, **Matcher**, **Spelare**, **Data**. Säsongsväljare högst upp, språkväljare SV/FI uppe till höger (sparas i `lp_lang`, standard från webbläsarens språk).

### Datamodell (localStorage `lp_data_v1`)

```js
D = { v:2, last:ISO|null, changes:Number, seasons:[{
  id, lag, serie, sasong, created, pm:Boolean,          // pm = visa/registrera +/-
  tp:{season, ssid, tid, serieId},                       // koppling till tulospalvelu (saknas för manuella lag)
  tpAt, tpNext:[...], tpNores:Boolean, tpSkip:[GameID], tpLevel:"full"|"proto"|"res"|"sched",  // senast hämtat, nästa matcher, serie utan resultat, bortvalda matcher
  tpTable:{official, lines:[rank], rows:[{id?,name,gp,w,t,l,gf,ga,pts,rank}]},  // serietabell
  tpSeries:[{id,n,t,tid,gp,g,a,u,pm}],                   // hela seriens spelare (bara om tulospalvelu publicerar dem)
  // tp.flags={stats,standings,winPoints}, tp.abbr = lagets förkortning i serien
  players:[{id, nr, name, pos:"UP"|"MV", tpid?, tpName?, hide?}],
  matches:[{id, date, opp, type:"serie"|"tr"|"cup", players:[pid], ts,
            gid?, nores?, res?:[egna,insläppta], xgid?, notGid?:[GameID],
            gk?:[{pid, sv, ga, w:0|1, sec}],                 // egna målvakter i matchen (från protokollet)
            nostats?, ores?:[egna,insläppta],               // resultatmatch: officiellt resultat utan protokoll (U11–U12)
            sheet?:{h, a, home, time, rink, spec, ft, ps:{n,g,sv,pim,pp}, refs, ev:[...], gk:[...]},  // protokollet för matchvyn
            ltv?:{at, id?, v?, t?:{"g71":193, "u697":1083}, err?}}],  // Leijonat TV: sändnings-id och videosekund per mål/utvisning (nyckel typ+matchsekund)
  goals:[{id, mid, k?, so?, pp?, scorer, a1, a2, ice:[pid], ts}],  // k = händelse-ID ("Goal_9"), so = avgörande straffslag, pp = powerplay
  ga:[{id, mid, k?, so?, pp?, ice:[pid], ts}],
  pens:[{id, mid, pid, min, ts}]
}]}
```

Inställningar för gränssnittet ligger i separata `lp_*`-nycklar (tab, stat, top, hide, ftype, fper, view, sown, sid, mid, lang, proxy). `changes` räknar bara egna ändringar (sådant som inte kan hämtas igen). `changed(false)` används för hämtad data.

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

**Leijonat TV-klipp:** när en låst match med protokoll öppnas hämtar `ltvCheck` sändningen och dess händelser från Leijonat TV (se nedan) och sparar videosekunden per mål och utvisning i `m.ltv` (inga namn). Mål och utvisningar får då en ▶-länk `https://www.leijonat.tv/{sv|fi}/game?ext-id={GameID}&season-id={season}&t={sek}`, och noten under matchen får "Se på Leijonat TV ↗". Händelsens klockslag är när den *registrerades*. Uppmätt mot matchklockan som syns i videon (12 händelser, tre matcher, december 2026) kom registreringen 14–77 s efter händelsen, och i 3 av 18 MIF-matcher kom enstaka händelser 2–10 min för sent. Därför (`ltvTimes`): uppskattad tid = min över denna och alla senare händelser av (registrering − matchtid) + egen matchtid (klockan går aldrig fortare än verkligheten, så en sent registrerad händelse rättas av senare händelser), och länken startar `LTV_LEAD` = 100 s före det. Mot facit startade alla uppmätta händelser 23–86 s före händelsen. Användarens krav: aldrig för sent, hellre för tidigt. Exakta tider skulle kräva Leijonat TV:s klockdata (`match-event/clock-info`, `broadcast/rules/match-event-offset`), men den kräver inloggning med Gold-paket och kan inte användas av appen. Videorna har inga avbrott (`EXT-X-DISCONTINUITY` bara i början) och är 11–27 s kortare än sändningstiden. `LTV_V` (nu 2) i `m.ltv.v`: höj när uträkningen ändras, så räknas sparade tider om. Ihopparning: Leijonat TV:s `eventType` (GOAL/PENALTY) + `timeInSecs` = protokollets typ + `GameTime` (11 av 11 för MIF–Kraft). Hämtas en gång per match, matcher från de senaste 3 dagarna och misslyckade hämtningar igen efter 6 timmar. Matcher utan sändning får inga länkar. Leijonat TV har app-länkar för Android (`assetlinks.json`, `com.livearena.fiha.play`) och iOS (`apple-app-site-association`), så länkarna öppnas i Leijonat TV-appen om den är installerad, annars i webbläsaren. Videon kräver inloggning och prenumeration.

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
- `malvakt`: match, nr, `resultat`=räddningar-insläppta (t.ex. 23-1), `minuter`=minuter i mål (decimaler), `pos`=V vid vinst.
- `spelare_nr` är mellanslagsseparerade nummer (komma är decimaltecken i finsk Excel). Det gamla v1-formatet stöds inte längre.

### Lagsida, spelarsida och spelschema

- **Laget** (vy i Lista, `teamStats`/`viewTeam`): V–O–F, mål, vinst%, form (senaste 5), hemma/borta, mål per period, powerplay% och boxplay%, skott och utvisningsminuter per match, största vinst och förlust. Filtren gäller. Powerplay-tillfällen = motståndarens utvisningar på 2/4/5 min, och samtidiga lika långa utvisningar tar ut varandra (ungefärligt). Rekordet stämmer med tabellen (U13, U20).
- **Spelarsida** (`viewPlayer`, öppnas från raderna i Utespelare/Målvakter/Serien och från Spelare): nyckeltal, poäng per match, PP-poäng, placering i serien, poängsvit (nu/längsta), bästa match, poängkurva (SVG, en serie, tooltip per punkt) och match för match (tryck öppnar matchrapporten). Målvakter: i mål, vinster, rädd%, minuter.
- **Spelschema** (`scheduleCard`, `icsText`): alla kommande matcher (`s.tpNext`), kalenderfil (.ics, iCalendar med VTIMEZONE Europe/Helsinki, heldag när tid saknas) per match eller för hela schemat.

### Installerbar app och drift

- **PWA**: `manifest.webmanifest`, `sw.js` (nätet först för appen, sparad kopia utan nät, anrop till Workern cachas aldrig), ikoner i `icons/`. Registreras bara över http(s), inte när HTML-filen öppnas som fil. `navigator.storage.persist()` begärs. Rutan "Appen på hemskärmen" under Data. Android är testat av användaren, iPhone inte (ingen enhet).
- **Workern** driftsätts från GitHub via `wrangler.toml` när den kopplats till repot (Workers & Pages → tulospalvelu-proxy → Settings → Builds). KV-cache (`TP_CACHE`, KV-utrymmet `tulospalvelu-cache`, id i `wrangler.toml`) för versionerade protokoll och laguppställningar, 30 dagar.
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
| Laguppställning per match | `game/helpers/getsummary` | `gameid, season, subSerieId, gamelength` |
| Seriens spelarstatistik | `helpers/getplayers` | `season, subSerieId, type=0, teamid=0, nop=9999` (tom om serien inte publicerar) |
| Officiell tabell | `serie/helpers/getstandings` | `season, subSerieId` (poäng 0 om serien inte visar tabell) |

**CORS:** tjänsten skickar inga CORS-headers. Därför går alla anrop via `proxy/worker.js`, **driftsatt på https://tulospalvelu-proxy.matti-rantakangas.workers.dev/** (konstanten `TP_DEFAULT_PROXY`). Workern släpper bara igenom endpointsen ovan. Den uppdateras inte automatiskt från repot: ändras `worker.js` måste den klistras in och driftsättas igen i Cloudflare-panelen. Användaren kan ange en annan proxy under Data → Anslutning (`lp_proxy`).

## Leijonat TV (api.livearenasports.com)

Leijonat TV körs på plattformen LiveArena Sports (site-id `FIHA`). Odokumenterat API, men sändningar och händelser kan läsas utan inloggning och tjänsten tillåter CORS, så appen anropar den direkt (inte via Workern). Header `site-id: FIHA`.

| Syfte | Endpoint | Parametrar |
|---|---|---|
| Sändning för en tulospalvelu-match | `broadcast/` | `external-broadcast-id={GameID}, season, page-size` → lista med `id, extId, streamStart, start, end, competition, cancelled` |
| Händelser | `match-event` | `broadcast-id, site-id=FIHA` → `eventType` (GOAL/PENALTY), `period, minutes, seconds, timeInSecs, timeStamp` (UTC), namn (används inte) |

Stickprov U13 lohko 3b: 7 av 8 spelade matcher hade sändning och händelser. Spelaren läser `?t=` (sekunder) och startar där. Leijonat TV:s egen delningslänk har formen `/{lang}/game/{broadcastId}?t=`.

## Verifierat (2026-11-23)

- MIF U13: 14 matcher, 55–88. Spelade matcher, mål, assist och utvisningsminuter per spelare stämmer exakt mot tulospalvelus egna summeringar.
- SV och FI, filter, skärmbildsläge, egen träningsmatch med resultat och U10 Leijonaliiga (schemamatcher, eget resultat och egna spelare som finns kvar efter ny hämtning) testade i webbläsaren mot riktig data. Inga JS-fel.
- Testerna (27 st, varav 4 för Workern): (resultatmatcher U11–U12, förklaring för U10, matchvyns tidslinje och statistik, målvakter, hämtning, låsning och +/- som finns kvar, officiell +/-, krockval, filter och skärmbildsläge, serie utan resultat, dölja och koppla loss, CSV, språk, uträknad tabell, officiell tabell och serielista, straffläggning, powerplay och +/-).
- U20 SM-serien (Ässät): matcher, mål, assist, utvisningsminuter och +/- för alla 35 spelare stämmer exakt mot tulospalvelus serielista. Målvakter: matcher i mål, räddningar och insläppta stämmer exakt för alla tre mot `getgoalkeepers`. Målvaktsvinster = lagets vinster (U20 7, U13 4). Minuter per match: U13 45, U20 58–65 (målvakt ute i slutet, förlängning). MIF U13: den uträknade tabellen stämmer med matchsiffrorna.
- Matchvy mot riktig data (MIF–Kraft 5–1): skott på mål stämmer (MIF 41 = Krafts 36 räddningar + 5 mål), Krafts målvaktsbyte vid 25:29 (2–0) delar insläppta 2 + 3. U11 (EVU Blue): 10 resultatmatcher, tabell med 24 lag. U10: 6 schemamatcher med förklaring. U20: "Efter straffläggning" och målvaktsbyten i tidslinjen.
- Leijonat TV (2026-12-06): MIF–Kraft 21.11 fick ▶-länk på alla 11 mål och utvisningar (första målet 1:11 → videosekund 273), målvaktsbytet ingen. Testerna är nu 33. **Inte verifierat:** att videon träffar rätt (kräver prenumeration) och att Leijonat TV-appen tar emot `t=`.
- **Inte testat på riktiga telefoner.**

## Idéer som inte är gjorda

- Dela listor och matchrapporter som bild direkt till WhatsApp.
- Delad lagdata mellan flera ledare (Worker + KV + lagkod), men namnen hamnar då på en server.
- Dela upp app.js i moduler som byggs ihop till en fil.
