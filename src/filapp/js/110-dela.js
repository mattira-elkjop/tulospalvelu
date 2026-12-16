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
