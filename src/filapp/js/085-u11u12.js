/* ---------- U11–U12: spelarstatistik ur laguppställningen ----------
   Förbundet döljer matchprotokollen för U11–U12 (DeniedStats, getgamereportdata ger null), men matchens
   laguppställning (getsummary) har mål, assist, utvisningsminuter, insläppta och räddningar per spelare.
   Kontrollerat 2026-12-23 (säsongen 2026–27, 25 serier, 300 matcher): summan av spelarnas mål = det
   officiella resultatet i 297 av 300. Leijonat TV:s händelser gav samma mål och assist för alla
   5 550 spelarrader i de matcher som gick att jämföra. Tidigare säsonger: laguppställningen saknas för
   upp till hälften av matcherna.
   Regler (hellre ingen statistik än fel statistik):
   - Siffrorna används bara om spelarnas mål tillsammans är exakt lagets officiella mål. Annars blir
     matchen en resultatmatch (tpResultGame), där spelare och mål kan fyllas i för hand.
   - m.box = [{pid,g,a,u}] är spelarnas siffror i matchen (computeStats använder dem i stället för
     händelserna). m.ores = det officiella resultatet.
   - Målvakter: insläppta bara om de stämmer med resultatet, räddningar bara om laget har några
     inrapporterade. Vinst bara när en målvakt stod i mål. Minuter finns inte.
   - Tidslinjen (när målen gjordes och vem som assisterade till vilket mål) kommer från Leijonat TV, och
     bara om den ger exakt samma mål och assist per spelare för båda lagen.
   - Utvisningar: 1 = en vanlig utvisning (1 min). På liten plan byts spelaren bara ut, så matcherna räknas
     inte i powerplay, boxplay eller utvisningar per typ. */
const LTV_PEN_EN={"kampitus":"Tripping","sääntöjen vastainen taklaus":"Illegal Hit","koukkaaminen":"Hooking","huitominen":"Slashing","estäminen":"Interference on Skater","kiinnipitäminen":"Holding",
  "poikittainen maila":"Cross-Checking","väkivaltaisuus":"Roughing","korkea maila":"High Sticking","epäurheilijamainen käytös":"Unsportsmanlike conduct","liian monta pelaajaa jäällä":"Too Many Players",
  "laitataklaus":"Boarding","kyynärpäätaklaus":"Elbowing","joukkuerangaistus":"Bench Minor","pään tai niskan alueelle kohdistuva taklaus":"Checking to the Head or Neck","polvitaklaus":"Kneeing",
  "mailasta kiinnipitäminen":"Holding the Stick","ryntäys":"Charging","selästä taklaaminen":"Checking from Behind","pelin viivyttäminen":"Delay of Game","sopimaton käytös tuomaristoa kohtaan":"Abuse of Officials",
  "potkaiseminen":"Kicking","tappelu":"Fighting","leikkaaminen":"Clipping","keihästäminen":"Spearing","kiekon sulkeminen käteen":"Closing hand on puck"};
const ltvPenReason=n=>{const fi=String(n||"").trim(),k=fi.toLowerCase();return {fi,en:LTV_PEN_EN[k]||LTV_PEN_EN[k.split(" - ")[0]]||""}};

/* Ett lags siffror ur laguppställningen, eller null om målen inte stämmer med resultatet (gf–ga) */
function boxSide(roster,gf,ga){
  const n=v=>Number(v)||0,L=((roster||{}).Players||[]).filter(r=>n(r.PersonID)>0);
  if(!L.length||L.reduce((t,r)=>t+n(r.Goals),0)!==gf)return null;
  const P=L.map(r=>({id:n(r.PersonID),nr:n(r.JerseyNr),n:tpName(r.FirstName,r.LastName),mv:r.RoleAbbrv==="MV",role:r.RoleAbbrv,g:n(r.Goals),a:n(r.Assists),u:n(r.PenMin),ga:n(r.GA),sv:n(r.Saves)}));
  const mv=P.filter(p=>p.mv),inNet=mv.length===1?mv:mv.filter(p=>p.ga||p.sv);
  const known=inNet.length>0&&inNet.reduce((t,p)=>t+p.ga,0)===ga,sv=known?inNet.reduce((t,p)=>t+p.sv,0):0;
  return {P,sv:sv||null,pim:P.reduce((t,p)=>t+p.u,0),
    gk:known?inNet.map(p=>({id:p.id,nr:p.nr,n:p.n,ga:p.ga,sv:sv?p.sv:null,w:inNet.length===1&&gf>ga?1:0,sec:null})):[]};
}

