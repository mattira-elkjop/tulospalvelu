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
function advPlayerCards(p,ms){return [partnerCard(p,ms),advPlayerCard(p,ms)].filter(Boolean)}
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
    const d2=f2[0]-f2[1];R.after2[d2>0?"lead":d2<0?"trail":"tie"][r]++;
    if(minD<=-2)R.back[r]++;
    if(maxD>=2)R.blown[r]++;
  });
  return R;
}
const recStr=r=>`${r.w}–${r.t}–${r.l}`;
const recN=r=>r.w+r.t+r.l;
function gameStateCard(ms){
  const R=gameStates(ms);if(R.gp<2)return "";
  const row=(l,r)=>recN(r)?`<tr><td>${l}</td><td>${recN(r)}</td><td><b>${recStr(r)}</b></td><td>${fmtPct(r.w/recN(r))} %</td></tr>`:"";
  const g2=(l,v)=>`<tr><td>${l}</td><td>${v[0]}</td><td>${v[1]}</td></tr>`;
  const s=cur(),own=esc(s.tp&&s.tp.abbr||s.lag);
  return `<div class="card"><h2>${T("Matchsituationer","Pelitilanteet")}${advTag()}</h2>
    <table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>${T("V–O–F","V–T–H")}</th><th>${T("Vinst","Voitto")}</th></tr></thead><tbody>
    <tr class="ps"><td colspan="4">${T("Första målet","Avausmaali")}</td></tr>${row(T("Vi gör första målet","Teemme avausmaalin"),R.first.us)}${row(T("Motståndaren gör det","Vastustaja tekee sen"),R.first.them)}
    <tr class="ps"><td colspan="4">${T("Efter två perioder","Kahden erän jälkeen")}</td></tr>${row(T("I ledning","Johdossa"),R.after2.lead)}${row(T("Oavgjort","Tasan"),R.after2.tie)}${row(T("I underläge","Tappiolla"),R.after2.trail)}
    <tr class="ps"><td colspan="4">${T("Någon gång under matchen","Jossain vaiheessa ottelua")}</td></tr>${row(T("Lett med 2 mål eller mer","Johdettu 2 maalilla tai enemmän"),R.blown)}${row(T("Legat under med 2 mål eller mer","Oltu 2 maalia tai enemmän tappiolla"),R.back)}</tbody></table>
    <table class="pt" style="margin-top:10px"><thead><tr><th>${T("Mål i läget","Maalit tilanteessa")}</th><th>${own}</th><th>${T("Motst.","Vast.")}</th></tr></thead><tbody>
    ${g2(T("I ledning","Johdossa"),R.goals.lead)}${g2(T("Oavgjort","Tasan"),R.goals.tie)}${g2(T("I underläge","Tappiolla"),R.goals.trail)}${g2(T("Sista 2 min av en period","Erän 2 viimeistä minuuttia"),R.last2)}
    ${g2(T("Svarsmål inom 2 min","Vastausmaali 2 min sisällä"),[R.resp.gf,R.resp.ga])}</tbody></table>
    <p class="note">${T(`${R.gp} matcher med protokoll. Läget räknas ur vårt lags perspektiv strax före målet. Svarsmål: mål inom 2 minuter efter att laget släppt in ett.`,`${R.gp} ottelua pöytäkirjoineen. Tilanne oman joukkueen näkökulmasta juuri ennen maalia. Vastausmaali: maali 2 minuutin sisällä päästetyn maalin jälkeen.`)}</p></div>`;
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
  if(pp.length)cards.push(`<div class="card"><h2>${T("Vanligaste kombinationerna","Yleisimmät yhdistelmät")}${advTag()}</h2><table class="pt"><tbody>
    ${pp.map(x=>`<tr><td>${pName(x.ids[0])} + ${pName(x.ids[1])}</td><td style="text-align:right"><b>${x.n}</b> ${T("mål","maalia")}</td></tr>`).join("")}</tbody></table>
    <p class="note">${T("Mål där båda fick poäng (mål eller assist), minst 3.","Maalit, joissa kumpikin teki pisteen (maali tai syöttö), vähintään 3.")}</p></div>`);
  if(s.pm){
    const I=icePairs(ms);
    if(I.tot>=10&&I.cover>=.6){
      const L=I.list.filter(x=>x.f+x.a>=4&&x.ids.every(visible));
      const top=L.slice(0,5),low=L.length>8?L.slice(-3).reverse():[];
      const tr=x=>`<tr><td>${pName(x.ids[0])} + ${pName(x.ids[1])}</td><td>${x.f}</td><td>${x.a}</td><td><b>${fmtPM(x.f-x.a)}</b></td></tr>`;
      if(top.length)cards.push(`<div class="card"><h2>${T("Par på isen","Parit jäällä")}${advTag()}</h2><table class="pt"><thead><tr><th></th><th>${T("För","Teh.")}</th><th>${T("Emot","Päästetyt")}</th><th>+/-</th></tr></thead><tbody>
        ${top.map(tr).join("")}${low.length?`<tr class="ps"><td colspan="4">${T("Sämst","Heikoimmat")}</td></tr>${low.map(tr).join("")}`:""}</tbody></table>
        <p class="note">${T(`Mål när båda var på isen (utom powerplay), minst 4. Uppgift om vilka som var på isen finns för ${Math.round(I.cover*100)} % av målen.`,`Maalit, kun molemmat olivat jäällä (ei ylivoimaa), vähintään 4. Jäällä olleet tiedossa ${Math.round(I.cover*100)} %:ssa maaleista.`)}</p></div>`);
    }else if(I.tot>=10)cards.push(`<div class="card"><h2>${T("Par på isen","Parit jäällä")}${advTag()}</h2><p class="note" style="margin:0">${T(`Visas när det finns uppgift om vilka som var på isen för minst 60 % av målen (nu ${Math.round(I.cover*100)} %). Fyll i På isen vid målen i matchvyn.`,`Näytetään, kun jäällä olleet ovat tiedossa vähintään 60 %:ssa maaleista (nyt ${Math.round(I.cover*100)} %). Täytä Jäällä maalien kohdalla.`)}</p></div>`);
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
  return `<div class="card"><h2>${T("Gör poäng tillsammans med","Tekee pisteitä yhdessä")}${advTag()}</h2><table class="pt"><tbody>
    ${pp.map(x=>`<tr><td>${other(x)}</td><td style="text-align:right"><b>${x.n}</b> ${T("mål","maalia")}</td></tr>`).join("")}
    ${ice.length?`<tr class="ps"><td colspan="2">${T("Bäst på isen tillsammans (+/-)","Paras yhdessä jäällä (+/-)")}</td></tr>${ice.map(x=>`<tr><td>${other(x)}</td><td style="text-align:right"><b>${fmtPM(x.f-x.a)}</b> <span class="mu">${x.f}–${x.a}</span></td></tr>`).join("")}`:""}</tbody></table></div>`;
}
/* Inför matchen: matchsituationer och powerplay-tid mot motståndaren (bara med avancerad analys) */
function advPrepInsights(opp,ms){
  const out=[],G=gameStates(ms),P=advTeam(ms).pp;
  if(recN(G.first.us)+recN(G.first.them)>=2){
    const n=G.gp-recN(G.first.none),u=recN(G.first.us);
    out.push(T(`Mot ${opp} har vi gjort första målet i ${u} av ${n} matcher (${recStr(G.first.us)} när vi gjort det).`,`Vastaan ${opp} olemme tehneet avausmaalin ${u}/${n} ottelussa (${recStr(G.first.us)}, kun olemme tehneet sen).`));
  }
  if(P.gp&&P.sec>=240)out.push(T(`Powerplay mot ${opp}: ${P.g} mål på ${fmtMS(P.sec)} i powerplay.`,`Ylivoima vastaan ${opp}: ${P.g} maalia ajassa ${fmtMS(P.sec)}.`));
  if(P.gp&&P.secA>=240)out.push(T(`Boxplay mot ${opp}: ${P.ga} insläppta på ${fmtMS(P.secA)} i boxplay.`,`Alivoima vastaan ${opp}: ${P.ga} päästettyä ajassa ${fmtMS(P.secA)}.`));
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
