/* ---------- motståndaren i alla sina matcher, och seriens spelarlista ----------
   Matchregistret (075-register.js) har alla lags matcher i serien. De läggs in i ett tillfälligt lag
   (teamSeason) med samma kod som våra egna matcher, så att reglerna är desamma. Inget av det sparas, utom
   seriens färdiga spelarlista (s.tpSeries), som i de serier där förbundet publicerar den själv.
   Utan register visas ingenting av det här, och appen ser ut som förut. */
const serCalc=s=>!!(s&&s.tp&&(s.tpLevel==="proto"||s.tpLevel==="res")&&regOn&&canUnzip()&&(s.tpAll||[]).some(x=>x.i));
const serFp=s=>(s.tpAll||[]).length+":"+(s.tpAll||[]).reduce((t,x)=>t+x.hg*3+x.ag*7+(x.i||0)%997,0);
/* Uppackade matcher ur registret. want = seriens spelade matcher (s.tpAll) som ska vara med. Saknas några,
   eller är resultatet ändrat, hämtar Workern dem från tulospalvelu (tre åt gången, högst 60).
   U11–U12 (night): protokollet är dolt, så Workern kan inte hämta matchen på begäran, bara nattjobbet. */
async function regGames(season,q,want,msg,night){
  const M=await regMatches({season,...q}),fp=x=>["2",x.hg,x.ag,x.f].join("-");
  const ask=night?[]:want.filter(x=>x.i&&(!M.has(x.i)||M.get(x.i).fp!==fp(x))).slice(0,60),tot=ask.length;let k=0;
  if(regOn)await Promise.all([1,2,3].map(async()=>{for(let x;(x=ask.shift());){const r=await regMatch(season,{GameID:x.i,GameStatus:2,HomeGoals:x.hg,AwayGoals:x.ag,FinishedType:x.f});if(r)M.set(r.gid,r);k++;if(msg&&tot>3)msg(k,tot)}}));
  const out=[],ids=new Set(want.map(x=>x.i)); /* träningsmatcher bara om serien själv är en träningsserie */
  for(const r of M.values()){if(r.tr&&!ids.has(r.gid))continue;const p=await regOpen(r);if(p)out.push(unpackGame(p))}
  return out.sort((a,b)=>String(a.g.GameDate).localeCompare(String(b.g.GameDate)));
}
/* Ett tillfälligt lag med lagets matcher. Spelarna heter "#12" tills namnen hämtats. */
function teamSeason(season,tid,games){
  const o={id:"_"+tid,lag:"",serie:"",sasong:"",tp:{season,tid},players:[],matches:[],goals:[],ga:[],pens:[],tpSkip:[],pm:false};
  withSeason(o,()=>games.forEach(u=>{
    if(u.g.HomeTeam!==tid&&u.g.AwayTeam!==tid)return;
    [u.sum.HomeTeamGameRoster,u.sum.AwayTeamGameRoster].forEach(R=>R.Players.forEach(r=>{r.FirstName="";r.LastName="#"+r.JerseyNr}));
    if(u.rep)tpImportGame(o,u.g,u.rep,u.sum,[]);
    else if(!tpBoxGame(o,u.g,u.sum,u.lt||null,[]))tpResultGame(o,u.g);
  }));
  return o;
}
/* Namn på spelar-ID: lagets trupp, och för dem som inte står där (lånade spelare) en match de spelat */
async function pidNames(season,serieId,tid,pids,games){
  const N=new Map(),put=L=>(L||[]).forEach(p=>{const id=p.PlayerID||p.PersonID,n=tpName(p.FirstName,p.LastName);if(id&&n)N.set(id,n)});
  if(serieId)try{put((await tp("helpers/getteamserieroster",{season,teamid:tid,serieId,lang:"fi"})).Players)}catch(e){}
  const at=u=>u.sum[u.g.HomeTeam===tid?"HomeTeamGameRoster":"AwayTeamGameRoster"].Players;
  for(let i=0,left;i<6&&(left=pids.filter(id=>!N.has(id))).length;i++){
    /* matchen där flest av dem spelade */
    let best=null,n=0;games.forEach(u=>{if(u.g.HomeTeam!==tid&&u.g.AwayTeam!==tid||u.used)return;const k=at(u).filter(r=>left.includes(r.PersonID)).length;if(k>n){n=k;best=u}});
    if(!best)break;best.used=1;
    try{const s=await tp("game/helpers/getsummary",{gameid:best.g.GameID,season,subSerieId:best.g.SubSerieID,gamelength:0,v:tpFp(best.g)});put(s.HomeTeamGameRoster&&s.HomeTeamGameRoster.Players);put(s.AwayTeamGameRoster&&s.AwayTeamGameRoster.Players)}catch(e){}
  }
  return N;
}

