import {trackerHistoricalScheduled} from "./tracker_lifecycle.js";
import {getAll,getOne,getDb} from "./db.js";
import {todayISO} from "./ui.js";
import {trackerItemScheduled,trackerThresholdResult} from "./tracker_automation.js";

export const DOMAINS=[
 ["sport","Sport & santé","↗","#16a34a"],["career","Carrière","▤","#3b82f6"],
 ["finance","Finances","€","#ca8a04"],["relations","Relations","♡","#db2777"],
 ["projects","Projets personnels","◇","#0891b2"],["learning","Apprentissage","✦","#6366f1"],
 ["wellbeing","Bien-être","☼","#ea580c"],["discipline","Discipline","✓","#0d9488"]
].map(([id,name,icon,color])=>({id,name,icon,color}));
export const MONTHS=["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
export const LINK_TYPES={objectives:"Objectifs",sportGoals:"Objectifs sportifs",projects:"Projets"};
export const defaultYear=(today=todayISO())=>Number(today.slice(0,4))+(today.slice(5,7)==="12"?1:0);
export const keyFor=year=>"construction_year_"+year;
const str=v=>typeof v==="string"?v:"";
export function normalizeYear(raw,year){
 const domains={},ratings={};
 for(const {id} of DOMAINS){
  const d=raw?.domains?.[id]||{},seen=new Set();
  domains[id]={vision:str(d.vision),links:(Array.isArray(d.links)?d.links:[]).filter(l=>{
   if(!l||!Object.hasOwn(LINK_TYPES,l.type)||typeof l.id!=="string"||!l.id)return false;
   const k=l.type+":"+l.id;if(seen.has(k))return false;seen.add(k);return true;
  }).map(({type,id})=>({type,id}))};
 }
 for(let m=1;m<=12;m++){
  const k=year+"-"+String(m).padStart(2,"0"),r=raw?.ratings?.[k];
  if(!r)continue;const values={};
  for(const {id} of DOMAINS){const v=r.values?.[id];if(typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=10)values[id]=v;}
  ratings[k]={values,note:str(r.note)};
 }
 return {id:keyFor(year),module:"construction",type:"year",year,vision:str(raw?.vision),domains,ratings};
}
export async function loadYear(year){return normalizeYear(await getOne("moduleData",keyFor(year)),year);}
export async function saveYear(year,change){
 const db=await getDb();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("moduleData","readwrite"),store=tx.objectStore("moduleData"),req=store.get(keyFor(year));
  let next;
  req.onsuccess=()=>{try{const current=normalizeYear(req.result,year);change(current);next=normalizeYear(current,year);next.updatedAt=new Date().toISOString();store.put(next);}catch(err){tx.abort();reject(err);}};
  tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(tx.error||new Error("Enregistrement annulé"));tx.onerror=()=>reject(tx.error);
 });
}
export async function getConstructionSummary(){
 const year=defaultYear(),data=await loadYear(year);
 const configured=DOMAINS.filter(d=>data.domains[d.id].vision.trim()||data.domains[d.id].links.length).length;
 return {year,configured,total:DOMAINS.length,links:DOMAINS.reduce((n,d)=>n+data.domains[d.id].links.length,0)};
}
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
export function dateOnly(v){
 if(typeof v!=="string"||!v)return "";
 if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
 const d=new Date(v);return Number.isFinite(d.getTime())?iso(d):"";
}
const local=s=>new Date(s+"T12:00:00");
export function addDays(s,n){const d=local(s);d.setDate(d.getDate()+n);return iso(d);}
export function periodFor(anchor,kind){
 const d=local(anchor);
 if(kind==="month")return {start:iso(new Date(d.getFullYear(),d.getMonth(),1)),end:iso(new Date(d.getFullYear(),d.getMonth()+1,0))};
 const start=addDays(anchor,-((d.getDay()+6)%7));return {start,end:addDays(start,6)};
}
export function monthGrid(year,month){
 const first=new Date(year,month,1),len=new Date(year,month+1,0).getDate();
 return {offset:(first.getDay()+6)%7,days:Array.from({length:len},(_,i)=>iso(new Date(year,month,i+1)))};
}
const STORES=["trackerItems","trackerEntries","sportSessions","tasks","moduleData","learningSessions","objectives","objectiveMilestones","sportGoals","projects","sportTrainingPlans","sportPlanSessions","objectiveActions"];
export async function loadConstructionData(){return Object.fromEntries(await Promise.all(STORES.map(async s=>[s,await getAll(s)])));}
const number=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
export function buildMetrics(data,today=todayISO(),now=Date.now()){
 const days=new Map(),day=d=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>today)return null;
  if(!days.has(d))days.set(d,{yes:0,no:0,sport:0,sportMinutes:0,tasks:0,workMinutes:0,learning:0,objectives:0});
  return days.get(d);
 };
 const items=new Map((data.trackerItems||[]).filter(i=>i.scoreIncluded!==false&&(i.type==="habit"||i.thresholdEnabled===true)).map(i=>[i.id,i]));
 const entries=new Map();
 for(const x of data.trackerEntries||[]){
  if(!items.has(x.itemId)||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||"")||x.date>today)continue;
  const k=x.date+"__"+x.itemId,old=entries.get(k);
  if(!old||String(x.updatedAt||"")>=String(old.updatedAt||""))entries.set(k,x);
 }
 for(const x of entries.values()){
  const item=items.get(x.itemId);if(!trackerHistoricalScheduled(item,x.date,x)||["na","",null,undefined].includes(x.value))continue;
  const r=item.type==="habit"?(x.value==="yes"?true:x.value==="no"?false:null):Number.isFinite(Number(x.value))?trackerThresholdResult(item,x.value):null;
  if(r===true||r===false)day(x.date)[r?"yes":"no"]++;
 }
 for(const s of data.sportSessions||[])if(s.status==="completed"){const d=day(dateOnly(s.date));if(d){d.sport++;d.sportMinutes+=number(s.duration||s.durationMin);}}
 for(const t of data.tasks||[])if(t.done===true&&t.source!=="sport-plan"){const d=day(dateOnly(t.completedAt));if(d)d.tasks++;}
 for(const s of data.learningSessions||[]){const d=day(dateOnly(s.date));if(d)d.learning+=number(s.minutes);}
 for(const o of data.objectives||[])if(o.status==="completed"){const d=day(dateOnly(o.completedAt));if(d)d.objectives++;}
 for(const b of data.moduleData||[])if(b.module==="timeclock"&&b.type==="day"){
  const d=day(dateOnly(b.date));if(!d)continue;
  for(const s of Array.isArray(b.segments)?b.segments:[]){
   const start=s.start?new Date(s.start).getTime():NaN,end=s.end?new Date(s.end).getTime():b.date===today&&b.status==="working"?now:NaN;
   if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)d.workMinutes+=(Math.min(end,now)-Math.min(start,now))/60000;
  }
 }
 return days;
}
export function scoreFor(d){return d&&d.yes+d.no?Math.round(d.yes/(d.yes+d.no)*100):null;}
export function summarize(days,range,today=todayISO()){
 const s={yes:0,no:0,sport:0,sportMinutes:0,tasks:0,workMinutes:0,learning:0,objectives:0,trackedDays:0,elapsed:0};
 for(let d=range.start;d<=range.end&&d<=today;d=addDays(d,1)){
  s.elapsed++;const v=days.get(d);if(!v)continue;
  for(const k of ["yes","no","sport","sportMinutes","tasks","workMinutes","learning","objectives"])s[k]+=v[k];
  if(scoreFor(v)!==null)s.trackedDays++;
 }
 return {...s,score:scoreFor(s)};
}
