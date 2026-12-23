/* ---------- sök lag när ett lag läggs till ----------
   Workerns lagregister (teams, fylls av det nattliga jobbet) har alla lag med serie, förening och ort. Hela
   listan hämtas en gång per säsong och besök, och sökningen görs här i appen. Finns listan inte (ingen
   databas, eller en säsong som inte hunnit läsas in) visas bara valen nivå → distrikt → serie → lag som förut. */
const TEAMS=new Map(); /* säsong → {busy} eller {list:[{ssid,lv,sn,tid,n,club,town,x,c,nc}]} */
const fold=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
/* Orter med olika namn på svenska och finska: söker man på det ena hittas det andra */
const TOWNS="vasa=vaasa,malax=maalahti,narpes=narpio,korsholm=mustasaari,kristinestad=kristiinankaupunki,jakobstad=pietarsaari,karleby=kokkola,nykarleby=uusikaarlepyy,terjarv=teerijarvi,kronoby=kruunupyy,lappo=lapua,alavo=alavus,kasko=kaskinen,laihela=laihia,abo=turku,pargas=parainen,s t karins=kaarina,reso=raisio,nadendal=naantali,helsingfors=helsinki,esbo=espoo,vanda=vantaa,grankulla=kauniainen,kyrkslatt=kirkkonummi,sibbo=sipoo,borga=porvoo,lovisa=loviisa,raseborg=raasepori,lojo=lohja,hyvinge=hyvinkaa,kervo=kerava,traskanda=jarvenpaa,tusby=tuusula,tammerfors=tampere,bjorneborg=pori,raumo=rauma,tavastehus=hameenlinna,lahtis=lahti,villmanstrand=lappeenranta,fredrikshamn=hamina,nyslott=savonlinna,uleaborg=oulu,brahestad=raahe,tornea=tornio,mariehamn=maarianhamina".split(",").map(p=>p.split("=").map(fold));
/* Hallar som heter efter stadsdelen eller en förkortning (första ordet) → orten */
const RINKS=new Map(Object.entries({Helsinki:"kivikko paloheina vuosaari kaarela myllypuro salmisaari oulunkyla pirkkola toolo",Espoo:"matinkyla espoonlahti laaksolahti leppavaara tapiola",Vantaa:"tikkurila myyrmaki",
  Tampere:"hervanta hakametsa haka tesoma sentteri",Turku:"artukainen varissuo kupittaa",Hämeenlinna:"hakio hml",Lahti:"laune",Oulu:"linnanmaa raksila jaali",Jyväskylä:"killeri jkl tikkakoski",Rovaniemi:"lappi",
  Rauma:"raumatk",Lappeenranta:"lpr",Kuopio:"lippumaki toivala",Pori:"patajunnuareena",Kouvola:"kuusankoski inkeroinen valkeala",Tuusula:"hyryla kellokoski",Nurmijärvi:"klaukkala",Vihti:"nummela",Sastamala:"vammala"})
  .flatMap(([c,l])=>l.split(" ").map(r=>[r,c])));
function teamIndex(series){
  const L=(series||[]).flatMap(([ssid,lv,sn,t])=>t.map(([tid,n,club,hall])=>({ssid,lv,sn,tid,n,club,hall,town:RINKS.get(fold(hall).split(" ")[0])||hall})));
  /* I turneringar (U9–U10) spelar lagen "hemma" lite var som helst: då gäller föreningens vanligaste ort */
  const C=new Map();L.forEach(t=>{if(t.town&&t.club){const m=C.get(t.club)||C.set(t.club,new Map()).get(t.club);m.set(t.town,(m.get(t.town)||0)+1)}});
  C.forEach((m,c)=>{const [e]=[...m].sort((a,b)=>b[1]-a[1]),n=[...m.values()].reduce((x,y)=>x+y,0);C.set(c,e[1]>n/2?e[0]:"")});
  L.forEach(t=>{
    const own=t.town;t.town=C.get(t.club)||own;
    let x=" "+fold([t.n,t.club,t.town,own===t.town?t.hall:"",t.lv,t.sn].join(" "));
    TOWNS.forEach(([a,b])=>{if(x.includes(" "+a))x+=" "+b;else if(x.includes(" "+b))x+=" "+a});
    t.x=x+" ";t.c=x.replace(/ /g,"");t.nc=fold(t.n).replace(/ /g,"");
  });
  return L;
}
async function teamsLoad(season){
  season=Number(season);const o=TEAMS.get(season);
  if(o&&(o.busy||o.list.length))return;
  TEAMS.set(season,{busy:1,list:[]});
  let list=[];try{list=teamIndex((await tp("teams",{season})).series)}catch(e){}
  TEAMS.set(season,{list});
  if(!S.link||Number(S.link.season)!==season||!list.length)return;
  lkRender();
}
const lagSearchOn=L=>{const o=TEAMS.get(Number(L.season));return !!(o&&o.list.length)};
/* Ritar om kortet när något hämtats, utan att den som skriver i sökrutan tappar markören */
function lkRender(){
  const a=document.activeElement,q=a&&a.id==="lk-q"?[a.selectionStart,a.selectionEnd]:null;
  render(true);
  const n=q&&document.getElementById("lk-q");if(n){n.focus({preventScroll:true});try{n.setSelectionRange(q[0],q[1])}catch(e){}}
}
/* Alla ord ska finnas, i valfri ordning: början av ett ord i lag, förening, ort, nivå eller serie ("u13", "13",
   "3b"), eller mitt i ("skiekko" hittar S-Kiekko). Namnträffar först, sedan yngst till äldst. */
