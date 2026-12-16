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
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.1" stroke-width="2.6"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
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