/* Leijonat TV: en rättad händelse sparas som en ny och den gamla blir kvar. Samma lag, spelare och
   registreringstid = samma händelse, den senaste (högsta extId) gäller. */
function ltvDedup(evs,type){
  const M=new Map();
  (Array.isArray(evs)?evs:[]).forEach(e=>{
    if(!e||e.eventType!==type||(e.teamType!=="HOME"&&e.teamType!=="AWAY"))return;
    const k=e.teamType+"|"+((e.actionPlayer&&e.actionPlayer.extId)||"")+"|"+e.timeStamp,o=M.get(k);
    if(!o||Number(e.extId)>Number(o.extId))M.set(k,e);
  });
  return [...M.values()].sort((a,b)=>(Number(a.period)-Number(b.period))||(Number(a.timeInSecs)-Number(b.timeInSecs)));
}
/* Tidslinjen, eller null om målen och assisterna inte är exakt desamma som i laguppställningarna.
   Utvisningar: högst så många per spelare som laguppställningen anger. */
function ltvTimeline(evs,H,A){
  if(!H||!A)return null;
  const side=e=>e.teamType==="HOME"?"h":"a",pid=x=>Number(x&&x.extId)||0,R={h:new Map(H.P.map(p=>[p.id,p])),a:new Map(A.P.map(p=>[p.id,p]))};
  /* En rättad målskytt lämnar kvar det gamla målet på en spelare som inte har några mål i laguppställningen */
  const G=ltvDedup(evs,"GOAL").filter(e=>{const p=R[side(e)].get(pid(e.actionPlayer));return !p||p.g>0});if(!G.length)return null;
  const cnt=new Map(),inc=(sd,id,f)=>{const k=sd+id+f;cnt.set(k,(cnt.get(k)||0)+1)};
  const ev=[];let h=0,a=0;
  for(const e of G){
    const sd=side(e),sc=R[sd].get(pid(e.actionPlayer)),as=(e.assistingPlayers||[]).map(x=>R[sd].get(pid(x)));
    if(!sc||as.length>2||as.some(x=>!x))return null;
    inc(sd,sc.id,"g");as.forEach(x=>inc(sd,x.id,"a"));
    if(sd==="h")h++;else a++;
    const t=Number(e.timeInSecs)||0;
    ev.push({k:"g",t,p:Number(e.period)||1,s:sd,nr:sc.nr,n:sc.n,a1:as[0]?[as[0].nr,as[0].n]:null,a2:as[1]?[as[1].nr,as[1].n]:null,gt:"",sc:[h,a],key:"L"+sd+t+"-"+sc.id,ids:[sc.id,...as.map(x=>x.id)]});
  }
  for(const [sd,L] of [["h",H.P],["a",A.P]])for(const p of L)if((cnt.get(sd+p.id+"g")||0)!==p.g||(cnt.get(sd+p.id+"a")||0)!==p.a)return null;
  const P=ltvDedup(evs,"PENALTY"),nP=new Map(),used=new Map();
  P.forEach(e=>{const k=side(e)+pid(e.actionPlayer);nP.set(k,(nP.get(k)||0)+1)});
  P.forEach(e=>{
    const sd=side(e),id=pid(e.actionPlayer),p=R[sd].get(id),k=sd+id;if(id&&!p)return;
    if(p){if((used.get(k)||0)>=p.u)return;used.set(k,(used.get(k)||0)+1)}
    const d=Number(e.durationInSecs)||0,min=p&&nP.get(k)===1?p.u:d>=300?Math.round(d/60):1;
    ev.push({k:"u",t:Number(e.timeInSecs)||0,p:Number(e.period)||1,s:sd,nr:p?p.nr:0,n:p?p.n:"",min,r:ltvPenReason(e.name)});
  });
  return ev.sort((x,y)=>x.p-y.p||x.t-y.t);
}
/* Sändningen och händelserna till en match. null = Leijonat TV svarade inte (det stoppar inte hämtningen). */
async function ltvFetch(gid,season){
  try{
    const bs=await ltvGet("broadcast/",{"external-broadcast-id":gid,season,"page-size":24});
    const b=(Array.isArray(bs)?bs:[]).find(x=>String(x.extId)===String(gid)&&!x.cancelled);
    return b?{b,evs:await ltvGet("match-event",{"broadcast-id":b.id,"site-id":"FIHA"})}:{b:null,evs:[]};
  }catch(e){return null}
}
/* Matchen har egna uppgifter (spelare eller händelser som användaren fyllt i) */
const boxOwn=(s,m)=>!!m&&!m.box&&(m.players.length>0||[s.goals,s.ga,s.pens].some(L=>L.some(x=>x.mid===m.id)));

