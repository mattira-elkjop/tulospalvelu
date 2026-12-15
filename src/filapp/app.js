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
  tab:LS.get("tab","lista"),stat:LS.get("stat","pts"),top:LS.get("top","alla"),hide:LS.get("hide",true),
  ftype:LS.get("ftype","all"),fper:LS.get("fper","all"),fsit:LS.get("fsit",""),view:LS.get("view","lag"),sown:LS.get("sown",false),shot:false,
  mid:LS.get("mid",null),mform:null,ev:null,edit:null,sheet:false,toast:null,confirm:null,pending:false,imp:null,csvText:null,
  link:null,sync:null,conflicts:[],
  fp:null,fpFrom:null,q:"",car:null,clip:null,clipPer:LS.get("clipper","10"),steam:"",carScope:LS.get("carscope","near")
};
if(!["lista","matcher","spel","data"].includes(S.tab))S.tab="lista";
const cur=()=>D.seasons.find(s=>s.id===sid);
const nrCmp=(a,b)=>(Number(a.nr)||0)-(Number(b.nr)||0);
function sync(){const s=cur();players=s?s.players.slice().sort(nrCmp):[]}
const vis=()=>players.filter(p=>!p.hide);
/* own=false för ändringar som kan hämtas igen från tulospalvelu (räknas inte som osparade) */
function changed(own){if(own!==false)D.changes=(D.changes||0)+1;persist();sync();render(true)}
/* Egen data = sådant som inte kan hämtas igen: egna matcher, spelare och händelser, och +/- som fyllts
   i för hand (mi, eller äldre data i serier där tulospalvelu inte har +/-). Inställningar (dölja spelare,
   +/- av/på, krockval, ta bort lag) räknas inte. Utan egen data visas inget om osparade ändringar. */
function ownData(){
  return D.seasons.some(s=>{
    const lockedIds=new Set(s.matches.filter(locked).map(m=>m.id));
    return s.players.some(p=>!p.tpid)||s.matches.some(m=>!m.gid||(!lockedIds.has(m.id)&&(m.players.length||Array.isArray(m.res))))
      ||s.goals.concat(s.ga,s.pens).some(x=>!lockedIds.has(x.mid))||s.goals.concat(s.ga).some(x=>x.mi||(!s.pmOff&&x.ice&&x.ice.length));
  });
}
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
  if(hasEvents(m)||locked(m))return [s.goals.filter(x=>x.mid===m.id).length,s.ga.filter(x=>x.mid===m.id).length];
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

/* ---------- ikoner (inline SVG, inga externa filer) ---------- */
const ICONS={
  sync:'<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  camera:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4"/>',
  star:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  starf:'<path fill="currentColor" d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  stats:'<path d="M5 20v-7M12 20V5M19 20v-10M3 20h18"/>',
  games:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.6 3.1 2.3 3.5 5.2"/>',
  gear:'<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  back:'<path d="M15 5l-7 7 7 7"/>',
  chev:'<path d="M9 5l7 7-7 7"/>',
  play:'<path fill="currentColor" stroke="none" d="M7 4.5v15l12-7.5z"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  share:'<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  ext:'<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
};
/* Hopfällbara delar (details) behåller öppet/stängt när sidan ritas om */
const OPEN={};
const op=(k,def)=>` data-k="${k}"`+((k in OPEN?OPEN[k]:def)?" open":"");
const ic=(n,cls)=>`<svg class="ic${cls?" "+cls:""}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]||""}</svg>`;

/* ---------- lagloggor ----------
   Tulospalvelu anger loggan per lag i spelschemat (HomeImg/AwayImg), sparad per lagnamn i s.tpImg.
   Bilden ligger hos förbundets bildtjänst. Saknas den, eller går den inte att ladda, visas lagets
   initialer på en färg som räknas fram ur namnet. */
const TP_IMG="https://d3lct1h2t2q714.cloudfront.net/transform/tulospalvelu/images/associations/weblogos/200x200/";
function teamIni(n){
  const w=String(n||"").trim().split(/\s+/)[0]||"";
  if(w.length<=3&&w===w.toUpperCase())return w;
  const caps=w.replace(/[^A-ZÅÄÖ]/g,"");
  return caps.length>=2?caps.slice(0,3):w.slice(0,2).toUpperCase();
}
const hueOf=n=>{let h=0;for(const c of String(n||""))h=(h*31+c.charCodeAt(0))%360;return h};
function logo(name,cls){
  const s=cur(),img=s&&s.tpImg&&s.tpImg[name];
  return `<span class="lg${cls?" "+cls:""}" style="--h:${hueOf(name)}" aria-hidden="true"><i>${esc(teamIni(name))}</i>${img?`<img src="${esc(TP_IMG+img)}" alt="" loading="lazy" onerror="this.remove()">`:""}</span>`;
}

/* Utvisningsorsaker: protokollet har finska och engelska. Svenska namn från Svenska Ishockeyförbundets
   lista över utvisningskoder (engelska och svenska, historical.stats.swehockey.se/0203/html/fm/page0031.html).
   Saknas namnet där används namnet i förbundets regelbok (Spelregler för ishockey 2025/2026), som för
   nyare regler är engelskt (Illegal hit, Interference on the goalkeeper, Misconduct penalty m.fl.). */
const PEN_SV={"tripping":"Slag på skridsko","slashing":"Slag med klubban","hooking":"Hakning","roughing":"Hårt spel",
  "interference":"Hindra spelare","interference on skater":"Hindra spelare","interference on goalkeeper":"Interference on the goalkeeper","goalkeeper interference":"Interference on the goalkeeper",
  "high sticking":"Hög klubba","high-sticking":"Hög klubba","highsticking":"Hög klubba","holding":"Fasthållning","holding the stick":"Fasthållning av klubban","holding the mask":"Fasthållning av galler",
  "cross-checking":"Tackling med klubban","cross checking":"Tackling med klubban","crosschecking":"Tackling med klubban","boarding":"Tackling mot sargen","charging":"Otillåten tackling",
  "elbowing":"Armbågstackling","kneeing":"Knätackling","checking from behind":"Tackling i ryggen",
  "checking to the head or neck":"Tackling mot huvudet eller nacken","check to the head or neck":"Tackling mot huvudet eller nacken","checking to the head":"Tackling mot huvudet eller nacken","illegal check to the head":"Tackling mot huvudet eller nacken",
  "too many players":"För många spelare på isen","too many players on the ice":"För många spelare på isen","too many men":"För många spelare på isen","too many men on the ice":"För många spelare på isen",
  "kicking":"Sparka spelare","kicking a player":"Sparka spelare","attempt to kick":"Försök att sparka","delay of game":"Fördröjande av spelet","delaying the game":"Fördröjande av spelet",
  "unsportsmanlike conduct":"Osportsligt uppträdande","abuse of officials":"Olämpligt uppförande","misconduct":"Misconduct penalty",
  "butt-ending":"Butt ending","butt ending":"Butt ending","broken stick":"Trasig klubba","fighting":"Slagsmål","fisticuffs":"Slagsmål","clipping":"Låg tackling",
  "head-butting":"Skallning","headbutting":"Skallning","illegal equipment":"Felaktig utrustning","illegal stick":"Felaktig klubba","dangerous equipment":"Farlig utrustning",
  "throwing a stick":"Kastad klubba","leaving the bench":"Lämna spelarbåset","leaving players bench":"Lämna spelarbåset","leaving penalty bench":"Lämna utvisningsbåset",
  "handling the puck":"Felaktig handstoppning","handling the puck with the hands":"Felaktig handstoppning","closing hand on puck":"Felaktig handstoppning",
  "falling on the puck":"Felaktig blockering","displacing the net":"Flyttad målbur","refusing to start play":"Vägra att börja spela","illegal substitution":"Felaktigt spelarbyte","change of players":"Felaktigt spelarbyte"};
function penReason(r){
  if(!r)return "";
  if(LANG==="fi")return r.fi||r.en||"";
  const en=String(r.en||r.fi||"").trim(),ps=en.match(/^PS Cause:\s*(.*)$/i),core=(ps?ps[1]:en).trim();
  const sv=PEN_SV[core.toLowerCase()]||core;
  return ps?"Straffslag, orsak: "+sv.toLowerCase():sv;
}

/* ---------- filter ---------- */
const typesIn=s=>uniq(s.matches.map(mtype));
function ftype(){const s=cur();return S.ftype!=="all"&&typesIn(s).includes(S.ftype)?S.ftype:"all"}
function fMatches(){
  const s=cur(),t=ftype();
  let ms=s.matches.filter(m=>t==="all"||mtype(m)===t);
  if(S.fper!=="all")ms=ms.filter(played).sort(byDateDesc).slice(0,Number(S.fper));
  return ms;
}
/* Situation: "pp" = mål i powerplay (YV), "sh" = mål i boxplay (AV). Bara i utespelarvyn. */
const SITS=()=>({pp:T("Powerplay","Ylivoima"),sh:T("Boxplay","Alivoima")});
const hasSit=s=>s.goals.some(x=>x.pp||x.sh);
function fsit(){const s=cur();return s&&(S.fsit==="pp"||S.fsit==="sh")&&hasSit(s)&&view()==="lag"?S.fsit:""}
/* noSit: utan läget (powerplay/boxplay), t.ex. på spelarsidan där läget inte används */
function filterLabel(noSit){
  const t=ftype(),parts=[];
  if(!noSit&&fsit())parts.push(SITS()[fsit()]);
  if(t!=="all")parts.push(MT()[t][1]);
  if(S.fper!=="all")parts.push(T("senaste "+S.fper+" matcherna","viimeiset "+S.fper+" ottelua"));
  return parts.join(", ");
}

/* ---------- statistik ----------
   Roll per match: en spelare kan vara målvakt i vissa matcher och utespelare i andra (vanligt i
   juniorlag). Målvakt i matchen = stod i mål enligt protokollet (m.gk), annars uppställd som målvakt
   i matchens laguppställning eller vald som målvakt i en egen match (m.gkd). Matcher utan sådan
   uppgift (äldre data) följer spelarens position (p.pos).
   Utespelarstatistiken (gp, g, a, u, pm) räknas bara i matcher som utespelare. Målvaktsstatistiken
   (gdr = matcher som målvakt, ggp = matcher i mål, sv, gga, gw, gsec, och mål, assist och
   utvisningsminuter som målvakt: gg, gas, gu) bara i matcher som målvakt. tgp = alla matcher. */
function roleIn(m,p){
  if(!p)return "UP";
  if((m.gk||[]).some(q=>q.pid===p.id))return "MV";
  if(Array.isArray(m.gkd))return m.gkd.includes(p.id)?"MV":"UP";
  return p.pos==="MV"?"MV":"UP";
}
/* Egen match (utan protokoll) med en vald målvakt: insläppta och vinst räknas från resultatet.
   Med flera målvakter vet vi inte hur det fördelades, så bara matchen räknas. Räddningar saknas. */
function gkManual(m){
  if(locked(m)||(m.gk&&m.gk.length))return null;
  const ids=uniq(m.gkd||[]).filter(id=>m.players.includes(id));if(!ids.length)return null;
  const sc=score(m);
  return ids.map(pid=>ids.length===1&&sc?{pid,ga:sc[1],w:sc[0]>sc[1]?1:0}:{pid});
}
function computeStats(ms,sit){
  const s=cur(),m=new Map(players.map(p=>[p.id,{p,tgp:0,gp:0,g:0,a:0,u:0,pm:0,gdr:0,ggp:0,sv:0,gga:0,gsh:0,gw:0,gsec:0,gg:0,gas:0,gu:0}]));
  ms=ms||s.matches;const ids=new Set(ms.map(x=>x.id));
  const gkIn=new Map(ms.map(x=>[x.id,new Set(uniq(x.players).filter(id=>roleIn(x,pById(id))==="MV"))]));
  const isGk=(mid,id)=>gkIn.get(mid).has(id);
  const inc=(id,f,v)=>{const o=m.get(id);if(o)o[f]+=v};
  ms.forEach(x=>uniq(x.players).forEach(id=>{inc(id,"tgp",1);inc(id,isGk(x.id,id)?"gdr":"gp",1)}));
  ms.forEach(x=>(x.gk||[]).forEach(q=>{inc(q.pid,"ggp",1);inc(q.pid,"sv",q.sv||0);inc(q.pid,"gga",q.ga||0);inc(q.pid,"gsh",(q.sv||0)+(q.ga||0));inc(q.pid,"gw",q.w||0);inc(q.pid,"gsec",q.sec||0)}));
  ms.forEach(x=>(gkManual(x)||[]).forEach(q=>{inc(q.pid,"ggp",1);inc(q.pid,"gga",q.ga||0);inc(q.pid,"gw",q.w||0)}));
  s.goals.filter(x=>ids.has(x.mid)&&!x.so&&(!sit||x[sit])).forEach(x=>{
    if(x.scorer)inc(x.scorer,isGk(x.mid,x.scorer)?"gg":"g",1);
    [x.a1,x.a2].forEach(a=>a&&inc(a,isGk(x.mid,a)?"gas":"a",1));
    if(s.pm&&!sit&&!x.pp)uniq(x.ice).forEach(id=>{if(!isGk(x.mid,id))inc(id,"pm",1)});
  });
  if(s.pm&&!sit)s.ga.filter(x=>ids.has(x.mid)&&!x.so&&!x.pp).forEach(x=>uniq(x.ice).forEach(id=>{if(!isGk(x.mid,id))inc(id,"pm",-1)}));
  if(!sit)s.pens.filter(x=>ids.has(x.mid)).forEach(x=>inc(x.pid,isGk(x.mid,x.pid)?"gu":"u",Number(x.min)||0));
  return [...m.values()].map(o=>({...o,pts:o.g+o.a,gpts:o.gg+o.gas,pct:o.gsh?o.sv/o.gsh:-1}));
}
/* Vilka roller spelaren har haft i matcherna (en spelare utan matcher följer sin position) */
const isSkater=r=>r.gp>0||(r.p.pos!=="MV"&&!r.gdr);
const isGoalie=r=>r.gdr>0||r.ggp>0||(r.p.pos==="MV"&&!r.gp);
function statKey(){const s=cur();if(S.stat==="pm"&&!s.pm)S.stat="pts";if(fsit()&&(S.stat==="u"||S.stat==="pm"))return "pts";return S.stat}
function leaderboard(){
  const k=statKey();
  const cmp={pts:(x,y)=>y.pts-x.pts||y.g-x.g||x.gp-y.gp,g:(x,y)=>y.g-x.g||y.pts-x.pts||x.gp-y.gp,a:(x,y)=>y.a-x.a||y.pts-x.pts||x.gp-y.gp,u:(x,y)=>y.u-x.u||y.gp-x.gp,pm:(x,y)=>y.pm-x.pm||y.gp-x.gp}[k];
  let rows=computeStats(fMatches(),fsit()).filter(r=>!r.p.hide&&isSkater(r)).sort((x,y)=>cmp(x,y)||nrCmp(x.p,y.p));
  if(S.hide)rows=rows.filter(r=>k==="pm"?r.gp>0:r[k]>0);
  let rank=0,prev=null;
  rows.forEach((r,i)=>{if(r[k]!==prev){rank=i+1;prev=r[k]}r.rank=rank});
  if(S.top!=="alla")rows=rows.slice(0,Number(S.top));
  return rows;
}
const fmtPM=v=>v>0?"+"+v:String(v);

