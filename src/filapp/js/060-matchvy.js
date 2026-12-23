/* ---------- matchvy (protokoll) ---------- */
const GT={YV:["Powerplay","Ylivoima"],YV2:["5 mot 3","5 vs 3"],AV:["Boxplay","Alivoima"],AV2:["3 mot 5","3 vs 5"],TM:["Tom kasse","Tyhjä maali"],VT:["Matchavgörande","Voittomaali"],TV:["Kvittering","Tasoitusmaali"],RL:["Straffslag","Rangaistuslaukaus"],VL:["Straffläggning","Voittolaukaus"],SR:["Fördröjd utvisning","Viivästetty rangaistus"]};
const gtText=gt=>String(gt||"").split(/\s+/).filter(Boolean).map(c=>{const x=GT[c]||GT[c.replace(/0$/,"")];return x?T(x[0],x[1]):esc(c)}).join(" · ");
const mmss=t=>{t=Math.max(0,Math.round(Number(t)||0));return String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0")};
const perName=p=>p<=3?T(p+". perioden",p+". erä"):p===4?T("Förlängning","Jatkoaika"):T("Straffläggning","Voittolaukauskilpailu");
const pair=x=>{const r=String(x||"").match(/^(\d+)\s*-\s*(\d+)$/);return r?[Number(r[1]),Number(r[2])]:null};
const refRole=r=>LANG==="fi"?r:({Erotuomari:"Huvuddomare",Linjatuomari:"Linjedomare"}[r]||r);
function matchHeader(m,links){
  const s=cur(),sh=m.sheet,sc=score(m),x=gameSides(m);
  const hs=sc?(x.home?sc[0]:sc[1]):null,as=sc?(x.home?sc[1]:sc[0]):null;
  const ft=sh&&sh.ft,status=!sc?T("Inget resultat","Ei tulosta"):ft===2?T("Efter förlängning","Jatkoajalla"):ft===3?T("Efter straffläggning","Voittolaukauksin"):T("Slut","Päättynyt");
  const per=sh&&sh.ps&&sh.ps.n&&!(sh.box&&sh.ps.n<2)?sh.ps.g.slice(0,sh.ps.n).map(v=>String(v).replace("-","–")).join(", "):"";
  const info=[sh&&sh.time,sh&&sh.rink,sh&&sh.spec?sh.spec+" "+T("åskådare","katsojaa"):"",sh&&sh.small?T("Smålagsspel","Pienpeli"):""].filter(Boolean).join(" · ");
  const tn=(n,cls)=>`<div class="tn ${cls}">${logo(n,"l")}<span>${esc(n)}</span></div>`;
  const share=!S.shot&&m.sheet&&Array.isArray(m.sheet.ev)&&locked(m)?`<button class="iconbtn mshare" data-a="img" title="${T("Dela som bild","Jaa kuvana")}" aria-label="${T("Dela som bild","Jaa kuvana")}">${ic("share")}</button>`:"";
  return `<div class="card mhead">${share}<div class="mdate">${esc(cap1(fmtDate(m.date)))} · ${esc(MT()[mtype(m)][0])}</div>
    <div class="mrow">${tn(x.h,"th")}<div class="msc">${sc?hs:""}<span>–</span>${sc?as:""}</div>${tn(x.a,"ta")}</div>
    <div class="mstat">${esc(status)}${per?` <span class="mu">(${esc(per)})</span>`:""}</div>${info?`<div class="minfo">${esc(info)}</div>`:""}${links?`<div class="mlinks">${links}</div>`:""}</div>`;
}
/* Filter i matchvyns händelser: typ (mål, utvisningar, målvakter) och spelare. Spelarnyckel = lag + nummer
   ("h:10"), eftersom protokollet anger nummer och namn per match. Gäller bara den öppna matchen. */
const evPeople=e=>[[e.nr,e.n],...(e.k==="g"?[e.a1,e.a2]:[]),...(e.k==="gk"?[[e.pnr,""]]:[])].filter(x=>x&&Number(x[0])>0);
const evInvolves=(e,key)=>evPeople(e).some(([nr])=>e.s+":"+nr===key);
function evFilters(m){
  const sh=m.sheet,evs=sh.ev||[],F=S.mflt||{};
  if(evs.length<2)return "";
  const kinds=[["",T("Alla","Kaikki")],["g",T("Mål","Maalit")],["u",T("Utvisningar","Jäähyt")],["gk",T("Målvakter","Maalivahdit")]].filter(([k])=>!k||evs.some(e=>e.k===k));
  const seg=kinds.length>2?`<div class="seg evseg" style="grid-template-columns:repeat(${kinds.length},1fr)">${kinds.map(([k,t])=>`<button data-a="mflt-k" data-v="${k}" aria-pressed="${(F.k||"")===k}">${t}</button>`).join("")}</div>`:"";
  const ppl=new Map();
  evs.forEach(e=>evPeople(e).forEach(([nr,n])=>{const k=e.s+":"+nr;if(!ppl.has(k)||(!ppl.get(k).n&&n))ppl.set(k,{s:e.s,nr:Number(nr),n:n||""})}));
  const own=sh.home?"h":"a";
  const opts=[...ppl].sort(([,a],[,b])=>(a.s===own?0:1)-(b.s===own?0:1)||a.nr-b.nr)
    .map(([k,x])=>[k,`${x.s==="h"?sh.h:sh.a} #${x.nr}${x.n?" "+x.n:""}`]);
  const pv=opts.some(([k])=>k===F.p)?F.p:"";
  const sel=opts.length?`<div class="ctrls"><label>${T("Spelare","Pelaaja")} ${selEl("mflt-p",[["",T("Alla spelare","Kaikki pelaajat")],...opts],pv)}</label></div>`:"";
  return seg+sel;
}
function sheetTimeline(m){
  const s=cur(),sh=m.sheet,own=sh.home?"h":"a";
  const byKey=new Map([...s.goals,...s.ga].filter(x=>x.mid===m.id&&x.k).map(x=>[x.k,x]));
  const who=(nr,n)=>nr?`#${nr} ${esc(n||"")}`:"";
  let out="",lastP=0;
  const F=S.mflt||{},list=(sh.ev||[]).filter(e=>(!F.k||e.k===F.k)&&(!F.p||evInvolves(e,F.p)));
  if(!list.length&&(F.k||F.p))return `<div class="card empty">${T("Inga händelser matchar filtret.","Ei suodatinta vastaavia tapahtumia.")}</div>`;
  list.forEach(e=>{
    if(e.p!==lastP){out+=(lastP?"</div>":"")+`<div class="per"><h3>${perName(e.p)}</h3>`;lastP=e.p}
    const team=e.s==="h"?sh.h:sh.a,mine=e.s===own;
    let main,sub="",right="",btn="",cls="";
    if(e.k==="g"){
      main=who(e.nr,e.n);
      if(e.miss){sub=T("Straffslag · Ej mål","Rangaistuslaukaus · Ei maalia");right=`<span class="tsc">${T("Miss","Ohi")}</span>`}
      else{
        cls=" g";
        const as=[e.a1,e.a2].filter(Boolean).map(a=>who(a[0],a[1])).join(", ");
        const gt=gtText(e.gt);
        sub=[as?T("Assist: ","Syötöt: ")+as:"",gt?`<span class="gt">${gt}</span>`:""].filter(Boolean).join(" ");
        right=`<span class="tsc">${e.sc[0]}–${e.sc[1]}</span>`;
        const x=e.key&&byKey.get(e.key);
        if(x&&x.ice.length)sub+=(sub?"<br>":"")+T("På isen: ","Jäällä: ")+esc(nrs(x.ice))+(x.pp?" ("+T("räknas inte i +/-","ei lasketa +/-:aan")+")":"");
        if(x&&s.pm&&!x.so&&!S.shot)btn=`<button class="btn small" data-a="ev-ice-edit" data-t="${mine?"g":"ga"}" data-id="${esc(x.id)}">${T("På isen","Jäällä")}</button>`;
      }
    }else if(e.k==="u"){
      main=e.nr?who(e.nr,e.n):T("Lagstraff","Joukkuerangaistus");
      sub=esc(penReason(e.r));
      right=`<span class="tag u">${e.min?e.min+" min":T("Straffslag","RL")}</span>`;
    }else{
      main=e.x==="change"?T("Målvaktsbyte","Maalivahdin vaihto"):e.x==="out"?T("Målvakten ut","Maalivahti pois"):T("Målvakten tillbaka","Maalivahti takaisin");
      sub=e.x==="change"?`${who(e.nr,e.n)} ${T("in för","tilalle")} #${e.pnr}`:e.x==="out"?T("Extra utespelare","Lisähyökkääjä"):who(e.nr,e.n);
      right=`<span class="tag">${T("MV","MV")}</span>`;
    }
    const v=S.shot?null:ltvSec(m,e),play=v!=null?`<a class="ltv" href="${esc(ltvUrl(m,v))}"${ltvTarget(ltvUrl(m,v))} title="${T("Se på Leijonat TV","Katso Leijonat TV:ssä")}" aria-label="${T("Se på Leijonat TV","Katso Leijonat TV:ssä")}">${ic("play")}</a>`:"";
    out+=`<div class="tl ${e.s}${mine?" own":""}${cls}"><div class="tt">${mmss(e.t)}</div>${logo(team,"s")}<div class="tb"><b>${main}</b>${sub?`<small>${sub}</small>`:""}${btn?`<div style="margin-top:6px">${btn}</div>`:""}</div><div class="tr">${right}${play}</div></div>`;
  });
  if(lastP)out+="</div>";
  return out||`<div class="card empty">${T("Inga händelser i protokollet.","Pöytäkirjassa ei ole tapahtumia.")}</div>`;
}
/* Räddningar och minuter saknas ibland (U11–U12) */
const gkPct=q=>q.sv==null?"–":fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1),gkMin=q=>q.sec==null?"–":Math.round(q.sec/60);
function sheetStats(m){
  const sh=m.sheet,ps=sh.ps||{};
  let html="";
  /* Matchen i siffror: totalerna (sista kolumnen i periodsiffrorna) som jämförelse */
  if(ps.g&&ps.g.length>1){
    const t=ps.g.length-1,g=pair(ps.g[t]),sv=pair((ps.sv||[])[t]),pim=pair((ps.pim||[])[t]),pp=pair((ps.pp||[])[t]);
    const rows=[];
    if(g&&sv){rows.push([T("Skott på mål","Laukaukset maalia kohti"),sv[1]+g[0],sv[0]+g[1]]);rows.push([T("Räddningar","Torjunnat"),sv[0],sv[1]]);
      const pc=(a,b)=>a+b?Math.round(a/(a+b)*1000)/10:null;rows.push([T("Räddningsprocent","Torjuntaprosentti"),pc(sv[0],g[1]),pc(sv[1],g[0]),{f:v=>String(v).replace(".",",")+" %"}])}
    if(pim)rows.push([T("Utvisningsminuter","Jäähyminuutit"),pim[0],pim[1],{low:true}]);
    if(pp)rows.push([T("Mål i powerplay","Ylivoimamaalit"),pp[0],pp[1]]);
    const ppt=ppTimeTotal(ps);if(ppt)rows.push(ppt);
    if(rows.length)html+=`<div class="card"><h2>${T("Matchen i siffror","Ottelu numeroina")}</h2>${cmpHead(sh.h,sh.a)}${cmpRows(rows)}</div>`;
  }
  const tr=sd=>` class="${sd}${(sd==="h")===sh.home?" own":""}"`;
  if(ps.g&&ps.g.length>1&&!(sh.box&&ps.n<2)){
    const n=Math.min(ps.n||ps.g.length-1,ps.g.length-1),idx=[...Array(n).keys(),ps.g.length-1];
    const cols=idx.map((i,k)=>k===idx.length-1?"Tot":i<3?String(i+1):i===3?T("FL","JA"):T("SL","VL"));
    const G=i=>pair(ps.g[i]),SV=i=>pair((ps.sv||[])[i]);
    const shots=i=>{const g=G(i),v=SV(i);return g&&v?[v[1]+g[0],v[0]+g[1]]:null};
    const row=(label,ok,f)=>ok?`<tr class="ps"><td colspan="${cols.length+1}">${label}</td></tr>`+["h","a"].map((sd,j)=>`<tr${tr(sd)}><td>${logo(sd==="h"?sh.h:sh.a,"s")}${esc(sd==="h"?sh.h:sh.a)}</td>${idx.map(i=>{const v=f(i);return `<td>${v?v[j]:"–"}</td>`}).join("")}</tr>`).join(""):"";
    const has=a=>(a||[]).slice(0,n).some(pair);
    html+=`<div class="card"><h2>${T("Perioder","Erät")}</h2><table class="pt"><thead><tr><th></th>${cols.map(c=>`<th>${c}</th>`).join("")}</tr></thead><tbody>
      ${row(T("Mål","Maalit"),1,G)}${row(T("Skott på mål","Laukaukset maalia kohti"),has(ps.sv),shots)}${row(T("Räddningar","Torjunnat"),has(ps.sv),SV)}${row(T("Utvisningsminuter","Jäähyminuutit"),has(ps.pim),i=>pair(ps.pim[i]))}${row(T("Mål i powerplay","Ylivoimamaalit"),(ps.pp||[]).length,i=>pair(ps.pp[i]))}${row(infoLbl("ppt","match",T("Tid i powerplay","Ylivoima-aika")),S.adv&&ppTimeTotal(ps),i=>{const v=ppSecs((ps.ppm||[])[i]);return v&&v.map(fmtMS)})}</tbody></table></div>`;
  }
  if(sh.gk&&sh.gk.length)html+=`<div class="card"><h2>${T("Målvakter","Maalivahdit")}</h2><table class="pt"><thead><tr><th></th><th>${T("Rädd","Torj")}</th><th>${T("Insl","PM")}</th><th>%</th><th>Min</th></tr></thead><tbody>${sh.gk.map(q=>`<tr${tr(q.s)}><td>${logo(q.s==="h"?sh.h:sh.a,"s")}#${q.nr} ${esc(q.n)}${q.w?` <b class="win">${T("vinst","voitto")}</b>`:""}</td><td>${q.sv==null?"–":q.sv}</td><td>${q.ga}</td><td>${gkPct(q)}</td><td>${gkMin(q)}</td></tr>`).join("")}</tbody></table></div>`;
  if(sh.box)html+=`<p class="note">${T("I U11–U12 räknas en vanlig utvisning som 1 minut. Ofta byts spelaren bara ut, så därför visas inga siffror för powerplay. Lagstraff ingår inte i lagets utvisningsminuter.","U11–U12-otteluissa tavallinen jäähy on 1 minuutti. Usein pelaaja vain vaihdetaan, joten ylivoimalukuja ei näytetä. Joukkuerangaistukset eivät sisälly joukkueen jäähyminuutteihin.")}</p>`;
  if(sh.refs&&sh.refs.length)html+=`<div class="card"><h2>${T("Domare","Tuomarit")}</h2><table class="pt"><tbody>${sh.refs.map(r=>`<tr><td>${esc(r[1])}</td><td class="mu" style="text-align:right">${esc(refRole(r[0]))}</td></tr>`).join("")}</tbody></table></div>`;
  return (html||`<div class="card empty">${T("Ingen statistik i protokollet.","Pöytäkirjassa ei ole tilastoja.")}</div>`)+h2hCard(m.opp,m.id);
}
function sheetLineup(m){
  const s=cur(),st=computeStats([m]).filter(r=>m.players.includes(r.p.id));
  /* Utespelare = alla i uppställningen som inte var målvakt i just den här matchen */
  const sk=st.filter(r=>roleIn(m,r.p)!=="MV").sort((x,y)=>y.pts-x.pts||y.g-x.g||nrCmp(x.p,y.p));
  const cols=[["g",T("Mål","M")],["a",T("Ass","S")],["pts","P"],["u",T("Utv","RM")]];if(s.pm)cols.push(["pm","+/-"]);
  const tmpl="30px minmax(0,1fr) "+cols.map(()=>"36px").join(" ");
  const head=`<div class="row head"><div>Nr</div><div class="nm nmh">${T("Utespelare","Kenttäpelaajat")}</div>${cols.map(c=>`<div>${c[1]}</div>`).join("")}</div>`;
  const body=sk.map(r=>`<div class="row"><div class="mu">${esc(r.p.nr)}</div><div class="nm"><span>${esc(r.p.name)}</span></div>${cols.map(([c])=>`<div class="${r[c]?"":"mu"}">${c==="pm"?fmtPM(r.pm):(r[c]||"-")}</div>`).join("")}</div>`).join("");
  const gtmpl="30px minmax(0,1fr) 40px 36px 46px 36px";
  const ghead=`<div class="row head"><div>Nr</div><div class="nm nmh">${T("Målvakter","Maalivahdit")}</div><div>${T("Rädd","Torj")}</div><div>${T("Insl","PM")}</div><div>%</div><div>Min</div></div>`;
  const gx=id=>{const r=st.find(x=>x.p.id===id);return r?[r.gpts?r.gg+"+"+r.gas+" p":"",r.gu?r.gu+" "+T("utv.min","jäähymin"):""].filter(Boolean).join(" · "):""};
  const gbody=(m.gk||[]).map(q=>{const p=pById(q.pid),x=gx(q.pid);return `<div class="row"><div class="mu">${esc(p?p.nr:"")}</div><div class="nm"><span>${esc(p?p.name:"")}${x?` <small class="mu">${esc(x)}</small>`:""}</span></div><div>${q.sv==null?"–":q.sv}</div><div>${q.ga}</div><div class="hl">${gkPct(q)}</div><div class="mu">${gkMin(q)}</div></div>`}).join("");
  return `<div class="table solo" style="--cols:${tmpl}">${head}${body||`<div class="empty">${T("Ingen uppställning i protokollet.","Pöytäkirjassa ei ole kokoonpanoa.")}</div>`}</div>`
    +(gbody?`<div class="table solo" style="--cols:${gtmpl};margin-top:12px">${ghead}${gbody}</div>`:"");
}
function viewMatch(m){
  const s=cur(),lk=locked(m),full=lk&&m.sheet&&Array.isArray(m.sheet.ev);
  const gid=m.gid||m.xgid,tpl=gid&&s.tp?`<a href="${TP_SITE}game?season=${esc(s.tp.season)}&gameid=${esc(gid)}&lang=fi" target="_blank" rel="noopener">${T("Matchen i tulospalvelu ↗","Ottelu tulospalvelussa ↗")}</a>`:"";
  const f=S.mfrom,fp=f&&f.pid&&pById(f.pid);
  const back=`<button class="link" data-a="m-back">${ic("back")}${fp?esc(fp.name):f&&f.tab==="lista"?T("Statistik","Tilastot"):T("Alla matcher","Kaikki ottelut")}</button>`;
  const foot=lk?`<button class="btn" data-a="m-detach">${S.confirm==="d:"+m.id?T("Säker? Matchen blir manuell och uppdateras inte mer","Varma? Ottelusta tulee käsin muokattava, eikä se enää päivity"):T("Koppla loss matchen","Irrota ottelu")}</button>`:"";
  const del=m.gid?`<button class="btn danger" data-a="m-del">${S.confirm==="m:"+m.id?T("Säker? Den hämtas inte igen","Varma? Sitä ei haeta uudelleen"):T("Ta bort och hämta aldrig igen","Poista, älä hae uudelleen")}</button>`
    :`<button class="btn danger" data-a="m-del">${S.confirm==="m:"+m.id?T("Säker? Allt i matchen tas bort","Varma? Kaikki ottelun tiedot poistetaan"):T("Ta bort matchen","Poista ottelu")}</button>`;
  /* Sällan använda åtgärder ligger under en egen rubrik (öppen medan en bekräftelse väntar) */
  const open=S.confirm==="d:"+m.id||S.confirm==="m:"+m.id;
  const footer=`<details class="more"${open?" open":""}><summary>${T("Hantera matchen","Ottelun hallinta")}</summary><div class="acts2">${lk?`<p class="note" style="margin:0">${T("Koppla loss: matchen kan ändras fritt men uppdateras inte längre från tulospalvelu.","Irrota: ottelua voi muokata vapaasti, mutta se ei enää päivity tulospalvelusta.")}</p>`:""}${foot}${del}</div></details>`;
  if(full){
    const noEv=m.sheet.box&&!m.sheet.ev.length,tab=["ev","st","lu"].includes(S.mtab)&&!(noEv&&S.mtab==="ev")?S.mtab:noEv?"lu":"ev";
    const tabs=`<div class="seg mtabs" style="grid-template-columns:repeat(${noEv?2:3},1fr)">${[["ev",T("Händelser","Tapahtumat")],["st",T("Statistik","Tilastot")],["lu",T("Laget","Joukkue")]].filter(([k])=>k!=="ev"||!noEv).map(([k,t])=>`<button data-a="mtab" data-v="${k}" aria-pressed="${tab===k}">${t}</button>`).join("")}</div>`;
    ltvCheck(m);sheetNames(m);
    if(S.shot)return matchHeader(m,"")+(tab==="ev"?sheetTimeline(m):tab==="st"?sheetStats(m):sheetLineup(m));
    const body=tab==="ev"?evFilters(m)+sheetTimeline(m):tab==="st"?sheetStats(m):sheetLineup(m);
    const tv=m.ltv&&m.ltv.id,clips=tv&&tab==="ev"&&(m.sheet.ev||[]).some(e=>ltvSec(m,e)!=null);
    const tvNote=clips?`<p class="note">${T("▶ öppnar videon på Leijonat TV strax före händelsen. Kräver inloggning och prenumeration.","▶ avaa videon Leijonat TV:ssä hetkeä ennen tapahtumaa. Vaatii kirjautumisen ja tilauksen.")}</p>`:"";
    const tvLink=tv?`<a href="${esc(ltvUrl(m))}"${ltvTarget(ltvUrl(m))}>${T("Se på Leijonat TV ↗","Katso Leijonat TV:ssä ↗")}</a>`:"";
    const pmHint=s.pm&&tab==="ev"&&!s.goals.concat(s.ga).some(x=>x.mid===m.id&&x.ice.length)?`<p class="note info1">${T("Tryck på På isen vid ett mål för att fylla i +/-.","Täytä +/- painamalla maalin kohdalla Jäällä.")}</p>`:"";
    return back+matchHeader(m,[tvLink,tpl].filter(Boolean).join(""))+tabs+(S.ev?editor(m):"")+pmHint+body+(noEv?`<p class="note">${T("Vi vet vem som gjort mål och assist, men inte när målen gjordes.","Maalintekijät ja syöttäjät ovat tiedossa, mutta maalien ajat eivät.")}</p>`:"")+tvNote+footer;
  }
  let gf=0,gaa=0;
  const evs=evOf(m).map(e=>{
    if(e.t==="g")gf++;else if(e.t==="ga")gaa++;
    const rs=e.t==="u"?"":`<span class="rs">${gf}–${gaa}</span>`;
    const ice=e.t!=="u"&&e.x.ice.length?`<small>${T("På isen","Jäällä")}: ${esc(nrs(e.x.ice))}</small>`:"";
    let txt;
    if(e.x.so)txt=`<span class="tag ${e.t==="ga"?"ga":""}">${T("STRAFFLÄGGNING","VOITTOLAUKAUS")}</span>${rs}<b style="display:block">${e.t==="g"?esc(plabel(e.x.scorer)):T("Insläppt","Päästetty")}</b>`;
    else if(e.t==="g")txt=`<span class="tag">${T("MÅL","MAALI")}</span>${rs}<b style="display:block">${esc(plabel(e.x.scorer))}</b>${(e.x.a1||e.x.a2)?`<small>${T("Assist","Syöttö")}: ${[e.x.a1,e.x.a2].filter(Boolean).map(x=>esc(plabel(x))).join(", ")}</small>`:""}${ice}`;
    else if(e.t==="ga")txt=`<span class="tag ga">${T("INSLÄPPT","PÄÄSTETTY")}</span>${rs}<b style="display:block">${T("Insläppt mål","Päästetty maali")}</b>${ice}`;
    else txt=`<span class="tag u">${T("UTV","JÄÄHY")}</span><b style="display:block">${esc(plabel(e.x.pid))}</b><small>${esc(e.x.min)} min</small>`;
    const key=e.t+":"+e.x.id;
    const btns=lk?(s.pm&&e.t!=="u"&&!e.x.so?`<button class="btn small" data-a="ev-ice-edit" data-t="${e.t}" data-id="${esc(e.x.id)}">${T("På isen","Jäällä")}</button>`:"")
      :`<button class="btn small" data-a="ev-edit" data-t="${e.t}" data-id="${esc(e.x.id)}">${T("Ändra","Muokkaa")}</button><button class="btn small danger" data-a="del" data-t="${e.t}" data-id="${esc(e.x.id)}">${S.confirm===key?T("Säker?","Varma?"):T("Ta bort","Poista")}</button>`;
    return `<div class="ev"><div style="min-width:0">${txt}</div><div class="evb">${btns}</div></div>`;
  }).join("");
  const acts=`<div class="acts"><button class="goal" data-a="ev-new" data-t="g">${T("+ Mål","+ Maali")}</button><button data-a="ev-new" data-t="ga">${T("+ Insläppt","+ Päästetty")}</button><button data-a="ev-new" data-t="u">${T("+ Utvisning","+ Jäähy")}</button></div>`;
  const info=lk?T("Protokollet visas efter nästa hämtning.","Pöytäkirja näkyy seuraavan haun jälkeen.")
    :m.nostats?(boxOwn(s,m)?T("Spelare och mål i den här matchen har ni fyllt i själva.","Olette täyttäneet tämän ottelun pelaajat ja maalit itse."):T("Spelarnas statistik saknas eller stämmer inte med slutresultatet, så den används inte. Spelare, mål och utvisningar kan ni fylla i själva.","Pelaajatilastot puuttuvat tai eivät täsmää lopputuloksen kanssa, joten niitä ei käytetä. Pelaajat, maalit ja jäähyt voitte täyttää itse."))
    :m.small&&smallOwn(s,m)?T("Smålagsspel. Resultat, spelare och mål har ni fyllt i själva.","Pienpeli. Olette täyttäneet tuloksen, pelaajat ja maalit itse.")
    :m.small?T("Smålagsspel (t.ex. 3 mot 3). Tulospalvelu har inga målskyttar för matchen. Fyll i resultat, spelare och mål själva, så räknas den i statistiken. Spelades matchen inte kan ni ta bort den under Hantera matchen.","Pienpeli (esim. 3 vastaan 3). Tulospalvelussa ei ole ottelun maalintekijöitä. Kun täytätte tuloksen, pelaajat ja maalit itse, ottelu lasketaan tilastoihin. Jos ottelua ei pelattu, voitte poistaa sen kohdassa Ottelun hallinta.")
    :m.nores?T("Förbundet publicerar inga resultat eller protokoll för serien. Resultat, spelare och mål fyller ni i själva.","Liitto ei julkaise sarjan tuloksia eikä pöytäkirjoja. Tuloksen, pelaajat ja maalit täytätte itse.")
    :m.xgid?T("Bortkopplad från tulospalvelu och uppdateras inte längre.","Irrotettu tulospalvelusta, ei enää päivity."):"";
  /* Sändningen på Leijonat TV finns ibland även när statistiken saknas */
  if(!S.shot)ltvCheck(m);
  const tv=m.gid&&m.ltv&&m.ltv.id?`<a href="${esc(ltvUrl(m))}"${ltvTarget(ltvUrl(m))}>${T("Se på Leijonat TV ↗","Katso Leijonat TV:ssä ↗")}</a>`:"";
  return back+matchHeader(m,tv+tpl)+`<div class="card">
    <p style="margin:0"><b>${m.players.length} ${T("spelare","pelaajaa")}</b>${m.players.length?`<span class="mu">: ${esc(nrs(m.players))}</span>`:""}</p>
    ${info?`<p class="note">${info}</p>`:""}
    ${lk?"":`<button class="btn small" data-a="mf-edit" style="margin-top:10px">${Array.isArray(m.ores)?T("Ändra spelare","Muokkaa pelaajia"):T("Ändra resultat och spelare","Muokkaa tulosta ja pelaajia")}</button>`}
    ${m.nostats&&boxOwn(s,m)?`<button class="btn small" data-a="m-box" style="margin-top:10px">${S.confirm==="b:"+m.id?T("Säker? Det ni fyllt i ersätts","Varma? Täyttämänne tiedot korvataan"):T("Hämta statistiken från tulospalvelu","Hae tilastot tulospalvelusta")}</button>`:""}</div>
  ${lk?(S.ev?editor(m):""):(S.ev?editor(m):acts)}
  ${evs?`<h3 class="sec">${T("Händelser","Tapahtumat")}</h3>${evs}`:`<div class="card empty">${T("Inga mål eller utvisningar inlagda.","Ei kirjattuja maaleja tai jäähyjä.")}</div>`}${footer}`;
}
function prevIce(m){
  const e=S.ev,s=cur();
  const list=[...s.goals,...s.ga].filter(x=>x.mid===m.id&&x.id!==e.id&&x.ice&&x.ice.length).sort((a,b)=>(b.ts||0)-(a.ts||0));
  return list[0]?list[0].ice:null;
}
function iceBlock(m,part,sign,lockedIds){
  const e=S.ev,sel=uniq([...lockedIds,...e.ice]),prev=prevIce(m);
  return `<h3 class="sec">${T("På isen","Jäällä")} (${sign}1) <span class="count">${sel.length} ${T("valda","valittu")}</span></h3>
   ${sign==="+"?`<p class="note" style="margin:0 0 8px">${T("Målskytt och assist räknas med automatiskt.","Maalintekijä ja syöttäjät lasketaan mukaan automaattisesti.")}</p>`:""}
   <div class="rowbtns">${prev?`<button class="btn small" data-a="ice-prev">${T("Samma som förra","Sama kuin edellinen")}</button>`:""}<button class="btn small" data-a="ice-none">${T("Rensa","Tyhjennä")}</button></div>
   <div class="grid">${part.map(p=>chip(p,{sel:sel.includes(p.id),lock:lockedIds.includes(p.id),act:"ev-ice"})).join("")}</div>`;
}
function editor(m){
  const e=S.ev,s=cur(),part=m.players.map(pById).filter(Boolean).sort(nrCmp);
  const cancel=`<button class="btn" data-a="ev-cancel">${T("Avbryt","Peruuta")}</button>`;
  if(!part.length)return `<div class="card"><p>${T("Välj först vilka spelare som var med i matchen.","Valitse ensin, ketkä pelasivat ottelussa.")}</p><p style="display:flex;gap:8px">${locked(m)?"":`<button class="btn primary" data-a="mf-edit">${T("Välj spelare","Valitse pelaajat")}</button>`}${cancel}</p></div>`;
  let inner,ok,title;
  if(e.iceOnly){
    inner=iceBlock(m,part,e.t==="g"?"+":"−",e.t==="g"?e.pick.filter(Boolean):[]);ok=true;title=e.t==="g"?T("Vårt mål · vem var på isen?","Oma maali · ketkä olivat jäällä?"):T("Insläppt mål · vem var på isen?","Päästetty maali · ketkä olivat jäällä?");
  }else if(e.t==="g"){
    const names=[T("Målskytt","Maalintekijä"),T("Assist 1","Syöttö 1"),T("Assist 2","Syöttö 2")];
    const slots=names.map((n,i)=>{const id=e.pick[i];return `<div class="slot ${e.slot===i?"active":""}" data-a="slot" data-i="${i}"><div><small>${n}${i?" ("+T("valfri","valinnainen")+")":""}</small><b>${id?esc(plabel(id)):T("Tryck på ett nummer nedan","Napauta numeroa alla")}</b></div>${id?`<button class="x" data-a="clear" data-i="${i}" aria-label="${T("Rensa","Tyhjennä")} ${n}">×</button>`:""}</div>`}).join("");
    inner=`<div class="slots">${slots}</div><div class="grid">${part.map(p=>chip(p,{sel:e.pick.includes(p.id),act:"ev-pick"})).join("")}</div>
      ${m.small?"":`<h3 class="sec">${T("Läge","Maali tehtiin")}</h3><div class="rowbtns">${[["",T("Jämnt","tasakentällisin")],["pp",T("Powerplay","ylivoimalla")],["sh",T("Boxplay","alivoimalla")]].map(([v,t])=>`<button class="btn small ${(e.sit||"")===v?"primary":""}" data-a="ev-sit" data-v="${v}" aria-pressed="${(e.sit||"")===v}">${t}</button>`).join("")}</div>`}${s.pm?iceBlock(m,part,"+",e.pick.filter(Boolean)):""}`;
    ok=!!e.pick[0];title=T("Mål","Maali");
  }else if(e.t==="ga"){
    inner=s.pm?iceBlock(m,part,"−",[]):`<p class="note" style="margin:0">${T("Räknas in i matchresultatet. Slå på +/- under Matcher om ni vill registrera vilka som var på isen.","Lasketaan ottelun tulokseen. Ota +/- käyttöön kohdassa Ottelut, jos haluatte kirjata ketkä olivat jäällä.")}</p>`;
    ok=true;title=T("Insläppt mål","Päästetty maali");
  }else{
    inner=`<div class="grid">${part.map(p=>chip(p,{sel:e.pid===p.id,act:"ev-pid"})).join("")}</div>
      <div class="mins">${(m.small?[1,2,5,10,20]:[2,4,5,10,20]).map(v=>`<button class="chip ${Number(e.min)===v?"sel":""}" data-a="min" data-v="${v}" aria-pressed="${Number(e.min)===v}"><b>${v}</b></button>`).join("")}
      <label style="display:flex;align-items:center;gap:6px;color:var(--muted);font-size:14px">${T("annat","muu")} <input class="in" id="ev-min" type="number" inputmode="numeric" min="1" max="60" value="${esc(e.min)}" style="width:76px"></label>min</div>`;
    ok=!!e.pid&&Number(e.min)>0;title=T("Utvisning","Jäähy");
  }
  return `<div class="card editor"><h2>${e.id&&!e.iceOnly?T("Ändra: ","Muokkaa: ")+title.toLowerCase():title}</h2>${inner}
   <div class="savebar" style="display:grid;grid-template-columns:2fr 1fr;gap:8px"><button class="btn primary" data-a="ev-save" ${ok?"":"disabled"}>${T("Spara","Tallenna")}</button>${cancel}</div></div>`;
}
function viewPlayers(){
  const s=cur();if(!s)return emptyState();
  const linked=!!s.tp,stats=new Map(computeStats().map(r=>[r.p.id,r]));
  const add=`<details class="card"${op("padd",!linked)}><summary>${T("Lägg till spelare","Lisää pelaaja")}</summary><div class="fields">
    <label>${T("Nummer","Numero")}<input class="in" id="n-nr" type="number" inputmode="numeric" min="0" max="99"></label>
    <label>${T("Position","Pelipaikka")}<select class="in" id="n-pos"><option value="UP">${T("Utespelare","Kenttäpelaaja")}</option><option value="MV">${T("Målvakt","Maalivahti")}</option></select></label>
    <label class="wide">${T("Namn","Nimi")}<input class="in" id="n-name" type="text" autocomplete="off" placeholder="${T("Förnamn Efternamn","Etunimi Sukunimi")}"></label></div>
    ${linked?`<p class="note">${T("Truppen hämtas från tulospalvelu. Lägg bara till spelare som saknas där.","Joukkue haetaan tulospalvelusta. Lisää vain pelaajat, jotka puuttuvat sieltä.")}</p>`:""}
    <p style="margin:12px 0 0"><button class="btn primary wide" data-a="padd">${T("Lägg till","Lisää")}</button></p></details>`;
  const row=p=>{
    if(S.edit===p.id)return `<div class="li" style="display:block"><div class="fields">${p.tpid?"":`<label>Nr<input class="in" id="e-nr" type="number" inputmode="numeric" value="${esc(p.nr)}"></label>`}
      <label>${T("Position","Pelipaikka")}<select class="in" id="e-pos"><option value="UP" ${p.pos!=="MV"?"selected":""}>${T("Utespelare","Kenttäpelaaja")}</option><option value="MV" ${p.pos==="MV"?"selected":""}>${T("Målvakt","Maalivahti")}</option></select></label>
      <label class="wide">${T("Namn","Nimi")}<input class="in" id="e-name" value="${esc(p.name)}"></label></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="btn primary small" data-a="psave" data-id="${esc(p.id)}">${T("Spara","Tallenna")}</button><button class="btn small" data-a="pcancel">${T("Avbryt","Peruuta")}</button>
      ${p.tpid?`<button class="btn small" data-a="phide" data-id="${esc(p.id)}" style="margin-left:auto">${p.hide?T("Visa i listorna","Näytä listoilla"):T("Dölj i listorna","Piilota listoilta")}</button>`
        :`<button class="btn small danger" data-a="pdel" data-id="${esc(p.id)}" style="margin-left:auto">${S.confirm==="p:"+p.id?T("Säker?","Varma?"):T("Ta bort","Poista")}</button>`}</div></div>`;
    const r=stats.get(p.id),role=r.gp&&r.gdr?T("Utespelare och målvakt","Kenttäpelaaja ja maalivahti"):p.pos==="MV"||r.gdr?T("Målvakt","Maalivahti"):"";
    const line=[`${r.tgp} ${r.tgp===1?T("match","ottelu"):T("matcher","ottelua")}${r.gdr&&r.gp?` (${r.gdr} ${T("som målvakt","maalivahtina")})`:""}`,`${r.g+r.gg}+${r.a+r.gas} p`,r.u+r.gu?`${r.u+r.gu} ${T("utv.min","jäähymin")}`:"",s.pm&&r.gp?"+/- "+fmtPM(r.pm):""].filter(Boolean).join(" · ");
    return `<div class="li${p.hide?" dim":""}"><span class="nr">${esc(p.nr)}</span><div class="lm tap" data-a="p-open" data-id="${esc(p.id)}"><b>${esc(p.name)}${role?` <span class="mu" style="font-weight:500;font-size:13px">· ${role}</span>`:""}</b><small>${line}</small></div><button class="btn small" data-a="pedit" data-id="${esc(p.id)}">${T("Ändra","Muokkaa")}</button></div>`;
  };
  const shown=players.filter(p=>!p.hide),hidden=players.filter(p=>p.hide);
  /* Lagets egna spelare först (det man väntar sig under Spelare), sedan följda spelare, sök och genombrott. */
  return `<div class="sechead"><h3>${T("Lagets spelare","Joukkueen pelaajat")}</h3><span class="count">${shown.length}</span></div>`
    +(shown.length?`<div class="list">${shown.map(row).join("")}</div>`:`<div class="card empty">${linked?T("Inga spelare ännu. Truppen hämtas med ↻ uppe till höger.","Ei pelaajia vielä. Joukkue haetaan painamalla ↻ oikealla ylhäällä."):T("Inga spelare ännu.","Ei pelaajia vielä.")}</div>`)
    +(hidden.length?`<div class="sechead"><h3>${T("Dolda i listorna","Piilotettu listoilta")}</h3><span class="count">${hidden.length}</span></div><div class="list">${hidden.map(row).join("")}</div>`:"")+add+followCard()+brkCard();
}
function seasonForm(first){
  const s=cur();
  return `<details class="card"${op("newteam",false)}><summary>${T("Lag utan tulospalvelu","Joukkue ilman tulospalvelua")}</summary>
    <p class="note" style="margin:0 0 10px">${T("Allt läggs in för hand.","Kaikki kirjataan käsin.")}</p><div class="fields">
    <label class="wide">${T("Lag","Joukkue")}<input class="in" id="ns-lag" placeholder="${T("t.ex. MIF","esim. MIF")}"></label>
    <label class="wide">${T("Serie","Sarja")}<input class="in" id="ns-serie"></label>
    <label class="wide">${T("Säsong","Kausi")}<input class="in" id="ns-sas" placeholder="2026–2027"></label></div>
    ${!first&&players.length?`<p style="margin:10px 0 0"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ns-copy" checked> ${T("Kopiera spelarna från","Kopioi pelaajat joukkueesta")} ${esc(s?s.lag:"")} ${esc(s?s.sasong:"")}</label></p>`:""}
    <p style="margin:12px 0 0"><button class="btn wide" data-a="newseason">${T("Skapa","Luo")}</button></p></details>`;
}
function importCard(){
  const im=S.imp;
  let body=`<label class="btn wide">${T("Återställ från fil…","Palauta tiedostosta…")}<input type="file" id="imp-file" accept=".csv,text/csv,text/plain,.txt" style="display:none"></label>`;
  if(im){
    body+=im.error?`<p class="warn">${esc(im.error)}</p>`:`<div style="margin-top:12px"><b>${esc(im.name)}</b><br><span class="mu">${im.counts.seasons} ${T("lag","joukkuetta")}, ${im.counts.players} ${T("spelare","pelaajaa")}, ${im.counts.matches} ${T("matcher","ottelua")}, ${im.counts.goals} ${T("mål","maalia")}, ${im.counts.pens} ${T("utvisningar","jäähyä")}.</span>
      ${im.warnings.length?`<p class="warn">${im.warnings.length} ${T("rad(er) hoppades över","riviä ohitettiin")}:<br>${im.warnings.slice(0,6).map(esc).join("<br>")}${im.warnings.length>6?"<br>…":""}</p>`:""}
      <p class="note">${T("Allt som finns i appen nu ersätts med filens innehåll.","Kaikki sovelluksen nykyiset tiedot korvataan tiedoston sisällöllä.")}</p>
      <p style="display:flex;gap:8px;margin:10px 0 0"><button class="btn primary" data-a="imp-do">${S.confirm==="imp"?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Ersätt all data","Korvaa kaikki tiedot")}</button><button class="btn" data-a="imp-cancel">${T("Avbryt","Peruuta")}</button></p></div>`;
  }
  return body;
}
function tpNewCard(){return `<div class="card"><h2>${T("Hämta från tulospalvelu","Hae tulospalvelusta")}</h2><p class="note" style="margin:0 0 10px">${T("Välj laget i tulospalvelu.leijonat.fi. Spelare och matcher hämtas automatiskt.","Valitse joukkue tulospalvelu.leijonat.fi-palvelusta. Pelaajat ja ottelut haetaan automaattisesti.")}</p><button class="btn primary wide" data-a="lk-new">${T("Välj lag i tulospalvelu","Valitse joukkue tulospalvelusta")}</button></div>`}
function emptyState(){if(S.link)return linkCard();return tpNewCard()+seasonForm(true)+`<div class="card"><h2>${T("Säkerhetskopia","Varmuuskopio")}</h2>${importCard()}</div>`}
function tpDataCard(){
  const s=cur();if(!s)return "";
  const pm=`<label class="switch"><input type="checkbox" id="pm-toggle" ${s.pm?"checked":""}> ${T("Visa och registrera +/-","Näytä ja kirjaa +/-")}</label>
    <p class="note" style="margin:4px 0 0">${s.tp?T("Hämtas automatiskt i serier som för +/-, annars fyller ni i det vid målen.","Haetaan automaattisesti sarjoissa, joissa +/- tilastoidaan, muuten täytätte sen maalien kohdalla."):T("Fylls i vid varje mål.","Täytetään jokaisen maalin kohdalla.")}</p>`;
  if(!s.tp)return `<div class="card"><h2>${esc(s.lag)}</h2>${pm}<p style="margin:14px 0 0"><button class="btn wide" data-a="lk-link">${T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</button></p></div>`;
  const skip=s.tpSkip.length;
  return `<div class="card"><h2>${esc(s.lag)} <span class="mu">· ${esc(s.serie||"")}</span></h2>${pm}
    <p class="note" style="margin:14px 0 8px">${T("Senast hämtat från tulospalvelu","Viimeksi haettu tulospalvelusta")}: ${s.tpAt?esc(new Date(s.tpAt).toLocaleString(loc(),{dateStyle:"medium",timeStyle:"short"})):T("aldrig","ei koskaan")}</p>
    <p style="display:grid;gap:8px;margin:0">
      <button class="btn" data-a="tp-full" ${S.sync?"disabled":""}>${T("Hämta om hela säsongen","Hae koko kausi uudelleen")}</button>
      ${skip?`<button class="btn" data-a="tp-unskip">${S.confirm==="unskip"?T("Säker? De hämtas vid nästa hämtning","Varma? Ne haetaan seuraavalla haulla"):T("Hämta bortvalda matcher igen","Hae pois valitut ottelut uudelleen")+" ("+skip+")"}</button>`:""}
      <button class="btn" data-a="lk-link">${T("Byt lag eller serie","Vaihda joukkue tai sarja")}</button>
      <button class="btn danger" data-a="tp-unlink">${S.confirm==="tpunlink"?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Koppla bort från tulospalvelu","Poista yhteys tulospalveluun")}</button></p></div>`;
}
function viewData(){
  if(S.link)return linkCard();
  const when=D.last?new Date(D.last).toLocaleString(loc(),{dateStyle:"medium",timeStyle:"short"}):T("aldrig","ei koskaan");
  const adv=`<div class="card"><h2>${T("Avancerad analys","Edistynyt analytiikka")}</h2><label class="switch"><input type="checkbox" id="adv-toggle" ${S.adv?"checked":""}> ${T("Visa avancerad analys","Näytä edistynyt analytiikka")}</label>
    <p class="note" style="margin:4px 0 0">${T("Fler siffror under Statistik → Laget, på spelarsidan och i matchrapporten: powerplay i tid, utvisningar per typ, matchsituationer, kombinationer, position, jämförelse med jämnåriga och genombrott. Gäller bara den här telefonen eller datorn.","Lisää lukuja kohdassa Tilastot → Joukkue, pelaajasivulla ja otteluraportissa: yli- ja alivoima ajassa, jäähyt tyypeittäin, pelitilanteet, yhdistelmät, pelipaikka, vertailu ikätovereihin ja läpimurrot. Koskee vain tätä puhelinta tai tietokonetta.")} <button class="link" data-a="info" data-k="all">${T("Vad betyder siffrorna?","Mitä luvut tarkoittavat?")}</button></p></div>`;
  return `${tpDataCard()}${adv}<div class="card"><h2>${T("Säkerhetskopia","Varmuuskopio")}</h2>
    <p style="margin:0 0 4px">${T("Senast sparad","Viimeksi tallennettu")}: <b>${esc(when)}</b>${unsaved()?` · <span class="warn" style="font-size:inherit">${D.changes} ${T("osparade ändringar","tallentamatonta muutosta")}</span>`:""}</p>
    <p class="note" style="margin:0 0 10px">${T("Det som hämtas från tulospalvelu kan alltid hämtas igen. Filen behövs för det ni lagt in själva.","Tulospalvelusta haetut tiedot voi aina hakea uudelleen. Tiedostoa tarvitaan itse kirjaamiinne tietoihin.")}</p>
    ${storageOK?"":`<p class="warn">${T("Den här webbläsaren kan inte spara data mellan besök. Spara en fil efter varje matchdag.","Tämä selain ei voi tallentaa tietoja käyntien välillä. Tallenna tiedosto jokaisen pelipäivän jälkeen.")}</p>`}
    <p style="display:grid;gap:8px;margin:0"><button class="btn primary" data-a="exp-share">${T("Dela fil (WhatsApp m.m.)","Jaa tiedosto (WhatsApp ym.)")}</button><button class="btn" data-a="exp-dl">${T("Spara som fil","Tallenna tiedostona")}</button>${importCard()}</p></div>
    ${S.csvText?`<div class="card"><h2>${T("Filens innehåll","Tiedoston sisältö")}</h2><p class="note" style="margin:0 0 8px">${T("Filen kunde inte sparas direkt. Kopiera texten och spara den som .csv.","Tiedostoa ei voitu tallentaa suoraan. Kopioi teksti ja tallenna se .csv-tiedostona.")}</p><textarea class="in" rows="8" readonly>${esc(S.csvText)}</textarea></div>`:""}
    ${installCard()}${privacyCard()}`;
}
/* Vad som sparas och var, i klartext */
function privacyCard(){
  return `<details class="card"${op("priv")}><summary>${T("Så hanteras uppgifterna","Näin tietoja käsitellään")}</summary>
    <p class="note">${T("Appen visar det som förbundet publicerar i tulospalvelu, och tider till klipp från Leijonat TV.","Sovellus näyttää liiton tulospalvelussa julkaisemia tietoja ja Leijonat TV:n videoiden ajankohtia.")}</p>
    <p class="note">${T("För att matcher ska öppnas snabbt har appen en egen matchdatabas. Där finns spelarnas ID-nummer i tulospalvelu, tröjnummer, födelseår och födelsekvartal, och siffror, men inga namn. Namnen hämtas från tulospalvelu när de behövs. De ligger kvar högst 30 dagar i appens mellanlagring.","Jotta ottelut avautuvat nopeasti, sovelluksella on oma ottelutietokanta. Siinä on pelaajien tulospalvelun tunnusnumerot, pelinumerot, syntymävuodet ja syntymäneljännekset sekä tilastot, mutta ei nimiä. Nimet haetaan tulospalvelusta silloin, kun niitä tarvitaan. Ne säilyvät sovelluksen välimuistissa enintään 30 päivää.")}</p>
    <p class="note">${T("Det ni själva fyller i, och de spelare ni följer, sparas bara i den här telefonen eller datorn. Där sparas också de matcher och spelarlistor som appen hämtat, så att de öppnas direkt nästa gång.","Itse täyttämänne tiedot ja seuraamanne pelaajat tallentuvat vain tähän puhelimeen tai tietokoneeseen. Myös haetut ottelut ja pelaajalistat tallentuvat siihen, jotta ne avautuvat heti seuraavalla kerralla.")}</p>
    <p class="note">${T("Ska en spelare inte finnas i matchdatabasen? Säg till den som du fått appen av, så tas spelaren bort därifrån. Uppgifterna i tulospalvelu ändras av förbundet.","Eikö pelaajan tietojen pitäisi olla ottelutietokannassa? Kerro siitä sille, jolta sait sovelluksen, niin pelaaja poistetaan sieltä. Tulospalvelun tietoja muuttaa liitto.")}</p></details>`;
}
function sheetHtml(){
  const s=cur();
  return `<div class="scrim" data-a="closesheet"><div class="sheet" data-a="stay"><h2 class="st">${T("Lag och säsong","Joukkue ja kausi")}</h2>
   <div class="sl">${D.seasons.map(x=>`<button data-a="season" data-id="${esc(x.id)}" aria-pressed="${x.id===sid}">${logo(ownName(x))}<span><b>${esc(x.lag)}</b> · ${esc(x.sasong||"")}<small>${esc(x.serie||"")}</small></span>${x.id===sid?`<span class="ok">✓</span>`:""}</button>`).join("")}</div>
   <p style="margin:0 0 10px"><button class="btn primary wide" data-a="lk-new">${ic("plus")}${T("Lägg till lag från tulospalvelu","Lisää joukkue tulospalvelusta")}</button></p>
   ${seasonForm(false)}
   ${s?`<details class="card"${op("editteam",S.confirm==="s:"+s.id)}><summary>${T("Ändra","Muokkaa")} ${esc(s.lag)}</summary><div class="fields"><label class="wide">${T("Lag","Joukkue")}<input class="in" id="es-lag" value="${esc(s.lag)}"></label><label class="wide">${T("Serie","Sarja")}<input class="in" id="es-serie" value="${esc(s.serie||"")}"></label><label class="wide">${T("Säsong","Kausi")}<input class="in" id="es-sas" value="${esc(s.sasong||"")}"></label></div><p style="margin:12px 0 0;display:flex;gap:8px"><button class="btn primary" data-a="esave">${T("Spara","Tallenna")}</button><button class="btn danger" data-a="sdel">${S.confirm==="s:"+s.id?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Ta bort laget","Poista joukkue")}</button></p></details>`:""}
   <p style="margin:12px 0 0"><button class="btn wide" data-a="closesheet">${T("Stäng","Sulje")}</button></p></div></div>`;
}
function header(){
  const s=cur();let pill="";
  if(!storageOK)pill=`<button class="pill" data-a="tab" data-v="data">${T("Sparas inte","Ei tallennu")}</button>`;
  else if(unsaved())pill=`<button class="pill" data-a="tab" data-v="data" title="${T("Egna ändringar som inte sparats i en säkerhetskopia","Omia muutoksia, joita ei ole varmuuskopioitu")}">${D.changes} ${T("osparade","tallentamatta")}</button>`;
  const lang=`<div class="lang" role="group" aria-label="Språk / Kieli">${["sv","fi"].map(l=>`<button data-a="lang" data-v="${l}" aria-pressed="${LANG===l}">${l.toUpperCase()}</button>`).join("")}</div>`;
  const syncBtn=s&&s.tp?`<button class="iconbtn${S.sync?" spin":""}" data-a="tp-sync" ${S.sync?"disabled":""} title="${S.sync?esc(S.sync.msg):T("Hämta matcher","Hae ottelut")}" aria-label="${T("Hämta matcher","Hae ottelut")}">${ic("sync")}</button>`:"";
  const who=s?`${s.tp?logo(s.tp.abbr||s.lag):logo(s.lag)}<span>${esc(s.lag)}<small>${esc([s.serie,s.sasong].filter(Boolean).join(" · "))}</small></span><b class="car">▾</b>`:`<span>${T("Välj lag","Valitse joukkue")}</span><b class="car">▾</b>`;
  const upd=S.upd?`<button class="updbar" data-a="reload">${ic("sync")}${T("Ny version av appen finns · Uppdatera","Sovelluksesta on uusi versio · Päivitä")}</button>`:"";
  return upd+`<div class="top"><button class="seasonbtn" data-a="sheet" aria-label="${T("Byt lag eller säsong","Vaihda joukkue tai kausi")}">${who}</button><div class="topr">${pill}${syncBtn}${lang}</div></div>`;
}
function nav(){
  const TB=[["lista",T("Statistik","Tilastot"),"stats"],["matcher",T("Matcher","Ottelut"),"games"],["spel",T("Spelare","Pelaajat"),"people"],["data",T("Inställningar","Asetukset"),"gear"]];
  return `<nav class="nav"><div class="navin">${TB.map(([v,t,i])=>`<button data-a="tab" data-v="${v}" ${S.tab===v?'aria-current="page"':""}>${ic(i)}${t}</button>`).join("")}</div></nav>`;
}
function render(force){
  const act=document.activeElement;
  if(!force&&act&&/^(INPUT|SELECT|TEXTAREA)$/.test(act.tagName)&&$("#app").contains(act)){S.pending=true;return}
  S.pending=false;
  document.documentElement.lang=LANG;document.title=T("Lagets poängliga","Joukkueen pistepörssi");
  const y=window.scrollY;
  let body;
  if(!cur())body=emptyState();
  else if(S.fp&&(S.tab==="lista"||S.tab==="spel")&&scoutInfo(S.fp))body=viewScout(scoutInfo(S.fp));
  else if(S.pid&&(S.tab==="lista"||S.tab==="spel")&&pById(S.pid))body=viewPlayer(pById(S.pid));
  else if(S.tab==="lista")body=viewLista();else if(S.tab==="matcher")body=viewMatches();else if(S.tab==="data")body=viewData();else body=viewPlayers();
  const shot=S.shot&&S.tab==="lista";
  document.body.classList.toggle("shot",shot);
  $("#app").innerHTML=(shot?"":header())+body+(shot?"":nav())+(S.sheet&&!shot?sheetHtml():"")+(S.img&&!shot?imgSheet():"")+(S.info&&!shot?infoSheet():"")+(S.exclOpen&&!shot&&cur()?exclSheet():"")+(S.toast&&!shot?`<div class="toast" role="status"><span>${esc(S.toast.text)}</span>${S.toast.undo?`<button data-a="undo">${T("Ångra","Kumoa")}</button>`:""}</div>`:"");
  window.scrollTo(0,y);
}
function toast(text,undo){S.toast={text,undo:undo||null};clearTimeout(toastTimer);toastTimer=setTimeout(()=>{S.toast=null;render();
  /* render() hoppas över medan ett fält är aktivt: ta bort rutan ändå, den täcker annars Spara-knappen */
  const el=$(".toast");if(el)el.remove()},7000)}
function confirmTwice(key){
  if(S.confirm===key){S.confirm=null;return true}
  S.confirm=key;setTimeout(()=>{if(S.confirm===key){S.confirm=null;render()}},3500);render(true);return false;
}
const val=id=>{const el=document.getElementById(id);return el?el.value:""};
function setMid(id){S.mid=id;LS.set("mid",id)}
function switchSeason(id){LS.set("sid",id);sid=id;S.sheet=false;S.ev=null;S.mform=null;setMid(null);sync();render(true);autoSync()}
function go(fn){fn();render(true);window.scrollTo(0,0)}

