/* ---------- följda spelare, karriär och klipp ----------
   En spelare identifieras med tulospalvelus PlayerID. Samma nummer gäller alla säsonger och är också
   PersonID i matchernas laguppställningar och extId för spelaren i Leijonat TV:s händelser.
   Tulospalvelu har inget anrop för en spelares karriär och inget namnsök. Karriären byggs därför genom
   att gå igenom alla serier på spelarens åldersnivå säsong för säsong (Workern skickar bara tillbaka
   spelarens rader, ?pid=). Klippen söks match för match i Leijonat TV.
   Följda spelare, karriärer och klipp sparas bara på den här enheten (lp_follow, lp_scout), inte i
   lagdatan eller i CSV-filen. */
let FOL=LS.get("follow",[]);if(!Array.isArray(FOL))FOL=[];
let SC=LS.get("scout",{});if(!SC||typeof SC!=="object"||Array.isArray(SC))SC={};
const saveFol=()=>LS.set("follow",FOL),saveSC=()=>LS.set("scout",SC);
const isFol=id=>FOL.some(x=>x.id===Number(id));
const seasonTxt=y=>(y-1)+"–"+String(y).slice(2);
const CAR_MIN_AGE=12,CAR_MAX_SEASONS=10;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Alla spelare appen känner till: följda, de egna lagens trupper och spelarna i hämtade serier
   (alla lag). Nyaste säsongen vinner. */
function knownPlayers(){
  const M=new Map(),put=o=>{const x=M.get(o.id);if(!x||(o.season||0)>=(x.season||0))M.set(o.id,{...x,...o,y:o.y||(x&&x.y)||0})};
  EXT.forEach(put);FOL.forEach(put);
  D.seasons.forEach(s=>{
    if(!s.tp)return;const base={season:s.tp.season,ssid:s.tp.ssid,sname:s.serie||""};
    (s.tpSeries||[]).forEach(r=>put({...base,id:r.id,n:r.n,t:r.t,tid:r.tid,y:r.y,row:r}));
    s.players.filter(p=>p.tpid).forEach(p=>put({...base,id:p.tpid,n:p.name,t:s.tp.abbr||s.lag,tid:s.tp.tid}));
  });
  return M;
}
const scoutInfo=id=>knownPlayers().get(Number(id))||null;
function searchPlayers(q){
  const w=nameKey(q).split(" ").filter(Boolean);if(String(q||"").trim().length<2||!w.length)return [];
  return [...knownPlayers().values()].filter(x=>{const k=nameKey(x.n);return w.every(t=>k.includes(t))})
    .sort((a,b)=>String(a.n).localeCompare(String(b.n),loc())).slice(0,30);
}
function toggleFollow(id){
  id=Number(id);
  if(isFol(id)){FOL=FOL.filter(x=>x.id!==id);saveFol();toast(T("Du följer inte längre spelaren.","Et enää seuraa pelaajaa."));return}
  const x=scoutInfo(id);if(!x)return;
  FOL.push({id,n:x.n,t:x.t,tid:x.tid,season:x.season,ssid:x.ssid,sname:x.sname,y:x.y||0});saveFol();
  toast(T("Du följer spelaren. Följda spelare finns under Spelare.","Seuraat pelaajaa. Seuratut pelaajat löytyvät kohdasta Pelaajat."));
}
/* Följ spelarens nuvarande lag: blir ett nytt lag i appen och hämtas direkt */
function followTeam(id){
  const x=scoutInfo(id);if(!x||!x.tid||!x.ssid)return;
  const s=newSeason(x.t||T("Lag","Joukkue"),x.sname||"",(x.season-1)+"–"+x.season,[]);
  s.tp={season:x.season,ssid:x.ssid,tid:x.tid,serieId:0};
  D.seasons.push(s);sid=s.id;LS.set("sid",sid);
  S.fp=null;S.fpFrom=null;S.pid=null;S.tab="matcher";LS.set("tab",S.tab);setMid(null);persist();sync();
  return tpSync(false);
}
/* Tulospalvelu svarar 429 (för många anrop) och spärrar sedan i ungefär 30 s. Gränsen verkar bero på
   hur tunga svaren är: ett 60-tal små serier gick igenom i full fart, men stora serier (U16/U18 SM,
   400 kB) spärrades efter 5–7 anrop även med 2,4 s mellanrum (mätt 2026-12-14). Därför: full fart så
   länge det går, vid 429 en paus på 30 s och sedan ett anrop per 2,5 s resten av hämtningen.
   Svar som Workern har sparat kostar inget hos tulospalvelu. */
