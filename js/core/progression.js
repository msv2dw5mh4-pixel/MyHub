import {trackerStatus,trackerHistoricalScheduled,trackerRecorded,acquiredDuring} from "./tracker_lifecycle.js";
import {getDb} from "./db.js";
import {addDays,periodFor,dateOnly,buildMetrics,summarize} from "./construction.js";
import {trackerItemScheduled} from "./tracker_automation.js";
export const REVIEW_MODULES=[["tracker","Tracker"],["sport","Sport"],["tasks","Tâches"],["objectives","Objectifs"],["timeclock","Badgeuse"],["learning","Apprentissage"]];
export const REVIEW_STORES=["trackerItems","trackerEntries","sportSessions","sportTrainingPlans","sportPlanSessions","tasks","moduleData","learningSessions","objectives","objectiveMilestones","objectiveActions"];
export const previousWeek=today=>periodFor(addDays(periodFor(today,"week").start,-1),"week");
export function reviewRange(anchor,kind){return kind==="year"?{start:anchor.slice(0,4)+"-01-01",end:anchor.slice(0,4)+"-12-31"}:periodFor(anchor,kind);}
const inRange=(date,r)=>date&&date>=r.start&&date<=r.end;
export function previousRange(range,kind,cutoff){
 const p=reviewRange(addDays(range.start,-1),kind);
 if(cutoff<range.end){let n=0;for(let d=range.start;d<=cutoff;d=addDays(d,1))n++;p.end=n? [p.end,addDays(p.start,n-1)].sort()[0]:addDays(p.start,-1);}
 return p;
}
export function reviewData(data,range,today){
 const end=[range.end,today].sort()[0],r={start:range.start,end};
 const metric=summarize(buildMetrics(data,today),range,today);
 const entries=new Map();
 for(const x of data.trackerEntries||[]){const k=x.date+"__"+x.itemId;if(!entries.has(k)||String(x.updatedAt||"")>=String(entries.get(k).updatedAt||""))entries.set(k,x);}
 const coverage=[],automatic=new Set((data.trackerEntries||[]).filter(x=>x.source==="sport"||x.source==="tracker-auto").map(x=>x.itemId));
 for(const i of data.trackerItems||[]){
  // Without a creation date, no reliable historical schedule can be inferred.
  const born=dateOnly(i.createdAt);
  if(i.automationMetric||automatic.has(i.id)||!born||i.type==="text"||i.scoreIncluded===false)continue;
  let expected=0,answered=0;
  for(let d=[range.start,born].sort()[1];d<=end&&d<today;d=addDays(d,1)){
   const entry=entries.get(d+"__"+i.id);
   if(!trackerHistoricalScheduled(i,d,entry))continue;
   expected++;if(trackerRecorded(i,entry))answered++;
  }
  if(expected)coverage.push({id:i.id,name:i.name||i.label||i.title||"Habitude",expected,answered});
 }
 const plans=new Map((data.sportTrainingPlans||[]).map(p=>[p.id,p]));
 const planned=(data.sportPlanSessions||[]).filter(s=>inRange(s.date,r)&&!s.skipped&&(!s.planId||plans.get(s.planId)?.active!==false&&plans.has(s.planId)));
 const due=(data.tasks||[]).filter(t=>t.source!=="sport-plan"&&inRange(t.dueDate,r));
 return {...metric,acquired:acquiredDuring(data.trackerItems||[],range.start,end),coverage,expected:coverage.reduce((n,x)=>n+x.expected,0),answered:coverage.reduce((n,x)=>n+x.answered,0),planned:planned.length,plannedDone:planned.filter(s=>s.completed).length,missed:planned.filter(s=>!s.completed&&s.date<today).length,due:due.length,dueDone:due.filter(t=>t.done&&dateOnly(t.completedAt)&&dateOnly(t.completedAt)<=end).length};
}
const linked=(d,id)=>["objectiveMilestones","objectiveActions","tasks"].some(k=>(d[k]||[]).some(x=>x.objectiveId===id));
export function buildAdvice(data,active,today){
 const range=previousWeek(today),r=reviewData(data,range,today),list=[];
 const push=(type,target,title,reason,proposal,source)=>list.push({id:"construction_advice_"+range.start+"_"+type+"_"+encodeURIComponent(target?.id||source),week:range.start,type,target:target||null,title,reason,proposal,source});
 if(active.has("objectives")){
  const objectives=(data.objectives||[]).filter(o=>o.status==="active");
  const overdue=objectives.find(o=>o.targetDate&&o.targetDate<today&&!linked(data,o.id));
  if(overdue)push("deadline",overdue,"Revoir une échéance",overdue.title+" : échéance dépassée. Choisis une nouvelle date réaliste.",{date:addDays(today,7)},"objectives");
  const obj=objectives.find(o=>o.id!==overdue?.id&&!(data.objectiveMilestones||[]).some(m=>m.objectiveId===o.id)&&o.progressMode==="milestones"&&(!o.targetDate||o.targetDate>=today));
  if(obj)push("milestone",obj,"Définir une étape",obj.title+" : aucun jalon enregistré. Définis la prochaine étape concrète.",{title:"Définir la première étape",date:obj.targetDate?[obj.targetDate,addDays(today,7)].sort()[0]:addDays(today,7)},"objectives");
 }
 if(active.has("tasks")){
  const t=(data.tasks||[]).filter(t=>!t.done&&(!t.source||t.source==="manual")&&!t.milestoneId&&!t.objectiveId&&t.dueDate&&t.dueDate<today).sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];
  if(t)push("reschedule",t,"Replanifier une tâche",t.title+" : échéance dépassée.",{date:addDays(today,2)},"tasks");
  if(active.has("tracker")){const c=r.coverage.filter(c=>c.answered<c.expected&&trackerStatus((data.trackerItems||[]).find(i=>i.id===c.id))==="active").sort((a,b)=>(b.expected-b.answered)-(a.expected-a.answered))[0];if(c)push("task",null,"Mieux renseigner le Tracker",c.name+" : "+c.answered+"/"+c.expected+" saisies attendues. Les absences de saisie ne sont pas des échecs.",{title:"Faire le point sur le suivi : "+c.name,date:addDays(today,1)},"tracker");}
  if(active.has("sport")&&r.missed)push("task",null,"Vérifier le planning sportif",r.missed+" séance(s) programmée(s) sans validation la semaine passée. Vérifie le planning et les séances enregistrées.",{title:"Faire le point sur mon planning sportif",date:addDays(today,2)},"sport");
 }
 const history=new Set((data.moduleData||[]).filter(x=>x.type==="advice").map(x=>x.id));
 return list.filter(x=>!history.has(x.id)).slice(0,5);
}
export function weeklyMessage(data,active,scheduled,today){
 const r=previousWeek(scheduled),cutoff=addDays(today,-1);
 if(cutoff<r.start)return "Ton bilan hebdomadaire est prêt à consulter dans Construction Arc.";
 const s=reviewData(data,r,today),parts=[];
 if(active.has("tracker")&&s.expected)parts.push("Tracker : "+s.answered+"/"+s.expected+" saisies");
 if(active.has("tracker")&&s.acquired)parts.push(s.acquired+" habitude(s) acquise(s)");
 if(active.has("sport"))parts.push("Sport : "+s.sport+" séance(s) enregistrée(s)");
 if(active.has("tasks"))parts.push("Tâches : "+s.tasks+" terminée(s)");
 if(active.has("objectives"))parts.push("Objectifs : "+s.objectives+" terminé(s)");
 if(active.has("learning")&&s.learning)parts.push("Apprentissage : "+Math.round(s.learning)+" min");
 if(active.has("timeclock")&&s.workMinutes)parts.push("Badgeuse : "+Math.round(s.workMinutes/60*10)/10+" h");
 return (parts.length?(cutoff<r.end?"Aperçu provisoire · ":"")+parts.join(" · ")+". ":"")+"Ouvre ton bilan pour découvrir tes conseils.";
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
export async function decideAdvice(a,status,proposal,today){
 const db=await getDb(),tx=db.transaction(["moduleData","objectives","objectiveMilestones","objectiveActions","tasks"],"readwrite");
 const end=new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error||new Error("Modification annulée."));});end.catch(()=>{});
 const S=k=>tx.objectStore(k),now=new Date().toISOString();
 try{
  const log=await req(S("moduleData").get(a.id));
  if(log)throw Error("Ce conseil a déjà été traité.");
  const record={id:a.id,module:"construction",type:"advice",week:a.week,title:a.title,reason:a.reason,status,updatedAt:now};
  if(status==="accepted"){
   const date=proposal.date,title=String(proposal.title||"").trim();
   if(!validDate(date)||date<today)throw Error("Choisis une date valide, aujourd’hui ou plus tard.");
   let store,before=null,after;
   if(a.type==="deadline"||a.type==="milestone"){
    const current=await req(S("objectives").get(a.target.id));
    if(!same(current,a.target)||current?.status!=="active")throw Error("L’objectif a changé. Recharge le bilan.");
    const [milestones,actions,tasks]=await Promise.all(["objectiveMilestones","objectiveActions","tasks"].map(k=>req(S(k).getAll())));
    if(a.type==="deadline"){
     if(linked({objectiveMilestones:milestones,objectiveActions:actions,tasks},current.id)||date<(current.startDate||""))throw Error("Objectif lié ou date incompatible : modifie-le dans Objectifs.");
     store="objectives";before=current;after={...current,targetDate:date,updatedAt:now};
    }else{
     if(milestones.some(m=>m.objectiveId===current.id)||!title||title.length>120||current.targetDate&&date>current.targetDate)throw Error("Jalon existant, titre ou échéance incompatible.");
     store="objectiveMilestones";after={id:"arc_milestone_"+crypto.randomUUID(),objectiveId:current.id,title,dueDate:date,done:false,order:1,createdAt:now,updatedAt:now};
    }
   }else if(a.type==="reschedule"){
    store="tasks";before=await req(S(store).get(a.target.id));if(!same(before,a.target)||before.done||(before.source&&before.source!=="manual")||before.objectiveId||before.milestoneId)throw Error("La tâche a changé.");
    after={...before,dueDate:date,updatedAt:now};
   }else if(a.type==="task"){
    if(!title||title.length>160)throw Error("Nom de tâche invalide.");
    store="tasks";after={id:"arc_task_"+crypto.randomUUID(),title,description:a.reason,folder:"Général",priority:"medium",dueDate:date,done:false,completedAt:null,createdAt:now,updatedAt:now};
   }else throw Error("Action inconnue.");
   S(store).put(after);Object.assign(record,{store,before,after});
  }else if(!["postponed","ignored"].includes(status))throw Error("Décision inconnue.");
  S("moduleData").put(record);await end;
 }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
 if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("myhub:data-changed"));
}
export async function undoAdvice(id){
 const db=await getDb(),tx=db.transaction(["moduleData","objectives","objectiveMilestones","objectiveActions","tasks"],"readwrite"),S=k=>tx.objectStore(k);
 const end=new Promise((r,j)=>{tx.oncomplete=r;tx.onabort=()=>j(tx.error||Error("Annulation impossible."));});end.catch(()=>{});
 try{
  const log=await req(S("moduleData").get(id));
  if(log?.status!=="accepted"||!["tasks","objectives","objectiveMilestones"].includes(log.store))throw Error("Action non annulable.");
  const current=await req(S(log.store).get(log.after.id));
  if(!same(current,log.after))throw Error("L’élément a été modifié depuis : annulation bloquée.");
  if(log.store==="objectives"||log.store==="objectiveMilestones"){
   const [milestones,actions,tasks]=await Promise.all(["objectiveMilestones","objectiveActions","tasks"].map(k=>req(S(k).getAll())));
   if(log.store==="objectives"?linked({objectiveMilestones:milestones,objectiveActions:actions,tasks},current.id):tasks.some(t=>t.milestoneId===current.id))throw Error("Un lien a été créé depuis : annulation bloquée.");
  }
  if(log.before)S(log.store).put({...log.before,updatedAt:new Date().toISOString()});else S(log.store).delete(current.id);
  S("moduleData").put({...log,status:"undone",updatedAt:new Date().toISOString()});await end;
 }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
 if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("myhub:data-changed"));
}
