/* ---------- spelschema och kalender (.ics) ---------- */
const upcoming=()=>{const s=cur(),now=today();return (s.tpNext||[]).filter(g=>g.date>=now)};
function scheduleCard(){
  const list=upcoming();if(!list.length)return "";
  const s=cur(),rest=list.slice(1),show=S.allUp?rest:rest.slice(0,3),us=ownName(s);
  const row=(g,j)=>{const i=j+1,d=fmtDay(g.date),h=g.h||(g.home?us:g.opp),a=g.a||(g.home?g.opp:us);
    const side=(n,our,cls)=>`<div class="t ${cls}${our?" us":""}">${logo(n)}<span>${esc(n)}</span></div>`;
    return `<div class="gm up tap" data-a="up-open" data-i="${i}"><div class="gd"><b>${esc(d.d)}</b>${esc(d.w)}</div>${side(h,g.home,"h")}<div class="sc"><b class="tm">${esc(g.time||"–")}</b>${g.rink?`<small>${esc(g.rink)}</small>`:""}</div>${side(a,!g.home,"a")}<button class="cal" data-a="ics-one" data-i="${i}" title="${T("Lägg till i kalendern","Lisää kalenteriin")}" aria-label="${T("Lägg till i kalendern","Lisää kalenteriin")}">${ic("cal")}</button></div>`};
  return previewCard(list[0],true)+(rest.length?`<div class="sechead"><h3>${T("Kommande matcher","Tulevat ottelut")}</h3><button class="btn small" data-a="ics-all">${ic("cal")}${T("Hela schemat","Koko ohjelma")}</button></div>
    <div class="list">${show.map(row).join("")}${rest.length>3?`<button class="li" data-a="up-all" style="justify-content:center;color:var(--accent);font-weight:600;min-height:44px">${S.allUp?T("Visa färre","Näytä vähemmän"):T(`Visa alla ${rest.length}`,`Näytä kaikki ${rest.length}`)}</button>`:""}</div>`:"");
}
/* ---------- jämförelser, form och inbördes möten ---------- */
/* Jämförelserad i liiga-stil: hemmavärde | rubrik | bortavärde, med staplar som växer ut från mitten.
   o.low = lägre är bättre, o.f = formatering, o.bar=false = ingen stapel, o.html = värdena är färdig html. */
