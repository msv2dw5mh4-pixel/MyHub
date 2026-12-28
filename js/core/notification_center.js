import {backupDays} from "./backup_policy.js";
import {REVIEW_MODULES,REVIEW_STORES,weeklyMessage} from "./progression.js";
import {getAll,getOne,putOne} from "./db.js";
import {getDefaultActiveModuleIds} from "./modules.js";

export const CENTER_KEY="notifications.center.v1";
const WORKER="https://myhub-notifications.louisvales.workers.dev";
const TOKEN="myhub.push.accessToken.v1", ENDPOINT="myhub.push.endpoint.v1";
const USED="myhub.center.used.v1", STATUS="myhub.center.status.v1";
export const CATEGORIES=[
  ["tasks","✓","Tâches","Un rappel par tâche, avec son nom complet.","08:00"],
  ["timeclock","🕘","Badgeuse","Rappel si ta journée est encore ouverte.","17:45"],
  ["sport","🏋️","Sport","Séances du planning non réalisées.","08:00"],
  ["objectives","🎯","Objectifs","Rappel avant l’échéance et le jour même.","08:00"],
  ["maintenance","🔧","Entretien","Entretien dû ou compteur atteint.","09:00"],
  ["people","🎂","Personnes","Anniversaires, selon le préavis de chaque fiche.","08:00"],
  ["backup","💾","Sauvegardes","Rappel quotidien à partir du délai de sauvegarde (3 jours par défaut).","09:00"],
  ["tracker","✅","Tracker","Un ou deux rappels quotidiens.","12:30"],
  ["construction","∞","Bilan hebdomadaire","Ton rendez-vous Construction Arc chaque semaine.","08:00"]
];
export const DETAIL_KINDS=new Set(["sport","objectives","maintenance","people"]);
const validTime=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const int=(v,min,max,fallback)=>Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):fallback;
export function normalizeCenter(value={}){
  return Object.fromEntries(CATEGORIES.map(([kind,,,,time])=>{
    const v=value?.[kind]||{};
    return [kind,{enabled:kind==="construction"?v.enabled!==false:v.enabled===true,time:validTime(v.time)?v.time:time,
      details:DETAIL_KINDS.has(kind)&&v.details===true,
      lead:int(v.lead,1,30,kind==="tasks"?1:7),near:v.near!==false,due:v.due!==false,overdue:v.overdue!==false,
      day:int(v.day,0,6,0),share:v.share!==false,modules:REVIEW_MODULES.map(m=>m[0]).filter(k=>!Array.isArray(v.modules)||v.modules.includes(k)),
      second:v.second===true,time2:validTime(v.time2)?v.time2:"20:30"}];
  }));
}
const paris=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"});
export const parisDate=(date=new Date())=>paris.format(date);
const dateOK=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export function addDays(date,n){const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
async function hash(key){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,"0")).join("").slice(0,30);
}
const minute=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
const named=(name,fallback)=>String(name||fallback).trim()||fallback;
export async function buildRules(raw,data,today=parisDate()){
  const cfg=normalizeCenter(raw), horizon=addDays(today,30), pending=[];
  const active=new Set(data.activeIds||getDefaultActiveModuleIds());
  const isOn=k=>cfg[k].enabled&&(k==="backup"||active.has(k));
  function add(kind,key,body,start,end=start,time=cfg[kind].time){
    if(!dateOK(start)||(kind!=="backup"&&start>horizon)||(end!==null&&end<today))return;
    if(new TextEncoder().encode(body).length>2800)throw new Error("Un intitulé est trop long pour une notification. Réduis-le avant de synchroniser.");
    const title="MyHub · "+CATEGORIES.find(c=>c[0]===kind)[2];
    pending.push({key:kind+":"+key,kind,title,body,start,end,expires:["tracker","construction","backup"].includes(kind)?null:horizon,minute:minute(time),days:127});
  }
  if(isOn("tasks"))for(const t of data.tasks||[]){
    const sourceModule={"objective-recurring":"objectives","objective-milestone":"objectives","maintenance":"maintenance","document":"documents","sport-plan":"sport","living-care":"living","people-reminder":"people"}[t.source];
    if(t.done||!dateOK(t.dueDate)||!t.id||(sourceModule&&!active.has(sourceModule)))continue;
    const c=cfg.tasks,d=t.dueDate,name=named(t.title,"Tâche sans nom"),key=t.id+":"+d;
    if(c.near)add("tasks",key+":near",name+" — échéance le "+d.split("-").reverse().join("/"),addDays(d,-c.lead));
    if(c.due)add("tasks",key+":due",name+" — à faire aujourd’hui.",d);
    if(c.overdue)add("tasks",key+":overdue",name+" — échéance dépassée.",addDays(d,1),null);
  }
  if(isOn("timeclock"))for(const d of data.moduleData||[]){
    if(d.id==="timeclock_day_"+today&&["working","paused"].includes(d.status)&&!d.departedAt)
      add("timeclock",today,"Ta journée de travail est encore ouverte. Pense à pointer ton départ.",today);
  }
  if(isOn("sport")){
    const plans=new Map((data.sportTrainingPlans||[]).map(p=>[p.id,p]));
    for(const s of data.sportPlanSessions||[]){
      const p=plans.get(s.planId);
      if(!s.id||s.completed||s.skipped||(s.planId&&(!p||p.active===false)))continue;
      add("sport",s.id+":"+s.date,cfg.sport.details?named(s.title,"Séance de sport")+" — prévue aujourd’hui.":"Une séance de sport est prévue aujourd’hui.",s.date);
    }
  }
  if(isOn("objectives"))for(const o of data.objectives||[]){
    if(!o.id||!dateOK(o.targetDate)||(o.status&&o.status!=="active"))continue;
    const key=o.id+":"+o.targetDate,c=cfg.objectives;
    const name=c.details?named(o.title,"Un objectif"):"Un objectif";
    add("objectives",key+":near",name+" — échéance dans "+c.lead+" jour(s).",addDays(o.targetDate,-c.lead));
    add("objectives",key+":due",name+" — échéance aujourd’hui.",o.targetDate);
  }
  if(isOn("maintenance")){
    const assets=new Map((data.maintenanceAssets||[]).map(a=>[a.id,a]));
    for(const p of data.maintenancePlans||[]){
      const a=assets.get(p.assetId);
      if(!p.id||p.active===false||!a||a.active===false||["sold","retired"].includes(a.ownershipStatus))continue;
      const due=dateOK(p.nextDueDate)?p.nextDueDate:null;
      const meter=p.nextDueMeter!=null&&p.nextDueMeter!==""&&a.currentMeter!=null&&Number(a.currentMeter)>=Number(p.nextDueMeter);
      const start=meter&&(!due||due>today)?today:due;
      if(!start)continue;
      add("maintenance",p.id+":"+(due||"meter")+":"+String(p.nextDueMeter??""),cfg.maintenance.details?named(p.title,"Entretien")+" — entretien à réaliser.":"Un entretien est à réaliser.",start,null);
    }
  }
  if(isOn("people"))for(const p of data.people||[]){
    if(!p.id||p.active===false||!dateOK(p.birthday))continue;
    const name=cfg.people.details?named([p.firstName,p.lastName].filter(Boolean).join(" ")||p.nickname,"Une personne"):null;
    for(const year of [Number(today.slice(0,4)),Number(today.slice(0,4))+1]){
      let date=year+p.birthday.slice(4);
      if(!dateOK(date)&&date.endsWith("-02-29"))date=year+"-02-28";
      const lead=int(p.birthdayReminderDays,0,30,7);
      if(lead)add("people",p.id+":"+date+":near",name?"Anniversaire de "+name+" dans "+lead+" jour(s).":"Un anniversaire approche.",addDays(date,-lead));
      add("people",p.id+":"+date+":due",name?"C’est l’anniversaire de "+name+" !":"Un anniversaire est à souhaiter aujourd’hui.",date);
    }
  }
  if(isOn("backup")){
    const last=data.lastBackup?.date;
    const valid=last&&Number.isFinite(Date.parse(last));
    const days=backupDays(data.backupDays);
    const start=valid?addDays(parisDate(new Date(last)),days):today;
    add("backup",valid?String(last):"never",valid?"Ta dernière sauvegarde date d’au moins "+days+" jour(s). Pense à sauvegarder MyHub.":"Aucune sauvegarde enregistrée. Pense à sauvegarder MyHub.",start,null);
  }
  if(isOn("tracker")){
    const c=cfg.tracker;
    if(c.second&&c.time===c.time2)throw new Error("Choisis deux horaires différents pour le Tracker.");
    add("tracker","1","C’est le moment de compléter ton Tracker.",today,null);
    if(c.second)add("tracker","2","Pense à terminer ton Tracker de la journée.",today,null,c.time2);
  }
  if(isOn("construction")){
    const c=cfg.construction,weekday=(new Date(today+"T12:00:00Z").getUTCDay()+6)%7,scheduled=addDays(today,(c.day-weekday+7)%7);
    const included=new Set(c.modules.filter(k=>active.has(k)));
    const message=c.share?weeklyMessage(data,included,scheduled,today):"Ton bilan hebdomadaire t’attend dans Construction Arc.";
    add("construction","weekly",scheduled+"\n"+message,today,null);
    pending[pending.length-1].days=1<<c.day;
  }
  if(pending.length>600)throw new Error("Plus de 600 rappels sont à programmer. Réduis les catégories ou les rappels de tâches.");
  const rules=await Promise.all(pending.map(async({key,...r})=>({id:await hash(key),...r})));
  if(new Set(rules.map(r=>r.id)).size!==rules.length)throw new Error("Des identifiants de rappels sont en double.");
  return rules;
}
function local(key){try{return localStorage.getItem(key)||"";}catch{return "";}}
function setLocal(key,value){try{localStorage.setItem(key,value);}catch{}}
let status=null, signature="", running=Promise.resolve(),timer,started=false,weeklySupported=null,backupPersistent=null,healthAt=0;
export function getCenterStatus(){
  if(status)return status;
  try{return JSON.parse(local(STATUS))||{state:"idle",message:"Aucune synchronisation du centre pour le moment."};}
  catch{return {state:"idle",message:"Aucune synchronisation du centre pour le moment."};}
}
function report(state,message,count){
  status={state,message,count,date:new Date().toISOString()};
  if(state!=="pending")setLocal(STATUS,JSON.stringify(status));
  window.dispatchEvent(new CustomEvent("myhub:center-status",{detail:status}));
  return status;
}
export async function loadCenter(){return normalizeCenter((await getOne("settings",CENTER_KEY))?.value);}
export async function saveCenter(value){
  const cfg=normalizeCenter(value);
  if(cfg.tracker.enabled&&cfg.tracker.second&&cfg.tracker.time===cfg.tracker.time2)throw new Error("Choisis deux horaires différents pour le Tracker.");
  await putOne("settings",{key:CENTER_KEY,value:cfg,updatedAt:new Date().toISOString()});
  return syncCenter(true);
}
async function gather(cfg){
  const settings=await getAll("settings"), map=new Map(settings.map(s=>[s.key,s.value]));
  const data={activeIds:[...new Set([...getDefaultActiveModuleIds(),...(Array.isArray(map.get("modules.activation.v1")?.activeIds)?map.get("modules.activation.v1").activeIds:[])])],
    lastBackup:map.get("backup.lastSuccess"),backupDays:map.get("backup.reminderDays")};
  const byKind={construction:REVIEW_STORES,tasks:["tasks"],timeclock:["moduleData"],sport:["sportPlanSessions","sportTrainingPlans"],objectives:["objectives"],maintenance:["maintenanceAssets","maintenancePlans"],people:["people"]};
  await Promise.all([...new Set(Object.entries(byKind).flatMap(([kind,stores])=>cfg[kind].enabled?stores:[]))].map(async store=>{data[store]=await getAll(store);}));
  return data;
}
async function perform(force){
  try{
    const row=await getOne("settings",CENTER_KEY);
    if(!row&&!local(USED)&&!local(TOKEN))return getCenterStatus();
    const token=local(TOKEN),endpoint=local(ENDPOINT);
    if(!token||!endpoint){signature="";return report("error","Réglages locaux conservés. Connecte ton appareil à Cloudflare pour les appliquer.");}
    if(navigator.onLine===false)throw new Error("Hors ligne.");
    if(window.location.origin!=="https://msv2dw5mh4-pixel.github.io")throw new Error("Ouvre MyHub depuis son adresse GitHub Pages habituelle.");
    const cfg=normalizeCenter(row?.value),data=await gather(cfg);let rules=await buildRules(cfg,data),legacy=false;
    if(rules.some(r=>r.kind==="construction"||r.kind==="backup")){
      if(force||weeklySupported===null||Date.now()-healthAt>300000){
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
      const health=await fetch(WORKER+"/health",{cache:"no-store",credentials:"omit",signal:controller.signal}).then(r=>r.json()).catch(()=>null).finally(()=>clearTimeout(timer));
      if(!health)throw Error("Cloudflare est inaccessible.");
      weeklySupported=health.weeklyReview===true;backupPersistent=health.backupPersistent===true;healthAt=Date.now();
      }
      if(!weeklySupported&&rules.some(r=>r.kind==="construction")){rules=rules.filter(r=>r.kind!=="construction");legacy=true;}
      if(!backupPersistent){const horizon=addDays(parisDate(),30);rules=rules.filter(r=>r.kind!=="backup"||r.start<=horizon).map(r=>r.kind==="backup"?{...r,expires:horizon}:r);}
    }
    const body=JSON.stringify({endpoint,rules});
    if(new TextEncoder().encode(body).length>1000000)throw new Error("La programmation dépasse la taille maximale.");
    const next=await hash(body);
    if(!force&&signature===next&&getCenterStatus().state==="ok")return getCenterStatus();
    report("pending","Synchronisation Cloudflare en cours…");
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(WORKER+"/api/center/sync",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body,signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error"});
      const result=await response.json().catch(()=>({}));
      if(!response.ok||result.ok!==true||result.count!==rules.length)throw new Error("Cloudflare n’a pas confirmé le planning ("+response.status+").");
      signature=next;setLocal(USED,"1");
      return report("ok",rules.length+" règle(s) synchronisée(s) avec Cloudflare."+(legacy?" Worker V36 requis pour le bilan hebdomadaire.":"")+(cfg.backup.enabled&&backupPersistent===false?" Worker V36.2 requis pour le rappel sauvegarde sans expiration.":""),rules.length);
    }finally{clearTimeout(timeout);}
  }catch(e){signature="";return report("error",(e.message||"Synchronisation impossible.")+" Les réglages locaux sont conservés ; l’ancien planning peut encore être actif.");}
}
export function syncCenter(force=false){
  running=running.catch(()=>{}).then(()=>perform(force));return running;
}
export function scheduleCenterSync(){
  clearTimeout(timer);timer=setTimeout(()=>syncCenter(),600);
}
export function startCenterSync(){
  if(started)return;started=true;
  ["myhub:notification-data-changed","myhub:data-changed","myhub:modules-changed","online"].forEach(event=>window.addEventListener(event,scheduleCenterSync));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)scheduleCenterSync();});
  setInterval(()=>{if(!document.hidden)scheduleCenterSync();},60000);
  scheduleCenterSync();
}

export async function testWeeklyReview(){
 const token=local(TOKEN),endpoint=local(ENDPOINT);
 if(!token||!endpoint)throw Error("Connecte d’abord cet appareil à Cloudflare.");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 const res=await fetch(WORKER+"/api/center/test-review",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({endpoint}),credentials:"omit",cache:"no-store",signal:controller.signal}).finally(()=>clearTimeout(timer));
 if(!res.ok)throw Error("Test refusé ("+res.status+"). Vérifie la version du Worker et la connexion.");
 return {state:"ok",message:"Notification de test transmise au service push.",date:new Date().toISOString()};
}
