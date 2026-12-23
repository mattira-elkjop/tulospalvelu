/* ---------- avancerad analys ----------
   Visas bara när "Avancerad analys" är påslaget (S.adv, lp_adv, per enhet, inte i CSV). Annars ser
   appen ut som förut, med en länk "Avancerad analys ›" längst ned i Laget och på spelarsidan.
   Allt räknas ur matchprotokollen som redan hämtats (m.sheet), inga extra anrop.
   - Powerplay-tid: protokollets PeriodPPMins ("03:00-00:31" = hemmalagets och bortalagets tid i
     powerplay). Förbundet räknar bort 4 mot 4 och utvisningar som slutar vid mål (kontrollerat mot
     utvisningarna och målen i en U13-match: 3:00 och 0:31 stämmer). Sparas i m.sheet.ps.ppm.
   - Utvisningar per typ (penCat): orsaken (engelska, annars finska) grupperas i fem typer. Räknas bara
     utvisningar på 2–5 minuter (de som ger powerplay). 10 och 20 minuter är tillägg till en annan
     utvisning eller personliga straff och räknas för sig. Straffslag räknas inte (0 minuter). */

const PEN_CATS=()=>[["st",T("Klubba","Maila")],["ho",T("Hålla","Kiinnipito")],["bo",T("Fysiskt","Fyysinen")],["co",T("Uppförande","Käytös")],["te",T("Lag","Joukkue")],["ot",T("Övrigt","Muut")]];
const PEN_CAT_EN=[
  ["st",/^(tripping|slashing|hooking|high[- ]?sticking|cross[- ]?checking|butt[- ]?ending|spearing)/],
  ["ho",/^(holding|interference|goalkeeper interference)/],
  ["bo",/^(roughing|check(ing)? to the head|illegal (check|hit)|boarding|charging|elbowing|kneeing|checking from behind|clipping|head[- ]?butting|fighting|fisticuffs|kicking|attempt to kick|slew)/],
  ["co",/^(unsportsmanlike|misconduct|game misconduct|abuse|diving|embellish|leaving the (players |penalty )?bench|throwing)/],
  ["te",/^(too many|delay|delaying|illegal substitution|change of players|refusing|displacing|bench)/],
];
const PEN_CAT_FI=[
  ["st",/^(kampitus|huitominen|koukkaaminen|koukkaus|korkea maila|poikittainen maila|keihästys|päittäminen mailalla)/],
  ["ho",/^(kiinnipit|estäminen|maalivahdin estäminen)/],
  ["bo",/^(väkivaltaisuus|pään|laitataklaus|ryntäys|kyynärpää|polvi|selästä|matala taklaus|tappelu|potkaisu|sääntöjenvastainen taklaus)/],
  ["co",/^(epäurheilija|käytösrangaistus|pelirangaistus|filmaus|vaihtoaitio)/],
  ["te",/^(liian monta|pelin viivyttäminen|viivytys|virheellinen vaihto)/],
];
function penCat(r){
  if(!r)return "ot";
  const core=x=>String(x||"").replace(/^(PS Cause|RL Syy):\s*/i,"").trim().toLowerCase();
  const en=core(r.en),fi=core(r.fi);
  for(const [c,re] of PEN_CAT_EN)if(re.test(en))return c;
  for(const [c,re] of PEN_CAT_FI)if(re.test(fi))return c;
  return "ot";
}
/* Utvisningens namn i listan (2–5 min, så aldrig straffslag) */
const penLabel=r=>{const t=penReason(r);return t?t.charAt(0).toUpperCase()+t.slice(1):T("Okänd orsak","Tuntematon syy")};
/* En typ som rad med pil, och när den är öppnad (S.penX) en rad per orsak under. v = siffror per kolumn,
   det = Map(orsak → siffror), fmt = hur en siffra visas. På skärmbilder bara öppnade rader, utan pil. */
function catRows(key,label,v,det,fmt){
  fmt=fmt||(x=>x);
  const open=S.penX.has(key),cells=a=>a.map(x=>`<td${a.length===1?' style="text-align:right"':""}>${x?fmt(x):"–"}</td>`).join("");
  const head=S.shot?`<tr><td>${label}</td>${cells(v)}</tr>`
    :`<tr class="pcat" data-a="pen-x" data-k="${key}" role="button" tabindex="0" aria-expanded="${open}"><td><span class="chev" aria-hidden="true">${open?"▾":"▸"}</span>${label}</td>${cells(v)}</tr>`;
  if(!open||!det)return head;
  const sum=a=>a.reduce((t,x)=>t+x,0);
  return head+[...det].sort((a,b)=>sum(b[1])-sum(a[1])||a[0].localeCompare(b[0])).map(([lb,x])=>`<tr class="psub"><td>${esc(lb)}</td>${cells(x)}</tr>`).join("");
}
/* Orsaken till spelarens utvisningar i matcher som hämtades innan orsaken sparades på utvisningen (x.r):
   lagets utvisningar i protokollet i samma ordning som de importerades (spelare med nummer, 2 min eller mer).
   Används bara när antal, längd och typ stämmer för varje utvisning i matchen. */
