/* ---------- förklaringar till siffrorna ----------
   Ett litet (i) i kortets rubrik (infoBtn) och prickat understrukna rader (infoLbl) öppnar en ruta
   nedifrån med vad siffran visar, varifrån den kommer, hur den räknas och vad den kan användas till.
   Raden man tryckte på är markerad och rullas fram. Texterna skrivs för föräldrar och ledare utan
   förkunskaper: inga interna namn, inga hänvisningar till hur appen byggts. Visas inte i
   skärmbildsläget eller på delade bilder (S.shot). INFO[k]() = {t, src?, intro?, items:[{m, n, what, src?, how?, use?}]}. Kortets src visas en gång längst ned, och
   bara de poster som har en annan källa visar sin egen. */

const INFO_SRC={
  proto:()=>T("Matchprotokollen i tulospalvelu.leijonat.fi, som appen redan hämtat för lagets matcher.","Tulospalvelu.leijonat.fi:n otteluiden pöytäkirjat, jotka sovellus on jo hakenut joukkueen otteluista."),
  reg:()=>T("Spelarstatistiken för alla juniorserier i Finland i tulospalvelu.leijonat.fi. Appen sammanställer den varje natt (utan namn och födelsedatum).","Kaikkien Suomen junioreiden sarjojen pelaajatilastot tulospalvelu.leijonat.fi:ssä. Sovellus kokoaa ne joka yö (ilman nimiä ja syntymäaikoja)."),
};
const INFO={
  ppt:()=>({src:INFO_SRC.proto(),t:T("Powerplay och boxplay i tid","Yli- ja alivoima ajassa"),
    intro:T("Hur mycket av matcherna laget spelat med en spelare mer (powerplay) eller en spelare mindre (boxplay), och hur många mål det gav.","Kuinka suuren osan otteluista joukkue on pelannut yhdellä pelaajalla enemmän (ylivoima) tai vähemmän (alivoima), ja kuinka monta maalia siitä syntyi."),
    items:[
      {m:"pp",n:T("Powerplay per match","Ylivoimaa per ottelu"),
        what:T("Hur länge laget i snitt spelat i powerplay per match (minuter:sekunder).","Kuinka kauan joukkue on keskimäärin pelannut ylivoimalla per ottelu (minuutit:sekunnit)."),
        src:INFO_SRC.proto(),
        how:T("Protokollet anger tiden i powerplay för båda lagen per period. Summan delas med antalet matcher. 4 mot 4 räknas inte, och en utvisning som slutar med ett mål räknas bara fram till målet. Under rutan står antalet mål och den sammanlagda tiden.","Pöytäkirjassa on molempien joukkueiden ylivoima-aika erittäin. Summa jaetaan otteluiden määrällä. 4 vastaan 4 ei lasketa, ja maaliin päättyvä jäähy lasketaan vain maaliin asti. Ruudun alla on maalien määrä ja yhteenlaskettu aika."),
        use:T("Visar hur mycket tid laget får i powerplay, och därmed hur mycket det lönar sig att öva på det.","Kertoo, kuinka paljon joukkue saa ylivoima-aikaa ja siten kuinka paljon sen harjoittelu kannattaa.")},
      {m:"bp",n:T("Boxplay per match","Alivoimaa per ottelu"),
        what:T("Hur länge laget i snitt spelat med en spelare mindre per match.","Kuinka kauan joukkue on keskimäärin pelannut alivoimalla per ottelu."),
        src:INFO_SRC.proto(),how:T("Som powerplay, fast motståndarens tid i powerplay.","Kuten ylivoima, mutta vastustajan ylivoima-aika."),
        use:T("Mycket tid i boxplay betyder många egna utvisningar. Jämför med Utvisningar per typ för att se vilka.","Paljon alivoimaa tarkoittaa paljon omia jäähyjä. Vertaa Jäähyt tyypeittäin -korttiin nähdäksesi, millaisia ne ovat.")},
      {m:"pp10",n:T("Mål per 10 min powerplay","Maalia / 10 min ylivoimaa"),
        what:T("Hur effektivt powerplay är: antal mål per tio minuter i powerplay. Högre är bättre.","Kuinka tehokas ylivoima on: maaleja kymmentä ylivoimaminuuttia kohden. Suurempi on parempi."),
        src:INFO_SRC.proto(),
        how:T("Mål i powerplay delat med tiden i powerplay, gånger 10 minuter. Exempel: 3 mål på 15 minuter = 2,0.","Ylivoimamaalit jaettuna ylivoima-ajalla, kertaa 10 minuuttia. Esimerkki: 3 maalia 15 minuutissa = 2,0."),
        use:T("Rättvisare än powerplay i procent (mål per utvisning), eftersom ett mål avslutar utvisningen och en 5 minuters utvisning ger mer tid än en på 2 minuter.","Reilumpi kuin ylivoimaprosentti (maalit per jäähy), koska maali päättää jäähyn ja 5 minuutin jäähy antaa enemmän aikaa kuin 2 minuutin.")},
      {m:"bp10",n:T("Insläppta per 10 min boxplay","Päästettyä / 10 min alivoimaa"),
        what:T("Hur bra boxplay är: insläppta mål per tio minuter med en spelare mindre. Lägre är bättre.","Kuinka hyvä alivoima on: päästettyjä maaleja kymmentä alivoimaminuuttia kohden. Pienempi on parempi."),
        src:INFO_SRC.proto(),how:T("Mål insläppta i boxplay delat med tiden i boxplay, gånger 10 minuter.","Alivoimalla päästetyt maalit jaettuna alivoima-ajalla, kertaa 10 minuuttia.")},
      {m:"match",n:T("Tid i powerplay (matchen)","Ylivoima-aika (ottelu)"),
        what:T("Hur länge vardera laget spelade i powerplay i den här matchen, per period och totalt.","Kuinka kauan kumpikin joukkue pelasi ylivoimalla tässä ottelussa, erittäin ja yhteensä."),
        src:T("Matchens protokoll i tulospalvelu.","Ottelun pöytäkirja tulospalvelussa."),
        how:T("Domarnas egen tid. 4 mot 4 räknas inte, och en utvisning som slutar med mål räknas bara fram till målet. Därför kan tiden vara kortare än utvisningarna tillsammans.","Tuomariston oma aika. 4 vastaan 4 ei lasketa, ja maaliin päättyvä jäähy lasketaan vain maaliin asti. Siksi aika voi olla lyhyempi kuin jäähyt yhteensä.")},
    ]}),
  pen:()=>({src:INFO_SRC.proto(),t:T("Utvisningar per typ","Jäähyt tyypeittäin"),
    intro:T("Vilka sorters utvisningar laget (eller spelaren) får, jämfört med motståndarna.","Millaisia jäähyjä joukkue (tai pelaaja) saa verrattuna vastustajiin."),
    items:[
      {m:"cats",n:T("Typerna","Tyypit"),
        what:T("Utvisningarna i sex grupper efter orsaken som står i protokollet:","Jäähyt kuuteen ryhmään pöytäkirjan syyn mukaan:")+"<br><b>"+T("Klubba","Maila")+"</b>: "+T("hakning, slag, slag på skridsko, hög klubba, tackling med klubban, klubbända, spjutning.","koukkaaminen, huitominen, kampitus, korkea maila, poikittainen maila, päittäminen mailalla, keihästys.")
          +"<br><b>"+T("Hålla","Kiinnipito")+"</b>: "+T("fasthållning, hindra spelare, hindra målvakten.","kiinnipito, estäminen, maalivahdin estäminen.")
          +"<br><b>"+T("Fysiskt","Taklaus")+"</b>: "+T("hårt spel, mot huvudet, mot sargen, otillåten tackling, armbåge, knä, bakifrån, slagsmål, sparkar.","väkivaltaisuus, taklaus päähän, laitataklaus, sääntöjenvastainen taklaus, kyynärpää, polvi, selästä, tappelu, potkaisu.")
          +"<br><b>"+T("Uppförande","Käytös")+"</b>: "+T("osportsligt uppträdande, filmning, matchstraff för uppförande.","epäurheilijamainen käytös, filmaus, käytösrangaistus.")
          +"<br><b>"+T("Lag","Joukkue")+"</b>: "+T("för många spelare på isen, fördröjning, felaktigt byte.","liian monta pelaajaa, pelin viivyttäminen, virheellinen vaihto.")
          +"<br><b>"+T("Övrigt","Muut")+"</b>: "+T("allt annat.","kaikki muut."),
        src:T("Orsaken till varje utvisning i matchprotokollen.","Jokaisen jäähyn syy otteluiden pöytäkirjoissa."),
        how:T("Bara utvisningar på 2–5 minuter räknas, alltså de som ger motståndaren powerplay. Straffslag räknas inte.","Vain 2–5 minuutin jäähyt lasketaan, eli ne, joista vastustaja saa ylivoiman. Rangaistuslaukauksia ei lasketa."),
        use:T("Tumregel: klubbutvisningar kommer ofta när spelaren är ett steg efter och försöker stoppa motståndaren med klubban, vilket kan tyda på att skridskoåkning eller positionsspel behöver tränas. Fysiska utvisningar och uppförande handlar oftare om humör och regelkunskap.","Nyrkkisääntö: mailajäähyt tulevat usein, kun pelaaja on askeleen myöhässä ja yrittää pysäyttää vastustajan mailalla, mikä voi kertoa luistelun tai sijoittumisen harjoittelutarpeesta. Taklaus- ja käytösjäähyt liittyvät useammin tunteisiin ja sääntötuntemukseen.")},
      {m:"avg",n:T("Utvisningar per match","Jäähyjä per ottelu"),
        what:T("Antal utvisningar på 2–5 minuter per match, för laget och för motståndarna.","2–5 minuutin jäähyjen määrä per ottelu, joukkueelle ja vastustajille."),src:INFO_SRC.proto()},
      {m:"big",n:T("Personliga straff (10–20 min)","Henkilökohtaiset (10–20 min)"),
        what:T("Antal personliga straff på 10 eller 20 minuter, totalt. De ger inget powerplay (laget spelar fullt), men spelaren får sitta av hela tiden.","Henkilökohtaisten 10 tai 20 minuutin rangaistusten määrä yhteensä. Niistä ei tule ylivoimaa (joukkue pelaa täysillä), mutta pelaaja istuu koko ajan."),
        src:INFO_SRC.proto(),how:T("Räknas för sig och ingår inte i typerna ovan. De kommer ofta tillsammans med en vanlig utvisning.","Lasketaan erikseen eivätkä ne sisälly yllä oleviin tyyppeihin. Ne tulevat usein tavallisen jäähyn lisäksi.")},
    ]}),
  penw:()=>({src:INFO_SRC.proto(),t:T("När utvisningarna kommer","Milloin jäähyt tulevat"),
    intro:T("När under matchen och vid vilken ställning laget och motståndarna drar på sig utvisningar. Siffrorna är antal utvisningar på 2–5 minuter.","Missä vaiheessa ottelua ja millä tilanteella joukkue ja vastustajat ottavat jäähyjä. Luvut ovat 2–5 minuutin jäähyjen määriä."),
    items:[
      {m:"per",n:T("Per period","Erittäin"),what:T("Antal utvisningar i varje period och i förlängningen.","Jäähyjen määrä kussakin erässä ja jatkoajalla."),src:INFO_SRC.proto(),
        use:T("Många utvisningar i sista perioden kan tyda på trötthet.","Paljon jäähyjä viimeisessä erässä voi kertoa väsymyksestä.")},
      {m:"last2",n:T("Sista 2 min av en period","Erän 2 viimeistä minuuttia"),
        what:T("Utvisningar under de två sista minuterna av en period.","Jäähyt erän kahden viimeisen minuutin aikana."),
        src:INFO_SRC.proto(),how:T("Periodens längd tas ur matchen: 15 minuter i U13 och yngre, annars 20.","Erän pituus otetaan ottelusta: 15 minuuttia U13:ssa ja nuoremmilla, muuten 20.")},
      {m:"state",n:T("Ställningen hos det utvisade laget vid tiden för utvisningen","Jäähyn saaneen joukkueen tilanne jäähyn hetkellä"),
        what:T("Om det utvisade laget låg i ledning, oavgjort eller i underläge vid tiden för utvisningen. I lagets kolumn är det alltså vår ställning, i motståndarnas kolumn deras.","Oliko jäähyn saanut joukkue johdossa, tasan vai tappiolla jäähyn tullessa. Joukkueen sarakkeessa on siis oma tilanteemme, vastustajien sarakkeessa heidän."),
        src:T("Tiden för utvisningen och målen i protokollen.","Jäähyn ja maalien ajat pöytäkirjoissa."),
        use:T("Många utvisningar i underläge kan tyda på frustration, många i ledning på att laget backar hem och försvarar sig för passivt.","Paljon jäähyjä tappiolla voi kertoa turhautumisesta, paljon johdossa siitä, että joukkue puolustaa liian passiivisesti.")},
    ]}),
  gs:()=>({src:INFO_SRC.proto(),t:T("Matchsituationer","Pelitilanteet"),
    intro:T("Hur matcherna slutar beroende på hur de börjat och utvecklats, och när målen kommer. V–O–F = vinster, oavgjorda och förluster. Resultatet är matchens slutresultat, även efter förlängning och straffar.","Miten ottelut päättyvät sen mukaan, miten ne alkoivat ja kehittyivät, ja milloin maalit syntyvät. V–T–H = voitot, tasapelit ja tappiot. Tulos on ottelun lopputulos, myös jatkoajan ja voittolaukausten jälkeen."),
    items:[
      {m:"first",n:T("Första målet","Avausmaali"),what:T("Resultatet i matcher där vi gjorde första målet, och i matcher där motståndaren gjorde det. M = antal matcher.","Tulos otteluissa, joissa teimme avausmaalin, ja otteluissa, joissa vastustaja teki sen. O = otteluiden määrä."),
        src:T("Målens tid och ställning i protokollen.","Maalien ajat ja tilanteet pöytäkirjoissa."),
        use:T("Visar hur viktig starten är för laget och om laget kan vända en match.","Kertoo, kuinka tärkeä alku on joukkueelle ja pystyykö joukkue kääntämään ottelun.")},
      {m:"after2",n:T("Efter två perioder","Kahden erän jälkeen"),what:T("Resultatet sorterat efter ställningen när två perioder spelats.","Tulos jaoteltuna sen mukaan, mikä tilanne oli kahden erän jälkeen."),src:INFO_SRC.proto(),
        use:T("Visar om laget håller en ledning och orkar i sista perioden.","Kertoo, pitääkö joukkue johtoasemansa ja jaksaako se viimeisessä erässä.")},
      {m:"two",n:T("Lett eller legat under med 2 mål","Johdettu tai oltu tappiolla 2 maalilla"),
        what:T("Resultatet i matcher där laget någon gång lett med minst 2 mål, och där laget någon gång legat under med minst 2 mål.","Tulos otteluissa, joissa joukkue johti jossain vaiheessa vähintään 2 maalilla, ja otteluissa, joissa se oli jossain vaiheessa vähintään 2 maalia tappiolla."),src:INFO_SRC.proto(),
        use:T("Den första raden visar om laget släpper ledningar, den andra om laget ger upp eller kommer tillbaka.","Ensimmäinen rivi kertoo, menettääkö joukkue johtoja, toinen, luovuttaako joukkue vai nouseeko se.")},
      {m:"goals",n:T("Mål enligt ställning","Maalit tilanteen mukaan"),
        what:T("Gjorda och insläppta mål beroende på ställningen strax före målet, sett från vårt lag: i ledning, oavgjort eller i underläge.","Tehdyt ja päästetyt maalit sen mukaan, mikä tilanne oli juuri ennen maalia omasta näkökulmasta: johdossa, tasan tai tappiolla."),src:INFO_SRC.proto(),
        use:T("Visar om laget slutar spela när det leder eller tar i först när det ligger under.","Kertoo, lopettaako joukkue pelaamisen johdossa tai yrittääkö se tosissaan vasta tappiolla.")},
      {m:"last2",n:T("Mål sista 2 min av en period","Maalit erän 2 viimeisellä minuutilla"),what:T("Mål under de två sista minuterna av en period (15 minuters perioder i U13 och yngre, annars 20).","Maalit erän kahden viimeisen minuutin aikana (U13:ssa ja nuoremmilla 15 minuutin erät, muuten 20)."),src:INFO_SRC.proto()},
      {m:"resp",n:T("Svarsmål inom 2 min","Vastausmaali 2 min sisällä"),
        what:T("I lagets kolumn: hur ofta vi gjort mål inom 2 minuter efter att ha släppt in ett. I motståndarnas kolumn: hur ofta de gjort mål inom 2 minuter efter vårt mål.","Joukkueen sarakkeessa: kuinka usein olemme tehneet maalin 2 minuutin sisällä päästetystä maalista. Vastustajien sarakkeessa: kuinka usein he ovat tehneet maalin 2 minuutin sisällä omasta maalistamme."),src:INFO_SRC.proto(),
        use:T("Tränare talar ofta om bytet efter ett mål. Många insläppta svarsmål kan betyda att laget tappar koncentrationen efter att ha gjort mål.","Valmentajat puhuvat usein maalin jälkeisestä vaihdosta. Moni päästetty vastausmaali voi kertoa, että keskittyminen herpaantuu oman maalin jälkeen.")},
    ]}),
  pairs:()=>({t:T("Kombinationer","Yhdistelmät"),
    items:[
      {m:"pts",n:T("Vanligaste kombinationerna","Yleisimmät yhdistelmät"),
        what:T("Spelarpar som båda fått poäng på samma mål: den ena gjorde målet och den andra assisterade, eller båda assisterade. Siffran är antal sådana mål. Visas från 3 mål.","Pelaajaparit, jotka ovat molemmat saaneet pisteen samasta maalista: toinen teki maalin ja toinen syötti, tai molemmat syöttivät. Luku on tällaisten maalien määrä. Näytetään 3 maalista alkaen."),
        src:T("Målskytt och assist i matchprotokollen. Avgörande straffar räknas inte.","Maalintekijä ja syöttäjät pöytäkirjoissa. Ratkaisevia voittolaukauksia ei lasketa."),
        use:T("Visar vilka spelare som hittar varandra, till hjälp när kedjorna sätts ihop.","Kertoo, mitkä pelaajat löytävät toisensa, apuna ketjujen kokoamisessa.")},
      {m:"ice",n:T("Par på isen","Parit jäällä"),
        what:T("Mål för och emot när båda spelarna var på isen, och skillnaden (+/-). Visas från 4 mål.","Tehdyt ja päästetyt maalit, kun molemmat pelaajat olivat jäällä, ja erotus (+/-). Näytetään 4 maalista alkaen."),
        src:T("Vilka som var på isen vid målen. Förbundet anger det bara i en del serier, annars fyller ni i det själva med På isen vid målen i matchvyn.","Ketkä olivat jäällä maalien aikana. Liitto ilmoittaa sen vain osassa sarjoja, muuten täytätte sen itse ottelunäkymän Jäällä-kohdasta."),
        how:T("Samma regel som +/-: mål i powerplay räknas inte, målvakter räknas inte. Visas bara när det står vilka som var på isen för minst 60 % av målen, annars blir siffrorna missvisande.","Sama sääntö kuin +/-:ssa: ylivoimamaaleja ei lasketa, maalivahteja ei lasketa. Näytetään vain, kun jäällä olleet on merkitty vähintään 60 %:iin maaleista, muuten luvut olisivat harhaanjohtavia."),
        use:T("Visar vilka par som fungerar på isen. Med få mål kan slumpen avgöra, så se det som en ledtråd.","Kertoo, mitkä parit toimivat jäällä. Pienillä maalimäärillä sattuma voi ratkaista, joten pidä sitä vihjeenä.")},
    ]}),
  pos:()=>({t:T("Position","Pelipaikka"),
    items:[{m:"fd",n:T("Forward eller back","Hyökkääjä vai puolustaja"),
      what:T("Om spelaren spelar forward eller back. Används för positionsvalet i listorna och för jämförelsen med jämnåriga.","Pelaako pelaaja hyökkääjänä vai puolustajana. Käytetään listojen pelipaikkavalinnassa ja ikätoverivertailussa."),
      src:T("Laguppställningen i varje match i tulospalvelu. Förbundet anger positionen i de högre serierna (U16–U20 SM, Mestis och delvis U15), nästan aldrig i U13–U14.","Jokaisen ottelun kokoonpano tulospalvelussa. Liitto ilmoittaa pelipaikan ylemmissä sarjoissa (U16–U20 SM, Mestis ja osin U15), U13–U14:ssä tuskin koskaan."),
      how:T("Spelaren får en position efter minst 3 matcher med position, om minst 80 % av dem är samma. Annars står det Forward och back. Valet i listorna syns när minst hälften av spelarna har en position.","Pelaaja saa pelipaikan vähintään 3 ottelun jälkeen, jos vähintään 80 % niistä on samaa. Muuten lukee Hyökkääjä ja puolustaja. Valinta näkyy listoissa, kun vähintään puolella pelaajista on pelipaikka.")}]}),
  pct:()=>({src:INFO_SRC.reg(),t:T("Jämfört med jämnåriga","Verrattuna ikätovereihin"),
    intro:T("Hur spelarens poäng per match står sig mot andra spelare i samma ålder på samma nivå samma säsong.","Miten pelaajan pisteet per ottelu vertautuvat samanikäisiin pelaajiin samalla tasolla samalla kaudella."),
    items:[
      {m:"p",n:T("Percentil","Persentiili"),
        what:T("Hur stor del av gruppen som har färre poäng per match. 50 = mitt i gruppen, 90 = bättre än 90 % (bland de 10 % bästa). Stapeln visar samma sak.","Kuinka suurella osalla ryhmästä on vähemmän pisteitä per ottelu. 50 = ryhmän keskellä, 90 = parempi kuin 90 % (parhaan 10 %:n joukossa). Palkki näyttää saman."),
        src:INFO_SRC.reg(),
        how:T("Spelarna i gruppen sorteras efter poäng per match. Har flera samma värde får de samma percentil (mitten av de lika). Mål/m och Ass/m räknas på samma sätt för mål och assist.","Ryhmän pelaajat järjestetään pisteiden per ottelu mukaan. Jos usealla on sama arvo, he saavat saman persentiilin (yhtä suurten keskikohta). M/o ja S/o lasketaan samoin maaleista ja syötöistä."),
        use:T("Poäng säger olika mycket på olika nivåer och i olika åldrar. Percentilen gör säsonger och nivåer jämförbara.","Pisteet kertovat eri tasoilla ja eri ikäisinä eri asioita. Persentiili tekee kausista ja tasoista vertailukelpoisia.")},
      {m:"grp",n:T("Gruppen","Ryhmä"),
        what:T("Spelarna som jämförs: samma säsong, samma nivå (t.ex. U15 Valkoinen) och samma födelseår. Där förbundet anger position jämförs forwards med forwards och backar med backar. Antalet spelare i gruppen står under nivån.","Vertailtavat pelaajat: sama kausi, sama taso (esim. U15 Valkoinen) ja sama syntymävuosi. Kun liitto ilmoittaa pelipaikan, hyökkääjiä verrataan hyökkääjiin ja puolustajia puolustajiin. Ryhmän pelaajamäärä on tason alla."),
        how:T("Bara spelare med minst 5 matcher, inga målvakter. Blir gruppen mindre än 30 spelare jämförs hela årskullen på nivån, och är även den för liten hela nivån. Alla delserier på en nivå samma säsong räknas ihop.","Vain vähintään 5 ottelua pelanneet, ei maalivahteja. Jos ryhmässä on alle 30 pelaajaa, verrataan koko ikäluokkaan tasolla, ja jos sekin on liian pieni, koko tasoon. Tason kaikki lohkot samalla kaudella lasketaan yhteen.")},
      {m:"trend",n:T("▲ ▼ Förändring","▲ ▼ Muutos"),what:T("Hur många steg percentilen ändrats sedan förra säsongen.","Kuinka monta pykälää persentiili on muuttunut edellisestä kaudesta.")},
      {m:"q",n:T("Födelsekvartal","Syntymäneljännes"),
        what:T("Vilket kvartal spelaren är född (jan–mar, apr–jun, jul–sep, okt–dec). Datumet sparas aldrig, bara året och kvartalet.","Minä vuosineljänneksenä pelaaja on syntynyt (tammi–maalis, huhti–kesä, heinä–syys, loka–joulu). Päivämäärää ei tallenneta, vain vuosi ja neljännes."),
        use:T("I juniorhockey är spelare födda tidigt på året ofta större och starkare än jämnåriga födda sent, och fler av dem tas ut till de högre nivåerna. En spelare född i oktober–december som ligger högt har alltså klarat sig mot ofta äldre och större spelare.","Junioreissa alkuvuodesta syntyneet ovat usein isompia ja vahvempia kuin loppuvuodesta syntyneet ikätoverit, ja heitä valitaan enemmän ylemmille tasoille. Loka–joulukuussa syntynyt pelaaja, jonka persentiili on korkea, pärjää siis usein vanhempia ja isompia vastaan.")},
    ]}),
  brk:()=>({src:INFO_SRC.reg(),t:T("Genombrott","Läpimurrot"),
    intro:T("Spelare vars poäng per match har förbättrats mycket mer än väntat jämfört med jämnåriga sedan förra säsongen.","Pelaajat, joiden pisteet per ottelu ovat parantuneet ikätovereihin verrattuna paljon odotettua enemmän edellisestä kaudesta."),
    items:[
      {m:"num",n:T("45 → 82","45 → 82"),
        what:T("Spelarens percentil för poäng per match bland jämnåriga förra säsongen och nu (se Jämfört med jämnåriga på spelarens sida). 50 = mitt i gruppen.","Pelaajan pisteet per ottelu -persentiili ikätovereiden joukossa edellisellä kaudella ja nyt (ks. Verrattuna ikätovereihin pelaajan sivulla). 50 = ryhmän keskellä."),
        src:INFO_SRC.reg()},
      {m:"exp",n:T("Väntat","Odotettu"),
        what:T("Hur mycket percentilen brukar ändras för spelare som bytt nivå på samma sätt och låg på ungefär samma percentil förra säsongen.","Kuinka paljon persentiili yleensä muuttuu pelaajilla, jotka vaihtoivat tasoa samalla tavalla ja olivat edellisellä kaudella suunnilleen samalla persentiilillä."),
        how:T("Den som flyttar ned en nivå brukar stiga och den som flyttar upp brukar sjunka. En spelare som låg lågt brukar också stiga lite och en som låg högt sjunka lite. Utan den här justeringen skulle listan mest bestå av spelare som flyttat ned en nivå.","Tasoa alas siirtyvän persentiili yleensä nousee ja ylös siirtyvän laskee. Matalalla olleen persentiili yleensä nousee hieman ja korkealla olleen laskee hieman. Ilman tätä korjausta lista koostuisi lähinnä tasoa alas siirtyneistä.")},
      {m:"rule",n:T("Vem räknas","Ketkä lasketaan"),
        what:T("Percentilen har stigit minst 30 steg mer än väntat och är minst 70 nu, och spelaren har minst 8 matcher båda säsongerna. Ca 5 % av spelarna kommer med.","Persentiili on noussut vähintään 30 pykälää odotettua enemmän ja on nyt vähintään 70, ja pelaajalla on vähintään 8 ottelua molempina kausina. Noin 5 % pelaajista pääsee listalle."),
        how:T("Listan räknas om varje natt. Namnen hämtas från tulospalvelu när listan visas.","Lista lasketaan uudelleen joka yö. Nimet haetaan tulospalvelusta, kun lista näytetään."),
        use:T("Ett tips om spelare som utvecklats snabbt. Siffrorna mäter bara poäng, inte hur spelaren spelar i övrigt.","Vinkki nopeasti kehittyneistä pelaajista. Luvut mittaavat vain pisteitä, eivät muuta pelaamista.")},
    ]}),
  car:()=>({t:T("Karriär","Ura"),
    items:[
      {m:"src",n:T("Varifrån","Mistä tiedot tulevat"),
        what:T("Spelarens statistik per säsong och serie i tulospalvelu, tio säsonger bakåt.","Pelaajan tilastot kausittain ja sarjoittain tulospalvelussa, kymmenen kautta taaksepäin."),
        how:T("Appen sammanställer alla juniorseriers statistik varje natt, så de flesta säsonger visas direkt. Säsonger som inte finns där söks serie för serie i tulospalvelu när du trycker på knappen. Förbundet publicerar ingen spelarstatistik för U13 och yngre under säsongen. Där räknas raden ur matchprotokollen.","Sovellus kokoaa kaikkien junioreiden sarjojen tilastot joka yö, joten useimmat kaudet näkyvät heti. Puuttuvat kaudet haetaan painiketta painamalla sarja kerrallaan tulospalvelusta. Liitto ei julkaise kauden aikana pelaajatilastoja U13:lle ja nuoremmille. Niille rivi lasketaan otteluiden pöytäkirjoista.")},
      {m:"scope",n:T("Närområdet eller hela landet","Lähialue vai koko maa"),
        what:T("Närområdet söker bara serier där klubbarna i spelarens nuvarande serie spelar (och klubbar spelaren redan hittats i). Det går mycket snabbare. Välj Hela landet om spelaren har flyttat från en annan del av landet.","Lähialue hakee vain sarjoista, joissa pelaajan nykyisen sarjan seurat pelaavat (ja seuroista, joissa pelaaja on jo löytynyt). Se on paljon nopeampaa. Valitse Koko maa, jos pelaaja on muuttanut muualta Suomesta."),
        how:T("Tulospalvelu tillåter bara ett visst antal frågor i taget, så en sökning i hela landet kan ta flera minuter per säsong.","Tulospalvelu sallii vain tietyn määrän kyselyjä kerrallaan, joten haku koko maasta voi kestää useita minuutteja kautta kohden.")},
    ]}),
};
/* Allt om avancerad analys på ett ställe (Inställningar) */
const INFO_ALL=["ppt","pen","penw","gs","pairs","pos","pct","brk"];