function cmpRows(rows){
  return `<div class="cmp">${rows.filter(Boolean).map(([label,h,a,o])=>{o=o||{};
    const hv=Number(h),av=Number(a),num=!o.html&&h!=null&&a!=null&&isFinite(hv)&&isFinite(av);
    const best=!num||hv===av?"hv av":(o.low?hv<av:hv>av)?"hv":"av",mx=num?Math.max(hv,av):0;
    const fmt=v=>o.html?v:v==null?"–":esc(o.f?o.f(v):v);
    const bar=num&&o.bar!==false&&mx>0?`<div class="cb"><span><i class="h${best.includes("hv")?"":" lo"}" style="width:${Math.round(hv/mx*100)}%"></i></span><span><i class="a${best.includes("av")?"":" lo"}" style="width:${Math.round(av/mx*100)}%"></i></span></div>`:"";
    return `<div class="ci"><div class="cr"><b class="cv${!num||best.includes("hv")?" best":""}">${fmt(h)}</b><span class="cl">${label}</span><b class="cv a${!num||best.includes("av")?" best":""}">${fmt(a)}</b></div>${bar}</div>`}).join("")}</div>`;
}
const cmpHead=(h,a,noA)=>`<div class="cmph"><span>${logo(h,"s")}${esc(h)}</span><span>${esc(a)}${noA?"":logo(a,"s")}</span></div>`;
const RES_L=()=>({W:T("V","V"),T:T("O","T"),L:T("F","H")});
/* Lagets senaste 5 resultat ur seriens alla matcher (s.tpAll), nyast sist */
function teamForm(t){
  const s=cur(),all=s.tpAll||[];
  let list=all.filter(g=>g.h===t||g.a===t).map(g=>{const home=g.h===t,f=home?g.hg:g.ag,a=home?g.ag:g.hg;return {d:g.d,vs:home?g.a:g.h,f,a,r:f>a?"W":f<a?"L":"T"}});
  /* Eget lag utan seriens matcher (manuellt lag): seriematcher med resultat ur appen */
  if(!list.length&&t===ownName(s))list=s.matches.filter(m=>mtype(m)==="serie"&&score(m)).map(m=>{const [f,a]=score(m);return {d:m.date||"",vs:m.opp,f,a,r:f>a?"W":f<a?"L":"T"}});
  return list.sort((x,y)=>String(x.d).localeCompare(String(y.d))).slice(-5);
}
const formHtml=list=>list.length?`<span class="frm">${list.map(x=>`<i class="res ${x.r}" title="${esc(x.f+"–"+x.a+" "+(x.vs||""))}">${RES_L()[x.r]}</i>`).join("")}</span>`:"–";
const tableRow=t=>{const tb=cur().tpTable;return tb&&tb.rows?tb.rows.find(r=>r.name===t)||null:null};
/* Lagets matcher mot en motståndare (alla matchtyper, med resultat) och facit V–O–F */
function meetings(opp){
  const k=String(opp||"").trim().toLowerCase();
  const ms=k?sortedMatches().filter(m=>String(m.opp||"").trim().toLowerCase()===k&&score(m)):[];
  const R={w:0,t:0,l:0,gf:0,ga:0};ms.forEach(m=>{const [f,a]=score(m);R[f>a?"w":f<a?"l":"t"]++;R.gf+=f;R.ga+=a});
  return {ms,R};
}
const recTxt=R=>T(`${R.w} ${R.w===1?"vinst":"vinster"}, ${R.t} oavgjorda, ${R.l} ${R.l===1?"förlust":"förluster"}`,`${R.w} ${R.w===1?"voitto":"voittoa"}, ${R.t} tasapeliä, ${R.l} ${R.l===1?"tappio":"tappiota"}`);
function h2hCard(opp,curId,max){
  const {ms,R}=meetings(opp),us=ownName(cur());
  const other=ms.filter(m=>m.id!==curId);
  if(!other.length)return "";
  return `<div class="card"><h2>${T("Mot "+esc(opp)+" den här säsongen",esc(fiOtt(opp,"ottelut"))+" tällä kaudella")}</h2>
    <div class="h2hsum"><span>${logo(us,"s")}<b>${esc(us)}</b></span><b class="hsc">${R.gf}<i>–</i>${R.ga}<small>${T("mål totalt","maalit yhteensä")}</small></b><span><b>${esc(opp)}</b>${logo(opp,"s")}</span></div>
    <p class="h2hrec">${esc(us)}: ${recTxt(R)}</p>
    <div class="list flat">${other.slice(0,max||5).map(gameRow).join("")}</div>${other.length>(max||5)?`<p class="note" style="margin:8px 0 0">${T(`+ ${other.length-(max||5)} tidigare möten under Matcher`,`+ ${other.length-(max||5)} aiempaa ottelua kohdassa Ottelut`)}</p>`:""}</div>`;
}
/* Nästa match / matchdag: lag, tid, plats, tabell, form och tidigare möten. Samma kort öppnas från spelschemat. */
function dayDiff(d){const a=Date.parse(d+"T12:00:00"),b=Date.parse(today()+"T12:00:00");return Math.round((a-b)/864e5)}
function previewCard(g,featured,detail){
  const s=cur(),us=ownName(s),h=g.h||(g.home?us:g.opp),a=g.a||(g.home?g.opp:us),n=dayDiff(g.date);
  const tag=n===0?T("Matchdag","Ottelupäivä"):featured||upcoming()[0]===g?T("Nästa match","Seuraava ottelu"):T("Kommande match","Tuleva ottelu");
  const until=n>1?T(`om ${n} dagar`,`${n} päivän päästä`):"";
  const tn=(t,cls)=>`<div class="tn ${cls}">${logo(t,"l")}<span>${esc(t)}</span></div>`;
  const rh=tableRow(h),ra=tableRow(a),fh=teamForm(h),fa=teamForm(a);
  const pg=(r,k)=>r&&r.gp?Math.round(r[k]/r.gp*10)/10:null,dec={f:v=>String(v).replace(".",",")};
  const rows=[];
  if(rh&&ra){
    rows.push([T("Placering","Sijoitus"),rh.rank,ra.rank,{low:true,bar:false,f:v=>v+"."}]);
    rows.push([T("Poäng","Pisteet"),rh.pts,ra.pts]);
    if(rh.gp&&ra.gp)rows.push([T("Mål per match","Maaleja / ottelu"),pg(rh,"gf"),pg(ra,"gf"),dec],[T("Insläppta per match","Päästettyjä / ottelu"),pg(rh,"ga"),pg(ra,"ga"),{...dec,low:true}]);
  }
  if(fh.length||fa.length)rows.push([T("Form<small>senaste 5 i serien</small>","Vire<small>5 viim. sarjassa</small>"),formHtml(fh),formHtml(fa),{html:true}]);
  const cmp=rows.length?`<div class="ngcmp">${cmpRows(rows)}</div>`:"";
  const i=upcoming().indexOf(g);
  return `<div class="card nextg${n===0?" today":""}">
    <div class="nghead"><span class="ngtag">${tag}</span>${until?`<span class="mu">${until}</span>`:""}</div>
    <div class="mrow">${tn(h,"th")}<div class="ngt">${g.time?`<b>${esc(g.time)}</b><small>${esc(n===0?T("I dag","Tänään"):n===1?T("I morgon","Huomenna"):cap1(fmtDate(g.date,true)))}</small>`:`<b>${esc(fmtDay(g.date).d)}</b><small>${esc(fmtDay(g.date).w)} · ${T("tid ej klar","aika auki")}</small>`}</div>${tn(a,"ta")}</div>
    ${g.rink?`<div class="minfo">${esc(g.rink)}</div>`:""}
    ${cmp}
    <p class="ngacts">${!detail&&i>-1?`<button class="btn small primary" data-a="up-open" data-i="${i}">${T("Förbered matchen","Valmistaudu otteluun")}</button>`:""}${i>-1?`<button class="btn small" data-a="ics-one" data-i="${i}">${ic("cal")}${T("Kalender","Kalenteri")}</button>`:""}</p>
  </div>${detail?prepCards(g):""}${h2hCard(g.opp||(g.home?a:h),null,detail?10:3)}`;
}
/* ---------- matchförberedelse: insikter och statistik mot nästa motståndare ----------
   Bygger på lagets egna matcher mot motståndaren (alla typer, protokollen ger perioder, skott,
   utvisningar och special teams), säsongens seriematcher som jämförelse, och seriens resultat
   (s.tpAll, tabellen) för motståndarens form och målsnitt. Insikterna skrivs bara när underlaget räcker. */
