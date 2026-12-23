/* ---------- vyer ---------- */
function banner(){
  const s=cur(),ms=fMatches(),ids=new Set(ms.map(m=>m.id));
  const bx=ms.filter(m=>m.box),inBox=new Set(bx.map(m=>m.id)),n=L=>L.filter(x=>ids.has(x.mid)&&!inBox.has(x.mid)).length;
  const g=n(s.goals)+bx.reduce((t,m)=>t+m.ores[0],0),ga=n(s.ga)+bx.reduce((t,m)=>t+m.ores[1],0);
  const mins=s.pens.filter(x=>ids.has(x.mid)).reduce((t,x)=>t+(Number(x.min)||0),0)+bx.reduce((t,m)=>t+m.box.reduce((k,b)=>k+b.u,0),0);
  const sit=fsit(),gs=sit?s.goals.filter(x=>ids.has(x.mid)&&!x.so&&x[sit]).length:0;
  const tot=sit?`<b>${gs}</b> ${sit==="pp"?T("mål i powerplay","ylivoimamaalia"):T("mål i boxplay","alivoimamaalia")} · <b>${ms.length}</b> ${T("matcher","ottelua")}`
    :`<b>${ms.length}</b> ${T("matcher","ottelua")} · <b>${g}</b> ${T("mål","maalia")}${ga?` · <b>${ga}</b> ${T("insläppta","päästettyä")}`:""} · <b>${mins}</b> ${T("utv.min","jäähymin")}`;
  return head(`${esc(s.lag)} · ${TITLES()[statKey()]}`,esc([s.serie,s.sasong].filter(Boolean).join(" · ")),filterLabel(),{logo:ownName(s)})+`<div class="totals">${tot}</div>`;
}
/* Rubrik (banderoll) som delas som skärmbild: logga, titel, underrad, aktiva filter, och knappar för
   kopiering och skärmbildsläge (syns inte i skärmbildsläget). title och sub ska redan vara escapade. */