const infoBtn=k=>S.shot?"":`<button class="ib" data-a="info" data-k="${k}" aria-label="${T("Vad betyder det här?","Mitä tämä tarkoittaa?")}" title="${T("Vad betyder det här?","Mitä tämä tarkoittaa?")}">${ic("info")}</button>`;
const infoLbl=(k,m,label)=>S.shot?label:`<button class="il" data-a="info" data-k="${k}" data-m="${m}">${label}</button>`;
function infoSection(k,hl,all){
  const I=INFO[k]&&INFO[k]();if(!I)return "";
  const L=[["what",T("Vad det visar","Mitä se kertoo")],["src",T("Varifrån","Mistä tiedot tulevat")],["how",T("Så räknas det","Miten se lasketaan")],["use",T("Användning","Mihin sitä voi käyttää")]];
  const one=x=>`<div class="ii${x.m===hl?" hl":""}" id="ii-${k}-${x.m}"><h3>${x.n}</h3>${L.filter(([f])=>x[f]&&!(f==="src"&&x.src===I.src)).map(([f,l])=>`<p><span>${l}</span>${x[f]}</p>`).join("")}</div>`;
  return `<section class="isec">${all?`<h3 class="ih">${I.t}</h3>`:""}${I.intro?`<p class="iin">${I.intro}</p>`:""}${I.items.map(one).join("")}${I.src?`<p class="isrc"><span>${T("Varifrån","Mistä tiedot tulevat")}</span>${I.src}</p>`:""}</section>`;
}
function infoSheet(){
  const {k,m}=S.info,all=k==="all";
  const t=all?T("Avancerad analys: vad siffrorna betyder","Edistynyt analytiikka: mitä luvut tarkoittavat"):(INFO[k]?INFO[k]().t:"");
  return `<div class="scrim" data-a="info-x"><div class="sheet info" data-a="stay" role="dialog" aria-label="${esc(t)}"><div class="ihd"><h2 class="st">${t}</h2><button class="iconbtn" data-a="info-x" aria-label="${T("Stäng","Sulje")}">${ic("x")}</button></div>
    ${all?INFO_ALL.map(x=>infoSection(x,null,true)).join(""):infoSection(k,m)}
    <p style="margin:12px 0 0"><button class="btn wide" data-a="info-x">${T("Stäng","Sulje")}</button></p></div></div>`;
}
/* Rulla fram raden man tryckte på */
function infoShow(k,m){
  S.info={k,m:m||null};render(true);
  if(m)setTimeout(()=>{const el=document.getElementById(`ii-${k}-${m}`);if(el&&el.scrollIntoView)el.scrollIntoView({block:"center"})},0);
}
