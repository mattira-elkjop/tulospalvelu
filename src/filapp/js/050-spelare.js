/* ---------- spelarsida ----------
   Match för match inom filtret (matchtyp, period). Poängkurvan är en serie (kumulativa poäng)
   i accentfärg, med en tooltip per match. Tabellen nedanför är samma data som tabellvy. */
function playerGames(p){
  return fMatches().filter(m=>m.players.includes(p.id)).sort((a,b)=>byDateDesc(b,a)).map(m=>{
    const r=computeStats([m]).find(x=>x.p.id===p.id),q=(m.gk||[]).find(x=>x.pid===p.id)||(gkManual(m)||[]).find(x=>x.pid===p.id);
    const gkr=roleIn(m,p)==="MV";
    /* g/a/pts/u gäller matchen oavsett roll (i rollen spelaren hade) */
    return {m,gkr,g:gkr?r.gg:r.g,a:gkr?r.gas:r.a,pts:gkr?r.gpts:r.pts,u:gkr?r.gu:r.u,pm:r.pm,gk:q||null,sc:score(m)};
  });
}
function pointsChart(games){
  if(games.length<2)return "";
  const W=320,H=120,L=26,R=8,Tp=10,B=20,max=Math.max(1,games.reduce((t,x)=>t+x.pts,0));
  let cum=0;const pts=games.map((x,i)=>{cum+=x.pts;return {x:L+(W-L-R)*(i/(games.length-1)),y:Tp+(H-Tp-B)*(1-cum/max),c:cum,g:x}});
  const tip=q=>`${fmtDate(q.g.m.date,true)} ${T("mot","vs")} ${q.g.m.opp||"–"}: ${q.g.pts} p (${T("totalt","yht.")} ${q.c})`;
  return `<svg class="pchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T("Poäng under säsongen","Pisteet kauden aikana")}">
    <line x1="${L}" y1="${H-B}" x2="${W-R}" y2="${H-B}" class="ax"/><line x1="${L}" y1="${Tp}" x2="${W-R}" y2="${Tp}" class="gr"/>
    <text x="${L-6}" y="${H-B+4}" class="tk" text-anchor="end">0</text><text x="${L-6}" y="${Tp+4}" class="tk" text-anchor="end">${max}</text>
    <text x="${L}" y="${H-4}" class="tk">${esc(fmtDate(games[0].m.date,true))}</text><text x="${W-R}" y="${H-4}" class="tk" text-anchor="end">${esc(fmtDate(games[games.length-1].m.date,true))}</text>
    <polyline points="${pts.map(q=>q.x.toFixed(1)+","+q.y.toFixed(1)).join(" ")}" class="ln"/>
    ${pts.map(q=>`<g class="pt"><circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="11" class="hit"><title>${esc(tip(q))}</title></circle><circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${q.g.pts?4:3}" class="${q.g.pts?"on":"off"}"/></g>`).join("")}
  </svg>`;
}
function streaks(games){
  let cur_=0,best=0,run=0;games.forEach(x=>{run=x.pts>0?run+1:0;best=Math.max(best,run)});
  for(let i=games.length-1;i>=0&&games[i].pts>0;i--)cur_++;
  const top=games.reduce((b,x)=>!b||x.pts>b.pts?x:b,null);
  return {cur:cur_,best,top};
}
function viewPlayer(p){
  const s=cur(),games=playerGames(p),fl=filterLabel(true);
  const tot=computeStats(fMatches()).find(x=>x.p.id===p.id);
  /* Roller: utespelare och/eller målvakt, efter matcherna (utan matcher efter positionen) */
  const sk=isSkater(tot),gkR=isGoalie(tot),dual=sk&&gkR&&tot.gp>0&&tot.gdr>0;
  const skG=games.filter(x=>!x.gkr),gkG=games.filter(x=>x.gkr);
  const kpi=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const back=`<button class="link" data-a="p-back">${ic("back")}${T("Tillbaka","Takaisin")}</button>`;
  const fdp=S.adv&&!(gkR&&!sk)?playerFD(p):null;
  const role=dual?T("Utespelare och målvakt","Kenttäpelaaja ja maalivahti"):gkR&&!sk?T("Målvakt","Maalivahti"):fdp?FD_L()[fdp]:T("Utespelare","Kenttäpelaaja");
  const hd=head(`#${esc(p.nr)} ${esc(p.name)}`,esc([s.lag,role,s.sasong].filter(Boolean).join(" · ")),fl,{logo:ownName(s),copy:false});
  const cards=[],h2=(t,n)=>dual?`<h2>${t} <span class="mu">· ${n} ${n===1?T("match","ottelu"):T("matcher","ottelua")}</span></h2>`:"";
  if(dual)cards.push(`<div class="card"><div class="kpis">${kpi(tot.tgp,T("Matcher","Ottelut"))}${kpi(tot.gp,T("Utespelare","Kenttäp."))}${kpi(tot.gdr,T("Målvakt","Maalivahti"))}${kpi(tot.pts+tot.gpts,T("Poäng","Pisteet"))}</div></div>`);
  if(sk){
    const st=streaks(skG),ppPts=computeStats(fMatches(),"pp").find(x=>x.p.id===p.id),ppTot=ppPts?ppPts.pts:0;
    const rank=!dual&&s.tpSeries&&s.tpSeries.length&&p.tpid?seriesRankOf(p.tpid,"pts"):null;
    cards.push(`<div class="card">${h2(T("Som utespelare","Kenttäpelaajana"),tot.gp)}<div class="kpis">${kpi(tot.gp,T("Matcher","Ottelut"))}${kpi(tot.g,T("Mål","Maalit"))}${kpi(tot.a,T("Assist","Syötöt"))}${kpi(tot.pts,T("Poäng","Pisteet"))}</div>
      <p class="note">${avg(tot.pts,tot.gp)} ${T("poäng per match","pistettä per ottelu")} · ${tot.u} ${T("utv.min","jäähymin")}${s.pm?" · +/- "+fmtPM(tot.pm):""}${ppTot?` · ${ppTot} ${T("poäng i powerplay","ylivoimapistettä")}`:""}${rank?` · ${T("poäng i serien","pisteissä sarjassa")}: ${rank.rank}/${rank.of}`:""}</p></div>`);
    if(skG.length)cards.push(`<div class="card"><h2>${T("Poäng under säsongen","Pisteet kauden aikana")}${dual?` <span class="mu">· ${T("som utespelare","kenttäpelaajana")}</span>`:""}</h2>${pointsChart(skG)}
      <p class="note">${T("Poängsvit nu","Pisteputki nyt")}: <b>${st.cur}</b> ${st.cur===1?T("match","ottelu"):T("matcher","ottelua")} · ${T("längsta","pisin")}: <b>${st.best}</b>${st.top&&st.top.pts?` · ${T("bästa match","paras ottelu")}: <b>${st.top.g}+${st.top.a}</b> ${T("mot","vastaan")} ${esc(st.top.m.opp||"–")}`:""}</p></div>`);
  }
  if(gkR){
    const extra=[tot.gpts?`${tot.gg}+${tot.gas} ${T("poäng","pistettä")}`:"",tot.gu?`${tot.gu} ${T("utv.min","jäähymin")}`:"",tot.gdr>tot.ggp?`${tot.gdr-tot.ggp} ${T("som reserv","varalla")}`:""].filter(Boolean);
    cards.push(`<div class="card">${h2(T("Som målvakt","Maalivahtina"),tot.gdr||tot.ggp)}<div class="kpis">${kpi(tot.ggp,T("I mål","Maalissa"))}${kpi(tot.gw,T("Vinster","Voitot"))}${kpi(fmtPct(tot.pct),T("Rädd%","Torj%"))}${kpi(Math.round(tot.gsec/60)||"–",T("Minuter","Minuutit"))}</div>
      <p class="note">${tot.sv||!tot.gga?tot.sv:"–"} ${T("räddningar","torjuntaa")} · ${tot.gga} ${T("insläppta","päästettyä")} · ${avg(tot.gga,tot.ggp)} ${T("insläppta per match","päästettyä per ottelu")}${extra.length?" · "+extra.join(" · "):""}</p></div>`);
  }
  const res=x=>x.sc?(x.sc[0]>x.sc[1]?"W":x.sc[0]<x.sc[1]?"L":"T"):"";
  const tr=(x,cells,sub)=>`<tr class="tap" data-a="pm-open" data-id="${esc(x.m.id)}"><td><span>${esc(cap1(fmtDate(x.m.date,true)))}</span><br><small class="mu">${esc(x.m.opp||"–")}${sub?" · "+sub:""}</small></td><td>${x.sc?`<span class="res ${res(x)} rs2">${x.sc[0]}–${x.sc[1]}</span>`:"–"}</td>${cells.map((v,i)=>`<td class="${i===2?"b":""}">${v}</td>`).join("")}</tr>`;
  const skRow=x=>tr(x,[x.g||"–",x.a||"–",x.pts||"–",x.u||"–"]);
  /* Målvakt: räddningar och minuter finns bara med protokoll. Uppställd men inte i mål = reserv. */
  const gkRow=x=>{const q=x.gk;if(!q)return tr(x,["–","–","–","–"],T("reserv","varalla"));
    const known=q.sv!=null;return tr(x,[known?q.sv:"–",q.ga!=null?q.ga:"–",known?fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1):"–",q.sec!=null?Math.round((q.sec||0)/60):"–"],x.pts||x.u?[x.pts?x.g+"+"+x.a+" p":"",x.u?x.u+" min":""].filter(Boolean).join(", "):"")};
  const thSk=[T("Mål","M"),T("Ass","S"),"P",T("Utv","RM")],thGk=[T("Rädd","Torj"),T("Insl","PM"),"%","Min"];
  const table=(title,list,row,th)=>`<div class="card"><h2>${title}</h2><table class="pt pg"><thead><tr><th>${T("Match","Ottelu")}</th><th>${T("Res","Tulos")}</th>${th.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${list.slice().reverse().map(row).join("")}</tbody></table></div>`;
  if(!games.length)cards.push(`<div class="card empty">${T("Inga matcher i filtret.","Ei otteluita suodattimessa.")}</div>`);
  else if(dual){
    if(skG.length)cards.push(table(T("Matcher som utespelare","Ottelut kenttäpelaajana"),skG,skRow,thSk));
    if(gkG.length)cards.push(table(T("Matcher som målvakt","Ottelut maalivahtina"),gkG,gkRow,thGk));
  }else cards.push(gkR&&!sk?table(T("Match för match","Ottelu ottelulta"),games,x=>x.gkr?gkRow(x):skRow(x),thGk):table(T("Match för match","Ottelu ottelulta"),games,skRow,thSk));
  if(games.length){const ac=advPlayerCards(p,fMatches());if(S.adv)cards.push(...ac);else if(ac.length)cards.push(advLink())}
  if(!S.shot)cards.push(scoutSection(p));
  const body=`<div class="teamwrap">${hd}<div class="teambody">${cards.join("")}</div></div>`;
  if(S.shot)return body+shotHint();
  return back+filterCtrls()+body;
}
function viewLista(){
  const s=cur();if(!s)return emptyState();
  if(view()==="tabell")return viewTable();
  if(view()==="serie")return viewSeries();
  if(view()==="mv")return viewGoalies();
  if(view()==="team")return viewTeam();
  const k=statKey(),rows=leaderboard(),sit=fsit();
  const showRank=!sit&&s.tpSeries&&s.tpSeries.length&&S.fper==="all"&&ftype()!=="tr"&&ftype()!=="cup"&&SKEY[k];
  const cols=[["gp",T("M","O")],["g",T("Mål","M")],["a",T("Ass","S")],["pts","P"]];if(!sit){cols.push(["u",T("Utv","RM")]);if(s.pm)cols.push(["pm","+/-"])}
  const tmpl="26px 28px minmax(0,1fr) "+cols.map(c=>c[0]==="pts"||c[0]==="pm"?"38px":"34px").join(" ");
  const fmt=(c,v)=>c==="pm"?fmtPM(v):(v||"–");
  const hd=`<div class="row head"><div>#</div><div>Nr</div><div class="nm nmh">${T("Spelare","Pelaaja")}</div>${cols.map(([c,t])=>c==="gp"?`<div>${t}</div>`:hcell(c,t,k)).join("")}</div>`;
  const empty=s.matches.length?(fMatches().length?T("Ingen statistik i den här listan ännu.","Tässä listassa ei ole vielä tilastoja."):T("Inga matcher matchar filtret.","Suodatinta vastaavia otteluita ei ole.")):s.tp?T("Inga matcher ännu. Tryck på ↻ uppe till höger för att hämta.","Ei otteluita vielä. Hae ne painamalla ↻ oikealla ylhäällä."):players.length?T("Inga matcher ännu. Lägg till en under Matcher.","Ei otteluita vielä. Lisää ottelu kohdassa Ottelut."):T("Inga spelare ännu. Lägg till dem under Spelare.","Ei pelaajia vielä. Lisää ne kohdassa Pelaajat.");
  const rk=r=>{if(!showRank)return "";const x=seriesRankOf(r.p.tpid,k);return x?`<small class="srk">${esc(rankText(x))}</small>`:""};
  const body=rows.length?rows.map(r=>`<div class="row tap" data-a="p-open" data-id="${esc(r.p.id)}"><div class="rk ${r.rank<=3?"r"+r.rank:""}">${r.rank}</div><div class="mu">${esc(r.p.nr)}</div><div class="nm"><span>${esc(r.p.name)}</span>${rk(r)}</div>${cols.map(([c])=>`<div class="${c===k?"hl":(r[c]||c==="pm"?"":"mu")}${c==="gp"?" gpc":""}">${fmt(c,r[c])}</div>`).join("")}</div>`).join("")
    :`<div class="empty">${empty}</div>`;
  const card=`${banner()}<div class="table" style="--cols:${tmpl}">${hd}${body}</div>`;
  if(S.shot)return card+shotHint();
  const segs=[["pts",T("Poäng","Pisteet")],["g",T("Mål","Maalit")],["a",T("Assist","Syötöt")]];if(!sit){segs.push(["u",T("Utv","Jäähyt")]);if(s.pm)segs.push(["pm","+/-"])}
  return viewSwitch()+levelInfo(s,true)+statSeg(segs,k)+filterCtrls({sit:true,top:true})+card;
}
function chip(p,o){return `<button class="chip ${o.sel?"sel":""} ${o.lock?"lock":""}" data-a="${o.act}" data-id="${esc(p.id)}" aria-pressed="${!!o.sel}" ${o.lock?"disabled":""}><b>${esc(p.nr)}</b><span>${esc(short(p.name))}</span></button>`}
function conflictCards(){
  const s=cur();
  return S.conflicts.map((c,i)=>{
    if(c.sid!==s.id||!s.tp)return "";
    const m=s.matches.find(x=>x.id===c.mid);if(!m)return "";
    const g=c.g,home=g.HomeTeam===s.tp.tid,opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;
    const tpRes=c.nores?"":c.res?` (${home?g.HomeGoals:g.AwayGoals}–${home?g.AwayGoals:g.HomeGoals})`:` (${home?g.HomeGoals:g.AwayGoals}–${home?g.AwayGoals:g.HomeGoals})`;
    const mine=`${m.opp?T("mot ","vastaan ")+esc(m.opp):T("utan motståndare","ilman vastustajaa")}, ${fmtScore(score(m))}`;
    const btn=(v,t,p)=>`<button class="btn small ${p?"primary":""}" data-a="cf" data-i="${i}" data-v="${v}">${t}</button>`;
    return `<div class="card editor"><h2>${T("Välj vilken match som gäller","Valitse, mikä ottelu on oikea")}</h2>
      <p style="margin:0 0 6px"><b>${esc(cap1(fmtDate(normDate(g.GameDate),true)))}</b>: ${T("tulospalvelu har en match mot","tulospalvelussa on ottelu vastaan")} <b>${esc(opp)}</b>${tpRes}.</p>
      <p class="note" style="margin:0 0 10px">${T("Du har redan en egen match samma dag","Sinulla on jo oma ottelu samana päivänä")} (${mine}).</p>
      <div class="rowbtns">${c.nores||c.res?btn("link",T("Samma match, koppla ihop","Sama ottelu, yhdistä"),1)+btn("both",T("Olika matcher","Eri ottelut"))
        :btn("tp",T("Använd tulospalvelus","Käytä tulospalvelun"),1)+btn("mine",T("Behåll min","Pidä oma"))+btn("both",T("Olika matcher","Eri ottelut"))}</div>
      <p class="note" style="margin:0">${c.nores||c.res?T("Koppla ihop: din match behåller resultat och spelare och knyts till matchen i schemat.","Yhdistä: ottelusi säilyttää tuloksen ja pelaajat ja liitetään otteluohjelman otteluun.")
        :T("Använd tulospalvelus: din egen match tas bort. Behåll min: matchen från tulospalvelu hämtas inte.","Käytä tulospalvelun: oma ottelusi poistetaan. Pidä oma: tulospalvelun ottelua ei haeta.")}</p></div>`;
  }).join("");
}
/* Matchrad i liiga-stil: datum | hemmalag | resultat | bortalag. Matcher utan protokoll (egna matcher)
   visas med vårt lag som hemmalag. */