/* ---------- vyer ---------- */
function banner(){
  const s=cur(),ms=fMatches(),ids=new Set(ms.map(m=>m.id));
  const g=s.goals.filter(x=>ids.has(x.mid)).length,ga=s.ga.filter(x=>ids.has(x.mid)).length;
  const mins=s.pens.filter(x=>ids.has(x.mid)).reduce((t,x)=>t+(Number(x.min)||0),0);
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
function views(){const s=cur(),v=[["lag",T("Utespelare","Pelaajat")]];if(hasGk(s))v.push(["mv",T("Målvakter","Maalivahdit")]);if(s.matches.some(m=>score(m)))v.push(["team",T("Laget","Joukkue")]);if(s.tpSeries&&s.tpSeries.length)v.push(["serie",T("Serien","Sarja")]);if(s.tpTable&&s.tpTable.rows.length)v.push(["tabell",T("Tabell","Taulukko")]);return v}
function view(){return views().some(([v])=>v===S.view)?S.view:"lag"}
/* Rangordning i serien för en statistik (delad placering vid lika värde) */
function seriesRanked(k){
  const s=cur(),hid=new Set(players.filter(p=>p.hide&&p.tpid).map(p=>p.tpid));
  const rows=(s.tpSeries||[]).filter(r=>!hid.has(r.id)).map(r=>({...r,pts:(r.g||0)+(r.a||0)}));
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
  const s=cur(),k=statKey(),hasPM=(s.tpSeries||[]).some(r=>r.pm);
  const kk=k==="pm"&&!hasPM?"pts":k;
  let rows=seriesRanked(kk);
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
  const only=S.sown?s.tp.abbr||s.lag:steam?(teams.find(t=>t[0]===steam)||[])[1]:"";
  const card=head(`${esc(s.serie||s.lag)} · ${TITLES()[kk]}`,`${T("Hela serien","Koko sarja")} · ${esc(s.sasong||"")}`,only?T("Bara ","Vain ")+only:"")
    +`<div class="totals"><b>${(s.tpSeries||[]).length}</b> ${T("spelare i serien","pelaajaa sarjassa")}</div><div class="table" style="--cols:${tmpl}">${hd}${body}</div>`;
  if(S.shot)return card+shotHint();
  const segs=[["pts",T("Poäng","Pisteet")],["g",T("Mål","Maalit")],["a",T("Assist","Syötöt")],["u",T("Utv","Jäähyt")]];if(hasPM)segs.push(["pm","+/-"]);
  const teamSel=teams.length>1?`<select class="in" id="steam" aria-label="${T("Lag","Joukkue")}">${[["",T("Alla lag","Kaikki joukkueet")],["own",T("Vårt lag","Oma joukkue")+" ("+(s.tp.abbr||s.lag)+")"],...teams.filter(t=>t[0]!==String(s.tp.tid))].map(([o,t])=>`<option value="${esc(o)}" ${(S.sown?"own":steam)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`:"";
  return viewSwitch()+statSeg(segs,kk)+`<div class="ctrls">${teamSel}${topSel()}</div>`+card;
}
const selEl=(id,opts,v)=>`<select class="in" id="${id}">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
/* Filterrad: period, matchtyp, läge (powerplay/boxplay) och hur många som visas, som kompakta val */
const plSel=(id,label,opts,v)=>`<select class="in" id="${id}" aria-label="${esc(label)}">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
const topSel=()=>plSel("topn",T("Visa","Näytä"),[["all0",T("Alla spelare","Kaikki pelaajat")],["alla",T("Utan nollor","Ilman nollia")],["5","Topp 5"],["10","Topp 10"],["15","Topp 15"],["20","Topp 20"]],S.top!=="alla"?S.top:S.hide?"alla":"all0");
function filterCtrls(o){
  o=o||{};const s=cur(),types=typesIn(s),out=[];
  out.push(plSel("f-per",T("Period","Jakso"),[["all",T("Hela säsongen","Koko kausi")],["5",T("Senaste 5 matcherna","Viimeiset 5 ottelua")],["10",T("Senaste 10 matcherna","Viimeiset 10 ottelua")]],S.fper));
  if(types.length>1)out.push(plSel("f-type",T("Matchtyp","Ottelutyyppi"),[["all",T("Alla matcher","Kaikki ottelut")],...["serie","tr","cup"].filter(t=>types.includes(t)).map(t=>[t,MT()[t][1]])],ftype()));
  if(o.sit&&hasSit(s))out.push(plSel("f-sit",T("Läge","Tilanne"),[["",T("Alla lägen","Kaikki tilanteet")],["pp",SITS().pp],["sh",SITS().sh]],fsit()));
  if(o.top)out.push(topSel());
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
      for(let i=0;i<n;i++){const g=pair(sh.ps.g[i]);if(!g)continue;R.per[i]=R.per[i]||{f:0,a:0,gp:0};R.per[i].f+=o(g);R.per[i].a+=x(g);R.per[i].gp++}
      const sv=pair((sh.ps.sv||[])[tot]),gg=pair(sh.ps.g[tot]);
      if(sv&&gg){R.shotGames++;R.shots+=x(sv)+o(gg);R.shotsA+=o(sv)+x(gg)}
      const pm=pair((sh.ps.pim||[])[tot]);if(pm){R.pimGames++;R.pim+=o(pm);R.pimA+=x(pm)}
    }
    if(sh&&Array.isArray(sh.ev)&&locked(m)){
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
  if(R.shotGames||R.pimGames)cards.push(`<div class="card"><h2>${T("Per match","Per ottelu")}</h2><table class="pt"><thead><tr><th></th><th>${esc(s.tp&&s.tp.abbr||s.lag)}</th><th>${T("Motst.","Vast.")}</th></tr></thead><tbody>
    ${R.shotGames?`<tr><td>${T("Skott på mål","Laukaukset maalia kohti")}</td><td>${avg(R.shots,R.shotGames)}</td><td>${avg(R.shotsA,R.shotGames)}</td></tr><tr><td>${T("Räddnings%","Torjunta-%")}</td><td>${pctTxt(R.shotsA-R.ga*R.shotGames/Math.max(1,R.gp),R.shotsA)}</td><td>${pctTxt(R.shots-R.gf*R.shotGames/Math.max(1,R.gp),R.shots)}</td></tr>`:""}
    ${R.pimGames?`<tr><td>${T("Utvisningsminuter","Jäähyminuutit")}</td><td>${avg(R.pim,R.pimGames)}</td><td>${avg(R.pimA,R.pimGames)}</td></tr>`:""}</tbody></table></div>`);
  /* Mot varje motståndare: V–O–F och mål, flest matcher först */
  const vs=new Map();fMatches().filter(m=>score(m)).forEach(m=>{const k=m.opp||"–",[f,a]=score(m);if(!vs.has(k))vs.set(k,{n:k,gp:0,w:0,t:0,l:0,gf:0,ga:0});const x=vs.get(k);x.gp++;x[f>a?"w":f<a?"l":"t"]++;x.gf+=f;x.ga+=a});
  if(vs.size>1)cards.push(`<div class="card"><h2>${T("Mot motståndarna","Vastustajittain")}</h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>V</th><th>${T("O","T")}</th><th>${T("F","H")}</th><th>${T("Mål","Maalit")}</th></tr></thead><tbody>
    ${[...vs.values()].sort((x,y)=>y.gp-x.gp||(y.w-y.l)-(x.w-x.l)||x.n.localeCompare(y.n)).map(x=>`<tr><td>${logo(x.n,"s")}${esc(x.n)}</td><td>${x.gp}</td><td>${x.w}</td><td>${x.t}</td><td>${x.l}</td><td>${x.gf}–${x.ga}</td></tr>`).join("")}</tbody></table></div>`);
  if(R.best&&R.gp>1)cards.push(`<div class="card"><table class="pt"><tbody><tr><td>${T("Största vinst","Suurin voitto")}</td><td style="text-align:right">${R.best.d>0?`<b>${R.best.f}–${R.best.a}</b> ${T("mot","vastaan")} ${opp(R.best.m)}`:"–"}</td></tr><tr><td>${T("Största förlust","Suurin tappio")}</td><td style="text-align:right">${R.worst.d<0?`<b>${R.worst.f}–${R.worst.a}</b> ${T("mot","vastaan")} ${opp(R.worst.m)}`:"–"}</td></tr></tbody></table></div>`);
  const hd=head(`${esc(s.lag)} · ${T("Laget","Joukkue")}`,esc([s.serie,s.sasong].filter(Boolean).join(" · ")),filterLabel(),{logo:ownName(s)});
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
  const role=dual?T("Utespelare och målvakt","Kenttäpelaaja ja maalivahti"):gkR&&!sk?T("Målvakt","Maalivahti"):T("Utespelare","Kenttäpelaaja");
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
    cards.push(`<div class="card">${h2(T("Som målvakt","Maalivahtina"),tot.gdr||tot.ggp)}<div class="kpis">${kpi(tot.ggp,T("I mål","Maalissa"))}${kpi(tot.gw,T("Vinster","Voitot"))}${kpi(fmtPct(tot.pct),T("Rädd%","Torj%"))}${kpi(Math.round(tot.gsec/60),T("Minuter","Minuutit"))}</div>
      <p class="note">${tot.sv} ${T("räddningar","torjuntaa")} · ${tot.gga} ${T("insläppta","päästettyä")} · ${avg(tot.gga,tot.ggp)} ${T("insläppta per match","päästettyä per ottelu")}${extra.length?" · "+extra.join(" · "):""}</p></div>`);
  }
  const res=x=>x.sc?(x.sc[0]>x.sc[1]?"W":x.sc[0]<x.sc[1]?"L":"T"):"";
  const tr=(x,cells,sub)=>`<tr class="tap" data-a="pm-open" data-id="${esc(x.m.id)}"><td><span>${esc(cap1(fmtDate(x.m.date,true)))}</span><br><small class="mu">${esc(x.m.opp||"–")}${sub?" · "+sub:""}</small></td><td>${x.sc?`<span class="res ${res(x)} rs2">${x.sc[0]}–${x.sc[1]}</span>`:"–"}</td>${cells.map((v,i)=>`<td class="${i===2?"b":""}">${v}</td>`).join("")}</tr>`;
  const skRow=x=>tr(x,[x.g||"–",x.a||"–",x.pts||"–",x.u||"–"]);
  /* Målvakt: räddningar och minuter finns bara med protokoll. Uppställd men inte i mål = reserv. */
  const gkRow=x=>{const q=x.gk;if(!q)return tr(x,["–","–","–","–"],T("reserv","varalla"));
    const known=q.sv!=null&&q.sec!=null;return tr(x,[known?q.sv:"–",q.ga!=null?q.ga:"–",known?fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1):"–",known?Math.round((q.sec||0)/60):"–"],x.pts||x.u?[x.pts?x.g+"+"+x.a+" p":"",x.u?x.u+" min":""].filter(Boolean).join(", "):"")};
  const thSk=[T("Mål","M"),T("Ass","S"),"P",T("Utv","RM")],thGk=[T("Rädd","Torj"),T("Insl","PM"),"%","Min"];
  const table=(title,list,row,th)=>`<div class="card"><h2>${title}</h2><table class="pt pg"><thead><tr><th>${T("Match","Ottelu")}</th><th>${T("Res","Tulos")}</th>${th.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${list.slice().reverse().map(row).join("")}</tbody></table></div>`;
  if(!games.length)cards.push(`<div class="card empty">${T("Inga matcher i filtret.","Ei otteluita suodattimessa.")}</div>`);
  else if(dual){
    if(skG.length)cards.push(table(T("Matcher som utespelare","Ottelut kenttäpelaajana"),skG,skRow,thSk));
    if(gkG.length)cards.push(table(T("Matcher som målvakt","Ottelut maalivahtina"),gkG,gkRow,thGk));
  }else cards.push(gkR&&!sk?table(T("Match för match","Ottelu ottelulta"),games,x=>x.gkr?gkRow(x):skRow(x),thGk):table(T("Match för match","Ottelu ottelulta"),games,skRow,thSk));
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
  const sub=[t!=="serie"?`<span class="tag">${esc(MT()[t][0])}</span>`:"",r?`<span class="res ${r}">${rl}</span>`:"",ot?`<span class="ot">${ot}</span>`:""].filter(Boolean).join(" ");
  return `<button class="gm" data-a="m-open" data-id="${esc(m.id)}"><div class="gd"><b>${esc(d.d)}</b>${esc(d.w)}</div>${side(x.h,x.home,"h")}<div class="sc"><b>${hs==null?"–":hs}–${as==null?"–":as}</b>${sub?`<small>${sub}</small>`:""}</div>${side(x.a,!x.home,"a")}</button>`;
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
    <div class="rowbtns"><button class="btn small" data-a="mf-all">${T("Välj alla","Valitse kaikki")}</button><button class="btn small" data-a="mf-none">${T("Rensa","Tyhjennä")}</button>${last?`<button class="btn small" data-a="mf-last" data-id="${esc(last.id)}">${T("Samma som förra matchen","Sama kuin edellisessä")}</button>`:""}</div>
    <div class="grid">${pick.map(p=>chip(p,{sel:f.sel.includes(p.id),act:"mf-tog"})).join("")}</div></div>
  ${f.sel.length?`<div class="card"><div class="cardhead"><h2>${T("Målvakt i matchen","Maalivahti ottelussa")}</h2><span class="count">${f.gk.filter(id=>f.sel.includes(id)).length} ${T("valda","valittu")}</span></div>
    <p class="note" style="margin:0 0 10px">${T("Tryck på den som stod i mål. Matchen räknas då i målvaktsstatistiken.","Napauta pelaajaa, joka pelasi maalissa. Ottelu lasketaan silloin maalivahtitilastoihin.")}</p>
    <div class="grid">${f.sel.map(pById).filter(Boolean).sort(nrCmp).map(p=>chip(p,{sel:f.gk.includes(p.id),act:"mf-gk"})).join("")}</div></div>`:""}
  <div class="savebar"><button class="btn primary" data-a="mf-save">${f.id?T("Spara ändringar","Tallenna muutokset"):T("Spara","Tallenna")}</button></div>`;
}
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
  const per=sh&&sh.ps&&sh.ps.n?sh.ps.g.slice(0,sh.ps.n).map(v=>String(v).replace("-","–")).join(", "):"";
  const info=[sh&&sh.time,sh&&sh.rink,sh&&sh.spec?sh.spec+" "+T("åskådare","katsojaa"):""].filter(Boolean).join(" · ");
  const tn=(n,cls)=>`<div class="tn ${cls}">${logo(n,"l")}<span>${esc(n)}</span></div>`;
  const share=!S.shot&&m.sheet&&Array.isArray(m.sheet.ev)&&locked(m)?`<button class="iconbtn mshare" data-a="img" title="${T("Dela som bild","Jaa kuvana")}" aria-label="${T("Dela som bild","Jaa kuvana")}">${ic("share")}</button>`:"";
  return `<div class="card mhead">${share}<div class="mdate">${esc(cap1(fmtDate(m.date)))} · ${esc(MT()[mtype(m)][0])}</div>
    <div class="mrow">${tn(x.h,"th")}<div class="msc">${hs==null?"–":hs}<span>–</span>${as==null?"–":as}</div>${tn(x.a,"ta")}</div>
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
    if(rows.length)html+=`<div class="card"><h2>${T("Matchen i siffror","Ottelu numeroina")}</h2>${cmpHead(sh.h,sh.a)}${cmpRows(rows)}</div>`;
  }
  const tr=sd=>` class="${sd}${(sd==="h")===sh.home?" own":""}"`;
  if(ps.g&&ps.g.length>1){
    const n=Math.min(ps.n||ps.g.length-1,ps.g.length-1),idx=[...Array(n).keys(),ps.g.length-1];
    const cols=idx.map((i,k)=>k===idx.length-1?"Tot":i<3?String(i+1):i===3?T("FL","JA"):T("SL","VL"));
    const G=i=>pair(ps.g[i]),SV=i=>pair((ps.sv||[])[i]);
    const shots=i=>{const g=G(i),v=SV(i);return g&&v?[v[1]+g[0],v[0]+g[1]]:null};
    const row=(label,ok,f)=>ok?`<tr class="ps"><td colspan="${cols.length+1}">${label}</td></tr>`+["h","a"].map((sd,j)=>`<tr${tr(sd)}><td>${logo(sd==="h"?sh.h:sh.a,"s")}${esc(sd==="h"?sh.h:sh.a)}</td>${idx.map(i=>{const v=f(i);return `<td>${v?v[j]:"–"}</td>`}).join("")}</tr>`).join(""):"";
    html+=`<div class="card"><h2>${T("Perioder","Erät")}</h2><table class="pt"><thead><tr><th></th>${cols.map(c=>`<th>${c}</th>`).join("")}</tr></thead><tbody>
      ${row(T("Mål","Maalit"),1,G)}${row(T("Skott på mål","Laukaukset maalia kohti"),(ps.sv||[]).length,shots)}${row(T("Räddningar","Torjunnat"),(ps.sv||[]).length,SV)}${row(T("Utvisningsminuter","Jäähyminuutit"),(ps.pim||[]).length,i=>pair(ps.pim[i]))}${row(T("Mål i powerplay","Ylivoimamaalit"),(ps.pp||[]).length,i=>pair(ps.pp[i]))}</tbody></table></div>`;
  }
  if(sh.gk&&sh.gk.length)html+=`<div class="card"><h2>${T("Målvakter","Maalivahdit")}</h2><table class="pt"><thead><tr><th></th><th>${T("Rädd","Torj")}</th><th>${T("Insl","PM")}</th><th>%</th><th>Min</th></tr></thead><tbody>${sh.gk.map(q=>`<tr${tr(q.s)}><td>${logo(q.s==="h"?sh.h:sh.a,"s")}#${q.nr} ${esc(q.n)}${q.w?` <b class="win">${T("vinst","voitto")}</b>`:""}</td><td>${q.sv}</td><td>${q.ga}</td><td>${fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1)}</td><td>${Math.round((q.sec||0)/60)}</td></tr>`).join("")}</tbody></table></div>`;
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
  const gbody=(m.gk||[]).map(q=>{const p=pById(q.pid),x=gx(q.pid);return `<div class="row"><div class="mu">${esc(p?p.nr:"")}</div><div class="nm"><span>${esc(p?p.name:"")}${x?` <small class="mu">${esc(x)}</small>`:""}</span></div><div>${q.sv}</div><div>${q.ga}</div><div class="hl">${fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1)}</div><div class="mu">${Math.round((q.sec||0)/60)}</div></div>`}).join("");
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
    const tab=["ev","st","lu"].includes(S.mtab)?S.mtab:"ev";
    const tabs=`<div class="seg mtabs" style="grid-template-columns:repeat(3,1fr)">${[["ev",T("Händelser","Tapahtumat")],["st",T("Statistik","Tilastot")],["lu",T("Laget","Joukkue")]].map(([k,t])=>`<button data-a="mtab" data-v="${k}" aria-pressed="${tab===k}">${t}</button>`).join("")}</div>`;
    ltvCheck(m);
    if(S.shot)return matchHeader(m,"")+(tab==="ev"?sheetTimeline(m):tab==="st"?sheetStats(m):sheetLineup(m));
    const body=tab==="ev"?evFilters(m)+sheetTimeline(m):tab==="st"?sheetStats(m):sheetLineup(m);
    const tv=m.ltv&&m.ltv.id,clips=tv&&tab==="ev"&&(m.sheet.ev||[]).some(e=>ltvSec(m,e)!=null);
    const tvNote=clips?`<p class="note">${T("▶ öppnar videon på Leijonat TV strax före händelsen. Kräver inloggning och prenumeration.","▶ avaa videon Leijonat TV:ssä hetkeä ennen tapahtumaa. Vaatii kirjautumisen ja tilauksen.")}</p>`:"";
    const tvLink=tv?`<a href="${esc(ltvUrl(m))}"${ltvTarget(ltvUrl(m))}>${T("Se på Leijonat TV ↗","Katso Leijonat TV:ssä ↗")}</a>`:"";
    const pmHint=s.pm&&tab==="ev"&&!s.goals.concat(s.ga).some(x=>x.mid===m.id&&x.ice.length)?`<p class="note info1">${T("Tryck på På isen vid ett mål för att fylla i +/-.","Täytä +/- painamalla maalin kohdalla Jäällä.")}</p>`:"";
    return back+matchHeader(m,[tvLink,tpl].filter(Boolean).join(""))+tabs+(S.ev?editor(m):"")+pmHint+body+tvNote+footer;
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
    :m.nostats?T("Förbundet publicerar resultatet men inget protokoll för serien. Spelare, mål och utvisningar fyller ni i själva.","Liitto julkaisee tuloksen, mutta ei pöytäkirjaa. Pelaajat, maalit ja jäähyt täytätte itse.")
    :m.nores?T("Förbundet publicerar inga resultat eller protokoll för serien. Resultat, spelare och mål fyller ni i själva.","Liitto ei julkaise sarjan tuloksia eikä pöytäkirjoja. Tuloksen, pelaajat ja maalit täytätte itse.")
    :m.xgid?T("Bortkopplad från tulospalvelu och uppdateras inte längre.","Irrotettu tulospalvelusta, ei enää päivity."):"";
  return back+matchHeader(m,tpl)+`<div class="card">
    <p style="margin:0"><b>${m.players.length} ${T("spelare","pelaajaa")}</b>${m.players.length?`<span class="mu">: ${esc(nrs(m.players))}</span>`:""}</p>
    ${info?`<p class="note">${info}</p>`:""}
    ${lk?"":`<button class="btn small" data-a="mf-edit" style="margin-top:10px">${Array.isArray(m.ores)?T("Ändra spelare","Muokkaa pelaajia"):T("Ändra resultat och spelare","Muokkaa tulosta ja pelaajia")}</button>`}</div>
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
      <h3 class="sec">${T("Läge","Tilanne")}</h3><div class="rowbtns">${[["",T("Jämnt","Tasakentin")],["pp",T("Powerplay","Ylivoima")],["sh",T("Boxplay","Alivoima")]].map(([v,t])=>`<button class="btn small ${(e.sit||"")===v?"primary":""}" data-a="ev-sit" data-v="${v}" aria-pressed="${(e.sit||"")===v}">${t}</button>`).join("")}</div>${s.pm?iceBlock(m,part,"+",e.pick.filter(Boolean)):""}`;
    ok=!!e.pick[0];title=T("Mål","Maali");
  }else if(e.t==="ga"){
    inner=s.pm?iceBlock(m,part,"−",[]):`<p class="note" style="margin:0">${T("Räknas in i matchresultatet. Slå på +/- under Matcher om ni vill registrera vilka som var på isen.","Lasketaan ottelun tulokseen. Ota +/- käyttöön kohdassa Ottelut, jos haluatte kirjata ketkä olivat jäällä.")}</p>`;
    ok=true;title=T("Insläppt mål","Päästetty maali");
  }else{
    inner=`<div class="grid">${part.map(p=>chip(p,{sel:e.pid===p.id,act:"ev-pid"})).join("")}</div>
      <div class="mins">${[2,4,5,10,20].map(v=>`<button class="chip ${Number(e.min)===v?"sel":""}" data-a="min" data-v="${v}" aria-pressed="${Number(e.min)===v}"><b>${v}</b></button>`).join("")}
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
  return followCard()+`<div class="sechead"><h3>${T("Lagets spelare","Joukkueen pelaajat")}</h3><span class="count">${shown.length}</span></div>`
    +(shown.length?`<div class="list">${shown.map(row).join("")}</div>`:`<div class="card empty">${linked?T("Inga spelare ännu. Truppen hämtas med ↻ uppe till höger.","Ei pelaajia vielä. Joukkue haetaan painamalla ↻ oikealla ylhäällä."):T("Inga spelare ännu.","Ei pelaajia vielä.")}</div>`)
    +(hidden.length?`<div class="sechead"><h3>${T("Dolda i listorna","Piilotettu listoilta")}</h3><span class="count">${hidden.length}</span></div><div class="list">${hidden.map(row).join("")}</div>`:"")+add;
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
  return `${tpDataCard()}<div class="card"><h2>${T("Säkerhetskopia","Varmuuskopio")}</h2>
    <p style="margin:0 0 4px">${T("Senast sparad","Viimeksi tallennettu")}: <b>${esc(when)}</b>${unsaved()?` · <span class="warn" style="font-size:inherit">${D.changes} ${T("osparade ändringar","tallentamatonta muutosta")}</span>`:""}</p>
    <p class="note" style="margin:0 0 10px">${T("Det som hämtas från tulospalvelu kan alltid hämtas igen. Filen behövs för det ni lagt in själva.","Tulospalvelusta haetut tiedot voi aina hakea uudelleen. Tiedostoa tarvitaan itse kirjaamiinne tietoihin.")}</p>
    ${storageOK?"":`<p class="warn">${T("Den här webbläsaren kan inte spara data mellan besök. Spara en fil efter varje matchdag.","Tämä selain ei voi tallentaa tietoja käyntien välillä. Tallenna tiedosto jokaisen pelipäivän jälkeen.")}</p>`}
    <p style="display:grid;gap:8px;margin:0"><button class="btn primary" data-a="exp-share">${T("Dela fil (WhatsApp m.m.)","Jaa tiedosto (WhatsApp ym.)")}</button><button class="btn" data-a="exp-dl">${T("Spara som fil","Tallenna tiedostona")}</button>${importCard()}</p></div>
    ${S.csvText?`<div class="card"><h2>${T("Filens innehåll","Tiedoston sisältö")}</h2><p class="note" style="margin:0 0 8px">${T("Filen kunde inte sparas direkt. Kopiera texten och spara den som .csv.","Tiedostoa ei voitu tallentaa suoraan. Kopioi teksti ja tallenna se .csv-tiedostona.")}</p><textarea class="in" rows="8" readonly>${esc(S.csvText)}</textarea></div>`:""}
    ${installCard()}`;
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
  $("#app").innerHTML=(shot?"":header())+body+(shot?"":nav())+(S.sheet&&!shot?sheetHtml():"")+(S.img&&!shot?imgSheet():"")+(S.toast&&!shot?`<div class="toast" role="status"><span>${esc(S.toast.text)}</span>${S.toast.undo?`<button data-a="undo">${T("Ångra","Kumoa")}</button>`:""}</div>`:"");
  window.scrollTo(0,y);
}
function toast(text,undo){S.toast={text,undo:undo||null};clearTimeout(toastTimer);toastTimer=setTimeout(()=>{S.toast=null;render()},7000)}
function confirmTwice(key){
  if(S.confirm===key){S.confirm=null;return true}
  S.confirm=key;setTimeout(()=>{if(S.confirm===key){S.confirm=null;render()}},3500);render(true);return false;
}
const val=id=>{const el=document.getElementById(id);return el?el.value:""};
function setMid(id){S.mid=id;LS.set("mid",id)}
function switchSeason(id){LS.set("sid",id);sid=id;S.sheet=false;S.ev=null;S.mform=null;setMid(null);sync();render(true);autoSync()}
function go(fn){fn();render(true);window.scrollTo(0,0)}

/* ---------- CSV ----------
   Kolumnen tp_id betyder: GameID på match-rader, person-ID på spelare-rader och händelse-ID
   (t.ex. Goal_9) på mal/slappt-rader. matchtyp: serie, serie0 (serie utan resultat i tulospalvelu), tr, cup. */
const CSV_HEAD=["typ","lag","serie","sasong","match","datum","motstandare","nr","namn","pos","assist1_nr","assist2_nr","minuter","spelare_nr","tp_id","matchtyp","resultat","dold"];
const TP_KEYS=[["tp_season","season"],["tp_serieid","ssid"],["tp_lagid","tid"],["tp_serie","serieId"]];
const q=v=>{v=v==null?"":String(v);return /[;"\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
function toCSV(){
  const rows=[CSV_HEAD];
  [...D.seasons].sort((a,b)=>(a.created||0)-(b.created||0)).forEach(s=>{
    const nrOf=id=>{const p=s.players.find(x=>x.id===id);return p?p.nr:""};
    const list=ids=>uniq(ids).map(id=>s.players.find(x=>x.id===id)).filter(Boolean).sort(nrCmp).map(p=>p.nr).join(" ");
    const R=o=>rows.push([o.typ,s.lag,s.serie||"",s.sasong||"",o.m||"",o.d||"",o.o||"",o.nr==null?"":o.nr,o.namn||"",o.pos||"",o.a1==null?"":o.a1,o.a2==null?"":o.a2,o.min==null?"":o.min,o.l||"",o.id||"",o.mt||"",o.res||"",o.dold?"1":""]);
    R({typ:"installning",namn:"plusminus",nr:s.pm?1:0});
    if(s.tp)TP_KEYS.forEach(([n,k])=>R({typ:"installning",namn:n,nr:s.tp[k]||0}));
    if(s.tpSkip.length)R({typ:"installning",namn:"tp_bortvalda",l:s.tpSkip.join(" ")});
    s.players.slice().sort(nrCmp).forEach(p=>R({typ:"spelare",nr:p.nr,namn:p.name,pos:p.pos||"UP",id:p.tpid,dold:p.hide}));
    const ms=s.matches.slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||(a.ts||0)-(b.ts||0));
    const key=new Map(ms.map((m,i)=>[m.id,"m"+(i+1)]));
    ms.forEach(m=>R({typ:"match",m:key.get(m.id),d:m.date,o:m.opp,l:list(m.players),id:m.gid,mt:mtype(m)==="serie"&&m.nores?"serie0":m.nostats?"serie1":mtype(m),res:Array.isArray(m.ores)?m.ores.join("-"):Array.isArray(m.res)?m.res.join("-"):""}));
    ms.forEach(m=>(m.gk||[]).forEach(q=>R({typ:"malvakt",m:key.get(m.id),d:m.date,o:m.opp,nr:nrOf(q.pid),res:(q.sv||0)+"-"+(q.ga||0),min:Math.round((q.sec||0)/6)/10,pos:q.w?"V":""})));
    /* Målvakt i matchen utan protokollsiffror (vald i en egen match, eller reserv): tomt resultat */
    ms.forEach(m=>uniq(m.gkd||[]).filter(id=>!(m.gk||[]).some(q=>q.pid===id)).forEach(id=>R({typ:"malvakt",m:key.get(m.id),d:m.date,o:m.opp,nr:nrOf(id)})));
    const mm=id=>s.matches.find(m=>m.id===id)||{};
    [...s.goals.map(x=>["mal",x]),...s.ga.map(x=>["slappt",x]),...s.pens.map(x=>["utvisning",x])].sort((a,b)=>(a[1].ts||0)-(b[1].ts||0)).forEach(([t,x])=>{
      const m=mm(x.mid),base={typ:t,m:key.get(x.mid)||"",d:m.date,o:m.opp};
      if(t==="mal")R({...base,nr:nrOf(x.scorer),a1:nrOf(x.a1),a2:nrOf(x.a2),l:list(x.ice),id:x.k,pos:x.so?"VL":x.pp?"YV":x.sh?"AV":""});
      else if(t==="slappt")R({...base,l:list(x.ice),id:x.k,pos:x.so?"VL":x.pp?"YV":x.sh?"AV":""});
      else R({...base,nr:nrOf(x.pid),min:x.min});
    });
  });
  return rows.map(r=>r.map(q).join(";")).join("\r\n")+"\r\n";
}
function parseCSV(text){
  text=text.replace(/^﻿/,"");
  const first=text.split(/\r?\n/)[0]||"",cnt=c=>first.split(c).length;
  const delim=cnt(";")>=cnt(",")&&cnt(";")>=cnt("\t")?";":(cnt(",")>=cnt("\t")?",":"\t");
  const rows=[];let row=[],f="",inq=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inq){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else inq=false}else f+=c}
    else if(c==='"')inq=true;
    else if(c===delim){row.push(f);f=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(f);f="";if(row.some(x=>x!==""))rows.push(row);row=[]}
    else f+=c;
  }
  row.push(f);if(row.some(x=>x!==""))rows.push(row);
  return rows;
}
function normDate(s){
  s=String(s||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
  const m=s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/);
  return m?`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`:s;
}
const norm=t=>String(t||"").trim().toLowerCase().replace(/[åä]/g,"a").replace(/ö/g,"o");
function parseImport(text){
  const rows=parseCSV(text);
  if(rows.length<2)return {error:T("Filen innehåller inga rader.","Tiedostossa ei ole rivejä.")};
  const H=rows[0].map(norm),ix=n=>H.indexOf(n);
  if(ix("typ")<0||ix("lag")<0||ix("nr")<0||ix("match")<0)return {error:T("Det här ser inte ut som en fil från appen (kolumnerna typ, lag, match och nr saknas).","Tämä ei näytä sovelluksen tiedostolta (sarakkeet typ, lag, match ja nr puuttuvat).")};
  const g=(r,n)=>{const i=ix(n);return i<0?"":String(r[i]==null?"":r[i]).trim()};
  const seasons=new Map(),warnings=[];let n=0;
  const W=(line,sv,fi)=>warnings.push(T("Rad ","Rivi ")+line+": "+T(sv,fi));
  const seasonOf=r=>{const k=[g(r,"lag"),g(r,"serie"),g(r,"sasong")].join("\u0001");
    if(!seasons.has(k)){const s=newSeason(g(r,"lag")||"Lag",g(r,"serie"),g(r,"sasong"),[],seasons.size+1);s._mk=new Map();seasons.set(k,s)}
    return seasons.get(k)};
  const body=rows.slice(1).map((r,i)=>({r,line:i+2,t:norm(g(r,"typ"))}));
  const find=(s,v)=>{const nr=parseInt(v,10);return isNaN(nr)?null:(s.players.find(p=>Number(p.nr)===nr)||null)};
  const ids=(s,v,line)=>String(v||"").split(/[\s,]+/).filter(Boolean).map(x=>{const p=find(s,x);if(!p)W(line,"nummer "+x+" finns inte, ignorerat","numeroa "+x+" ei ole, ohitettu");return p&&p.id}).filter(Boolean);
  body.filter(o=>o.t==="installning").forEach(({r})=>{
    const nm=norm(g(r,"namn")),s=seasonOf(r);
    if(nm==="plusminus")s.pm=g(r,"nr")==="1";
    if(nm==="tp_bortvalda")s.tpSkip=String(g(r,"spelare_nr")).split(/\s+/).map(Number).filter(x=>x>0);
    const tk=TP_KEYS.find(([x])=>x===nm),v=parseInt(g(r,"nr"),10);
    if(tk&&v>0){s.tp=s.tp||{};s.tp[tk[1]]=v}
  });
  body.filter(o=>o.t==="spelare").forEach(({r,line})=>{
    const s=seasonOf(r),nr=parseInt(g(r,"nr"),10),name=g(r,"namn");
    if(isNaN(nr)||!name){W(line,"spelare utan nummer eller namn hoppades över","pelaaja ilman numeroa tai nimeä ohitettiin");return}
    if(s.players.some(p=>Number(p.nr)===nr)){W(line,"nummer "+nr+" fanns redan, hoppades över","numero "+nr+" oli jo käytössä, ohitettiin");return}
    const p={id:uid(),nr,name,pos:g(r,"pos").toUpperCase()==="MV"?"MV":"UP"};
    const tpid=parseInt(g(r,"tp_id"),10);if(tpid>0)p.tpid=tpid;
    if(g(r,"dold")==="1")p.hide=true;
    s.players.push(p);
  });
  body.filter(o=>o.t==="match").forEach(({r,line})=>{
    const s=seasonOf(r),k=g(r,"match");
    if(!k){W(line,"match utan nyckel hoppades över","ottelu ilman tunnistetta ohitettiin");return}
    const mt=g(r,"matchtyp");
    const m={id:uid(),date:normDate(g(r,"datum")),opp:g(r,"motstandare"),players:ids(s,g(r,"spelare_nr"),line),ts:++n,type:mt==="serie0"||mt==="serie1"?"serie":(["serie","tr","cup"].includes(mt)?mt:"tr")};
    const gid=parseInt(g(r,"tp_id"),10);if(gid>0){m.gid=gid;m.type="serie";if(mt==="serie0")m.nores=true}
    const rm=g(r,"resultat").match(/^(\d+)\s*[-–]\s*(\d+)$/);if(rm){if(mt==="serie1"&&m.gid){m.nostats=true;m.ores=[Number(rm[1]),Number(rm[2])]}else m.res=[Number(rm[1]),Number(rm[2])]}
    s.matches.push(m);s._mk.set(k,m);
  });
  const place=(s,r,line,ev)=>{const m=s._mk.get(g(r,"match"));if(!m){W(line,"händelse utan match hoppades över","tapahtuma ilman ottelua ohitettiin");return null}ev.mid=m.id;const k=g(r,"tp_id");if(k)ev.k=k;const fl=g(r,"pos").toUpperCase();if(fl==="VL")ev.so=true;if(fl==="YV")ev.pp=true;if(fl==="AV")ev.sh=true;return ev};
  body.forEach(({r,line,t})=>{
    const s=t==="mal"||t==="slappt"||t==="utvisning"||t==="malvakt"?seasonOf(r):null;let ev;
    if(t==="mal"){
      const sc=find(s,g(r,"nr"));
      if(!sc){W(line,"målskytt "+g(r,"nr")+" finns inte, målet hoppades över","maalintekijää "+g(r,"nr")+" ei ole, maali ohitettiin");return}
      const a=["assist1_nr","assist2_nr"].map(c=>{const v=g(r,c);if(!v)return null;const p=find(s,v);if(!p)W(line,"assist "+v+" finns inte, ignorerad","syöttäjää "+v+" ei ole, ohitettu");return p?p.id:null});
      if(ev=place(s,r,line,{id:uid(),scorer:sc.id,a1:a[0],a2:a[1],ice:ids(s,g(r,"spelare_nr"),line),ts:++n}))s.goals.push(ev);
    }else if(t==="slappt"){
      if(ev=place(s,r,line,{id:uid(),ice:ids(s,g(r,"spelare_nr"),line),ts:++n}))s.ga.push(ev);
    }else if(t==="malvakt"){
      const m=s._mk.get(g(r,"match")),p=find(s,g(r,"nr")),rm=g(r,"resultat").match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if(m&&p&&!g(r,"resultat").trim()){m.gkd=uniq([...(m.gkd||[]),p.id]);return}
      if(!m||!p||!rm){W(line,"målvaktsrad utan match, nummer eller räddningar hoppades över","maalivahtirivi ilman ottelua, numeroa tai torjuntoja ohitettiin");return}
      (m.gk=m.gk||[]).push({pid:p.id,sv:Number(rm[1]),ga:Number(rm[2]),w:g(r,"pos").toUpperCase()==="V"?1:0,sec:Math.round((Number(String(g(r,"minuter")).replace(",","."))||0)*60)});
    }else if(t==="utvisning"){
      const p=find(s,g(r,"nr")),min=Number(String(g(r,"minuter")).replace(",","."));
      if(!p||!(min>0)){W(line,"utvisning utan giltigt nummer eller minuter hoppades över","jäähy ilman kelvollista numeroa tai minuutteja ohitettiin");return}
      if(ev=place(s,r,line,{id:uid(),pid:p.id,min,ts:++n}))s.pens.push(ev);
    }
  });
  const list=[...seasons.values()];list.forEach(s=>{delete s._mk;if(s.tp&&!(s.tp.season&&s.tp.ssid&&s.tp.tid))delete s.tp;fixSeason(s)});
  if(!list.length)return {error:T("Hittade inga spelare eller matcher i filen.","Tiedostosta ei löytynyt pelaajia tai otteluita.")};
  const sum=f=>list.reduce((a,s)=>a+s[f].length,0);
  return {seasons:list,warnings,counts:{seasons:list.length,players:sum("players"),matches:sum("matches"),goals:sum("goals"),pens:sum("pens")}};
}
function markExported(){D.last=new Date().toISOString();D.changes=0;persist();render(true)}
function csvFile(){
  const one=D.seasons.length===1?D.seasons[0]:null;
  const slug=t=>String(t||"").normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^A-Za-z0-9]+/g,"_").replace(/^_|_$/g,"");
  return {text:"﻿"+toCSV(),name:(one?slug(one.lag)+"_"+slug(one.sasong):"lagdata")+"_"+today()+".csv"};
}
async function exportDownload(){
  const {text,name}=csvFile();
  try{
    const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    markExported();toast(T("Filen sparades som ","Tiedosto tallennettiin nimellä ")+name+".");
  }catch(e){S.csvText=text;toast(T("Filen kunde inte sparas direkt. Kopiera texten nedan.","Tiedostoa ei voitu tallentaa suoraan. Kopioi teksti alta."));render(true)}
}
async function exportShare(){
  const {text,name}=csvFile();
  try{
    const file=new File([text],name,{type:"text/csv"});
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:name});markExported();return}
  }catch(e){if(e&&e.name==="AbortError")return}
  toast(T("Den här webbläsaren kan inte dela filer direkt. Använd Spara som CSV-fil.","Tämä selain ei voi jakaa tiedostoja suoraan. Käytä Tallenna CSV-tiedostona."));render(true);
}
async function readFile(file){
  try{return await file.text()}catch(e){return await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.onerror=rej;r.readAsText(file)})}
}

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
  if(!m.gid||!m.sheet||!Array.isArray(m.sheet.ev))return false;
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
  m.date=date;m.opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;m.ts=base;m.type="serie";m.fp=tpFp(g);delete m.nores;delete m.res;
  const roster=((home?sum.HomeTeamGameRoster:sum.AwayTeamGameRoster)||{}).Players||[];
  const jersey=new Map();
  /* Rollen anges per match i laguppställningen (MV = målvakt): samma spelare kan vara målvakt i en
     match och utespelare i en annan, ofta med olika tröjnummer. */
  const gkd=[];
  roster.forEach(r=>{const p=tpPlayer(s,{tpid:r.PersonID,nr:r.JerseyNr,name:tpName(r.FirstName,r.LastName),role:r.RoleAbbrv},added);if(p){jersey.set(Number(r.JerseyNr),p.id);if(r.RoleAbbrv==="MV")gkd.push(p.id)}});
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
      if(pid&&min>0)s.pens.push({id:uid(),mid:m.id,pid,min,ts});else if(min>0)teamPen++;
    }
  });
  const oppId=home?g.AwayTeam:g.HomeTeam;
  const gkO=tpGkTeam(rep,logs,tid,home?g.HomeTeamAbbrv:g.AwayTeamAbbrv,gfT,gaT,s.goals.some(x=>x.mid===m.id&&x.so),end);
  const gkX=tpGkTeam(rep,logs,oppId,home?g.AwayTeamAbbrv:g.HomeTeamAbbrv,gaT,gfT,s.ga.some(x=>x.mid===m.id&&x.so),end);
  m.gk=[...gkO].map(([j,x])=>{const pid=byLog(j);return pid?{pid,sv:x.sv,ga:x.ga,w:x.w,sec:x.sec}:null}).filter(Boolean);
  m.sheet=tpSheet(g,rep,logs,tid,gkO,gkX,sum);
  delete m.nostats;delete m.ores;
  if(roster.length){m.players=uniq([...jersey.values()]);m.gkd=uniq(gkd)}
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
const TP_SHEET_V=4; /* höj när tpSheet eller tpImportGame ändras, så att sparade protokoll hämtas om en gång (4: målvakter per match, m.gkd) */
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
    ps:{n:Number(ps.PlayedPeriods)||0,g:col(ps.PeriodGoals,"Goals"),sv:col(ps.PeriodSaves,"Saves"),pim:col(ps.PeriodPenMins,"PenMins"),pp:col(ps.PeriodPPGoals,"PPGoals")},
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
  m.nostats=true;delete m.nores;m.ores=home?[Number(g.HomeGoals)||0,Number(g.AwayGoals)||0]:[Number(g.AwayGoals)||0,Number(g.HomeGoals)||0];
  m.sheet=tpSheetBasic(g,tid);
  return isNew;
}
/* Match i en serie där tulospalvelu inte visar resultat (t.ex. U10/U11): bara datum och motståndare
   uppdateras. Resultat, spelare och händelser fyller användaren i själv. */
