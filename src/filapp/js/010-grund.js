"use strict";
/* Lagets poängliga / Joukkueen pistepörssi
   Data hämtas från tulospalvelu.leijonat.fi. Egna matcher (träning, turnering) kan läggas till för hand.
   Inga spelarnamn i koden: truppen hämtas från tulospalvelu. */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS={get(k,d){try{const v=localStorage.getItem("lp_"+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem("lp_"+k,JSON.stringify(v))}catch(e){}}};
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const uid=()=>"x"+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const uniq=a=>[...new Set(a.filter(Boolean))];

/* ---------- språk ---------- */
let LANG=LS.get("lang",null)||((typeof navigator!=="undefined"&&/^fi/i.test(navigator.language||""))?"fi":"sv");
const T=(sv,fi)=>LANG==="fi"?fi:sv;
/* Finska: lagnamn i sammansättning, "APV-otteluissa", "S-Kiekko Valkoinen -otteluissa" (mellanslag före bindestrecket när namnet har flera ord) */
const fiOtt=(o,suf)=>o+(/\s/.test(o)?" -":"-")+suf;
const loc=()=>LANG==="fi"?"fi-FI":"sv-SE";
const TITLES=()=>({pts:T("Poängliga","Pistepörssi"),g:T("Målliga","Maalipörssi"),a:T("Assistliga","Syöttöpörssi"),u:T("Utvisningsliga","Jäähypörssi"),pm:T("Plus/minus","Plus/miinus")});
/* Matchtyper: serie = från tulospalvelu, tr = träningsmatch, cup = turnering */
const MT=()=>({serie:[T("Seriematch","Sarjaottelu"),T("Seriematcher","Sarjaottelut")],tr:[T("Träningsmatch","Harjoitusottelu"),T("Träningsmatcher","Harjoitusottelut")],cup:[T("Turnering","Turnaus"),T("Turneringar","Turnaukset")]});

/* ---------- lagring (localStorage på den här enheten) ---------- */
const KEY="lp_data_v1";
let storageOK=true;
function newSeason(lag,serie,sasong,players,created){return {id:uid(),lag,serie:serie||"",sasong:sasong||"",created:created||Date.now(),pm:false,players:players||[],matches:[],goals:[],ga:[],pens:[],tpSkip:[]}}
function seedData(){
  const s=newSeason("MIF","U13 Valkoinen, lohko 3b","2026–2027",[],1);
  s.tp={season:2027,ssid:4378,tid:1368627176,serieId:1787};
  return {v:2,last:null,changes:0,seasons:[s]};
}
/* Ser till att alla fält finns och att alla som har statistik i en match räknas som deltagare. */
function fixSeason(s){
  ["players","matches","goals","ga","pens","tpSkip"].forEach(k=>{if(!Array.isArray(s[k]))s[k]=[]});
  s.pm=!!s.pm;
  s.goals.forEach(g=>{g.ice=Array.isArray(g.ice)?g.ice:[]});s.ga.forEach(x=>{x.ice=Array.isArray(x.ice)?x.ice:[]});
  s.matches.forEach(m=>{m.players=uniq(Array.isArray(m.players)?m.players:[]);delete m.auto;if(!m.type)m.type=m.gid?"serie":"tr"});
  const need=[...s.goals.map(g=>[g.mid,[g.scorer,g.a1,g.a2,...g.ice]]),...s.pens.map(p=>[p.mid,[p.pid]]),...s.ga.map(x=>[x.mid,x.ice])];
  need.forEach(([mid,list])=>{const m=s.matches.find(x=>x.id===mid);if(m)list.filter(Boolean).forEach(id=>{if(!m.players.includes(id))m.players.push(id)})});
  return s;
}
function loadData(){
  try{localStorage.setItem(KEY+"_t","1");localStorage.removeItem(KEY+"_t")}catch(e){storageOK=false}
  try{const r=localStorage.getItem(KEY);if(r){const d=JSON.parse(r);if(d&&Array.isArray(d.seasons)){d.changes=d.changes||0;d.seasons.forEach(fixSeason);d.v=2;return d}}}catch(e){}
  return seedData();
}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){storageOK=false}}
let D=loadData();persist();
let sid=LS.get("sid",null);
if(!D.seasons.find(s=>s.id===sid))sid=D.seasons[0]?D.seasons[0].id:null;
let players=[],toastTimer=null;
const S={
  excl:new Set(),exclOpen:false,penX:new Set(),   // bortvalda matcher och öppnade utvisningstyper: bara under besöket, sparas aldrig
  tab:LS.get("tab","lista"),stat:LS.get("stat","pts"),top:LS.get("top","alla"),hide:LS.get("hide",true),
  ftype:LS.get("ftype","all"),fper:LS.get("fper","all"),fsit:LS.get("fsit",""),view:LS.get("view","lag"),sown:LS.get("sown",false),shot:false,
  mid:LS.get("mid",null),mform:null,ev:null,edit:null,sheet:false,toast:null,confirm:null,pending:false,imp:null,csvText:null,
  link:null,sync:null,conflicts:[],
  fp:null,fpFrom:null,q:"",car:null,clip:null,clipPer:LS.get("clipper","10"),steam:"",carScope:LS.get("carscope","near"),adv:LS.get("adv",false),fpos:LS.get("fpos",""),brkLv:LS.get("brklv",""),brkS:"",sfpos:LS.get("sfpos","")
};
if(!["lista","matcher","spel","data"].includes(S.tab))S.tab="lista";
/* withSeason: räkna med samma kod för ett tillfälligt lag (t.ex. nästa motståndare). Bara synkront. */
let CUR_S=null;
const cur=()=>CUR_S||D.seasons.find(s=>s.id===sid);
function withSeason(s,fn){const c=CUR_S,p=players;CUR_S=s;sync();try{return fn()}finally{CUR_S=c;players=p}}
const nrCmp=(a,b)=>(Number(a.nr)||0)-(Number(b.nr)||0);
function sync(){const s=cur();players=s?s.players.slice().sort(nrCmp):[]}
const vis=()=>players.filter(p=>!p.hide);
/* own=false för ändringar som kan hämtas igen från tulospalvelu (räknas inte som osparade) */
function changed(own){if(own!==false)D.changes=(D.changes||0)+1;persist();sync();render(true)}
/* Egen data = sådant som inte kan hämtas igen: egna matcher, spelare och händelser, och +/- som fyllts
   i för hand (mi, eller äldre data i serier där tulospalvelu inte har +/-). Inställningar (dölja spelare,
   +/- av/på, krockval, ta bort lag) räknas inte. Utan egen data visas inget om osparade ändringar. */
