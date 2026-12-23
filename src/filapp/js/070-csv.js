/* ---------- CSV ----------
   Kolumnen tp_id betyder: GameID på match-rader, person-ID på spelare-rader och händelse-ID
   (t.ex. Goal_9) på mal/slappt-rader. matchtyp: serie, serie0 (serie utan resultat i tulospalvelu),
   serie1 (bara slutresultat), serie3 (smålagsspel utan statistik), serie2 (U11–U12, spelarnas siffror på summa-rader), tr, cup. */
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
    ms.forEach(m=>R({typ:"match",m:key.get(m.id),d:m.date,o:m.opp,l:list(m.players),id:m.gid,mt:mtype(m)==="serie"&&m.nores?(m.small?"serie3":"serie0"):m.nostats?"serie1":m.box?"serie2":mtype(m),res:Array.isArray(m.ores)?m.ores.join("-"):Array.isArray(m.res)?m.res.join("-"):""}));
    ms.forEach(m=>(m.gk||[]).forEach(q=>R({typ:"malvakt",m:key.get(m.id),d:m.date,o:m.opp,nr:nrOf(q.pid),res:(q.sv==null?"x":q.sv)+"-"+(q.ga||0),min:q.sec==null?"":Math.round(q.sec/6)/10,pos:q.w?"V":""})));
    /* U11–U12: spelarens siffror i matchen (mål-assist, utvisningsminuter) */
    ms.forEach(m=>(m.box||[]).forEach(b=>R({typ:"summa",m:key.get(m.id),d:m.date,o:m.opp,nr:nrOf(b.pid),res:b.g+"-"+b.a,min:b.u})));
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
    const m={id:uid(),date:normDate(g(r,"datum")),opp:g(r,"motstandare"),players:ids(s,g(r,"spelare_nr"),line),ts:++n,type:/^serie[0-3]$/.test(mt)?"serie":(["serie","tr","cup"].includes(mt)?mt:"tr")};
    const gid=parseInt(g(r,"tp_id"),10);if(gid>0){m.gid=gid;m.type=mt==="tr"?"tr":"serie";if(mt==="serie0"||mt==="serie3")m.nores=true;if(mt==="serie3")m.small=1}
    const rm=g(r,"resultat").match(/^(\d+)\s*[-–]\s*(\d+)$/);if(rm){if((mt==="serie1"||mt==="serie2")&&m.gid){if(mt==="serie1")m.nostats=true;else m.box=[];m.ores=[Number(rm[1]),Number(rm[2])]}else m.res=[Number(rm[1]),Number(rm[2])]}
    s.matches.push(m);s._mk.set(k,m);
  });
  const place=(s,r,line,ev)=>{const m=s._mk.get(g(r,"match"));if(!m){W(line,"händelse utan match hoppades över","tapahtuma ilman ottelua ohitettiin");return null}ev.mid=m.id;const k=g(r,"tp_id");if(k)ev.k=k;const fl=g(r,"pos").toUpperCase();if(fl==="VL")ev.so=true;if(fl==="YV")ev.pp=true;if(fl==="AV")ev.sh=true;return ev};
  body.forEach(({r,line,t})=>{
    const s=t==="mal"||t==="slappt"||t==="utvisning"||t==="malvakt"||t==="summa"?seasonOf(r):null;let ev;
    if(t==="mal"){
      const sc=find(s,g(r,"nr"));
      if(!sc){W(line,"målskytt "+g(r,"nr")+" finns inte, målet hoppades över","maalintekijää "+g(r,"nr")+" ei ole, maali ohitettiin");return}
      const a=["assist1_nr","assist2_nr"].map(c=>{const v=g(r,c);if(!v)return null;const p=find(s,v);if(!p)W(line,"assist "+v+" finns inte, ignorerad","syöttäjää "+v+" ei ole, ohitettu");return p?p.id:null});
      if(ev=place(s,r,line,{id:uid(),scorer:sc.id,a1:a[0],a2:a[1],ice:ids(s,g(r,"spelare_nr"),line),ts:++n}))s.goals.push(ev);
    }else if(t==="slappt"){
      if(ev=place(s,r,line,{id:uid(),ice:ids(s,g(r,"spelare_nr"),line),ts:++n}))s.ga.push(ev);
    }else if(t==="malvakt"){
      const m=s._mk.get(g(r,"match")),p=find(s,g(r,"nr")),rm=g(r,"resultat").match(/^(\d+|x)\s*[-–]\s*(\d+)$/),mn=String(g(r,"minuter")).replace(",",".");
      if(m&&p&&!g(r,"resultat").trim()){m.gkd=uniq([...(m.gkd||[]),p.id]);return}
      if(!m||!p||!rm){W(line,"målvaktsrad utan match, nummer eller räddningar hoppades över","maalivahtirivi ilman ottelua, numeroa tai torjuntoja ohitettiin");return}
      (m.gk=m.gk||[]).push({pid:p.id,sv:rm[1]==="x"?null:Number(rm[1]),ga:Number(rm[2]),w:g(r,"pos").toUpperCase()==="V"?1:0,sec:mn===""?null:Math.round((Number(mn)||0)*60)});
    }else if(t==="summa"){
      const m=s._mk.get(g(r,"match")),p=find(s,g(r,"nr")),rm=g(r,"resultat").match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if(!m||!p||!rm){W(line,"spelarsumma utan match eller nummer hoppades över","pelaajan summa ilman ottelua tai numeroa ohitettiin");return}
      (m.box=m.box||[]).push({pid:p.id,g:Number(rm[1]),a:Number(rm[2]),u:Number(g(r,"minuter"))||0});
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