const r1=v=>Math.round(v*10)/10,dec1=v=>String(r1(v)).replace(".",",");
const perOrd=i=>i<3?T(["1:a","2:a","3:e"][i]+" perioden",(i+1)+". erässä"):T("förlängningen","jatkoajalla");
function maxPer(per,k){
  let best=-1,tot=0;(per||[]).forEach((x,i)=>{if(!x)return;tot+=x[k];if(best<0||x[k]>per[best][k])best=i});
  return best<0?null:{i:best,v:per[best][k],tot};
}
function prepInsights(opp,R,A){
  const s=cur(),out=[],pct=(a,b)=>b?Math.round(a/b*100)+" %":"–";
  if(R.gp){const us=ownName(s);out.push(T(`Hittills mot ${opp}: ${recTxt(R)}. Mål ${us} ${R.gf}, ${opp} ${R.ga}.`,`${fiOtt(opp,"otteluissa")} tähän asti ${recTxt(R)}. Maalit ${us} ${R.gf}, ${opp} ${R.ga}.`))}
  else out.push(T(`Första mötet med ${opp} den här säsongen.`,`Kauden ensimmäinen ${fiOtt(opp,"ottelu")}.`));
  /* perioder mot motståndaren, sedan hela säsongen */
  const ga=maxPer(R.per,"a"),gf=maxPer(R.per,"f");
  if(ga&&ga.tot>=3&&ga.v/ga.tot>=.4)out.push(T(`Mot ${opp} har vi släppt in flest mål i ${perOrd(ga.i)} (${ga.v} av ${ga.tot}).`,`${fiOtt(opp,"otteluissa")} olemme päästäneet eniten maaleja ${perOrd(ga.i)} (${ga.v}/${ga.tot}).`));
  if(gf&&gf.tot>=3&&gf.v/gf.tot>=.4)out.push(T(`Mot ${opp} har vi gjort flest mål i ${perOrd(gf.i)} (${gf.v} av ${gf.tot}).`,`${fiOtt(opp,"otteluissa")} olemme tehneet eniten maaleja ${perOrd(gf.i)} (${gf.v}/${gf.tot}).`));
  const sa=maxPer(A.per,"a");
  if(sa&&sa.tot>=6&&sa.v/sa.tot>=.38&&!(ga&&ga.i===sa.i&&ga.tot>=3))out.push(T(`Under säsongen släpper vi in flest mål i ${perOrd(sa.i)} (${sa.v} av ${sa.tot}).`,`Kaudella päästämme eniten maaleja ${perOrd(sa.i)} (${sa.v}/${sa.tot}).`));
  /* utvisningar */
  if(R.pimGames&&A.pimGames){
    const a=R.pim/R.pimGames,b=A.pim/A.pimGames,o=R.pimA/R.pimGames;
    if(a>=b*1.25&&a-b>=2)out.push(T(`Vi har suttit mer utvisade mot ${opp}: ${dec1(a)} min per match (säsongen ${dec1(b)}).`,`${fiOtt(opp,"otteluissa")} olemme istuneet jäähyllä tavallista enemmän: ${dec1(a)} min/ottelu (koko kausi ${dec1(b)}).`));
    else if(a<=b*.75&&b-a>=2)out.push(T(`Mot ${opp} har vi hållit oss ute ur utvisningsbåset: ${dec1(a)} min per match (säsongen ${dec1(b)}).`,`${fiOtt(opp,"otteluissa")} olemme pysyneet poissa jäähyaitiosta: ${dec1(a)} min/ottelu (koko kausi ${dec1(b)}).`));
    if(o-a>=4)out.push(T(`${opp} har tagit fler utvisningar än vi (${dec1(o)} mot ${dec1(a)} min per match), så powerplay kan bli viktigt.`,`${opp} on ottanut enemmän jäähyjä kuin me (${dec1(o)} ja ${dec1(a)} min/ottelu), joten ylivoima voi ratkaista.`));
  }
  /* special teams */
  if(R.ppo>=3)out.push(T(`Powerplay mot ${opp}: ${R.ppg} mål på ${R.ppo} tillfällen (${pct(R.ppg,R.ppo)}, säsongen ${pct(A.ppg,A.ppo)}).`,`${fiOtt(opp,"otteluissa")} ylivoimalla ${R.ppg} maalia ${R.ppo} ylivoimasta (${pct(R.ppg,R.ppo)}, koko kausi ${pct(A.ppg,A.ppo)}).`));
  if(R.pko>=3)out.push(T(`Boxplay mot ${opp}: ${R.pko-R.ppga} av ${R.pko} utan insläppt mål (${pct(R.pko-R.ppga,R.pko)}).`,`${fiOtt(opp,"otteluissa")} alivoimalla ${R.pko-R.ppga}/${R.pko} ilman päästettyä maalia (${pct(R.pko-R.ppga,R.pko)}).`));
  /* skott */
  if(R.shotGames){const a=R.shots/R.shotGames,b=R.shotsA/R.shotGames;
    if(b>=a*1.3&&b-a>=5)out.push(T(`${opp} har skjutit klart mer: ${dec1(b)} skott per match mot våra ${dec1(a)}.`,`${opp} on laukonut selvästi enemmän: ${dec1(b)} laukausta/ottelu, me ${dec1(a)}.`));
    else if(a>=b*1.3&&a-b>=5)out.push(T(`Vi har skjutit klart mer mot ${opp}: ${dec1(a)} skott per match mot ${dec1(b)}.`,`${fiOtt(opp,"otteluissa")} olemme laukoneet selvästi enemmän: ${dec1(a)} laukausta/ottelu, ${opp} ${dec1(b)}.`))}
  /* motståndarens form och målsnitt i serien */
  const f=teamForm(opp);let run=0;for(let i=f.length-1;i>=0&&f[i].r===(f[f.length-1]||{}).r;i--)run++;
  if(run>=3&&f[f.length-1].r!=="T")out.push(f[f.length-1].r==="W"?T(`${opp} har vunnit sina ${run} senaste matcher.`,`${opp} on voittanut ${run} viimeisintä otteluaan.`):T(`${opp} har förlorat sina ${run} senaste matcher.`,`${opp} on hävinnyt ${run} viimeisintä otteluaan.`));
  const tr=tableRow(opp),rows=(s.tpTable&&s.tpTable.rows)||[],gp=rows.reduce((t,r)=>t+r.gp,0),avgG=gp?rows.reduce((t,r)=>t+r.gf,0)/gp:0;
  if(tr&&tr.gp>=3&&avgG){const a=tr.gf/tr.gp,b=tr.ga/tr.gp;
    if(a>=avgG*1.25)out.push(T(`${opp} gör många mål: ${dec1(a)} per match (serien i snitt ${dec1(avgG)}).`,`${opp} tekee paljon maaleja: ${dec1(a)}/ottelu (sarjan keskiarvo ${dec1(avgG)}).`));
    if(b>=avgG*1.25)out.push(T(`${opp} släpper in många mål: ${dec1(b)} per match (serien i snitt ${dec1(avgG)}).`,`${opp} päästää paljon maaleja: ${dec1(b)}/ottelu (sarjan keskiarvo ${dec1(avgG)}).`));
    else if(b<=avgG*.75)out.push(T(`${opp} släpper in få mål: ${dec1(b)} per match (serien i snitt ${dec1(avgG)}).`,`${opp} päästää vähän maaleja: ${dec1(b)}/ottelu (sarjan keskiarvo ${dec1(avgG)}).`));
  }
  return out;
}
function prepCards(g){
  const s=cur(),us=ownName(s),opp=g.opp||(g.home?g.a:g.h);
  const R=teamStats(meetings(opp).ms),A=teamStats(s.matches.filter(m=>mtype(m)==="serie"));
  const o=oppData(g)||{};
  const ins=prepInsights(opp,R,A).concat(oppInsights(opp,o,A),S.adv?advPrepInsights(opp,meetings(opp).ms):[]);
  let html=`<div class="card"><h2>${T("Inför matchen","Ennen ottelua")}</h2><ul class="ins">${ins.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></div>`;
  html+=oppCards(g,opp,A);
  if(R.gp){
    const rows=[[T("Mål per match","Maaleja / ottelu"),r1(R.gf/R.gp),r1(R.ga/R.gp),{f:dec1}]];
    if(R.shotGames)rows.push([T("Skott per match","Laukauksia / ottelu"),r1(R.shots/R.shotGames),r1(R.shotsA/R.shotGames),{f:dec1}]);
    if(R.pimGames)rows.push([T("Utvisningsmin per match","Jäähymin / ottelu"),r1(R.pim/R.pimGames),r1(R.pimA/R.pimGames),{f:dec1,low:true}]);
    if(R.spGames&&(R.ppo||R.pko))rows.push([T("Mål i powerplay","Ylivoimamaalit"),R.ppg,R.ppga]);
    const per=R.per.map((x,i)=>x?[i<3?T((i+1)+". perioden",(i+1)+". erä"):T("Förlängning","Jatkoaika"),x.f,x.a]:null).filter(Boolean);
    html+=`<div class="card"><h2>${T("Mot "+esc(opp)+" i år",esc(fiOtt(opp,"ottelut"))+" tällä kaudella")} <span class="mu">· ${R.gp} ${T(R.gp===1?"match":"matcher",R.gp===1?"ottelu":"ottelua")}</span></h2>${cmpHead(us,opp)}${cmpRows(rows)}
      ${per.length?`<h3 class="sec2">${T("Mål per period","Maalit erittäin")}</h3>${cmpRows(per)}`:""}</div>`;
  }
  /* hela säsongen per period som jämförelse */
  if(A.per.length&&A.gp>1)html+=`<div class="card"><h2>${T("Hela säsongen per period","Koko kausi erittäin")} <span class="mu">· ${A.gp} ${T("seriematcher","sarjaottelua")}</span></h2>${cmpHead(us,T("Motståndarna","Vastustajat"),true)}${cmpRows(A.per.map((x,i)=>x?[i<3?T((i+1)+". perioden",(i+1)+". erä"):T("Förlängning","Jatkoaika"),x.f,x.a]:null).filter(Boolean))}</div>`;
  return html;
}
const ICS_TZ=["BEGIN:VTIMEZONE","TZID:Europe/Helsinki","BEGIN:STANDARD","DTSTART:19701025T040000","TZOFFSETFROM:+0300","TZOFFSETTO:+0200","TZNAME:EET","RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU","END:STANDARD","BEGIN:DAYLIGHT","DTSTART:19700329T030000","TZOFFSETFROM:+0200","TZOFFSETTO:+0300","TZNAME:EEST","RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU","END:DAYLIGHT","END:VTIMEZONE"];
function icsText(list){
  const s=cur(),pad=n=>String(n).padStart(2,"0");
  const ie=v=>String(v||"").replace(/\\/g,"\\\\").replace(/([,;])/g,"\\$1").replace(/\r?\n/g,"\\n");
  const stamp=new Date().toISOString().replace(/[-:]/g,"").slice(0,15)+"Z";
  const ev=list.map(g=>{
    const day=g.date.replace(/-/g,""),timed=/^\d\d:\d\d$/.test(g.time||"");
    let when;
    if(timed){const st=new Date(g.date+"T"+g.time+":00"),en=new Date(st.getTime()+2*3600e3);
      const f=x=>`${x.getFullYear()}${pad(x.getMonth()+1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
      when=[`DTSTART;TZID=Europe/Helsinki:${f(st)}`,`DTEND;TZID=Europe/Helsinki:${f(en)}`];}
    else{const n=new Date(g.date+"T12:00:00");n.setDate(n.getDate()+1);when=[`DTSTART;VALUE=DATE:${day}`,`DTEND;VALUE=DATE:${n.getFullYear()}${pad(n.getMonth()+1)}${pad(n.getDate())}`]}
    const link=g.gid&&s.tp?`${TP_SITE}game?season=${s.tp.season}&gameid=${g.gid}&lang=fi`:"";
    return ["BEGIN:VEVENT",`UID:${g.gid||uid()}@lagets-poangliga`,`DTSTAMP:${stamp}`,...when,
      `SUMMARY:${ie((g.h||s.lag)+" – "+(g.a||g.opp)+(timed?"":" ("+T("tid ej klar","aika auki")+")"))}`,
      g.rink?`LOCATION:${ie(g.rink)}`:"",`DESCRIPTION:${ie([s.serie,link].filter(Boolean).join("\n"))}`,link?`URL:${link}`:"","END:VEVENT"].filter(Boolean).join("\r\n");
  });
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Lagets poangliga//SV","CALSCALE:GREGORIAN","METHOD:PUBLISH",`X-WR-CALNAME:${ie(cur().lag)}`,...ICS_TZ,...ev,"END:VCALENDAR"].join("\r\n")+"\r\n";
}
async function icsExport(list,name){
  const text=icsText(list);
  try{
    const file=new File([text],name,{type:"text/calendar"});
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:name});return}
  }catch(e){if(e&&e.name==="AbortError")return}
  try{
    const url=URL.createObjectURL(new Blob([text],{type:"text/calendar;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    toast(T("Kalenderfilen sparades. Öppna den för att lägga till i kalendern.","Kalenteritiedosto tallennettiin. Avaa se lisätäksesi kalenteriin."));
  }catch(e){toast(T("Kalenderfilen kunde inte skapas.","Kalenteritiedostoa ei voitu luoda."))}
  render(true);
}

/* Välj lag: säsong → nivå → distrikt → serie → lag */
function openLink(mode){
  const s=cur();
  S.link={mode,season:mode==="link"&&s&&s.tp?s.tp.season:tpSeasonNow(),levels:[],level:"",districts:[],district:"",subs:[],ssid:"",teams:[],tid:"",busy:false,err:null};
  S.sheet=false;S.mform=null;S.ev=null;setMid(null);
  if(S.tab!=="data")S.tab="matcher";
  lkLoad("season");
}
async function lkLoad(step){
  const L=S.link;if(!L)return;
  L.err=null;L.busy=true;render(true);
  try{
    if(step==="season"){L.levels=await tp("helpers/getlevels",{season:L.season});L.level="";L.districts=[];L.district="";L.subs=[];L.ssid="";L.teams=[];L.tid=""}
    if(step==="level"){
      L.districts=await tp("helpers/getdistricts",{season:L.season,levelId:L.level});L.subs=[];L.ssid="";L.teams=[];L.tid="";
      L.district=L.districts.length===1?String(L.districts[0].DistrictID):"";
      if(L.district!=="")step="district";
    }
    if(step==="district"){L.subs=await tp("serie/helpers/getsubseries",{season:L.season,levelid:L.level,districtid:L.district});L.ssid="";L.teams=[];L.tid=""}
    if(step==="sub"){const r=await tp("serie/helpers/getsubserie",{season:L.season,subSerieId:L.ssid,teamid:0});L.teams=r.teams||[];L.serieId=r.serieId||0;L.subName=r.subSerieName||"";L.tid=""}
  }catch(e){L.err=e.message}
  if(S.link!==L)return;
  L.busy=false;render(true);
}
/* Vad som händer med det nuvarande laget när ett annat lag väljs */
function linkNote(L){
  const s=cur();
  if(L.mode!=="link"||!L.tid||!s||!s.tp||String(s.tp.tid)===String(L.tid))return "";
  return `<p class="note info1">${seasonOwn(s)
    ?T(`${esc(s.lag)} har egna matcher eller ifyllda uppgifter och finns kvar som ett eget lag. Det nya laget läggs till bredvid.`,`Joukkueella ${esc(s.lag)} on omia otteluita tai täytettyjä tietoja, joten se säilyy omana joukkueenaan. Uusi joukkue lisätään sen rinnalle.`)
    :T(`Ett annat lag: spelarna och matcherna för ${esc(s.lag)} ersätts av det nya lagets.`,`Eri joukkue: joukkueen ${esc(s.lag)} pelaajat ja ottelut korvataan uuden joukkueen tiedoilla.`)}</p>`;
}
function linkCard(){
  const L=S.link,sn=tpSeasonNow();
  const opt=(arr,v,l,sel,first)=>`<option value="">${first}</option>`+arr.map(x=>`<option value="${esc(x[v])}" ${String(x[v])===String(sel)?"selected":""}>${esc(x[l])}</option>`).join("");
  const seasons=[sn,sn-1,sn-2].map(y=>({y,t:(y-1)+"–"+y}));
  return `<div class="card"><h2>${L.mode==="new"?T("Nytt lag från tulospalvelu","Uusi joukkue tulospalvelusta"):T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</h2>
    <p class="note" style="margin:0 0 10px">${T("Välj laget som det står i tulospalvelu.leijonat.fi. Truppen hämtas och sedan alla spelade matcher.","Valitse joukkue kuten se on tulospalvelu.leijonat.fi-palvelussa. Joukkue ja pelatut ottelut haetaan.")}</p>
    <div class="fields">
      <label>${T("Säsong","Kausi")}<select class="in" id="lk-season">${seasons.map(x=>`<option value="${x.y}" ${String(x.y)===String(L.season)?"selected":""}>${x.t}</option>`).join("")}</select></label>
      <label>${T("Nivå","Taso")}<select class="in" id="lk-level" ${L.levels.length?"":"disabled"}>${opt(L.levels,"LevelID","LevelName",L.level,T("Välj nivå","Valitse taso"))}</select></label>
      <label class="wide">${T("Distrikt","Alue")}<select class="in" id="lk-district" ${L.districts.length?"":"disabled"}>${opt(L.districts,"DistrictID","DistrictName",L.district,T("Välj distrikt","Valitse alue"))}</select></label>
      <label class="wide">${T("Serie","Sarja")}<select class="in" id="lk-sub" ${L.subs.length?"":"disabled"}>${opt(L.subs,"subSerieId","subSerieName",L.ssid,T("Välj serie","Valitse sarja"))}</select></label>
      <label class="wide">${T("Lag","Joukkue")}<select class="in" id="lk-team" ${L.teams.length?"":"disabled"}>${opt(L.teams,"TeamID","TeamAbbrv",L.tid,T("Välj lag","Valitse joukkue"))}</select></label>
    </div>
    ${linkNote(L)}${L.busy?`<p class="note">${T("Hämtar…","Haetaan…")}</p>`:""}${L.err?`<p class="warn">${esc(L.err)}</p>`:""}
    <p style="display:flex;gap:8px;margin:12px 0 0"><button class="btn primary" data-a="lk-save" ${L.tid&&!L.busy?"":"disabled"}>${L.mode==="new"?T("Skapa och hämta","Luo ja hae"):T("Koppla och hämta","Yhdistä ja hae")}</button><button class="btn" data-a="lk-cancel">${T("Avbryt","Peruuta")}</button></p></div>`;
}
async function linkSave(){
  const L=S.link;if(!L||!L.tid)return;
  const team=L.teams.find(t=>String(t.TeamID)===String(L.tid))||{};
  const tp_={season:Number(L.season),ssid:Number(L.ssid),tid:Number(L.tid),serieId:Number(L.serieId)||0};
  let s;
  if(L.mode==="new"){
    s=newSeason(team.TeamAbbrv||T("Lag","Joukkue"),L.subName,(tp_.season-1)+"–"+tp_.season,[]);
    D.seasons.push(s);sid=s.id;LS.set("sid",sid);
  }else{
    s=cur();
    /* Ett annat lag (eller samma lag en annan säsong, nytt lag-ID): det gamla lagets spelare, matcher, tabell
       och serielista hör inte till det nya laget. Utan egen data töms laget och hämtas på nytt. Med egen data
       (egna matcher, spelare, händelser, ifyllt +/-) blir det gamla laget kvar orört som ett eget lag, och det
       nya läggs till bredvid, så att inget som matats in för hand försvinner. Tidigare blev det gamla lagets
       matcher egna matcher och spelarna låg kvar, så listorna blandade två lag. */
    if(s.tp&&s.tp.tid!==tp_.tid){
      const name=team.TeamAbbrv||T("Lag","Joukkue"),sasong=(tp_.season-1)+"–"+tp_.season;
      if(seasonOwn(s)){
        s=newSeason(name,L.subName,sasong,[]);D.seasons.push(s);sid=s.id;LS.set("sid",sid);
        toast(T("Det tidigare laget finns kvar i listan över lag, eftersom det har egna matcher eller ifyllda uppgifter.","Aiempi joukkue on yhä joukkueluettelossa, koska siinä on omia otteluita tai täytettyjä tietoja."));
      }else{
        Object.assign(s,{lag:name,serie:L.subName,sasong,pm:false,players:[],matches:[],goals:[],ga:[],pens:[],tpSkip:[]});
        ["tpNext","tpAt","tpNores","tpTable","tpSeries","tpSerFp","tpSerN","tpAll","tpLevel"].forEach(k=>delete s[k]);
      }
      S.conflicts=S.conflicts.filter(c=>c.sid!==s.id);S.pid=null;S.fp=null;S.fpFrom=null;setMid(null);
    }else if(!s.serie||(s.tp&&s.tp.ssid!==tp_.ssid))s.serie=L.subName;
  }
  s.tp=tp_;
  S.link=null;S.tab="matcher";LS.set("tab",S.tab);persist();sync();
  await tpSync(false);
}

