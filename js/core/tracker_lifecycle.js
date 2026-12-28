// Les changements de statut sont datés et n'altèrent jamais les entrées historiques.
const VALID=new Set(["active","paused","archived"]);
const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d);
export function trackerTransitions(item){
 return (Array.isArray(item?.lifecycle)?item.lifecycle:[]).filter(x=>x&&VALID.has(x.status)&&validDate(x.date)).sort((a,b)=>a.date.localeCompare(b.date)||String(a.at||"").localeCompare(String(b.at||"")));
}
export function trackerStatus(item){
 const history=trackerTransitions(item);
 return history.at(-1)?.status||(item?.active===false?"paused":"active");
}
export function trackerStatusOn(item,date){
 const h=trackerTransitions(item);
 if(!h.length)return trackerStatus(item);
 return h.filter(x=>x.date<=date).at(-1)?.status||(VALID.has(item.lifecycleInitial)?item.lifecycleInitial:"active");
}
export function trackerDayScheduled(item,date){
 const days=Array.isArray(item.activeDays)&&item.activeDays.length?item.activeDays.map(Number):[0,1,2,3,4,5,6];
 return days.includes(new Date(date+"T12:00:00").getDay());
}
export function trackerActiveScheduled(item,date){
 return trackerStatusOn(item,date)==="active"&&trackerDayScheduled(item,date);
}
// Une réponse déjà saisie le jour de l'archivage reste comptabilisée. Une
// ancienne désactivation sans date connue conserve seulement les réponses existantes.
export function trackerHistoricalScheduled(item,date,entry){
 if(!trackerDayScheduled(item,date))return false;
 if(trackerStatusOn(item,date)==="active")return true;
 if(!entry)return false;
 const h=trackerTransitions(item);
 return (!h.length&&item.active===false)||(h.length&&item.lifecycleInitial==="paused"&&date<h[0].date)||h.some(x=>x.date===date&&(x.status==="paused"||x.status==="archived"));
}
export function transitionTrackerItem(item,status,date,at=new Date().toISOString()){
 if(!item||!VALID.has(status)||!validDate(date))throw Error("Changement de statut invalide.");
 const history=trackerTransitions(item);
 if(trackerStatus(item)===status)return item;
 if(history.at(-1)?.date>date)throw Error("La date de l’appareil est antérieure au dernier changement.");
 return {...item,lifecycleInitial:item.lifecycleInitial||(history.length?"active":trackerStatus(item)),
  lifecycle:[...history,{status,date,at}],active:status==="active",updatedAt:at};
}
export function acquisitionDate(item){
 return trackerStatus(item)==="archived"?trackerTransitions(item).filter(x=>x.status==="archived").at(-1)?.date||"": "";
}
export function acquiredDuring(items,start,end){
 return items.filter(i=>i.type==="habit"&&trackerTransitions(i).some(x=>x.status==="archived"&&x.date>=start&&x.date<=end)).length;
}
export function trackerRecorded(item,entry){
 if(!entry||entry.value==null||entry.value==="")return false;
 if(item.type==="habit")return ["yes","no","na"].includes(entry.value);
 if(item.type==="text")return String(entry.value).trim().length>0;
 return entry.value==="na"||Number.isFinite(Number(entry.value));
}
// Suggestion prudente : au moins 30 jours écoulés, 20 réponses manuelles
// valides et 90 % de réussite, avec 90 % de couverture des jours programmés.
// Ce n'est pas une preuve qu'une habitude est acquise, la décision reste humaine.
export function acquisitionCandidates(items,entries,today){
 const startDate=new Date(today+"T12:00:00");startDate.setDate(startDate.getDate()-30);
 const local=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
 const start=local(startDate),map=new Map(entries.map(x=>[x.date+"__"+x.itemId,x]));
 const automatic=new Set(entries.filter(x=>x.source==="sport"||x.source==="tracker-auto").map(x=>x.itemId));
 return items.filter(i=>i.type==="habit"&&trackerStatus(i)==="active"&&i.scoreIncluded!==false&&!i.automationMetric&&!automatic.has(i.id)&&String(i.createdAt||"").slice(0,10)<=start&&i.createdAt)
 .map(item=>{
  let expected=0,yes=0,no=0,na=0;
  for(let d=new Date(startDate);local(d)<today;d.setDate(d.getDate()+1)){
   const key=local(d);if(!trackerActiveScheduled(item,key))continue;expected++;
   const v=map.get(key+"__"+item.id)?.value;if(v==="yes")yes++;else if(v==="no")no++;else if(v==="na")na++;
  }
  return {item,expected,yes,no,na};
 }).filter(x=>x.yes+x.no>=20&&x.yes/(x.yes+x.no)>=0.9&&(x.yes+x.no+x.na)/x.expected>=0.9).slice(0,3);
}