function tpScheduleGame(s,g){
  const tid=s.tp.tid,home=g.HomeTeam===tid,date=normDate(g.GameDate);
  let m=s.matches.find(x=>x.gid===g.GameID);const isNew=!m;
  if(!m){m={id:uid(),gid:g.GameID,players:[]};s.matches.push(m)}
  m.date=date;m.opp=home?g.AwayTeamAbbrv:g.HomeTeamAbbrv;m.ts=Date.parse(date+"T"+(g.GameTime||"12:00:00"))||Date.now();m.type="serie";m.nores=true;delete m.nostats;delete m.ores;
  m.sheet=tpSheetBasic(g,tid);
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
  if(pl&&Array.isArray(pl.Players))s.tpSeries=pl.Players.map(p=>({id:p.PlayerID,n:tpName(p.FirstName,p.LastName),t:p.TeamAbbrv,tid:p.TeamID,gp:p.PlayerGames||0,g:p.PlayerGoals||0,a:p.PlayerAssists||0,u:p.PlayerPenaltyMin||0,pm:p.PlayerPlusMinus||0,y:Number(p.Yob)||0}));
  else if(!fl.stats)delete s.tpSeries;
}
/* auto = hämtning i bakgrunden när appen öppnas: inget besked om inget nytt hittades, och fält
   som användaren skriver i ritas inte om. */