/* ---------- motståndaren inför matchen ---------- */
const OPP=new Map(); /* "säsong:lag" → {busy} eller {at, R, G, gk, top, n, all}. Bara under besöket. */
const oppTid=g=>{const t=g.ot||(tableRow(g.opp||(g.home?g.a:g.h))||{}).id;return Number(t)||0};
function oppData(g){
  const s=cur(),tid=s&&s.tp?oppTid(g):0;
  if(!tid||!regOn||!canUnzip())return null;
  const k=s.tp.season+":"+tid,o=OPP.get(k);
  if(!o||o.at&&Date.now()-o.at>TP_AUTO_MS)oppLoad(s,g,tid,k);
  return OPP.get(k);
}
async function oppLoad(s,g,tid,k){
  OPP.set(k,{busy:true});
  const done={at:Date.now()};
  try{
    const name=g.opp||(g.home?g.a:g.h),want=(s.tpAll||[]).filter(x=>x.h===name||x.a===name),{season}=s.tp;
    const games=await regGames(season,{tid},want,null,s.tpLevel==="res"),o=teamSeason(season,tid,games);
    const x=withSeason(o,()=>({R:teamStats(o.matches),G:gameStates(o.matches),st:computeStats(o.matches)}));
    if(x.R.gp){
      const id=r=>r.p.tpid,gk=x.st.filter(r=>r.ggp>0).sort((a,b)=>b.ggp-a.ggp||b.gsec-a.gsec).slice(0,3);
      const top=x.st.map(r=>({...r,g:r.g+r.gg,a:r.a+r.gas,n:r.tgp})).map(r=>({...r,pts:r.g+r.a})).filter(r=>r.pts>0).sort((a,b)=>b.pts-a.pts||b.g-a.g||a.n-b.n).slice(0,5);
      const ids=uniq([...gk,...top].map(id)).filter(Boolean),N=await pidNames(season,s.tp.serieId,tid,ids,games);
      const nm=r=>({nr:r.p.nr,name:N.get(id(r))||""});
      Object.assign(done,{R:x.R,G:x.G,gk:gk.map(r=>({...nm(r),gp:r.ggp,ga:r.gga,sv:r.sv,sh:r.gsh})),top:top.map(r=>({...nm(r),gp:r.n,g:r.g,a:r.a,pts:r.pts})),n:want.filter(w=>games.some(u=>u.g.GameID===w.i)).length,all:want.length});
    }
  }catch(e){}
  OPP.set(k,done);
  if(S.up!=null)render(true);
}
/* Insikter ur motståndarens egna matcher, bara när underlaget räcker */
function oppInsights(opp,o,A){
  const R=o.R,out=[],pc=(a,b)=>Math.round(a/b*100)+" %";
  if(!R||R.gp<3)return out;
  const f=maxPer(R.per,"f"),a=maxPer(R.per,"a");
  if(f&&f.tot>=8&&f.v/f.tot>=.4)out.push(T(`${opp} gör flest mål i ${perOrd(f.i)} (${f.v} av ${f.tot} den här säsongen).`,`${opp} tekee eniten maaleja ${perOrd(f.i)} (${f.v}/${f.tot} tällä kaudella).`));
  if(a&&a.tot>=8&&a.v/a.tot>=.4)out.push(T(`${opp} släpper in flest mål i ${perOrd(a.i)} (${a.v} av ${a.tot} den här säsongen).`,`${opp} päästää eniten maaleja ${perOrd(a.i)} (${a.v}/${a.tot} tällä kaudella).`));
  if(R.ppo>=10&&R.ppg/R.ppo>=.25)out.push(T(`${opp} har ett starkt powerplay: ${R.ppg} mål på ${R.ppo} tillfällen (${pc(R.ppg,R.ppo)}).`,`${opp} on vahva ylivoimalla: ${R.ppg} maalia ${R.ppo} ylivoimasta (${pc(R.ppg,R.ppo)}).`));
  if(R.pko>=10&&R.ppga/R.pko>=.25)out.push(T(`${opp} släpper in många mål i boxplay: ${R.ppga} på ${R.pko} tillfällen.`,`${opp} päästää paljon maaleja alivoimalla: ${R.ppga} maalia ${R.pko} alivoimasta.`));
  if(R.pimGames>=3&&A.pimGames>=3){const x=R.pim/R.pimGames,y=A.pim/A.pimGames;
    if(x>=y*1.3&&x-y>=2)out.push(T(`${opp} tar fler utvisningar än vi: ${dec1(x)} min per match under säsongen (vi ${dec1(y)}).`,`${opp} ottaa enemmän jäähyjä kuin me: ${dec1(x)} min/ottelu kaudella (me ${dec1(y)}).`))}
  const F=o.G&&o.G.first;
  if(F){const u=recN(F.us),n=u+recN(F.them);if(n>=5&&u/n>=.7)out.push(T(`${opp} har gjort första målet i ${u} av ${n} matcher.`,`${opp} on tehnyt avausmaalin ${u}/${n} ottelussa.`));}
  return out;
}
function oppCards(g,opp,A){
  const o=oppData(g);
  if(!o)return "";
  if(o.busy)return `<div class="card"><h2>${T(esc(opp)+" den här säsongen",esc(opp)+" tällä kaudella")}</h2><p class="note" style="margin:0">${T("Hämtar motståndarens matcher…","Haetaan vastustajan otteluita…")}</p></div>`;
  const R=o.R;if(!R)return "";
  const us=ownName(cur()),pc=v=>String(v).replace(".",",")+" %",p1=(a,b)=>b?Math.round(a/b*1000)/10:null,rows=[];
  /* mål per match står redan i kortet överst när båda lagen finns i tabellen */
  if(A.gp&&!tableRow(opp))rows.push([T("Mål per match","Maaleja / ottelu"),r1(A.gf/A.gp),r1(R.gf/R.gp),{f:dec1}],[T("Insläppta per match","Päästettyjä / ottelu"),r1(A.ga/A.gp),r1(R.ga/R.gp),{f:dec1,low:true}]);
  if(A.shotGames&&R.shotGames)rows.push([T("Skott per match","Laukauksia / ottelu"),r1(A.shots/A.shotGames),r1(R.shots/R.shotGames),{f:dec1}]);
  if(A.pimGames&&R.pimGames)rows.push([T("Utvisningsmin per match","Jäähymin / ottelu"),r1(A.pim/A.pimGames),r1(R.pim/R.pimGames),{f:dec1,low:true}]);
  if(A.ppo>=5&&R.ppo>=5)rows.push([T("Powerplay","Ylivoima"),p1(A.ppg,A.ppo),p1(R.ppg,R.ppo),{f:pc}]);
  if(A.pko>=5&&R.pko>=5)rows.push([T("Boxplay","Alivoima"),p1(A.pko-A.ppga,A.pko),p1(R.pko-R.ppga,R.pko),{f:pc}]);
  const per=R.per.map((x,i)=>x?[i<3?T((i+1)+". perioden",(i+1)+". erä"):T("Förlängning","Jatkoaika"),x.f,x.a]:null).filter(Boolean);
  const nm=q=>`#${esc(q.nr)} ${esc(q.name)}`;
  let html=`<div class="card"><h2>${T(esc(opp)+" den här säsongen",esc(opp)+" tällä kaudella")} <span class="mu">· ${R.gp} ${T(R.gp===1?"match":"matcher",R.gp===1?"ottelu":"ottelua")}</span></h2>
    ${rows.length?cmpHead(us,opp)+cmpRows(rows):""}${per.length?`<h3 class="sec2">${T("Mål per period","Maalit erittäin")}</h3>${cmpHead(opp,T("Motståndarna","Vastustajat"),true)}${cmpRows(per)}`:""}
    ${o.n<o.all?`<p class="note" style="margin:8px 0 0">${T(`${o.n} av ${o.all} matcher i serien är med.`,`Mukana ${o.n}/${o.all} sarjan ottelusta.`)}</p>`:""}</div>`;
  if(o.gk.length)html+=`<div class="card"><h2>${T("Målvakter","Maalivahdit")} <span class="mu">· ${esc(opp)}</span></h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>${T("Insl/m","PM/o")}</th><th>%</th></tr></thead><tbody>${o.gk.map(q=>`<tr><td>${nm(q)}</td><td>${q.gp}</td><td>${dec1(q.ga/q.gp)}</td><td>${q.sh?fmtPct(q.sv/q.sh):"–"}</td></tr>`).join("")}</tbody></table></div>`;
  if(o.top.length)html+=`<div class="card"><h2>${T("Flest poäng","Eniten pisteitä")} <span class="mu">· ${esc(opp)}</span></h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>${T("Mål","M")}</th><th>${T("Ass","S")}</th><th>P</th></tr></thead><tbody>${o.top.map(q=>`<tr><td>${nm(q)}</td><td>${q.gp}</td><td>${q.g}</td><td>${q.a}</td><td><b>${q.pts}</b></td></tr>`).join("")}</tbody></table></div>`;
  return html;
}

