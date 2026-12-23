/* ---------- händelser i match ---------- */
function openEditor(t,id,iceOnly){
  const s=cur();
  if(!id){S.ev={t,id:null,slot:0,pick:[null,null,null],ice:[],pid:null,min:(matchOf(S.mid)||{}).small?1:2,sit:""};return}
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