async function tpSync(full,auto){
  const s=cur();if(!s||!s.tp||S.sync)return;
  S.sync={msg:T("Hämtar spelschemat…","Haetaan otteluohjelmaa…")};render(!auto);
  const added=[],conf=[];let n=0,pm=false,skipped=0,teamPen=0,errMsg=null,nNew=0,nChk=0,nSched=0,nRes=0,noRep=0;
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
    s.tpAll=all.filter(g=>g.GameStatus===2&&!g.DeniedResults).map(g=>({d:normDate(g.GameDate),h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,hg:Number(g.HomeGoals)||0,ag:Number(g.AwayGoals)||0}));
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
    s.tpNext=games.filter(g=>g.GameStatus===0&&normDate(g.GameDate)>=now).map(g=>({gid:g.GameID,date:normDate(g.GameDate),time:String(g.GameTime||"").slice(0,5),opp:g.HomeTeam===tid?g.AwayTeamAbbrv:g.HomeTeamAbbrv,home:g.HomeTeam===tid,h:g.HomeTeamAbbrv,a:g.AwayTeamAbbrv,rink:g.RinkName||""})).sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));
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
    /* Serier med slutresultat men utan protokoll (DeniedStats, t.ex. U11–U12) */
    games.filter(g=>g.GameStatus===2&&!g.DeniedResults&&g.DeniedStats&&!skip.has(g.GameID)).forEach(g=>{
      if(!have.has(g.GameID)){const c=clashWith(g);if(c){conf.push({sid:s.id,g,mid:c.id,res:true});return}}
      if(tpResultGame(s,g))nRes++;
    });
    /* Vad förbundet publicerar för serien: full, proto (protokoll men ingen seriestatistik), res, sched */
    s.tpLevel=games.some(g=>g.DeniedResults)?"sched":games.some(g=>g.DeniedStats)?"res":(s.tp.flags&&!s.tp.flags.stats)?"proto":"full";
    /* Serier med protokoll */
    const cut=new Date(Date.now()-TP_RECENT_DAYS*864e5).toISOString().slice(0,10);
    const done=games.filter(g=>g.GameStatus===2&&!g.DeniedResults&&!g.DeniedStats&&!skip.has(g.GameID));
    const byGid=new Map(s.matches.filter(m=>m.gid).map(m=>[m.gid,m]));
    const stale=m=>!m.gk||!m.sheet||(m.sheet.v||1)<TP_SHEET_V;
    /* Hämta bara om: ny match, ändrat resultat, spelad nyligen, äldre sparformat eller full kontroll */
    const todo=done.filter(g=>{const m=byGid.get(g.GameID);return full||!m||m.fp!==tpFp(g)||normDate(g.GameDate)>=cut||stale(m)});
    for(const g of todo){
      n++;S.sync={msg:T(`Hämtar match ${n} av ${todo.length}…`,`Haetaan ottelua ${n}/${todo.length}…`)};render(!auto);
      const [rep,sum]=await Promise.all([
        tp("gamereport/getgamereportdata",{gameid:g.GameID,season,v:tpVer(g,full||normDate(g.GameDate)>=cut||!byGid.has(g.GameID))}),
        tp("game/helpers/getsummary",{gameid:g.GameID,season,subSerieId:ssid,gamelength:g.GameEffTime||0,v:tpVer(g,full||normDate(g.GameDate)>=cut||!byGid.has(g.GameID))})]);
      if(!rep||!rep.GamesUpdate){noRep++;continue}
      const isNew=!have.has(g.GameID);
      if(isNew){const c=clashWith(g);if(c){conf.push({sid:s.id,g,rep,sum,mid:c.id});continue}}
      const r=tpImportGame(s,g,rep,sum||{},added);pm=pm||r.pmSeen;skipped+=r.skipped;teamPen+=r.teamPen;
      if(isNew)nNew++;else nChk++;
    }
    s.tpAt=new Date().toISOString();
    if(pm){s.pm=true;s.pmOff=true}
    const parts=nNew?[T(nNew+" nya matcher",nNew+" uutta ottelua")]:nSched||nRes?[]:[T("Inga nya matcher","Ei uusia otteluita")];
    if(nChk)parts.push(T(nChk+" kontrollerade",nChk+" tarkistettu"));
    if(nSched)parts.push(T(nSched+" matcher från schemat",nSched+" ottelua otteluohjelmasta"));
    if(nRes)parts.push(T(nRes+" matcher med slutresultat",nRes+" ottelua lopputuloksineen"));
    if(noRep)parts.push(T(noRep+" matcher saknar protokoll i tulospalvelu",noRep+" ottelulta puuttuu pöytäkirja tulospalvelussa"));
    if(s.tpLevel==="sched")parts.push(T("förbundet publicerar inga resultat eller protokoll för serien","liitto ei julkaise sarjan tuloksia eikä pöytäkirjoja"));
    else if(s.tpLevel==="res")parts.push(T("förbundet publicerar inga matchprotokoll för serien","liitto ei julkaise sarjan otteluraportteja"));
    if(added.length)parts.push(T(added.length+" nya spelare",added.length+" uutta pelaajaa"));
    if(pm)parts.push(T("+/- hämtades","+/- haettiin"));
    if(skipped)parts.push(T(skipped+" mål utan målskytt hoppades över",skipped+" maalia ilman maalintekijää ohitettiin"));
    if(conf.length)parts.push(T(conf.length+" match(er) behöver ditt val",conf.length+" ottelua odottaa valintaasi"));
    if(!auto||nNew||nRes||nSched||conf.length||added.length)toast(parts.join(" · ")+".");
  }catch(e){errMsg=e.message}
  S.conflicts=S.conflicts.filter(c=>c.sid!==s.id).concat(conf);
  S.sync=null;
  if(errMsg&&!auto)toast(n>1?errMsg+" "+T("(Det som hann hämtas är sparat.)","(Ehdityt tiedot on tallennettu.)"):errMsg);
  if(auto){persist();sync();render()}else changed(false);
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

