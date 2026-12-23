/* ---------- klick och inmatning ---------- */
document.addEventListener("click",ev=>{
  const el=ev.target.closest("[data-a]");if(!el)return;
  const a=el.dataset.a,d=el.dataset;
  if(a==="stay")return;
  if(a==="closesheet"&&ev.target.closest(".sheet")&&!ev.target.closest("button[data-a=closesheet]"))return;
  const s=cur(),e=S.ev,f=S.mform;
  switch(a){
    case"lang":LANG=d.v;LS.set("lang",LANG);render(true);break;
    case"adv-on":S.adv=true;LS.set("adv",true);toast(T("Avancerad analys är påslagen. Stängs av under Inställningar.","Edistynyt analytiikka on käytössä. Voit poistaa sen Asetuksista."));render(true);break;
    case"info":infoShow(d.k,d.m);break;
    case"info-x":S.info=null;render(true);break;
    case"pen-x":S.penX.has(d.k)?S.penX.delete(d.k):S.penX.add(d.k);render(true);break;
    case"excl-open":S.exclOpen=true;render(true);break;
    case"excl-x":S.exclOpen=false;render(true);break;
    case"excl-t":S.excl.has(d.id)?S.excl.delete(d.id):S.excl.add(d.id);render(true);break;
    case"excl-all":S.excl.clear();render(true);break;
    case"up-all":S.allUp=!S.allUp;render(true);break;
    case"up-open":go(()=>{S.up=Number(d.i)});break;
    case"up-back":go(()=>{S.up=null});break;
    case"ics-one":{const g=upcoming()[Number(d.i)];if(g)icsExport([g],`${(s.lag||"match").replace(/\W+/g,"_")}_${g.date}.ics`);break}
    case"ics-all":icsExport(upcoming(),`${(s.lag||"lag").replace(/\W+/g,"_")}_spelschema.ics`);break;
    case"install":if(installEvt){installEvt.prompt();installEvt.userChoice.finally(()=>{installEvt=null;render(true)})}break;
    case"tab":go(()=>{S.pid=null;S.mfrom=null;S.fp=null;S.fpFrom=null;if(S.tab===d.v&&d.v==="matcher"){setMid(null);S.ev=null;S.mform=null}if(S.tab!==d.v)S.link=null;S.tab=d.v;LS.set("tab",S.tab);S.shot=false;S.up=null;S.edit=null;S.csvText=null;S.sheet=false;S.info=null;S.exclOpen=false});break;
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
      boxToEvents(s,m);s.tpSkip.push(m.gid);m.xgid=m.gid;delete m.gid;delete m.nores;S.ev=null;
      toast(T("Matchen är bortkopplad och kan nu ändras fritt.","Ottelu on irrotettu, ja sitä voi nyt muokata vapaasti."));changed(false);break}
    case"m-box":{const m=matchOf(S.mid);if(!m||!m.gid||S.sync||!confirmTwice("b:"+m.id))break;S.confirm=null;S.ev=null;tpSync(false,false,m.id);break}
    case"mf-edit":go(()=>{const m=matchOf(S.mid);if(m&&!locked(m)){const r=Array.isArray(m.res)?m.res:["",""];S.mform={id:m.id,date:m.date||"",opp:m.opp||"",type:mtype(m),sel:m.players.slice(),gk:Array.isArray(m.gkd)?m.gkd.slice():m.players.filter(id=>(pById(id)||{}).pos==="MV"),rf:r[0],ra:r[1]}}S.ev=null});break;
    case"mf-cancel":go(()=>{S.mform=null});break;
    /* Målvakter (positionen MV) väljs som målvakt i matchen direkt, och kan ändras */
    case"mf-tog":if(f.sel.includes(d.id)){f.sel=f.sel.filter(x=>x!==d.id);f.gk=f.gk.filter(x=>x!==d.id)}else{f.sel=f.sel.concat(d.id);if((pById(d.id)||{}).pos==="MV")f.gk=uniq(f.gk.concat(d.id))}render(true);break;
    case"mf-all":f.sel=vis().map(p=>p.id);f.gk=uniq([...f.gk,...vis().filter(p=>p.pos==="MV").map(p=>p.id)]);render(true);break;
    case"mf-lu":lineupFill();break;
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
    case"tp-unlink":if(!confirmTwice("tpunlink"))break;delete s.tp;delete s.tpNext;delete s.tpAt;delete s.tpNores;delete s.tpTable;delete s.tpSeries;delete s.tpSerFp;delete s.tpSerN;s.matches.forEach(m=>{if(m.gid){m.xgid=m.gid;delete m.gid;delete m.nores}});toast(T("Säsongen är bortkopplad från tulospalvelu.","Kauden yhteys tulospalveluun on poistettu."));changed(false);break;
    case"lk-new":openLink("new");break;
    case"lk-link":openLink("link");break;
    case"lk-pick":lagPick(d.ssid,d.tid);break;
    case"lk-unpick":go(()=>{const L=S.link;if(L){L.pick=null;L.tid="";L.ssid="";L.teams=[]}});break;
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
  else if(t.id==="lk-q"&&S.link){S.link.q=t.value;const r=document.getElementById("lk-res");if(r)r.innerHTML=lagHits(S.link)}
  else if(t.id==="fp-q"){S.q=t.value;const r=document.getElementById("fp-res");if(r)r.innerHTML=searchHtml()}
});
document.addEventListener("change",async ev=>{
  const t=ev.target;
  if(t.id==="topn"){if(t.value==="all0"){S.top="alla";S.hide=false}else{S.top=t.value;S.hide=true}LS.set("top",S.top);LS.set("hide",S.hide);t.blur();render(true)}
  else if(t.id==="f-pos"){S.fpos=t.value;LS.set("fpos",S.fpos);t.blur();render(true)}
  else if(t.id==="sf-pos"){S.sfpos=t.value;LS.set("sfpos",S.sfpos);t.blur();render(true)}
  else if(t.id==="brk-lv"){S.brkLv=t.value;LS.set("brklv",S.brkLv);t.blur();render(true)}
  else if(t.id==="brk-s"){S.brkS=t.value;t.blur();render(true)}
  else if(t.id==="f-sit"){S.fsit=t.value;LS.set("fsit",S.fsit);t.blur();render(true)}
  else if(t.id==="f-type"){S.ftype=t.value;LS.set("ftype",S.ftype);t.blur();render(true)}
  else if(t.id==="f-per"){S.fper=t.value;LS.set("fper",S.fper);t.blur();render(true)}
  else if(t.id==="hide"){S.hide=t.checked;LS.set("hide",S.hide);t.blur();render(true)}
  else if(t.id==="sown"){S.sown=t.checked;LS.set("sown",S.sown);t.blur();render(true)}
  else if(t.id==="steam"){S.sown=t.value==="own";S.steam=S.sown?"":t.value;LS.set("sown",S.sown);t.blur();render(true)}
  else if(t.id==="car-scope"){S.carScope=t.value;LS.set("carscope",S.carScope);t.blur();render(true)}
  else if(t.id==="clip-per"){S.clipPer=t.value;LS.set("clipper",S.clipPer);t.blur();render(true)}
  else if(t.id==="adv-toggle"){S.adv=t.checked;LS.set("adv",S.adv);render(true)}
  else if(t.id==="pm-toggle"){cur().pm=t.checked;toast(t.checked?T("+/- är påslaget.","+/- on käytössä."):T("+/- är avstängt. Inmatad data sparas ändå.","+/- ei ole käytössä. Kirjatut tiedot säilyvät."));changed(false)}
  else if(t.id==="mf-type"&&S.mform){S.mform.type=t.value;t.blur()}
  else if(t.id==="mflt-p"){S.mflt={...(S.mflt||{}),p:t.value};t.blur();render(true)}
  else if(t.id==="ev-min"){if(S.ev)S.ev.min=Number(t.value)||0;t.blur();render(true)}
  else if(/^mf-(date|opp|rf|ra)$/.test(t.id)){t.blur()}
  else if(t.id!=="lk-q"&&/^lk-/.test(t.id)&&S.link){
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
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&(S.info||S.exclOpen)){S.info=null;S.exclOpen=false;render(true)}});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){checkUpdate();autoSync()}});
/* Äldre versioner räknade även inställningar som osparade ändringar: nollställ om ingen egen data finns */
if(D.changes&&!ownData()){D.changes=0;persist()}
sync();render(true);
setTimeout(autoSync,800);
setTimeout(updLoop,1500);