const TP_GATE={slow:false,next:0,until:0};
async function tpRetry(path,params){
  for(let i=0;;i++){
    const t=Math.max(Date.now(),TP_GATE.until,TP_GATE.slow?TP_GATE.next:0);
    TP_GATE.next=t+2500;
    const w=t-Date.now();if(w>0)await sleep(w);
    try{return await tp(path,params)}
    catch(e){
      if(e.status!==429||i>=12)throw e;
      if(!TP_GATE.slow||TP_GATE.until<Date.now()){TP_GATE.slow=true;TP_GATE.until=Date.now()+30e3}
      if(S.car)S.car.slow=true;
    }
  }
}
async function pool(items,n,fn){let i=0;const run=async()=>{while(i<items.length){const k=i++;await fn(items[k],k)}};await Promise.all(Array.from({length:Math.min(n,items.length)},run))}
/* Nivåer som passar åldern: samma ålder och upp till två år äldre (U13 för 13-åringar, men många spelar uppåt) */
/* Nivåns åldersgräns ur namnet, även de gamla namnen (B-nuorten, C2 AA …). Samma kod i proxy/worker.js. */
function levelAge(name) {
  const n = String(name || "").trim(), m = n.match(/^[UN]\s?(\d+)/i);
  if (m) return Number(m[1]);
  const o = n.match(/^(Nuorten\b|B2|C2|D1|D2|E1|E2|[A-E]-(?:nuorten|tyt))/i);
  return o ? { nuorten: 20, b2: 17, c2: 15, d1: 14, d2: 13, e1: 12, e2: 11, "b-nuorten": 18, "c-nuorten": 16, "a-tyt": 20, "b-tyt": 18, "c-tyt": 16, "d-tyt": 14, "e-tyt": 12 }[o[1].toLowerCase()] || 0 : 0;
}
const ageLevel=(name,age)=>{const a=levelAge(name);return a>=age&&a<=age+2};
async function scoutYob(x){
  if(x.y)return Number(x.y);
  if(x.season&&x.ssid){
    try{const r=await tp("helpers/getplayers",{season:x.season,subSerieId:x.ssid,type:0,teamid:x.tid||0,nop:9999,lang:"fi",pid:x.id});
      const p=((r&&r.Players)||[]).find(p=>p.PlayerID===x.id);if(p&&Number(p.Yob))return Number(p.Yob)}catch(e){}
  }
  const m=String(x.sname||"").match(/U\s?(\d+)/i);return m&&x.season?x.season-Number(m[1]):0;
}
/* Karriären: 1) registret i Workern (GET career, fylls varje natt för alla juniorserier i hela landet,
   svarar direkt), 2) säsonger som registret inte täcker ännu söks direkt i tulospalvelu.
   Direktsökningen gäller närområdet (S.carScope "near": serier där någon av klubbarna i spelarens
   nuvarande serie spelar, plus klubbar spelaren hittas i) eller hela landet ("all"). Närområdet
   kollas med tabellen per serie (litet svar) innan spelarstatistiken (stort svar) hämtas.
   done = säsonger sökta i hela landet, doneNear = bara i närområdet. */
/* Målvaktslistan har ett eget PlayerID. Spelarens vanliga ID finns i LinkID: 8 slumpsiffror + ID + 8 siffror. */
const linkPid=l=>{const x=String(l||"");return /^\d{17,}$/.test(x)?x.slice(8,-8):""};
/* Registrets rader in i en sparad karriär. Säsonger som registret har klara ersätter tidigare
   direktsökta rader för samma säsong. Ger mängden säsonger som registret täcker. */
function regMerge(car,reg){
  const inReg=new Set();
  if(!reg||!Array.isArray(reg.rows)||!Array.isArray(reg.seasons))return inReg;
  reg.seasons.filter(s=>s.done).forEach(s=>inReg.add(s.season));
  /* src "p" = räknat ur matchprotokollen (serier utan publicerad statistik, U13): registret har då
     också målvaktssiffrorna (gq), och målvaktslistan (tom för dessa serier) hämtas inte. */
  const rr=reg.rows.filter(r=>inReg.has(r.season)).map(r=>({season:r.season,ssid:r.ssid,sn:r.sn||"",lv:r.lv||"",...(r.agg?{agg:1}:{}),t:r.team,tid:r.tid,gp:r.gp||0,g:r.g||0,a:r.a||0,u:r.u||0,
    ...(r.src==="p"?{src:"p",gq:1,gg:r.gg||0,gpl:r.gpl||0,gga:r.gga||0,gsv:r.gsv||0}:{})}));
  /* Målvaktssiffror (från målvaktslistan, inte registret) behålls om raden är oförändrad */
  const was=new Map(car.rows.map(r=>[r.season+":"+r.ssid+":"+r.tid,r]));
  rr.forEach(r=>{if(r.gq)return;const o=was.get(r.season+":"+r.ssid+":"+r.tid);if(o&&o.gq&&o.gp===r.gp)Object.assign(r,{gq:1,gg:o.gg,gpl:o.gpl,gga:o.gga,gsv:o.gsv})});
  car.rows=car.rows.filter(r=>!inReg.has(r.season)).concat(rr).sort((a,b)=>b.season-a.season||b.gp-a.gp);
  const yr=reg.rows.find(r=>r.yob>0);if(yr)car.y=yr.yob;
  /* Percentiler mot jämnåriga (avancerad analys) och födelsekvartalet. Registret räknar dem varje natt. */
  car.pct=Array.isArray(reg.pct)?reg.pct:[];car.q=Number(reg.q)||0;
  car.reg=inReg.size?{n:inReg.size,s:[...inReg],at:Math.max(...reg.seasons.filter(s=>s.done).map(s=>s.at||0))}:null;
  return inReg;
}
/* Målvaktssiffror: serielistan räknar målvaktens matcher som spelade matcher och har inga räddningar,
   så målvaktslistan hämtas för de serier där spelaren hittats (ett litet anrop per serie, tidigare
   säsonger bara en gång, gq). Matcher som utespelare = matcher − matcher som målvakt.
   busy = karriärhämtningen pågår (meddelande och avbryt), annars tyst i bakgrunden. Ger ett fel vid 429. */
async function careerGk(id,car,busy){
  const now=tpSeasonNow(),todo=car.rows.filter(r=>r.src!=="p"&&(!r.gq||(busy&&r.season>=now)));
  let k=0;
  for(const r of todo){
    if(busy&&S.car&&S.car.stop)break;
    k++;if(busy){S.car.msg=T(`Målvaktsstatistik: serie ${k} av ${todo.length}…`,`Maalivahtitilastot: sarja ${k}/${todo.length}…`);render()}
    try{
      const d=await (busy?tpRetry:tp)("helpers/getgoalkeepers",{season:r.season,type:0,teamid:0,nop:9999,subSerieId:r.ssid,levelid:-1,"filters[SortedBy]":"GoalieGames",pid:id});
      const q=((d&&d.Players)||[]).find(p=>linkPid(p.LinkID)===String(id)&&(!r.tid||!p.TeamID||p.TeamID===r.tid));
      Object.assign(r,q?{gq:1,gg:Number(q.GoalieGames)||0,gpl:Number(q.GoaliePlayedGames)||0,gga:Number(q.GoalieGoalsAgainst)||0,gsv:Number(q.GoalieSaves)||0}:{gq:1,gg:0,gpl:0,gga:0,gsv:0});
    }catch(e){if(e.status===429)return e.message;if(!busy)return null}
  }
  return null;
}
/* När en spelare öppnas: hämta det registret har (ett snabbt anrop, en gång per spelare och besök).
   REG[id]: "busy" medan anropet pågår, "ok" när registret täcker minst en säsong, "none" annars. */
