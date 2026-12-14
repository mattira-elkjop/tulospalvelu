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
  const fl=filterLabel(),sit=fsit(),gs=sit?s.goals.filter(x=>ids.has(x.mid)&&!x.so&&x[sit]).length:0;
  const tot=sit?`${T("Lag","Joukkue")}: ${gs} ${sit==="pp"?T("mål i powerplay","ylivoimamaalia"):T("mål i boxplay","alivoimamaalia")} · ${ms.length} ${T("matcher","ottelua")}`:null;
  return `<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>${esc(s.lag)} · ${TITLES()[statKey()]}</h1><p>${esc([s.serie,s.sasong].filter(Boolean).join(" · "))}${fl?`<br><b class="flt">${esc(fl)}</b>`:""}</p></div>
  <div class="totals">${tot||`${T("Lag","Joukkue")}: ${ms.length} ${T("matcher","ottelua")} · ${g} ${T("mål","maalia")}${ga?" · "+ga+" "+T("insläppta","päästettyä"):""} · ${mins} ${T("utv.min","jäähymin")}`}</div>`;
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
  return `<div class="seg vsw" style="grid-template-columns:repeat(${v.length},1fr)">${v.map(([k,t])=>`<button data-a="view" data-v="${k}" aria-pressed="${view()===k}">${t}</button>`).join("")}</div>`;
}
function listButtons(){
  const s=cur();
  return `<div class="ctrls"><button class="btn primary" data-a="shot">${T("Skärmbildsläge","Kuvakaappaustila")}</button><button class="btn" data-a="copy">${T("Kopiera som text","Kopioi tekstinä")}</button>${s.tp?`<button class="btn" data-a="tp-sync" ${S.sync?"disabled":""}>${S.sync?T("Hämtar…","Haetaan…"):T("↻ Hämta matcher","↻ Hae ottelut")}</button>`:""}</div>`;
}
function viewTable(){
  const s=cur(),tb=s.tpTable,own=r=>r.id?r.id===s.tp.tid:r.name===s.tp.abbr;
  const cols=[["gp",T("M","O")],["w","V"],["t",T("O","T")],["l",T("F","H")],["gd",T("Mål","Maalit")],["pts","P"]];
  const tmpl="26px minmax(0,1fr) 26px 26px 24px 26px 66px 32px";
  const head=`<div class="row head"><div>#</div><div class="nm nmh">${T("Lag","Joukkue")}</div>${cols.map(([c,t])=>`<div class="${c==="pts"?"hlh":""}">${t}</div>`).join("")}</div>`;
  const lines=new Set(tb.lines||[]);
  const body=tb.rows.map(r=>`<div class="row${own(r)?" own":""}${lines.has(r.rank)?" line":""}"><div class="rk">${r.rank}</div><div class="nm"><span>${esc(r.name)}</span></div><div class="mu">${r.gp}</div><div>${r.w}</div><div>${r.t}</div><div>${r.l}</div><div class="mu nw">${r.gf}–${r.ga}</div><div class="hl">${r.pts}</div></div>`).join("");
  const card=`<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>${esc(s.serie||s.lag)}</h1><p>${T("Tabell","Sarjataulukko")} · ${esc(s.sasong||"")}${tb.official?"":`<br><b class="flt">${T("Uträknad från resultaten i tulospalvelu","Laskettu tulospalvelun tuloksista")}</b>`}</p></div>
    <div class="table" style="--cols:${tmpl}">${head}${body}</div>`;
  if(S.shot)return card+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  return viewSwitch()+listButtons()+card+`<p class="note">${tb.official?T("Tabellen kommer från tulospalvelu.","Taulukko tulee tulospalvelusta."):T("Tulospalvelu visar ingen tabell för den här serien. Den är uträknad från alla lags resultat: vinst ","Tulospalvelu ei näytä tämän sarjan taulukkoa. Se on laskettu kaikkien joukkueiden tuloksista: voitto ")+(s.tp.flags&&s.tp.flags.winPoints||2)+T(" p, oavgjort 1 p."," p, tasapeli 1 p.")}</p>`;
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
  const cols=[["gp",T("Mat","O")],["g",T("Mål","M")],["a",T("Ass","S")],["pts","P"],["u",T("Utv","RM")]];if(hasPM)cols.push(["pm","+/-"]);
  const tmpl="34px minmax(0,1fr) "+cols.map(c=>c[0]==="pts"||c[0]==="pm"?"36px":"32px").join(" ");
  const max=Math.max(1,...rows.map(r=>Math.max(0,r[kk]||0)));
  const head=`<div class="row head"><div>#</div><div class="nm nmh">${T("Spelare","Pelaaja")}</div>${cols.map(([c,t])=>`<div class="${c===kk?"hlh":""}">${t}</div>`).join("")}</div>`;
  const ownP=new Map(players.filter(p=>p.tpid).map(p=>[p.tpid,p.id]));
  const body=rows.length?rows.map(r=>`<div class="row tap${r.tid===s.tp.tid?" own":""}" ${ownP.has(r.id)?`data-a="p-open" data-id="${esc(ownP.get(r.id))}"`:`data-a="fp-open" data-id="${esc(r.id)}"`}><div class="rk ${r.rank<=3?"r"+r.rank:""}">${r.rank}</div><div class="nm"><span>${esc(r.n)} <small class="tm">${esc(r.t)}</small></span><div class="bar"><i style="width:${Math.round(Math.max(0,r[kk]||0)/max*100)}%"></i></div></div>${cols.map(([c])=>`<div class="${c===kk?"hl":(r[c]||c==="pm"?"":"mu")}${c==="gp"?" gpc":""}">${c==="pm"?fmtPM(r[c]||0):(r[c]||"-")}</div>`).join("")}</div>`).join("")
    :`<div class="empty">${T("Ingen statistik i den här listan.","Tässä listassa ei ole tilastoja.")}</div>`;
  const card=`<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>${esc(s.serie||s.lag)} · ${TITLES()[kk]}</h1><p>${T("Hela serien","Koko sarja")} · ${esc(s.sasong||"")}${S.sown||steam?`<br><b class="flt">${T("Bara","Vain")} ${esc(S.sown?s.tp.abbr||s.lag:(teams.find(t=>t[0]===steam)||[])[1])}</b>`:""}</p></div>
    <div class="totals">${(s.tpSeries||[]).length} ${T("spelare i serien","pelaajaa sarjassa")} · ${T("statistik från tulospalvelu","tilastot tulospalvelusta")}</div>
    <div class="table" style="--cols:${tmpl}">${head}${body}</div>`;
  if(S.shot)return card+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  const segs=[["pts",T("Poäng","Pisteet")],["g",T("Mål","Maalit")],["a",T("Assist","Syötöt")],["u",T("Utv","Jäähyt")]];if(hasPM)segs.push(["pm","+/-"]);
  const seg=`<div class="seg" style="grid-template-columns:repeat(${segs.length},1fr)">${segs.map(([v,t])=>`<button data-a="stat" data-v="${v}" aria-pressed="${kk===v}">${t}</button>`).join("")}</div>`;
  const sel=(id,opts,v)=>`<select class="in" id="${id}" style="width:auto;min-height:40px">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
  const ctrls=`<div class="ctrls"><label>${T("Visa","Näytä")} ${sel("topn",[["alla",T("Alla","Kaikki")],["5","Top 5"],["10","Top 10"],["15","Top 15"],["20","Top 20"]],S.top)}</label>
    ${teams.length>1&&!S.sown?`<label>${T("Lag","Joukkue")} ${sel("steam",[["",T("Alla","Kaikki")],...teams],steam)}</label>`:""}
    <label><input type="checkbox" id="sown" ${S.sown?"checked":""}> ${T("Bara vårt lag","Vain oma joukkue")}</label>
    <label><input type="checkbox" id="hide" ${S.hide?"checked":""}> ${T("Dölj nollor","Piilota nollat")}</label></div>`;
  return viewSwitch()+seg+ctrls+listButtons()+card+`<p class="note">${T("Statistiken för hela serien kommer direkt från tulospalvelu och gäller seriematcherna. Vårt lag är markerat. Tryck på en spelare för att se karriär och klipp och för att följa spelaren.","Koko sarjan tilastot tulevat suoraan tulospalvelusta ja koskevat sarjaotteluita. Oma joukkue on korostettu. Napauta pelaajaa nähdäksesi uran ja klipit ja seurataksesi pelaajaa.")}</p>`;
}
const selEl=(id,opts,v)=>`<select class="in" id="${id}" style="width:auto;min-height:40px">${opts.map(([o,t])=>`<option value="${o}" ${String(v)===o?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
function filterCtrls(){
  const types=typesIn(cur());
  const typeSel=types.length>1?`<label>${T("Matcher","Ottelut")} ${selEl("f-type",[["all",T("Alla","Kaikki")],...["serie","tr","cup"].filter(t=>types.includes(t)).map(t=>[t,MT()[t][1]])],ftype())}</label>`:"";
  const perSel=`<label>${T("Period","Jakso")} ${selEl("f-per",[["all",T("Hela säsongen","Koko kausi")],["5",T("Senaste 5","Viimeiset 5")],["10",T("Senaste 10","Viimeiset 10")]],S.fper)}</label>`;
  return `<div class="ctrls">${typeSel}${perSel}</div>`;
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
  const s=cur(),rows=goalieRows(),fl=filterLabel();
  const tot=rows.reduce((a,r)=>({sv:a.sv+r.sv,ga:a.ga+r.gga,sh:a.sh+r.gsh}),{sv:0,ga:0,sh:0});
  const cols=[["ggp",T("Mat","O")],["gw","V"],["min","Min"],["sv",T("Rädd","Torj")],["gga",T("Insl","PM")],["pct","%"]];
  /* Poäng som målvakt (mål + assist i matcherna i mål) bara om någon har sådana */
  const pts=rows.some(r=>r.gpts>0);if(pts)cols.splice(5,0,["gpts","P"]);
  const tmpl="26px 26px minmax(0,1fr) 28px 24px 38px 38px 32px "+(pts?"24px ":"")+"44px";
  const head=`<div class="row head"><div>#</div><div>Nr</div><div class="nm nmh">${T("Målvakt","Maalivahti")}</div>${cols.map(([c,t])=>`<div class="${c==="pct"?"hlh":""}">${t}</div>`).join("")}</div>`;
  const body=rows.length?rows.map(r=>`<div class="row tap" data-a="p-open" data-id="${esc(r.p.id)}"><div class="rk ${r.rank<=3&&r.pct>=0?"r"+r.rank:""}">${r.rank}</div><div class="mu">${esc(r.p.nr)}</div><div class="nm"><span>${esc(r.p.name)}</span></div><div class="gpc">${r.ggp||"-"}</div><div class="${r.gw?"":"mu"}">${r.gw||"-"}</div><div class="mu">${r.min||"-"}</div><div>${r.sv||"-"}</div><div>${r.gga||"-"}</div>${pts?`<div class="${r.gpts?"":"mu"}">${r.gpts||"-"}</div>`:""}<div class="hl">${fmtPct(r.pct)}</div></div>`).join("")
    :`<div class="empty">${T("Ingen målvaktsstatistik ännu. Den hämtas från matchprotokollen i tulospalvelu.","Ei vielä maalivahtitilastoja. Ne haetaan tulospalvelun otteluraporteista.")}</div>`;
  const card=`<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>${esc(s.lag)} · ${T("Målvakter","Maalivahdit")}</h1><p>${esc([s.serie,s.sasong].filter(Boolean).join(" · "))}${fl?`<br><b class="flt">${esc(fl)}</b>`:""}</p></div>
    <div class="totals">${T("Lag","Joukkue")}: ${tot.sv} ${T("räddningar","torjuntaa")} · ${tot.ga} ${T("insläppta","päästettyä")} · ${fmtPct(tot.sh?tot.sv/tot.sh:-1)} %</div>
    <div class="table" style="--cols:${tmpl}">${head}${body}</div>`;
  if(S.shot)return card+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  const ctrls=`${filterCtrls()}<div class="ctrls"><label><input type="checkbox" id="hide" ${S.hide?"checked":""}> ${T("Dölj målvakter utan matcher","Piilota maalivahdit ilman otteluita")}</label></div>${listButtons()}`;
  return viewSwitch()+levelInfo(s,true)+ctrls+card+`<p class="note">${T(`Mat = matcher i mål. V = vinster (målvakten i mål vid det avgörande målet). Min = minuter i mål. % = räddningar delat med skott på mål. Mål i tom kasse och avgörande straffslag räknas inte.${pts?" P = mål och assist som målvakt.":""} Statistiken kommer från matchprotokollen i tulospalvelu. I egna matcher kan du välja målvakt när du lägger in spelarna: då räknas matcher, insläppta och vinster, men inte räddningar.`,`O = ottelut maalissa. V = voitot (maalivahti maalissa ratkaisevan maalin aikana). Min = minuutit maalissa. % = torjunnat jaettuna maalia kohti laukauksilla. Tyhjiin maaleihin tehtyjä maaleja ja voittolaukauksia ei lasketa.${pts?" P = maalit ja syötöt maalivahtina.":""} Tilastot tulevat tulospalvelun otteluraporteista. Omissa otteluissa voit valita maalivahdin pelaajia lisätessäsi: silloin ottelut, päästetyt ja voitot lasketaan, mutta torjunnat eivät.`)}</p>`;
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
  const s=cur(),R=teamStats(fMatches()),fl=filterLabel(),res={w:T("V","V"),t:T("O","T"),l:T("F","H")};
  const kpi=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const opp=m=>esc(m.opp||"–");
  const cards=[];
  cards.push(`<div class="card"><div class="kpis">${kpi(R.gp,T("Matcher","Ottelut"))}${kpi(`${R.w}–${R.t}–${R.l}`,T("V–O–F","V–T–H"))}${kpi(`${R.gf}–${R.ga}`,T("Mål","Maalit"))}${kpi(pctTxt(R.w,R.gp),T("Vinster","Voitot"))}</div></div>`);
  if(R.form.length)cards.push(`<div class="card"><h2>${T("Form","Vire")} <span class="mu" style="font-size:14px;text-transform:none">${T("senaste","viimeiset")} ${R.form.length}</span></h2>
    <div class="form">${R.form.map(x=>`<div class="fm"><span class="res ${x.r==="w"?"W":x.r==="l"?"L":"T"}">${res[x.r]}</span><b>${x.f}–${x.a}</b><small>${opp(x.m)}</small></div>`).join("")}</div></div>`);
  const split=[["home",T("Hemma","Kotona")],["away",T("Borta","Vieraissa")]].filter(([k])=>R[k].gp);
  if(split.length)cards.push(`<div class="card"><h2>${T("Hemma och borta","Koti ja vieras")}</h2><table class="pt"><thead><tr><th></th><th>${T("M","O")}</th><th>V</th><th>${T("O","T")}</th><th>${T("F","H")}</th><th>${T("Mål","Maalit")}</th></tr></thead><tbody>
    ${split.map(([k,l])=>`<tr class="${k==="home"?"h":"a"}"><td>${l}</td><td>${R[k].gp}</td><td>${R[k].w}</td><td>${R[k].t}</td><td>${R[k].l}</td><td>${R[k].gf}–${R[k].ga}</td></tr>`).join("")}</tbody></table></div>`);
  if(R.per.length)cards.push(`<div class="card"><h2>${T("Mål per period","Maalit erittäin")}</h2><table class="pt"><thead><tr><th></th>${R.per.map((_,i)=>`<th>${i<3?i+1:T("FL","JA")}</th>`).join("")}</tr></thead><tbody>
    <tr class="own"><td>${T("Gjorda","Tehdyt")}</td>${R.per.map(x=>`<td>${x.f}</td>`).join("")}</tr><tr><td>${T("Insläppta","Päästetyt")}</td>${R.per.map(x=>`<td>${x.a}</td>`).join("")}</tr></tbody></table></div>`);
  if(R.spGames&&(R.ppo||R.pko))cards.push(`<div class="card"><h2>${T("Specialteams","Erikoistilanteet")}</h2>
    <div class="kpis two">${kpi(pctTxt(R.ppg,R.ppo),T("Powerplay","Ylivoima"))}${kpi(pctTxt(R.pko-R.ppga,R.pko),T("Boxplay","Alivoima"))}</div>
    <p class="note">${T(`Powerplay: ${R.ppg} mål på ${R.ppo} tillfällen. Boxplay: ${R.pko-R.ppga} av ${R.pko} utan insläppt mål.`,`Ylivoima: ${R.ppg} maalia ${R.ppo} tilanteesta. Alivoima: ${R.pko-R.ppga}/${R.pko} ilman päästettyä maalia.`)}${R.shg||R.shga?" "+T(`Mål i boxplay: ${R.shg} gjorda, ${R.shga} insläppta.`,`Alivoimamaalit: ${R.shg} tehtyä, ${R.shga} päästettyä.`):""}
    ${T("Tillfällena räknas fram ur utvisningarna i protokollen, så siffrorna är ungefärliga.","Tilanteet lasketaan pöytäkirjojen jäähyistä, joten luvut ovat suuntaa antavia.")}</p></div>`);
  if(R.shotGames||R.pimGames)cards.push(`<div class="card"><h2>${T("Per match","Per ottelu")}</h2><table class="pt"><thead><tr><th></th><th>${esc(s.tp&&s.tp.abbr||s.lag)}</th><th>${T("Motst.","Vast.")}</th></tr></thead><tbody>
    ${R.shotGames?`<tr><td>${T("Skott på mål","Laukaukset maalia kohti")}</td><td>${avg(R.shots,R.shotGames)}</td><td>${avg(R.shotsA,R.shotGames)}</td></tr><tr><td>${T("Räddnings%","Torjunta-%")}</td><td>${pctTxt(R.shotsA-R.ga*R.shotGames/Math.max(1,R.gp),R.shotsA)}</td><td>${pctTxt(R.shots-R.gf*R.shotGames/Math.max(1,R.gp),R.shots)}</td></tr>`:""}
    ${R.pimGames?`<tr><td>${T("Utvisningsminuter","Jäähyminuutit")}</td><td>${avg(R.pim,R.pimGames)}</td><td>${avg(R.pimA,R.pimGames)}</td></tr>`:""}</tbody></table></div>`);
  if(R.best&&R.gp>1)cards.push(`<div class="card"><p style="margin:0">${T("Största vinst","Suurin voitto")}: ${R.best.d>0?`<b>${R.best.f}–${R.best.a}</b> ${T("mot","vastaan")} ${opp(R.best.m)}`:"–"}<br>${T("Största förlust","Suurin tappio")}: ${R.worst.d<0?`<b>${R.worst.f}–${R.worst.a}</b> ${T("mot","vastaan")} ${opp(R.worst.m)}`:"–"}</p></div>`);
  const head=`<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>${esc(s.lag)} · ${T("Laget","Joukkue")}</h1><p>${esc([s.serie,s.sasong].filter(Boolean).join(" · "))}${fl?`<br><b class="flt">${esc(fl)}</b>`:""}</p></div>`;
  const body=`<div class="teamwrap">${head}<div class="teambody">${cards.join("")||`<div class="card empty">${T("Inga spelade matcher i filtret.","Ei pelattuja otteluita suodattimessa.")}</div>`}</div></div>`;
  if(S.shot)return body+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  return viewSwitch()+filterCtrls()+listButtons()+body;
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
  const back=`<button class="link" data-a="p-back">← ${T("Tillbaka","Takaisin")}</button>`;
  const role=dual?T("Utespelare och målvakt","Kenttäpelaaja ja maalivahti"):gkR&&!sk?T("Målvakt","Maalivahti"):T("Utespelare","Kenttäpelaaja");
  const head=`<div class="banner" ${S.shot?'data-a="unshot"':''}><h1>#${esc(p.nr)} ${esc(p.name)}</h1><p>${esc([s.lag,role,s.sasong].filter(Boolean).join(" · "))}${fl?`<br><b class="flt">${esc(fl)}</b>`:""}</p></div>`;
  const cards=[],h2=(t,n)=>dual?`<h2>${t} <span class="mu" style="font-size:14px;text-transform:none">${n} ${n===1?T("match","ottelu"):T("matcher","ottelua")}</span></h2>`:"";
  if(dual)cards.push(`<div class="card"><div class="kpis">${kpi(tot.tgp,T("Matcher","Ottelut"))}${kpi(tot.gp,T("Utespelare","Kenttäp."))}${kpi(tot.gdr,T("Målvakt","Maalivahti"))}${kpi(tot.pts+tot.gpts,T("Poäng","Pisteet"))}</div>
    <p class="note">${T("Spelaren har varit både utespelare och målvakt. Statistiken delas upp efter rollen i varje match (laguppställningen i protokollet).","Pelaaja on pelannut sekä kenttäpelaajana että maalivahtina. Tilastot jaetaan kunkin ottelun roolin mukaan (pöytäkirjan kokoonpano).")}</p></div>`);
  if(sk){
    const st=streaks(skG),ppPts=computeStats(fMatches(),"pp").find(x=>x.p.id===p.id),ppTot=ppPts?ppPts.pts:0;
    const rank=!dual&&s.tpSeries&&s.tpSeries.length&&p.tpid?seriesRankOf(p.tpid,"pts"):null;
    cards.push(`<div class="card">${h2(T("Som utespelare","Kenttäpelaajana"),tot.gp)}<div class="kpis">${kpi(tot.gp,T("Matcher","Ottelut"))}${kpi(tot.g,T("Mål","Maalit"))}${kpi(tot.a,T("Assist","Syötöt"))}${kpi(tot.pts,T("Poäng","Pisteet"))}</div>
      <p class="note">${avg(tot.pts,tot.gp)} ${T("poäng per match","pistettä per ottelu")} · ${tot.u} ${T("utv.min","jäähymin")}${s.pm?" · +/- "+fmtPM(tot.pm):""}${ppTot?` · ${ppTot} ${T("poäng i powerplay","ylivoimapistettä")}`:""}${rank?` · ${T("poäng i serien","pisteissä sarjassa")}: ${rank.rank}/${rank.of}`:""}</p></div>`);
    if(skG.length)cards.push(`<div class="card"><h2>${T("Poäng under säsongen","Pisteet kauden aikana")}${dual?` <span class="mu" style="font-size:14px;text-transform:none">${T("som utespelare","kenttäpelaajana")}</span>`:""}</h2>${pointsChart(skG)}
      <p class="note">${T("Poängsvit nu","Pisteputki nyt")}: <b>${st.cur}</b> ${st.cur===1?T("match","ottelu"):T("matcher","ottelua")} · ${T("längsta","pisin")}: <b>${st.best}</b>${st.top&&st.top.pts?` · ${T("bästa match","paras ottelu")}: <b>${st.top.g}+${st.top.a}</b> ${T("mot","vastaan")} ${esc(st.top.m.opp||"–")}`:""}</p></div>`);
  }
  if(gkR){
    const extra=[tot.gpts?`${tot.gg}+${tot.gas} ${T("poäng","pistettä")}`:"",tot.gu?`${tot.gu} ${T("utv.min","jäähymin")}`:"",tot.gdr>tot.ggp?`${tot.gdr-tot.ggp} ${T("som reserv","varalla")}`:""].filter(Boolean);
    cards.push(`<div class="card">${h2(T("Som målvakt","Maalivahtina"),tot.gdr||tot.ggp)}<div class="kpis">${kpi(tot.ggp,T("I mål","Maalissa"))}${kpi(tot.gw,T("Vinster","Voitot"))}${kpi(fmtPct(tot.pct),T("Rädd%","Torj%"))}${kpi(Math.round(tot.gsec/60),T("Minuter","Minuutit"))}</div>
      <p class="note">${tot.sv} ${T("räddningar","torjuntaa")} · ${tot.gga} ${T("insläppta","päästettyä")} · ${avg(tot.gga,tot.ggp)} ${T("insläppta per match","päästettyä per ottelu")}${extra.length?" · "+extra.join(" · "):""}</p></div>`);
  }
  const res=x=>x.sc?(x.sc[0]>x.sc[1]?"W":x.sc[0]<x.sc[1]?"L":"T"):"";
  const tr=(x,cells,sub)=>`<tr class="tap" data-a="pm-open" data-id="${esc(x.m.id)}"><td><span style="text-transform:capitalize">${esc(fmtDate(x.m.date,true))}</span><br><small class="mu">${esc(x.m.opp||"–")}${sub?" · "+sub:""}</small></td><td>${x.sc?`<span class="res ${res(x)} rs2">${x.sc[0]}–${x.sc[1]}</span>`:"–"}</td>${cells.map((v,i)=>`<td class="${i===2?"b":""}">${v}</td>`).join("")}</tr>`;
  const skRow=x=>tr(x,[x.g||"-",x.a||"-",x.pts||"-",x.u||"-"]);
  /* Målvakt: räddningar och minuter finns bara med protokoll. Uppställd men inte i mål = reserv. */
  const gkRow=x=>{const q=x.gk;if(!q)return tr(x,["-","-","-","-"],T("reserv","varalla"));
    const known=q.sv!=null&&q.sec!=null;return tr(x,[known?q.sv:"-",q.ga!=null?q.ga:"-",known?fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1):"-",known?Math.round((q.sec||0)/60):"-"],x.pts||x.u?[x.pts?x.g+"+"+x.a+" p":"",x.u?x.u+" min":""].filter(Boolean).join(", "):"")};
  const thSk=[T("Mål","M"),T("Ass","S"),"P",T("Utv","RM")],thGk=[T("Rädd","Torj"),T("Insl","PM"),"%","Min"];
  const table=(title,list,row,th)=>`<div class="card"><h2>${title}</h2><table class="pt pg"><thead><tr><th>${T("Match","Ottelu")}</th><th>${T("Res","Tulos")}</th>${th.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${list.slice().reverse().map(row).join("")}</tbody></table>
    ${S.shot?"":`<p class="note">${T("Tryck på en match för att se matchrapporten.","Napauta ottelua nähdäksesi otteluraportin.")}</p>`}</div>`;
  if(!games.length)cards.push(`<div class="card empty">${T("Inga matcher i filtret.","Ei otteluita suodattimessa.")}</div>`);
  else if(dual){
    if(skG.length)cards.push(table(T("Matcher som utespelare","Ottelut kenttäpelaajana"),skG,skRow,thSk));
    if(gkG.length)cards.push(table(T("Matcher som målvakt","Ottelut maalivahtina"),gkG,gkRow,thGk));
  }else cards.push(gkR&&!sk?table(T("Match för match","Ottelu ottelulta"),games,x=>x.gkr?gkRow(x):skRow(x),thGk):table(T("Match för match","Ottelu ottelulta"),games,skRow,thSk));
  if(!S.shot)cards.push(scoutSection(p));
  const body=`<div class="teamwrap">${head}<div class="teambody">${cards.join("")}</div></div>`;
  if(S.shot)return body+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  return back+filterCtrls()+(S.tab==="lista"?`<div class="ctrls"><button class="btn primary" data-a="shot">${T("Skärmbildsläge","Kuvakaappaustila")}</button></div>`:"")+body;
}
function viewLista(){
  const s=cur();if(!s)return emptyState();
  if(view()==="tabell")return viewTable();
  if(view()==="serie")return viewSeries();
  if(view()==="mv")return viewGoalies();
  if(view()==="team")return viewTeam();
  const k=statKey(),rows=leaderboard(),sit=fsit();
  const showRank=!sit&&s.tpSeries&&s.tpSeries.length&&S.fper==="all"&&ftype()!=="tr"&&ftype()!=="cup"&&SKEY[k];
  const cols=[["gp",T("Mat","O")],["g",T("Mål","M")],["a",T("Ass","S")],["pts","P"]];if(!sit){cols.push(["u",T("Utv","RM")]);if(s.pm)cols.push(["pm","+/-"])}
  const tmpl="28px 28px minmax(0,1fr) "+cols.map(c=>c[0]==="pts"||c[0]==="pm"?"36px":"32px").join(" ");
  const max=Math.max(1,...rows.map(r=>Math.max(0,r[k])));
  const fmt=(c,v)=>c==="pm"?fmtPM(v):(v||"-");
  const head=`<div class="row head"><div>#</div><div>Nr</div><div class="nm nmh">${T("Spelare","Pelaaja")}</div>${cols.map(([c,t])=>`<div class="${c===k?"hlh":""}">${t}</div>`).join("")}</div>`;
  const empty=s.matches.length?(fMatches().length?T("Ingen statistik i den här listan ännu.","Tässä listassa ei ole vielä tilastoja."):T("Inga matcher matchar filtret.","Suodatinta vastaavia otteluita ei ole.")):s.tp?T("Inga matcher ännu. Tryck på ↻ Hämta matcher.","Ei otteluita vielä. Paina ↻ Hae ottelut."):players.length?T("Inga matcher ännu. Lägg till en under Matcher.","Ei otteluita vielä. Lisää ottelu kohdassa Ottelut."):T("Inga spelare ännu. Lägg till dem under Spelare.","Ei pelaajia vielä. Lisää ne kohdassa Pelaajat.");
  const rk=r=>{if(!showRank)return "";const x=seriesRankOf(r.p.tpid,k);return x?`<small class="srk">${esc(rankText(x))}</small>`:""};
  const body=rows.length?rows.map(r=>`<div class="row tap" data-a="p-open" data-id="${esc(r.p.id)}"><div class="rk ${r.rank<=3?"r"+r.rank:""}">${r.rank}</div><div class="mu">${esc(r.p.nr)}</div><div class="nm"><span>${esc(r.p.name)}</span>${rk(r)}<div class="bar"><i style="width:${Math.round(Math.max(0,r[k])/max*100)}%"></i></div></div>${cols.map(([c])=>`<div class="${c===k?"hl":(r[c]||c==="pm"?"":"mu")}${c==="gp"?" gpc":""}">${fmt(c,r[c])}</div>`).join("")}</div>`).join("")
    :`<div class="empty">${empty}</div>`;
  const card=`${banner()}<div class="table" style="--cols:${tmpl}">${head}${body}</div>`;
  if(S.shot)return card+`<div class="hint"><span>${T("Tryck på rubriken för att avsluta","Lopeta napauttamalla otsikkoa")}</span></div>`;
  const segs=[["pts",T("Poäng","Pisteet")],["g",T("Mål","Maalit")],["a",T("Assist","Syötöt")]];if(!sit){segs.push(["u",T("Utv","Jäähyt")]);if(s.pm)segs.push(["pm","+/-"])}
  const seg=`<div class="seg" style="grid-template-columns:repeat(${segs.length},1fr)">${segs.map(([v,t])=>`<button data-a="stat" data-v="${v}" aria-pressed="${k===v}">${t}</button>`).join("")}</div>`;
  const sitSeg=hasSit(s)?`<div class="seg sitseg" style="grid-template-columns:repeat(3,1fr)">${[["",T("Alla lägen","Kaikki tilanteet")],["pp",SITS().pp],["sh",SITS().sh]].map(([v,t])=>`<button data-a="fsit" data-v="${v}" aria-pressed="${(sit||"")===v}">${t}</button>`).join("")}</div>`:"";
  const sel=selEl;
  const ctrls=`${filterCtrls()}
  <div class="ctrls"><label>${T("Visa","Näytä")} ${sel("topn",[["alla",T("Alla","Kaikki")],["5","Top 5"],["10","Top 10"],["15","Top 15"],["20","Top 20"]],S.top)}</label>
  <label><input type="checkbox" id="hide" ${S.hide?"checked":""}> ${k==="pm"?T("Dölj spelare utan matcher","Piilota pelaajat ilman otteluita"):T("Dölj nollor","Piilota nollat")}</label></div>
  ${listButtons()}`;
  return viewSwitch()+levelInfo(s,true)+seg+sitSeg+ctrls+card+(sit?`<p class="note">${sit==="pp"?T("Bara mål och assist i powerplay (eget lag med fler spelare på isen).","Vain ylivoimalla syntyneet maalit ja syötöt."):T("Bara mål och assist i boxplay (eget lag med färre spelare på isen).","Vain alivoimalla syntyneet maalit ja syötöt.")} ${T("Läget kommer från tulospalvelus protokoll. I egna matcher anges det när målet läggs in.","Tilanne tulee tulospalvelun pöytäkirjasta. Omissa otteluissa se valitaan maalia kirjattaessa.")}</p>`:"")+(showRank?`<p class="note">${T("Placeringen i serien kommer från tulospalvelus serielista och gäller seriematcherna.","Sijoitus sarjassa tulee tulospalvelun sarjatilastosta ja koskee sarjaotteluita.")}</p>`:"")+`<p class="note">${T("Mat = spelade matcher. Skärmbildsläget döljer menyer, filterval och knappar. Aktiva filter syns i rubriken.","O = pelatut ottelut. Kuvakaappaustila piilottaa valikot, suodattimet ja painikkeet. Käytössä olevat suodattimet näkyvät otsikossa.")}</p>`;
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
      <p style="margin:0 0 6px"><b style="text-transform:capitalize">${esc(fmtDate(normDate(g.GameDate),true))}</b>: ${T("tulospalvelu har en match mot","tulospalvelussa on ottelu vastaan")} <b>${esc(opp)}</b>${tpRes}.</p>
      <p class="note" style="margin:0 0 10px">${T("Du har redan en egen match samma dag","Sinulla on jo oma ottelu samana päivänä")} (${mine}).</p>
      <div class="rowbtns">${c.nores||c.res?btn("link",T("Samma match, koppla ihop","Sama ottelu, yhdistä"),1)+btn("both",T("Olika matcher","Eri ottelut"))
        :btn("tp",T("Använd tulospalvelus","Käytä tulospalvelun"),1)+btn("mine",T("Behåll min","Pidä oma"))+btn("both",T("Olika matcher","Eri ottelut"))}</div>
      <p class="note" style="margin:0">${c.nores||c.res?T("Koppla ihop: din match behåller resultat och spelare och knyts till matchen i schemat.","Yhdistä: ottelusi säilyttää tuloksen ja pelaajat ja liitetään otteluohjelman otteluun.")
        :T("Använd tulospalvelus: din egen match tas bort. Behåll min: matchen från tulospalvelu hämtas inte.","Käytä tulospalvelun: oma ottelusi poistetaan. Pidä oma: tulospalvelun ottelua ei haeta.")}</p></div>`;
  }).join("");
}
function viewMatches(){
  const s=cur();if(!s)return emptyState();
  if(S.mform)return viewMatchForm();
  const m=S.mid&&matchOf(S.mid);if(m)return viewMatch(m);
  if(S.link)return linkCard();
  const list=sortedMatches().map(m=>{
    const src=m.gid?(m.nores?T("schema, eget resultat","otteluohjelma, oma tulos"):m.nostats?T("resultat utan protokoll","tulos ilman pöytäkirjaa"):"tulospalvelu"):MT()[mtype(m)][0].toLowerCase();
    return `<button class="mcard" data-a="m-open" data-id="${esc(m.id)}"><div><div class="d">${esc(fmtDate(m.date,true))}</div><small>${m.opp?T("Mot ","Vastaan ")+esc(m.opp):T("Motståndare ej angiven","Vastustajaa ei annettu")} · ${m.players.length} ${T("spelare","pelaajaa")} · ${src}</small></div><div class="score">${fmtScore(score(m))}</div></button>`}).join("");
  const manual=s.tp?`<p style="margin:0 0 12px"><button class="btn" style="width:100%" data-a="m-new">${T("+ Träningsmatch eller turnering","+ Harjoitusottelu tai turnaus")}</button></p>`
    :`<p style="margin:0 0 12px"><button class="btn primary big" data-a="m-new">${T("+ Ny match","+ Uusi ottelu")}</button></p>`;
  const pmNote=s.pm?(s.tp?T("I serier som för +/- hämtas det automatiskt. Annars trycker du på På isen vid ett mål för att fylla i det själv.","Sarjoissa, joissa +/- tilastoidaan, se haetaan automaattisesti. Muuten paina maalin kohdalla Jäällä ja täytä itse."):T("När du lägger in ett mål eller insläppt mål väljer du också vilka som var på isen.","Kun lisäät maalin tai päästetyn maalin, valitset myös ketkä olivat jäällä."))
    :T("Slå på för att visa +/-. Finns det i tulospalvelu hämtas det automatiskt, annars kan ni fylla i det själva.","Ota käyttöön näyttääksesi +/-. Jos se löytyy tulospalvelusta, se haetaan automaattisesti, muuten voitte täyttää sen itse.");
  return `${conflictCards()}${tpCard()}${players.length||s.tp?manual:`<div class="card empty">${T("Lägg först till spelare under Spelare.","Lisää ensin pelaajat kohdassa Pelaajat.")}</div>`}
  <div class="card"><label class="switch"><input type="checkbox" id="pm-toggle" ${s.pm?"checked":""}> ${T("Visa och registrera +/-","Näytä ja kirjaa +/-")}</label>
  <p class="note" style="margin:6px 0 0">${pmNote}</p></div>
  ${list||`<div class="card empty">${T("Inga matcher ännu.","Ei otteluita vielä.")} ${s.tp?T("Tryck på Hämta matcher.","Paina Hae ottelut."):T("Tryck på Ny match.","Paina Uusi ottelu.")}</div>`}`;
}
function viewMatchForm(){
  const f=S.mform,s=cur(),m=f.id?matchOf(f.id):null,fromTp=!!(m&&m.gid);
  const opps=uniq(s.matches.map(x=>x.opp));
  const last=sortedMatches().find(x=>x.id!==f.id&&x.players.length);
  const pick=players.filter(p=>!p.hide||f.sel.includes(p.id));
  return `<button class="link" data-a="mf-cancel">← ${T("Avbryt","Peruuta")}</button>
  <div class="card"><h2>${f.id?T("Ändra match","Muokkaa ottelua"):T("Ny match","Uusi ottelu")}</h2>
    ${fromTp?`<p style="margin:0 0 10px"><b style="text-transform:capitalize">${esc(fmtDate(f.date))}</b><br>${T("Mot","Vastaan")} ${esc(f.opp)}</p><p class="note" style="margin:0 0 10px">${T("Datum och motståndare kommer från tulospalvelu.","Päivämäärä ja vastustaja tulevat tulospalvelusta.")}</p>`
    :`<div class="fields">
      <label>${T("Datum","Päivämäärä")}<input class="in" type="date" id="mf-date" value="${esc(f.date)}"></label>
      <label>${T("Motståndare","Vastustaja")}<input class="in" type="text" id="mf-opp" list="opps" value="${esc(f.opp)}" placeholder="${T("Valfritt","Valinnainen")}" autocomplete="off"></label>
      <label class="wide">${T("Typ","Tyyppi")}<select class="in" id="mf-type">${["tr","cup"].map(t=>`<option value="${t}" ${f.type===t?"selected":""}>${MT()[t][0]}</option>`).join("")}</select></label></div>
    <datalist id="opps">${opps.map(o=>`<option value="${esc(o)}">`).join("")}</datalist>`}
    <h3 class="sec">${T("Slutresultat","Lopputulos")}</h3>
    ${m&&Array.isArray(m.ores)?`<p style="margin:0"><b>${m.ores[0]}–${m.ores[1]}</b></p><p class="note" style="margin:4px 0 0">${T("Det officiella resultatet kommer från tulospalvelu.","Virallinen tulos tulee tulospalvelusta.")}</p></div>`:`
    <p class="note" style="margin:0 0 8px">${T("Fyll i om ni inte lägger in målen ett och ett. Läggs mål in räknas resultatet från dem.","Täytä, jos ette kirjaa maaleja yksitellen. Jos maalit kirjataan, tulos lasketaan niistä.")}</p>
    <div class="fields"><label>${T("Egna mål","Omat maalit")}<input class="in" id="mf-rf" type="number" inputmode="numeric" min="0" max="99" value="${esc(f.rf)}"></label>
    <label>${T("Insläppta","Päästetyt")}<input class="in" id="mf-ra" type="number" inputmode="numeric" min="0" max="99" value="${esc(f.ra)}"></label></div></div>`}
  <div class="card"><div class="cardhead"><h2>${T("Spelare i matchen","Ottelun pelaajat")}</h2><span class="count">${f.sel.length} ${T("valda","valittu")}</span></div>
    <p class="note" style="margin:0 0 10px">${T("Tryck på alla som spelade.","Napauta kaikkia, jotka pelasivat.")}</p>
    <div class="rowbtns"><button class="btn small" data-a="mf-all">${T("Välj alla","Valitse kaikki")}</button><button class="btn small" data-a="mf-none">${T("Rensa","Tyhjennä")}</button>${last?`<button class="btn small" data-a="mf-last" data-id="${esc(last.id)}">${T("Samma som förra matchen","Sama kuin edellisessä")}</button>`:""}</div>
    <div class="grid">${pick.map(p=>chip(p,{sel:f.sel.includes(p.id),act:"mf-tog"})).join("")}</div></div>
  ${f.sel.length?`<div class="card"><div class="cardhead"><h2>${T("Målvakt i matchen","Maalivahti ottelussa")}</h2><span class="count">${f.gk.filter(id=>f.sel.includes(id)).length} ${T("valda","valittu")}</span></div>
    <p class="note" style="margin:0 0 10px">${T("Tryck på den eller de som stod i mål. Matchen räknas då i målvaktsstatistiken för dem, och deras mål och assist räknas som målvakt. Med en målvakt räknas också insläppta mål och vinst från resultatet.","Napauta pelaajaa, joka pelasi maalissa. Ottelu lasketaan silloin hänen maalivahtitilastoihinsa, ja hänen maalinsa ja syöttönsä lasketaan maalivahtina. Kun maalivahteja on yksi, myös päästetyt maalit ja voitto lasketaan tuloksesta.")}</p>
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
function matchHeader(m){
  const s=cur(),sh=m.sheet,sc=score(m),home=sh?sh.home:true;
  const hn=sh?sh.h:s.lag,an=sh?sh.a:(m.opp||"–");
  const hs=sc?(home?sc[0]:sc[1]):null,as=sc?(home?sc[1]:sc[0]):null;
  const ft=sh&&sh.ft,status=!sc?T("Inget resultat","Ei tulosta"):ft===2?T("Efter förlängning","Jatkoajalla"):ft===3?T("Efter straffläggning","Voittolaukauksin"):T("Slut","Päättynyt");
  const per=sh&&sh.ps&&sh.ps.n?sh.ps.g.slice(0,sh.ps.n).map(x=>String(x).replace("-","–")).join(", "):"";
  const info=[sh&&sh.time,sh&&sh.rink,sh&&sh.spec?sh.spec+" "+T("åskådare","katsojaa"):""].filter(Boolean).join(" · ");
  const ourTag=`<small class="our">${T("Vårt lag","Oma joukkue")}</small>`;
  return `<div class="card mhead"><div class="mdate">${esc(fmtDate(m.date))} · ${esc(MT()[mtype(m)][0])}</div>
    <div class="mrow"><div class="tn th">${esc(hn)}${home?ourTag:""}</div><div class="msc">${hs==null?"–":hs}<span>–</span>${as==null?"–":as}</div><div class="tn ta">${esc(an)}${home?"":ourTag}</div></div>
    <div class="mlegend"><span class="dot dh"></span>${T("Hemma","Koti")} <span class="dot da"></span>${T("Borta","Vieras")}</div>
    <div class="mstat">${esc(status)}${per?` <span class="mu">(${esc(per)})</span>`:""}</div>${info?`<div class="minfo">${esc(info)}</div>`:""}</div>`;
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
    if(e.p!==lastP){out+=`<h3 class="sec tlh">${perName(e.p)}</h3>`;lastP=e.p}
    const team=e.s==="h"?sh.h:sh.a,mine=e.s===own;
    let tag,main,sub="",sc="",btn="";
    if(e.k==="g"){
      if(e.miss){tag=`<span class="tag ga">${T("STRAFFSLAG","RL")}</span>`;main=who(e.nr,e.n);sub=T("Ej mål","Ei maalia")}
      else{
        tag=`<span class="tag goal">${T("MÅL","MAALI")}</span>`;main=who(e.nr,e.n);
        const as=[e.a1,e.a2].filter(Boolean).map(a=>who(a[0],a[1])).join(", ");
        sub=[as?T("Assist: ","Syötöt: ")+as:"",gtText(e.gt)].filter(Boolean).join(" · ");
        sc=`${e.sc[0]}–${e.sc[1]}`;
        const x=e.key&&byKey.get(e.key);
        if(x&&x.ice.length)sub+=(sub?"<br>":"")+T("På isen: ","Jäällä: ")+esc(nrs(x.ice))+(x.pp?" ("+T("räknas inte i +/-","ei lasketa +/-:aan")+")":"");
        if(x&&s.pm&&!x.so)btn=`<button class="btn small" data-a="ev-ice-edit" data-t="${mine?"g":"ga"}" data-id="${esc(x.id)}">${T("På isen","Jäällä")}</button>`;
      }
    }else if(e.k==="u"){
      tag=`<span class="tag u">${e.min} min</span>`;main=e.nr?who(e.nr,e.n):T("Lagstraff","Joukkuerangaistus");
      sub=esc(LANG==="fi"?(e.r.fi||e.r.en):(e.r.en||e.r.fi));
    }else{
      tag=`<span class="tag gk">${T("MÅLVAKT","MV")}</span>`;
      main=e.x==="change"?T("Målvaktsbyte","Maalivahdin vaihto"):e.x==="out"?T("Målvakten ut","Maalivahti pois"):T("Målvakten tillbaka","Maalivahti takaisin");
      sub=e.x==="change"?`${who(e.nr,e.n)} ${T("in för","tilalle")} #${e.pnr}`:e.x==="out"?T("Extra utespelare","Lisähyökkääjä"):who(e.nr,e.n);
    }
    const v=ltvSec(m,e),play=v!=null?`<a class="ltv" href="${esc(ltvUrl(m,v))}" target="_blank" rel="noopener" title="${T("Se på Leijonat TV","Katso Leijonat TV:ssä")}" aria-label="${T("Se på Leijonat TV","Katso Leijonat TV:ssä")}">▶</a>`:"";
    out+=`<div class="tl ${e.s}${mine?" own":""}"><div class="tt">${mmss(e.t)}</div><div class="tb"><div class="tlab"><span class="tm2">${esc(team)}</span>${tag}</div><b>${main}</b>${sub?`<small>${sub}</small>`:""}</div><div class="tr">${sc?`<span class="tsc">${sc}</span>`:""}${play}${btn}</div></div>`;
  });
  return out||`<div class="card empty">${T("Inga händelser i protokollet.","Pöytäkirjassa ei ole tapahtumia.")}</div>`;
}
function sheetStats(m){
  const sh=m.sheet,ps=sh.ps||{};
  let html="";
  const tr=sd=>` class="${sd}${(sd==="h")===sh.home?" own":""}"`;
  if(ps.g&&ps.g.length>1){
    const n=Math.min(ps.n||ps.g.length-1,ps.g.length-1),idx=[...Array(n).keys(),ps.g.length-1];
    const cols=idx.map((i,k)=>k===idx.length-1?"Tot":i<3?String(i+1):i===3?T("FL","JA"):T("SL","VL"));
    const G=i=>pair(ps.g[i]),SV=i=>pair((ps.sv||[])[i]);
    const shots=i=>{const g=G(i),v=SV(i);return g&&v?[v[1]+g[0],v[0]+g[1]]:null};
    const row=(label,ok,f)=>ok?`<tr class="ps"><td colspan="${cols.length+1}">${label}</td></tr>`+["h","a"].map((sd,j)=>`<tr${tr(sd)}><td>${esc(sd==="h"?sh.h:sh.a)}</td>${idx.map(i=>{const v=f(i);return `<td>${v?v[j]:"–"}</td>`}).join("")}</tr>`).join(""):"";
    html+=`<div class="card"><h2>${T("Perioder","Erät")}</h2><table class="pt"><thead><tr><th></th>${cols.map(c=>`<th>${c}</th>`).join("")}</tr></thead><tbody>
      ${row(T("Mål","Maalit"),1,G)}${row(T("Skott på mål","Laukaukset maalia kohti"),(ps.sv||[]).length,shots)}${row(T("Räddningar","Torjunnat"),(ps.sv||[]).length,SV)}${row(T("Utvisningsminuter","Jäähyminuutit"),(ps.pim||[]).length,i=>pair(ps.pim[i]))}${row(T("Mål i powerplay","Ylivoimamaalit"),(ps.pp||[]).length,i=>pair(ps.pp[i]))}</tbody></table></div>`;
  }
  if(sh.gk&&sh.gk.length)html+=`<div class="card"><h2>${T("Målvakter","Maalivahdit")}</h2><table class="pt"><thead><tr><th></th><th>${T("Rädd","Torj")}</th><th>${T("Insl","PM")}</th><th>%</th><th>Min</th></tr></thead><tbody>${sh.gk.map(q=>`<tr${tr(q.s)}><td>${esc(q.s==="h"?sh.h:sh.a)} #${q.nr} ${esc(q.n)}${q.w?` <b class="win">${T("vinst","voitto")}</b>`:""}</td><td>${q.sv}</td><td>${q.ga}</td><td>${fmtPct(q.sv+q.ga?q.sv/(q.sv+q.ga):-1)}</td><td>${Math.round((q.sec||0)/60)}</td></tr>`).join("")}</tbody></table>
    <p class="note">${T("Mål i tom kasse och avgörande straffslag räknas inte på målvakten.","Tyhjiin maaleihin tehtyjä maaleja ja voittolaukauksia ei lasketa maalivahdille.")}</p></div>`;
  if(sh.refs&&sh.refs.length)html+=`<div class="card"><h2>${T("Domare","Tuomarit")}</h2><p style="margin:0">${sh.refs.map(r=>esc(r[1])+` <span class="mu">(${esc(refRole(r[0]))})</span>`).join("<br>")}</p></div>`;
  return html||`<div class="card empty">${T("Ingen statistik i protokollet.","Pöytäkirjassa ei ole tilastoja.")}</div>`;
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
  const gid=m.gid||m.xgid,link=gid&&s.tp?`<a href="${TP_SITE}game?season=${esc(s.tp.season)}&gameid=${esc(gid)}&lang=fi" target="_blank" rel="noopener">${T("Öppna i tulospalvelu ↗","Avaa tulospalvelussa ↗")}</a>`:"";
  const fp=S.mfrom&&S.mfrom.pid&&pById(S.mfrom.pid);
  const back=`<button class="link" data-a="m-back">← ${fp?esc(fp.name):T("Alla matcher","Kaikki ottelut")}</button>`;
  const foot=lk?`<button class="btn" data-a="m-detach">${S.confirm==="d:"+m.id?T("Säker? Matchen blir manuell och uppdateras inte mer","Varma? Ottelusta tulee käsin muokattava, eikä se enää päivity"):T("Koppla loss matchen","Irrota ottelu")}</button>`:"";
  const del=m.gid?`<button class="btn danger" data-a="m-del">${S.confirm==="m:"+m.id?T("Säker? Den hämtas inte igen","Varma? Sitä ei haeta uudelleen"):T("Ta bort och hämta aldrig igen","Poista, älä hae uudelleen")}</button>`
    :`<button class="btn danger" data-a="m-del">${S.confirm==="m:"+m.id?T("Säker? Allt i matchen tas bort","Varma? Kaikki ottelun tiedot poistetaan"):T("Ta bort matchen","Poista ottelu")}</button>`;
  const footer=`<p style="margin:20px 0 0;display:grid;gap:8px">${foot}${del}</p>`;
  if(full){
    const tab=["ev","st","lu"].includes(S.mtab)?S.mtab:"ev";
    const tabs=`<div class="seg mtabs" style="grid-template-columns:repeat(3,1fr)">${[["ev",T("Händelser","Tapahtumat")],["st",T("Statistik","Tilastot")],["lu",T("Laget","Joukkue")]].map(([k,t])=>`<button data-a="mtab" data-v="${k}" aria-pressed="${tab===k}">${t}</button>`).join("")}</div>`;
    ltvCheck(m);
    const body=tab==="ev"?evFilters(m)+sheetTimeline(m):tab==="st"?sheetStats(m):sheetLineup(m);
    const tv=m.ltv&&m.ltv.id,clips=tv&&tab==="ev"&&(m.sheet.ev||[]).some(e=>ltvSec(m,e)!=null);
    const tvNote=clips?`<p class="note">${T("▶ öppnar Leijonat TV en stund före händelsen, oftast 30–90 sekunder före, så att den inte missas (händelserna registreras med olika fördröjning). Videon kräver inloggning och prenumeration på Leijonat TV.","▶ avaa Leijonat TV:n hetkeä ennen tapahtumaa, yleensä 30–90 sekuntia ennen, jotta se ei jää näkemättä (tapahtumat kirjataan vaihtelevalla viiveellä). Video vaatii kirjautumisen ja tilauksen Leijonat TV:hen.")}</p>`:"";
    const tvLink=tv?` <a href="${esc(ltvUrl(m))}" target="_blank" rel="noopener">${T("Se på Leijonat TV ↗","Katso Leijonat TV:ssä ↗")}</a>`:"";
    return back+matchHeader(m)+tabs+(S.ev?editor(m):"")+body+tvNote
      +`<p class="note">${T("Hämtad från tulospalvelu och uppdateras automatiskt.","Haettu tulospalvelusta, päivittyy automaattisesti.")}${s.pm?" "+T("Tryck på På isen vid ett mål för att fylla i +/-.","Täytä +/- painamalla maalin kohdalla Jäällä."):""} ${link}${tvLink}</p>`+footer;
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
  const info=lk?T("Hämtad från tulospalvelu. Protokollet visas när matchen hämtats om (tryck på Hämta matcher).","Haettu tulospalvelusta. Pöytäkirja näkyy, kun ottelu on haettu uudelleen (paina Hae ottelut).")
    :m.nostats?T("Tulospalvelu visar resultatet men inget matchprotokoll för den här serien. Spelare, mål och utvisningar kan du fylla i själv.","Tulospalvelu näyttää tuloksen, mutta ei otteluraporttia tässä sarjassa. Pelaajat, maalit ja jäähyt voit täyttää itse.")
    :m.nores?T("Tulospalvelu visar varken resultat eller protokoll för den här serien. Fyll i resultat, spelare och mål själv.","Tulospalvelu ei näytä tämän sarjan tuloksia eikä pöytäkirjoja. Täytä tulos, pelaajat ja maalit itse.")
    :m.xgid?T("Bortkopplad från tulospalvelu. Den uppdateras inte längre.","Irrotettu tulospalvelusta. Ottelu ei enää päivity."):"";
  return back+matchHeader(m)+`<div class="card">
    <p class="note" style="margin:0">${m.players.length} ${T("spelare","pelaajaa")}: ${esc(nrs(m.players))||T("inga valda","ei valittu")}</p>
    ${info||link?`<p class="note">${info} ${link}</p>`:""}
    ${lk?"":`<button class="btn small" data-a="mf-edit" style="margin-top:8px">${Array.isArray(m.ores)?T("Ändra spelare","Muokkaa pelaajia"):T("Ändra resultat och spelare","Muokkaa tulosta ja pelaajia")}</button>`}</div>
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
    inner=iceBlock(m,part,e.t==="g"?"+":"−",e.t==="g"?e.pick.filter(Boolean):[]);ok=true;title=T("På isen","Jäällä");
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
  const add=(linked?`<p class="note" style="margin:0 0 12px">${T("Truppen hämtas från tulospalvelu. Du kan ändra hur namnet visas och dölja spelare från listorna. Dolda spelares statistik finns kvar. Spelare som saknas i tulospalvelu kan du lägga till själv.","Joukkue haetaan tulospalvelusta. Voit muuttaa nimen näyttötapaa ja piilottaa pelaajia listoilta. Piilotettujen pelaajien tilastot säilyvät. Tulospalvelusta puuttuvat pelaajat voit lisätä itse.")}</p>`:"")
    +`<div class="card"><h2>${T("Lägg till spelare","Lisää pelaaja")}</h2><div class="fields">
    <label>${T("Nummer","Numero")}<input class="in" id="n-nr" type="number" inputmode="numeric" min="0" max="99"></label>
    <label>${T("Position","Pelipaikka")}<select class="in" id="n-pos"><option value="UP">${T("Utespelare","Kenttäpelaaja")}</option><option value="MV">${T("Målvakt","Maalivahti")}</option></select></label>
    <label class="wide">${T("Namn","Nimi")}<input class="in" id="n-name" type="text" autocomplete="off" placeholder="${T("Förnamn Efternamn","Etunimi Sukunimi")}"></label></div>
    <p style="margin:12px 0 0"><button class="btn primary" style="width:100%" data-a="padd">${T("Lägg till","Lisää")}</button></p></div>`;
  const row=p=>{
    if(S.edit===p.id)return `<div class="ev"><div class="fields" style="flex:1">${p.tpid?"":`<label>Nr<input class="in" id="e-nr" type="number" inputmode="numeric" value="${esc(p.nr)}"></label>`}
      <label>${T("Pos","Paikka")}<select class="in" id="e-pos"><option value="UP" ${p.pos!=="MV"?"selected":""}>${T("Utespelare","Kenttäpelaaja")}</option><option value="MV" ${p.pos==="MV"?"selected":""}>${T("Målvakt","Maalivahti")}</option></select></label>
      <label class="wide">${T("Namn","Nimi")}<input class="in" id="e-name" value="${esc(p.name)}"></label>
      <div class="wide" style="display:flex;gap:8px"><button class="btn primary small" data-a="psave" data-id="${esc(p.id)}">${T("Spara","Tallenna")}</button><button class="btn small" data-a="pcancel">${T("Avbryt","Peruuta")}</button></div></div></div>`;
    const r=stats.get(p.id);
    const act=p.tpid?`<button class="btn small" data-a="phide" data-id="${esc(p.id)}">${p.hide?T("Visa","Näytä"):T("Dölj","Piilota")}</button>`
      :`<button class="btn small danger" data-a="pdel" data-id="${esc(p.id)}">${S.confirm==="p:"+p.id?T("Säker?","Varma?"):T("Ta bort","Poista")}</button>`;
    return `<div class="ev"><div class="tap" data-a="p-open" data-id="${esc(p.id)}"><b style="font:700 22px var(--font-d);display:inline-block;min-width:34px">${esc(p.nr)}</b><b>${esc(p.name)}</b> <small style="display:inline">${r.gp&&r.gdr?T("Utespelare och målvakt","Kenttäpelaaja ja maalivahti"):p.pos==="MV"||r.gdr?T("Målvakt","Maalivahti"):""}</small><small>${r.tgp} ${T("matcher","ottelua")}${r.gdr?` (${r.gdr} ${T("som målvakt","maalivahtina")})`:""} · ${r.g+r.gg} ${T("mål","maalia")} · ${r.a+r.gas} ${T("assist","syöttöä")} · ${r.u+r.gu} ${T("utv.min","jäähymin")}${s.pm&&r.gp?" · "+fmtPM(r.pm):""}</small></div>
      <div class="evb"><button class="btn small" data-a="pedit" data-id="${esc(p.id)}">${T("Ändra","Muokkaa")}</button>${act}</div></div>`;
  };
  const shown=players.filter(p=>!p.hide),hidden=players.filter(p=>p.hide);
  return followCard()+`<h3 class="sec">${T("Lagets spelare","Joukkueen pelaajat")}</h3>`+add+(shown.map(row).join("")||`<div class="card empty">${linked?T("Inga spelare ännu. Tryck på Hämta matcher under Matcher.","Ei pelaajia vielä. Paina Hae ottelut kohdassa Ottelut."):T("Inga spelare ännu.","Ei pelaajia vielä.")}</div>`)
    +(hidden.length?`<h3 class="sec">${T("Dolda spelare","Piilotetut pelaajat")} (${hidden.length})</h3>${hidden.map(row).join("")}`:"");
}
function seasonForm(first){
  const s=cur();
  return `<div class="card"><h2>${T("Lag utan tulospalvelu","Joukkue ilman tulospalvelua")}</h2>
    <p class="note" style="margin:0 0 10px">${T("För lag som inte finns i tulospalvelu. Allt läggs in för hand.","Joukkueille, joita ei ole tulospalvelussa. Kaikki kirjataan käsin.")}</p><div class="fields">
    <label class="wide">${T("Lag","Joukkue")}<input class="in" id="ns-lag" placeholder="${T("t.ex. MIF","esim. MIF")}"></label>
    <label class="wide">${T("Serie","Sarja")}<input class="in" id="ns-serie"></label>
    <label class="wide">${T("Säsong","Kausi")}<input class="in" id="ns-sas" placeholder="2026–2027"></label></div>
    ${!first&&players.length?`<p style="margin:10px 0 0"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ns-copy" checked> ${T("Kopiera spelarlistan från","Kopioi pelaajalista joukkueesta")} ${esc(s?s.lag:"")} ${esc(s?s.sasong:"")}</label></p>`:""}
    <p style="margin:12px 0 0"><button class="btn" style="width:100%" data-a="newseason">${T("Skapa","Luo")}</button></p></div>`;
}
function importCard(){
  const im=S.imp;
  let body=`<p class="note" style="margin:0 0 10px">${T("Välj en CSV-fil som du har sparat från appen eller fått av någon. Allt som finns i appen just nu ersätts.","Valitse sovelluksesta tallennettu tai saamasi CSV-tiedosto. Kaikki sovelluksen nykyiset tiedot korvataan.")}</p>
    <label class="btn" style="display:block;text-align:center">${T("Välj CSV-fil","Valitse CSV-tiedosto")}<input type="file" id="imp-file" accept=".csv,text/csv,text/plain,.txt" style="display:none"></label>`;
  if(im){
    body+=im.error?`<p class="warn">${esc(im.error)}</p>`:`<div style="margin-top:12px"><b>${esc(im.name)}</b><br>${im.counts.seasons} ${T("säsong(er)","kautta")}, ${im.counts.players} ${T("spelare","pelaajaa")}, ${im.counts.matches} ${T("matcher","ottelua")}, ${im.counts.goals} ${T("mål","maalia")}, ${im.counts.pens} ${T("utvisningar","jäähyä")}.
      ${im.warnings.length?`<p class="warn">${im.warnings.length} ${T("rad(er) hoppades över","riviä ohitettiin")}:<br>${im.warnings.slice(0,6).map(esc).join("<br>")}${im.warnings.length>6?"<br>…":""}</p>`:""}
      <p style="display:flex;gap:8px;margin:12px 0 0"><button class="btn primary" data-a="imp-do">${S.confirm==="imp"?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Ersätt all data","Korvaa kaikki tiedot")}</button><button class="btn" data-a="imp-cancel">${T("Avbryt","Peruuta")}</button></p></div>`;
  }
  return `<div class="card"><h2>${T("Importera","Tuo tiedosto")}</h2>${body}</div>`;
}
function tpNewCard(){return `<div class="card"><h2>${T("Hämta från tulospalvelu","Hae tulospalvelusta")}</h2><p class="note" style="margin:0 0 10px">${T("Välj laget i tulospalvelu.leijonat.fi. Spelare och matcher hämtas automatiskt.","Valitse joukkue tulospalvelu.leijonat.fi-palvelusta. Pelaajat ja ottelut haetaan automaattisesti.")}</p><button class="btn primary" style="width:100%" data-a="lk-new">${T("Välj lag i tulospalvelu","Valitse joukkue tulospalvelusta")}</button></div>`}
function emptyState(){if(S.link)return linkCard();return tpNewCard()+seasonForm(true)+importCard()}
function proxyCard(){
  return `<div class="card"><h2>${T("Anslutning","Yhteys")}</h2>
    <p class="note" style="margin:0 0 10px">${T("Anropen till tulospalvelu går via en liten proxy. Lämna fältet tomt för att använda standardadressen.","Kyselyt tulospalveluun kulkevat pienen välityspalvelimen kautta. Jätä kenttä tyhjäksi käyttääksesi oletusosoitetta.")}</p>
    <div class="fields"><label class="wide">${T("Proxyadress","Välityspalvelimen osoite")}<input class="in" id="px" type="url" inputmode="url" placeholder="https://…workers.dev/" value="${esc(LS.get("proxy",""))}" autocomplete="off"></label></div>
    <p style="display:flex;gap:8px;margin:12px 0 0"><button class="btn small" data-a="px-save">${T("Spara och testa","Tallenna ja testaa")}</button></p>
    <p class="note">${T("Används nu","Käytössä nyt")}: ${esc(tpBase())}</p></div>`;
}
function tpDataCard(){
  const s=cur();if(!s)return "";
  if(!s.tp)return `<div class="card"><h2>Tulospalvelu</h2><p class="note" style="margin:0 0 10px">${T("Den här säsongen är inte kopplad till tulospalvelu.","Tätä kautta ei ole yhdistetty tulospalveluun.")}</p><button class="btn primary" data-a="lk-link">${T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</button></div>`;
  const skip=s.tpSkip.length;
  return `<div class="card"><h2>Tulospalvelu</h2>
    <p class="note" style="margin:0 0 12px">${T("Senast hämtat","Viimeksi haettu")}: ${s.tpAt?esc(new Date(s.tpAt).toLocaleString(loc(),{dateStyle:"medium",timeStyle:"short"})):T("aldrig","ei koskaan")}. ${T("Vanlig hämtning hämtar nya matcher, matcher från de senaste 3 dagarna och matcher vars resultat ändrats i tulospalvelu.","Tavallinen haku hakee uudet ottelut, viimeisen 3 päivän ottelut ja ottelut, joiden tulos on muuttunut tulospalvelussa.")}</p>
    <p style="display:grid;gap:8px;margin:0">
      <button class="btn" data-a="tp-full" ${S.sync?"disabled":""}>${T("Kontrollera hela säsongen","Tarkista koko kausi")}</button>
      ${skip?`<button class="btn" data-a="tp-unskip">${S.confirm==="unskip"?T("Säker? De hämtas vid nästa hämtning","Varma? Ne haetaan seuraavalla haulla"):T("Hämta bortvalda matcher igen","Hae pois valitut ottelut uudelleen")+" ("+skip+")"}</button>`:""}
      <button class="btn" data-a="lk-link">${T("Byt lag eller serie","Vaihda joukkue tai sarja")}</button>
      <button class="btn danger" data-a="tp-unlink">${S.confirm==="tpunlink"?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Koppla bort","Poista yhteys")}</button></p>
    <p class="note">${T("Kontrollen ändrar aldrig dina egna matcher eller +/- som du fyllt i.","Tarkistus ei koskaan muuta omia otteluitasi tai täyttämääsi +/- -tietoa.")}</p></div>`;
}
function viewData(){
  if(S.link)return linkCard();
  const when=D.last?new Date(D.last).toLocaleString(loc(),{dateStyle:"medium",timeStyle:"short"}):T("aldrig","ei koskaan");
  return `${installCard()}${tpDataCard()}<div class="card"><h2>${T("Säkerhetskopia","Varmuuskopio")}</h2>
    <p style="margin:0 0 6px">${T("Senast sparad som fil","Viimeksi tallennettu tiedostoon")}: <b>${esc(when)}</b><br>${D.changes||0} ${T("egna ändringar sedan dess.","omaa muutosta sen jälkeen.")}</p>
    ${storageOK?"":`<p class="warn">${T("Den här webbläsaren kan inte spara data mellan besök. Spara en fil efter varje matchdag.","Tämä selain ei voi tallentaa tietoja käyntien välillä. Tallenna tiedosto jokaisen pelipäivän jälkeen.")}</p>`}
    <p style="display:grid;gap:8px;margin:0"><button class="btn primary" data-a="exp-share">${T("Dela fil (WhatsApp m.m.)","Jaa tiedosto (WhatsApp ym.)")}</button><button class="btn" data-a="exp-dl">${T("Spara som CSV-fil","Tallenna CSV-tiedostona")}</button></p>
    <p class="note">${T("Det som hämtas från tulospalvelu kan alltid hämtas igen. Filen behövs för det du lagt in själv: egna matcher, +/-, namnändringar och dolda spelare.","Tulospalvelusta haetut tiedot voi aina hakea uudelleen. Tiedostoa tarvitaan itse kirjaamiisi tietoihin: omat ottelut, +/-, nimimuutokset ja piilotetut pelaajat.")}</p></div>
    ${S.csvText?`<div class="card"><h2>${T("Filtext","Tiedoston sisältö")}</h2><p class="note" style="margin:0 0 8px">${T("Filen kunde inte sparas direkt. Kopiera texten och spara den som .csv.","Tiedostoa ei voitu tallentaa suoraan. Kopioi teksti ja tallenna se .csv-tiedostona.")}</p><textarea class="in" rows="8" readonly>${esc(S.csvText)}</textarea></div>`:""}
    ${importCard()}${proxyCard()}`;
}
function sheetHtml(){
  const s=cur();
  return `<div class="scrim" data-a="closesheet"><div class="sheet" data-a="stay"><h2>${T("Lag och säsong","Joukkue ja kausi")}</h2>
   <div class="sl">${D.seasons.map(x=>`<button data-a="season" data-id="${esc(x.id)}" aria-pressed="${x.id===sid}"><b>${esc(x.lag)}</b> · ${esc(x.sasong||"")}<br><small style="color:var(--muted)">${esc(x.serie||"")}</small></button>`).join("")}</div>
   ${s?`<div class="card"><h2>${T("Ändra uppgifter","Muokkaa tietoja")}</h2><div class="fields"><label class="wide">${T("Lag","Joukkue")}<input class="in" id="es-lag" value="${esc(s.lag)}"></label><label class="wide">${T("Serie","Sarja")}<input class="in" id="es-serie" value="${esc(s.serie||"")}"></label><label class="wide">${T("Säsong","Kausi")}<input class="in" id="es-sas" value="${esc(s.sasong||"")}"></label></div><p style="margin:12px 0 0;display:flex;gap:8px"><button class="btn primary" data-a="esave">${T("Spara","Tallenna")}</button><button class="btn danger" data-a="sdel">${S.confirm==="s:"+s.id?T("Säker? Tryck igen","Varma? Paina uudelleen"):T("Ta bort säsongen","Poista kausi")}</button></p></div>`:""}
   <p style="margin:0 0 12px"><button class="btn primary" style="width:100%" data-a="lk-new">${T("+ Nytt lag från tulospalvelu","+ Uusi joukkue tulospalvelusta")}</button></p>
   ${seasonForm(false)}
   <p style="margin:12px 0 0"><button class="btn" style="width:100%" data-a="closesheet">${T("Stäng","Sulje")}</button></p></div></div>`;
}
function header(){
  const s=cur();let pill="";
  if(!storageOK)pill=`<button class="pill" data-a="tab" data-v="data">${T("Sparas inte, spara fil","Ei tallennu, tallenna tiedosto")}</button>`;
  else if((D.changes||0)>0)pill=`<button class="pill" data-a="tab" data-v="data">${D.changes} ${T("ej sparade i fil","tallentamatta")}</button>`;
  const lang=`<div class="lang" role="group" aria-label="Språk / Kieli">${["sv","fi"].map(l=>`<button data-a="lang" data-v="${l}" aria-pressed="${LANG===l}">${l.toUpperCase()}</button>`).join("")}</div>`;
  return `<div class="top"><button class="seasonbtn" data-a="sheet">${s?esc(s.lag)+" · "+esc(s.sasong||""):T("Välj lag","Valitse joukkue")} ▾</button><div class="topr">${pill}${lang}</div></div>`;
}
function nav(){
  const TB=[["lista",T("Lista","Pörssi")],["matcher",T("Matcher","Ottelut")],["spel",T("Spelare","Pelaajat")],["data",T("Data","Tiedot")]];
  return `<nav class="nav"><div class="navin">${TB.map(([v,t])=>`<button data-a="tab" data-v="${v}" ${S.tab===v?'aria-current="page"':""}>${t}</button>`).join("")}</div></nav>`;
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
  $("#app").innerHTML=(shot?"":header())+body+(shot?"":nav())+(S.sheet&&!shot?sheetHtml():"")+(S.toast&&!shot?`<div class="toast" role="status"><span>${esc(S.toast.text)}</span>${S.toast.undo?`<button data-a="undo">${T("Ångra","Kumoa")}</button>`:""}</div>`:"");
  window.scrollTo(0,y);
}
function toast(text,undo){S.toast={text,undo:undo||null};clearTimeout(toastTimer);toastTimer=setTimeout(()=>{S.toast=null;render()},7000)}
function confirmTwice(key){
  if(S.confirm===key){S.confirm=null;return true}
  S.confirm=key;setTimeout(()=>{if(S.confirm===key){S.confirm=null;render()}},3500);render(true);return false;
}
const val=id=>{const el=document.getElementById(id);return el?el.value:""};
function setMid(id){S.mid=id;LS.set("mid",id)}
function switchSeason(id){LS.set("sid",id);sid=id;S.sheet=false;S.ev=null;S.mform=null;setMid(null);sync();render(true)}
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
  try{return await r.json()}catch(e){throw new Error(T("Svaret var inte data från tulospalvelu. Kontrollera proxyadressen under Data.","Vastaus ei ollut tulospalvelun dataa. Tarkista välityspalvelimen osoite kohdassa Tiedot."))}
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
function ltvUrl(m,sec){const s=cur();return ltvLink(m.gid,s.tp?s.tp.season:"",sec)}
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
async function tpSync(full){
  const s=cur();if(!s||!s.tp||S.sync)return;
  S.sync={msg:T("Hämtar spelschemat…","Haetaan otteluohjelmaa…")};render(true);
  const added=[],conf=[];let n=0,pm=false,skipped=0,teamPen=0,errMsg=null,nNew=0,nChk=0,nSched=0,nRes=0,noRep=0;
  try{
    const {season,ssid,tid}=s.tp;
    /* Alla lags matcher i serien i samma anrop (teamid=0): behövs för tabellen */
    const [data,sub]=await Promise.all([
      tp("helpers/getgames",{season,subSerieId:ssid,teamid:0,districtid:0,gamedays:3,dog:"",levelid:-1,dwl:0}),
      tp("serie/helpers/getsubserie",{season,subSerieId:ssid,teamid:0}).catch(()=>null)]);
    const all=(Array.isArray(data)?data:[]).flatMap(l=>l.Games||[]);
    const games=all.filter(g=>g.HomeTeam===tid||g.AwayTeam===tid);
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
      n++;S.sync={msg:T(`Hämtar match ${n} av ${todo.length}…`,`Haetaan ottelua ${n}/${todo.length}…`)};render(true);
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
    if(pm&&!s.pm)s.pm=true;
    const parts=nNew?[T(nNew+" nya matcher",nNew+" uutta ottelua")]:nSched||nRes?[]:[T("Inga nya matcher","Ei uusia otteluita")];
    if(nChk)parts.push(T(nChk+" kontrollerade",nChk+" tarkistettu"));
    if(nSched)parts.push(T(nSched+" matcher från schemat",nSched+" ottelua otteluohjelmasta"));
    if(nRes)parts.push(T(nRes+" matcher med slutresultat",nRes+" ottelua lopputuloksineen"));
    if(noRep)parts.push(T(noRep+" matcher saknar protokoll i tulospalvelu",noRep+" ottelulta puuttuu pöytäkirja tulospalvelussa"));
    if(s.tpLevel==="sched")parts.push(T("förbundet publicerar inga resultat eller protokoll för serien (se Lista)","liitto ei julkaise sarjan tuloksia eikä pöytäkirjoja (katso Pörssi)"));
    else if(s.tpLevel==="res")parts.push(T("förbundet publicerar inga matchprotokoll för serien (se Lista)","liitto ei julkaise sarjan otteluraportteja (katso Pörssi)"));
    if(added.length)parts.push(T(added.length+" nya spelare",added.length+" uutta pelaajaa"));
    if(pm)parts.push(T("+/- hämtades","+/- haettiin"));
    if(skipped)parts.push(T(skipped+" mål utan målskytt hoppades över",skipped+" maalia ilman maalintekijää ohitettiin"));
    if(teamPen)parts.push(T(teamPen+" lagstraff räknas inte på någon spelare",teamPen+" joukkuerangaistusta ei lasketa kenellekään"));
    if(conf.length)parts.push(T(conf.length+" match(er) behöver ditt val",conf.length+" ottelua odottaa valintaasi"));
    toast(parts.join(" · ")+".");
  }catch(e){errMsg=e.message}
  S.conflicts=S.conflicts.filter(c=>c.sid!==s.id).concat(conf);
  S.sync=null;
  if(errMsg)toast(n>1?errMsg+" "+T("(Det som hann hämtas är sparat.)","(Ehdityt tiedot on tallennettu.)"):errMsg);
  changed(false);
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
  toast(T("Sparat.","Tallennettu."));changed();
}