function gameSides(m){
  const s=cur(),sh=m.sheet,us=ownName(s);
  return sh&&sh.h?{h:sh.h,a:sh.a,home:!!sh.home}:{h:us,a:m.opp||"–",home:true};
}
function gameRow(m){
  const x=gameSides(m),sc=score(m),d=fmtDay(m.date),t=mtype(m);
  const hs=sc?(x.home?sc[0]:sc[1]):null,as=sc?(x.home?sc[1]:sc[0]):null;
  const r=sc?(sc[0]>sc[1]?"W":sc[0]<sc[1]?"L":"T"):"",rl={W:T("V","V"),T:T("O","T"),L:T("F","H")}[r];
  const ft=m.sheet&&m.sheet.ft,ot=ft===2?T("FL","JA"):ft===3?T("SL","VL"):"";
  const side=(n,us,cls)=>`<div class="t ${cls}${us?" us":""}">${logo(n)}<span>${esc(n)}</span></div>`;
  const sub=[t!=="serie"?`<span class="tag">${esc(MT()[t][0])}</span>`:"",m.small?`<span class="tag">${T("Smålag","Pienpeli")}</span>`:"",r?`<span class="res ${r}">${rl}</span>`:"",ot?`<span class="ot">${ot}</span>`:""].filter(Boolean).join(" ");
  return `<button class="gm" data-a="m-open" data-id="${esc(m.id)}"><div class="gd"><b>${esc(d.d)}</b>${esc(d.w)}</div>${side(x.h,x.home,"h")}<div class="sc"><b>${sc?hs+"–"+as:"–"}</b>${sub?`<small>${sub}</small>`:""}</div>${side(x.a,!x.home,"a")}</button>`;
}
function viewMatches(){
  const s=cur();if(!s)return emptyState();
  if(S.mform)return viewMatchForm();
  const m=S.mid&&matchOf(S.mid);if(m)return viewMatch(m);
  if(S.link)return linkCard();
  const up=S.up!=null&&upcoming()[S.up];
  if(up)return `<button class="link" data-a="up-back">${ic("back")}${T("Alla matcher","Kaikki ottelut")}</button>`+previewCard(up,false,true);
  const ms=sortedMatches();let mon="",list="";
  ms.forEach(m=>{const k=String(m.date||"").slice(0,7);if(k!==mon){if(list)list+="</div>";mon=k;list+=`<div class="mon">${esc(m.date?fmtMonth(m.date):T("Utan datum","Ei päivämäärää"))}</div><div class="list">`}list+=gameRow(m)});
  if(list)list+="</div>";
  const when=s.tpAt?new Date(s.tpAt).toLocaleString(loc(),{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";
  const status=s.tp?`<span class="count">${S.sync?esc(S.sync.msg):when?T("Hämtat ","Haettu ")+esc(when):""}</span>`:"";
  const addBtn=`<button class="btn small" data-a="m-new">${ic("plus")}${s.tp?T("Egen match","Oma ottelu"):T("Ny match","Uusi ottelu")}</button>`;
  const intro=!players.length&&!s.tp?`<div class="card empty">${T("Lägg först till spelare under Spelare.","Lisää ensin pelaajat kohdassa Pelaajat.")}</div>`:"";
  const none=`<div class="card empty">${s.tp?T("Inga spelade matcher ännu.","Ei pelattuja otteluita vielä."):T("Inga matcher ännu.","Ei otteluita vielä.")}</div>`;
  return `${conflictCards()}${levelInfo(s,true)}${!s.tp&&!s.matches.length?tpCard():""}${scheduleCard()}${intro}
    <div class="sechead"><h3>${T("Spelade matcher","Pelatut ottelut")}</h3>${players.length||s.tp?addBtn:""}</div>${status?`<p class="note info1">${status}</p>`:""}
    ${list||none}`;
}
function viewMatchForm(){
  const f=S.mform,s=cur(),m=f.id?matchOf(f.id):null,fromTp=!!(m&&m.gid);
  const opps=uniq(s.matches.map(x=>x.opp));
  const last=sortedMatches().find(x=>x.id!==f.id&&x.players.length);
  const pick=players.filter(p=>!p.hide||f.sel.includes(p.id));
  return `<button class="link" data-a="mf-cancel">${ic("back")}${T("Avbryt","Peruuta")}</button>
  <div class="card"><h2>${f.id?T("Ändra match","Muokkaa ottelua"):T("Ny match","Uusi ottelu")}</h2>
    ${fromTp?`<p style="margin:0 0 10px"><b>${esc(cap1(fmtDate(f.date)))}</b><br>${T("Mot","Vastaan")} ${esc(f.opp)}</p>`
    :`<div class="fields">
      <label>${T("Datum","Päivämäärä")}<input class="in" type="date" id="mf-date" value="${esc(f.date)}"></label>
      <label>${T("Motståndare","Vastustaja")}<input class="in" type="text" id="mf-opp" list="opps" value="${esc(f.opp)}" placeholder="${T("Valfritt","Valinnainen")}" autocomplete="off"></label>
      <label class="wide">${T("Typ","Tyyppi")}<select class="in" id="mf-type">${["tr","cup"].map(t=>`<option value="${t}" ${f.type===t?"selected":""}>${MT()[t][0]}</option>`).join("")}</select></label></div>
    <datalist id="opps">${opps.map(o=>`<option value="${esc(o)}">`).join("")}</datalist>`}
    <h3 class="sec">${T("Slutresultat","Lopputulos")}</h3>
    ${m&&Array.isArray(m.ores)?`<p style="margin:0"><b>${m.ores[0]}–${m.ores[1]}</b></p><p class="note" style="margin:4px 0 0">${T("Officiellt resultat från tulospalvelu.","Virallinen tulos tulospalvelusta.")}</p></div>`:`
    <p class="note" style="margin:0 0 8px">${T("Behövs inte om ni lägger in målen ett och ett.","Ei tarvita, jos kirjaatte maalit yksitellen.")}</p>
    <div class="fields"><label>${T("Egna mål","Omat maalit")}<input class="in" id="mf-rf" type="number" inputmode="numeric" min="0" max="99" value="${esc(f.rf)}"></label>
    <label>${T("Insläppta","Päästetyt")}<input class="in" id="mf-ra" type="number" inputmode="numeric" min="0" max="99" value="${esc(f.ra)}"></label></div></div>`}
  <div class="card"><div class="cardhead"><h2>${T("Spelare i matchen","Ottelun pelaajat")}</h2><span class="count">${f.sel.length} ${T("valda","valittu")}</span></div>
    <p class="note" style="margin:0 0 10px">${T("Tryck på alla som spelade.","Napauta kaikkia, jotka pelasivat.")}</p>
    <div class="rowbtns">${m&&m.small?`<button class="btn small primary" data-a="mf-lu" ${S.lu?"disabled":""}>${S.lu?T("Hämtar…","Haetaan…"):T("Hämta laguppställningen","Hae kokoonpano")}</button>`:""}<button class="btn small" data-a="mf-all">${T("Välj alla","Valitse kaikki")}</button><button class="btn small" data-a="mf-none">${T("Rensa","Tyhjennä")}</button>${last?`<button class="btn small" data-a="mf-last" data-id="${esc(last.id)}">${T("Samma som förra matchen","Sama kuin edellisessä")}</button>`:""}</div>${f.note?`<p class="note info1" role="status" style="margin:0 0 10px"><b>${esc(f.note)}</b></p>`:""}
    <div class="grid">${pick.map(p=>chip(p,{sel:f.sel.includes(p.id),act:"mf-tog"})).join("")}</div></div>
  ${f.sel.length?`<div class="card"><div class="cardhead"><h2>${T("Målvakt i matchen","Maalivahti ottelussa")}</h2><span class="count">${f.gk.filter(id=>f.sel.includes(id)).length} ${T("valda","valittu")}</span></div>
    <p class="note" style="margin:0 0 10px">${T("Tryck på den som stod i mål. Matchen räknas då i målvaktsstatistiken.","Napauta pelaajaa, joka pelasi maalissa. Ottelu lasketaan silloin maalivahtitilastoihin.")}</p>
    <div class="grid">${f.sel.map(pById).filter(Boolean).sort(nrCmp).map(p=>chip(p,{sel:f.gk.includes(p.id),act:"mf-gk"})).join("")}</div></div>`:""}
  <div class="savebar"><button class="btn primary" data-a="mf-save">${f.id?T("Spara ändringar","Tallenna muutokset"):T("Spara","Tallenna")}</button></div>`;
}