function seasonOwn(s){
  const lockedIds=new Set(s.matches.filter(locked).map(m=>m.id));
  return s.players.some(p=>!p.tpid)||s.matches.some(m=>!m.gid||(!lockedIds.has(m.id)&&(m.players.length||Array.isArray(m.res))))
    ||s.goals.concat(s.ga,s.pens).some(x=>!lockedIds.has(x.mid))||s.goals.concat(s.ga).some(x=>x.mi||(!s.pmOff&&x.ice&&x.ice.length));
}
function ownData(){return D.seasons.some(seasonOwn)}
const unsaved=()=>(D.changes||0)>0&&ownData();
const pById=id=>players.find(p=>p.id===id);
const pname=id=>{const p=pById(id);return p?p.name:T("Okänd spelare","Tuntematon pelaaja")};
const plabel=id=>{const p=pById(id);return p?"#"+p.nr+" "+p.name:T("Okänd spelare","Tuntematon pelaaja")};
const short=n=>{const w=String(n||"").trim().split(/\s+/);return w.length>1?w[0][0]+". "+w[w.length-1]:w[0]||""};
const nrs=ids=>ids.map(pById).filter(Boolean).sort(nrCmp).map(p=>p.nr).join(", ");
const matchOf=id=>{const s=cur();return s?s.matches.find(m=>m.id===id):null};
const evOf=m=>{const s=cur();return [...s.goals.filter(x=>x.mid===m.id).map(x=>({t:"g",x})),...s.ga.filter(x=>x.mid===m.id).map(x=>({t:"ga",x})),...s.pens.filter(x=>x.mid===m.id).map(x=>({t:"u",x}))].sort((a,b)=>(a.x.ts||0)-(b.x.ts||0))};
const mtype=m=>m.type||(m.gid?"serie":"tr");
/* Låst = hämtad med fullständigt protokoll. Schemamatcher (nores) och egna matcher går att redigera. */
const locked=m=>!!m.gid&&!m.nores&&!m.nostats;
const hasEvents=m=>{const s=cur();return s.goals.some(x=>x.mid===m.id)||s.ga.some(x=>x.mid===m.id)};
/* Resultat: räknas från målen, annars ett ifyllt slutresultat. null = inget resultat. */
function score(m){
  const s=cur();
  if(Array.isArray(m.ores))return m.ores;
  if(hasEvents(m)||locked(m)){
    const n=[s.goals.filter(x=>x.mid===m.id).length,s.ga.filter(x=>x.mid===m.id).length];
    /* Smålagsspel: ofta läggs bara ett enstaka mål in, så det ifyllda resultatet gäller om målen ryms i det */
    return m.small&&Array.isArray(m.res)&&n[0]<=m.res[0]&&n[1]<=m.res[1]?m.res:n;
  }
  return Array.isArray(m.res)?m.res:null;
}
const fmtScore=sc=>sc?sc[0]+"–"+sc[1]:"–";
const played=m=>locked(m)||hasEvents(m)||Array.isArray(m.res)||Array.isArray(m.ores)||m.players.length>0;
const byDateDesc=(a,b)=>String(b.date||"").localeCompare(String(a.date||""))||(b.ts||0)-(a.ts||0);
const sortedMatches=()=>cur().matches.slice().sort(byDateDesc);
function fmtDate(d,shortForm){
  if(!d)return T("Utan datum","Ei päivämäärää");
  try{return new Date(d+"T12:00:00").toLocaleDateString(loc(),shortForm?{weekday:"short",day:"numeric",month:"short"}:{weekday:"long",day:"numeric",month:"long",year:"numeric"})}catch(e){return d}
}
/* Datum i två rader för matchlistan: veckodag och dag.månad */
function fmtDay(d){
  if(!d)return {w:"",d:"–"};
  try{const x=new Date(d+"T12:00:00");return {w:cap1(x.toLocaleDateString(loc(),{weekday:"short"}).replace(".","")),d:x.getDate()+"."+(x.getMonth()+1)+"."}}catch(e){return {w:"",d}}
}
const cap1=t=>t?t.charAt(0).toUpperCase()+t.slice(1):t;
const fmtMonth=d=>{try{return new Date(d+"T12:00:00").toLocaleDateString(loc(),{month:"long",year:"numeric"})}catch(e){return ""}};

