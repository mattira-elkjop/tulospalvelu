/* ---------- tulospalvelu.leijonat.fi ----------
   Inget officiellt API, men öppna JSON-endpoints. Tjänsten skickar inga CORS-headers, så anropen går
   via en proxy (proxy/worker.js, driftsatt på adressen nedan, eller proxy/server.js lokalt). */
const TP_SITE="https://tulospalvelu.leijonat.fi/";
const TP_DEFAULT_PROXY="https://tulospalvelu-proxy.matti-rantakangas.workers.dev/";
const TP_RECENT_DAYS=3;
/* Fingeravtryck för en match i spelschemat: ändras det hämtas protokollet om. */
const tpFp=g=>[g.GameStatus,g.HomeGoals,g.AwayGoals,g.FinishedType].join("-");
/* Version till Workerns cache: nya matcher och kontroller får ny version varje timme, äldre matcher
   behåller samma version så länge resultatet inte ändras (då kan cachen delas av alla användare). */
const tpVer=(g,fresh)=>tpFp(g)+(fresh?"-"+new Date().toISOString().slice(0,13).replace(/\D/g,""):"");
/* lp_proxy: bara för utveckling (sätts i webbläsarens konsol), inget val i appen */
function tpBase(){
  const p=String(LS.get("proxy","")||TP_DEFAULT_PROXY).trim();
  if(p)return p.replace(/\/*$/,"/");
  if(/^https?:$/.test(location.protocol)&&location.hostname)return location.origin+"/api/";
  return TP_SITE;
}
async function tp(path,params){
  let r;
  try{r=await fetch(tpBase()+path+"?"+new URLSearchParams(params),{headers:{accept:"application/json"}})}
  catch(e){throw new Error(T("Kunde inte nå tulospalvelu. Kontrollera nätet.","Tulospalveluun ei saatu yhteyttä. Tarkista verkkoyhteys."))}
  if(!r.ok){const er=new Error(r.status===429?T("Tulospalvelu säger att det kommit för många anrop. Vänta en stund och försök igen.","Tulospalvelu ilmoittaa liian monesta kyselystä. Odota hetki ja yritä uudelleen."):T("Tulospalvelu svarade med fel ","Tulospalvelu vastasi virheellä ")+r.status+".");er.status=r.status;throw er}
  try{return await r.json()}catch(e){throw new Error(T("Tulospalvelu svarade inte som väntat. Försök igen om en stund.","Tulospalvelu ei vastannut odotetusti. Yritä hetken päästä uudelleen."))}
}
/* ---------- Leijonat TV ----------
   Sändningar och händelser från Leijonat TV (plattformen LiveArena). Odokumenterat men öppet API utan
   inloggning, som tillåter anrop från andra webbsidor (CORS). Händelserna har klockslag, så videotiden
   blir klockslaget minus sändningens start. Klockslaget är när händelsen registrerades, inte när den hände:
   uppmätt mot matchklockan i videon kom registreringen 14–77 s efteråt, och ibland flera minuter för sent.
   Därför: 1) en händelse kan inte ha hänt senare än en senare händelse registrerades minus skillnaden i
   matchtid (klockan går aldrig fortare än verkligheten), och 2) länken startar LTV_LEAD sekunder före det.
   Målet är att aldrig starta för sent, hellre en stund för tidigt. Leijonat TV:s exakta klockdata kräver
   inloggning (Gold) och kan inte användas. Själva videon kräver inloggning och prenumeration.
   Bara videotiderna sparas, inga namn. */
const LTV_API="https://api.livearenasports.com/";
const LTV_SITE="https://www.leijonat.tv/";
const LTV_LEAD=100;
const LTV_V=2; /* höj när uträkningen ändras, så att sparade tider räknas om */
const LTV_RETRY=6*36e5;
const ltvBusy=new Set();
async function ltvGet(path,params){
  const r=await fetch(LTV_API+path+"?"+new URLSearchParams(params),{headers:{"site-id":"FIHA"}});
  if(!r.ok)throw new Error("Leijonat TV "+r.status);
  return r.json();
}
/* Hämtas en gång per match. Nyligen spelade matcher, och matcher där hämtningen misslyckades,
   kontrolleras igen efter sex timmar (händelser och sändningar kan komma in i efterhand). */
function ltvStale(m){
  if(!m.gid||!m.sheet)return false;
  if(!m.ltv||(m.ltv.id&&(m.ltv.v||1)<LTV_V))return true;
  const recent=m.date>=new Date(Date.now()-TP_RECENT_DAYS*864e5).toISOString().slice(0,10);
  return (recent||m.ltv.err)&&Date.now()-(m.ltv.at||0)>LTV_RETRY;
}
async function ltvLoad(m,season){
  const bs=await ltvGet("broadcast/",{"external-broadcast-id":m.gid,season,"page-size":24});
  const b=(Array.isArray(bs)?bs:[]).find(x=>String(x.extId)===String(m.gid)&&!x.cancelled);
  const ss=b&&Date.parse(b.streamStart);
  if(!b||!ss)return {at:Date.now()};
  const evs=await ltvGet("match-event",{"broadcast-id":b.id,"site-id":"FIHA"});
  return {at:Date.now(),id:b.id,v:LTV_V,t:ltvTimes(evs,ss)};
}
/* Videosekund där länken startar, per händelse ("g"/"u" + matchsekund). */
function ltvTimes(evs,ss){
  const L=(Array.isArray(evs)?evs:[]).map(e=>({k:e.eventType==="GOAL"?"g":e.eventType==="PENALTY"?"u":"",g:Number(e.timeInSecs),reg:(Date.parse(e.timeStamp)-ss)/1000}))
    .filter(e=>e.k&&Number.isFinite(e.g)&&Number.isFinite(e.reg)).sort((a,b)=>a.g-b.g);
  const t={};let lo=Infinity;
  for(let i=L.length-1;i>=0;i--){const e=L[i];lo=Math.min(lo,e.reg-e.g);t[e.k+e.g]=Math.max(0,Math.round(e.g+lo-LTV_LEAD))}
  return t;
}
function ltvCheck(m){
  const s=cur();
  if(!s||!s.tp||!ltvStale(m)||ltvBusy.has(m.id))return;
  ltvBusy.add(m.id);
  ltvLoad(m,s.tp.season).then(x=>{m.ltv=x},()=>{m.ltv={...(m.ltv||{}),at:Date.now(),err:1}})
    .then(()=>{ltvBusy.delete(m.id);persist();if(S.mid===m.id)render()});
}
/* Länk till matchen på Leijonat TV, med starttid i sekunder om den finns. */
function ltvUrl(m,sec){const s=cur();return ltvHref(m.ltv&&m.ltv.id,m.gid,s.tp?s.tp.season:"",sec)}
/* Länk till en sändning: Leijonat TV:s egen delningsform /{lang}/game/{broadcastId}?t= när sändningens id
   är känt (den form Leijonat TV själv delar och därför öppnar), annars sökvägen med tulospalvelus match-ID.
   På Android en intent-länk till Leijonat TV-appen (com.livearena.fiha.play): en vanlig länk från en
   installerad webbapp öppnas i webbläsaren och når aldrig appen. Saknas appen, eller kan den inte öppna
   adressen, går Chrome till webbadressen (browser_fallback_url). */
const LTV_PKG="com.livearena.fiha.play";
const isAndroid=()=>typeof navigator!=="undefined"&&/android/i.test(navigator.userAgent||"");
function ltvHref(bid,gid,season,sec){
  const web=bid?`${LTV_SITE}${LANG==="fi"?"fi":"sv"}/game/${encodeURIComponent(bid)}${sec!=null?"?t="+sec:""}`:ltvLink(gid,season,sec);
  if(!isAndroid())return web;
  const u=web.replace(/^https:\/\//,"");
  return `intent://${u}#Intent;scheme=https;package=${LTV_PKG};S.browser_fallback_url=${encodeURIComponent(web)};end`;
}
/* target bara för vanliga webblänkar: en intent-länk lämnar inte sidan */
const ltvTarget=h=>/^intent:/.test(h)?"":' target="_blank" rel="noopener"';
const ltvLink=(gid,season,sec)=>`${LTV_SITE}${LANG==="fi"?"fi":"sv"}/game?ext-id=${encodeURIComponent(gid)}&season-id=${encodeURIComponent(season)}${sec!=null?"&t="+sec:""}`;
const ltvSec=(m,e)=>m.ltv&&m.ltv.t&&(e.k==="g"||e.k==="u")?m.ltv.t[e.k+e.t]:undefined;

const tpSeasonNow=()=>{const d=new Date();return d.getMonth()>=4?d.getFullYear()+1:d.getFullYear()};
const tpName=(first,last)=>[first,last].filter(Boolean).join(" ").toLowerCase().replace(/(^|[\s-])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
/* Loggarna skriver namn som "EFTERNAMN Förnamn". */
const tpLogName=s=>{const w=String(s||"").trim().split(/\s+/);return w.length>1?tpName(w.slice(1).join(" "),w[0]):tpName(w[0]||"","")};
const nameKey=n=>norm(n).replace(/[^a-z0-9 ]/g,"").replace(/\s+/g," ").trim();
/* Hitta spelaren: 1) tulospalvelus person-ID, 2) namnet som det står i tulospalvelu, 3) tröjnummer
   (inte om numret hör till en annan känd person). Annars läggs spelaren till. */
function tpPlayer(s,o,added){
  const nr=Number(o.nr),k=o.name?nameKey(o.name):"",tpid=Number(o.tpid)||0;
  let p=tpid?s.players.find(x=>x.tpid===tpid):null;
  if(!p&&k)p=s.players.find(x=>(!tpid||!x.tpid)&&nameKey(x.tpName||x.name)===k);
  if(!p&&nr>0)p=s.players.find(x=>Number(x.nr)===nr&&(!tpid||!x.tpid));
  if(!p&&o.name&&nr>0){p={id:uid(),nr,name:o.name,pos:o.role==="MV"?"MV":"UP"};s.players.push(p);if(added)added.push(p)}
  if(p){if(tpid&&!p.tpid)p.tpid=tpid;if(o.name&&!p.tpName)p.tpName=o.name}
  return p||null;
}
const tpNrs=str=>String(str||"").match(/\d+/g)||[];

/* Gör om en match med protokoll till appens format. Ersätter tidigare hämtning av samma match,
   men behåller +/- (På isen) som användaren fyllt i när tulospalvelu saknar det. */
function tpImportGame(s,g,rep,sum,added){
  const tid=s.tp.tid,home=g.HomeTeam===tid,date=normDate(g.GameDate);
  const base=Date.parse(date+"T"+(g.GameTime||"12:00:00"))||Date.now();
  let m=s.matches.find(x=>x.gid===g.GameID);
  const keep=new Map();
  if(m){
    [...s.goals,...s.ga].filter(x=>x.mid===m.id&&x.k&&x.ice.length).forEach(x=>keep.set(x.k,x.ice));
    ["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==m.id));
  }else{m={id:uid(),gid:g.GameID,players:[]};s.matches.push(m)}
  m.date=date;m.opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;m.ts=base;m.type=g.tr?"tr":"serie";m.fp=tpFp(g);delete m.nores;delete m.small;delete m.res;
  const roster=((home?sum.HomeTeamGameRoster:sum.AwayTeamGameRoster)||{}).Players||[];
  const jersey=new Map();
  /* Rollen anges per match i laguppställningen (MV = målvakt): samma spelare kan vara målvakt i en
     match och utespelare i en annan, ofta med olika tröjnummer. */
  const gkd=[],fd={F:[],D:[]};
  roster.forEach(r=>{const p=tpPlayer(s,{tpid:r.PersonID,nr:r.JerseyNr,name:tpName(r.FirstName,r.LastName),role:r.RoleAbbrv},added);if(p){jersey.set(Number(r.JerseyNr),p.id);if(r.RoleAbbrv==="MV")gkd.push(p.id);const x=roleFD(r.RoleAbbrv);if(x)fd[x].push(p.id)}});
  const byLog=(nr,name)=>{nr=Number(nr);if(!(nr>0))return null;if(jersey.has(nr))return jersey.get(nr);const p=tpPlayer(s,{nr,name:name?tpLogName(name):""},added);if(p)jersey.set(nr,p.id);return p?p.id:null};
  const ice=str=>uniq(tpNrs(str).map(x=>byLog(x)));
  let pmSeen=false,skipped=0,teamPen=0,pH=0,pA=0;const gfT=[],gaT=[];let end=Number(g.GameEffTime)||0;
  const logs=(rep.GameLogsUpdate||[]).slice().sort((a,b)=>(a.Period-b.Period)||(a.GameTime-b.GameTime));
  logs.forEach((l,i)=>{
    const ts=base+(Number(l.GameTime)||0)*1000+i;
    if(l.Type==="Goal"){
      /* Missade straffslag (t.ex. GoalType "RL0") loggas som mål men ändrar inte ställningen. */
      const h=l.HomeTeamGoals,a=l.AwayTeamGoals,known=typeof h==="number"&&typeof a==="number";
      const counts=known?(l.TeamId===g.HomeTeam?h>pH:a>pA):!/no goal/i.test(l.GoalSpecialTypeEN||"");
      if(known){pH=h;pA=a}
      if(!counts)return;
      const k=l.Key||null;
      /* Avgörande straffslag (GoalType "VL", period 5) räknas i resultatet men inte i spelarstatistiken */
      if(l.GoalType==="VL"||Number(l.Period)>=5){
        end=Math.max(end,Number(l.GameTime)||0);
        if(l.TeamId===tid)s.goals.push({id:uid(),mid:m.id,k,so:true,scorer:byLog(l.ScorerJersey,l.ScorerName),a1:null,a2:null,ice:[],ts});
        else s.ga.push({id:uid(),mid:m.id,k,so:true,ice:[],ts});
        return;
      }
      /* Mål i powerplay (YV) räknas inte i +/- enligt tulospalvelus statistik */
      const gtx=String(l.GoalType||""),pp=Object.assign(/YV/.test(gtx)?{pp:true}:{},/AV/.test(gtx)?{sh:true}:{});
      (l.TeamId===tid?gfT:gaT).push(Number(l.GameTime)||0);
      if(Number(l.Period)===4)end=Math.max(end,Number(l.GameTime)||0);
      if(l.TeamId===tid){
        const sc=byLog(l.ScorerJersey,l.ScorerName);
        if(!sc){skipped++;return}
        let on=ice(l.Plus);if(on.length)pmSeen=true;else on=(k&&keep.get(k))||[];
        s.goals.push({id:uid(),mid:m.id,k,...pp,scorer:sc,a1:byLog(l.FirstAssistJersey,l.FirstAssistName),a2:byLog(l.SecondAssistJersey,l.SecondAssistName),ice:on,ts});
      }else{
        let on=ice(l.Minus);if(on.length)pmSeen=true;else on=(k&&keep.get(k))||[];
        s.ga.push({id:uid(),mid:m.id,k,...pp,ice:on,ts});
      }
    }else if(l.Type==="Penalty"&&l.TeamId===tid){
      const pid=byLog(l.Jersey,l.Name),min=Number(l.PenaltyMinutesNumber)||0;
      if(pid&&min>0)s.pens.push({id:uid(),mid:m.id,pid,min,ts,c:penCat({en:l.PenaltyReasonsEN,fi:l.PenaltyReasonsFI}),r:{en:l.PenaltyReasonsEN||"",fi:l.PenaltyReasonsFI||""}});else if(min>0)teamPen++;
    }
  });
  const oppId=home?g.AwayTeam:g.HomeTeam;
  const gkO=tpGkTeam(rep,logs,tid,home?g.HomeTeamAbbrv:g.AwayTeamAbbrv,gfT,gaT,s.goals.some(x=>x.mid===m.id&&x.so),end);
  const gkX=tpGkTeam(rep,logs,oppId,home?g.AwayTeamAbbrv:g.HomeTeamAbbrv,gaT,gfT,s.ga.some(x=>x.mid===m.id&&x.so),end);
  m.gk=[...gkO].map(([j,x])=>{const pid=byLog(j);return pid?{pid,sv:x.sv,ga:x.ga,w:x.w,sec:x.sec}:null}).filter(Boolean);
  m.sheet=tpSheet(g,rep,logs,tid,gkO,gkX,sum);
  if(sum.slim)m.sheet.nn=1; /* ur registret: motståndarens och domarnas namn hämtas när matchen öppnas */
  delete m.nostats;delete m.ores;delete m.box;delete m.bx;
  if(roster.length){m.players=uniq([...jersey.values()]);m.gkd=uniq(gkd);if(fd.F.length||fd.D.length)m.fd={F:uniq(fd.F),D:uniq(fd.D)};else delete m.fd}
  fixSeason(s);
  return {pmSeen,skipped,teamPen};
}
/* Målvakter för ett lag i en match: räddningar från protokollets målvaktssammanställning. Insläppta,
   vinst och minuter från tidslinjen (GK_start, GK_change, GK_out = målvakten ute, GK_in = tillbaka).
   Mål i tom kasse belastar ingen målvakt. Vinsten går till målvakten i mål vid det avgörande målet,
   vid straffläggning till den som stod i mål sist. gfT/gaT = lagets mål för/emot (sekunder).
   Returnerar Map tröjnummer → {sv, ga, w, sec, n}. */
function tpGkTeam(rep,logs,teamId,abbr,gfT,gaT,soWin,end){
  const evs=logs.filter(l=>l.TeamId===teamId&&/^GK_/.test(l.Type));
  const ev=evs.map(l=>({t:Number(l.GameTime)||0,out:l.Type==="GK_out",j:Number(l.GoalkeeperJersey)||0})).sort((a,b)=>a.t-b.t);
  const inNet=t=>{let c=null;ev.forEach(e=>{if(e.t<t)c=e.out?null:(e.j||null)});return c};
  const lastIn=t=>{let c=null;ev.forEach(e=>{if(e.t<t&&!e.out&&e.j)c=e.j});return c};
  const appeared=new Set(ev.filter(e=>!e.out&&e.j).map(e=>e.j));
  const sums=rep.GoalkeeperSummary||[];
  const team=sums.find(t=>t.TeamName===abbr)||sums.find(t=>(t.TeamGoalkeepers||[]).some(k=>appeared.has(Number(k.GkJersey))));
  const st=new Map(),get=j=>{if(!st.has(j))st.set(j,{sv:0,ga:0,w:0,sec:0,n:""});return st.get(j)};
  appeared.forEach(get);
  evs.forEach(l=>{const j=Number(l.GoalkeeperJersey)||0;if(j&&st.has(j)&&!st.get(j).n&&l.GoalkeeperName)st.get(j).n=tpLogName(l.GoalkeeperName)});
  ((team&&team.TeamGoalkeepers)||[]).forEach(k=>{const j=Number(k.GkJersey),tot=(k.GkSaves||[]).find(x=>Number(x.Period)===0),sv=tot?Number(tot.Saves)||0:0;if(sv>0||appeared.has(j)){const x=get(j);x.sv=sv;if(k.GkName)x.n=tpLogName(k.GkName)}});
  gaT.forEach(t=>{const j=inNet(t);if(j)get(j).ga++});
  let curJ=null,since=0;
  ev.forEach(e=>{if(curJ)get(curJ).sec+=Math.max(0,e.t-since);curJ=e.out?null:(e.j||null);since=e.t});
  if(curJ)get(curJ).sec+=Math.max(0,Math.max(end,since)-since);
  if(st.size&&(gfT.length>gaT.length||soWin)){
    const j=soWin||gfT.length<=gaT.length?lastIn(Infinity):(inNet(gfT[gaT.length])||lastIn(gfT[gaT.length]));
    if(j)get(j).w=1;
  }
  return st;
}
const TP_SHEET_V=5; /* höj när tpSheet eller tpImportGame ändras, så att sparade protokoll hämtas om en gång (4: målvakter per match, m.gkd; 5: powerplay-tid ps.ppm, utvisningstyp c, position m.fd) */
/* Hela matchprotokollet i kompakt form för matchvyn (båda lagen). Sparas lokalt, inte i CSV.
   Protokollet saknar ibland namnet (bara tröjnummer), då hämtas det från matchens laguppställning. */
function tpSheet(g,rep,logs,tid,gkO,gkX,sum){
  const home=g.HomeTeam===tid,gu=(rep.GamesUpdate||[])[0]||{},ps=rep.PeriodSummary||{},side=id=>id===g.HomeTeam?"h":"a";
  const col=(a,k)=>(Array.isArray(a)?a:[]).map(x=>String((x||{})[k]||""));
  const roster=sd=>{const r=(sum&&(sd==="h"?sum.HomeTeamGameRoster:sum.AwayTeamGameRoster))||{};return new Map((r.Players||[]).map(x=>[Number(x.JerseyNr),tpName(x.FirstName,x.LastName)]))};
  const R={h:roster("h"),a:roster("a")};
  const nm=(sd,nr,raw)=>tpLogName(raw)||(Number(nr)>0&&R[sd].get(Number(nr)))||"";
  const ev=[];let pH=0,pA=0;
  logs.forEach(l=>{
    const t=Number(l.GameTime)||0,p=Number(l.Period)||1,sd=side(l.TeamId);
    if(l.Type==="Goal"){
      const h=l.HomeTeamGoals,a=l.AwayTeamGoals,known=typeof h==="number"&&typeof a==="number";
      const counts=known?(l.TeamId===g.HomeTeam?h>pH:a>pA):!/no goal/i.test(l.GoalSpecialTypeEN||"");
      if(known){pH=h;pA=a}
      const as=(nr,n)=>Number(nr)>0?[Number(nr),nm(sd,nr,n)]:null;
      ev.push({k:"g",t,p,s:sd,nr:Number(l.ScorerJersey)||0,n:nm(sd,l.ScorerJersey,l.ScorerName),a1:as(l.FirstAssistJersey,l.FirstAssistName),a2:as(l.SecondAssistJersey,l.SecondAssistName),gt:String(l.GoalType||"").trim(),sc:[pH,pA],key:l.Key||null,...(counts?{}:{miss:1})});
    }else if(l.Type==="Penalty")ev.push({k:"u",t,p,s:sd,nr:Number(l.Jersey)||0,n:nm(sd,l.Jersey,l.Name),min:Number(l.PenaltyMinutesNumber)||0,r:{fi:l.PenaltyReasonsFI||"",en:l.PenaltyReasonsEN||""}});
    else if(l.Type==="GK_change"||l.Type==="GK_out"||l.Type==="GK_in")ev.push({k:"gk",t,p,s:sd,x:l.Type.slice(3),nr:Number(l.GoalkeeperJersey)||0,n:nm(sd,l.GoalkeeperJersey,l.GoalkeeperName),pnr:Number(l.PreviousGoalkeeperJersey)||0});
  });
  const gk=(mp,sd)=>[...mp].map(([nr,x])=>({s:sd,nr,n:x.n||nm(sd,nr,""),sv:x.sv,ga:x.ga,w:x.w,sec:x.sec}));
  return {v:TP_SHEET_V,h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,home,time:String(gu.StartTime||g.GameTime||"").slice(0,5),rink:gu.Arena||g.RinkName||"",spec:Number(gu.Spectators||g.Spectator)||0,ft:Number(gu.FinishedType||g.FinishedType)||0,
    ps:{n:Number(ps.PlayedPeriods)||0,g:col(ps.PeriodGoals,"Goals"),sv:col(ps.PeriodSaves,"Saves"),pim:col(ps.PeriodPenMins,"PenMins"),pp:col(ps.PeriodPPGoals,"PPGoals"),ppm:col(ps.PeriodPPMins,"PPMins")},
    refs:(rep.Referees||[]).map(r=>[r.RefereeRole||"",tpLogName(r.RefereeName||"")]),ev,
    gk:[...gk(home?gkO:gkX,"h"),...gk(home?gkX:gkO,"a")]};
}
/* Matchrubrik utan protokoll (schema- och resultatmatcher): lag, tid, rink och periodresultat om de finns. */
function tpSheetBasic(g,tid){
  const pg=(g.PeriodSummary||{}).PeriodGoals||{},H=Array.isArray(pg.Home)?pg.Home:[],A=Array.isArray(pg.Away)?pg.Away:[];
  const per=H.map((h,i)=>h+"-"+(A[i]||0));
  return {h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,home:g.HomeTeam===tid,time:String(g.GameTime||"").slice(0,5),rink:g.RinkName||"",spec:Number(g.Spectator)||0,ft:Number(g.FinishedType)||0,
    ps:per.length?{n:per.length,g:[...per,g.HomeGoals+"-"+g.AwayGoals]}:null};
}
/* Serie med slutresultat men utan protokoll (DeniedStats, t.ex. U11–U12): det officiella resultatet
   sparas, spelare och händelser kan användaren fylla i själv och de skrivs aldrig över. */
function tpResultGame(s,g){
  const tid=s.tp.tid,home=g.HomeTeam===tid,date=normDate(g.GameDate);
  let m=s.matches.find(x=>x.gid===g.GameID);const isNew=!m;
  if(!m){m={id:uid(),gid:g.GameID,players:[]};s.matches.push(m)}
  m.date=date;m.opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;m.ts=Date.parse(date+"T"+(g.GameTime||"12:00:00"))||Date.now();m.type="serie";
  m.nostats=true;delete m.nores;delete m.small;m.ores=home?[Number(g.HomeGoals)||0,Number(g.AwayGoals)||0]:[Number(g.AwayGoals)||0,Number(g.HomeGoals)||0];
  m.sheet=tpSheetBasic(g,tid);
  return isNew;
}
/* Match i en serie där tulospalvelu inte visar resultat (t.ex. U10/U11): bara datum och motståndare
   uppdateras. Resultat, spelare och händelser fyller användaren i själv. */
function tpScheduleGame(s,g){
  const tid=s.tp.tid,home=g.HomeTeam===tid,date=normDate(g.GameDate);
  let m=s.matches.find(x=>x.gid===g.GameID);const isNew=!m;
  if(!m){m={id:uid(),gid:g.GameID,players:[]};s.matches.push(m)}
  m.date=date;m.opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;m.ts=Date.parse(date+"T"+(g.GameTime||"12:00:00"))||Date.now();m.type="serie";m.nores=true;delete m.nostats;delete m.ores;delete m.box;
  m.sheet=tpSheetBasic(g,tid);
  if(g.SmallAreaGame&&!g.DeniedResults){m.small=1;m.sheet.small=1;m.sheet.ps=null}else delete m.small;
  return isNew;
}

/* Tabell: officiell om serien visar den, annars uträknad från alla lags resultat.
   Serielista med spelarstatistik: bara om tulospalvelu publicerar den för serien (ett anrop). */
function tpComputeTable(all,wp){
  const fin=all.filter(g=>g.GameStatus===2&&!g.DeniedResults);
  if(!fin.length)return null;
  const T_=new Map(),row=(id,name)=>{if(!T_.has(id))T_.set(id,{id,name,gp:0,w:0,t:0,l:0,gf:0,ga:0,pts:0});return T_.get(id)};
  all.filter(g=>!g.DeniedResults).forEach(g=>{row(g.HomeTeam,g.HomeTeamAbbrv);row(g.AwayTeam,g.AwayTeamAbbrv)});
  fin.forEach(g=>{
    const h=row(g.HomeTeam),a=row(g.AwayTeam),hg=Number(g.HomeGoals)||0,ag=Number(g.AwayGoals)||0;
    h.gp++;a.gp++;h.gf+=hg;h.ga+=ag;a.gf+=ag;a.ga+=hg;
    if(hg>ag){h.w++;a.l++;h.pts+=wp}else if(hg<ag){a.w++;h.l++;a.pts+=wp}else{h.t++;a.t++;h.pts++;a.pts++}
  });
  const rows=[...T_.values()].sort((x,y)=>y.pts-x.pts||(y.gf-y.ga)-(x.gf-x.ga)||y.gf-x.gf||String(x.name).localeCompare(String(y.name)));
  let rank=0,prev=null;rows.forEach((r,i)=>{const k=r.pts+"|"+(r.gf-r.ga)+"|"+r.gf;if(k!==prev){rank=i+1;prev=k}r.rank=rank});
  return {official:false,lines:[],rows};
}
async function tpSeriesData(s,all){
  const {season,ssid}=s.tp,fl=s.tp.flags||{};
  const [st,pl]=await Promise.all([
    fl.standings?tp("serie/helpers/getstandings",{season,subSerieId:ssid}).catch(()=>null):null,
    fl.stats?tp("helpers/getplayers",{season,subSerieId:ssid,type:0,teamid:0,nop:9999,lang:"fi"}).catch(()=>null):null]);
  if(st&&Array.isArray(st.Teams)&&st.Teams.length)
    s.tpTable={official:true,lines:(st.StandingLines||[]).map(Number).filter(x=>x>0),rows:st.Teams.map(t=>({name:t.TeamAbbrv,gp:t.Games||0,w:(t.Wins||0)+(t.OtWins||0),t:t.Ties||0,l:(t.Looses||0)+(t.OtLooses||0),gf:t.GoalsFor||0,ga:t.GoalsAgainst||0,pts:t.Points||0,rank:t.Ranking||0}))};
  else s.tpTable=tpComputeTable(all,fl.winPoints||2);
  if(pl&&Array.isArray(pl.Players)){delete s.tpSerFp;delete s.tpSerN}
  if(pl&&Array.isArray(pl.Players))s.tpSeries=pl.Players.map(p=>({id:p.PlayerID,n:tpName(p.FirstName,p.LastName),t:p.TeamAbbrv,tid:p.TeamID,gp:p.PlayerGames||0,g:p.PlayerGoals||0,a:p.PlayerAssists||0,u:p.PlayerPenaltyMin||0,pm:p.PlayerPlusMinus||0,y:Number(p.Yob)||0,r:p.RoleAbbrv==="H"?"F":p.RoleAbbrv==="P"?"D":""}));
  else if(!fl.stats&&!s.tpSerFp)delete s.tpSeries; /* tpSerFp: listan är räknad av appen (095-motstand.js) */
}
/* auto = hämtning i bakgrunden när appen öppnas: inget besked om inget nytt hittades, och fält
   som användaren skriver i ritas inte om. */
async function tpSync(full,auto,boxId){
  const s=cur();if(!s||!s.tp||S.sync)return;
  S.sync={msg:T("Hämtar spelschemat…","Haetaan otteluohjelmaa…")};render(!auto);
  const added=[],conf=[];let n=0,pm=false,skipped=0,teamPen=0,errMsg=null,nNew=0,nChk=0,nSched=0,nRes=0,noRep=0,nBox=0,nSmall=0,nTr=0;
  try{
    const {season,ssid,tid}=s.tp;
    /* Alla lags matcher i serien i samma anrop (teamid=0): behövs för tabellen */
    const [data,sub]=await Promise.all([
      tp("helpers/getgames",{season,subSerieId:ssid,teamid:0,districtid:0,gamedays:3,dog:"",levelid:-1,dwl:0}),
      tp("serie/helpers/getsubserie",{season,subSerieId:ssid,teamid:0}).catch(()=>null)]);
    const all=(Array.isArray(data)?data:[]).flatMap(l=>l.Games||[]);
    const games=all.filter(g=>g.HomeTeam===tid||g.AwayTeam===tid);
    /* Lagloggor per lagnamn (sökväg hos förbundets bildtjänst) */
    /* Seriens alla spelade matcher i kort form: motståndarnas form i förhandskortet */
    s.tpAll=all.filter(g=>g.GameStatus===2&&!g.DeniedResults).map(g=>({d:normDate(g.GameDate),h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,hg:Number(g.HomeGoals)||0,ag:Number(g.AwayGoals)||0,i:g.GameID,f:g.FinishedType||0}));
    s.tpImg={...(s.tpImg||{})};all.forEach(g=>{if(g.HomeImg)s.tpImg[g.HomeTeamAbbrv]=g.HomeImg;if(g.AwayImg)s.tpImg[g.AwayTeamAbbrv]=g.AwayImg});
    if(sub&&typeof sub==="object"){
      s.tp.flags={stats:!!sub.playerStatistics,standings:!!sub.showStandings,winPoints:Number(sub.winPoints)||2};
      if(!s.tp.serieId&&sub.serieId)s.tp.serieId=Number(sub.serieId);
    }
    const g0=games[0];if(g0)s.tp.abbr=g0.HomeTeam===tid?g0.HomeTeamAbbrv:g0.AwayTeamAbbrv;
    await tpSeriesData(s,all);
    if(s.tp.serieId){
      try{const r=await tp("helpers/getteamserieroster",{season,teamid:tid,serieId:s.tp.serieId,lang:"fi"});
        (r.Players||[]).forEach(p=>tpPlayer(s,{tpid:p.PlayerID,nr:p.JerseyNr,name:tpName(p.FirstName,p.LastName),role:p.RoleAbbrv},added))}catch(e){}
    }
    const now=today();
    s.tpNext=games.filter(g=>g.GameStatus===0&&normDate(g.GameDate)>=now&&!smallOver(g)).map(g=>({gid:g.GameID,date:normDate(g.GameDate),time:String(g.GameTime||"").slice(0,5),opp:g.HomeTeam===tid?g.AwayTeamAbbrv:g.HomeTeamAbbrv,ot:g.HomeTeam===tid?g.AwayTeam:g.HomeTeam,home:g.HomeTeam===tid,h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,rink:g.RinkName||""})).sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));
    const skip=new Set(s.tpSkip),have=new Set(s.matches.filter(m=>m.gid).map(m=>m.gid));
    const clashWith=g=>s.matches.find(m=>!m.gid&&m.date===normDate(g.GameDate)&&!(m.notGid||[]).includes(g.GameID));
    /* Serier utan resultat: lägg in spelade matcher från schemat */
    s.tpNores=games.some(g=>g.DeniedResults);
    /* Har en förening ändå rapporterat in slutresultatet (förekom i U10 tidigare säsonger) tas det in
       som officiellt resultat, på samma sätt som för U11–U12. Annars blir det en schemamatch. */
    const reported=g=>g.GameStatus===2&&(Number(g.HomeGoals)||0)+(Number(g.AwayGoals)||0)>0;
    games.filter(g=>g.DeniedResults&&!skip.has(g.GameID)&&normDate(g.GameDate)<=now).forEach(g=>{
      const r=reported(g);
      if(!have.has(g.GameID)){const c=clashWith(g);if(c){conf.push(r?{sid:s.id,g,mid:c.id,res:true}:{sid:s.id,g,mid:c.id,nores:true});return}}
      if(r){if(tpResultGame(s,g))nRes++}else if(tpScheduleGame(s,g))nSched++;
    });
    /* Smålagsspel som spelats men aldrig avslutats i tulospalvelu (085-u11u12.js) */
    const smallNow=games.filter(g=>smallOver(g)&&g.GameStatus!==2&&!skip.has(g.GameID)),smallIds=new Set(games.filter(smallOver).map(g=>g.GameID));
    /* Flyttad eller borttagen ur schemat: tas bort om användaren inte fyllt i något */
    s.matches=s.matches.filter(m=>!(m.small&&m.gid)||smallIds.has(m.gid)||smallOwn(s,m));
    smallNow.forEach(g=>{
      if(!have.has(g.GameID)){const c=clashWith(g);if(c){conf.push({sid:s.id,g,mid:c.id,nores:true});return}}
      if(tpScheduleGame(s,g))nSmall++;
    });
    /* Serier med slutresultat men utan protokoll (DeniedStats, t.ex. U11–U12) */
    /* Vad förbundet publicerar för serien: full, proto (protokoll men ingen seriestatistik), res, sched */
    s.tpLevel=games.some(g=>g.DeniedResults)?"sched":games.some(g=>g.DeniedStats)?"res":(s.tp.flags&&!s.tp.flags.stats)?"proto":"full";
    /* Serier med protokoll */
    const cut=new Date(Date.now()-TP_RECENT_DAYS*864e5).toISOString().slice(0,10);
    const done=games.filter(g=>g.GameStatus===2&&!g.DeniedResults&&!g.DeniedStats&&!skip.has(g.GameID));
    const byGid=new Map(s.matches.filter(m=>m.gid).map(m=>[m.gid,m]));
    /* Slutresultat utan protokoll (DeniedStats, U11–U12): spelarnas siffror ur laguppställningen och
       tidslinjen från Leijonat TV (085-u11u12.js). Det användaren själv fyllt i skrivs aldrig över
       (utom när användaren ber om det, boxId). */
    const hid=games.filter(g=>g.GameStatus===2&&!g.DeniedResults&&g.DeniedStats&&!skip.has(g.GameID));
    const fpB=g=>TP_SHEET_V+":"+tpFp(g);
    const needBox=g=>{const m=byGid.get(g.GameID);if(!m)return true;if(boxOwn(s,m))return m.id===boxId;
      return full||normDate(g.GameDate)>=cut||(m.box?m.fp!==tpFp(g)||!m.sheet||(m.sheet.v||1)<TP_SHEET_V||m.sheet.tlx:m.bx!==fpB(g))};
    /* Matcher ur vårt eget register (075-register.js): alla på en gång när flera behövs. "Hämta om hela
       säsongen" går alltid direkt till tulospalvelu. */
    const need=g=>full||!byGid.get(g.GameID)||byGid.get(g.GameID).fp!==tpFp(g)||normDate(g.GameDate)>=cut||stale(byGid.get(g.GameID));
    const stale=m=>!m.gk||!m.sheet||(m.sheet.v||1)<TP_SHEET_V;
    const hidN=hid.filter(needBox),todo=done.filter(need);
    const bulk=!full&&!boxId&&hidN.length+todo.length>1,reg=bulk?await regMatches({season,tid}):new Map();
    /* Färska matcher frågas alltid för sig: Workern kontrollerar då om protokollet har rättats. Saknade
       matcher hämtar Workern från tulospalvelu, tre åt gången. */
    const fromReg=async g=>full||boxId?null:regGame(s,g,reg.get(g.GameID));
    if(!full){
      const ask=todo.filter(g=>{const r=reg.get(g.GameID);return !r||r.fp!==tpFp(g)||normDate(g.GameDate)>=cut}),tot=ask.length;let k=0;
      const run=async()=>{for(let g;(g=ask.shift());){const r=await regMatch(season,g);if(r)reg.set(g.GameID,r);k++;if(tot>3){S.sync={msg:T(`Hämtar match ${k} av ${tot}…`,`Haetaan ottelua ${k}/${tot}…`)};render(!auto)}}};
      if(canUnzip())await Promise.all([run(),run(),run()]);
    }
    const nHid=hidN.length;let iHid=0;
    for(const g of hid){
      const isNew=!byGid.has(g.GameID);
      if(isNew){const c=clashWith(g);if(c){conf.push({sid:s.id,g,mid:c.id,res:true});continue}}
      if(!needBox(g)){if(!byGid.get(g.GameID).box)tpResultGame(s,g);continue}
      iHid++;S.sync={msg:T(`Hämtar match ${iHid} av ${nHid}…`,`Haetaan ottelua ${iHid}/${nHid}…`)};render(!auto);
      const fresh=full||isNew||normDate(g.GameDate)>=cut||!byGid.get(g.GameID).box;
      const rg=await fromReg(g);
      const [sum,lt]=await Promise.all([
        rg?rg.sum:tp("game/helpers/getsummary",{gameid:g.GameID,season,subSerieId:ssid,gamelength:g.GameEffTime||0,v:tpVer(g,fresh)}).catch(()=>null),rg&&rg.lt||ltvFetch(g.GameID,season)]);
      const old=byGid.get(g.GameID),had=!!(old&&old.box);
      if(old&&boxOwn(s,old)&&old.id!==boxId){tpResultGame(s,g);continue}
      /* Leijonat TV svarade inte: behåll tidslinjen som redan finns */
      if(!lt&&had&&old.fp===tpFp(g)&&old.sheet&&(old.sheet.ev||[]).length)continue;
      if(tpBoxGame(s,g,sum,lt,added)){if(had)nChk++;else nBox++;continue}
      /* Stämmer inte (eller svarade inte): en redan hämtad match behålls om resultatet är detsamma */
      if(had&&old.fp===tpFp(g))continue;
      if(had){old.players=[];delete old.box;delete old.gk;delete old.gkd;["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==old.id))}
      if(tpResultGame(s,g))nRes++;
      const m=s.matches.find(x=>x.gid===g.GameID);if(sum)m.bx=fpB(g);
    }
    /* Hämta bara om (need): ny match, ändrat resultat, spelad nyligen, äldre sparformat eller full kontroll */
    /* En hämtad match läggs in, eller blir ett val för användaren om en egen match finns samma dag */
    const putGame=(g,rep,sum,rg)=>{
      const isNew=!have.has(g.GameID);
      if(isNew){const c=clashWith(g);if(c){conf.push({sid:s.id,g,rep,sum,mid:c.id});return false}}
      const r=tpImportGame(s,g,rep,sum||{},added);pm=pm||r.pmSeen;skipped+=r.skipped;teamPen+=r.teamPen;
      if(rg&&rg.lt){const m=s.matches.find(x=>x.gid===g.GameID);if(ltvStale(m)||!m.ltv||(m.ltv.at||0)<rg.at)m.ltv=regLtv(rg,rg.at)}
      return isNew?"new":"chk";
    };
    for(const g of todo){
      n++;S.sync={msg:T(`Hämtar match ${n} av ${todo.length}…`,`Haetaan ottelua ${n}/${todo.length}…`)};render(!auto);
      const rg=await fromReg(g);
      const [rep,sum]=rg&&rg.rep?[rg.rep,rg.sum]:await Promise.all([
        tp("gamereport/getgamereportdata",{gameid:g.GameID,season,v:tpVer(g,full||normDate(g.GameDate)>=cut||!byGid.has(g.GameID))}),
        tp("game/helpers/getsummary",{gameid:g.GameID,season,subSerieId:ssid,gamelength:g.GameEffTime||0,v:tpVer(g,full||normDate(g.GameDate)>=cut||!byGid.has(g.GameID))})]);
      if(!rep||!rep.GamesUpdate){noRep++;continue}
      const r=putGame(g,rep,sum,rg&&rg.rep?rg:null);if(r==="new")nNew++;else if(r)nChk++;
    }
    /* Träningsmatcher med protokoll (matchtyp Träning) */
    for(const {g,rg} of boxId?[]:await regPractice(s,season,tid,bulk?reg:null)){
      const o=byGid.get(g.GameID);if(skip.has(g.GameID)||(!full&&o&&o.fp===tpFp(g)&&!stale(o)))continue;
      const [rep,sum]=rg&&!full?[rg.rep,rg.sum]:await Promise.all([tp("gamereport/getgamereportdata",{gameid:g.GameID,season,v:tpVer(g,full)}),tp("game/helpers/getsummary",{gameid:g.GameID,season,subSerieId:g.SubSerieID,gamelength:g.GameEffTime||0,v:tpVer(g,full)})]);
      if(rep&&rep.GamesUpdate&&putGame(g,rep,sum,full?null:rg)==="new")nTr++;
    }
    s.tpAt=new Date().toISOString();
    if(pm){s.pm=true;s.pmOff=true}
    const parts=nNew?[T(nNew+" nya matcher",nNew+" uutta ottelua")]:nSched||nRes||nBox||nSmall||nTr?[]:[T("Inga nya matcher","Ei uusia otteluita")];
    if(nChk)parts.push(T(nChk+" kontrollerade",nChk+" tarkistettu"));
    if(nSched)parts.push(T(nSched+" matcher från schemat",nSched+" ottelua otteluohjelmasta"));
    if(nBox)parts.push(T(nBox+" matcher med spelarstatistik",nBox+" ottelua pelaajatilastoineen"));
    if(nRes)parts.push(T(nRes+" matcher med bara slutresultat",nRes+" ottelua, joista vain lopputulos"));
    if(nSmall)parts.push(T(nSmall+" smålagsspel utan statistik",nSmall+(nSmall===1?" pienpeli ilman tilastoja":" pienpeliä ilman tilastoja")));
    if(nTr)parts.push(T(nTr+(nTr===1?" träningsmatch":" träningsmatcher"),nTr+(nTr===1?" harjoitusottelu":" harjoitusottelua")));
    if(noRep)parts.push(T(noRep+" matcher saknar protokoll i tulospalvelu",noRep+" ottelulta puuttuu pöytäkirja tulospalvelussa"));
    if(s.tpLevel==="sched")parts.push(T("förbundet publicerar inga resultat eller protokoll för serien","liitto ei julkaise sarjan tuloksia eikä pöytäkirjoja"));
    if(added.length)parts.push(T(added.length+" nya spelare",added.length+" uutta pelaajaa"));
    if(pm)parts.push(T("+/- hämtades","+/- haettiin"));
    if(skipped)parts.push(T(skipped+" mål utan målskytt hoppades över",skipped+" maalia ilman maalintekijää ohitettiin"));
    if(conf.length)parts.push(T(conf.length+" match(er) behöver ditt val",conf.length+" ottelua odottaa valintaasi"));
    if(!auto||nNew||nRes||nBox||nSched||nSmall||nTr||conf.length||added.length)toast(parts.join(" · ")+".");
  }catch(e){errMsg=e.message}
  S.conflicts=S.conflicts.filter(c=>c.sid!==s.id).concat(conf);
  S.sync=null;
  if(errMsg&&!auto)toast(n>1?errMsg+" "+T("(Det som hann hämtas är sparat.)","(Ehdityt tiedot on tallennettu.)"):errMsg);
  if(auto){persist();sync();render()}else changed(false);
  if(!errMsg&&s.tpSerFp&&serStale(s))serLoad(s);
}
/* Hämta i bakgrunden när appen öppnas eller kommer tillbaka i förgrunden, om det gått en stund */
const TP_AUTO_MS=30*60e3;
function autoSync(){
  const s=cur();
  if(!s||!s.tp||S.sync||S.link||(typeof navigator!=="undefined"&&navigator.onLine===false))return;
  if(!s.tpAt||!s.tpAll||Date.now()-Date.parse(s.tpAt)>TP_AUTO_MS)tpSync(false,true);
}
function resolveConflict(i,choice){
  const c=S.conflicts[i],s=cur();if(!c||c.sid!==s.id)return;
  const m=s.matches.find(x=>x.id===c.mid),gid=c.g.GameID;
  const take=o=>o.nores?tpScheduleGame(s,o.g):o.res?tpResultGame(s,o.g):tpImportGame(s,o.g,o.rep,o.sum||{},[]);
  if(choice==="mine")s.tpSkip.push(gid);
  else if(choice==="link"&&m){m.gid=gid;take(c)}
  else{
    if(choice==="tp"&&m){["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==m.id));s.matches=s.matches.filter(x=>x.id!==m.id)}
    if(choice==="both"&&m)(m.notGid=m.notGid||[]).push(gid);
    take(c);
  }
  S.conflicts.splice(i,1);
  /* Andra krockar med en match som nu är borta: ta in tulospalvelus match direkt */
  S.conflicts=S.conflicts.filter(o=>{if(o.sid!==s.id||s.matches.some(x=>x.id===o.mid&&!x.gid))return true;take(o);return false});
  toast(T("Sparat.","Tallennettu."));changed(false);
}

/* Förklaring när förbundet döljer resultat (U10) eller när matcher saknar spelarstatistik (U11–U12, smålagsspel) */
function levelInfo(s,compact){
  const n=s?s.matches.filter(m=>m.small&&!smallOwn(s,m)).length:0;
  return levelNote(s,compact)+(n?`<p class="note info1">${T(`${n} smålagsspel (t.ex. 3 mot 3) saknar statistik i tulospalvelu och räknas inte i listorna. Spelare och mål kan ni fylla i under Matcher.`,`${n===1?"Yhdestä":n} pienpelistä (esim. 3 vastaan 3) puuttuvat tilastot tulospalvelussa, ${n===1?"eikä sitä":"eikä niitä"} lasketa listoihin. Pelaajat ja maalit voitte täyttää kohdassa Ottelut.`)}</p>`:"");
}
function levelNote(s,compact){
  if(!s||!s.tp||(s.tpLevel!=="sched"&&s.tpLevel!=="res"))return "";
  const own=s.goals.length+s.ga.length+s.pens.length>0;
  if(s.tpLevel==="res"){
    const hid=s.matches.filter(m=>m.gid&&(m.box||m.nostats)),miss=hid.filter(m=>m.nostats&&!boxOwn(s,m)).length;
    if(!miss)return "";
    if(miss<hid.length)return `<p class="note info1">${T(`${miss} av ${hid.length} matcher saknar spelarstatistik och räknas inte i listorna. Spelare och mål kan ni fylla i under Matcher.`,`${miss}/${hid.length} ottelusta puuttuu pelaajatilastot, eikä niitä lasketa listoihin. Pelaajat ja maalit voitte täyttää kohdassa Ottelut.`)}</p>`;
    return `<div class="card info"><h2>${T("Ingen spelarstatistik ännu","Ei vielä pelaajatilastoja")}</h2><p>${T("Slutresultaten finns, men spelarnas statistik saknas eller stämmer inte med resultaten. Tabellen räknas ut från resultaten. Spelare och mål kan ni fylla i under Matcher.","Lopputulokset löytyvät, mutta pelaajatilastot puuttuvat tai eivät täsmää tulosten kanssa. Sarjataulukko lasketaan tuloksista. Pelaajat ja maalit voitte täyttää kohdassa Ottelut.")}</p></div>`;
  }
  if(compact&&own)return `<p class="note info1">${T("Förbundet publicerar ingen spelarstatistik för serien, så listan bygger på det ni själva fyllt i.","Liitto ei julkaise sarjan pelaajatilastoja, joten lista perustuu itse täyttämiinne tietoihin.")}</p>`;
  return `<div class="card info"><h2>${T("Inga resultat i tulospalvelu","Ei tuloksia tulospalvelussa")}</h2><p>${T("Förbundet publicerar inga resultat eller matchprotokoll för de yngsta åldersgrupperna, så hämtningen har inte misslyckats. Matcherna finns under Matcher, där ni kan fylla i resultat, spelare och mål.",
       "Liitto ei julkaise nuorimpien ikäluokkien tuloksia eikä pöytäkirjoja, joten haku ei ole epäonnistunut. Ottelut löytyvät kohdasta Ottelut, jossa voitte täyttää tuloksen, pelaajat ja maalit.")}</p></div>`;
}
function tpCard(){
  return `<div class="card"><h2>${T("Hämta automatiskt","Hae automaattisesti")}</h2><p class="note" style="margin:0 0 10px">${T("Finns laget i tulospalvelu.leijonat.fi hämtas matcher, mål, assist och utvisningar automatiskt.","Jos joukkue on tulospalvelu.leijonat.fi-palvelussa, ottelut, maalit, syötöt ja jäähyt haetaan automaattisesti.")}</p><button class="btn primary wide" data-a="lk-link">${T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</button></div>`;
}