function lagFind(list,q){
  const W=fold(q).replace(/\b([un]) (?=\d)/g,"$1").split(" ").filter(Boolean);
  if(W.join("").length<2)return [];
  /* En ensam bokstav ("S-Kiekko") måste vara ett eget ord, utom sist, där användaren kanske inte skrivit klart */
  const last=W[W.length-1],hit=(t,w)=>t.x.includes(" "+w+(w.length<2&&w!==last?" ":""))||(/^\d\d?$/.test(w)&&(t.x.includes(" u"+w)||t.x.includes(" n"+w)))||(w.length>3&&t.c.includes(w));
  const names=W.filter(w=>!/^[un]?\d+$/.test(w)),nq=names.join("");
  const score=t=>!nq||t.nc===nq?0:t.nc.startsWith(nq)?1:names.every(w=>(" "+fold(t.n)).includes(" "+w))?2:3;
  return list.filter(t=>W.every(w=>hit(t,w))).map(t=>({t,s:score(t),a:levelAge(t.lv)||99}))
    .sort((a,b)=>a.s-b.s||a.a-b.a||a.t.sn.localeCompare(b.t.sn,"fi",{numeric:true})||a.t.n.localeCompare(b.t.n,"fi")).map(x=>x.t);
}
const clubTxt=c=>String(c||"").replace(/[\s,]+(ry|rf|r\.y\.|r\.f\.)\.?(?=\s|$)/gi,"").toLowerCase().replace(/(^|[\s\-/(])(\S)/g,(m,a,b)=>a+b.toUpperCase()).trim();
const serTxt=t=>fold(t.sn).includes(fold(t.lv))||/^[un]\d/.test(fold(t.sn))?t.sn:t.lv+", "+t.sn;
const lagRow=t=>`<div class="lm"><b>${esc(t.n)}</b><small>${esc([serTxt(t),t.town].filter(Boolean).join(" · "))}</small>${t.club?`<small>${esc(clubTxt(t.club))}</small>`:""}</div>`;
const lagHave=(L,t)=>D.seasons.find(s=>s.tp&&Number(s.tp.season)===Number(L.season)&&s.tp.ssid===t.ssid&&s.tp.tid===t.tid);
function lagHits(L){
  const o=TEAMS.get(Number(L.season)),q=L.q||"";
  if(!o||fold(q).replace(/ /g,"").length<2)return `<p class="note info1">${T("Skriv lagets namn, föreningen eller orten, gärna med åldersgrupp.","Kirjoita joukkueen, seuran tai paikkakunnan nimi, halutessasi myös ikäluokka.")}</p>`;
  const R=lagFind(o.list,q),max=30;
  if(!R.length)return `<p class="note info1">${T("Inga lag hittades. Prova ett kortare namn eller utan åldersgrupp, eller välj via serien nedan.","Joukkueita ei löytynyt. Kokeile lyhyempää nimeä tai ilman ikäluokkaa, tai valitse sarjan kautta alta.")}</p>`;
  return `<div class="list">${R.slice(0,max).map(t=>`<button class="li" data-a="lk-pick" data-ssid="${t.ssid}" data-tid="${t.tid}">${lagRow(t)}${lagHave(L,t)?`<span class="tag">${T("Finns redan","Lisätty jo")}</span>`:ic("chev","chev")}</button>`).join("")}</div>`
    +(R.length>max?`<p class="note info1">${T(`${R.length-max} lag till. Skriv åldersgrupp eller serie för att begränsa.`,`Vielä ${R.length-max} joukkuetta. Rajaa hakua ikäluokalla tai sarjalla.`)}</p>`:"");
}
/* Sökrutan, och valen via nivå och serie (sel) under den. Utan lagregister bara valen. */
function lagSearch(L,season,sel){
  if(!lagSearchOn(L))return `<div class="fields">${season}${sel}</div>`;
  if(L.pick)return `<div class="list"><div class="li">${lagRow(L.pick)}<button class="btn small" data-a="lk-unpick">${T("Ändra","Vaihda")}</button></div></div>`;
  return `<div class="fields"><label class="wide">${T("Sök lag","Hae joukkuetta")}<input class="in" id="lk-q" type="search" autocomplete="off" value="${esc(L.q||"")}" placeholder="${T("t.ex. MIF U13 eller Seinäjoki","esim. MIF U13 tai Seinäjoki")}"></label>${season}</div>
    <div id="lk-res" style="margin:12px 0">${lagHits(L)}</div>
    <details${op("lkman",!!L.level)}><summary>${T("Välj via nivå och serie","Valitse tason ja sarjan kautta")}</summary><div class="fields">${sel}</div></details>`;
}
/* Valt lag: ett nytt lag läggs till direkt (eller öppnas om det redan finns). Byter man lag visas först vad som händer. */
function lagPick(ssid,tid){
  const L=S.link,o=L&&TEAMS.get(Number(L.season)),t=o&&o.list.find(x=>x.ssid===Number(ssid)&&x.tid===Number(tid));
  if(!t)return;
  const h=lagHave(L,t);
  if(h){sid=h.id;LS.set("sid",sid);S.link=null;S.pid=null;S.fp=null;setMid(null);sync();render(true);return}
  Object.assign(L,{pick:t,ssid:t.ssid,tid:t.tid,subName:t.sn,serieId:0,teams:[{TeamID:t.tid,TeamAbbrv:t.n}]});
  if(L.mode==="new")return linkSave();
  render(true);
}
