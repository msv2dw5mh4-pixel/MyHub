import {getOne,putOne} from "./db.js";
import {modules} from "./modules.js";
import {escapeHtml as e,openModal,closeModal} from "./ui.js";

export const FAVORITES_KEY="dashboard.shortcuts.v1";
export const DEFAULT_FAVORITES=["new-task","timeclock","tracker","sport","modules","settings"];
const create=[
 ["new-task","tasks","＋","Tâche","Nouvelle tâche"],
 ["new-stock","stock","＋","Produit","Nouveau produit"],
 ["new-tracker","tracker","＋","Habitude","Nouvelle ligne Tracker"],
 ["new-sport","sport","＋","Activité","Activité sportive"],
 ["new-objective","objectives","＋","Objectif","Nouvel objectif"],
 ["new-planning","planning","＋","Événement","Nouvel événement"],
 ["new-maintenance","maintenance","＋","Bien","Nouveau bien à entretenir"],
 ["new-living","living","＋","Vivant","Aquarium ou plante"],
 ["new-document","documents","＋","Document","Nouveau document"],
 ["new-budget","budget","＋","Budget","Nouveau mouvement"],
 ["new-project","projects","＋","Projet","Nouveau projet"],
 ["new-learning","learning","＋","Sujet","Nouvel apprentissage"],
 ["new-idea","ideas","＋","Idée","Capturer une idée"],
 ["new-person","people","＋","Personne","Nouvelle personne"],
 ["new-rental","rental","＋","Location","Nouvelle location"],
 ["new-meal","meals","＋","Repas","Nouveau repas"],
 ["new-shopping","shopping","＋","Article","Article de courses"]
];
const direct=[
 ["quick-tasks","tasks","✓","À traiter","Modifier les tâches ouvertes"],
 ["quick-tracker","tracker","✓","Habitudes","Renseigner les habitudes du jour"],
 ["quick-clock","timeclock","◷","Pointage","Pointer sans quitter l’accueil"],
 ["workout","sport","🏋","Séance","Démarrer ou reprendre une séance"]
];
export const ACTIONS=[
 ...[...direct,...create].map(([id,module,icon,short,label])=>({id,module,icon,short,label,kind:"action"})),
 ...modules.map(m=>({id:m.route,module:m.id,icon:m.icon,short:m.name,label:"Ouvrir "+m.name,kind:"route"})),
 {id:"modules",module:null,icon:"▦",short:"Modules",label:"Ouvrir les modules",kind:"route"},
 {id:"settings",module:null,icon:"⚙",short:"Réglages",label:"Ouvrir les réglages",kind:"route"}
];
export const actionById=new Map(ACTIONS.map(a=>[a.id,a]));
export function normalizeFavorites(value){
 const items=Array.isArray(value)?value:DEFAULT_FAVORITES;
 return [...new Set(items.filter(id=>typeof id==="string"&&actionById.has(id)))].slice(0,12);
}
export function actionAvailable(id,active){
 const a=actionById.get(id);return Boolean(a&&(!a.module||active.has(a.module)));
}
export function visibleFavorites(value,active,limit=6){
 return normalizeFavorites(value).filter(id=>actionAvailable(id,active)).slice(0,limit).map(id=>actionById.get(id));
}
export function moveFavorite(value,id,delta){
 const list=normalizeFavorites(value),i=list.indexOf(id),j=i+delta;
 if(i<0||j<0||j>=list.length)return list;
 [list[i],list[j]]=[list[j],list[i]];return list;
}
export async function loadFavorites(){
 return normalizeFavorites((await getOne("settings",FAVORITES_KEY))?.value);
}
export function dispatchQuickAction(id){window.dispatchEvent(new CustomEvent("myhub:quick-action",{detail:id}));}
export function editFavorites(current,active,onSaved){
 let draft=normalizeFavorites(current),busy=false;
 function render(){
  const available=ACTIONS.filter(a=>actionAvailable(a.id,active)&&!draft.includes(a.id));
  openModal(`<div class="modal-head"><h2>Mes raccourcis</h2><button class="icon-btn" id="qa-close" aria-label="Fermer">×</button></div>
   <p class="muted">L’ordre détermine les raccourcis visibles : 2 en petit, 4 en long, 6 en grand. Les modules désactivés sont masqués sans perdre leurs favoris.</p>
   <div class="qa-favorite-list">${draft.map((id,i)=>{const a=actionById.get(id);return `<div class="qa-favorite-row"><span>${e(a.icon)} ${e(a.label)}${actionAvailable(id,active)?"":" (module masqué)"}</span><button type="button" class="ghost-btn" data-qa-move="${id}" data-delta="-1" ${i===0?"disabled":""} aria-label="Monter ${e(a.label)}">↑</button><button type="button" class="ghost-btn" data-qa-move="${id}" data-delta="1" ${i===draft.length-1?"disabled":""} aria-label="Descendre ${e(a.label)}">↓</button><button type="button" class="ghost-btn" data-qa-remove="${id}" aria-label="Retirer ${e(a.label)}">×</button></div>`;}).join("")||"<p>Aucun favori sélectionné.</p>"}</div>
   <div class="field"><label for="qa-choice">Ajouter un raccourci</label><select id="qa-choice" ${draft.length>=12||!available.length?"disabled":""}>${available.map(a=>`<option value="${a.id}">${e(a.label)}</option>`).join("")}</select><button class="ghost-btn" id="qa-add" ${draft.length>=12||!available.length?"disabled":""}>Ajouter</button></div>
   <p class="muted" id="qa-error" role="status"></p><div class="actions"><button class="ghost-btn" id="qa-reset">Par défaut</button><button class="primary-btn" id="qa-save">Enregistrer</button></div>`);
  const root=document.getElementById("modal-root"),$=s=>root.querySelector(s);
  $("#qa-close").onclick=closeModal;
  root.querySelectorAll("[data-qa-move]").forEach(b=>b.onclick=()=>{draft=moveFavorite(draft,b.dataset.qaMove,Number(b.dataset.delta));render();});
  root.querySelectorAll("[data-qa-remove]").forEach(b=>b.onclick=()=>{draft=draft.filter(id=>id!==b.dataset.qaRemove);render();});
  $("#qa-add").onclick=()=>{const id=$("#qa-choice").value;if(actionAvailable(id,active)&&draft.length<12){draft=normalizeFavorites([...draft,id]);render();}};
  $("#qa-reset").onclick=()=>{draft=normalizeFavorites(DEFAULT_FAVORITES);render();};
  $("#qa-save").onclick=async()=>{
   if(busy)return;busy=true;const save=$("#qa-save"),status=$("#qa-error");save.disabled=true;
   // Ne pas fermer une autre fenêtre ouverte entre-temps.
   try{await putOne("settings",{key:FAVORITES_KEY,value:draft,updatedAt:new Date().toISOString()});
    if(root.contains(save)){closeModal();onSaved?.(draft.slice());}
   }catch(err){if(root.contains(save)){status.textContent="Impossible d’enregistrer les raccourcis.";save.disabled=false;}}
   finally{busy=false;}
  };
 }
 render();
}