const REG={},REG_WAIT={};   // REG_WAIT[id] = löfte som är klart när registrets svar är sparat (clipsLoad väntar på det)
async function careerReg(id){
  if(REG[id]||(S.car&&S.car.id===id))return;
  REG[id]="busy";let ready;REG_WAIT[id]=new Promise(r=>ready=r);
  let reg=null;
  try{reg=await tp("career",{pid:id})}catch(e){}
  const old=(SC[id]&&SC[id].car)||null;
  const car=old?{...old,rows:old.rows.slice()}:{at:Date.now(),y:0,rows:[],done:[],doneNear:[]};
  const inReg=regMerge(car,reg);
  REG[id]=inReg.size?"ok":"none";
  if(inReg.size&&!(S.car&&S.car.id===id)){
    if(!old)car.at=Date.now();
    SC[id]={...(SC[id]||{}),car};saveSC();ready();
    render(true);
    /* Målvaktssiffror för registrets rader i bakgrunden (bara rader som inte frågats förut) */
    if(car.rows.some(r=>!r.gq)){await careerGk(id,car,false);if(!(S.car&&S.car.id===id)){SC[id]={...(SC[id]||{}),car};saveSC()}}
  }
  ready();render(true);
}
/* Säsonger som varken registret eller en tidigare direktsökning täcker (pågående säsong räknas
   alltid om registret inte har den). null om födelseåret inte är känt. */
function carMissing(x,c){
  const y=(c&&c.y)||x.y;if(!y)return null;
  const now=tpSeasonNow(),reg=new Set((c&&c.reg&&c.reg.s)||[]),near=S.carScope!=="all",out=[];
  for(let season=now;season>now-CAR_MAX_SEASONS&&season-y>=CAR_MIN_AGE;season--){
    if(reg.has(season))continue;
    if(season<now&&c&&(c.done.includes(season)||near&&(c.doneNear||[]).includes(season)))continue;
    out.push(season);
  }
  return out;
}
const CAR_SCOPES=()=>[["near",T("Sök i närområdet","Hae lähialueelta")],["all",T("Sök i hela landet","Hae koko maasta")]];
async function careerLoad(id){
  const x=scoutInfo(id);if(!x||S.car)return;
  const scope=S.carScope==="all"?"all":"near";
  S.car={id,msg:T("Hämtar karriären…","Haetaan uraa…")};Object.assign(TP_GATE,{slow:false,next:0,until:0});render();
  const old=(SC[id]&&SC[id].car)||{rows:[],done:[]};
  const car={at:Date.now(),y:old.y||0,rows:old.rows.slice(),done:(old.done||[]).slice(),doneNear:(old.doneNear||[]).slice(),reg:null};
  let err=null;
  try{
    let reg=null;
    try{reg=await tp("career",{pid:id})}catch(e){}
    const inReg=regMerge(car,reg);REG[id]=inReg.size?"ok":"none";
    const y=car.y||await scoutYob(x);if(!y)throw new Error(T("Spelarens födelseår hittades inte.","Pelaajan syntymävuotta ei löytynyt."));
    car.y=y;
    const now=tpSeasonNow();
    let clubs=null;
    for(let season=now;season>now-CAR_MAX_SEASONS&&season-y>=CAR_MIN_AGE&&!S.car.stop;season--){
      if(inReg.has(season))continue;
      if(season<now&&(car.done.includes(season)||scope==="near"&&car.doneNear.includes(season)))continue;
      const age=season-y,lbl=seasonTxt(season);
      S.car.msg=T(`Säsong ${lbl}: letar serier…`,`Kausi ${lbl}: etsitään sarjoja…`);render();
      if(scope==="near"&&!clubs)clubs=await homeClubs(x,car.rows);
      const levels=((await tpRetry("helpers/getlevels",{season}))||[]).filter(l=>ageLevel(l.LevelName,age));
      let subs=[];
      for(const l of levels){
        const ds=(await tpRetry("helpers/getdistricts",{season,levelId:l.LevelID}))||[];
        for(const d of (ds.length?ds.map(o=>o.DistrictID):[0]))
          ((await tpRetry("serie/helpers/getsubseries",{season,levelid:l.LevelID,districtid:d}))||[]).forEach(o=>{if(!subs.some(q=>q.id===o.subSerieId))subs.push({id:o.subSerieId,n:o.subSerieName,lv:String(l.LevelName||"").trim()})});
      }
      let k=0,fail=0;
      if(scope==="near"&&clubs&&clubs.size){
        const keep=[];
        await pool(subs,3,async sub=>{
          if(S.car.stop)return;
          if(season===x.season&&sub.id===x.ssid){keep.push(sub);return}
          try{
            const st=await tpRetry("serie/helpers/getstandings",{season,subSerieId:sub.id});
            const tm=(st&&st.Teams)||[];
            if(!tm.length||tm.some(t=>clubs.has(t.TeamAssociationId)))keep.push(sub);
          }catch(e){if(e.status===429)throw e;keep.push(sub)}
          k++;S.car.msg=T(`Säsong ${lbl}: kollar närområdet, ${k} av ${subs.length} serier`,`Kausi ${lbl}: tarkistetaan lähialue, ${k}/${subs.length} sarjaa`);render();
        });
        subs=keep;k=0;
      }
      const rows=[];
      await pool(subs,3,async sub=>{
        if(S.car.stop)return;
        try{
          const r=await tpRetry("helpers/getplayers",{season,subSerieId:sub.id,type:0,teamid:0,nop:9999,lang:"fi",pid:id});
          ((r&&r.Players)||[]).filter(p=>p.PlayerID===id).forEach(p=>{
            rows.push({season,ssid:sub.id,sn:sub.n,lv:sub.lv,t:p.TeamAbbrv,tid:p.TeamID,gp:p.PlayerGames||0,g:p.PlayerGoals||0,a:p.PlayerAssists||0,u:p.PlayerPenaltyMin||0});
            if(clubs&&p.AssociationID)clubs.add(p.AssociationID);
          });
        }catch(e){if(e.status===429)throw e;fail++}
        k++;S.car.msg=T(`Säsong ${lbl}: ${k} av ${subs.length} serier`,`Kausi ${lbl}: ${k}/${subs.length} sarjaa`);render();
      });
      if(S.car.stop)break;
      car.rows=car.rows.filter(r=>r.season!==season).concat(rows);
      /* En säsong med fel söks igen nästa gång */
      const list=scope==="all"?car.done:car.doneNear;
      if(!fail&&!list.includes(season))list.push(season);
      SC[id]={...(SC[id]||{}),car:{...car,rows:car.rows.slice()}};saveSC();
    }
  }catch(e){err=e.message}
  /* Målvaktssiffror: serielistan räknar målvaktens matcher som spelade matcher och har inga räddningar,
     så målvaktslistan hämtas för de serier där spelaren hittats (ett litet anrop per serie, tidigare
     säsonger bara en gång). Matcher som utespelare = matcher − matcher som målvakt. */
  if(!err&&!S.car.stop){const e=await careerGk(id,car,true);if(e)err=e}
  car.rows.sort((a,b)=>b.season-a.season||b.gp-a.gp);
  SC[id]={...(SC[id]||{}),car};saveSC();
  const stopped=S.car.stop;S.car=null;
  toast(err?err+" "+T("(Det som hann hämtas är sparat.)","(Ehdityt tiedot on tallennettu.)")
    :stopped?T("Avbrutet. Det som hann hämtas är sparat.","Keskeytetty. Ehdityt tiedot on tallennettu.")
    :T(`Karriären är hämtad: ${car.rows.length} serier.`,`Ura on haettu: ${car.rows.length} sarjaa.`));
  render(true);
}
/* Klubbarna i spelarens nuvarande serie (och i serier där spelaren redan hittats, högst fyra serier) */
async function homeClubs(x,rows){
  const set=new Set(),seen=new Set();
  for(const q of [{season:x.season,ssid:x.ssid},...rows.map(r=>({season:r.season,ssid:r.ssid}))]){
    if(!q.season||!q.ssid||seen.has(q.season+":"+q.ssid)||seen.size>=4)continue;seen.add(q.season+":"+q.ssid);
    try{const st=await tpRetry("serie/helpers/getstandings",{season:q.season,subSerieId:q.ssid});((st&&st.Teams)||[]).forEach(t=>{if(t.TeamAssociationId)set.add(t.TeamAssociationId)})}catch(e){if(e.status===429)throw e}
  }
  return set;
}
const CLIP_PER=many=>[["5",many?T("Senaste 5 per lag","Viimeiset 5 / joukkue"):T("Senaste 5 matcherna","Viimeiset 5 ottelua")],["10",many?T("Senaste 10 per lag","Viimeiset 10 / joukkue"):T("Senaste 10 matcherna","Viimeiset 10 ottelua")],["s",T("Hela säsongen","Koko kausi")],["s2",T("Även förra säsongen","Myös edellinen kausi")]];
/* Lagen och serierna där klippen söks: först laget som är valt i appen (om spelaren finns i det, annars
   spelarens senaste kända lag), sedan alla andra lag och serier spelaren har i karriären samma säsong
   (och förra säsongen om det är valt). Samma serie kan förekomma med två lag. gp = spelarens matcher i laget. */
