// Layout kept in the existing settings store; it is included in backups.
export const DASHBOARD_KEY="dashboard.widgets.v1";
export const SIZES=["small","wide","large"];
export const SIZE_LABELS={small:"Petit",wide:"Long",large:"Grand"};
export const DEFAULT_LAYOUT=[
  {id:"timeclock",size:"small"},{id:"tracker",size:"small"},
  {id:"tasks",size:"large"},{id:"sport",size:"wide"},
  {id:"shortcuts",size:"wide"},{id:"backup",size:"wide"}
];
export const WIDGETS=[
  ["tasks","Tâches","✓","tasks","blue","Tâches ouvertes et prochaines échéances"],
  ["tracker","Tracker","✓","tracker","green","Progression des habitudes du jour"],
  ["timeclock","Badgeuse","◷","timeclock","amber","Temps de travail et état du pointage"],
  ["sport","Sport","🏋","sport","teal","Séances de la semaine et prochaine séance"],
  ["objectives","Objectifs","◎","objectives","green","Objectifs actifs et progression"],
  ["planning","Planning","▦","planning","blue","Agenda du jour"],
  ["maintenance","Entretien","🔧","maintenance","amber","Entretiens à faire et prochaines échéances"],
  ["people","Personnes","♧","people","rose","Anniversaires et événements à venir"],
  ["backup","Sauvegardes","⇩","settings","amber","Dernière sauvegarde et délai"],
  ["shortcuts","Raccourcis","＋",null,"green","Accès direct aux actions du quotidien"],
  ["alerts","À traiter","! ",null,"rose","Échéances et alertes des modules actifs"],
  ["notifications","Notifications","🔔","notifications","teal","Rappel général et accès aux réglages"],
  ["projects","Projets","▱","projects","blue","Projets actifs et progression"],
  ["learning","Apprentissage","▤","learning","teal","Temps d’apprentissage"],
  ["ideas","Idées","✧","ideas","amber","Idées à traiter"],
  ["budget","Budget","€","budget","green","Budget disponible du mois"],
  ["stock","Stock","□","stock","blue","Produits et marge"],
  ["rental","Location","▥","rental","teal","Locations et prochaine réservation"],
  ["documents","Documents","▧","documents","blue","Renouvellements de documents"],
  ["living","Aquariums & Plantes","🌿","living","green","Soins et entretien du vivant"],
  ["meals","Repas","🍽","meals","amber","Repas planifiés"],
  ["shopping","Courses","🛒","shopping","teal","Liste de courses"],
  ["construction","Construction Arc","∞","construction","green","Vision annuelle et domaines définis"],
  ["stats","Stats globales","▥","stats","blue","Bilan du mois"]
].map(([id,name,icon,route,tone,description])=>({id,name,icon,route,tone:route && route!=="settings" ? route : tone,description}));
export const widgetById=new Map(WIDGETS.map(w=>[w.id,w]));
export function normalizeLayout(value){
  const source=Array.isArray(value)?value:DEFAULT_LAYOUT;
  const seen=new Set(),out=[];
  for(const item of source){
    if(!item||!widgetById.has(item.id)||seen.has(item.id))continue;
    seen.add(item.id);out.push({id:item.id,size:SIZES.includes(item.size)?item.size:"small"});
  }
  return out;
}
export function widgetAvailable(id,active){
  const w=widgetById.get(id);
  return Boolean(w&&(!w.route||w.route==="settings"||active.has(w.route)));
}
export function visibleLayout(layout,active){return layout.filter(w=>widgetAvailable(w.id,active));}
export function moveWidget(layout,from,to){
  if(from===to)return layout.slice();
  const a=layout.findIndex(w=>w.id===from),b=layout.findIndex(w=>w.id===to);
  if(a<0||b<0)return layout.slice();
  const next=layout.slice(),[item]=next.splice(a,1);
  next.splice(b,0,item);return next;
}
export function changeSize(layout,id,size){
  return SIZES.includes(size)?layout.map(w=>w.id===id?{...w,size}:w):layout.slice();
}
export function addWidget(layout,id,size){
  if(!widgetById.has(id)||layout.some(w=>w.id===id)||!SIZES.includes(size))return layout.slice();
  return [...layout,{id,size}];
}
// Pack from left to right with stable row-major order. Wide/large cannot overlap.
export function gridPositions(layout){
  let row=1,col=1;
  return layout.map(w=>{
    const width=w.size==="small"?1:2,height=w.size==="large"?2:1;
    if(col+width>3){row++;col=1;}
    const result={...w,row,col,width,height};
    if(width===2){row+=height;col=1;}
    else if(col===1)col=2;
    else{row++;col=1;}
    return result;
  });
}