/* Förklaring när förbundet döljer resultat eller protokoll för serien */
function levelInfo(s,compact){
  if(!s||!s.tp||(s.tpLevel!=="sched"&&s.tpLevel!=="res"))return "";
  const own=s.goals.length+s.ga.length+s.pens.length>0;
  if(compact&&own)return `<p class="note info1">${T("Förbundet publicerar ingen spelarstatistik för serien, så listan bygger på det ni själva fyllt i.","Liitto ei julkaise sarjan pelaajatilastoja, joten lista perustuu itse täyttämiinne tietoihin.")}</p>`;
  const txt=s.tpLevel==="sched"
    ?T("Förbundet publicerar inga resultat eller matchprotokoll för de yngsta åldersgrupperna, så hämtningen har inte misslyckats. Matcherna finns under Matcher, där ni kan fylla i resultat, spelare och mål.",
       "Liitto ei julkaise nuorimpien ikäluokkien tuloksia eikä pöytäkirjoja, joten haku ei ole epäonnistunut. Ottelut löytyvät kohdasta Ottelut, jossa voitte täyttää tuloksen, pelaajat ja maalit.")
    :T("Förbundet publicerar slutresultat men inga matchprotokoll för serien, så hämtningen har inte misslyckats. Tabellen räknas ut från resultaten. Spelare och mål kan ni fylla i under Matcher.",
       "Liitto julkaisee sarjan lopputulokset, mutta ei pöytäkirjoja, joten haku ei ole epäonnistunut. Sarjataulukko lasketaan tuloksista. Pelaajat ja maalit voitte täyttää kohdassa Ottelut.");
  return `<div class="card info"><h2>${s.tpLevel==="sched"?T("Inga resultat i tulospalvelu","Ei tuloksia tulospalvelussa"):T("Inga matchprotokoll i tulospalvelu","Ei otteluraportteja tulospalvelussa")}</h2><p>${txt}</p></div>`;
}
function tpCard(){
  return `<div class="card"><h2>${T("Hämta automatiskt","Hae automaattisesti")}</h2><p class="note" style="margin:0 0 10px">${T("Finns laget i tulospalvelu.leijonat.fi hämtas matcher, mål, assist och utvisningar automatiskt.","Jos joukkue on tulospalvelu.leijonat.fi-palvelussa, ottelut, maalit, syötöt ja jäähyt haetaan automaattisesti.")}</p><button class="btn primary wide" data-a="lk-link">${T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</button></div>`;
}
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
  return `<div class="card"><h2>${T("Mot","Vastaan")} ${esc(opp)} ${T("den här säsongen","tällä kaudella")}</h2>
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
  if(R.gp){const us=ownName(s);out.push(T(`Hittills mot ${opp}: ${recTxt(R)}. Mål ${us} ${R.gf}, ${opp} ${R.ga}.`,`Tähän asti vastaan ${opp}: ${recTxt(R)}. Maalit ${us} ${R.gf}, ${opp} ${R.ga}.`))}
  else out.push(T(`Första mötet med ${opp} den här säsongen.`,`Ensimmäinen kohtaaminen ${opp}:n kanssa tällä kaudella.`));
  /* perioder mot motståndaren, sedan hela säsongen */
  const ga=maxPer(R.per,"a"),gf=maxPer(R.per,"f");
  if(ga&&ga.tot>=3&&ga.v/ga.tot>=.4)out.push(T(`Mot ${opp} har vi släppt in flest mål i ${perOrd(ga.i)} (${ga.v} av ${ga.tot}).`,`Vastaan ${opp} olemme päästäneet eniten maaleja ${perOrd(ga.i)} (${ga.v}/${ga.tot}).`));
  if(gf&&gf.tot>=3&&gf.v/gf.tot>=.4)out.push(T(`Mot ${opp} har vi gjort flest mål i ${perOrd(gf.i)} (${gf.v} av ${gf.tot}).`,`Vastaan ${opp} olemme tehneet eniten maaleja ${perOrd(gf.i)} (${gf.v}/${gf.tot}).`));
  const sa=maxPer(A.per,"a");
  if(sa&&sa.tot>=6&&sa.v/sa.tot>=.38&&!(ga&&ga.i===sa.i&&ga.tot>=3))out.push(T(`Under säsongen släpper vi in flest mål i ${perOrd(sa.i)} (${sa.v} av ${sa.tot}).`,`Kaudella päästämme eniten maaleja ${perOrd(sa.i)} (${sa.v}/${sa.tot}).`));
  /* utvisningar */
  if(R.pimGames&&A.pimGames){
    const a=R.pim/R.pimGames,b=A.pim/A.pimGames,o=R.pimA/R.pimGames;
    if(a>=b*1.25&&a-b>=2)out.push(T(`Vi har suttit mer utvisade mot ${opp}: ${dec1(a)} min per match (säsongen ${dec1(b)}).`,`Olemme istuneet enemmän jäähyllä vastaan ${opp}: ${dec1(a)} min/ottelu (kausi ${dec1(b)}).`));
    else if(a<=b*.75&&b-a>=2)out.push(T(`Mot ${opp} har vi hållit oss ute ur utvisningsbåset: ${dec1(a)} min per match (säsongen ${dec1(b)}).`,`Vastaan ${opp} olemme välttäneet jäähyjä: ${dec1(a)} min/ottelu (kausi ${dec1(b)}).`));
    if(o-a>=4)out.push(T(`${opp} har tagit fler utvisningar än vi (${dec1(o)} mot ${dec1(a)} min per match), så powerplay kan bli viktigt.`,`${opp} on ottanut enemmän jäähyjä (${dec1(o)} vs ${dec1(a)} min/ottelu), joten ylivoima voi ratkaista.`));
  }
  /* special teams */
  if(R.ppo>=3)out.push(T(`Powerplay mot ${opp}: ${R.ppg} mål på ${R.ppo} tillfällen (${pct(R.ppg,R.ppo)}, säsongen ${pct(A.ppg,A.ppo)}).`,`Ylivoima vastaan ${opp}: ${R.ppg} maalia ${R.ppo} tilanteesta (${pct(R.ppg,R.ppo)}, kausi ${pct(A.ppg,A.ppo)}).`));
  if(R.pko>=3)out.push(T(`Boxplay mot ${opp}: ${R.pko-R.ppga} av ${R.pko} utan insläppt mål (${pct(R.pko-R.ppga,R.pko)}).`,`Alivoima vastaan ${opp}: ${R.pko-R.ppga}/${R.pko} ilman päästettyä maalia (${pct(R.pko-R.ppga,R.pko)}).`));
  /* skott */
  if(R.shotGames){const a=R.shots/R.shotGames,b=R.shotsA/R.shotGames;
    if(b>=a*1.3&&b-a>=5)out.push(T(`${opp} har skjutit klart mer: ${dec1(b)} skott per match mot våra ${dec1(a)}.`,`${opp} on laukonut selvästi enemmän: ${dec1(b)} laukausta/ottelu, me ${dec1(a)}.`));
    else if(a>=b*1.3&&a-b>=5)out.push(T(`Vi har skjutit klart mer mot ${opp}: ${dec1(a)} skott per match mot ${dec1(b)}.`,`Olemme laukoneet selvästi enemmän: ${dec1(a)} laukausta/ottelu, ${opp} ${dec1(b)}.`))}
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
  const ins=prepInsights(opp,R,A);
  let html=`<div class="card"><h2>${T("Inför matchen","Ennen ottelua")}</h2><ul class="ins">${ins.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></div>`;
  if(R.gp){
    const rows=[[T("Mål per match","Maaleja / ottelu"),r1(R.gf/R.gp),r1(R.ga/R.gp),{f:dec1}]];
    if(R.shotGames)rows.push([T("Skott per match","Laukauksia / ottelu"),r1(R.shots/R.shotGames),r1(R.shotsA/R.shotGames),{f:dec1}]);
    if(R.pimGames)rows.push([T("Utvisningsmin per match","Jäähymin / ottelu"),r1(R.pim/R.pimGames),r1(R.pimA/R.pimGames),{f:dec1,low:true}]);
    if(R.spGames&&(R.ppo||R.pko))rows.push([T("Mål i powerplay","Ylivoimamaalit"),R.ppg,R.ppga]);
    const per=R.per.map((x,i)=>x?[i<3?T((i+1)+". perioden",(i+1)+". erä"):T("Förlängning","Jatkoaika"),x.f,x.a]:null).filter(Boolean);
    html+=`<div class="card"><h2>${T("Mot","Vastaan")} ${esc(opp)} ${T("i år","tällä kaudella")} <span class="mu">· ${R.gp} ${T(R.gp===1?"match":"matcher",R.gp===1?"ottelu":"ottelua")}</span></h2>${cmpHead(us,opp)}${cmpRows(rows)}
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
    ${L.busy?`<p class="note">${T("Hämtar…","Haetaan…")}</p>`:""}${L.err?`<p class="warn">${esc(L.err)}</p>`:""}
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
    if(s.tp&&s.tp.tid!==tp_.tid){s.matches.forEach(m=>{if(m.gid){m.xgid=m.gid;delete m.gid;delete m.nores}});s.tpSkip=[]}
    if(!s.serie)s.serie=L.subName;
  }
  s.tp=tp_;
  S.link=null;S.tab="matcher";LS.set("tab",S.tab);persist();sync();
  await tpSync(false);
}

/* ---------- händelser i match ---------- */
function openEditor(t,id,iceOnly){
  const s=cur();
  if(!id){S.ev={t,id:null,slot:0,pick:[null,null,null],ice:[],pid:null,min:2,sit:""};return}
  const x=(t==="g"?s.goals:t==="ga"?s.ga:s.pens).find(y=>y.id===id);if(!x)return;
  S.ev={t,id,slot:0,pick:[x.scorer||null,x.a1||null,x.a2||null],ice:(x.ice||[]).slice(),pid:x.pid||null,min:x.min||2,iceOnly:!!iceOnly,sit:x.pp?"pp":x.sh?"sh":""};
}
function saveEvent(){
  const e=S.ev,s=cur(),m=matchOf(S.mid);if(!e||!m)return;
  if(e.iceOnly){
    const x=(e.t==="g"?s.goals:s.ga).find(y=>y.id===e.id);if(!x)return;
    x.ice=e.t==="g"?uniq([x.scorer,x.a1,x.a2,...e.ice]):uniq(e.ice);x.mi=1;
    S.ev=null;toast(T("Sparat.","Tallennettu."));changed();return;
  }
  if(locked(m))return;
  const isNew=!e.id,id=e.id||uid();
  let arr,obj,label;
  if(e.t==="g"){
    if(!e.pick[0])return;
    const [sc,a1,a2]=e.pick,old=s.goals.find(x=>x.id===id);
    const ice=s.pm?uniq([sc,a1,a2,...e.ice]):(old?old.ice:[]);
    obj={id,mid:m.id,scorer:sc,a1:a1||null,a2:a2||null,ice,ts:old?old.ts:Date.now(),...(e.sit?{[e.sit]:true}:{})};arr="goals";
    const as=[a1,a2].filter(Boolean).map(a=>"#"+(pById(a)||{}).nr).join(", ");
    label=T("Mål","Maali")+": #"+(pById(sc)||{}).nr+" "+pname(sc)+(as?" ("+T("assist","syöttö")+" "+as+")":"");
  }else if(e.t==="ga"){
    const old=s.ga.find(x=>x.id===id);
    obj={id,mid:m.id,ice:s.pm?uniq(e.ice):(old?old.ice:[]),ts:old?old.ts:Date.now()};arr="ga";label=T("Insläppt mål","Päästetty maali");
  }else{
    const min=Number(e.min);if(!e.pid||!(min>0))return;
    const old=s.pens.find(x=>x.id===id);
    obj={id,mid:m.id,pid:e.pid,min,ts:old?old.ts:Date.now()};arr="pens";label=T("Utvisning","Jäähy")+": #"+(pById(e.pid)||{}).nr+" "+pname(e.pid)+", "+min+" min";
  }
  s[arr]=s[arr].filter(x=>x.id!==id).concat(obj);
  S.ev=null;
  toast((isNew?T("Sparat. ","Tallennettu. "):T("Ändrat. ","Muutettu. "))+label,isNew?()=>{cur()[arr]=cur()[arr].filter(x=>x.id!==id);changed()}:null);
  changed();
}
function saveMatch(){
  const f=S.mform,s=cur();if(!f)return;
  const rf=String(f.rf).trim(),ra=String(f.ra).trim();
  const res=rf!==""&&ra!==""&&Number(rf)>=0&&Number(ra)>=0?[Number(rf),Number(ra)]:null;
  if(f.id){
    const m=s.matches.find(x=>x.id===f.id);if(!m||locked(m))return;
    const need=uniq([...s.goals.filter(x=>x.mid===m.id).flatMap(x=>[x.scorer,x.a1,x.a2,...x.ice]),...s.ga.filter(x=>x.mid===m.id).flatMap(x=>x.ice),...s.pens.filter(x=>x.mid===m.id).map(x=>x.pid)]);
    const kept=need.filter(id=>!f.sel.includes(id)&&pById(id));
    if(!m.gid){m.date=f.date;m.opp=f.opp.trim();m.type=f.type}
    m.players=uniq([...f.sel,...kept]);
    if(res)m.res=res;else delete m.res;
    const gk=uniq(f.gk).filter(id=>m.players.includes(id));if(gk.length)m.gkd=gk;else delete m.gkd;
    toast(kept.length?T("Sparat. Nr "+nrs(kept)+" behölls eftersom de har statistik i matchen.","Tallennettu. Nro "+nrs(kept)+" säilytettiin, koska heillä on tilastoja ottelussa."):T("Matchen är sparad.","Ottelu on tallennettu."));
  }else{
    const m={id:uid(),date:f.date,opp:f.opp.trim(),type:f.type,players:uniq(f.sel),ts:Date.now()};
    if(res)m.res=res;
    const gk=uniq(f.gk).filter(id=>m.players.includes(id));if(gk.length)m.gkd=gk;
    s.matches.push(m);setMid(m.id);toast(T("Matchen är skapad.","Ottelu on luotu."));
  }
  S.mform=null;changed();window.scrollTo(0,0);
}
function shareText(){
  const s=cur(),k=statKey(),v=view();
  if(v==="tabell")return [(s.serie||s.lag)+" · "+T("Tabell","Sarjataulukko"),s.sasong||"","",...s.tpTable.rows.map(r=>r.rank+". "+r.name+"  "+r.gp+" "+T("m","o")+", "+r.gf+"–"+r.ga+", "+r.pts+" p")].join("\n");
  if(v==="serie"){
    const kk=k==="pm"&&!(s.tpSeries||[]).some(r=>r.pm)?"pts":k;
    let rows=seriesRanked(kk);if(S.hide)rows=rows.filter(r=>kk==="pm"?r.gp>0:(r[kk]||0)>0);if(S.sown)rows=rows.filter(r=>r.tid===s.tp.tid);if(S.top!=="alla")rows=rows.slice(0,Number(S.top));
    return [(s.serie||s.lag)+" · "+TITLES()[kk],T("Hela serien","Koko sarja")+" · "+(s.sasong||""),"",...rows.map(r=>r.rank+". "+r.n+" ("+r.t+") "+(kk==="pm"?fmtPM(r.pm):(r[kk]||0)))].join("\n");
  }
  if(v==="team")return teamShareText();
  if(v==="mv")return [s.lag+" · "+T("Målvakter","Maalivahdit"),[s.serie,s.sasong,filterLabel()].filter(Boolean).join(" · "),"",...goalieRows().map(r=>r.rank+". "+r.p.name+" (#"+r.p.nr+") "+fmtPct(r.pct)+" %, "+r.gw+" "+T("vinster","voittoa")+", "+r.ggp+" "+T("m","o")+", "+r.min+" min")].join("\n");
  return ownShareText();
}
function ownShareText(){
  const s=cur(),rows=leaderboard(),k=statKey(),fl=filterLabel();
  const v=r=>(k==="pts"?r.pts+" p ("+r.g+"+"+r.a+")":k==="g"?r.g+" "+T("mål","maalia"):k==="a"?r.a+" "+T("assist","syöttöä"):k==="u"?r.u+" min":fmtPM(r.pm))+", "+r.gp+" "+T("m","o");
  return [s.lag+" · "+TITLES()[k],[s.serie,s.sasong,fl].filter(Boolean).join(" · "),"",...rows.map(r=>r.rank+". "+r.p.name+" (#"+r.p.nr+") "+v(r))].join("\n");
}
async function copyText(){
  const t=shareText();
  try{await navigator.clipboard.writeText(t);toast(T("Texten är kopierad. Klistra in i WhatsApp.","Teksti on kopioitu. Liitä se WhatsAppiin."));render(true)}
  catch(e){toast(T("Kopiering blockerades. Markera texten nedan och kopiera manuellt.","Kopiointi estettiin. Valitse teksti alta ja kopioi käsin."));render(true);
    const ta=document.createElement("textarea");ta.value=t;ta.className="in";ta.rows=10;ta.style.marginTop="12px";ta.readOnly=true;$("#app").insertBefore(ta,$(".nav"));ta.focus();ta.select()}
}

/* ---------- installerbar app (PWA) ----------
   Service workern (sw.js) registreras bara när appen körs från en webbadress (GitHub Pages eller
   lokalt), inte när HTML-filen öppnas som fil. Beständig lagring gör att webbläsaren inte rensar
   datan när utrymmet tar slut. */