/* Lägger in matchen. Ger false (och ändrar inget) om lagets siffror inte stämmer med resultatet. */
function tpBoxGame(s,g,sum,lt,added){
  const tid=s.tp.tid,home=g.HomeTeam===tid,hg=Number(g.HomeGoals)||0,ag=Number(g.AwayGoals)||0;
  const H=boxSide(sum&&sum.HomeTeamGameRoster,hg,ag),A=boxSide(sum&&sum.AwayTeamGameRoster,ag,hg),O=home?H:A;
  if(!O)return false;
  const ids=new Map();
  for(const p of O.P){const q=tpPlayer(s,{tpid:p.id,nr:p.nr,name:p.n,role:p.role},added);if(q)ids.set(p.id,q.id);else if(p.g||p.a||p.u)return false}
  tpResultGame(s,g);
  const m=s.matches.find(x=>x.gid===g.GameID),keep=new Map();
  [...s.goals,...s.ga].filter(x=>x.mid===m.id&&x.k&&x.ice.length).forEach(x=>keep.set(x.k,x.ice));
  ["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==m.id));
  delete m.nostats;delete m.res;delete m.bx;m.fp=tpFp(g);
  m.players=uniq([...ids.values()]);m.gkd=uniq(O.P.filter(p=>p.mv).map(p=>ids.get(p.id)).filter(Boolean));
  m.box=O.P.filter(p=>p.g||p.a||p.u).map(p=>({pid:ids.get(p.id),g:p.g,a:p.a,u:p.u}));
  m.gk=O.gk.filter(q=>ids.has(q.id)).map(q=>({pid:ids.get(q.id),sv:q.sv,ga:q.ga,w:q.w,sec:null}));
  const ev=ltvTimeline(lt&&lt.evs,H,A),own=home?"h":"a";
  (ev||[]).filter(e=>e.k==="g").forEach((e,i)=>{
    const ts=m.ts+e.t*1000+i,ice=keep.get(e.key)||[];
    if(e.s===own)s.goals.push({id:uid(),mid:m.id,k:e.key,scorer:ids.get(e.ids[0]),a1:ids.get(e.ids[1])||null,a2:ids.get(e.ids[2])||null,ice,ts});
    else s.ga.push({id:uid(),mid:m.id,k:e.key,ice,ts});
    delete e.ids;
  });
  const bs=tpSheetBasic(g,tid),n=bs.ps?bs.ps.n:0,tot=hg+"-"+ag,last=v=>[...Array(Math.max(1,n)).fill(""),v];
  m.sheet={...bs,v:TP_SHEET_V,box:1,pl:n&&Number(g.GameEffTime)>0?Number(g.GameEffTime)/n:0,small:g.SmallAreaGame?1:0,...(lt?{}:{tlx:1}),refs:[],ev:ev||[],
    ps:{n:Math.max(1,n),g:bs.ps?bs.ps.g:["",tot],sv:H&&A&&H.sv!=null&&A.sv!=null?last(H.sv+"-"+A.sv):[],pim:H&&A?last(H.pim+"-"+A.pim):[],pp:[],ppm:[]},
    gk:[["h",H],["a",A]].flatMap(([sd,X])=>X?X.gk.map(q=>({s:sd,nr:q.nr,n:q.n,sv:q.sv,ga:q.ga,w:q.w,sec:null})):[])};
  if(sum.slim)m.sheet.nn=1;
  const ss=lt&&lt.b&&Date.parse(lt.b.streamStart);
  if(lt)m.ltv=ss?{at:Date.now(),id:lt.b.id,v:LTV_V,t:ltvTimes(lt.evs,ss)}:{at:Date.now()};
  fixSeason(s);
  return true;
}
/* Bortkopplad match: siffrorna görs om till händelser som går att ändra. Utan tidslinje vet vi inte vilka
   mål assisterna hör till: de läggs på lagets mål i tur och ordning, så att spelarnas summor stämmer. */
function boxToEvents(s,m){
  if(!m.box)return;
  if(!s.goals.some(x=>x.mid===m.id)){
    const G=m.box.flatMap(b=>Array(b.g).fill(0).map(()=>({id:uid(),mid:m.id,scorer:b.pid,a1:null,a2:null,ice:[],ts:m.ts})));
    m.box.flatMap(b=>Array(b.a).fill(b.pid)).forEach(pid=>{const g=G.find(x=>!x.a1&&x.scorer!==pid)||G.find(x=>x.a1&&!x.a2&&x.scorer!==pid&&x.a1!==pid);if(g){if(g.a1)g.a2=pid;else g.a1=pid}});
    s.goals.push(...G);
    for(let i=0;i<((m.ores||[])[1]||0);i++)s.ga.push({id:uid(),mid:m.id,ice:[],ts:m.ts});
  }
  m.box.filter(b=>b.u).forEach(b=>s.pens.push({id:uid(),mid:m.id,pid:b.pid,min:b.u,ts:m.ts}));
  if(Array.isArray(m.ores))m.res=m.ores.slice();
  delete m.box;delete m.ores;
}

/* ---------- smålagsspel utan statistik ----------
   U11–U12-lagen spelar en del matcher på liten plan (SmallAreaGame, t.ex. 3 mot 3). Nästan inga av dem
   avslutas i tulospalvelu (39 av 1 347 hösten 2026): inga målskyttar, ofta inget resultat. Siffrorna som
   ibland står där är sällan mål (summan är oftast 2, 3 eller 4), så de används inte. Matchen läggs in
   som en schemamatch (nores) med m.small=1 när den spelats, och användaren fyller i resten.
   Den räknas i statistiken först när något är ifyllt. Avslutas den senare i tulospalvelu
   (GameStatus 2) behandlas den som andra matcher. */
const smallOwn=(s,m)=>Array.isArray(m.res)||boxOwn(s,m);
/* Spelad: datumet har passerat, eller matchen började för minst 90 minuter sedan */
function smallOver(g){
  if(!g.SmallAreaGame||g.DeniedResults)return false;
  const d=normDate(g.GameDate),n=today();
  return d<n||d===n&&Date.parse(d+"T"+(g.GameTime||"23:59:00"))+90*6e4<Date.now();
}
/* Knappen "Hämta laguppställningen" i formuläret: tulospalvelu har ofta uppställningen även när
   matchen saknar resultat. Fyller i spelare och målvakter, inget sparas förrän användaren sparar.
   Beskedet visas i formuläret (f.note): en toast skulle täcka Spara-knappen. */
async function lineupFill(){
  const f=S.mform,s=cur(),m=f&&f.id&&matchOf(f.id);
  if(!m||!m.gid||!m.sheet||!s.tp||S.lu)return;
  S.lu=true;f.note="";render(true);let R=null;
  try{const x=await tp("game/helpers/getsummary",{gameid:m.gid,season:s.tp.season,subSerieId:s.tp.ssid,gamelength:0});R=((x&&x[m.sheet.home?"HomeTeamGameRoster":"AwayTeamGameRoster"])||{}).Players||[]}catch(e){}
  S.lu=false;
  if(S.mform!==f||cur()!==s){render();return}
  if(!R)f.note=T("Kunde inte hämta laguppställningen. Försök igen.","Kokoonpanoa ei voitu hakea. Yritä uudelleen.");
  else if(!R.length)f.note=T("Tulospalvelu har ingen laguppställning för matchen.","Tulospalvelussa ei ole kokoonpanoa tälle ottelulle.");
  else{
    const L=R.map(r=>({r,p:tpPlayer(s,{tpid:r.PersonID,nr:r.JerseyNr,name:tpName(r.FirstName,r.LastName),role:r.RoleAbbrv})})).filter(x=>x.p);
    f.sel=uniq(L.map(x=>x.p.id));f.gk=uniq(L.filter(x=>x.r.RoleAbbrv==="MV").map(x=>x.p.id));
    persist();sync();f.note=T(f.sel.length+" spelare ifyllda. Ta bort dem som inte spelade och spara.",f.sel.length+" pelaajaa lisätty. Poista ne, jotka eivät pelanneet, ja tallenna.");
  }
  render(true);
}
