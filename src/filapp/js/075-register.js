/* ---------- matchregistret ----------
   Vårt eget register (proxy/worker.js, "Matchregistret") har hela matcher utan namn: bara spelar-ID och
   tröjnummer. Appen läser matcherna därifrån i ett enda anrop och packar upp dem till tulospalvelus form, så att
   alla räkneregler (080, 085) är desamma vart matchen än kommer ifrån. Svarar registret inte, saknas matchen
   eller finns någon i laget som appen inte har namnet på, hämtas matchen från tulospalvelu som förut.
   Namn: egna spelare känns igen på spelar-ID. Motståndarnas och domarnas namn hämtas från tulospalvelu när
   matchen öppnas (sheetNames) och sparas i telefonen. */
const REG_V=1; /* = MATCH_V i Workern */
const canUnzip=()=>typeof DecompressionStream!=="undefined"&&typeof Response!=="undefined"&&typeof atob!=="undefined";
async function unzipB64(z){
  return new Response(new Blob([Uint8Array.from(atob(z),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
/* Samma kod som i proxy/worker.js (ett test jämför dem) */
function unpackGame(p) {
  const m = p.m, T = [m.h[0], m.a[0]], KG = { s: "GK_start", c: "GK_change", o: "GK_out", i: "GK_in", t: "Timeout" };
  const g = { GameID: m.i, SubSerieID: m.ss, SubSerieName: m.sn, LevelName: m.lv, GameDate: m.d, GameTime: m.t ? m.t + ":00" : "", HomeTeam: T[0], AwayTeam: T[1], HomeTeamAbbrv: m.h[1], AwayTeamAbbrv: m.a[1],
    HomeGoals: m.s[0], AwayGoals: m.s[1], GameStatus: 2, FinishedType: m.f, GameEffTime: m.e, RinkName: m.r, Spectator: m.sp, SmallAreaGame: m.sa || 0, DeniedStats: m.ds || 0, DeniedResults: 0,
    ...(p.pg && p.pg.length ? { PeriodSummary: { PlayedPeriods: p.pg.length, PeriodGoals: { Home: p.pg.map(x => x[0]), Away: p.pg.map(x => x[1]) } } } : {}) };
  const obj = (a, k) => (a || []).map(x => ({ [k]: x }));
  const rep = p.ev ? {
    GamesUpdate: [{ Id: m.i, StartTime: m.t, Arena: m.r, Spectators: m.sp, FinishedType: m.f }],
    GameLogsUpdate: p.ev.map(e => {
      const b = { TeamId: T[e[1]], Period: e[2], GameTime: e[3] };
      if (e[0] === "g") return { Type: "Goal", ...b, Key: e[4] || null, ScorerJersey: e[5] || 0, FirstAssistJersey: e[6] || 0, SecondAssistJersey: e[7] || 0, GoalType: e[8] || "",
        HomeTeamGoals: e[9] === -1 ? null : e[9] || 0, AwayTeamGoals: e[10] === -1 ? null : e[10] || 0, Plus: e[11] || "", Minus: e[12] || "", GoalSpecialTypeEN: e[13] || "" };
      if (e[0] === "u") return { Type: "Penalty", ...b, Key: e[4] || null, Jersey: e[5] || 0, PenaltyMinutesNumber: e[6] || 0, PenaltyReasonsFI: e[7] || "", PenaltyReasonsEN: e[8] || "" };
      if (e[0] === "t") return { Type: KG.t, ...b };
      return { Type: KG[e[0]], ...b, GoalkeeperJersey: e[4] || 0, PreviousGoalkeeperJersey: e[5] || 0 };
    }),
    Referees: [],
    PeriodSummary: { PlayedPeriods: p.ps.n, PeriodGoals: obj(p.ps.g, "Goals"), PeriodSaves: obj(p.ps.sv, "Saves"), PeriodPenMins: obj(p.ps.pim, "PenMins"), PeriodPPGoals: obj(p.ps.pp, "PPGoals"), PeriodPPMins: obj(p.ps.ppm, "PPMins"), PeriodSHGoals: obj(p.ps.sh, "SHGoals") },
    GoalkeeperSummary: (p.gk || []).map(t => ({ TeamName: t[0], TeamGoalkeepers: t[1].map(k => ({ GkJersey: k[0], GkSaves: k[1].map(x => ({ Period: x[0], Saves: x[1] })) })) })),
  } : null;
  const ro = (L, tid) => ({ Players: (L || []).map(x => ({ PersonID: x[0], TeamID: tid, JerseyNr: x[1] || 0, RoleAbbrv: x[2] || "", Goals: x[3] || 0, Assists: x[4] || 0, PenMin: x[5] || 0, GA: x[6] || 0, Saves: x[7] || 0,
    Shots: x[8] || 0, WinFO: x[9] || 0, LossFO: x[10] || 0, Toi: x[11] || 0, Shifts: x[12] || 0, TimeOnIce: x[13] || 0 })) });
  const lt = p.lt === undefined ? undefined : !p.lt ? { b: null, evs: [] } : { b: { id: p.lt.b, streamStart: p.lt.ss ? new Date(p.lt.ss).toISOString() : null }, evs: p.lt.ev.map(e => ({
    eventType: e[0] === "g" ? "GOAL" : "PENALTY", teamType: e[1] ? "AWAY" : "HOME", period: e[2] || 0, timeInSecs: e[3] || 0, timeStamp: new Date(p.lt.ss + (e[4] || 0)).toISOString(),
    actionPlayer: { extId: String(e[5] || "") }, assistingPlayers: (e[6] || []).map(x => ({ extId: String(x) })), extId: String(e[7] || ""), durationInSecs: e[8] || 0, name: e[9] || "" })) };
  return { g, rep, sum: { HomeTeamGameRoster: ro(p.ro[0], T[0]), AwayTeamGameRoster: ro(p.ro[1], T[1]) }, lt };
}
async function regOpen(row){
  try{const p=row&&row.v===REG_V&&row.z?JSON.parse(await unzipB64(row.z)):null;return p&&p.v===REG_V?p:null}catch(e){return null}
}
/* Matcher ur registret: Map GameID → rad. Aldrig fel: utan registret blir den tom. */
let regOn=!!LS.get("reg",false); /* registret har svarat (utan det visas inte det som bygger på alla lags matcher) */
const regSet=v=>{if(v!==regOn){regOn=v;LS.set("reg",v)}};
async function regMatches(q){
  if(!canUnzip())return new Map();
  try{const d=await tp("matches",q);if(!d||!Array.isArray(d.games))return new Map();regSet(d.v===REG_V);return new Map(d.games.map(x=>[x.gid,x]))}catch(e){if(e.status===404)regSet(false);return new Map()}
}
/* En match: finns den inte i registret hämtar Workern den från tulospalvelu, sparar den och svarar. */
async function regMatch(season,g){
  if(!canUnzip())return null;
  try{const d=await tp("match",{season,gid:g.GameID,fp:tpFp(g)});return (d&&d.game)||null}catch(e){return null}
}
/* Uppackad match för laget, med de egna spelarnas namn ifyllda, eller null om den inte går att använda:
   annat resultat än i spelschemat, eller någon i laget som appen inte känner till vid namn. */
async function regGame(s,g,row){
  if(!row||row.fp!==tpFp(g))return null;
  const p=await regOpen(row);if(!p)return null;
  const u=unpackGame(p),home=g.HomeTeam===s.tp.tid,R=(home?u.sum.HomeTeamGameRoster:u.sum.AwayTeamGameRoster).Players;
  if(!R.length)return null;
  const by=new Map(s.players.filter(x=>x.tpid&&x.tpName).map(x=>[x.tpid,x])),nrs=new Set();
  for(const r of R){const q=by.get(r.PersonID);if(!q)return null;r.FirstName=q.tpName;r.LastName="";nrs.add(r.JerseyNr)}
  /* Alla nummer i lagets händelser ska finnas i uppställningen, annars behövs namnet i protokollet */
  for(const l of (u.rep&&u.rep.GameLogsUpdate)||[]){
    const own=l.TeamId===s.tp.tid,L=[...(own?[l.ScorerJersey,l.FirstAssistJersey,l.SecondAssistJersey,l.Jersey,l.GoalkeeperJersey]:[]),...(l.Type==="Goal"?tpNrs(own?l.Plus:l.Minus):[])];
    if(L.some(n=>Number(n)>0&&!nrs.has(Number(n))))return null;
  }
  u.sum.slim=1;u.at=row.at;
  return u;
}
/* Lagets träningsmatcher (förbundets nivåer "Harjoitusottelut") ligger i egna serier och syns inte i lagets
   spelschema, men registret känner till dem. Ger [{g, rg}] där g är spelschemats rad (g.tr = 1) och rg den
   uppackade matchen, eller null om den måste hämtas från tulospalvelu. */
async function regPractice(s,season,tid,have){
  const out=[];
  for(const r of (have||await regMatches({season,tid,tr:1})).values()){
    if(!r.tr)continue;
    const p=await regOpen(r);if(!p||!p.ev)continue;
    const g={...unpackGame(p).g,tr:1};
    if(g.HomeTeam===tid||g.AwayTeam===tid)out.push({g,rg:await regGame(s,g,r)});
  }
  return out.sort((a,b)=>String(a.g.GameDate).localeCompare(String(b.g.GameDate)));
}
/* Leijonat TV:s videotider ur registret, i samma form som ltvLoad ger. at = när registret hämtade dem. */
const regLtv=(rg,at)=>{const b=rg.lt.b,ss=b&&Date.parse(b.streamStart);return ss?{at,id:b.id,v:LTV_V,t:ltvTimes(rg.lt.evs,ss)}:{at}};
/* Motståndarens och domarnas namn i en match som kommit ur registret (sheet.nn). Hämtas när matchen öppnas,
   genom Workerns cache, och bara en gång. Misslyckas det visas numren, och nästa gång provas det igen. */
const nmBusy=new Set(),nmTried=new Map();
function sheetNames(m){
  const s=cur(),sh=m.sheet;
  if(!s||!s.tp||!m.gid||!sh||!sh.nn||nmBusy.has(m.id)||Date.now()-(nmTried.get(m.id)||0)<6e4)return;
  nmBusy.add(m.id);nmTried.set(m.id,Date.now());
  const q={gameid:m.gid,season:s.tp.season,v:m.fp};
  Promise.all([tp("game/helpers/getsummary",{...q,subSerieId:s.tp.ssid,gamelength:0}),sh.box?null:tp("gamereport/getgamereportdata",q).catch(()=>null)])
    .then(([sum,rep])=>{if(m.sheet===sh&&nameSheet(sh,sum,rep))persist()},()=>{})
    .then(()=>{nmBusy.delete(m.id);if(S.mid===m.id&&!S.ev&&!S.mform)render(true)});
}
/* Fyller i namnen i sheet. Ger false om svaret saknar uppställningar. */
function nameSheet(sh,sum,rep){
  const N={h:new Map(),a:new Map()};
  [["h",sum&&sum.HomeTeamGameRoster],["a",sum&&sum.AwayTeamGameRoster]].forEach(([k,r])=>((r&&r.Players)||[]).forEach(x=>N[k].set(Number(x.JerseyNr),tpName(x.FirstName,x.LastName))));
  if(!N.h.size&&!N.a.size)return false;
  const g=((rep&&rep.GameLogsUpdate)||[]).find(l=>l.TeamId);
  if(g&&rep.GamesUpdate&&rep.GamesUpdate[0]&&rep.GamesUpdate[0].HomeTeam){ /* nummer som saknas i uppställningen: namnet i protokollet */
    const hid=rep.GamesUpdate[0].HomeTeam.Id,put=(l,nr,n)=>{const M=N[l.TeamId===hid?"h":"a"];if(Number(nr)>0&&!M.get(Number(nr))&&tpLogName(n))M.set(Number(nr),tpLogName(n))};
    rep.GameLogsUpdate.forEach(l=>{put(l,l.ScorerJersey,l.ScorerName);put(l,l.FirstAssistJersey,l.FirstAssistName);put(l,l.SecondAssistJersey,l.SecondAssistName);put(l,l.Jersey,l.Name);put(l,l.GoalkeeperJersey,l.GoalkeeperName)});
  }
  const nm=(sd,nr,o)=>o||N[sd].get(Number(nr))||"";
  (sh.ev||[]).forEach(e=>{e.n=nm(e.s,e.nr,e.n);[e.a1,e.a2].forEach(a=>{if(a)a[1]=nm(e.s,a[0],a[1])})});
  (sh.gk||[]).forEach(q=>{q.n=nm(q.s,q.nr,q.n)});
  if(rep&&Array.isArray(rep.Referees))sh.refs=rep.Referees.map(r=>[r.RefereeRole||"",tpLogName(r.RefereeName||"")]);
  delete sh.nn;
  return true;
}