/* ---------- seriens spelarlista när förbundet inte publicerar den (U11–U13) ----------
   U13: ur protokollen. U11–U12: ur laguppställningarna, bara när ett lags mål stämmer med resultatet (tpBoxGame).
   Räknas ur alla lags matcher i serien. Har en spelare spelat för två lag i serien blir det en rad, som i
   förbundets egna listor, under laget med flest matcher. */
const SER={busy:null,msg:"",err:{}};
const serStale=s=>serCalc(s)&&s.tpSerFp!==serFp(s)&&!(Date.now()-(SER.err[s.id]||0)<6e4*10);
async function serLoad(s){
  if(SER.busy)return;
  SER.busy=s.id;SER.msg="";const show=()=>{if(view()==="serie"&&S.tab==="lista"&&cur()===s)render(true)};
  try{
    const {season,ssid,serieId}=s.tp,fp=serFp(s),all=s.tpAll||[];
    const games=(await regGames(season,{ssid},all,(k,n)=>{SER.msg=T(`Hämtar match ${k} av ${n}…`,`Haetaan ottelua ${k}/${n}…`);show()},s.tpLevel==="res")).filter(u=>u.g.SubSerieID===ssid);
    if(!games.length)throw new Error("tom");
    const names=new Map(),by=new Map(),used=new Map(); /* used: hur många av matchens två lag som har siffror */
    s.players.forEach(p=>{if(p.tpid)names.set(p.tpid,p.tpName||p.name)});
    const tids=uniq(games.flatMap(u=>[u.g.HomeTeam,u.g.AwayTeam])),abbr=new Map(games.flatMap(u=>[[u.g.HomeTeam,u.g.HomeTeamAbbrv],[u.g.AwayTeam,u.g.AwayTeamAbbrv]]));
    await pool(tids,3,async tid=>{
      const o=teamSeason(season,tid,games);o.matches.forEach(m=>{if(!m.nostats)used.set(m.gid,(used.get(m.gid)||0)+1)});
      const st=withSeason(o,()=>computeStats(o.matches)).filter(r=>r.p.tpid&&r.tgp);
      if(tid!==s.tp.tid){const N=await pidNames(season,serieId,tid,st.map(r=>r.p.tpid).filter(id=>!names.has(id)),games);N.forEach((n,id)=>{if(!names.has(id))names.set(id,n)})}
      st.forEach(r=>{const id=r.p.tpid;if(!by.has(id))by.set(id,[]);by.get(id).push({t:abbr.get(tid)||"",tid,gp:r.tgp,g:r.g+r.gg,a:r.a+r.gas,u:r.u+r.gu,nr:r.p.nr})});
    });
    s.tpSeries=[...by].map(([id,L])=>{L.sort((a,b)=>b.gp-a.gp);const sum=f=>L.reduce((t,x)=>t+x[f],0);return {id,n:names.get(id)||"#"+L[0].nr,t:L[0].t,tid:L[0].tid,gp:sum("gp"),g:sum("g"),a:sum("a"),u:sum("u"),pm:0,y:0,r:""}});
    const got=all.filter(x=>games.some(u=>u.g.GameID===x.i)).length;
    s.tpSerN=[all.filter(x=>used.get(x.i)===2).length,all.length];
    /* Saknas matcher provas det igen vid nästa besök i listan (tidigast om tio minuter) */
    if(got===all.length)s.tpSerFp=fp;else{s.tpSerFp="del";SER.err[s.id]=Date.now()}
    persist();
  }catch(e){SER.err[s.id]=Date.now()}
  SER.busy=null;SER.msg="";show();
}
/* Texten under listan, eller i stället för den medan den räknas */
function serNote(s){
  if(!s.tpSerFp)return "";
  const [n,all]=s.tpSerN||[0,0];
  return `<p class="note">${T("Förbundet publicerar ingen poängliga för serien, så den räknas ur alla lags matcher.","Liitto ei julkaise sarjan pistepörssiä, joten se lasketaan kaikkien joukkueiden otteluista.")}${n<all?" "+T(`${n} av ${all} matcher är med i sin helhet.`,`Kokonaan mukana ${n}/${all} ottelua.`)+(s.tpLevel==="res"?" "+T("I resten saknas spelarnas siffror för minst ett av lagen, eller så stämmer de inte med resultatet.","Muista puuttuvat ainakin toisen joukkueen pelaajatilastot, tai ne eivät täsmää tulokseen."):""):""}</p>`;
}