/* Förklaring när förbundet döljer resultat eller protokoll för serien */
function levelInfo(s,compact){
  if(!s||!s.tp||(s.tpLevel!=="sched"&&s.tpLevel!=="res"))return "";
  const n=s.matches.filter(m=>m.gid&&(m.nores||m.nostats)).length;
  const own=s.goals.length+s.ga.length+s.pens.length>0;
  const txt=s.tpLevel==="sched"
    ?T(`Jääkiekkoliitto publicerar inga resultat, matchprotokoll eller spelarstatistik för den här serien. Så är det för de yngsta åldersgrupperna. Appen hämtade ${n} spelade matcher från spelschemat med datum och motståndare. Därför saknar spelarna mål och assist: hämtningen har inte misslyckats. Vill ni föra statistik kan ni fylla i resultat, spelare och mål i varje match under Matcher.`,
       `Jääkiekkoliitto ei julkaise tämän sarjan tuloksia, otteluraportteja eikä pelaajatilastoja. Näin on nuorimmissa ikäluokissa. Sovellus haki otteluohjelmasta ${n} pelattua ottelua päivämäärineen ja vastustajineen. Siksi pelaajilta puuttuvat maalit ja syötöt: haku ei ole epäonnistunut. Jos haluatte pitää tilastoja, voitte täyttää tuloksen, pelaajat ja maalit jokaiseen otteluun kohdassa Ottelut.`)
    :T(`Jääkiekkoliitto publicerar slutresultat men inga matchprotokoll eller spelarstatistik för den här serien. Appen hämtade ${n} matcher med resultat, och tabellen räknas ut från dem. Mål, assist, utvisningar och vilka som spelade finns inte i tulospalvelu. Därför saknar spelarna statistik: hämtningen har inte misslyckats. Ni kan fylla i spelare och mål själva i varje match under Matcher.`,
       `Jääkiekkoliitto julkaisee tämän sarjan lopputulokset, mutta ei otteluraportteja eikä pelaajatilastoja. Sovellus haki ${n} ottelua tuloksineen, ja sarjataulukko lasketaan niistä. Maalit, syötöt, jäähyt ja pelanneet pelaajat eivät ole tulospalvelussa. Siksi pelaajilta puuttuvat tilastot: haku ei ole epäonnistunut. Voitte täyttää pelaajat ja maalit itse jokaiseen otteluun kohdassa Ottelut.`);
  if(compact&&own)return `<p class="note info1">${T("Tulospalvelu har ingen spelarstatistik för serien, så listan bygger på det ni själva fyllt i.","Tulospalvelussa ei ole sarjan pelaajatilastoja, joten lista perustuu itse täyttämiinne tietoihin.")}</p>`;
  return `<div class="card info"><h2>${s.tpLevel==="sched"?T("Inga resultat i tulospalvelu","Ei tuloksia tulospalvelussa"):T("Inga matchprotokoll i tulospalvelu","Ei otteluraportteja tulospalvelussa")}</h2><p>${txt}</p></div>`;
}
function tpCard(){
  const s=cur();
  if(!s.tp)return `<div class="card"><h2>${T("Hämta automatiskt","Hae automaattisesti")}</h2><p class="note" style="margin:0 0 10px">${T("Koppla laget till tulospalvelu.leijonat.fi så hämtas matcher, mål, assist och utvisningar med en knapp.","Yhdistä joukkue tulospalvelu.leijonat.fi-palveluun, niin ottelut, maalit, syötöt ja jäähyt haetaan yhdellä painalluksella.")}</p><button class="btn primary" style="width:100%" data-a="lk-link">${T("Koppla till tulospalvelu","Yhdistä tulospalveluun")}</button></div>`;
  const when=s.tpAt?new Date(s.tpAt).toLocaleString(loc(),{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):T("aldrig","ei koskaan");
  return `<div class="card"><button class="btn primary big" data-a="tp-sync" ${S.sync?"disabled":""}>${S.sync?esc(S.sync.msg):T("↻ Hämta matcher","↻ Hae ottelut")}</button>
    <p class="note">${T("Från tulospalvelu · senast hämtat","Tulospalvelusta · viimeksi haettu")} ${esc(when)}
</p></div>${levelInfo(s,true)}${scheduleCard()}`;
}

/* ---------- spelschema och kalender (.ics) ---------- */
const upcoming=()=>{const s=cur(),now=today();return (s.tpNext||[]).filter(g=>g.date>=now)};
function scheduleCard(){
  const list=upcoming();if(!list.length)return "";
  const show=S.allUp?list:list.slice(0,3);
  const row=(g,i)=>`<div class="up"><div><b style="text-transform:capitalize">${esc(fmtDate(g.date,true))}</b> <span class="mu">${esc(g.time||T("tid ej klar","aika auki"))}</span><br>
    <span class="dot ${g.home?"dh":"da"}"></span> ${g.home?T("Hemma mot","Kotona vastaan"):T("Borta mot","Vieraissa vastaan")} <b>${esc(g.opp)}</b>${g.rink?` <span class="mu">· ${esc(g.rink)}</span>`:""}</div>
    <button class="btn small" data-a="ics-one" data-i="${i}" aria-label="${T("Lägg till i kalendern","Lisää kalenteriin")}">📅</button></div>`;
  return `<div class="card"><div class="cardhead"><h2>${T("Kommande matcher","Tulevat ottelut")}</h2><span class="count">${list.length}</span></div>
    ${show.map(row).join("")}
    <p style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 0">${list.length>3?`<button class="btn small" data-a="up-all">${S.allUp?T("Visa färre","Näytä vähemmän"):T("Visa alla","Näytä kaikki")} (${list.length})</button>`:""}
    <button class="btn small" data-a="ics-all">📅 ${T("Hela schemat till kalendern","Koko ohjelma kalenteriin")}</button></p>
    <p class="note">${T("Kalenderfilen (.ics) öppnas i telefonens kalender. Tider ändras ibland, så lägg till på nytt om schemat uppdateras.","Kalenteritiedosto (.ics) avautuu puhelimen kalenterissa. Ajat muuttuvat joskus, joten lisää uudelleen, jos ohjelma päivittyy.")}</p></div>`;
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
    x.ice=e.t==="g"?uniq([x.scorer,x.a1,x.a2,...e.ice]):uniq(e.ice);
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
if(typeof navigator!=="undefined"&&"serviceWorker" in navigator&&/^https?:$/.test(location.protocol)){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
}
function installCard(){
  if(isStandalone()||!/^https?:$/.test(location.protocol))return "";
  const how=installEvt?`<button class="btn primary" style="width:100%" data-a="install">${T("Installera appen","Asenna sovellus")}</button>`
    :isIOS()?`<p class="note" style="margin:0">${T("I Safari: tryck på Dela-knappen och välj Lägg till på hemskärmen.","Safarissa: paina Jaa-painiketta ja valitse Lisää Koti-valikkoon.")}</p>`
    :`<p class="note" style="margin:0">${T("Öppna webbläsarens meny (⋮) och välj Installera app eller Lägg till på startskärmen.","Avaa selaimen valikko (⋮) ja valitse Asenna sovellus tai Lisää aloitusnäytölle.")}</p>`;
  return `<div class="card"><h2>${T("Appen på hemskärmen","Sovellus aloitusnäytölle")}</h2>
    <p class="note" style="margin:0 0 10px">${T("Installerad får appen en egen ikon, öppnas utan adressfält och kan öppnas utan nät. Datan sparas också säkrare, särskilt på iPhone.","Asennettuna sovellus saa oman kuvakkeen, avautuu ilman osoiteriviä ja toimii ilman verkkoa. Tiedot myös säilyvät varmemmin, erityisesti iPhonessa.")}</p>${how}</div>`;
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
const CAR_SCOPES=()=>[["near",T("Närområdet","Lähialue")],["all",T("Hela landet","Koko maa")]];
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
const CLIP_PER=()=>[["5",T("Senaste 5 matcherna","Viimeiset 5 ottelua")],["10",T("Senaste 10 matcherna","Viimeiset 10 ottelua")],["s",T("Hela säsongen","Koko kausi")],["s2",T("Säsongen och förra säsongen","Tämä ja edellinen kausi")]];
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
            if(kind&&Number.isFinite(gt))list.push({gid:g.gid,s:g.season,d:g.date,o:g.opp,k:kind,gt,sec:t[(kind==="u"?"u":"g")+gt]});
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
    :`<div class="ctrls"><label>${T("Sök direkt i","Hae suoraan")} ${selEl("car-scope",CAR_SCOPES(),S.carScope==="all"?"all":"near")}</label><button class="btn${c&&!(miss&&miss.length)?"":" primary"}" data-a="car-load" data-id="${esc(x.id)}" ${S.car?"disabled":""}>${lbl}</button></div>`;
  let body="";const rows=careerRows(x.id,c);
  if(rows.length){
    /* Utespelare: matcher minus matcherna som målvakt. Mål, assist och utvisningar kan tulospalvelu inte
       dela upp per roll: har spelaren inga matcher som utespelare i serien hör de till målvakten. */
    const R=rows.map(r=>{const gg=r.gg||0,sgp=Math.max(0,r.gp-gg),only=gg>0&&sgp===0;return {...r,gg,sgp,only}});
    const skr=R.filter(r=>!r.only),gkr=R.filter(r=>r.gg>0),mixed=gkr.some(r=>!r.only);
    const sum=(L,f)=>L.reduce((t,r)=>t+(f(r)||0),0);
    const name=r=>`<b>${esc(r.t)}</b><br><small class="mu">${esc(r.sn)}${r.own?" · "+T("från matchprotokollen i appen","sovelluksen pöytäkirjoista"):r.src==="p"?" · "+T("räknat ur matchprotokollen","laskettu pöytäkirjoista"):""}</small>`;
    const tr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}><td>${a}</td><td>${b}</td><td>${r.gp}</td><td>${r.g}</td><td>${r.a}</td><td class="b">${r.g+r.a}</td><td>${r.u}</td></tr>`;
    const sk=skr.length?`${gkr.length?`<h3 class="sec">${T("Som utespelare","Kenttäpelaajana")}</h3>`:""}<table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("Mål","M")}</th><th>${T("Ass","S")}</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${skr.map(r=>tr(seasonTxt(r.season)+(r.gg?" *":""),name(r),{...r,gp:r.sgp})).join("")}${skr.length>1?tr(T("Totalt","Yhteensä"),"",{gp:sum(skr,r=>r.sgp),g:sum(skr,r=>r.g),a:sum(skr,r=>r.a),u:sum(skr,r=>r.u)},"tot"):""}</tbody></table>`:"";
    const gtr=(a,b,r,cls)=>`<tr${cls?` class="${cls}"`:""}><td>${a}</td><td>${b}</td><td>${r.gg}</td><td>${r.gpl}</td><td>${r.gga}</td><td>${r.gsv}</td><td class="b">${fmtPct(r.gsv+r.gga?r.gsv/(r.gsv+r.gga):-1)}</td><td>${r.only?r.g+r.a:"*"}</td><td>${r.only?r.u:"*"}</td></tr>`;
    const gk=gkr.length?`<h3 class="sec">${T("Som målvakt","Maalivahtina")}</h3><table class="pt car"><thead><tr><th>${T("Säsong","Kausi")}</th><th>${T("Lag och serie","Joukkue ja sarja")}</th><th>${T("M","O")}</th><th>${T("I mål","Maal.")}</th><th>${T("Insl","PM")}</th><th>${T("Rädd","Torj")}</th><th>%</th><th>P</th><th>${T("Utv","RM")}</th></tr></thead><tbody>
      ${gkr.map(r=>gtr(seasonTxt(r.season),name(r),r)).join("")}${gkr.length>1?gtr(T("Totalt","Yhteensä"),"",{gg:sum(gkr,r=>r.gg),gpl:sum(gkr,r=>r.gpl),gga:sum(gkr,r=>r.gga),gsv:sum(gkr,r=>r.gsv),only:!mixed,g:sum(gkr,r=>r.g),a:sum(gkr,r=>r.a),u:sum(gkr,r=>r.u)},"tot"):""}</tbody></table>
      <p class="note">${T("M = matcher som målvakt (uppställd), I mål = matcher där målvakten spelade. Tulospalvelu publicerar inte målvakternas vinster eller minuter.","O = ottelut maalivahtina (kokoonpanossa), Maal. = ottelut, joissa maalivahti pelasi. Tulospalvelu ei julkaise maalivahtien voittoja eikä peliaikaa.")}${mixed?" "+T("* Spelaren var både utespelare och målvakt i serien. Tulospalvelu delar inte upp mål, assist och utvisningar per roll, så de står bland utespelarstatistiken.","* Pelaaja oli sarjassa sekä kenttäpelaaja että maalivahti. Tulospalvelu ei jaa maaleja, syöttöjä ja jäähyjä roolin mukaan, joten ne ovat kenttäpelaajatilastoissa."):""}</p>`:"";
    body=sk+gk;
  }else if(c)body=`<p class="note">${T("Ingen statistik hittades.","Tilastoja ei löytynyt.")}</p>`;
  const when=c?new Date(c.at).toLocaleDateString(loc(),{day:"numeric",month:"short",year:"numeric"}):"";
  return `<div class="card"><h2>${T("Karriär","Ura")}</h2>${body}
    <p class="note">${c?T("Hämtad ","Haettu ")+esc(when)+(c.y?" · "+T("född ","syntynyt ")+esc(c.y):"")+". ":""}${c&&c.reg?T(`${c.reg.n} ${c.reg.n===1?"säsong":"säsonger"} från registret (hela landet, uppdateras varje natt). `,`${c.reg.n} ${c.reg.n===1?"kausi":"kautta"} rekisteristä (koko maa, päivitetään joka yö). `)+(miss&&miss.length?T(`Saknas i registret: ${miss.map(seasonTxt).join(", ")}. `,`Puuttuu rekisteristä: ${miss.map(seasonTxt).join(", ")}. `):miss?T("Alla säsonger finns i registret. ","Kaikki kaudet ovat rekisterissä. "):""):""}${T("Statistik per säsong och serie från tulospalvelu, i de serier där förbundet publicerar spelarstatistik (oftast från U13). Säsonger som inte finns i registret söks direkt i tulospalvelu, vilket kan ta några minuter. Närområdet är serierna där klubbarna i spelarens nuvarande serie spelar. Välj Hela landet om spelaren har flyttat från en annan del av landet.","Tilastot kausittain ja sarjoittain tulospalvelusta niissä sarjoissa, joista liitto julkaisee pelaajatilastot (yleensä U13:sta alkaen). Kaudet, joita ei ole rekisterissä, haetaan suoraan tulospalvelusta, mikä voi kestää muutaman minuutin. Lähialue tarkoittaa sarjoja, joissa pelaajan nykyisen sarjan seurat pelaavat. Valitse Koko maa, jos pelaaja on muuttanut muualta.")}</p>${btn}</div>`;
}
function clipsCard(x){
  if(!x.ssid||!x.tid)return "";
  const c=SC[x.id]&&SC[x.id].clips,busy=S.clip&&S.clip.id===x.id,hasCar=!!(SC[x.id]&&SC[x.id].car);
  const opts=CLIP_PER().filter(([v])=>v!=="s2"||hasCar),per=opts.some(([v])=>v===S.clipPer)?S.clipPer:"10";
  const ctl=busy?`<p class="note"><b>${esc(S.clip.msg)}</b></p>`
    :`<div class="ctrls"><label>${T("Sök i","Hae")} ${selEl("clip-per",opts,per)}</label><button class="btn primary" data-a="clip-load" data-id="${esc(x.id)}" ${S.clip?"disabled":""}>${T("Hämta klipp","Hae klipit")}</button></div>`;
  let body="";
  if(c&&!c.list.length)body=`<p class="note">${T(`Inga klipp hittades i ${c.n} matcher (${c.nb} sända på Leijonat TV).`,`Klippejä ei löytynyt ${c.n} ottelusta (${c.nb} lähetetty Leijonat TV:ssä).`)}</p>`;
  else if(c){
    const KN={g:T("Mål","Maali"),a:T("Assist","Syöttö"),u:T("Utvisning","Jäähy")},byG=[];
    c.list.forEach(e=>{let g=byG.find(o=>o.gid===e.gid);if(!g)byG.push(g={gid:e.gid,d:e.d,o:e.o,ev:[]});g.ev.push(e)});
    body=byG.map(g=>`<div class="clipg"><div class="cgh"><span style="text-transform:capitalize">${esc(fmtDate(g.d,true))}</span> · ${T("mot","vs")} ${esc(g.o||"–")}</div>${g.ev.map(e=>`<a class="clip ${e.k}" href="${esc(ltvLink(e.gid,e.s,e.sec))}" target="_blank" rel="noopener"><span class="ltv">▶</span><b>${KN[e.k]}</b><span class="mu">${mmss(e.gt)}</span></a>`).join("")}</div>`).join("")
      +`<p class="note">${T(`${c.list.length} klipp i ${c.n} matcher (${c.nb} sända).`,`${c.list.length} klippiä ${c.n} ottelusta (${c.nb} lähetetty).`)}</p>`;
  }
  return `<div class="card"><h2>${T("Klipp från Leijonat TV","Klipit Leijonat TV:stä")}</h2>${body}${ctl}
    <p class="note">${T("Mål, assist och utvisningar där spelaren finns med i Leijonat TV:s händelser. Videon startar en stund före händelsen och kräver inloggning och prenumeration på Leijonat TV. Varje match kräver två anrop, så välj hur långt bakåt du vill söka.","Maalit, syötöt ja jäähyt, joissa pelaaja on mukana Leijonat TV:n tapahtumissa. Video alkaa hetkeä ennen tapahtumaa ja vaatii kirjautumisen ja Leijonat TV -tilauksen. Jokainen ottelu vaatii kaksi hakua, joten valitse kuinka kauas taaksepäin haetaan.")}${hasCar?"":" "+T("Hämta karriären för att också kunna söka i förra säsongen.","Hae ura, niin voit hakea myös edelliseltä kaudelta.")}</p></div>`;
}
function followBtn(x){const on=isFol(x.id);return `<button class="btn${on?"":" primary"}" data-a="fp-follow" data-id="${esc(x.id)}" aria-pressed="${on}">${on?"★ "+T("Följer","Seurataan"):"☆ "+T("Följ spelaren","Seuraa pelaajaa")}</button>`}
const teamFollowed=x=>D.seasons.some(s=>s.tp&&s.tp.tid===x.tid&&s.tp.season===x.season);
function viewScout(x){
  const r=x.row,kpi=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const back=`<button class="link" data-a="fp-back">← ${T("Tillbaka","Takaisin")}</button>`;
  const head=`<div class="banner"><h1>${esc(x.n)}</h1><p>${esc([x.t,x.sname,x.season?seasonTxt(x.season):""].filter(Boolean).join(" · "))}${x.y?`<br>${T("Född","Syntynyt")} ${esc(x.y)}`:""}</p></div>`;
  const acts=`<div class="ctrls">${followBtn(x)}${x.tid&&x.ssid&&!teamFollowed(x)?`<button class="btn" data-a="fp-team" data-id="${esc(x.id)}">${T("Följ laget","Seuraa joukkuetta")} ${esc(x.t||"")}</button>`:""}</div>`;
  const now=r?`<div class="card"><h2>${T("Den här serien","Tämä sarja")}</h2><div class="kpis">${kpi(r.gp,T("Matcher","Ottelut"))}${kpi(r.g,T("Mål","Maalit"))}${kpi(r.a,T("Assist","Syötöt"))}${kpi(r.g+r.a,T("Poäng","Pisteet"))}</div><p class="note">${r.u} ${T("utv.min","jäähymin")} · ${avg(r.g+r.a,r.gp)} ${T("poäng per match","pistettä per ottelu")}</p></div>`:"";
  return back+acts+`<div class="teamwrap">${head}<div class="teambody">${now}${careerCard(x)}${clipsCard(x)}</div></div>`;
}
/* Karriär, klipp och följ-knapp på det egna lagets spelarsida */
function scoutSection(p){
  const x=p.tpid?scoutInfo(p.tpid):null;if(!x)return "";
  return `<div class="ctrls">${followBtn(x)}</div>${careerCard(x)}${clipsCard(x)}`;
}
function searchHtml(){
  const q=S.q||"";if(q.trim().length<2)return "";
  const r=searchPlayers(q);
  return r.length?r.map(x=>`<div class="ev tap" data-a="fp-open" data-id="${esc(x.id)}"><div><b>${esc(x.n)}</b>${isFol(x.id)?" ★":""}<small>${esc([x.t,x.sname].filter(Boolean).join(" · "))}</small></div></div>`).join("")
    :`<p class="note">${T("Inga träffar.","Ei osumia.")}</p>`;
}
function followCard(){
  const M=knownPlayers(),list=FOL.map(f=>M.get(f.id)||f);
  const row=x=>`<div class="ev tap" data-a="fp-open" data-id="${esc(x.id)}"><div><b>★ ${esc(x.n)}</b><small>${esc([x.t,x.sname,x.season?seasonTxt(x.season):""].filter(Boolean).join(" · "))}</small></div></div>`;
  return `<div class="card"><h2>${T("Följda spelare","Seuratut pelaajat")}</h2>
    ${list.length?list.map(row).join(""):`<p class="note">${T("Du följer inga spelare ännu. Öppna en spelare och tryck på ☆ Följ spelaren.","Et seuraa vielä pelaajia. Avaa pelaaja ja paina ☆ Seuraa pelaajaa.")}</p>`}
    <label class="srch">${T("Sök spelare","Hae pelaaja")}<input class="in" id="fp-q" type="search" autocomplete="off" value="${esc(S.q||"")}" placeholder="${T("Namn","Nimi")}"></label>
    <div id="fp-res">${searchHtml()}</div>
    <p class="note">${T("Sökningen gäller spelarna i alla lag i de serier du har hämtat. Tulospalvelu har inget sök över alla serier. Följda spelare sparas bara på den här enheten.","Haku koskee kaikkien joukkueiden pelaajia hakemissasi sarjoissa. Tulospalvelussa ei ole hakua kaikista sarjoista. Seuratut pelaajat tallennetaan vain tälle laitteelle.")}</p></div>`;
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
    case"ics-one":{const g=upcoming()[Number(d.i)];if(g)icsExport([g],`${(s.lag||"match").replace(/\W+/g,"_")}_${g.date}.ics`);break}
    case"ics-all":icsExport(upcoming(),`${(s.lag||"lag").replace(/\W+/g,"_")}_spelschema.ics`);break;
    case"install":if(installEvt){installEvt.prompt();installEvt.userChoice.finally(()=>{installEvt=null;render(true)})}break;
    case"tab":go(()=>{S.pid=null;S.mfrom=null;S.fp=null;S.fpFrom=null;if(S.tab===d.v&&d.v==="matcher"){setMid(null);S.ev=null;S.mform=null}if(S.tab!==d.v)S.link=null;S.tab=d.v;LS.set("tab",S.tab);S.shot=false;S.edit=null;S.csvText=null;S.sheet=false});break;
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
    case"m-open":go(()=>{S.mfrom=null;setMid(d.id);S.ev=null;S.mtab="ev";S.mflt={k:"",p:""}});break;
    case"mflt-k":S.mflt={...(S.mflt||{}),k:d.v};render(true);break;
    case"mtab":S.mtab=d.v;S.ev=null;render(true);break;
    case"m-back":{const f=S.mfrom;S.mfrom=null;
      /* Tillbaka dit matchen öppnades ifrån (spelarsidan), annars till matchlistan */
      if(f&&f.pid&&pById(f.pid)){setMid(null);S.ev=null;S.tab=f.tab;LS.set("tab",S.tab);S.pid=f.pid;render(true);window.scrollTo(0,f.y||0)}
      else go(()=>{setMid(null);S.ev=null});break}
    case"m-del":{const m=matchOf(S.mid);if(!m||!confirmTwice("m:"+m.id))break;
      if(m.gid)s.tpSkip.push(m.gid);
      ["goals","ga","pens"].forEach(k=>s[k]=s[k].filter(x=>x.mid!==m.id));s.matches=s.matches.filter(x=>x.id!==m.id);
      setMid(null);S.ev=null;toast(m.gid?T("Matchen är borttagen och hämtas inte igen.","Ottelu on poistettu, eikä sitä haeta uudelleen."):T("Matchen är borttagen.","Ottelu on poistettu."));changed();window.scrollTo(0,0);break}
    case"m-detach":{const m=matchOf(S.mid);if(!m||!m.gid||!confirmTwice("d:"+m.id))break;
      s.tpSkip.push(m.gid);m.xgid=m.gid;delete m.gid;delete m.nores;S.ev=null;
      toast(T("Matchen är bortkopplad och kan nu ändras fritt.","Ottelu on irrotettu, ja sitä voi nyt muokata vapaasti."));changed();break}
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
    case"phide":{const p=s.players.find(x=>x.id===d.id);if(p){if(p.hide)delete p.hide;else p.hide=true}changed();break}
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
      S.sheet=false;toast(T("Uppgifterna är sparade.","Tiedot on tallennettu."));changed();break}
    case"sdel":{
      if(!s||!confirmTwice("s:"+s.id))break;
      D.seasons=D.seasons.filter(x=>x.id!==s.id);
      sid=D.seasons[0]?D.seasons[0].id:null;LS.set("sid",sid);S.sheet=false;setMid(null);
      toast(T("Säsongen är borttagen.","Kausi on poistettu."));changed();break}
    case"newseason":{
      const lag=val("ns-lag").trim();if(!lag){toast(T("Ange lagets namn.","Anna joukkueen nimi."));render(true);break}
      const copy=document.getElementById("ns-copy"),old=copy&&copy.checked?players.slice():[];
      const n=newSeason(lag,val("ns-serie").trim(),val("ns-sas").trim(),old.map(p=>({id:uid(),nr:p.nr,name:p.name,pos:p.pos||"UP"})));
      if(s&&copy)n.pm=s.pm;
      D.seasons.push(n);LS.set("sid",n.id);sid=n.id;S.sheet=false;S.ev=null;S.mform=null;setMid(null);
      toast(T("Nytt lag skapat.","Uusi joukkue luotu."));changed();break}
    /* tulospalvelu */
    case"tp-sync":tpSync(false);break;
    case"tp-full":tpSync(true);break;
    case"tp-unskip":if(!confirmTwice("unskip"))break;s.tpSkip=[];s.matches.forEach(m=>{delete m.notGid});toast(T("Tryck på Hämta matcher för att hämta dem.","Hae ne painamalla Hae ottelut."));changed();break;
    case"tp-unlink":if(!confirmTwice("tpunlink"))break;delete s.tp;delete s.tpNext;delete s.tpAt;delete s.tpNores;delete s.tpTable;delete s.tpSeries;s.matches.forEach(m=>{if(m.gid){m.xgid=m.gid;delete m.gid;delete m.nores}});toast(T("Säsongen är bortkopplad från tulospalvelu.","Kauden yhteys tulospalveluun on poistettu."));changed();break;
    case"lk-new":openLink("new");break;
    case"lk-link":openLink("link");break;
    case"lk-cancel":go(()=>{S.link=null});break;
    case"lk-save":linkSave();break;
    case"px-save":{
      const v=val("px").trim();
      if(v&&!/^https?:\/\//i.test(v)){toast(T("Adressen ska börja med https://","Osoitteen pitää alkaa https://"));render(true);break}
      LS.set("proxy",v);
      tp("helpers/getlevels",{season:tpSeasonNow()}).then(r=>{toast(Array.isArray(r)&&r.length?T("Anslutningen fungerar.","Yhteys toimii."):T("Svaret var tomt. Kontrollera adressen.","Vastaus oli tyhjä. Tarkista osoite."));render(true)},er=>{toast(er.message);render(true)});
      toast(T("Testar anslutningen…","Testataan yhteyttä…"));render(true);break}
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
  if(t.id==="topn"){S.top=t.value;LS.set("top",S.top);t.blur();render(true)}
  else if(t.id==="f-type"){S.ftype=t.value;LS.set("ftype",S.ftype);t.blur();render(true)}
  else if(t.id==="f-per"){S.fper=t.value;LS.set("fper",S.fper);t.blur();render(true)}
  else if(t.id==="hide"){S.hide=t.checked;LS.set("hide",S.hide);t.blur();render(true)}
  else if(t.id==="sown"){S.sown=t.checked;LS.set("sown",S.sown);t.blur();render(true)}
  else if(t.id==="steam"){S.steam=t.value;t.blur();render(true)}
  else if(t.id==="car-scope"){S.carScope=t.value;LS.set("carscope",S.carScope);t.blur();render(true)}
  else if(t.id==="clip-per"){S.clipPer=t.value;LS.set("clipper",S.clipPer);t.blur();render(true)}
  else if(t.id==="pm-toggle"){cur().pm=t.checked;toast(t.checked?T("+/- är påslaget.","+/- on käytössä."):T("+/- är avstängt. Inmatad data sparas ändå.","+/- ei ole käytössä. Kirjatut tiedot säilyvät."));changed()}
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
sync();render(true);