function clipSources(id,per){
  const x=scoutInfo(id),s=cur(),inCur=s&&s.tp&&s.players.some(p=>p.tpid===Number(id));
  const base=inCur?{season:s.tp.season,ssid:s.tp.ssid,tid:s.tp.tid,sn:s.serie,t:s.tp.abbr||s.lag}:x&&x.ssid&&x.tid?{season:x.season,ssid:x.ssid,tid:x.tid,sn:x.sname,t:x.t}:null;
  if(!base)return [];
  const rows=careerRows(Number(id),SC[id]&&SC[id].car).filter(r=>r.ssid&&r.tid&&(r.season===base.season||per==="s2"&&r.season===base.season-1)),src=[base];
  rows.forEach(r=>{if(!src.some(q=>q.season===r.season&&q.ssid===r.ssid&&q.tid===r.tid))src.push({season:r.season,ssid:r.ssid,tid:r.tid,sn:r.sn,t:r.t})});
  return src.map(q=>({...q,gp:rows.filter(r=>r.season===q.season&&r.tid===q.tid).reduce((t,r)=>t+(r.gp||0),0)}));
}
/* Spelarens klipp: lagens spelade matcher i serierna (clipSources). De senaste 5 eller 10 räknas per lag.
   Har spelaren högst så många matcher i ett lag söks lagets alla matcher, annars missas t.ex. ett enstaka
   inhopp tidigt på säsongen. Två anrop till Leijonat TV per match. Händelser där spelarens ID är målskytt, assist eller utvisad. */
