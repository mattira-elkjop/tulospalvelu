/* ---------- filter ---------- */
const typesIn=s=>uniq(s.matches.map(mtype));
function ftype(){const s=cur();return S.ftype!=="all"&&typesIn(s).includes(S.ftype)?S.ftype:"all"}
function fMatches(){
  const s=cur(),t=ftype();
  let ms=s.matches.filter(m=>(t==="all"||mtype(m)===t)&&!S.excl.has(m.id)&&!(m.small&&!smallOwn(s,m)));   // smålagsspel räknas när något är ifyllt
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
  if(!noSit&&fpos())parts.push(FD_PL()[fpos()]);
  if(t!=="all")parts.push(MT()[t][1]);
  if(S.fper!=="all")parts.push(T("senaste "+S.fper+" matcherna","viimeiset "+S.fper+" ottelua"));
  const nx=exclCount();if(nx)parts.push(T(nx===1?"1 match borträknad":nx+" matcher borträknade",nx===1?"1 ottelu jätetty pois":nx+" ottelua jätetty pois"));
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
  ms.forEach(x=>(x.gk||[]).forEach(q=>{inc(q.pid,"ggp",1);inc(q.pid,"sv",q.sv||0);inc(q.pid,"gga",q.ga||0);inc(q.pid,"gsh",q.sv==null?0:q.sv+(q.ga||0));inc(q.pid,"gw",q.w||0);inc(q.pid,"gsec",q.sec||0)}));
  ms.forEach(x=>(gkManual(x)||[]).forEach(q=>{inc(q.pid,"ggp",1);inc(q.pid,"gga",q.ga||0);inc(q.pid,"gw",q.w||0)}));
  /* U11–U12: spelarnas siffror per match (m.box) gäller, målen i tidslinjen räknas inte en gång till */
  const boxed=new Set(ms.filter(x=>x.box).map(x=>x.id));
  if(!sit)ms.forEach(x=>(x.box||[]).forEach(b=>{const k=isGk(x.id,b.pid);inc(b.pid,k?"gg":"g",b.g);inc(b.pid,k?"gas":"a",b.a);inc(b.pid,k?"gu":"u",b.u)}));
  s.goals.filter(x=>ids.has(x.mid)&&!x.so&&(!sit||x[sit])).forEach(x=>{
    if(!boxed.has(x.mid)&&x.scorer)inc(x.scorer,isGk(x.mid,x.scorer)?"gg":"g",1);
    if(!boxed.has(x.mid))[x.a1,x.a2].forEach(a=>a&&inc(a,isGk(x.mid,a)?"gas":"a",1));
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
  const fp=fpos();if(fp)rows=rows.filter(r=>{const x=playerFD(r.p);return x===fp||x==="FD"});
  let rank=0,prev=null;
  rows.forEach((r,i)=>{if(r[k]!==prev){rank=i+1;prev=r[k]}r.rank=rank});
  if(S.top!=="alla")rows=rows.slice(0,Number(S.top));
  return rows;
}
const fmtPM=v=>v>0?"+"+v:String(v);