const ownName=s=>s.tp?(s.tp.abbr||s.lag):s.lag;
const shotHint=()=>`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
function head(title,sub,flt,o){
  o=o||{};
  const btn=(a,i,t)=>`<button class="iconbtn" data-a="${a}" title="${t}" aria-label="${t}">${ic(i)}</button>`;
  const acts=S.shot||o.acts===false?"":`<div class="bacts">${o.copy===false?"":btn("copy","copy",T("Kopiera som text","Kopioi tekstinä"))}${btn("img","share",T("Dela som bild","Jaa kuvana"))}</div>`;
  return `<div class="banner" ${S.shot?'data-a="unshot"':''}>${o.logo!=null?logo(o.logo):""}<div class="bt"><h1>${title}</h1>${sub||flt?`<p>${sub||""}${flt?`${sub?"<br>":""}<b class="flt">${esc(flt)}</b>`:""}</p>`:""}</div>${acts}</div>`;
}
/* ---------- serien: tabell och spelarlista (från tulospalvelu) ---------- */
const SKEY={pts:"pts",g:"g",a:"a",u:"u",pm:"pm"};
const hasGk=s=>s.players.some(p=>p.pos==="MV"&&!p.hide)||s.matches.some(m=>(m.gk&&m.gk.length)||(m.gkd&&m.gkd.length));
function views(){const s=cur(),v=[["lag",T("Utespelare","Pelaajat")]];if(hasGk(s))v.push(["mv",T("Målvakter","Maalivahdit")]);if(s.matches.some(m=>score(m)))v.push(["team",T("Laget","Joukkue")]);if((s.tpSeries&&s.tpSeries.length)||serCalc(s))v.push(["serie",T("Serien","Sarja")]);if(s.tpTable&&s.tpTable.rows.length)v.push(["tabell",T("Tabell","Taulukko")]);return v}
function view(){return views().some(([v])=>v===S.view)?S.view:"lag"}
/* Rangordning i serien för en statistik (delad placering vid lika värde) */
/* pos = "F"/"D": bara forwards eller backar, och placeringen räknas bland dem */
function seriesRanked(k,pos){
  const s=cur(),hid=new Set(players.filter(p=>p.hide&&p.tpid).map(p=>p.tpid));
  const rows=(s.tpSeries||[]).filter(r=>!hid.has(r.id)&&(!pos||r.r===pos)).map(r=>({...r,pts:(r.g||0)+(r.a||0)}));
  const sec={pts:"g",g:"pts",a:"pts",u:"gp",pm:"gp"}[k];
  rows.sort((x,y)=>(y[k]||0)-(x[k]||0)||(y[sec]||0)-(x[sec]||0)||String(x.n).localeCompare(String(y.n)));
  let rank=0,prev=null;rows.forEach((r,i)=>{if((r[k]||0)!==prev){rank=i+1;prev=r[k]||0}r.rank=rank});
  return rows;
}
function seriesRankOf(tpid,k){
  if(!tpid)return null;const rows=seriesRanked(k),r=rows.find(x=>x.id===tpid);
  return r?{rank:r.rank,of:rows.length}:null;
}
const rankText=x=>T("Serien ","Sarja ")+x.rank+"/"+x.of;
function viewSwitch(){
  const v=views();if(v.length<2)return "";
  return `<div class="tabs">${v.map(([k,t])=>`<button data-a="view" data-v="${k}" aria-pressed="${view()===k}">${t}</button>`).join("")}</div>`;
}
/* Val av lista (poäng, mål, assist …) och rubrikcell som också sorterar när den trycks */
function statSeg(segs,k){return `<div class="seg" style="grid-template-columns:repeat(${segs.length},1fr)">${segs.map(([v,t])=>`<button data-a="stat" data-v="${v}" aria-pressed="${k===v}">${t}</button>`).join("")}</div>`}
const hcell=(c,t,k)=>`<div class="${c===k?"hlh":""}">${SKEY[c]&&!S.shot?`<button data-a="stat" data-v="${c}" aria-label="${T("Sortera","Lajittele")}: ${t}">${t}</button>`:t}</div>`;
function viewTable(){
  const s=cur(),tb=s.tpTable,own=r=>r.id?r.id===s.tp.tid:r.name===s.tp.abbr;
  const cols=[["gp",T("M","O")],["w","V"],["t",T("O","T")],["l",T("F","H")],["gd",T("Mål","Maalit")],["pts","P"]];
  const tmpl="28px minmax(0,1fr) 28px 26px 26px 26px 62px 34px";
  const hd=`<div class="row head"><div>#</div><div class="nm nmh">${T("Lag","Joukkue")}</div>${cols.map(([c,t])=>`<div class="${c==="pts"?"hlh":""}">${t}</div>`).join("")}</div>`;
  const lines=new Set(tb.lines||[]);
  const body=tb.rows.map(r=>`<div class="row${own(r)?" own":""}${lines.has(r.rank)?" line":""}"><div class="rk">${r.rank}</div><div class="nm"><span class="tnm">${logo(r.name,"s")}<span>${esc(r.name)}</span></span></div><div class="mu">${r.gp}</div><div>${r.w}</div><div>${r.t}</div><div>${r.l}</div><div class="mu nw">${r.gf}–${r.ga}</div><div class="hl">${r.pts}</div></div>`).join("");
  const card=head(esc(s.serie||s.lag),`${T("Tabell","Sarjataulukko")} · ${esc(s.sasong||"")}`,tb.official?"":T("Uträknad från resultaten","Laskettu tuloksista"))+`<div class="table" style="--cols:${tmpl}">${hd}${body}</div>`;
  if(S.shot)return card+shotHint();
  return viewSwitch()+card+(tb.official?"":`<p class="note">${T("Tulospalvelu visar ingen tabell för serien, så den räknas ut från alla lags resultat (vinst ","Tulospalvelu ei näytä sarjan taulukkoa, joten se lasketaan kaikkien joukkueiden tuloksista (voitto ")+(s.tp.flags&&s.tp.flags.winPoints||2)+T(" p, oavgjort 1 p)."," p, tasapeli 1 p).")}</p>`);
}
function viewSeries(){
  if(serStale(cur()))serLoad(cur());
  if(!(cur().tpSeries||[]).length)return viewSwitch()+`<div class="card empty">${SER.busy?SER.msg||T("Räknar ut seriens poängliga…","Lasketaan sarjan pistepörssiä…"):cur().tpLevel==="res"?T("Seriens matcher är inte inlästa ännu. De läses in under natten, så titta gärna igen i morgon.","Sarjan otteluita ei ole vielä luettu sisään. Ne luetaan yön aikana, joten katso uudelleen huomenna."):T("Seriens poängliga kunde inte räknas ut just nu. Försök igen om en stund.","Sarjan pistepörssiä ei voitu laskea juuri nyt. Yritä hetken päästä uudelleen.")}</div>`;
  const s=cur(),k=statKey(),hasPM=(s.tpSeries||[]).some(r=>r.pm);
  const kk=k==="pm"&&!hasPM?"pts":k;
  const sfp=hasSerFD(s)&&(S.sfpos==="F"||S.sfpos==="D")?S.sfpos:"";
  let rows=seriesRanked(kk,sfp);
  if(S.hide)rows=rows.filter(r=>kk==="pm"?r.gp>0:(r[kk]||0)>0);
  if(S.sown)rows=rows.filter(r=>r.tid===s.tp.tid);
  const teams=[];(s.tpSeries||[]).forEach(r=>{if(!teams.some(t=>t[0]===String(r.tid)))teams.push([String(r.tid),r.t])});teams.sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
  const steam=!S.sown&&teams.some(t=>t[0]===S.steam)?S.steam:"";
  if(steam)rows=rows.filter(r=>String(r.tid)===steam);
  if(S.top!=="alla")rows=rows.slice(0,Number(S.top));
  const cols=[["gp",T("M","O")],["g",T("Mål","M")],["a",T("Ass","S")],["pts","P"],["u",T("Utv","RM")]];if(hasPM)cols.push(["pm","+/-"]);
  const tmpl="32px minmax(0,1fr) "+cols.map(c=>c[0]==="pts"||c[0]==="pm"?"38px":"34px").join(" ");
  const hd=`<div class="row head"><div>#</div><div class="nm nmh">${T("Spelare","Pelaaja")}</div>${cols.map(([c,t])=>c==="gp"?`<div>${t}</div>`:hcell(c,t,kk)).join("")}</div>`;
  const ownP=new Map(players.filter(p=>p.tpid).map(p=>[p.tpid,p.id]));
  const body=rows.length?rows.map(r=>`<div class="row tap${r.tid===s.tp.tid?" own":""}" ${ownP.has(r.id)?`data-a="p-open" data-id="${esc(ownP.get(r.id))}"`:`data-a="fp-open" data-id="${esc(r.id)}"`}><div class="rk ${r.rank<=3?"r"+r.rank:""}">${r.rank}</div><div class="nm"><span>${esc(r.n)} <small class="tm">${esc(r.t)}</small></span></div>${cols.map(([c])=>`<div class="${c===kk?"hl":(r[c]||c==="pm"?"":"mu")}${c==="gp"?" gpc":""}">${c==="pm"?fmtPM(r[c]||0):(r[c]||"–")}</div>`).join("")}</div>`).join("")
    :`<div class="empty">${T("Ingen statistik i den här listan.","Tässä listassa ei ole tilastoja.")}</div>`;
  const only=[S.sown?s.tp.abbr||s.lag:steam?(teams.find(t=>t[0]===steam)||[])[1]:"",sfp?FD_PL()[sfp]:""].filter(Boolean).join(", ");
  const card=head(`${esc(s.serie||s.lag)} · ${TITLES()[kk]}`,`${T("Hela serien","Koko sarja")} · ${esc(s.sasong||"")}`,only?(S.sown||steam?T("Bara ","Vain "):"")+only:"")
    +`<div class="totals"><b>${(s.tpSeries||[]).length}</b> ${T("spelare i serien","pelaajaa sarjassa")}</div><div class="table" style="--cols:${tmpl}">${hd}${body}</div>`;
  if(S.shot)return card+shotHint();
  const segs=[["pts",T("Poäng","Pisteet")],["g",T("Mål","Maalit")],["a",T("Assist","Syötöt")],["u",T("Utv","Jäähyt")]];if(hasPM)segs.push(["pm","+/-"]);
  const teamSel=teams.length>1?`<select class="in" id="steam" aria-label="${T("Lag","Joukkue")}">${[["",T("Alla lag","Kaikki joukkueet")],["own",T("Vårt lag","Oma joukkue")+" ("+(s.tp.abbr||s.lag)+")"],...teams.filter(t=>t[0]!==String(s.tp.tid))].map(([o,t])=>`<option value="${esc(o)}" ${(S.sown?"own":steam)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`:"";
  const posS=hasSerFD(s)?plSel("sf-pos",T("Position","Pelipaikka"),[["",T("Alla positioner","Kaikki pelipaikat")],["F",FD_PL().F],["D",FD_PL().D]],sfp):"";
  return viewSwitch()+statSeg(segs,kk)+`<div class="ctrls">${teamSel}${posS}${topSel()}</div>`+card+serNote(s);
}
const selEl=(id,opts,v)=>`<select class="in" id="${id}">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
/* Filterrad: period, matchtyp, läge (powerplay/boxplay) och hur många som visas, som kompakta val */
const plSel=(id,label,opts,v)=>`<select class="in" id="${id}" aria-label="${esc(label)}">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
const topSel=()=>plSel("topn",T("Visa","Näytä"),[["all0",T("Alla spelare","Kaikki pelaajat")],["alla",T("Utan nollor","Ilman nollia")],["5","Topp 5"],["10","Topp 10"],["15","Topp 15"],["20","Topp 20"]],S.top!=="alla"?S.top:S.hide?"alla":"all0");
function filterCtrls(o){
  o=o||{};const s=cur(),types=typesIn(s),out=[];
  out.push(plSel("f-per",T("Period","Jakso"),[["all",T("Hela säsongen","Koko kausi")],["5",T("Senaste 5 matcherna","Viimeiset 5 ottelua")],["10",T("Senaste 10 matcherna","Viimeiset 10 ottelua")]],S.fper));
  if(types.length>1)out.push(plSel("f-type",T("Matchtyp","Ottelutyyppi"),[["all",T("Alla matcher","Kaikki ottelut")],...["serie","tr","cup"].filter(t=>types.includes(t)).map(t=>[t,MT()[t][1]])],ftype()));
  if(o.sit&&hasSit(s))out.push(plSel("f-sit",T("Läge","Erikoistilanteet"),[["",T("Alla lägen","Kaikki tilanteet")],["pp",SITS().pp],["sh",SITS().sh]],fsit()));
  if(o.sit&&hasFD())out.push(posSel(fpos()));
  if(o.top)out.push(topSel());
  out.push(exclBtn());
  return `<div class="ctrls">${out.join("")}</div>`;
}
/* Målvakter: matcher i mål, vinster, minuter, räddningar, insläppta, räddningsprocent */
const fmtPct=p=>p<0?"-":(p*100).toFixed(1).replace(".",",");
function goalieRows(){
  let rows=computeStats(fMatches()).filter(r=>!r.p.hide&&isGoalie(r)).map(r=>({...r,min:Math.round(r.gsec/60)}));
  if(S.hide)rows=rows.filter(r=>r.ggp>0);
  rows.sort((x,y)=>y.pct-x.pct||y.gw-x.gw||y.ggp-x.ggp||nrCmp(x.p,y.p));
  let rank=0,prev=null;rows.forEach((r,i)=>{if(r.pct!==prev){rank=i+1;prev=r.pct}r.rank=rank});
  return rows;
}
function viewGoalies(){
  const s=cur(),rows=goalieRows();
  const tot=rows.reduce((a,r)=>({sv:a.sv+r.sv,ga:a.ga+r.gga,sh:a.sh+r.gsh}),{sv:0,ga:0,sh:0});
  const cols=[["ggp",T("M","O")],["gw","V"],["min","Min"],["sv",T("Rädd","Torj")],["gga",T("Insl","PM")],["pct","%"]];
  /* Poäng som målvakt (mål + assist i matcherna i mål) bara om någon har sådana */
  const pts=rows.some(r=>r.gpts>0);if(pts)cols.splice(5,0,["gpts","P"]);
  const tmpl="26px 26px minmax(0,1fr) 28px 24px 34px 38px 34px "+(pts?"24px ":"")+"46px";
  const hd=`<div class="row head"><div>#</div><div>Nr</div><div class="nm nmh">${T("Målvakt","Maalivahti")}</div>${cols.map(([c,t])=>`<div class="${c==="pct"?"hlh":""}">${t}</div>`).join("")}</div>`;
  const body=rows.length?rows.map(r=>`<div class="row tap" data-a="p-open" data-id="${esc(r.p.id)}"><div class="rk ${r.rank<=3&&r.pct>=0?"r"+r.rank:""}">${r.rank}</div><div class="mu">${esc(r.p.nr)}</div><div class="nm"><span>${esc(r.p.name)}</span></div><div class="gpc">${r.ggp||"–"}</div><div class="${r.gw?"":"mu"}">${r.gw||"–"}</div><div class="mu">${r.min||"–"}</div><div>${r.sv||"–"}</div><div>${r.gga||"–"}</div>${pts?`<div class="${r.gpts?"":"mu"}">${r.gpts||"–"}</div>`:""}<div class="hl">${fmtPct(r.pct)}</div></div>`).join("")
    :`<div class="empty">${T("Ingen målvaktsstatistik ännu.","Ei vielä maalivahtitilastoja.")}</div>`;
  const card=head(`${esc(s.lag)} · ${T("Målvakter","Maalivahdit")}`,esc([s.serie,s.sasong].filter(Boolean).join(" · ")),filterLabel(),{logo:ownName(s)})
    +`<div class="totals"><b>${tot.sv}</b> ${T("räddningar","torjuntaa")} · <b>${tot.ga}</b> ${T("insläppta","päästettyä")} · <b>${fmtPct(tot.sh?tot.sv/tot.sh:-1)} %</b></div>
    <div class="table" style="--cols:${tmpl}">${hd}${body}</div>`;
  if(S.shot)return card+shotHint();
  return viewSwitch()+levelInfo(s,true)+filterCtrls()+card+`<p class="note">${T("M = matcher i mål · V = vinster · % = räddningsprocent","O = ottelut maalissa · V = voitot · % = torjuntaprosentti")}${pts?T(" · P = mål och assist som målvakt"," · P = maalit ja syötöt maalivahtina"):""}</p>`;
}
/* ---------- lagsida ----------
   Allt räknas från matcherna i filtret (matchtyp, period). Hemma/borta, perioder, skott,
   utvisningsminuter och specialteams kräver matchprotokoll (hämtade matcher). Antalet powerplay-
   tillfällen räknas fram ur utvisningarna: varje utvisning på 2, 4 eller 5 min ger motståndaren ett
   tillfälle, och utvisningar för båda lagen vid samma tid och med samma längd tar ut varandra. */
function teamStats(ms){
  const s=cur(),z=()=>({gp:0,w:0,t:0,l:0,gf:0,ga:0});
  const R={...z(),home:z(),away:z(),per:[],ppg:0,ppo:0,ppga:0,pko:0,shg:0,shga:0,spGames:0,shots:0,shotsA:0,shotGames:0,pim:0,pimA:0,pimGames:0,form:[],best:null,worst:null};
  ms.filter(m=>score(m)).sort((a,b)=>byDateDesc(b,a)).forEach(m=>{
    const [f,a]=score(m),r=f>a?"w":f<a?"l":"t",sh=m.sheet;
    R.gp++;R[r]++;R.gf+=f;R.ga+=a;R.form.push({m,f,a,r});
    if(sh&&m.gid){const x=sh.home?R.home:R.away;x.gp++;x[r]++;x.gf+=f;x.ga+=a}
    const d=f-a;if(!R.best||d>R.best.d)R.best={m,f,a,d};if(!R.worst||d<R.worst.d)R.worst={m,f,a,d};
    if(sh&&sh.ps&&sh.ps.g&&sh.ps.g.length>1){
      const n=Math.min(sh.ps.n||0,sh.ps.g.length-1),tot=sh.ps.g.length-1,o=v=>sh.home?v[0]:v[1],x=v=>sh.home?v[1]:v[0];
      /* En enda period (U11–U12, turneringar) säger inget om perioderna */
      for(let i=0;i<n&&n>1;i++){const g=pair(sh.ps.g[i]);if(!g)continue;R.per[i]=R.per[i]||{f:0,a:0,gp:0};R.per[i].f+=o(g);R.per[i].a+=x(g);R.per[i].gp++}
      const sv=pair((sh.ps.sv||[])[tot]),gg=pair(sh.ps.g[tot]);
      if(sv&&gg){R.shotGames++;R.shots+=x(sv)+o(gg);R.shotsA+=o(sv)+x(gg)}
      const pm=pair((sh.ps.pim||[])[tot]);if(pm){R.pimGames++;R.pim+=o(pm);R.pimA+=x(pm)}
    }
    if(sh&&Array.isArray(sh.ev)&&locked(m)&&!m.box){
      const own=sh.home?"h":"a",pens=sh.ev.filter(e=>e.k==="u"&&[2,4,5].includes(e.min)),key=e=>e.t+"|"+e.min;
      const ownK=pens.filter(e=>e.s===own).map(key),oppK=pens.filter(e=>e.s!==own).map(key);
      for(let i=ownK.length-1;i>=0;i--){const j=oppK.indexOf(ownK[i]);if(j>-1){oppK.splice(j,1);ownK.splice(i,1)}}
      R.spGames++;R.ppo+=oppK.length;R.pko+=ownK.length;
      R.ppg+=s.goals.filter(x=>x.mid===m.id&&x.pp).length;R.ppga+=s.ga.filter(x=>x.mid===m.id&&x.pp).length;
      R.shg+=s.goals.filter(x=>x.mid===m.id&&x.sh).length;R.shga+=s.ga.filter(x=>x.mid===m.id&&x.sh).length;
    }
  });
  R.form=R.form.slice(-5).reverse();
  return R;
}
const pctTxt=(a,b)=>b?fmtPct(a/b)+" %":"–";
const avg=(a,b)=>b?(a/b).toFixed(1).replace(".",","):"–";
function viewTeam(){
  const s=cur(),R=teamStats(fMatches()),res={w:T("V","V"),t:T("O","T"),l:T("F","H")};
  const kpi=(v,l,sub)=>`<div class="kpi"><b>${v}</b><span>${l}</span>${sub?`<small>${sub}</small>`:""}</div>`;
  const opp=m=>esc(m.opp||"–");
  const cards=[];
  cards.push(`<div class="card"><div class="kpis">${kpi(R.gp,T("Matcher","Ottelut"))}${kpi(`${R.w}–${R.t}–${R.l}`,T("V–O–F","V–T–H"))}${kpi(`${R.gf}–${R.ga}`,T("Mål","Maalit"))}${kpi(pctTxt(R.w,R.gp),T("Vinster","Voitot"))}</div></div>`);
  if(R.form.length)cards.push(`<div class="card"><h2>${T("Form","Vire")} <span class="mu">· ${T("senaste","viimeiset")} ${R.form.length}</span></h2>
    <div class="form">${R.form.map(x=>`<div class="fm tap" data-a="pm-open" data-id="${esc(x.m.id)}"><span class="res ${x.r==="w"?"W":x.r==="l"?"L":"T"}">${res[x.r]}</span><b>${x.f}–${x.a}</b><small>${opp(x.m)}</small></div>`).join("")}</div></div>`);
  const split=[["home",T("Hemma","Kotona")],["away",T("Borta","Vieraissa")]].filter(([k])=>R[k].gp);
  if(split.length)cards.push(`<div class="card"><h2>${T("Hemma och borta","Koti ja vieras")}</h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>V</th><th>${T("O","T")}</th><th>${T("F","H")}</th><th>${T("Mål","Maalit")}</th></tr></thead><tbody>
    ${split.map(([k,l])=>`<tr><td>${l}</td><td>${R[k].gp}</td><td>${R[k].w}</td><td>${R[k].t}</td><td>${R[k].l}</td><td>${R[k].gf}–${R[k].ga}</td></tr>`).join("")}</tbody></table></div>`);
  if(R.per.length)cards.push(`<div class="card"><h2>${T("Mål per period","Maalit erittäin")}</h2><table class="pt"><thead><tr><th></th>${R.per.map((_,i)=>`<th>${i<3?i+1:T("FL","JA")}</th>`).join("")}</tr></thead><tbody>
    <tr class="own"><td>${T("Gjorda","Tehdyt")}</td>${R.per.map(x=>`<td>${x.f}</td>`).join("")}</tr><tr><td>${T("Insläppta","Päästetyt")}</td>${R.per.map(x=>`<td>${x.a}</td>`).join("")}</tr></tbody></table></div>`);
  if(R.spGames&&(R.ppo||R.pko))cards.push(`<div class="card"><h2>${T("Specialteams","Erikoistilanteet")}</h2>
    <div class="kpis two">${kpi(pctTxt(R.ppg,R.ppo),T("Powerplay","Ylivoima"),T(`${R.ppg} mål på ${R.ppo} tillfällen`,`${R.ppg} maalia ${R.ppo} tilanteesta`))}${kpi(pctTxt(R.pko-R.ppga,R.pko),T("Boxplay","Alivoima"),T(`${R.pko-R.ppga} av ${R.pko} utan insläppt`,`${R.pko-R.ppga}/${R.pko} ilman päästettyä`))}</div>
    ${R.shg||R.shga?`<p class="note">${T(`Mål i boxplay: ${R.shg} gjorda, ${R.shga} insläppta.`,`Alivoimamaalit: ${R.shg} tehtyä, ${R.shga} päästettyä.`)}</p>`:""}</div>`);
  if(R.shotGames||R.pimGames)cards.push(`<div class="card"><h2>${T("Per match","Ottelua kohden")}</h2><table class="pt"><thead><tr><th></th><th>${esc(s.tp&&s.tp.abbr||s.lag)}</th><th>${T("Motst.","Vast.")}</th></tr></thead><tbody>
    ${R.shotGames?`<tr><td>${T("Skott på mål","Laukaukset maalia kohti")}</td><td>${avg(R.shots,R.shotGames)}</td><td>${avg(R.shotsA,R.shotGames)}</td></tr><tr><td>${T("Räddnings%","Torjunta-%")}</td><td>${pctTxt(R.shotsA-R.ga*R.shotGames/Math.max(1,R.gp),R.shotsA)}</td><td>${pctTxt(R.shots-R.gf*R.shotGames/Math.max(1,R.gp),R.shots)}</td></tr>`:""}
    ${R.pimGames?`<tr><td>${T("Utvisningsminuter","Jäähyminuutit")}</td><td>${avg(R.pim,R.pimGames)}</td><td>${avg(R.pimA,R.pimGames)}</td></tr>`:""}</tbody></table></div>`);
  /* Mot varje motståndare: V–O–F och mål, flest matcher först */
  const vs=new Map();fMatches().filter(m=>score(m)).forEach(m=>{const k=m.opp||"–",[f,a]=score(m);if(!vs.has(k))vs.set(k,{n:k,gp:0,w:0,t:0,l:0,gf:0,ga:0});const x=vs.get(k);x.gp++;x[f>a?"w":f<a?"l":"t"]++;x.gf+=f;x.ga+=a});
  if(vs.size>1)cards.push(`<div class="card"><h2>${T("Mot motståndarna","Vastustajittain")}</h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>V</th><th>${T("O","T")}</th><th>${T("F","H")}</th><th>${T("Mål","Maalit")}</th></tr></thead><tbody>
    ${[...vs.values()].sort((x,y)=>y.gp-x.gp||(y.w-y.l)-(x.w-x.l)||x.n.localeCompare(y.n)).map(x=>`<tr><td>${logo(x.n,"s")}${esc(x.n)}</td><td>${x.gp}</td><td>${x.w}</td><td>${x.t}</td><td>${x.l}</td><td>${x.gf}–${x.ga}</td></tr>`).join("")}</tbody></table></div>`);
  if(R.best&&R.gp>1)cards.push(`<div class="card"><table class="pt"><tbody><tr><td>${T("Största vinst","Suurin voitto")}</td><td style="text-align:right">${R.best.d>0?`<b>${R.best.f}–${R.best.a}</b> ${T("mot","vastaan")} ${opp(R.best.m)}`:"–"}</td></tr><tr><td>${T("Största förlust","Suurin tappio")}</td><td style="text-align:right">${R.worst.d<0?`<b>${R.worst.f}–${R.worst.a}</b> ${T("mot","vastaan")} ${opp(R.worst.m)}`:"–"}</td></tr></tbody></table></div>`);
  const hd=head(`${esc(s.lag)} · ${T("Laget","Joukkue")}`,esc([s.serie,s.sasong].filter(Boolean).join(" · ")),filterLabel(),{logo:ownName(s)});
  if(R.gp)S.adv?cards.push(...advTeamCards(fMatches()),gameStateCard(fMatches()),...pairsCards(fMatches())):cards.push(advLink());
  const body=`<div class="teamwrap">${hd}<div class="teambody">${cards.join("")||`<div class="card empty">${T("Inga spelade matcher i filtret.","Ei pelattuja otteluita suodattimessa.")}</div>`}</div></div>`;
  if(S.shot)return body+shotHint();
  return viewSwitch()+filterCtrls()+body;
}
function teamShareText(){
  const s=cur(),R=teamStats(fMatches());
  return [s.lag+" · "+T("Laget","Joukkue"),[s.serie,s.sasong,filterLabel()].filter(Boolean).join(" · "),"",
    `${R.gp} ${T("matcher","ottelua")}: ${R.w}–${R.t}–${R.l}, ${T("mål","maalit")} ${R.gf}–${R.ga}`,
    R.form.length?T("Form: ","Vire: ")+R.form.map(x=>x.f+"–"+x.a).join(", "):"",
    R.ppo?`${T("Powerplay","Ylivoima")} ${pctTxt(R.ppg,R.ppo)} (${R.ppg}/${R.ppo})`:"",
    R.pko?`${T("Boxplay","Alivoima")} ${pctTxt(R.pko-R.ppga,R.pko)} (${R.pko-R.ppga}/${R.pko})`:""].filter(x=>x!=="").join("\n");
}