async function clipsLoad(id){
  if(S.clip||!clipSources(id).length)return;
  const per=S.clipPer||"10";
  S.clip={id,msg:T("Hämtar matcherna…","Haetaan ottelut…")};render();
  let err=null,nG=0,nB=0,teams=[];const list=[];
  try{
    if(!REG[id])careerReg(id);
    if(REG_WAIT[id])await REG_WAIT[id];
    const src=clipSources(id,per);teams=uniq(src.filter((q,i)=>src.findIndex(o=>o.tid===q.tid)===i).map(q=>q.t));
    let games=[];
    for(const q of src){
      let d=[];
      try{d=await tpRetry("helpers/getgames",{season:q.season,subSerieId:q.ssid,teamid:0,districtid:0,gamedays:3,dog:"",levelid:-1,dwl:0})}catch(e){err=err||e.message}
      (Array.isArray(d)?d:[]).flatMap(l=>l.Games||[]).filter(g=>(g.HomeTeam===q.tid||g.AwayTeam===q.tid)&&g.GameStatus===2&&!g.DeniedResults)
        .forEach(g=>{if(!games.some(o=>o.gid===g.GameID))games.push({gid:g.GameID,season:q.season,tid:q.tid,gp:q.gp,date:normDate(g.GameDate),h:g.HomeTeamAbbrv||"",a:g.AwayTeamAbbrv||"",own:g.HomeTeam===q.tid?"h":"a",sn:g.SubSerieName||q.sn||""})});
    }
    /* Vårt register vet vilka matcher spelaren var uttagen till och har Leijonat TV:s händelser. Matcher som
       spelaren inte var med i söks inte, och träningsmatcherna kommer med. Det som saknas söks som förut. */
    const reg=new Map(),my=Number(id);
    for(const k of uniq(src.map(q=>q.season+":"+q.tid))){
      const [season,tid]=k.split(":").map(Number);
      for(const r of (await regMatches({season,tid})).values()){
        const p=await regOpen(r);if(!p)continue;
        const inIt=p.ro.some(L=>L.some(x=>x[0]===my)),u=unpackGame(p),g=u.g;
        reg.set(r.gid,{inIt:inIt||!p.ro.some(L=>L.length),lt:u.lt});
        if(r.tr&&inIt&&!games.some(o=>o.gid===r.gid))games.push({gid:r.gid,season,tid,gp:0,date:g.GameDate,h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,own:g.HomeTeam===tid?"h":"a",sn:T("Träning","Harjoitusottelu")});
      }
    }
    games=games.filter(g=>!reg.has(g.gid)||reg.get(g.gid).inIt);
    games.sort((a,b)=>b.date.localeCompare(a.date));
    if(per==="5"||per==="10"){const n=Number(per),k={};games=games.filter(g=>(k[g.tid]=(k[g.tid]||0)+1)<=n||g.gp>0&&g.gp<=n)}
    nG=games.length;let k=0;const me=String(id);
    await pool(games,3,async g=>{
      try{
        const lt=(reg.get(g.gid)||{}).lt||await ltvFetch(g.gid,g.season);
        if(!lt)throw new Error(T("Leijonat TV svarade inte.","Leijonat TV ei vastannut."));
        const b=lt.b,ss=b&&Date.parse(b.streamStart);
        if(b&&ss){
          nB++;
          const evs=lt.evs,t=ltvTimes(evs,ss);
          /* Ett rättat mål ligger kvar som en egen händelse med samma målskytt och registreringstid (se ltvDedup) */
          const pidOf=e=>String((e.actionPlayer||{}).extId||""),L=Array.isArray(evs)?evs:[];
          const old=e=>e.eventType==="GOAL"&&L.some(o=>o!==e&&o.eventType==="GOAL"&&o.timeStamp===e.timeStamp&&o.teamType===e.teamType&&pidOf(o)===pidOf(e)&&Number(o.extId)>Number(e.extId));
          L.filter(e=>!old(e)).forEach(e=>{
            const ap=e.actionPlayer||{},gt=Number(e.timeInSecs);
            const kind=e.eventType==="GOAL"?(String(ap.extId)===me?"g":(e.assistingPlayers||[]).some(p=>String(p.extId)===me)?"a":"")
              :e.eventType==="PENALTY"&&String(ap.extId)===me?"u":"";
            if(kind&&Number.isFinite(gt))list.push({gid:g.gid,b:b.id,s:g.season,d:g.date,h:g.h,a:g.a,w:g.own,sn:g.sn,k:kind,gt,sec:t[(kind==="u"?"u":"g")+gt]});
          });
        }
      }catch(e){if(!err)err=e.message}
      k++;S.clip.msg=T(`Söker klipp: match ${k} av ${nG}…`,`Etsitään klippejä: ottelu ${k}/${nG}…`);render();
    });
  }catch(e){err=e.message}
  list.sort((a,b)=>b.d.localeCompare(a.d)||a.gt-b.gt);
  SC[id]={...(SC[id]||{}),clips:{at:Date.now(),per,n:nG,nb:nB,teams,list}};saveSC();
  S.clip=null;
  toast(err&&!list.length?err:T(`${list.length} klipp i ${nG} matcher.`,`${list.length} klippiä ${nG} ottelusta.`)+(err?" "+T("Några matcher kunde inte hämtas. Försök igen.","Joitakin otteluita ei voitu hakea. Yritä uudelleen."):""));
  render(true);
}
/* Karriärrader från lagen i appen: seriematcher från tulospalvelu (med protokoll) där spelaren
   (tulospalvelus PlayerID = tpid) spelade. Behövs för serier som inte publicerar spelarstatistik
   (U13 under säsongen), där registret saknar rader. Sparas inte, räknas vid visning. */
function ownCareerRows(id){
  const out=[];
  D.seasons.forEach(s=>{
    if(!s.tp)return;
    const p=s.players.find(q=>q.tpid===id);if(!p)return;
    const ms=s.matches.filter(m=>m.gid&&m.type==="serie"&&uniq(m.players).includes(p.id));
    if(!ms.length)return;
    const ids=new Set(ms.map(m=>m.id));
    const bx=ms.filter(m=>m.box),inBox=new Set(bx.map(m=>m.id)),bs=f=>bx.reduce((t,m)=>t+m.box.filter(b=>b.pid===p.id).reduce((k,b)=>k+b[f],0),0);
    const gl=s.goals.filter(x=>ids.has(x.mid)&&!inBox.has(x.mid)&&!x.so);
    const g=bs("g")+gl.filter(x=>x.scorer===p.id).length;
    const a=bs("a")+gl.filter(x=>x.a1===p.id||x.a2===p.id).length;
    const u=bs("u")+s.pens.filter(x=>ids.has(x.mid)&&x.pid===p.id).reduce((t,x)=>t+(Number(x.min)||0),0);
    /* Som serielistan: gp = alla matcher, mål/assist/utvisningar totalt. Målvaktsfälten som målvaktslistan:
       gg = matcher som målvakt (roleIn), gpl = i mål, gga/gsv från protokollen. */
    const gkm=ms.filter(m=>roleIn(m,p)==="MV"),gks=ms.flatMap(m=>(m.gk||[]).filter(q=>q.pid===p.id&&q.sv!=null));
    out.push({season:s.tp.season,ssid:s.tp.ssid,sn:s.serie,t:s.tp.abbr||s.lag,tid:s.tp.tid,gp:ms.length,g,a,u,own:true,
      gq:1,gg:gkm.length,gpl:new Set(ms.filter(m=>(m.gk||[]).some(q=>q.pid===p.id)).map(m=>m.id)).size,gga:gks.reduce((t,q)=>t+(q.ga||0),0),gsv:gks.reduce((t,q)=>t+(q.sv||0),0)});
  });
  return out;
}
/* Sparad karriär + egna rader för serier som karriären saknar */
function careerRows(id,c){
  const rows=careerTotals(c?c.rows.slice():[]);
  ownCareerRows(id).forEach(o=>{if(!rows.some(r=>r.season===o.season&&r.ssid===o.ssid))rows.push(o)});
  return rows.sort((a,b)=>b.season-a.season||b.gp-a.gp);
}
/* Nivåns hela lista i varje delserie (t.ex. U14 Valkoinen och Sininen 2025–26): samma siffror för
   spelaren i flera delserier på samma nivå. Registret märker sådana rader (agg, exakt via listans hash).
   Direktsökta rader känns igen på samma siffror i minst 3 delserier på samma nivå och i samma lag (en
   slump är osannolik). Raden räknas en gång med nivåns namn och ersätter spelarens andra rader på
   samma nivå i samma lag (de ingår redan i nivåns siffror). Samma regel som Workerns levelTotals. */
