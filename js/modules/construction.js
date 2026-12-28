import {acquisitionCandidates,trackerStatus,acquiredDuring} from "../core/tracker_lifecycle.js";
import {REVIEW_MODULES,previousWeek,reviewRange,previousRange,reviewData,buildAdvice,decideAdvice,undoAdvice} from "../core/progression.js";
import {escapeHtml as e,todayISO,formatDate,openModal,closeModal} from "../core/ui.js";
import {getModuleActivationState} from "../core/modules.js";
import {progressFor} from "./objectives.js";
import {DOMAINS,MONTHS,LINK_TYPES,defaultYear,loadYear,saveYear,loadConstructionData,buildMetrics,scoreFor,summarize,monthGrid,periodFor} from "../core/construction.js";

const tabs=[["vision","Vision"],["balance","Équilibre"],["rhythm","Régularité"],["review","Bilans"]];
const pad=n=>String(n).padStart(2,"0");
const monthKey=(y,m)=>y+"-"+pad(m+1);
const monthName=m=>MONTHS[m];
const nav=r=>window.dispatchEvent(new CustomEvent("myhub:navigate",{detail:r}));
const duration=n=>{const m=Math.round(n);return Math.floor(m/60)+" h "+pad(m%60);};
const labelFor=o=>o?.title||o?.name||o?.exerciseName||o?.sport||"Sans titre";
const dateLabel=d=>d?formatDate(d):"Sans échéance";
const point=(i,r)=>[100+r*Math.sin(i*Math.PI/4),100-r*Math.cos(i*Math.PI/4)];
const points=r=>DOMAINS.map((_,i)=>point(i,r).join(",")).join(" ");
function radar(values){
 const all=DOMAINS.every(d=>values[d.id]!==undefined);
 return '<svg class="arc-radar" viewBox="0 0 200 200" role="img" aria-label="Roue de vie : '+(all?"8 domaines évalués":"évaluation partielle")+'">'+
 [16,32,48,64,80].map(r=>'<polygon points="'+points(r)+'" fill="none" stroke="var(--border)" stroke-width="1"/>').join("")+
 DOMAINS.map((_,i)=>{const [x,y]=point(i,80);return '<line x1="100" y1="100" x2="'+x+'" y2="'+y+'" stroke="var(--border)"/>';}).join("")+
 (all?'<polygon points="'+DOMAINS.map((d,i)=>point(i,values[d.id]*8).join(",")).join(" ")+'" fill="#22c55e" fill-opacity=".18" stroke="#16a34a" stroke-width="2.5"/>':"")+
 DOMAINS.map((d,i)=>{const [x,y]=point(i,values[d.id]*8),[lx,ly]=point(i,92);return (values[d.id]!==undefined?'<circle cx="'+x+'" cy="'+y+'" r="3.5" fill="'+d.color+'"/>':"")+'<text x="'+lx+'" y="'+(ly+4)+'" fill="var(--text)" font-size="12" font-weight="700" text-anchor="middle">'+d.icon+'</text>';}).join("")+'</svg>';
}
let serial=0,remember={year:null,tab:"vision"};
export function prepareConstructionReview(){remember={year:Number(previousWeek(todayISO()).start.slice(0,4)),tab:"review"};}
export async function renderConstruction(container){
 const seq=++serial,alive=()=>seq===serial&&document.documentElement.dataset.route==="construction";
 const today=todayISO();
 let year=remember.year??defaultYear(today),tab=remember.tab,month=Number(today.slice(0,4))===year?Number(today.slice(5,7))-1:0,anchor=previousWeek(today).start,kind="week",metric="tracker",selected="",state,data,days,active,busy=false,notice="";
 container.innerHTML='<div class="arc"><p>Chargement de Construction Arc…</p></div>';
 try{[data,state,active]=await Promise.all([loadConstructionData(),loadYear(year),getModuleActivationState()]);days=buildMetrics(data,today);active=new Set(active.activeIds);}
 catch(err){if(alive())container.innerHTML='<div class="arc"><p>Impossible de charger les données. Réouvre le module.</p></div>';console.error(err);return;}
 if(!alive())return;
 const find=l=>data[l.type]?.find(o=>String(o.id)===l.id);
 const routeFor=t=>t==="sportGoals"?"sport":t;
 function linked(l){
  const o=find(l);if(!o)return '<div class="arc-link"><span>Élément supprimé</span></div>';
  const progress=l.type==="objectives"?progressFor(o,data.objectiveMilestones):null;
  const route=routeFor(l.type);
  return '<button class="arc-link" type="button" data-go="'+route+'" '+(!active.has(route)?"disabled":"")+'><span>'+e(labelFor(o))+'<small>'+e(LINK_TYPES[l.type])+' · '+e(o.targetDate||o.deadline?dateLabel(o.targetDate||o.deadline):o.status==="completed"?"Terminé":"Suivi")+'</small></span><b>'+ (progress!==null?progress+" %":active.has(route)?"›":"Inactif")+'</b></button>';
 }
 function vision(){
  return '<section class="arc-hero"><div><p>MON CAP '+year+'</p><h2>'+e(state.vision.trim()||"Construire mon année")+'</h2><button class="arc-primary" data-edit="cap">Définir mon cap</button></div><span class="arc-symbol" aria-hidden="true">∞</span></section>'+
  '<div class="arc-heading"><h3>Mes domaines de vie</h3><span>'+DOMAINS.filter(d=>state.domains[d.id].vision.trim()||state.domains[d.id].links.length).length+' / '+DOMAINS.length+' définis</span></div><div class="arc-domains">'+
  DOMAINS.map(d=>{const v=state.domains[d.id];return '<article class="arc-card arc-domain" style="--domain:'+d.color+'"><div class="arc-domain-top"><span class="arc-icon">'+d.icon+'</span><button class="arc-quiet" data-edit="'+d.id+'" aria-label="Modifier '+e(d.name)+'">✎</button></div><h3>'+e(d.name)+'</h3><p class="arc-vision-text">'+e(v.vision||"À définir")+'</p>'+v.links.map(linked).join("")+'</article>';}).join("")+'</div>';
 }
 function balance(){
  const k=monthKey(year,month),r=state.ratings[k]||{values:{},note:""},prev=month>0?state.ratings[monthKey(year,month-1)]?.values||{}:{},vals=Object.values(r.values),average=vals.length?(vals.reduce((a,b)=>a+b,0)/vals.length).toLocaleString("fr-FR",{maximumFractionDigits:1}):"—";
  return '<div class="arc-toolbar"><label>Mois <select id="arc-month">'+MONTHS.map((m,i)=>'<option value="'+i+'" '+(i===month?"selected":"")+'>'+m+'</option>').join("")+'</select></label><button class="arc-primary" data-rate>Évaluer</button></div>'+
  '<article class="arc-card arc-wheel"><div><p>Mon équilibre · '+monthName(month)+'</p><div class="arc-big">'+average+' <small>/ 10</small></div><p>'+vals.length+' / 8 domaines évalués</p></div>'+radar(r.values)+'</article>'+
  '<div class="arc-card arc-ratings">'+DOMAINS.map(d=>{const val=r.values[d.id],old=prev[d.id],diff=val!==undefined&&old!==undefined?val-old:null;return '<div class="arc-rating"><span>'+d.icon+' '+e(d.name)+'</span><div class="arc-bar"><i style="width:'+(val??0)*10+'%;background:'+d.color+'"></i></div><b>'+ (val??"—")+'</b><small>'+ (diff===null?"":diff>0?"+"+diff:diff===0?"=":diff)+'</small></div>';}).join("")+'</div>'+
  '<article class="arc-card"><h3>Ma réflexion</h3><p class="arc-vision-text">'+e(r.note||"Aucune note pour ce mois.")+'</p></article><p class="arc-muted">Les notes sont personnelles. La moyenne utilise seulement les domaines évalués. Les écarts comparent les notes au mois précédent, domaine par domaine.</p>';
 }
 function dayValue(d){const v=days.get(d);return metric==="tracker"?scoreFor(v):v?.[metric]||0;}
 function dayText(d){const v=dayValue(d);return metric==="tracker"?v===null?"Non renseigné":v+" % ("+days.get(d).yes+" oui / "+days.get(d).no+" non)":v+" "+(metric==="sport"?"séance(s) terminée(s)":"tâche(s) terminée(s)");}
 function rhythm(){
  const report=summarize(days,{start:year+"-01-01",end:year+"-12-31"},today);
  return '<div class="arc-toolbar"><label>Indicateur <select id="arc-metric">'+[["tracker","Tracker"],["sport","Sport"],["tasks","Tâches"]].map(([k,n])=>'<option value="'+k+'" '+(metric===k?"selected":"")+'>'+n+'</option>').join("")+'</select></label></div>'+
  '<article class="arc-card"><div class="arc-big">'+(metric==="tracker"?report.score==null?"—":report.score+" %":report[metric])+'</div><p>'+ (metric==="tracker"?report.trackedDays+" jours renseignés sur "+report.elapsed+" écoulés":report.elapsed?"Total enregistré en "+year:"Année à venir")+'</p><div class="arc-legend"><span><i class="arc-day arc-missing"></i>'+ (metric==="tracker"?"Non renseigné":"Futur")+'</span><span><i class="arc-day arc-zero"></i>0</span><span><i class="arc-day arc-mid"></i>Moyen</span><span><i class="arc-day arc-high"></i>Élevé</span></div></article>'+
  '<div class="arc-months">'+MONTHS.map((m,i)=>{const g=monthGrid(year,i);return '<article class="arc-card arc-month"><h3>'+m+'</h3><div class="arc-calendar">'+["L","M","M","J","V","S","D"].map(x=>'<small>'+x+'</small>').join("")+'<span></span>'.repeat(g.offset)+g.days.map(d=>{const future=d>today,v=dayValue(d),level=future||v===null?"missing":v===0?"zero":v>=(metric==="tracker"?80:3)?"high":v>=(metric==="tracker"?50:2)?"mid":"low";return '<button type="button" class="arc-day arc-'+level+(selected===d?" arc-selected":"")+'" data-day="'+d+'" aria-label="'+e(dateLabel(d)+" : "+(future?"À venir":dayText(d)))+'" '+(future?"disabled":"")+'>'+Number(d.slice(-2))+'</button>';}).join("")+'</div></article>';}).join("")+'</div>'+
  '<article class="arc-card" id="arc-day-detail" aria-live="polite">'+(selected?'<strong>'+e(dateLabel(selected))+'</strong><p>'+e(dayText(selected))+'</p>':"<p>Sélectionne un jour pour voir son résultat.</p>")+'</article><p class="arc-muted">Calcul basé sur les données enregistrées. Les réglages actuels du Tracker s’appliquent à l’historique ; les N/A et réponses manquantes ne sont pas notés. Pour le sport et les tâches, zéro signifie aucune réalisation enregistrée.</p>';
 }
 const advice=()=>buildAdvice(data,active,today);
 async function reloadReview(){data=await loadConstructionData();days=buildMetrics(data,today);draw();}
 function review(){
  const range=reviewRange(anchor,kind),r=reviewData(data,range,today),prev=reviewData(data,previousRange(range,kind,today),today);
  const items=[
   ["tracker",r.score===null?"—":r.score+" %",r.expected?r.answered+" / "+r.expected+" saisies attendues (jours terminés)":"Pas de calendrier historique fiable",r.score,prev.score],
   ["sport",r.sport,duration(r.sportMinutes)+(r.planned?" · "+r.plannedDone+"/"+r.planned+" prévues validées":""),r.sport,prev.sport],
   ["tasks",r.tasks,r.dueDone+" / "+r.due+" échéances réalisées à la fin de la période",r.tasks,prev.tasks],
   ["timeclock",duration(r.workMinutes),"Temps pointé",null,null],
   ["learning",duration(r.learning),"Temps enregistré",null,null],
   ["objectives",r.objectives,"Objectifs terminés",r.objectives,prev.objectives]
  ];
  const list=advice(),history=(data.moduleData||[]).filter(x=>x.type==="advice"&&x.module==="construction").sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const latest=previousWeek(today).start;
  return '<div class="arc-toolbar arc-review-controls"><label>Vue <select id="arc-kind">'+[["week","Semaine"],["month","Mois"],["year","Année"]].map(([k,n])=>'<option value="'+k+'" '+(kind===k?"selected":"")+'>'+n+'</option>').join("")+'</select></label><label>Date <input id="arc-anchor" type="date" value="'+anchor+'"></label><button class="arc-quiet" data-latest>Dernière semaine</button></div>'+
  '<article class="arc-card arc-period"><h3>'+e(dateLabel(range.start))+' – '+e(dateLabel(range.end))+'</h3><p>'+(r.elapsed?r.elapsed+" jour(s) écoulé(s)"+(range.end>=today?" · période en cours":""):"Période à venir")+'</p></article><div class="arc-domains">'+items.filter(([id])=>active.has(id)).map(([id,value,sub,current,old])=>'<article class="arc-card"><h3>'+REVIEW_MODULES.find(m=>m[0]===id)[1]+'</h3><div class="arc-big">'+e(r.elapsed?value:"—")+'</div><p>'+e(sub)+'</p>'+(r.elapsed&&prev.elapsed&&current!=null&&old!=null&&(current||old)?'<small>Précédent : '+old+(id==="tracker"?" %":"")+' · '+(current-old>0?"+":"")+(current-old)+(id==="tracker"?" pts":"")+'</small>':"")+'</article>').join("")+'</div>'+
  '<p class="arc-muted">Comparaison avec la période précédente, à durée écoulée comparable. Les N/A sont renseignés mais exclus du taux de réussite. Les habitudes sans date de création fiable ne sont pas comptées dans les oublis. Les statuts datés sont respectés ; les autres réglages actuels s’appliquent à l’historique.</p>'+
  (active.has("tracker")?'<article class="arc-card"><h3>Habitudes acquises</h3><div class="arc-big">'+r.acquired+'</div><p>Archivées comme acquises pendant cette période.</p><p>'+((data.trackerItems||[]).filter(i=>i.type==="habit"&&trackerStatus(i)==="active").length)+' habitudes en cours actuellement.</p></article>':"")+
  (active.has("tracker")&&acquisitionCandidates(data.trackerItems||[],data.trackerEntries||[],today).length?'<article class="arc-card"><h3>Habitudes peut-être acquises</h3>'+acquisitionCandidates(data.trackerItems||[],data.trackerEntries||[],today).map(x=>'<p>'+e(x.item.name)+' · '+x.yes+'/'+(x.yes+x.no)+' réponses positives.</p>').join("")+'<p>Tu peux les archiver dans Tracker → Configuration si elles sont devenues naturelles.</p><button class="arc-quiet" data-go="tracker">Ouvrir Tracker</button></article>':"")+
  '<h3>Conseils pour la semaine</h3><p class="arc-muted">À partir du '+e(dateLabel(latest))+' et des échéances actuelles. Rien ne change sans ton accord.</p>'+
  (list.length?list.map((a,i)=>'<article class="arc-card"><h3>'+e(a.title)+'</h3><p>'+e(a.reason)+'</p><p><strong>'+e(a.proposal.title||a.target?.title||"")+'</strong> · '+e(dateLabel(a.proposal.date))+'</p><div class="arc-advice-actions"><button class="arc-primary" data-advice="'+i+'">Voir et valider</button><button class="arc-quiet" data-defer="'+i+'">Plus tard</button><button class="arc-quiet" data-ignore="'+i+'">Ignorer</button></div></article>').join(""):'<article class="arc-card"><p>Aucun conseil prioritaire non traité pour cette semaine.</p></article>')+
  '<details class="arc-card"><summary>Historique des décisions ('+history.length+')</summary>'+history.slice(0,30).map((h,i)=>'<div class="arc-history"><strong>'+e(h.title)+'</strong><p>'+e(({accepted:"Validé",ignored:"Ignoré",postponed:"Reporté",undone:"Annulé"})[h.status]||h.status)+' · '+e(dateLabel(h.week))+'</p>'+(h.status==="accepted"?'<p>'+e(h.before?.targetDate||h.before?.dueDate||"Nouvel élément")+' → '+e(h.after?.targetDate||h.after?.dueDate||"")+'</p><button class="arc-quiet" data-undo="'+i+'">Annuler cette action</button>':"")+'</div>').join("")+'</details>';
 }
 async function handleAdvice(a,status,proposal=a.proposal){
  try{const actual=await getModuleActivationState();if(!actual.activeIds.includes(a.source))throw Error("Le module n’est plus actif.");await decideAdvice(a,status,proposal,today);notice=status==="accepted"?"Action enregistrée.":status==="postponed"?"Conseil reporté : réévalué la semaine prochaine.":"Conseil ignoré pour cette semaine.";await reloadReview();}catch(err){notice=err.message;draw();}
 }
 function confirmAdvice(a){
  openModal('<div class="arc arc-modal"><div class="modal-head"><h2>'+e(a.title)+'</h2><button class="icon-btn" id="arc-advice-close">×</button></div><p>'+e(a.reason)+'</p><p>Avant : '+e(a.type==="deadline"?a.target.targetDate:a.type==="reschedule"?a.target.dueDate:"Aucun élément créé")+'</p><form id="arc-advice-form">'+(a.proposal.title?'<label>Nom <input name="title" maxlength="'+(a.type==="milestone"?120:160)+'" required value="'+e(a.proposal.title)+'"></label>':"")+'<label>Nouvelle date <input type="date" name="date" min="'+today+'" required value="'+a.proposal.date+'"></label><button class="arc-primary" type="submit">Confirmer la modification</button></form></div>');
  const root=document.getElementById("modal-root");root.querySelector("#arc-advice-close").onclick=closeModal;
  root.querySelector("#arc-advice-form").onsubmit=async ev=>{ev.preventDefault();const fd=new FormData(ev.target);closeModal();await handleAdvice(a,"accepted",{date:fd.get("date"),title:fd.get("title")});};
 }
 function draw(){
  if(!alive())return;remember={year,tab};
  container.innerHTML='<section class="arc"><header class="arc-header"><div><h2>Construction Arc</h2><p>Ma progression, une année à la fois.</p></div><div class="arc-year"><button data-year="-1" aria-label="Année précédente" '+(busy||year<=2000?"disabled":"")+'>‹</button><strong>'+year+'</strong><button data-year="1" aria-label="Année suivante" '+(busy||year>=2100?"disabled":"")+'>›</button></div></header>'+
  '<nav class="arc-tabs" aria-label="Vues Construction Arc">'+tabs.map(([id,n])=>'<button data-tab="'+id+'" aria-pressed="'+(tab===id)+'" '+(busy?"disabled":"")+'>'+n+'</button>').join("")+'</nav>'+
  (notice?'<p role="status" class="arc-notice">'+e(notice)+'</p>':"")+'<div class="arc-content">'+({vision,balance,rhythm,review}[tab]())+'</div></section>';
  container.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;notice="";draw();});
  container.querySelectorAll("[data-year]").forEach(b=>b.onclick=async()=>{if(busy)return;busy=true;const next=year+Number(b.dataset.year);draw();try{const loaded=await loadYear(next);if(!alive())return;year=next;state=loaded;month=year===Number(today.slice(0,4))?Number(today.slice(5,7))-1:0;anchor=today.startsWith(String(year))?today:year+"-01-01";selected="";notice="";}catch{notice="Impossible de charger cette année.";}finally{busy=false;draw();}});
  container.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>nav(b.dataset.go));
  container.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editVision(b.dataset.edit));
  const rate=container.querySelector("[data-rate]");if(rate)rate.onclick=editRating;
  const m=container.querySelector("#arc-month");if(m)m.onchange=()=>{month=Number(m.value);draw();};
  const met=container.querySelector("#arc-metric");if(met)met.onchange=()=>{metric=met.value;selected="";draw();};
  container.querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>{selected=b.dataset.day;container.querySelectorAll(".arc-selected").forEach(x=>x.classList.remove("arc-selected"));b.classList.add("arc-selected");const detail=container.querySelector("#arc-day-detail");detail.innerHTML='<strong>'+e(dateLabel(selected))+'</strong><p>'+e(dayText(selected))+'</p>';detail.scrollIntoView({block:"nearest",behavior:"smooth"});});
  const k=container.querySelector("#arc-kind");if(k)k.onchange=()=>{kind=k.value;draw();};
  const a=container.querySelector("#arc-anchor");if(a)a.onchange=()=>{if(a.value&&/^\d{4}-\d{2}-\d{2}$/.test(a.value)){anchor=a.value;draw();}};
  if(tab==="review"){
   const l=container.querySelector("[data-latest]");if(l)l.onclick=()=>{kind="week";anchor=previousWeek(today).start;draw();};
   const list=advice(),history=(data.moduleData||[]).filter(x=>x.type==="advice"&&x.module==="construction").sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
   container.querySelectorAll("[data-advice]").forEach(b=>b.onclick=()=>confirmAdvice(list[Number(b.dataset.advice)]));
   container.querySelectorAll("[data-defer]").forEach(b=>b.onclick=()=>handleAdvice(list[Number(b.dataset.defer)],"postponed"));
   container.querySelectorAll("[data-ignore]").forEach(b=>b.onclick=()=>handleAdvice(list[Number(b.dataset.ignore)],"ignored"));
   container.querySelectorAll("[data-undo]").forEach(b=>b.onclick=async()=>{if(!confirm("Annuler cette modification ?"))return;try{await undoAdvice(history[Number(b.dataset.undo)].id);notice="Modification annulée.";await reloadReview();}catch(err){notice=err.message;draw();}});
  }
 }
 function form(title,html,change){
  if(busy)return;
  openModal('<div class="arc arc-modal"><div class="modal-head"><h2>'+e(title)+'</h2><button type="button" class="icon-btn" id="arc-close" aria-label="Fermer">×</button></div><form id="arc-form">'+html+'<p class="arc-error" aria-live="polite"></p><button class="arc-primary" type="submit">Enregistrer</button></form></div>');
  const root=document.getElementById("modal-root"),f=root.querySelector("#arc-form");
  root.querySelector("#arc-close").onclick=closeModal;
  f.onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;const btn=f.querySelector("[type=submit]");btn.disabled=true;const fd=new FormData(f);
   try{const saved=await saveYear(year,s=>change(s,fd));if(alive()){state=saved;if(f.isConnected)closeModal();notice="Enregistré.";busy=false;draw();}}
   catch(err){f.querySelector(".arc-error").textContent="Échec de l’enregistrement. Réessaie.";console.error(err);}
   finally{busy=false;btn.disabled=false;}
  };
 }
 function editVision(id){
  if(id==="cap"){form("Mon cap "+year,'<label>Quelle direction veux-tu donner à cette année ?<textarea name="vision" rows="5" maxlength="1600">'+e(state.vision)+'</textarea></label>',(s,f)=>{s.vision=String(f.get("vision")||"").trim();});return;}
  const d=DOMAINS.find(x=>x.id===id),v=state.domains[id];
  const options=[];
  for(const type of Object.keys(LINK_TYPES))for(const o of data[type]||[])options.push({type,id:String(o.id),label:labelFor(o)});
  for(const l of v.links)if(!find(l))options.push({...l,label:"Élément supprimé"});
  const selected=new Set(v.links.map(l=>l.type+":"+l.id));
  form(d.name,'<label>Ma vision pour '+year+'<textarea name="vision" rows="4" maxlength="1600">'+e(v.vision)+'</textarea></label><h3>Relier à MyHub</h3><p class="arc-muted">Associe les objectifs ou projets existants, sans les dupliquer.</p><div class="arc-options">'+(options.length?Object.entries(LINK_TYPES).map(([type,n])=>{const list=options.map((o,i)=>({...o,i})).filter(o=>o.type===type);return list.length?'<h4>'+n+'</h4>'+list.map(o=>'<label class="arc-check"><input type="checkbox" name="link" value="'+o.i+'" '+(selected.has(o.type+":"+o.id)?"checked":"")+'><span>'+e(o.label)+'</span></label>').join(""):"";}).join(""):"<p>Aucun objectif ou projet existant.</p>")+'</div>',(s,f)=>{s.domains[id]={vision:String(f.get("vision")||"").trim(),links:f.getAll("link").map(i=>options[Number(i)]).filter(Boolean).map(({type,id})=>({type,id}))};});
 }
 function editRating(){
  const k=monthKey(year,month),r=state.ratings[k]||{values:{},note:""};
  form("Équilibre · "+monthName(month)+" "+year,'<p class="arc-muted">0 = très insatisfait · 10 = pleinement satisfait. Laisse vide si tu ne souhaites pas évaluer.</p><div class="arc-rating-form">'+DOMAINS.map(d=>'<label>'+d.icon+' '+e(d.name)+'<select name="'+d.id+'"><option value="">Non évalué</option>'+Array.from({length:11},(_,i)=>'<option value="'+i+'" '+(r.values[d.id]===i?"selected":"")+'>'+i+'</option>').join("")+'</select></label>').join("")+'</div><label>Ma réflexion<textarea name="note" rows="3" maxlength="2000">'+e(r.note)+'</textarea></label>',(s,f)=>{const values={};for(const d of DOMAINS){const val=f.get(d.id);if(val!==""&&val!==null)values[d.id]=Number(val);}s.ratings[k]={values,note:String(f.get("note")||"").trim()};});
 }
 draw();
}