let installEvt=null;
const isStandalone=()=>{try{return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true}catch(e){return false}};
const isIOS=()=>/iphone|ipad|ipod/i.test((typeof navigator!=="undefined"&&navigator.userAgent)||"");
if(typeof window!=="undefined"&&window.addEventListener){
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvt=e;render()});
  window.addEventListener("appinstalled",()=>{installEvt=null;toast(T("Appen är installerad.","Sovellus on asennettu."));render(true)});
}
/* ---------- dela som bild ----------
   Vyn ritas i skärmbildsläget i en dold ruta (bredd 420 px) och målas sedan på en canvas: bakgrunder,
   kanter, text tecken för tecken på exakt de platser webbläsaren lagt dem, ikoner och diagram (SVG) och
   lagloggor om bildservern tillåter det (annars syns initialerna). Inga externa bibliotek. Bilden delas
   med telefonens delningsmeny (WhatsApp m.m.), kan kopieras eller sparas. */
const SNAP_W=420;
function snapHtml(){
  const was=S.shot;S.shot=true;
  try{
    let body;
    if(S.fp&&(S.tab==="lista"||S.tab==="spel")&&scoutInfo(S.fp))body=viewScout(scoutInfo(S.fp));
    else if(S.pid&&(S.tab==="lista"||S.tab==="spel")&&pById(S.pid))body=viewPlayer(pById(S.pid));
    else if(S.tab==="matcher"&&S.mid&&matchOf(S.mid))body=viewMatch(matchOf(S.mid));
    else body=viewLista();
    return body.replace(/<div class="hint">[\s\S]*?<\/div>/,"");
  }finally{S.shot=was}
}
const rgbaOk=c=>c&&c!=="transparent"&&!/rgba\([^)]*,\s*0\)$/.test(c);
function rrect(x,X,Y,W,H,r){
  r=r.map(v=>Math.max(0,Math.min(v,W/2,H/2)));
  x.beginPath();x.moveTo(X+r[0],Y);x.lineTo(X+W-r[1],Y);x.quadraticCurveTo(X+W,Y,X+W,Y+r[1]);x.lineTo(X+W,Y+H-r[2]);x.quadraticCurveTo(X+W,Y+H,X+W-r[2],Y+H);
  x.lineTo(X+r[3],Y+H);x.quadraticCurveTo(X,Y+H,X,Y+H-r[3]);x.lineTo(X,Y+r[0]);x.quadraticCurveTo(X,Y,X+r[0],Y);x.closePath();
}
function loadImg(src,cors){return new Promise(res=>{const i=new Image();if(cors)i.crossOrigin="anonymous";const t=setTimeout(()=>res(null),2500);i.onload=()=>{clearTimeout(t);res(i)};i.onerror=()=>{clearTimeout(t);res(null)};i.src=src})}
const SVG_PROPS=["fill","stroke","stroke-width","stroke-dasharray","stroke-linecap","stroke-linejoin","opacity","fill-opacity","stroke-opacity","font-size","font-weight","font-family","text-anchor","dominant-baseline"];
function svgSrc(el){
  const c=el.cloneNode(true),src=[el,...el.querySelectorAll("*")],dst=[c,...c.querySelectorAll("*")];
  src.forEach((n,i)=>{const cs=getComputedStyle(n);dst[i].setAttribute("style",SVG_PROPS.map(p=>p+":"+cs.getPropertyValue(p)).join(";")+";color:"+cs.color)});
  const r=el.getBoundingClientRect();c.setAttribute("width",r.width);c.setAttribute("height",r.height);c.setAttribute("xmlns","http://www.w3.org/2000/svg");
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(c));
}
async function snapCanvas(root,scale,noSvg){
  if(document.fonts&&document.fonts.ready)await document.fonts.ready;
  const R=root.getBoundingClientRect(),W=Math.ceil(R.width),H=Math.ceil(R.height);
  const cv=document.createElement("canvas");cv.width=W*scale;cv.height=H*scale;
  const x=cv.getContext("2d");x.scale(scale,scale);x.translate(-R.left,-R.top);
  x.fillStyle=getComputedStyle(document.body).backgroundColor||"#fff";x.fillRect(R.left,R.top,W,H);
  /* bilder och SVG laddas först (asynkront), sedan ritas allt i ordning */
  const imgs=new Map();
  await Promise.all([...root.querySelectorAll("img")].map(async el=>imgs.set(el,await loadImg(el.currentSrc||el.src,true))));
  if(!noSvg)await Promise.all([...root.querySelectorAll("svg")].filter(el=>!el.parentElement.closest("svg")).map(async el=>imgs.set(el,await loadImg(svgSrc(el)))));
  const asc=new Map(),rg=document.createRange();
  const text=(node,cs)=>{
    const t=node.textContent;if(!t.trim())return;
    const font=`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;x.font=font;x.fillStyle=cs.color;x.textBaseline="alphabetic";
    if(!asc.has(font)){const m=x.measureText("Hg");const fs=parseFloat(cs.fontSize);asc.set(font,[m.fontBoundingBoxAscent||fs*.8,m.fontBoundingBoxDescent||fs*.2])}
    const [a,d]=asc.get(font),up=cs.textTransform==="uppercase";
    for(let i=0;i<t.length;i++){
      const cp=t.codePointAt(i),len=cp>0xffff?2:1,ch=t.substr(i,len);
      if(/\s/.test(ch)){continue}
      rg.setStart(node,i);rg.setEnd(node,i+len);const b=rg.getClientRects()[0];
      if(b&&b.width>0)x.fillText(up?ch.toUpperCase():ch,b.left,b.top+(b.height-(a+d))/2+a);
      i+=len-1;
    }
  };
  const walk=(el,alpha)=>{
    const cs=getComputedStyle(el);
    if(cs.display==="none"||cs.visibility==="hidden")return;
    alpha*=parseFloat(cs.opacity)||(cs.opacity==="0"?0:1);if(!alpha)return;
    const tag=el.tagName.toLowerCase();
    if((tag==="img"||tag==="svg")&&!imgs.get(el))return;   /* bild som inte laddats: initialerna under syns */
    const r=el.getBoundingClientRect();x.globalAlpha=alpha;
    const rad=["borderTopLeftRadius","borderTopRightRadius","borderBottomRightRadius","borderBottomLeftRadius"].map(k=>{const v=cs[k];return v.endsWith("%")?parseFloat(v)/100*Math.min(r.width,r.height):parseFloat(v)||0});
    if(rgbaOk(cs.backgroundColor)){x.fillStyle=cs.backgroundColor;rrect(x,r.left,r.top,r.width,r.height,rad);x.fill()}
    const sides=[["Top",r.left,r.top,r.width,0],["Right",r.right,r.top,0,r.height],["Bottom",r.left,r.bottom,r.width,0],["Left",r.left,r.top,0,r.height]];
    const bw=sides.map(([k])=>parseFloat(cs["border"+k+"Width"])||0),same=bw.every(v=>v===bw[0])&&["Right","Bottom","Left"].every(k=>cs["border"+k+"Color"]===cs.borderTopColor);
    if(same&&bw[0]>0&&rgbaOk(cs.borderTopColor)&&cs.borderTopStyle!=="none"){x.strokeStyle=cs.borderTopColor;x.lineWidth=bw[0];x.setLineDash([]);rrect(x,r.left+bw[0]/2,r.top+bw[0]/2,r.width-bw[0],r.height-bw[0],rad);x.stroke()}
    else sides.forEach(([k,X,Y,w,h],i)=>{const c=cs["border"+k+"Color"],st=cs["border"+k+"Style"];if(!bw[i]||!rgbaOk(c)||st==="none")return;
      x.strokeStyle=c;x.lineWidth=bw[i];x.setLineDash(st==="dashed"?[4,3]:st==="dotted"?[1,2]:[]);const o=(k==="Top"||k==="Left"?1:-1)*bw[i]/2;
      x.beginPath();if(h===0){x.moveTo(X,Y+o);x.lineTo(X+w,Y+o)}else{x.moveTo(X+o,Y);x.lineTo(X+o,Y+h)}x.stroke()});
    x.setLineDash([]);
    if(tag==="svg"||tag==="img"){const im=imgs.get(el);if(im){
      if(tag==="img"){const s=Math.min(r.width/im.naturalWidth,r.height/im.naturalHeight),w=im.naturalWidth*s,h=im.naturalHeight*s;x.save();rrect(x,r.left,r.top,r.width,r.height,rad);x.clip();x.fillStyle="#fff";x.fillRect(r.left,r.top,r.width,r.height);x.drawImage(im,r.left+(r.width-w)/2,r.top+(r.height-h)/2,w,h);x.restore()}
      else x.drawImage(im,r.left,r.top,r.width,r.height)}return}
    const clip=cs.overflow!=="visible"||cs.overflowX!=="visible";
    if(clip){x.save();rrect(x,r.left,r.top,r.width,r.height,rad);x.clip()}
    el.childNodes.forEach(n=>{if(n.nodeType===1)walk(n,alpha);else if(n.nodeType===3){x.globalAlpha=alpha;text(n,cs)}});
    if(clip)x.restore();
  };
  walk(root,1);
  return cv;
}
async function shareImage(){
  if(S.img&&S.img.busy)return;
  S.img={busy:true};render(true);
  const box=document.createElement("div");
  box.className="app capbox";box.style.cssText=`position:absolute;left:-10000px;top:0;width:${SNAP_W}px;padding:12px;box-sizing:border-box;background:var(--paper)`;
  const s=cur(),stamp=new Date().toLocaleDateString(loc(),{day:"numeric",month:"numeric",year:"numeric"});
  box.innerHTML=snapHtml()+`<div class="capfoot">${T("Lagets poängliga","Joukkueen pistepörssi")} · ${esc(s?s.lag:"")} · ${esc(stamp)}</div>`;
  document.body.appendChild(box);
  try{
    let cv;
    try{cv=await snapCanvas(box,2);await new Promise((ok,no)=>{try{cv.toBlob(b=>b?ok(b):no(),"image/png")}catch(e){no(e)}})}
    catch(e){cv=await snapCanvas(box,2,true)}   /* utan SVG om webbläsaren vägrar (äldre Safari) */
    const blob=await new Promise(ok=>cv.toBlob(ok,"image/png"));
    const name=`${(s&&s.lag||"lista").replace(/[^\wåäöÅÄÖ-]+/g,"_")}_${today()}.png`;
    S.img={url:URL.createObjectURL(blob),file:new File([blob],name,{type:"image/png"}),blob,name};
  }catch(e){S.img=null;toast(T("Bilden kunde inte skapas. Ta en vanlig skärmbild i stället.","Kuvaa ei voitu luoda. Ota tavallinen kuvakaappaus."))}
  finally{box.remove()}
  render(true);
}
function imgSheet(){
  const im=S.img;if(!im)return "";
  if(im.busy)return `<div class="scrim"><div class="sheet imgsheet"><p class="empty">${T("Skapar bilden…","Luodaan kuvaa…")}</p></div></div>`;
  const canShare=typeof navigator!=="undefined"&&navigator.canShare&&navigator.canShare({files:[im.file]});
  const canCopy=typeof ClipboardItem!=="undefined"&&navigator.clipboard&&navigator.clipboard.write;
  return `<div class="scrim" data-a="img-close"><div class="sheet imgsheet" data-a="stay"><h2 class="st">${T("Dela som bild","Jaa kuvana")}</h2>
    <div class="imgprev"><img src="${im.url}" alt=""></div>
    <div class="imgacts">${canShare?`<button class="btn primary wide" data-a="img-share">${T("Dela (WhatsApp m.m.)","Jaa (WhatsApp ym.)")}</button>`:""}
    ${canCopy?`<button class="btn wide" data-a="img-copy">${ic("copy")}${T("Kopiera bilden","Kopioi kuva")}</button>`:""}
    <a class="btn wide" href="${im.url}" download="${esc(im.name)}">${T("Spara bilden","Tallenna kuva")}</a>
    <button class="btn wide" data-a="img-close">${T("Stäng","Sulje")}</button></div></div></div>`;
}
/* ---------- uppdatering av appen ----------
   build.py skriver versionen (hash av koden) i APP_V och i version.json. Appen frågar efter version.json
   när den startar, när den kommer tillbaka i förgrunden och var 30:e minut. Finns en ny version laddas
   sidan om direkt, utom när ett formulär är öppet: då visas en rad med knappen Uppdatera. Laddas samma
   gamla version igen (cache hos GitHub Pages) försöker appen inte igen på 10 minuter, så den aldrig
   laddar om i en slinga. */
const APP_V="__BUILD__";
let updAt=0;
const formOpen=()=>!!(S.mform||S.ev||S.edit||S.sheet||S.link||S.csvText)||(document.activeElement&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName));
async function checkUpdate(){
  if(APP_V.startsWith("__")||!/^https?:$/.test(location.protocol)||(typeof navigator!=="undefined"&&navigator.onLine===false))return;
  if(Date.now()-updAt<60e3)return;updAt=Date.now();
  try{
    const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)return;
    const v=(await r.json()).v;if(!v||v===APP_V)return;
    if("serviceWorker" in navigator)navigator.serviceWorker.getRegistration().then(g=>g&&g.update()).catch(()=>{});
    const tried=LS.get("upd","");
    if(!formOpen()&&tried!==v+"|"+APP_V){LS.set("upd",v+"|"+APP_V);location.reload();return}
    if(!S.upd){S.upd=v;render()}
  }catch(e){}
}
function updLoop(){checkUpdate();setTimeout(updLoop,30*60e3)}
if(typeof navigator!=="undefined"&&"serviceWorker" in navigator&&/^https?:$/.test(location.protocol)){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
}
function installCard(){
  if(isStandalone()||!/^https?:$/.test(location.protocol))return "";
  const how=installEvt?`<button class="btn primary wide" data-a="install">${T("Installera appen","Asenna sovellus")}</button>`
    :isIOS()?`<p class="note" style="margin:0">${T("I Safari: tryck på Dela och välj Lägg till på hemskärmen.","Safarissa: paina Jaa ja valitse Lisää Koti-valikkoon.")}</p>`
    :`<p class="note" style="margin:0">${T("Öppna webbläsarens meny (⋮) och välj Installera app.","Avaa selaimen valikko (⋮) ja valitse Asenna sovellus.")}</p>`;
  return `<div class="card"><h2>${T("Appen på hemskärmen","Sovellus aloitusnäytölle")}</h2>
    <p class="note" style="margin:0 0 10px">${T("Egen ikon, fungerar utan nät och datan sparas säkrare.","Oma kuvake, toimii ilman verkkoa ja tiedot säilyvät varmemmin.")}</p>${how}</div>`;
}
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
  FOL.forEach(put);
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
const ageLevel=(name,age)=>{const r=String(name||"").match(/^[UN]\s?(\d+)/i);return !!r&&Number(r[1])>=age&&Number(r[1])<=age+2};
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
  const rr=reg.rows.filter(r=>inReg.has(r.season)).map(r=>({season:r.season,ssid:r.ssid,sn:r.sn||"",t:r.team,tid:r.tid,gp:r.gp||0,g:r.g||0,a:r.a||0,u:r.u||0,
    ...(r.src==="p"?{src:"p",gq:1,gg:r.gg||0,gpl:r.gpl||0,gga:r.gga||0,gsv:r.gsv||0}:{})}));
  /* Målvaktssiffror (från målvaktslistan, inte registret) behålls om raden är oförändrad */
  const was=new Map(car.rows.map(r=>[r.season+":"+r.ssid+":"+r.tid,r]));
  rr.forEach(r=>{if(r.gq)return;const o=was.get(r.season+":"+r.ssid+":"+r.tid);if(o&&o.gq&&o.gp===r.gp)Object.assign(r,{gq:1,gg:o.gg,gpl:o.gpl,gga:o.gga,gsv:o.gsv})});
  car.rows=car.rows.filter(r=>!inReg.has(r.season)).concat(rr).sort((a,b)=>b.season-a.season||b.gp-a.gp);
  const yr=reg.rows.find(r=>r.yob>0);if(yr)car.y=yr.yob;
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
const REG={};
async function careerReg(id){
  if(REG[id]||(S.car&&S.car.id===id))return;
  REG[id]="busy";
  let reg=null;
  try{reg=await tp("career",{pid:id})}catch(e){}
  const old=(SC[id]&&SC[id].car)||null;
  const car=old?{...old,rows:old.rows.slice()}:{at:Date.now(),y:0,rows:[],done:[],doneNear:[]};
  const inReg=regMerge(car,reg);
  REG[id]=inReg.size?"ok":"none";
  if(inReg.size&&!(S.car&&S.car.id===id)){
    if(!old)car.at=Date.now();
    SC[id]={...(SC[id]||{}),car};saveSC();
    render(true);
    /* Målvaktssiffror för registrets rader i bakgrunden (bara rader som inte frågats förut) */
    if(car.rows.some(r=>!r.gq)){await careerGk(id,car,false);if(!(S.car&&S.car.id===id)){SC[id]={...(SC[id]||{}),car};saveSC()}}
  }
  render(true);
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
  S.car={id,msg:T("Hämtar från registret…","Haetaan rekisteristä…")};Object.assign(TP_GATE,{slow:false,next:0,until:0});render();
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
          ((await tpRetry("serie/helpers/getsubseries",{season,levelid:l.LevelID,districtid:d}))||[]).forEach(o=>{if(!subs.some(q=>q.id===o.subSerieId))subs.push({id:o.subSerieId,n:o.subSerieName})});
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
            rows.push({season,ssid:sub.id,sn:sub.n,t:p.TeamAbbrv,tid:p.TeamID,gp:p.PlayerGames||0,g:p.PlayerGoals||0,a:p.PlayerAssists||0,u:p.PlayerPenaltyMin||0});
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
const CLIP_PER=()=>[["5",T("Senaste 5 matcherna","Viimeiset 5 ottelua")],["10",T("Senaste 10 matcherna","Viimeiset 10 ottelua")],["s",T("Hela säsongen","Koko kausi")],["s2",T("Även förra säsongen","Myös edellinen kausi")]];
/* Spelarens klipp: lagets spelade matcher i serien (och förra säsongens serier från karriären),
   två anrop till Leijonat TV per match. Händelser där spelarens ID är målskytt, assist eller utvisad. */
async function clipsLoad(id){
  const x=scoutInfo(id);if(!x||S.clip||!x.ssid||!x.tid)return;
  const per=S.clipPer||"10";
  S.clip={id,msg:T("Hämtar matcherna…","Haetaan ottelut…")};render();
  let err=null,nG=0,nB=0;const list=[];
  try{
    const src=[{season:x.season,ssid:x.ssid,tid:x.tid}],car=SC[id]&&SC[id].car;
    if(car)car.rows.filter(r=>r.season===x.season&&r.ssid!==x.ssid||per==="s2"&&r.season===x.season-1).forEach(r=>src.push({season:r.season,ssid:r.ssid,tid:r.tid}));
    let games=[];
    for(const q of src){
      const d=await tpRetry("helpers/getgames",{season:q.season,subSerieId:q.ssid,teamid:0,districtid:0,gamedays:3,dog:"",levelid:-1,dwl:0});
      (Array.isArray(d)?d:[]).flatMap(l=>l.Games||[]).filter(g=>(g.HomeTeam===q.tid||g.AwayTeam===q.tid)&&g.GameStatus===2&&!g.DeniedResults)
        .forEach(g=>{if(!games.some(o=>o.gid===g.GameID))games.push({gid:g.GameID,season:q.season,date:normDate(g.GameDate),opp:g.HomeTeam===q.tid?g.AwayTeamAbbrv:g.HomeTeamAbbrv})});
    }
    games.sort((a,b)=>b.date.localeCompare(a.date));
    if(per==="5"||per==="10")games=games.slice(0,Number(per));
    else if(per==="s")games=games.filter(g=>g.season===x.season);
    nG=games.length;let k=0;const me=String(id);
    await pool(games,3,async g=>{
      try{
        const bs=await ltvGet("broadcast/",{"external-broadcast-id":g.gid,season:g.season,"page-size":24});
        const b=(Array.isArray(bs)?bs:[]).find(o=>String(o.extId)===String(g.gid)&&!o.cancelled),ss=b&&Date.parse(b.streamStart);
        if(b&&ss){
          nB++;
          const evs=await ltvGet("match-event",{"broadcast-id":b.id,"site-id":"FIHA"}),t=ltvTimes(evs,ss);
          (Array.isArray(evs)?evs:[]).forEach(e=>{
            const ap=e.actionPlayer||{},gt=Number(e.timeInSecs);
            const kind=e.eventType==="GOAL"?(String(ap.extId)===me?"g":(e.assistingPlayers||[]).some(p=>String(p.extId)===me)?"a":"")
              :e.eventType==="PENALTY"&&String(ap.extId)===me?"u":"";
            if(kind&&Number.isFinite(gt))list.push({gid:g.gid,b:b.id,s:g.season,d:g.date,o:g.opp,k:kind,gt,sec:t[(kind==="u"?"u":"g")+gt]});
          });
        }
      }catch(e){if(!err)err=e.message}
      k++;S.clip.msg=T(`Söker klipp: match ${k} av ${nG}…`,`Etsitään klippejä: ottelu ${k}/${nG}…`);render();
    });
  }catch(e){err=e.message}
  list.sort((a,b)=>b.d.localeCompare(a.d)||a.gt-b.gt);
  SC[id]={...(SC[id]||{}),clips:{at:Date.now(),per,n:nG,nb:nB,list}};saveSC();
  S.clip=null;
  toast(err&&!list.length?err:T(`${list.length} klipp i ${nG} matcher.`,`${list.length} klippiä ${nG} ottelusta.`));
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
    const g=s.goals.filter(x=>ids.has(x.mid)&&!x.so&&x.scorer===p.id).length;
    const a=s.goals.filter(x=>ids.has(x.mid)&&!x.so&&(x.a1===p.id||x.a2===p.id)).length;
    const u=s.pens.filter(x=>ids.has(x.mid)&&x.pid===p.id).reduce((t,x)=>t+(Number(x.min)||0),0);
    /* Som serielistan: gp = alla matcher, mål/assist/utvisningar totalt. Målvaktsfälten som målvaktslistan:
       gg = matcher som målvakt (roleIn), gpl = i mål, gga/gsv från protokollen. */
    const gkm=ms.filter(m=>roleIn(m,p)==="MV"),gks=ms.flatMap(m=>(m.gk||[]).filter(q=>q.pid===p.id));
    out.push({season:s.tp.season,ssid:s.tp.ssid,sn:s.serie,t:s.tp.abbr||s.lag,tid:s.tp.tid,gp:ms.length,g,a,u,own:true,
      gq:1,gg:gkm.length,gpl:new Set(ms.filter(m=>(m.gk||[]).some(q=>q.pid===p.id)).map(m=>m.id)).size,gga:gks.reduce((t,q)=>t+(q.ga||0),0),gsv:gks.reduce((t,q)=>t+(q.sv||0),0)});
  });
  return out;
}
/* Sparad karriär + egna rader för serier som karriären saknar */
function careerRows(id,c){
  const rows=c?c.rows.slice():[];
  ownCareerRows(id).forEach(o=>{if(!rows.some(r=>r.season===o.season&&r.ssid===o.ssid))rows.push(o)});
  return rows.sort((a,b)=>b.season-a.season||b.gp-a.gp);
}
function careerCard(x){
  if(!REG[x.id])setTimeout(()=>careerReg(x.id),0);
  const c=SC[x.id]&&SC[x.id].car,busy=S.car&&S.car.id===x.id,miss=carMissing(x,c),regBusy=REG[x.id]==="busy"||!REG[x.id];
  const lbl=!c?T("Hämta karriären","Hae ura"):miss&&miss.length?T(`Sök saknade säsonger (${miss.length})`,`Hae puuttuvat kaudet (${miss.length})`):T("↻ Uppdatera karriären","↻ Päivitä ura");
  const btn=busy?`<p class="note"><b>${esc(S.car.msg)}</b>${S.car.slow?`<br>${T("Tulospalvelu begränsar antalet anrop, så hämtningen fortsätter långsammare. Du kan lämna sidan öppen och göra annat.","Tulospalvelu rajoittaa kyselyjen määrää, joten haku jatkuu hitaammin. Voit jättää sivun auki ja tehdä muuta.")}`:""}</p><button class="btn small" data-a="car-stop">${T("Avbryt","Keskeytä")}</button>`
    :regBusy&&!c?`<p class="note"><b>${T("Hämtar från registret…","Haetaan rekisteristä…")}</b></p>`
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
    /* data-src: app = räknat ur appens egna matchprotokoll, p = registrets rader ur protokollen */
    const src=r=>r.own?' data-src="app"':r.src==="p"?' data-src="p"':"";
    const tr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}${src(r)}><td>${a}</td><td>${b}</td><td>${r.gp}</td><td>${r.g}</td><td>${r.a}</td><td class="b">${r.g+r.a}</td><td>${r.u}</td></tr>`;
    const sk=skr.length?`${gkr.length?`<h3 class="sec">${T("Som utespelare","Kenttäpelaajana")}</h3>`:""}<table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("Mål","M")}</th><th>${T("Ass","S")}</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${skr.map(r=>tr(seasonTxt(r.season)+(r.gg?" *":""),name(r),{...r,gp:r.sgp})).join("")}${skr.length>1?tr(T("Totalt","Yhteensä"),"",{gp:sum(skr,r=>r.sgp),g:sum(skr,r=>r.g),a:sum(skr,r=>r.a),u:sum(skr,r=>r.u)},"tot"):""}</tbody></table>`:"";
    const gtr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}${src(r)}><td>${a}</td><td>${b}</td><td>${r.gg}</td><td>${r.gpl}</td><td>${r.gga}</td><td>${r.gsv}</td><td class="b">${fmtPct(r.gsv+r.gga?r.gsv/(r.gsv+r.gga):-1)}</td><td>${r.only?r.g+r.a:"*"}</td><td>${r.only?r.u:"*"}</td></tr>`;
    const gk=gkr.length?`<h3 class="sec">${T("Som målvakt","Maalivahtina")}</h3><table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("I mål","Maal.")}</th><th>${T("Insl","PM")}</th><th>${T("Rädd","Torj")}</th><th>%</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${gkr.map(r=>gtr(seasonTxt(r.season),name(r),r)).join("")}${gkr.length>1?gtr(T("Totalt","Yhteensä"),"",{gg:sum(gkr,r=>r.gg),gpl:sum(gkr,r=>r.gpl),gga:sum(gkr,r=>r.gga),gsv:sum(gkr,r=>r.gsv),only:!mixed,g:sum(gkr,r=>r.g),a:sum(gkr,r=>r.a),u:sum(gkr,r=>r.u)},"tot"):""}</tbody></table>
      <p class="note">${T("M = uppställd som målvakt · I mål = spelade i mål","O = kokoonpanossa maalivahtina · Maal. = pelasi maalissa")}${mixed?"<br>"+T("* Både utespelare och målvakt i serien. Tulospalvelu delar inte upp mål, assist och utvisningar per roll, så de står bland utespelarstatistiken.","* Sekä kenttäpelaaja että maalivahti sarjassa. Tulospalvelu ei jaa maaleja, syöttöjä ja jäähyjä roolin mukaan, joten ne ovat kenttäpelaajatilastoissa."):""}</p>`:"";
    body=sk+gk;
  }else if(c)body=`<p class="note">${T("Ingen statistik hittades. Förbundet publicerar spelarstatistik först från U13.","Tilastoja ei löytynyt. Liitto julkaisee pelaajatilastot vasta U13:sta alkaen.")}</p>`;
  const when=c?new Date(c.at).toLocaleDateString(loc(),{day:"numeric",month:"short",year:"numeric"}):"";
  const meta=[c&&c.y?T("Född ","Syntynyt ")+esc(c.y):"",c?T("uppdaterad ","päivitetty ")+esc(when):""].filter(Boolean).join(" · ");
  const missTxt=miss&&miss.length?T(`Saknas: ${miss.map(seasonTxt).join(", ")}. De söks direkt i tulospalvelu, vilket kan ta några minuter.`,`Puuttuu: ${miss.map(seasonTxt).join(", ")}. Ne haetaan suoraan tulospalvelusta, mikä voi kestää muutaman minuutin.`):"";
  return `<div class="card"><h2>${T("Karriär","Ura")}</h2>${body}
    ${meta?`<p class="note">${meta}</p>`:""}${missTxt&&!busy?`<p class="note">${missTxt}</p>`:""}${btn}</div>`;
}
function clipsCard(x){
  if(!x.ssid||!x.tid)return "";
  const c=SC[x.id]&&SC[x.id].clips,busy=S.clip&&S.clip.id===x.id,hasCar=!!(SC[x.id]&&SC[x.id].car);
  const opts=CLIP_PER().filter(([v])=>v!=="s2"||hasCar),per=opts.some(([v])=>v===S.clipPer)?S.clipPer:"10";
  const ctl=busy?`<p class="note"><b>${esc(S.clip.msg)}</b></p>`
    :`<div class="ctrls" style="margin-top:10px">${plSel("clip-per",T("Sök i","Hae"),opts,per)}<button class="btn primary" data-a="clip-load" data-id="${esc(x.id)}" ${S.clip?"disabled":""}>${T("Hämta klipp","Hae klipit")}</button></div>`;
  let body="";
  if(c&&!c.list.length)body=`<p class="note">${T(`Inga klipp hittades i ${c.n} matcher (${c.nb} sända på Leijonat TV).`,`Klippejä ei löytynyt ${c.n} ottelusta (${c.nb} lähetetty Leijonat TV:ssä).`)}</p>`;
  else if(c){
    const KN={g:T("Mål","Maali"),a:T("Assist","Syöttö"),u:T("Utvisning","Jäähy")},byG=[];
    c.list.forEach(e=>{let g=byG.find(o=>o.gid===e.gid);if(!g)byG.push(g={gid:e.gid,d:e.d,o:e.o,ev:[]});g.ev.push(e)});
    body=byG.map(g=>`<div class="clipg"><div class="cgh"><span>${esc(cap1(fmtDate(g.d,true)))}</span> · ${T("mot","vs")} ${esc(g.o||"–")}</div>${g.ev.map(e=>`<a class="clip ${e.k}" href="${esc(ltvHref(e.b,e.gid,e.s,e.sec))}"${ltvTarget(ltvHref(e.b,e.gid,e.s,e.sec))}><span class="ltv">${ic("play")}</span><b>${KN[e.k]}</b><span class="mu">${mmss(e.gt)}</span></a>`).join("")}</div>`).join("")
      +`<p class="note">${T(`${c.list.length} klipp i ${c.n} matcher (${c.nb} sända).`,`${c.list.length} klippiä ${c.n} ottelusta (${c.nb} lähetetty).`)}</p>`;
  }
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
  return back+`<div class="teamwrap">${hd}<div class="teambody">${acts}${now}${careerCard(x)}${clipsCard(x)}</div></div>`;
}
/* Karriär, klipp och följ-knapp på det egna lagets spelarsida */
function scoutSection(p){
  const x=p.tpid?scoutInfo(p.tpid):null;if(!x)return "";
  return `<div class="ctrls">${followBtn(x)}</div>${careerCard(x)}${clipsCard(x)}`;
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
/* ---------- klick och inmatning ---------- */
document.addEventListener("click",ev=>{
  const el=ev.target.closest("[data-a]");if(!el)return;
  const a=el.dataset.a,d=el.dataset;
  if(a==="stay")return;
  if(a==="closesheet"&&ev.target.closest(".sheet")&&!ev.target.closest("button[data-a=closesheet]"))return;
  const s=cur(),e=S.ev,f=S.mform;
  switch(a){
    case"lang":LANG=d.v;LS.set("lang",LANG);render(true);break;
    case"up-all":S.allUp=!S.allUp;render(true);break;
    case"up-open":go(()=>{S.up=Number(d.i)});break;
    case"up-back":go(()=>{S.up=null});break;
    case"ics-one":{const g=upcoming()[Number(d.i)];if(g)icsExport([g],`${(s.lag||"match").replace(/\W+/g,"_")}_${g.date}.ics`);break}
    case"ics-all":icsExport(upcoming(),`${(s.lag||"lag").replace(/\W+/g,"_")}_spelschema.ics`);break;
    case"install":if(installEvt){installEvt.prompt();installEvt.userChoice.finally(()=>{installEvt=null;render(true)})}break;
    case"tab":go(()=>{S.pid=null;S.mfrom=null;S.fp=null;S.fpFrom=null;if(S.tab===d.v&&d.v==="matcher"){setMid(null);S.ev=null;S.mform=null}if(S.tab!==d.v)S.link=null;S.tab=d.v;LS.set("tab",S.tab);S.shot=false;S.up=null;S.edit=null;S.csvText=null;S.sheet=false});break;
    case"stat":S.stat=d.v;LS.set("stat",S.stat);render(true);break;
    case"view":S.view=d.v;LS.set("view",S.view);render(true);break;
    case"p-open":if(S.shot||S.edit)break;go(()=>{S.pid=d.id});break;
    case"p-back":go(()=>{S.pid=null});break;
    case"fp-open":{if(S.shot||S.edit)break;const from={tab:S.tab,pid:S.pid,fp:S.fp,y:window.scrollY};go(()=>{S.fpFrom=from;S.fp=Number(d.id);S.pid=null});break}
    case"fp-back":{const f=S.fpFrom;S.fpFrom=null;S.fp=null;if(f){S.tab=f.tab;S.pid=f.pid;render(true);window.scrollTo(0,f.y||0)}else go(()=>{});break}
    case"fp-follow":toggleFollow(d.id);render(true);break;
    case"fp-team":followTeam(d.id);break;
    case"car-load":careerLoad(Number(d.id));break;
    case"car-stop":if(S.car){S.car.stop=true;S.car.msg=T("Avbryter…","Keskeytetään…");render(true)}break;
    case"clip-load":clipsLoad(Number(d.id));break;
    case"pm-open":{const from={tab:S.tab,pid:S.pid,y:window.scrollY};go(()=>{S.mfrom=from;S.pid=null;S.tab="matcher";LS.set("tab",S.tab);setMid(d.id);S.ev=null;S.mtab="ev";S.mflt={k:"",p:""}});break}
    case"fsit":S.fsit=d.v;LS.set("fsit",S.fsit);render(true);break;
    case"ev-sit":e.sit=d.v;render(true);break;
    case"shot":S.shot=true;render(true);window.scrollTo(0,0);break;
    case"unshot":S.shot=false;render(true);break;
    case"copy":copyText();break;
    /* matcher */
    case"m-new":go(()=>{S.mform={id:null,date:today(),opp:"",type:"tr",sel:[],gk:[],rf:"",ra:""}});break;
    case"m-open":go(()=>{S.up=null;S.mfrom=null;setMid(d.id);S.ev=null;S.mtab="ev";S.mflt={k:"",p:""}});break;
    case"mflt-k":S.mflt={...(S.mflt||{}),k:d.v};render(true);break;
    case"mtab":S.mtab=d.v;S.ev=null;render(true);break;
    case"m-back":{const f=S.mfrom;S.mfrom=null;
      /* Tillbaka dit matchen öppnades ifrån (spelarsidan), annars till matchlistan */
      if(f&&(f.pid&&pById(f.pid)||!f.pid&&f.tab&&f.tab!=="matcher")){setMid(null);S.ev=null;S.tab=f.tab;LS.set("tab",S.tab);S.pid=f.pid||null;render(true);window.scrollTo(0,f.y||0)}
      else go(()=>{setMid(null);S.ev=null});break}
    case"m-del":{const m=matchOf(S.mid);if(!m||!confirmTwice("m:"+m.id))break;
      if(m.gid)s.tpSkip.push(m.gid);
      ["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==m.id));s.matches=s.matches.filter(x=>x.id!==m.id);
      setMid(null);S.ev=null;toast(m.gid?T("Matchen är borttagen och hämtas inte igen.","Ottelu on poistettu, eikä sitä haeta uudelleen."):T("Matchen är borttagen.","Ottelu on poistettu."));changed();window.scrollTo(0,0);break}
    case"m-detach":{const m=matchOf(S.mid);if(!m||!m.gid||!confirmTwice("d:"+m.id))break;
      s.tpSkip.push(m.gid);m.xgid=m.gid;delete m.gid;delete m.nores;S.ev=null;
      toast(T("Matchen är bortkopplad och kan nu ändras fritt.","Ottelu on irrotettu, ja sitä voi nyt muokata vapaasti."));changed(false);break}
    case"mf-edit":go(()=>{const m=matchOf(S.mid);if(m&&!locked(m)){const r=Array.isArray(m.res)?m.res:["",""];S.mform={id:m.id,date:m.date||"",opp:m.opp||"",type:mtype(m),sel:m.players.slice(),gk:Array.isArray(m.gkd)?m.gkd.slice():m.players.filter(id=>(pById(id)||{}).pos==="MV"),rf:r[0],ra:r[1]}}S.ev=null});break;
    case"mf-cancel":go(()=>{S.mform=null});break;
    /* Målvakter (positionen MV) väljs som målvakt i matchen direkt, och kan ändras */
    case"mf-tog":if(f.sel.includes(d.id)){f.sel=f.sel.filter(x=>x!==d.id);f.gk=f.gk.filter(x=>x!==d.id)}else{f.sel=f.sel.concat(d.id);if((pById(d.id)||{}).pos==="MV")f.gk=uniq(f.gk.concat(d.id))}render(true);break;
    case"mf-all":f.sel=vis().map(p=>p.id);f.gk=uniq([...f.gk,...vis().filter(p=>p.pos==="MV").map(p=>p.id)]);render(true);break;
    case"mf-none":f.sel=[];f.gk=[];render(true);break;
    case"mf-last":{const m=matchOf(d.id);if(m){f.sel=m.players.filter(id=>pById(id));f.gk=f.sel.filter(id=>roleIn(m,pById(id))==="MV")}render(true);break}
    case"mf-gk":f.gk=f.gk.includes(d.id)?f.gk.filter(x=>x!==d.id):f.gk.concat(d.id);render(true);break;
    case"mf-save":saveMatch();break;
    case"ev-new":openEditor(d.t);render(true);break;
    case"ev-edit":openEditor(d.t,d.id);render(true);{const ed=$(".editor");if(ed)ed.scrollIntoView({block:"start"})}break;
    case"ev-ice-edit":openEditor(d.t,d.id,true);render(true);{const ed=$(".editor");if(ed)ed.scrollIntoView({block:"start"})}break;
    case"ev-cancel":S.ev=null;render(true);break;
    case"ev-save":saveEvent();break;
    case"slot":e.slot=Number(d.i);render(true);break;
    case"clear":ev.stopPropagation();e.pick[Number(d.i)]=null;e.slot=Number(d.i);render(true);break;
    case"ev-pick":{
      const i=e.pick.indexOf(d.id);
      if(i>-1){e.pick[i]=null;e.slot=i}
      else{e.pick[e.slot]=d.id;const nx=e.pick.findIndex(x=>!x);e.slot=nx>-1?nx:e.slot}
      render(true);break}
    case"ev-ice":e.ice=e.ice.includes(d.id)?e.ice.filter(x=>x!==d.id):e.ice.concat(d.id);render(true);break;
    case"ice-prev":{const p=prevIce(matchOf(S.mid));if(p)e.ice=p.slice();render(true);break}
    case"ice-none":e.ice=[];render(true);break;
    case"ev-pid":e.pid=d.id;render(true);break;
    case"min":e.min=Number(d.v);render(true);break;
    case"reload":location.reload();break;
    case"img":shareImage();break;
    case"img-share":if(S.img&&S.img.file)navigator.share({files:[S.img.file]}).catch(()=>{});break;
    case"img-copy":if(S.img&&S.img.blob)navigator.clipboard.write([new ClipboardItem({"image/png":S.img.blob})]).then(()=>toast(T("Bilden är kopierad.","Kuva on kopioitu.")),()=>toast(T("Kunde inte kopiera bilden.","Kuvaa ei voitu kopioida.")));break;
    case"img-close":if(S.img&&S.img.url)URL.revokeObjectURL(S.img.url);S.img=null;render(true);break;
    case"undo":{const u=S.toast&&S.toast.undo;S.toast=null;if(u)u();else render(true);break}
    case"del":{
      const m=matchOf(S.mid);if(m&&locked(m))break;
      if(!confirmTwice(d.t+":"+d.id))break;
      const k=d.t==="g"?"goals":d.t==="ga"?"ga":"pens";s[k]=s[k].filter(x=>x.id!==d.id);
      if(S.ev&&S.ev.id===d.id)S.ev=null;changed();break}
    case"cf":resolveConflict(Number(d.i),d.v);break;
    /* spelare */
    case"padd":{
      const nr=parseInt(val("n-nr"),10),name=val("n-name").trim(),pos=val("n-pos")||"UP";
      if(isNaN(nr)||!name){toast(T("Fyll i nummer och namn.","Täytä numero ja nimi."));render(true);break}
      if(players.some(p=>Number(p.nr)===nr)){toast(T("Nummer "+nr+" används redan.","Numero "+nr+" on jo käytössä."));render(true);break}
      s.players.push({id:uid(),nr,name,pos});toast(T("Spelare tillagd: #","Pelaaja lisätty: #")+nr+" "+name);changed();break}
    case"pedit":S.edit=d.id;render(true);break;
    case"pcancel":S.edit=null;render(true);break;
    case"psave":{
      const p=s.players.find(x=>x.id===d.id);if(!p)break;
      const name=val("e-name").trim(),pos=val("e-pos")||"UP";
      if(!name){toast(T("Fyll i namnet.","Täytä nimi."));render(true);break}
      if(!p.tpid){
        const nr=parseInt(val("e-nr"),10);
        if(isNaN(nr)){toast(T("Fyll i nummer.","Täytä numero."));render(true);break}
        if(players.some(x=>x.id!==d.id&&Number(x.nr)===nr)){toast(T("Nummer "+nr+" används redan.","Numero "+nr+" on jo käytössä."));render(true);break}
        p.nr=nr;
      }
      p.name=name;p.pos=pos;S.edit=null;changed();break}
    case"phide":{const p=s.players.find(x=>x.id===d.id);if(p){if(p.hide)delete p.hide;else p.hide=true}changed(false);break}
    case"pdel":{
      {const p=s.players.find(x=>x.id===d.id);if(!p||p.tpid||!confirmTwice("p:"+d.id))break}
      s.players=s.players.filter(p=>p.id!==d.id);
      s.matches.forEach(m=>m.players=m.players.filter(x=>x!==d.id));[...s.goals,...s.ga].forEach(x=>x.ice=x.ice.filter(y=>y!==d.id));
      toast(T("Spelaren är borttagen.","Pelaaja on poistettu."));changed();break}
    /* säsong */
    case"sheet":S.sheet=true;render(true);break;
    case"closesheet":S.sheet=false;render(true);break;
    case"season":switchSeason(d.id);break;
    case"esave":{
      const lag=val("es-lag").trim();if(!lag){toast(T("Ange lagets namn.","Anna joukkueen nimi."));render(true);break}
      s.lag=lag;s.serie=val("es-serie").trim();s.sasong=val("es-sas").trim();
      S.sheet=false;toast(T("Uppgifterna är sparade.","Tiedot on tallennettu."));changed(false);break}
    case"sdel":{
      if(!s||!confirmTwice("s:"+s.id))break;
      D.seasons=D.seasons.filter(x=>x.id!==s.id);
      sid=D.seasons[0]?D.seasons[0].id:null;LS.set("sid",sid);S.sheet=false;setMid(null);
      toast(T("Säsongen är borttagen.","Kausi on poistettu."));changed(false);break}
    case"newseason":{
      const lag=val("ns-lag").trim();if(!lag){toast(T("Ange lagets namn.","Anna joukkueen nimi."));render(true);break}
      const copy=document.getElementById("ns-copy"),old=copy&&copy.checked?players.slice():[];
      const n=newSeason(lag,val("ns-serie").trim(),val("ns-sas").trim(),old.map(p=>({id:uid(),nr:p.nr,name:p.name,pos:p.pos||"UP"})));
      if(s&&copy)n.pm=s.pm;
      D.seasons.push(n);LS.set("sid",n.id);sid=n.id;S.sheet=false;S.ev=null;S.mform=null;setMid(null);
      toast(T("Nytt lag skapat.","Uusi joukkue luotu."));changed(false);break}
    /* tulospalvelu */
    case"tp-sync":tpSync(false);break;
    case"tp-full":tpSync(true);break;
    case"tp-unskip":if(!confirmTwice("unskip"))break;s.tpSkip=[];s.matches.forEach(m=>{delete m.notGid});toast(T("Tryck på Hämta matcher för att hämta dem.","Hae ne painamalla Hae ottelut."));changed(false);break;
    case"tp-unlink":if(!confirmTwice("tpunlink"))break;delete s.tp;delete s.tpNext;delete s.tpAt;delete s.tpNores;delete s.tpTable;delete s.tpSeries;s.matches.forEach(m=>{if(m.gid){m.xgid=m.gid;delete m.gid;delete m.nores}});toast(T("Säsongen är bortkopplad från tulospalvelu.","Kauden yhteys tulospalveluun on poistettu."));changed(false);break;
    case"lk-new":openLink("new");break;
    case"lk-link":openLink("link");break;
    case"lk-cancel":go(()=>{S.link=null});break;
    case"lk-save":linkSave();break;
    /* data */
    case"exp-dl":exportDownload();break;
    case"exp-share":exportShare();break;
    case"imp-cancel":S.imp=null;S.confirm=null;render(true);break;
    case"imp-do":{
      if(!S.imp||S.imp.error||!confirmTwice("imp"))break;
      D={v:2,last:new Date().toISOString(),changes:0,seasons:S.imp.seasons};
      const c=S.imp.counts;S.imp=null;S.ev=null;S.mform=null;S.conflicts=[];setMid(null);
      sid=D.seasons[0].id;LS.set("sid",sid);persist();sync();
      toast(T(`Importerade ${c.players} spelare, ${c.matches} matcher, ${c.goals} mål och ${c.pens} utvisningar.`,`Tuotiin ${c.players} pelaajaa, ${c.matches} ottelua, ${c.goals} maalia ja ${c.pens} jäähyä.`));render(true);break}
  }
});
document.addEventListener("input",ev=>{
  const t=ev.target,f=S.mform;
  if(f&&t.id==="mf-date")f.date=t.value;
  else if(f&&t.id==="mf-opp")f.opp=t.value;
  else if(f&&t.id==="mf-rf")f.rf=t.value;
  else if(f&&t.id==="mf-ra")f.ra=t.value;
  else if(t.id==="ev-min"&&S.ev)S.ev.min=Number(t.value)||0;
  else if(t.id==="fp-q"){S.q=t.value;const r=document.getElementById("fp-res");if(r)r.innerHTML=searchHtml()}
});
document.addEventListener("change",async ev=>{
  const t=ev.target;
  if(t.id==="topn"){if(t.value==="all0"){S.top="alla";S.hide=false}else{S.top=t.value;S.hide=true}LS.set("top",S.top);LS.set("hide",S.hide);t.blur();render(true)}
  else if(t.id==="f-sit"){S.fsit=t.value;LS.set("fsit",S.fsit);t.blur();render(true)}
  else if(t.id==="f-type"){S.ftype=t.value;LS.set("ftype",S.ftype);t.blur();render(true)}
  else if(t.id==="f-per"){S.fper=t.value;LS.set("fper",S.fper);t.blur();render(true)}
  else if(t.id==="hide"){S.hide=t.checked;LS.set("hide",S.hide);t.blur();render(true)}
  else if(t.id==="sown"){S.sown=t.checked;LS.set("sown",S.sown);t.blur();render(true)}
  else if(t.id==="steam"){S.sown=t.value==="own";S.steam=S.sown?"":t.value;LS.set("sown",S.sown);t.blur();render(true)}
  else if(t.id==="car-scope"){S.carScope=t.value;LS.set("carscope",S.carScope);t.blur();render(true)}
  else if(t.id==="clip-per"){S.clipPer=t.value;LS.set("clipper",S.clipPer);t.blur();render(true)}
  else if(t.id==="pm-toggle"){cur().pm=t.checked;toast(t.checked?T("+/- är påslaget.","+/- on käytössä."):T("+/- är avstängt. Inmatad data sparas ändå.","+/- ei ole käytössä. Kirjatut tiedot säilyvät."));changed(false)}
  else if(t.id==="mf-type"&&S.mform){S.mform.type=t.value;t.blur()}
  else if(t.id==="mflt-p"){S.mflt={...(S.mflt||{}),p:t.value};t.blur();render(true)}
  else if(t.id==="ev-min"){if(S.ev)S.ev.min=Number(t.value)||0;t.blur();render(true)}
  else if(/^mf-(date|opp|rf|ra)$/.test(t.id)){t.blur()}
  else if(/^lk-/.test(t.id)&&S.link){
    const L=S.link,v=t.value;t.blur();
    if(t.id==="lk-season"){L.season=Number(v);lkLoad("season")}
    else if(t.id==="lk-level"){L.level=v;if(v)lkLoad("level");else render(true)}
    else if(t.id==="lk-district"){L.district=v;if(v!=="")lkLoad("district");else render(true)}
    else if(t.id==="lk-sub"){L.ssid=v;if(v)lkLoad("sub");else render(true)}
    else if(t.id==="lk-team"){L.tid=v;render(true)}
  }
  else if(t.id==="imp-file"){
    const fl=t.files&&t.files[0];if(!fl)return;
    try{const r=parseImport(await readFile(fl));S.imp={name:fl.name,...r}}catch(e){S.imp={name:fl.name,error:T("Filen kunde inte läsas.","Tiedostoa ei voitu lukea.")}}
    S.confirm=null;render(true);
  }
});
document.addEventListener("focusout",()=>{if(S.pending)setTimeout(()=>{if(S.pending)render()},50)});
document.addEventListener("toggle",e=>{const d=e.target;if(d&&d.dataset&&d.dataset.k)OPEN[d.dataset.k]=d.open},true);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){checkUpdate();autoSync()}});
/* Äldre versioner räknade även inställningar som osparade ändringar: nollställ om ingen egen data finns */
if(D.changes&&!ownData()){D.changes=0;persist()}
sync();render(true);
setTimeout(autoSync,800);
setTimeout(updLoop,1500);
