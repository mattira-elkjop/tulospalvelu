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

const PEN_CATS=()=>[["st",T("Klubba","Maila")],["ho",T("Hålla","Kiinnipito")],["bo",T("Fysiskt","Taklaus")],["co",T("Uppförande","Käytös")],["te",T("Lag","Joukkue")],["ot",T("Övrigt","Muut")]];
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
/* "03:00-00:31" → [180, 31] */
function ppSecs(x){
  const r=String(x||"").match(/^(\d+):(\d+)\s*-\s*(\d+):(\d+)$/);
  return r?[Number(r[1])*60+Number(r[2]),Number(r[3])*60+Number(r[4])]:null;
}
const fmtMS=sec=>{sec=Math.round(sec||0);return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")};
const advTag=()=>` <span class="advt">${T("Avancerat","Edistynyt")}</span>`;
/* Länk som slår på avancerad analys (visas när den är avstängd) */
const advLink=()=>S.shot?"":`<p class="advlink"><button class="link" data-a="adv-on">${T("Avancerad analys","Edistynyt analytiikka")} ›</button></p>`;

/* Händelser i en låst match ur eget lags perspektiv. own = "h" eller "a". */
function matchEvents(m){
  const sh=m.sheet;if(!sh||!Array.isArray(sh.ev)||!locked(m))return null;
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
  const gk=(x.sh.gk||[]).filter(q=>q.s===x.own).reduce((t,q)=>t+(q.sec||0),0);
  if(gk>600)return gk>3000?1200:900;
  return Math.max(0,...x.ev.filter(e=>e.p<=3).map(e=>e.t))>2700?1200:900;
};

/* Laget: powerplay-tid och utvisningar per typ och läge */
function advTeam(ms){
  const s=cur(),cats=Object.fromEntries(PEN_CATS().map(([k])=>[k,[0,0]]));
  const R={pp:{gp:0,sec:0,secA:0,g:0,ga:0},pen:{gp:0,n:[0,0],big:[0,0],cats,per:[],last2:[0,0],state:{lead:[0,0],tie:[0,0],trail:[0,0]}}};
  ms.forEach(m=>{
    const x=matchEvents(m);if(!x)return;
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
      R.pen.n[i]++;R.pen.cats[penCat(e.r)][i]++;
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
  const kpi=(v,l,sub)=>`<div class="kpi"><b>${v}</b><span>${l}</span>${sub?`<small>${sub}</small>`:""}</div>`;
  const per10=(g,sec)=>sec?(g*600/sec).toFixed(1).replace(".",","):"–";
  if(R.pp.gp&&(R.pp.sec||R.pp.secA)){
    cards.push(`<div class="card"><h2>${T("Powerplay och boxplay i tid","Yli- ja alivoima ajassa")}${advTag()}</h2>
      <div class="kpis two">${kpi(fmtMS(R.pp.sec/R.pp.gp),T("Powerplay per match","Ylivoimaa per ottelu"),T(`${R.pp.g} mål på ${fmtMS(R.pp.sec)}`,`${R.pp.g} maalia ajassa ${fmtMS(R.pp.sec)}`))}${kpi(fmtMS(R.pp.secA/R.pp.gp),T("Boxplay per match","Alivoimaa per ottelu"),T(`${R.pp.ga} insläppta på ${fmtMS(R.pp.secA)}`,`${R.pp.ga} päästettyä ajassa ${fmtMS(R.pp.secA)}`))}</div>
      <div class="kpis two" style="margin-top:6px">${kpi(per10(R.pp.g,R.pp.sec),T("Mål per 10 min powerplay","Maalia / 10 min ylivoimaa"))}${kpi(per10(R.pp.ga,R.pp.secA),T("Insläppta per 10 min boxplay","Päästettyä / 10 min alivoimaa"))}</div>
      <p class="note">${T(`Tiden i powerplay enligt protokollen (${R.pp.gp} matcher). Mål per tid är rättvisare än per tillfälle, eftersom ett mål avslutar utvisningen.`,`Ylivoima-aika pöytäkirjoista (${R.pp.gp} ottelua). Maalit ajassa on reilumpi mittari kuin tilanteittain, koska maali päättää jäähyn.`)}</p></div>`);
  }
  const P=R.pen;
  if(P.gp&&(P.n[0]||P.n[1])){
    const row=(l,v)=>`<tr><td>${l}</td><td>${v[0]}</td><td>${v[1]}</td></tr>`;
    const cats=PEN_CATS().filter(([k])=>P.cats[k][0]||P.cats[k][1]).map(([k,l])=>row(l,P.cats[k])).join("");
    const pers=P.per.map((v,i)=>v?row(i<3?T("Period ","Erä ")+(i+1):T("Förlängning","Jatkoaika"),v):"").join("");
    cards.push(`<div class="card"><h2>${T("Utvisningar per typ","Jäähyt tyypeittäin")}${advTag()}</h2><table class="pt"><thead><tr><th></th><th>${own}</th><th>${opp}</th></tr></thead><tbody>
      ${cats}<tr class="ps"><td colspan="3">${T("Per match","Per ottelu")}</td></tr>${row(T("Utvisningar (2–5 min)","Jäähyt (2–5 min)"),[avg(P.n[0],P.gp),avg(P.n[1],P.gp)])}
      ${P.big[0]||P.big[1]?row(T("Personliga straff (10–20 min)","Henkilökohtaiset (10–20 min)"),P.big):""}</tbody></table>
      <p class="note">${T(`Räknat på utvisningar som ger powerplay (2–5 min), ${P.gp} matcher.`,`Laskettu ylivoiman tuovista jäähyistä (2–5 min), ${P.gp} ottelua.`)}</p></div>`);
    cards.push(`<div class="card"><h2>${T("När utvisningarna kommer","Milloin jäähyt tulevat")}${advTag()}</h2><table class="pt"><thead><tr><th></th><th>${own}</th><th>${opp}</th></tr></thead><tbody>
      ${pers}${row(T("Sista 2 min av en period","Erän 2 viimeistä minuuttia"),P.last2)}
      <tr class="ps"><td colspan="3">${T("Lagets eget läge","Joukkueen oma tilanne")}</td></tr>${row(T("I ledning","Johdossa"),P.state.lead)}${row(T("Oavgjort","Tasan"),P.state.tie)}${row(T("I underläge","Tappiolla"),P.state.trail)}</tbody></table></div>`);
  }
  return cards;
}
/* Spelarsidans avancerade kort (tom lista = inget att visa, då visas ingen länk heller) */
function advPlayerCards(p,ms){return [advPlayerCard(p,ms)].filter(Boolean)}
/* Spelarsidan: utvisningar per typ (bara 2–5 min, i filtrets matcher) */
function advPlayerCard(p,ms){
  const s=cur(),ids=new Set(ms.map(m=>m.id)),pens=s.pens.filter(x=>x.pid===p.id&&ids.has(x.mid)&&x.min>0&&x.min<10);
  if(!pens.length)return "";
  const c=Object.fromEntries(PEN_CATS().map(([k])=>[k,0]));pens.forEach(x=>c[x.c||"ot"]++);
  const known=pens.filter(x=>x.c).length;if(!known)return "";
  return `<div class="card"><h2>${T("Utvisningar per typ","Jäähyt tyypeittäin")}${advTag()}</h2><table class="pt"><tbody>
    ${PEN_CATS().filter(([k])=>c[k]).map(([k,l])=>`<tr><td>${l}</td><td style="text-align:right"><b>${c[k]}</b> <span class="mu">${fmtPct(c[k]/pens.length)} %</span></td></tr>`).join("")}</tbody></table>
    ${known<pens.length?`<p class="note">${T("Äldre matcher saknar orsaken tills säsongen hämtats om.","Vanhemmista otteluista puuttuu syy, kunnes kausi haetaan uudelleen.")}</p>`:""}</div>`;
}
/* Matchvyn: powerplay-tid per period (rad i periodtabellen) och totalt (rad i Matchen i siffror) */
function ppTimeTotal(ps){
  const v=S.adv&&Array.isArray(ps.ppm)&&ps.ppm.length?ppSecs(ps.ppm[ps.ppm.length-1]):null;
  return v&&(v[0]||v[1])?[T("Tid i powerplay","Ylivoima-aika"),v[0],v[1],{f:fmtMS}]:null;
}