function careerTotals(rows){
  const k=r=>[r.season,r.tid,r.lv,r.gp,r.g,r.a,r.u].join("|"),n=new Map();
  rows.filter(r=>r.lv&&!r.src).forEach(r=>{const x=k(r);n.set(x,(n.get(x)||new Set()).add(r.ssid))});
  const agg=r=>r.agg||(r.lv&&!r.src&&(n.get(k(r))||new Set()).size>=3);
  const keep=new Map(),lv=new Set();
  rows.filter(agg).sort((a,b)=>a.ssid-b.ssid).forEach(r=>{const x=k(r);if(keep.has(x))return;keep.set(x,{...r,sn:r.lv||r.sn,agg:1});lv.add(r.season+"|"+r.tid+"|"+r.lv)});
  if(!keep.size)return rows;
  return [...keep.values(),...rows.filter(r=>!agg(r)&&!(r.lv&&lv.has(r.season+"|"+r.tid+"|"+r.lv)))];
}
function careerCard(x){
  if(!REG[x.id])setTimeout(()=>careerReg(x.id),0);
  const c=SC[x.id]&&SC[x.id].car,busy=S.car&&S.car.id===x.id,miss=carMissing(x,c),regBusy=REG[x.id]==="busy"||!REG[x.id];
  const lbl=!c?T("Hämta karriären","Hae ura"):miss&&miss.length?T(`Sök saknade säsonger (${miss.length})`,`Hae puuttuvat kaudet (${miss.length})`):T("↻ Uppdatera karriären","↻ Päivitä ura");
  const btn=busy?`<p class="note"><b>${esc(S.car.msg)}</b>${S.car.slow?`<br>${T("Tulospalvelu begränsar antalet anrop, så hämtningen fortsätter långsammare. Du kan lämna sidan öppen och göra annat.","Tulospalvelu rajoittaa kyselyjen määrää, joten haku jatkuu hitaammin. Voit jättää sivun auki ja tehdä muuta.")}`:""}</p><button class="btn small" data-a="car-stop">${T("Avbryt","Keskeytä")}</button>`
    :regBusy&&!c?`<p class="note"><b>${T("Hämtar karriären…","Haetaan uraa…")}</b></p>`
    :c&&c.reg&&miss&&!miss.length?""
    :`<div class="ctrls" style="margin-top:10px">${plSel("car-scope",T("Var","Missä"),CAR_SCOPES(),S.carScope==="all"?"all":"near")}<button class="btn${c&&!(miss&&miss.length)?"":" primary"}" data-a="car-load" data-id="${esc(x.id)}" ${S.car?"disabled":""}>${lbl}</button></div>`;
  let body="";const rows=careerRows(x.id,c);
  if(rows.length){
    /* Utespelare: matcher minus matcherna som målvakt. Mål, assist och utvisningar kan tulospalvelu inte
       dela upp per roll: har spelaren inga matcher som utespelare i serien hör de till målvakten. */
    const R=rows.map(r=>{const gg=r.gg||0,sgp=Math.max(0,r.gp-gg),only=gg>0&&sgp===0;return {...r,gg,sgp,only}});
    const skr=R.filter(r=>!r.only),gkr=R.filter(r=>r.gg>0),mixed=gkr.some(r=>!r.only);
    const sum=(L,f)=>L.reduce((t,r)=>t+(f(r)||0),0);
    const name=r=>`<b>${esc(r.t)}</b><br><small class="mu">${esc(r.sn)}</small>`;
    /* Delsumma per säsong när spelaren har flera lag eller serier samma säsong (raderna ligger i säsongsordning). */
    const bySeason=(L,row,subRow)=>L.map((r,i)=>{const last=i===L.length-1||L[i+1].season!==r.season,grp=last?L.filter(q=>q.season===r.season):[];
      return row(r)+(last&&grp.length>1?subRow(grp,r.season):"")}).join("");
    /* data-src: app = räknat ur appens egna matchprotokoll, p = registrets rader ur protokollen */
    const src=r=>r.own?' data-src="app"':r.src==="p"?' data-src="p"':"";
    const tr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}${src(r)}><td>${a}</td><td>${b}</td><td>${r.gp}</td><td>${r.g}</td><td>${r.a}</td><td class="b">${r.g+r.a}</td><td>${r.u}</td></tr>`;
    const sk=skr.length?`${gkr.length?`<h3 class="sec">${T("Som utespelare","Kenttäpelaajana")}</h3>`:""}<table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("Mål","M")}</th><th>${T("Ass","S")}</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${bySeason(skr,r=>tr(seasonTxt(r.season)+(r.gg?" *":""),name(r),{...r,gp:r.sgp}),(L,s)=>{const gp=sum(L,r=>r.sgp),p=sum(L,r=>r.g+r.a);return tr("",`<b>${T("Totalt","Yhteensä")} ${seasonTxt(s)}</b>${gp?`<br><small class="mu">${(p/gp).toFixed(2).replace(".",",")} ${T("poäng per match","pistettä per ottelu")}</small>`:""}`,{gp,g:sum(L,r=>r.g),a:sum(L,r=>r.a),u:sum(L,r=>r.u)},"stot")})}${skr.length>1?tr(T("Totalt","Yhteensä"),"",{gp:sum(skr,r=>r.sgp),g:sum(skr,r=>r.g),a:sum(skr,r=>r.a),u:sum(skr,r=>r.u)},"tot"):""}</tbody></table>`:"";
    const gtr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}${src(r)}><td>${a}</td><td>${b}</td><td>${r.gg}</td><td>${r.gpl}</td><td>${r.gga}</td><td>${r.gsv}</td><td class="b">${fmtPct(r.gsv+r.gga?r.gsv/(r.gsv+r.gga):-1)}</td><td>${r.only?r.g+r.a:"*"}</td><td>${r.only?r.u:"*"}</td></tr>`;
    const gk=gkr.length?`<h3 class="sec">${T("Som målvakt","Maalivahtina")}</h3><table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("I mål","Maal.")}</th><th>${T("Insl","PM")}</th><th>${T("Rädd","Torj")}</th><th>%</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${bySeason(gkr,r=>gtr(seasonTxt(r.season),name(r),r),(L,s)=>gtr("",`<b>${T("Totalt","Yhteensä")} ${seasonTxt(s)}</b>`,{gg:sum(L,r=>r.gg),gpl:sum(L,r=>r.gpl),gga:sum(L,r=>r.gga),gsv:sum(L,r=>r.gsv),only:L.every(r=>r.only),g:sum(L,r=>r.g),a:sum(L,r=>r.a),u:sum(L,r=>r.u)},"stot"))}${gkr.length>1?gtr(T("Totalt","Yhteensä"),"",{gg:sum(gkr,r=>r.gg),gpl:sum(gkr,r=>r.gpl),gga:sum(gkr,r=>r.gga),gsv:sum(gkr,r=>r.gsv),only:!mixed,g:sum(gkr,r=>r.g),a:sum(gkr,r=>r.a),u:sum(gkr,r=>r.u)},"tot"):""}</tbody></table>
      <p class="note">${T("M = uppställd som målvakt · I mål = spelade i mål","O = kokoonpanossa maalivahtina · Maal. = pelasi maalissa")}${mixed?"<br>"+T("* Både utespelare och målvakt i serien. Tulospalvelu delar inte upp mål, assist och utvisningar per roll, så de står bland utespelarstatistiken.","* Sekä kenttäpelaaja että maalivahti sarjassa. Tulospalvelu ei jaa maaleja, syöttöjä ja jäähyjä roolin mukaan, joten ne ovat kenttäpelaajatilastoissa."):""}</p>`:"";
    body=sk+gk;
  }else if(c)body=`<p class="note">${T("Ingen statistik hittades. Förbundet publicerar spelarstatistik först från U13.","Tilastoja ei löytynyt. Liitto julkaisee pelaajatilastot vasta U13:sta alkaen.")}</p>`;
  const when=c?new Date(c.at).toLocaleDateString(loc(),{day:"numeric",month:"short",year:"numeric"}):"";
  const meta=[c&&c.y?T("Född ","Syntynyt ")+esc(c.y):"",c?T("uppdaterad ","päivitetty ")+esc(when):""].filter(Boolean).join(" · ");
  const missTxt=miss&&miss.length?T(`Saknas än: ${miss.map(seasonTxt).join(", ")}. Tryck på knappen för att söka dem serie för serie i tulospalvelu. Det kan ta några minuter.`,`Puuttuu vielä: ${miss.map(seasonTxt).join(", ")}. Paina painiketta, niin ne haetaan tulospalvelusta sarja kerrallaan. Se voi kestää muutaman minuutin.`):"";
  return `<div class="card"><h2>${T("Karriär","Ura")}${infoBtn("car")}</h2>${body}
    ${meta?`<p class="note">${meta}</p>`:""}${missTxt&&!busy?`<p class="note">${missTxt}</p>`:""}${btn}</div>`;
}
function clipsCard(x){
  const src=clipSources(x.id);if(!src.length)return "";
  const many=uniq(src.map(q=>q.tid)).length>1,c=SC[x.id]&&SC[x.id].clips,busy=S.clip&&S.clip.id===x.id,hasCar=!!(SC[x.id]&&SC[x.id].car);
  const opts=CLIP_PER(many).filter(([v])=>v!=="s2"||hasCar),per=opts.some(([v])=>v===S.clipPer)?S.clipPer:"10";
  const ctl=busy?`<p class="note"><b>${esc(S.clip.msg)}</b></p>`
    :`<div class="ctrls" style="margin-top:10px">${plSel("clip-per",T("Sök i","Hae"),opts,per)}<button class="btn primary" data-a="clip-load" data-id="${esc(x.id)}" ${S.clip?"disabled":""}>${T("Hämta klipp","Hae klipit")}</button></div>`;
  let body="";
  if(c&&!c.list.length)body=`<p class="note">${T(`Inga klipp hittades i ${c.n} matcher (${c.nb} sända på Leijonat TV).`,`Klippejä ei löytynyt ${c.n} ottelusta (${c.nb} lähetetty Leijonat TV:ssä).`)}</p>`;
  else if(c){
    const KN={g:T("Mål","Maali"),a:T("Assist","Syöttö"),u:T("Utvisning","Jäähy")},byG=[];
    c.list.forEach(e=>{let g=byG.find(o=>o.gid===e.gid);if(!g)byG.push(g={gid:e.gid,d:e.d,o:e.o,h:e.h,a:e.a,w:e.w,sn:e.sn,ev:[]});g.ev.push(e)});
    /* Hemmalag–bortalag med spelarens lag i fetstil, och serien. Klipp sparade före 2026-12-23 har bara motståndaren (o). */
    const tm=(g,k)=>g.w===k?`<b>${esc(g[k]||"–")}</b>`:esc(g[k]||"–");
    const gh=g=>g.w?`${tm(g,"h")} – ${tm(g,"a")}${g.sn?`<small>${esc(g.sn)}</small>`:""}`:`${T("mot","vs")} ${esc(g.o||"–")}`;
    body=byG.map(g=>`<div class="clipg"><div class="cgh"><span>${esc(cap1(fmtDate(g.d,true)))}</span> · ${gh(g)}</div>${g.ev.map(e=>`<a class="clip ${e.k}" href="${esc(ltvHref(e.b,e.gid,e.s,e.sec))}"${ltvTarget(ltvHref(e.b,e.gid,e.s,e.sec))}><span class="ltv">${ic("play")}</span><b>${KN[e.k]}</b><span class="mu">${mmss(e.gt)}</span></a>`).join("")}</div>`).join("")
      +`<p class="note">${T(`${c.list.length} klipp i ${c.n} matcher (${c.nb} sända).`,`${c.list.length} klippiä ${c.n} ottelusta (${c.nb} lähetetty).`)}</p>`;
  }
  if(c&&(c.teams||[]).length>1)body+=`<p class="note">${T("Sökt i lagen","Haettu joukkueista")}: ${esc(c.teams.join(", "))}</p>`;
  return `<div class="card"><h2>${T("Klipp från Leijonat TV","Klipit Leijonat TV:stä")}</h2>${c?"":`<p class="note" style="margin:0">${T("Spelarens mål, assist och utvisningar som videoklipp. Kräver prenumeration på Leijonat TV.","Pelaajan maalit, syötöt ja jäähyt videoklippeinä. Vaatii Leijonat TV -tilauksen.")}</p>`}${body}${ctl}</div>`;
}
function followBtn(x){const on=isFol(x.id);return `<button class="btn small" data-a="fp-follow" data-id="${esc(x.id)}" aria-pressed="${on}">${on?"★ "+T("Följer","Seurataan"):"☆ "+T("Följ spelaren","Seuraa pelaajaa")}</button>`}
const teamFollowed=x=>D.seasons.some(s=>s.tp&&s.tp.tid===x.tid&&s.tp.season===x.season);
function viewScout(x){
  const r=x.row,kpi=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const back=`<button class="link" data-a="fp-back">${ic("back")}${T("Tillbaka","Takaisin")}</button>`;
  const hd=head(esc(x.n),esc([x.t,x.sname,x.season?seasonTxt(x.season):""].filter(Boolean).join(" · "))+(x.y?`<br>${T("Född","Syntynyt")} ${esc(x.y)}`:""),"",{logo:x.t||"",acts:false});
  const acts=`<div class="ctrls">${followBtn(x)}${x.tid&&x.ssid&&!teamFollowed(x)?`<button class="btn" data-a="fp-team" data-id="${esc(x.id)}">${T("Följ laget","Seuraa joukkuetta")} ${esc(x.t||"")}</button>`:""}</div>`;
  const now=r?`<div class="card"><h2>${T("Den här serien","Tämä sarja")}</h2><div class="kpis">${kpi(r.gp,T("Matcher","Ottelut"))}${kpi(r.g,T("Mål","Maalit"))}${kpi(r.a,T("Assist","Syötöt"))}${kpi(r.g+r.a,T("Poäng","Pisteet"))}</div><p class="note">${avg(r.g+r.a,r.gp)} ${T("poäng per match","pistettä per ottelu")} · ${r.u} ${T("utv.min","jäähymin")}</p></div>`:"";
  return back+`<div class="teamwrap">${hd}<div class="teambody">${acts}${now}${careerCard(x)}${pctCard(x)}${clipsCard(x)}</div></div>`;
}
/* Karriär, klipp och följ-knapp på det egna lagets spelarsida */
function scoutSection(p){
  const x=p.tpid?scoutInfo(p.tpid):null;if(!x)return "";
  return `<div class="ctrls">${followBtn(x)}</div>${careerCard(x)}${pctCard(x)}${clipsCard(x)}`;
}
function searchHtml(){
  const q=S.q||"";if(q.trim().length<2)return "";
  const r=searchPlayers(q);
  return r.length?`<div class="list">${r.map(x=>`<button class="li" data-a="fp-open" data-id="${esc(x.id)}"><div class="lm"><b>${esc(x.n)}${isFol(x.id)?" ★":""}</b><small>${esc([x.t,x.sname].filter(Boolean).join(" · "))}</small></div>${ic("chev","chev")}</button>`).join("")}</div>`
    :`<p class="note info1">${T("Inga träffar bland spelarna i de serier du hämtat.","Ei osumia hakemiesi sarjojen pelaajista.")}</p>`;
}
function followCard(){
  const M=knownPlayers(),list=FOL.map(f=>M.get(f.id)||f);
  const row=x=>`<button class="li" data-a="fp-open" data-id="${esc(x.id)}"><span class="nr" style="color:var(--accent)">${ic("starf")}</span><div class="lm"><b>${esc(x.n)}</b><small>${esc([x.t,x.sname,x.season?seasonTxt(x.season):""].filter(Boolean).join(" · "))}</small></div>${ic("chev","chev")}</button>`;
  return `<label class="srch"><input class="in" id="fp-q" type="search" autocomplete="off" value="${esc(S.q||"")}" placeholder="${T("Sök spelare i hämtade serier","Hae pelaajaa haetuista sarjoista")}" aria-label="${T("Sök spelare","Hae pelaaja")}"></label>
    <div id="fp-res">${searchHtml()}</div>
    <div class="sechead"><h3>${T("Följda spelare","Seuratut pelaajat")}</h3>${list.length?`<span class="count">${list.length}</span>`:""}</div>
    ${list.length?`<div class="list">${list.map(row).join("")}</div>`:`<p class="note info1">${T("Öppna en spelare och tryck på ☆ Följ för att följa spelaren.","Avaa pelaaja ja paina ☆ Seuraa seurataksesi pelaajaa.")}</p>`}`;
}
