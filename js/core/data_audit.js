// Diagnostic en lecture seule. Les références facultatives vides ne sont pas des anomalies.
export function auditData(stores={}){
 const rows=k=>Array.isArray(stores[k])?stores[k]:[];
 const ids=k=>new Set(rows(k).map(x=>x.id));
 const out=[];
 const add=(label,count)=>{if(count)out.push({label,count});};
 for(const [from,field,to] of [
  ["trackerItems","categoryId","trackerCategories"],["trackerEntries","itemId","trackerItems"],
  ["sportSets","sessionId","sportSessions"],["sportPlanSessions","planId","sportTrainingPlans"],
  ["sportPlanSessions","activitySessionId","sportSessions"],["objectiveMilestones","objectiveId","objectives"],
  ["objectiveActions","objectiveId","objectives"],["tasks","objectiveId","objectives"],
  ["tasks","milestoneId","objectiveMilestones"],["maintenancePlans","assetId","maintenanceAssets"],
  ["learningSessions","topicId","learningTopics"]]){
  const set=ids(to);add(from+" : lien "+field+" introuvable",rows(from).filter(x=>x?.[field]&&!set.has(x[field])).length);
 }
 const duplicates=(list,key)=>{const seen=new Set();let n=0;for(const x of list){const k=key(x);if(!k)continue;if(seen.has(k))n++;seen.add(k);}return n;};
 add("Tracker : plusieurs réponses pour la même ligne et le même jour",duplicates(rows("trackerEntries"),x=>x.itemId&&x.date?x.itemId+"\u0000"+x.date:null));
 for(const k of ["objectives","projects"])add(k+" : échéance antérieure au départ",rows(k).filter(x=>x.startDate&&x.targetDate&&x.targetDate<x.startDate).length);
 return out;
}