function penRsnMap(s,pens){
  const out=new Map();
  new Set(pens.filter(x=>!x.r).map(x=>x.mid)).forEach(mid=>{
    const m=s.matches.find(x=>x.id===mid),x=m&&matchEvents(m);if(!x)return;
    const ps=s.pens.filter(q=>q.mid===mid).sort((a,b)=>a.ts-b.ts),ev=x.ev.filter(e=>e.k==="u"&&e.s===x.own&&e.min>0&&e.nr>0);
    if(ps.length!==ev.length||!ps.every((q,i)=>q.min===ev[i].min&&(!q.c||q.c===penCat(ev[i].r))))return;
    ps.forEach((q,i)=>out.set(q.id,ev[i].r));
  });
  return out;
}
/* "03:00-00:31" → [180, 31] */
function ppSecs(x){
  const r=String(x||"").match(/^(\d+):(\d+)\s*-\s*(\d+):(\d+)$/);
  return r?[Number(r[1])*60+Number(r[2]),Number(r[3])*60+Number(r[4])]:null;
}
const fmtMS=sec=>{sec=Math.round(sec||0);return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")};
const advTag=k=>` <span class="advt">${T("Avancerat","Edistynyt")}</span>`+(k?infoBtn(k):"");
/* Länk som slår på avancerad analys (visas när den är avstängd) */
const advLink=()=>S.shot?"":`<p class="advlink"><button class="link" data-a="adv-on">${T("Avancerad analys","Edistynyt analytiikka")} ›</button></p>`;

/* Händelser i en låst match ur eget lags perspektiv. own = "h" eller "a". */
function matchEvents(m){
  const sh=m.sheet;if(!sh||!Array.isArray(sh.ev)||!locked(m)||(m.box&&!sh.ev.length))return null;
  return {sh,own:sh.home?"h":"a",ev:sh.ev};
}
/* Ställningen (eget, motståndare) strax före tiden t (sekunder), ur målen i protokollet */
function scoreAt(x,t){
  let h=0,a=0;
  x.ev.forEach(e=>{if(e.k==="g"&&!e.miss&&e.p<5&&e.t<t&&Array.isArray(e.sc)){h=e.sc[0];a=e.sc[1]}});
  return x.own==="h"?[h,a]:[a,h];
}
/* Periodens längd: 15 min i U13 (45 min match), annars 20. Ur matchens speltid om den finns. */
const perLen=x=>{
  if(x.sh.pl)return x.sh.pl; /* U11–U12: speltiden delad med antalet perioder */
  const gk=(x.sh.gk||[]).filter(q=>q.s===x.own).reduce((t,q)=>t+(q.sec||0),0);
  if(gk>600)return gk>3000?1200:900;
  return Math.max(0,...x.ev.filter(e=>e.p<=3).map(e=>e.t))>2700?1200:900;
};

/* Laget: powerplay-tid och utvisningar per typ och läge */
function advTeam(ms){
  const s=cur(),cats=Object.fromEntries(PEN_CATS().map(([k])=>[k,[0,0]]));
  const R={pp:{gp:0,sec:0,secA:0,g:0,ga:0},pen:{gp:0,n:[0,0],big:[0,0],cats,det:{},per:[],last2:[0,0],state:{lead:[0,0],tie:[0,0],trail:[0,0]}}};
  ms.forEach(m=>{
    const x=matchEvents(m);if(!x||m.box)return;
    const ps=x.sh.ps||{},ppm=Array.isArray(ps.ppm)?ps.ppm:null;
    if(ppm&&ppm.length){
      const tot=ppSecs(ppm[ppm.length-1]);
      if(tot){
        const o=x.own==="h"?0:1;
        R.pp.gp++;R.pp.sec+=tot[o];R.pp.secA+=tot[1-o];
        R.pp.g+=s.goals.filter(g=>g.mid===m.id&&g.pp&&!g.so).length;
        R.pp.ga+=s.ga.filter(g=>g.mid===m.id&&g.pp&&!g.so).length;
      }
    }
    R.pen.gp++;
    const pl=perLen(x);
    x.ev.filter(e=>e.k==="u").forEach(e=>{
      const i=e.s===x.own?0:1;
      if(e.min>=10){R.pen.big[i]++;return}
      if(!(e.min>0))return;
      const c=penCat(e.r);R.pen.n[i]++;R.pen.cats[c][i]++;
      const det=R.pen.det[c]||(R.pen.det[c]=new Map()),lb=penLabel(e.r),v=det.get(lb)||[0,0];v[i]++;det.set(lb,v);
      const p=Math.min(e.p,4)-1;R.pen.per[p]=R.pen.per[p]||[0,0];R.pen.per[p][i]++;
      if(e.p<=3&&e.t>=e.p*pl-120)R.pen.last2[i]++;
      /* Läget ur det utvisade lagets perspektiv */
      const [f,a]=scoreAt(x,e.t),d=i===0?f-a:a-f;
      R.pen.state[d>0?"lead":d<0?"trail":"tie"][i]++;
    });
  });
  return R;
}
function advTeamCards(ms){
  const R=advTeam(ms),s=cur(),own=esc(s.tp&&s.tp.abbr||s.lag),opp=T("Motst.","Vast."),cards=[];
  const kpi=(v,l,sub,m)=>`<div class="kpi"><b>${v}</b><span>${m?infoLbl("ppt",m,l):l}</span>${sub?`<small>${sub}</small>`:""}</div>`;
  const per10=(g,sec)=>sec?(g*600/sec).toFixed(1).replace(".",","):"–";
  if(R.pp.gp&&(R.pp.sec||R.pp.secA)){
    cards.push(`<div class="card"><h2>${T("Powerplay och boxplay i tid","Yli- ja alivoima-aika")}${advTag("ppt")}</h2>
      <div class="kpis two">${kpi(fmtMS(R.pp.sec/R.pp.gp),T("Powerplay per match","Ylivoimaa / ottelu"),T(`${R.pp.g} mål på ${fmtMS(R.pp.sec)}`,`${R.pp.g} maalia, ylivoimaa yht. ${fmtMS(R.pp.sec)}`),"pp")}${kpi(fmtMS(R.pp.secA/R.pp.gp),T("Boxplay per match","Alivoimaa / ottelu"),T(`${R.pp.ga} insläppta på ${fmtMS(R.pp.secA)}`,`${R.pp.ga} päästettyä, alivoimaa yht. ${fmtMS(R.pp.secA)}`),"bp")}</div>
      <div class="kpis two" style="margin-top:6px">${kpi(per10(R.pp.g,R.pp.sec),T("Mål per 10 min powerplay","Maalia / 10 min ylivoimaa"),"","pp10")}${kpi(per10(R.pp.ga,R.pp.secA),T("Insläppta per 10 min boxplay","Päästettyä / 10 min alivoimaa"),"","bp10")}</div>
      <p class="note">${T(`Tiden med en spelare mer eller mindre på isen, enligt matchprotokollen (${R.pp.gp} matcher).`,`Yli- ja alivoimalla pelattu aika otteluiden pöytäkirjoista (${R.pp.gp} ottelua).`)}</p></div>`);
  }
  const P=R.pen;
  if(P.gp&&(P.n[0]||P.n[1])){
    const row=(l,v,k,m)=>`<tr><td>${k?infoLbl(k,m,l):l}</td><td>${v[0]}</td><td>${v[1]}</td></tr>`;
    const cats=PEN_CATS().filter(([k])=>P.cats[k][0]||P.cats[k][1]).map(([k,l])=>catRows("t:"+k,l,P.cats[k],P.det[k])).join("");
    const pers=P.per.map((v,i)=>v?row(i<3?T("Period ","Erä ")+(i+1):T("Förlängning","Jatkoaika"),v):"").join("");
    cards.push(`<div class="card"><h2>${T("Utvisningar per typ","Jäähyt tyypeittäin")}${advTag("pen")}</h2><table class="pt"><thead><tr><th>${infoLbl("pen","cats",T("Typ","Tyyppi"))}</th><th>${own}</th><th>${opp}</th></tr></thead><tbody>
      ${cats}<tr class="ps"><td colspan="3">${T("Per match","Ottelua kohden")}</td></tr>${row(T("Utvisningar (2–5 min)","Jäähyt (2–5 min)"),[avg(P.n[0],P.gp),avg(P.n[1],P.gp)],"pen","avg")}
      ${P.big[0]||P.big[1]?`<tr class="ps"><td colspan="3">${T("Totalt","Yhteensä")}</td></tr>${row(T("Personliga straff (10–20 min)","Henkilökohtaiset (10–20 min)"),P.big,"pen","big")}`:""}</tbody></table>
      <p class="note">${T(`Antal utvisningar på 2–5 minuter per typ (de som ger motståndaren powerplay), ${P.gp} matcher.`,`2–5 minuutin jäähyt tyypeittäin (ne, joista vastustaja saa ylivoiman), ${P.gp} ottelua.`)}</p></div>`);
    cards.push(`<div class="card"><h2>${T("När utvisningarna kommer","Milloin jäähyt tulevat")}${advTag("penw")}</h2><table class="pt"><thead><tr><th>${infoLbl("penw","per",T("Per period","Erä"))}</th><th>${own}</th><th>${opp}</th></tr></thead><tbody>
      ${pers}${row(T("Sista 2 min av en period","Erän 2 viimeistä minuuttia"),P.last2,"penw","last2")}
      <tr class="ps"><td colspan="3">${infoLbl("penw","state",T("Ställningen hos det utvisade laget vid tiden för utvisningen","Jäähyn saaneen joukkueen tilanne jäähyn hetkellä"))}</td></tr>${row(T("I ledning","Johdossa"),P.state.lead)}${row(T("Oavgjort","Tasan"),P.state.tie)}${row(T("I underläge","Tappiolla"),P.state.trail)}</tbody></table>
      <p class="note">${T(`Antal utvisningar på 2–5 minuter, ${P.gp} matcher.`,`2–5 minuutin jäähyt, ${P.gp} ottelua.`)}</p></div>`);
  }
  return cards;
}
/* Spelarsidans avancerade kort (tom lista = inget att visa, då visas ingen länk heller) */
function advPlayerCards(p,ms){return [partnerCard(p,ms),advPlayerCard(p,ms)].filter(Boolean)}
/* Spelarsidan: utvisningar per typ (bara 2–5 min, i filtrets matcher) */
function advPlayerCard(p,ms){
  const s=cur(),ids=new Set(ms.map(m=>m.id)),pens=s.pens.filter(x=>x.pid===p.id&&ids.has(x.mid)&&x.min>0&&x.min<10);
  if(!pens.length)return "";
  const c=Object.fromEntries(PEN_CATS().map(([k])=>[k,0])),det={},rs=penRsnMap(s,pens);
  pens.forEach(x=>{const k=x.c||"ot";c[k]++;const r=x.r||rs.get(x.id),lb=r?penLabel(r):T("Orsaken saknas","Syy puuttuu"),D=det[k]||(det[k]=new Map());D.set(lb,[(D.get(lb)||[0])[0]+1])});
  const known=pens.filter(x=>x.c).length;if(!known)return "";
  return `<div class="card"><h2>${T("Utvisningar per typ","Jäähyt tyypeittäin")}${advTag("pen")}</h2><table class="pt"><tbody>
    ${PEN_CATS().filter(([k])=>c[k]).map(([k,l])=>catRows("p:"+k,l,[c[k]],det[k],v=>`<b>${v}</b> <span class="mu">${fmtPct(v/pens.length)} %</span>`)).join("")}</tbody></table>
    ${known<pens.length?`<p class="note">${T(`Orsaken saknas för ${pens.length-known} utvisningar i äldre matcher. Välj Hämta om hela säsongen under Inställningar så kommer de med.`,`${pens.length-known} jäähyn syy puuttuu vanhemmista otteluista. Ne tulevat mukaan, kun valitset Asetuksista Hae koko kausi uudelleen.`)}</p>`:""}</div>`;
}
/* Matchvyn: powerplay-tid per period (rad i periodtabellen) och totalt (rad i Matchen i siffror) */
function ppTimeTotal(ps){
  const v=S.adv&&Array.isArray(ps.ppm)&&ps.ppm.length?ppSecs(ps.ppm[ps.ppm.length-1]):null;
  return v&&(v[0]||v[1])?[T("Tid i powerplay","Ylivoima-aika"),v[0],v[1],{f:fmtMS}]:null;
}

/* ---------- matchsituationer ----------
   Ur protokollens mål (tid och ställning), bara låsta matcher med tidslinje. Resultatet (V/O/F) är
   matchens slutresultat, även efter förlängning och straffläggning. Avgörande straffslag räknas inte
   som mål. Läget vid ett mål = ställningen strax före målet, ur eget lags perspektiv. */
function gameStates(ms){
  const rec=()=>({w:0,t:0,l:0});
  const R={gp:0,first:{us:rec(),them:rec(),none:rec()},after2:{lead:rec(),tie:rec(),trail:rec()},
    goals:{lead:[0,0],tie:[0,0],trail:[0,0]},back:{w:0,t:0,l:0},blown:{w:0,t:0,l:0},resp:{gf:0,ga:0,ownAfter:0,oppAfter:0},last2:[0,0]};
  ms.forEach(m=>{
    const x=matchEvents(m),sc=score(m);if(!x||!sc)return;
    const gl=x.ev.filter(e=>e.k==="g"&&!e.miss&&e.p<5).sort((a,b)=>a.t-b.t);
    const r=sc[0]>sc[1]?"w":sc[0]<sc[1]?"l":"t";
    R.gp++;
    const own=e=>e.s===x.own;
    R.first[!gl.length?"none":own(gl[0])?"us":"them"][r]++;
    let f=0,a=0,minD=0,maxD=0,f2=null;
    const pl=perLen(x);
    gl.forEach((e,i)=>{
      if(e.p>2&&f2==null)f2=[f,a];
      const d=f-a;R.goals[d>0?"lead":d<0?"trail":"tie"][own(e)?0:1]++;
      if(own(e))f++;else a++;
      minD=Math.min(minD,f-a);maxD=Math.max(maxD,f-a);
      if(e.p<=3&&e.t>=e.p*pl-120)R.last2[own(e)?0:1]++;
      /* Svar inom 2 minuter: nästa mål av motståndaren efter vårt mål, och tvärtom */
      const n=gl[i+1];
      if(own(e)){R.resp.ownAfter++;if(n&&!own(n)&&n.t-e.t<=120)R.resp.ga++}
      else{R.resp.oppAfter++;if(n&&own(n)&&n.t-e.t<=120)R.resp.gf++}
    });
    if(f2==null)f2=[f,a];
    const d2=f2[0]-f2[1];if(!(m.box&&(x.sh.ps||{}).n<3))R.after2[d2>0?"lead":d2<0?"trail":"tie"][r]++;
    if(minD<=-2)R.back[r]++;
    if(maxD>=2)R.blown[r]++;
  });
  return R;
}
const recStr=r=>`${r.w}–${r.t}–${r.l}`;
const recN=r=>r.w+r.t+r.l;
function gameStateCard(ms){
  const R=gameStates(ms);if(R.gp<2)return "";
  const row=(l,r,m)=>recN(r)?`<tr><td>${m?infoLbl("gs",m,l):l}</td><td>${recN(r)}</td><td><b>${recStr(r)}</b></td><td>${fmtPct(r.w/recN(r))} %</td></tr>`:"";
  const g2=(l,v,m)=>`<tr><td>${m?infoLbl("gs",m,l):l}</td><td>${v[0]}</td><td>${v[1]}</td></tr>`;
  const s=cur(),own=esc(s.tp&&s.tp.abbr||s.lag);
  return `<div class="card"><h2>${T("Matchsituationer","Pelitilanteet")}${advTag("gs")}</h2>
    <table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>${T("V–O–F","V–T–H")}</th><th>${T("Vinst","Voitto")}</th></tr></thead><tbody>
    <tr class="ps"><td colspan="4">${infoLbl("gs","first",T("Första målet","Avausmaali"))}</td></tr>${row(T("Vi gör första målet","Avausmaali meidän"),R.first.us)}${row(T("Motståndaren gör det","Avausmaali vastustajan"),R.first.them)}
    <tr class="ps"><td colspan="4">${infoLbl("gs","after2",T("Efter två perioder","Kahden erän jälkeen"))}</td></tr>${row(T("I ledning","Johdossa"),R.after2.lead)}${row(T("Oavgjort","Tasan"),R.after2.tie)}${row(T("I underläge","Tappiolla"),R.after2.trail)}
    <tr class="ps"><td colspan="4">${infoLbl("gs","two",T("Någon gång under matchen","Jossain vaiheessa ottelua"))}</td></tr>${row(T("Lett med 2 mål eller mer","Johdossa vähintään 2 maalilla"),R.blown)}${row(T("Legat under med 2 mål eller mer","Tappiolla vähintään 2 maalilla"),R.back)}</tbody></table>
    <table class="pt" style="margin-top:10px"><thead><tr><th>${infoLbl("gs","goals",T("Mål enligt ställning","Maalit tilanteen mukaan"))}</th><th>${own}</th><th>${T("Motst.","Vast.")}</th></tr></thead><tbody>
    ${g2(T("I ledning","Johdossa"),R.goals.lead)}${g2(T("Oavgjort","Tasan"),R.goals.tie)}${g2(T("I underläge","Tappiolla"),R.goals.trail)}${g2(T("Sista 2 min av en period","Erän 2 viimeistä minuuttia"),R.last2,"last2")}
    ${g2(T("Svarsmål inom 2 min","Kuittaus 2 min sisällä"),[R.resp.gf,R.resp.ga],"resp")}</tbody></table>
    <p class="note">${T(`${R.gp} matcher. M = matcher, V–O–F = vinster, oavgjorda och förluster. Ställningen vid ett mål är ställningen strax före målet, sett från vårt lag.`,`${R.gp} ottelua. O = ottelut, V–T–H = voitot, tasapelit ja tappiot. Maalien kohdalla tilanne on se, mikä se oli juuri ennen maalia, meidän näkökulmastamme.`)}</p></div>`;
}

/* ---------- kombinationer ----------
   Poängkombinationer: par av spelare som båda fick poäng på samma mål (målskytt och assist, eller båda
   assisterna). Fungerar i alla serier med protokoll. Avgörande straffslag räknas inte.
   Par på isen: mål för och emot när båda var på isen (goal.ice / ga.ice, officiell +/- eller ifyllt
   för hand). Samma regel som +/-: mål i powerplay räknas inte. Visas bara när minst 60 % av målen
   (utom powerplay) har uppgift om vilka som var på isen, annars blir siffrorna missvisande. */
const pairKey=(a,b)=>a<b?a+"|"+b:b+"|"+a;
function pointPairs(ms){
  const s=cur(),ids=new Set(ms.map(m=>m.id)),P=new Map();
  s.goals.filter(g=>ids.has(g.mid)&&!g.so).forEach(g=>{
    const on=uniq([g.scorer,g.a1,g.a2]);
    for(let i=0;i<on.length;i++)for(let j=i+1;j<on.length;j++){const k=pairKey(on[i],on[j]);P.set(k,(P.get(k)||0)+1)}
  });
  return [...P].map(([k,n])=>({ids:k.split("|"),n})).sort((a,b)=>b.n-a.n);
}
function icePairs(ms){
  const s=cur(),ids=new Set(ms.map(m=>m.id));
  const gf=s.goals.filter(g=>ids.has(g.mid)&&!g.so&&!g.pp),ga=s.ga.filter(g=>ids.has(g.mid)&&!g.so&&!g.pp);
  const tot=gf.length+ga.length,known=gf.filter(g=>g.ice.length).length+ga.filter(g=>g.ice.length).length;
  const P=new Map(),add=(g,f)=>{const on=uniq(g.ice).filter(id=>{const m=s.matches.find(x=>x.id===g.mid),p=pById(id);return !(m&&p&&roleIn(m,p)==="MV")});
    for(let i=0;i<on.length;i++)for(let j=i+1;j<on.length;j++){const k=pairKey(on[i],on[j]);const v=P.get(k)||{f:0,a:0};v[f]++;P.set(k,v)}};
  gf.forEach(g=>add(g,"f"));ga.forEach(g=>add(g,"a"));
  return {cover:tot?known/tot:0,tot,known,list:[...P].map(([k,v])=>({ids:k.split("|"),...v})).sort((a,b)=>(b.f-b.a)-(a.f-a.a)||(b.f+b.a)-(a.f+a.a))};
}
const pName=id=>{const p=pById(id);return p?`<span class="mu">#${esc(p.nr)}</span> ${esc(p.name)}`:"–"};
const visible=id=>{const p=pById(id);return p&&!p.hide};
function pairsCards(ms){
  const s=cur(),cards=[];
  const pp=pointPairs(ms).filter(x=>x.n>=3&&x.ids.every(visible)).slice(0,8);
  if(pp.length)cards.push(`<div class="card"><h2>${T("Vanligaste kombinationerna","Yleisimmät yhdistelmät")}${advTag("pairs")}</h2><table class="pt"><tbody>
    ${pp.map(x=>`<tr><td>${pName(x.ids[0])} + ${pName(x.ids[1])}</td><td style="text-align:right"><b>${x.n}</b> ${T("mål","maalia")}</td></tr>`).join("")}</tbody></table>
    <p class="note">${T("Antal mål där båda spelarna fick poäng (mål eller assist). Visas från 3 mål.","Maalit, joista molemmat pelaajat saivat pisteen (maali tai syöttö). Näytetään, kun maaleja on vähintään 3.")}</p></div>`);
  if(s.pm){
    const I=icePairs(ms);
    if(I.tot>=10&&I.cover>=.6){
      const L=I.list.filter(x=>x.f+x.a>=4&&x.ids.every(visible));
      const top=L.slice(0,5),low=L.length>8?L.slice(-3).reverse():[];
      const tr=x=>`<tr><td>${pName(x.ids[0])} + ${pName(x.ids[1])}</td><td>${x.f}</td><td>${x.a}</td><td><b>${fmtPM(x.f-x.a)}</b></td></tr>`;
      if(top.length)cards.push(`<div class="card"><h2>${T("Par på isen","Parit jäällä")}${advTag("pairs")}</h2><table class="pt"><thead><tr><th></th><th>${T("För","Teh.")}</th><th>${T("Emot","Päästetyt")}</th><th>+/-</th></tr></thead><tbody>
        ${top.map(tr).join("")}${low.length?`<tr class="ps"><td colspan="4">${T("Sämst","Heikoimmat")}</td></tr>${low.map(tr).join("")}`:""}</tbody></table>
        <p class="note">${T(`Mål för och emot när båda var på isen, utom mål i powerplay (som för +/-). Visas från 4 mål. Vilka som var på isen står vid ${Math.round(I.cover*100)} % av målen.`,`Tehdyt ja päästetyt maalit, kun molemmat olivat jäällä (ei ylivoimamaaleja, kuten plus-miinuksessa). Näytetään, kun maaleja on vähintään 4. Jäällä olleet on merkitty ${Math.round(I.cover*100)} %:iin maaleista.`)}</p></div>`);
    }else if(I.tot>=10)cards.push(`<div class="card"><h2>${T("Par på isen","Parit jäällä")}${advTag("pairs")}</h2><p class="note" style="margin:0">${T(`Visar vilka par som fungerar på isen. Det kräver att det står vilka som var på isen vid minst 60 % av målen (nu ${Math.round(I.cover*100)} %). Fyll i På isen vid målen i matchrapporten.`,`Näyttää, mitkä parit toimivat jäällä, kun jäällä olleet on merkitty vähintään 60 %:iin maaleista (nyt ${Math.round(I.cover*100)} %). Merkitse ne otteluraportissa maalin Jäällä-kohtaan.`)}</p></div>`);
  }
  return cards;
}
/* Spelarsidan: de spelare man oftast gör poäng med, och bästa partner på isen */
function partnerCard(p,ms){
  const s=cur(),pp=pointPairs(ms).filter(x=>x.ids.includes(p.id)&&x.n>=2&&x.ids.every(visible)).slice(0,3);
  let ice=[];
  if(s.pm){const I=icePairs(ms);if(I.tot>=10&&I.cover>=.6)ice=I.list.filter(x=>x.ids.includes(p.id)&&x.f+x.a>=4&&x.ids.every(visible)).slice(0,3)}
  if(!pp.length&&!ice.length)return "";
  const other=x=>pName(x.ids[0]===p.id?x.ids[1]:x.ids[0]);
  return `<div class="card"><h2>${T("Gör poäng tillsammans med","Yhteiset pisteet")}${advTag("pairs")}</h2><table class="pt"><tbody>
    ${pp.map(x=>`<tr><td>${other(x)}</td><td style="text-align:right"><b>${x.n}</b> ${T("mål","maalia")}</td></tr>`).join("")}
    ${ice.length?`<tr class="ps"><td colspan="2">${infoLbl("pairs","ice",T("Bäst på isen tillsammans (+/-)","Parhaat parit jäällä (+/-)"))}</td></tr>${ice.map(x=>`<tr><td>${other(x)}</td><td style="text-align:right"><b>${fmtPM(x.f-x.a)}</b> <span class="mu">${x.f}–${x.a}</span></td></tr>`).join("")}`:""}</tbody></table></div>`;
}
/* Inför matchen: matchsituationer och powerplay-tid mot motståndaren (bara med avancerad analys) */
function advPrepInsights(opp,ms){
  const out=[],G=gameStates(ms),P=advTeam(ms).pp;
  if(recN(G.first.us)+recN(G.first.them)>=2){
    const n=G.gp-recN(G.first.none),u=recN(G.first.us);
    out.push(T(`Mot ${opp} har vi gjort första målet i ${u} av ${n} matcher (${recStr(G.first.us)} när vi gjort det).`,`${fiOtt(opp,"otteluissa")} avausmaali on ollut meidän ${u}/${n} kertaa (tulos ${recStr(G.first.us)}, kun avausmaali on ollut meidän).`));
  }
  if(P.gp&&P.sec>=240)out.push(T(`Powerplay mot ${opp}: ${P.g} mål på ${fmtMS(P.sec)} i powerplay.`,`${fiOtt(opp,"otteluissa")} ylivoimalla ${P.g} maalia, ylivoimaa yhteensä ${fmtMS(P.sec)}.`));
  if(P.gp&&P.secA>=240)out.push(T(`Boxplay mot ${opp}: ${P.ga} insläppta på ${fmtMS(P.secA)} i boxplay.`,`${fiOtt(opp,"otteluissa")} alivoimalla ${P.ga} päästettyä maalia, alivoimaa yhteensä ${fmtMS(P.secA)}.`));
  return out;
}

/* ---------- position: forward eller back ----------
   Laguppställningen per match (getsummary RoleAbbrv) anger position i de högre serierna:
   KH/VL/OL (center, vänster-, högerforward) och VP/OP (vänster-, högerback), ibland med nummer
   ("7. P" = sjunde back, "13. H" = trettonde forward). KP (utespelare) säger inget om positionen.
   Analys 2026-12-16 (21 nivåer, 400 matcher, 14 600 rader): position finns i alla matcher i U16–U20
   SM och Mestis, delvis i Suomi-sarja och U15, nästan aldrig i U13–U14 och de lägre divisionerna.
   Av spelare med minst 3 matcher med position hade 97 % samma position (forward/back) i alla.
   Stämmer med Leijonat TV:s position för 19 av 19 spelare i en U20-match.
   Regel (playerFD): minst 3 matcher med position, och minst 80 % av dem samma, annars "FD" (spelar
   båda). Färre matcher: ingen position. Målvakter får ingen. Bara med avancerad analys. */
function roleFD(r){
  r=String(r||"").trim().replace(/^\d+\.\s*/,"");
  if(/^(KH|VL|OL|H|VH|OH|LH|RH|C|F)$/.test(r))return "F";
  if(/^(VP|OP|P|D)$/.test(r))return "D";
  return null;
}
function playerFD(p){
  const s=cur();if(!s||!p)return null;
  let f=0,d=0;
  s.matches.forEach(m=>{if(!m.fd)return;if((m.fd.F||[]).includes(p.id))f++;else if((m.fd.D||[]).includes(p.id))d++});
  const n=f+d;if(n<3)return null;
  return f/n>=.8?"F":d/n>=.8?"D":"FD";
}
const FD_L=()=>({F:T("Forward","Hyökkääjä"),D:T("Back","Puolustaja"),FD:T("Forward och back","Hyökkääjä ja puolustaja")});
const FD_PL=()=>({F:T("Forwards","Hyökkääjät"),D:T("Backar","Puolustajat")});
/* Positionsvalet visas när minst hälften av utespelarna med matcher har en känd position */
function hasFD(){
  const s=cur();if(!S.adv||!s||!s.matches.some(m=>m.fd))return false;
  const sk=computeStats(s.matches).filter(r=>!r.p.hide&&r.gp>0);
  return sk.length>0&&sk.filter(r=>playerFD(r.p)).length>=sk.length/2;
}
const fpos=()=>hasFD()&&(S.fpos==="F"||S.fpos==="D")?S.fpos:"";
const posSel=v=>plSel("f-pos",T("Position","Pelipaikka"),[["",T("Alla positioner","Kaikki pelipaikat")],["F",FD_PL().F],["D",FD_PL().D]],v);
/* Serielistan: positionen från seriens spelarlista (getplayers RoleAbbrv: H, P, KP, MV) */
const hasSerFD=s=>S.adv&&(s.tpSeries||[]).filter(r=>r.r).length>=(s.tpSeries||[]).length/2&&(s.tpSeries||[]).length>0;
/* ---------- Jämnåriga och genombrott (karriärregistret) ----------
   Det nattliga jobbet räknar jämförelsegrupper (säsong + nivå + födelseår, + position där serielistan
   anger den, minst 30 spelare med minst 5 matcher) och genombrott (percentilen för poäng per match har
   stigit minst 30 mer än väntat för spelare med samma nivåbyte och liknande percentil förra säsongen,
   och är minst 70). Registret har inga namn: namnen till genombrotten hämtas från tulospalvelu när
   listan visas och sparas inte. Födelsedatum sparas aldrig, bara kvartalet. */
const Q_L=()=>[null,T("jan–mar","tammi–maalis"),T("apr–jun","huhti–kesä"),T("jul–sep","heinä–syys"),T("okt–dec","loka–joulu")];
const qTxt=q=>q>=1&&q<=4?T(`${["1:a","2:a","3:e","4:e"][q-1]} kvartalet (${Q_L()[q]})`,`${q}. vuosineljännes (${Q_L()[q]})`):"";
const pBar=v=>`<span class="pbar" aria-hidden="true"><i style="width:${Math.max(2,v)}%"></i></span>`;
const posTxt=p=>p==="F"?FD_PL().F.toLowerCase():p==="D"?FD_PL().D.toLowerCase():"";
/* Gruppens beskrivning: "födda 2012, forwards" eller "hela nivån" */
function groupTxt(x){
  if(x.ck==="lv")return T("hela nivån","koko taso");
  return T("födda ","syntyneet ")+x.yob+(x.ck==="pos"?", "+posTxt(x.pos):"");
}
function pctCard(x){
  if(!S.adv)return "";
  const c=SC[x.id]&&SC[x.id].car;
  if(!c||!c.reg)return "";
  const L=c.pct||[];
  const born=c.y?T("Född ","Syntynyt ")+c.y+(c.q?", "+qTxt(c.q):""):"",bornH=born?"<br>"+esc(born)+(c.q?" "+infoBtn("pct").replace('data-k="pct"','data-k="pct" data-m="q"'):""):"";
  if(!L.length)return `<div class="card"><h2>${T("Jämfört med jämnåriga","Verrattuna ikätovereihin")}${advTag("pct")}</h2><p class="note" style="margin:0">${T("Ingen jämförelse ännu. Den kräver minst 5 matcher som utespelare under en säsong i en serie där förbundet publicerar spelarstatistik (U14 och äldre, och U13 efter säsongen).","Vertailua ei vielä ole. Siihen tarvitaan vähintään 5 ottelua kenttäpelaajana yhden kauden aikana sarjassa, jonka pelaajatilastot liitto julkaisee (U14 ja vanhemmat, U13 kauden päätyttyä).")}${bornH}</p></div>`;
  const prev=new Map();L.forEach(r=>{const o=prev.get(r.season);if(!o||r.gp>o.gp)prev.set(r.season,r)});
  const trend=r=>{const o=prev.get(r.season-1);if(!o||prev.get(r.season)!==r)return "";const d=r.p-o.p;return d?`<small class="${d>0?"up":"dn"}">${d>0?"▲":"▼"} ${Math.abs(d)}</small>`:""};
  /* Under percentilen står snittet per match, så att 98 inte läses som 98 poäng. En nivå där spelaren
     spelat under hälften så många matcher som på säsongens huvudnivå märks (t.ex. några matcher i ett
     lägre lag): där blir percentilen ofta hög eller låg av få matcher. */
  const avg=(v,gp)=>gp?(v/gp).toFixed(2).replace(".",","):"–";
  const pc=(v,raw,gp,big)=>v==null?"–":`${big?pBar(v):""}<b>${v}</b>${big?" "+big:""}<br><small class="mu nw">${avg(raw,gp)}</small>`;
  const rows=L.map(r=>{const m=prev.get(r.season),side=m&&m!==r&&r.gp*2<m.gp;
    return `<tr${side?' class="side"':""}><td class="nw">${seasonTxt(r.season)}</td><td><b>${esc(r.lv)}</b><br><small class="mu">${esc(groupTxt(r))} · ${r.n} ${T("spelare","pelaajaa")}</small>${side?`<br><small class="mu">${T("De flesta matcherna: ","Suurin osa otteluista: ")}${esc(m.lv)}</small>`:""}</td><td>${r.gp}</td><td class="b nw">${pc(r.p,r.g+r.a,r.gp,trend(r)||" ")}</td><td>${pc(r.pg,r.g,r.gp)}</td><td>${pc(r.pa,r.a,r.gp)}</td></tr>`}).join("");
  return `<div class="card"><h2>${T("Jämfört med jämnåriga","Verrattuna ikätovereihin")}${advTag("pct")}</h2>
    <table class="pt car pct"><thead><tr><th rowspan="2">${T("Säsong","Kausi")}</th><th rowspan="2">${infoLbl("pct","grp",T("Nivå och grupp","Taso ja ryhmä"))}</th><th rowspan="2">${T("M","O")}</th><th colspan="3" class="pcth">${infoLbl("pct","p",T("Percentil · per match","Persentiili · per ottelu"))}</th></tr><tr><th>${T("Poäng","Pisteet")}</th><th>${T("Mål","Maalit")}</th><th>${T("Ass","Syötöt")}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note">${T("Den stora siffran är percentilen (50 = mitt i gruppen, 90 = bättre än 90 % av de jämnåriga), den lilla snittet per match. Tryck på (i) för hur gruppen väljs.","Iso luku on persentiili (50 = ryhmän puolivälissä, 90 = parempi kuin 90 % ikätovereista), pieni luku keskiarvo ottelua kohden. (i)-painikkeesta näet, miten vertailuryhmä muodostetaan.")}${bornH}</p></div>`;
}
/* Genombrott: lista per säsong, val av nivå. BRK[season] = {st:"busy"|"ok"|"err", list, at}. Namnen (BRKN)
   hämtas för raderna som visas: tulospalvelus serielista för spelaren (Workern filtrerar på pid och
   cachar hela listan), och för serier utan publicerad statistik (U13 under säsongen) lagets trupp. */
const BRK={},BRKN=new Map(),BRK_SUB=new Map(),BRK_MAX=40;
const brkSeason=()=>{const now=tpSeasonNow();return [now,now-1].includes(Number(S.brkS))?Number(S.brkS):now};
async function brkLoad(season){
  if(BRK[season])return;
  BRK[season]={st:"busy",list:[]};render(true);
  try{const d=await tp("breakouts",{season});BRK[season]={st:"ok",list:Array.isArray(d&&d.list)?d.list:[],at:(d&&d.at)||0}}
  catch(e){BRK[season]={st:e.status===404?"none":"err",list:[],msg:e.message}} /* 404: Workern har inget register */
  render(true);
}
async function brkName(season,r){
  const [pid,,,,ssid,tid]=r;
  if(r[14]){
    let sid=BRK_SUB.get(season+":"+ssid);
    if(sid===undefined){const ss=await tpRetry("serie/helpers/getsubserie",{season,subSerieId:ssid,teamid:0}).catch(()=>null);sid=Number(ss&&ss.serieId)||0;BRK_SUB.set(season+":"+ssid,sid)}
    if(!sid)return "";
    const ro=await tpRetry("helpers/getteamserieroster",{season,teamid:tid,serieId:sid,lang:"fi"});
    const p=((ro&&ro.Players)||[]).find(q=>Number(q.PlayerID)===pid);
    return p?tpName(p.FirstName,p.LastName):"";
  }
  const d=await tpRetry("helpers/getplayers",{season,subSerieId:ssid,type:0,teamid:tid,nop:9999,pid});
  const p=((d&&d.Players)||[]).find(q=>Number(q.PlayerID)===pid);
  return p?tpName(p.FirstName,p.LastName):"";
}
async function brkNames(season,rows){
  const todo=rows.filter(r=>!BRKN.has(r[0]));if(!todo.length)return;
  todo.forEach(r=>BRKN.set(r[0],null));
  let k=0;
  await pool(todo,3,async r=>{
    let n="";try{n=await brkName(season,r)}catch(e){}
    BRKN.set(r[0],n||"");
    if(n)EXT.set(r[0],{id:r[0],n,t:r[6],tid:r[5],season,ssid:r[4],sname:r[1],y:r[2]});
    if(++k%5===0)render(true);
  });
  render(true);
}
/* Spelare som appen känner till via genombrotten (scoutsidan behöver namn, lag och serie) */
const EXT=new Map();
function brkCard(){
  if(!S.adv)return "";
  const season=brkSeason(),B=BRK[season];
  if(!B)setTimeout(()=>brkLoad(season),0);
  const now=tpSeasonNow(),sSel=plSel("brk-s",T("Säsong","Kausi"),[now,now-1].map(y=>[String(y),seasonTxt(y)]),String(season));
  const head=`<div class="sechead"><h3>${T("Genombrott","Läpimurrot")}${advTag("brk")}</h3></div>`;
  if(B&&B.st==="none")return "";
  if(!B||B.st==="busy")return head+`<div class="card"><p class="note" style="margin:0">${T("Hämtar genombrotten…","Haetaan läpimurtoja…")}</p></div>`;
  if(B.st==="err")return head+`<div class="card"><p class="note" style="margin:0">${esc(B.msg||"")}</p><div class="ctrls" style="margin-top:8px">${sSel}</div></div>`;
  const lvs=[...new Set(B.list.map(r=>r[1]))].sort((a,b)=>a.localeCompare(b,loc(),{numeric:true}));
  if(!lvs.length)return head+`<div class="card"><p class="note" style="margin:0">${T("Genombrotten för den här säsongen är inte klara ännu. De räknas ut på natten när statistiken för hela säsongen och föregående säsong har hämtats.","Tämän kauden läpimurrot eivät ole vielä valmiita. Ne lasketaan yöllä, kun koko kauden ja edellisen kauden tilastot on haettu.")}</p><div class="ctrls" style="margin-top:8px">${sSel}</div></div>`;
  const own=(cur()&&cur().serie)||"",def=lvs.find(l=>own.toLowerCase().startsWith(l.toLowerCase()))||lvs[0];
  const lv=lvs.includes(S.brkLv)?S.brkLv:def;
  const L=B.list.filter(r=>r[1]===lv),shown=L.slice(0,BRK_MAX);
  setTimeout(()=>brkNames(season,shown),0);
  const row=r=>{
    const n=BRKN.get(r[0]),nm=n?esc(n):n===""?`<span class="mu">${T("Namnet hittades inte","Nimeä ei löytynyt")}</span>`:`<span class="mu">…</span>`;
    const sub=[r[6],r[2]?T("f. ","s. ")+r[2]:"",posTxt(r[3]),`${r[7]} ${T("m","o")}, ${r[8]}+${r[9]}`].filter(Boolean).join(" · ");
    return `<button class="li"${n?` data-a="fp-open" data-id="${esc(r[0])}"`:" disabled"}><div class="lm"><b>${nm}</b><small>${esc(sub)}<br>${T("Förra säsongen","Edellinen kausi")}: ${esc(r[12])}</small></div><div class="brk"><b>${r[11]} → ${r[10]}</b><small>${T("väntat","odotettu")} ${r[13]>=0?"+":""}${r[13]}</small></div></button>`;
  };
  return head+`<div class="ctrls">${plSel("brk-lv",T("Nivå","Taso"),lvs.map(l=>[l,l]),lv)}${sSel}</div>
    ${L.length?`<div class="list">${shown.map(row).join("")}</div>`:""}
    <p class="note">${T(`${L.length} spelare på nivån${L.length>BRK_MAX?`, de ${BRK_MAX} största visas`:""}. Siffrorna (t.ex. 45 → 82) är spelarens percentil för poäng per match bland jämnåriga förra säsongen och nu. Väntat = den vanliga förändringen för spelare i samma läge. Tryck på (i) för mer.`,`${L.length} pelaajaa tasolla${L.length>BRK_MAX?`, näytetään ${BRK_MAX} suurinta nousua`:""}. Luvut (esim. 45 → 82) ovat pelaajan pistetahdin persentiili ikätovereiden joukossa edellisellä kaudella ja nyt. Odotettu = tavallinen muutos samassa tilanteessa oleville pelaajille. Lisää tietoa (i)-painikkeesta.`)}</p>`;
}

/* ---------- välja vilka matcher som räknas ----------
   Under besöket kan matcher räknas bort ur statistiken (t.ex. en 20–0-match). S.excl sparas aldrig:
   nästa gång appen öppnas räknas alla matcher igen. Bortvalda matcher syns i rubriken (filterLabel),
   så att det också står på delade bilder. Gäller allt under Statistik (fMatches), inte Matcher eller tabellen. */
const exclCount=()=>{const s=cur();return s?s.matches.filter(m=>S.excl.has(m.id)).length:0};
function exclBtn(){
  const s=cur();if(S.shot||!s)return "";
  const all=s.matches.filter(played).length,n=exclCount();if(all<2)return "";
  return `<button class="pl xb${n?" on":""}" data-a="excl-open">${n?T(`${all-n} av ${all} matcher`,`${all-n}/${all} ottelua`):T("Välj matcher","Valitse ottelut")}</button>`;
}
function exclSheet(){
  const s=cur(),ms=s.matches.filter(played).sort(byDateDesc),n=ms.filter(m=>S.excl.has(m.id)).length;
  const row=m=>{const off=S.excl.has(m.id);return gameRow(m).replace('class="gm"',`class="gm${off?" off":" in"}"`).replace(`data-a="m-open"`,`data-a="excl-t" aria-pressed="${!off}"`)};
  return `<div class="scrim" data-a="excl-x"><div class="sheet info" data-a="stay" role="dialog" aria-label="${T("Matcher i statistiken","Tilastoihin lasketut ottelut")}"><div class="ihd"><h2 class="st">${T("Matcher i statistiken","Tilastoihin lasketut ottelut")}</h2><button class="iconbtn" data-a="excl-x" aria-label="${T("Stäng","Sulje")}">${ic("x")}</button></div>
    <p class="iin">${T("Tryck på en match för att räkna bort den, till exempel en match som slutade 20–0. Tryck igen för att ta med den. Valet gäller bara tills du stänger appen. Nästa gång räknas alla matcher igen.","Napauta ottelua, niin se jätetään pois tilastoista, esimerkiksi 20–0-ottelu. Napauta uudelleen, niin se lasketaan taas mukaan. Valinta on voimassa vain, kunnes suljet sovelluksen. Seuraavalla kerralla kaikki ottelut lasketaan taas.")}</p>
    <p class="xcount"><b>${ms.length-n}</b> ${T(`av ${ms.length} matcher räknas`,`/ ${ms.length} ottelua lasketaan`)}</p>
    <div class="list xl">${ms.map(row).join("")}</div>
    <div class="ctrls" style="margin-top:12px">${n?`<button class="btn" data-a="excl-all">${T("Räkna alla matcher","Laske kaikki ottelut")}</button>`:""}<button class="btn primary" data-a="excl-x">${T("Klar","Valmis")}</button></div></div></div>`;
}
