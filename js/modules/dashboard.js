import {loadFavorites,visibleFavorites,actionById,editFavorites,dispatchQuickAction} from "../core/quick_actions.js";
import {loadConstructionData} from "../core/construction.js";
import {previousWeek,reviewData,buildAdvice} from "../core/progression.js";
import {prepareConstructionReview} from "./construction.js";
import {getAll,getOne,getDb} from "../core/db.js";
import {getModuleActivationState} from "../core/modules.js";
import {escapeHtml as e,todayISO,openModal,closeModal} from "../core/ui.js";
import {DASHBOARD_KEY,SIZES,SIZE_LABELS,DEFAULT_LAYOUT,WIDGETS,widgetById,normalizeLayout,visibleLayout,widgetAvailable,moveWidget,changeSize,addWidget,gridPositions} from "../core/dashboard_layout.js";
import {getTasksSummary} from "./tasks.js";
import {getTrackerSummary} from "./tracker.js";
import {getSportSummary} from "./sport.js";
import {getTimeclockSummary} from "./timeclock.js";
import {getObjectivesSummary} from "./objectives.js";
import {getPlanningDayItems} from "./planning.js";
import {getMaintenanceSummary} from "./maintenance.js";
import {getPeopleSummary} from "./people.js";
import {getBackupStatus} from "../core/backup.js";
import {getReminderSummary} from "./notifications.js";
import {getProjectsSummary} from "./projects.js";
import {getLearningSummary} from "./learning.js";
import {getIdeasSummary} from "./ideas.js";
import {getBudgetSummary} from "./budget.js";
import {getStockSummary} from "./stock.js";
import {getRentalSummary} from "./rental.js";
import {getDocumentsSummary} from "./documents.js";
import {getLivingSummary} from "./living.js";
import {getMealsSummary} from "./meals.js";
import {getShoppingSummary} from "./shopping.js";
import {getGlobalStatsSummary} from "./stats.js";

const money=n=>new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:2}).format(Number(n)||0);
const duration=minutes=>{let m=Math.max(0,Math.floor(Number(minutes)||0));return Math.floor(m/60)+" h "+String(m%60).padStart(2,"0");};
const dateLabel=v=>v?String(v).slice(0,10).split("-").reverse().join("/"):"—";
const nav=route=>window.dispatchEvent(new CustomEvent("myhub:navigate",{detail:route}));
const m=(value,sub,rows=[],progress=null)=>({value,sub,rows,progress});
const sourceModule={"objective-recurring":"objectives","objective-milestone":"objectives",maintenance:"maintenance",document:"documents","sport-plan":"sport","living-care":"living","people-reminder":"people"};
const row=(label,value)=>[label,value];
const count=(n,label)=>String(n??0)+" "+label;
const summaries={
  construction:async active=>{const data=await loadConstructionData(),today=todayISO(),range=previousWeek(today),s=reviewData(data,range,today),a=buildAdvice(data,active,today);return m(a.length+" conseil(s)","Bilan de la semaine passée",[row("Sport",s.sport+" séance(s)"),row("Tâches",s.tasks+" terminée(s)"),row("Tracker",s.expected?s.answered+" / "+s.expected:"—")]);},
  tasks:async active=>{
    const s=await getTasksSummary();
    const tasks=(await getAll("tasks")).filter(t=>!t.done&&t.source!=="sport-plan"&&(!sourceModule[t.source]||active.has(sourceModule[t.source])));
    tasks.sort((a,b)=>String(a.dueDate||"9999").localeCompare(String(b.dueDate||"9999")));
    return m(String(s.open),s.late?count(s.late,"en retard"):count(s.dueToday,"aujourd’hui"),tasks.slice(0,5).map(t=>row(t.title||"Sans titre",t.dueDate?dateLabel(t.dueDate):"Sans date")));
  },
  tracker:async()=>{
    const s=await getTrackerSummary();
    if(!s.configured)return m("À configurer","Aucune habitude active");
    const filled=s.yes+s.no+s.na,total=s.total||0;
    return m(filled+" / "+total,"Habitudes renseignées",[
      row("Score du jour",s.score===null?"—":s.score+" %"),row("Objectif",s.goal+" %"),row("À compléter",s.unanswered),row("Essentiels à compléter",s.essentialUnanswered)
    ],total?filled/total:0);
  },
  timeclock:async()=>{
    const s=await getTimeclockSummary();
    return m(duration(s.todayMs/60000),({idle:"Non pointé",working:"En travail",paused:"En pause",finished:"Journée terminée"})[s.status]||"Non pointé",[
      row("Cette semaine",duration(s.weekMs/60000)),row("Ce mois",duration(s.monthMs/60000))
    ]);
  },
  sport:async()=>{
    const s=await getSportSummary();
    return m(count(s.countWeek,"séance(s)"),s.nextPlannedLabel?"Prochaine : "+s.nextPlannedLabel:"Cette semaine",[
      row("Prochaine séance",s.nextPlannedLabel||"Non programmée"),row("Date",dateLabel(s.nextPlannedDate)),row("Dernière activité",s.latestLabel||"—"),row("Objectifs actifs",s.activeGoals)
    ]);
  },
  objectives:async()=>{
    const s=await getObjectivesSummary();
    const objectives=(await getAll("objectives")).filter(o=>!["completed","cancelled"].includes(o.status)).sort((a,b)=>String(a.targetDate||"9999").localeCompare(String(b.targetDate||"9999")));
    return m(count(s.active,"actif(s)"),s.averageProgress+" % de progression moyenne",objectives.slice(0,4).map(o=>row(o.title||"Objectif",dateLabel(o.targetDate))),s.active?s.averageProgress/100:0);
  },
  planning:async()=>{
    const rows=await getPlanningDayItems();
    return m(count(rows.length,"élément(s)"),rows[0]?.title||"Journée libre",rows.slice(0,5).map(r=>row(r.title||"Événement",r.time||"Journée")));
  },
  maintenance:async()=>{const s=await getMaintenanceSummary();return m(count(s.due,"à faire"),count(s.soon,"bientôt"),[row("Biens suivis",s.assets),row("Plans",s.plans),row("Coût total",money(s.totalCost))]);},
  people:async()=>{const s=await getPeopleSummary();return m(count(s.upcoming,"rappel(s)"),s.nextLabel||"Aucun rappel proche",[row("Prochain rappel",s.nextLabel||"—"),row("Date",dateLabel(s.nextDate)),row("Personnes",s.people),row("Groupes",s.groups)]);},
  backup:async()=>{const s=await getBackupStatus();return m(s.last?count(s.ageDays,"j"):"Jamais",s.due?"Sauvegarde recommandée":"Sauvegarde à jour",[row("Dernière sauvegarde",s.last?.date?dateLabel(s.last.date):"Aucune"),row("Délai de rappel",s.reminderDays+" jours")]);},
  notifications:async()=>{const s=await getReminderSummary();return m(s.enabled?s.time:"Désactivé","Rappel général MyHub",[row("Jours sélectionnés",s.days),row("Autres rappels","Voir le centre de notifications")]);},
  projects:async()=>{const s=await getProjectsSummary();return m(count(s.active,"actif(s)"),s.averageProgress+" % moyen",[row("Terminés",s.completed),row("Dépenses",money(s.expenses))],s.averageProgress/100);},
  learning:async()=>{const s=await getLearningSummary();return m(duration(s.weekMinutes),"Cette semaine",[row("Ce mois",duration(s.monthMinutes)),row("Sujets actifs",s.active),row("Terminés",s.completed)]);},
  ideas:async()=>{const s=await getIdeasSummary();return m(count(s.inbox,"à traiter"),count(s.total,"idées"),[row("Conservées",s.kept),row("Transformées",s.converted)]);},
  budget:async()=>{const s=await getBudgetSummary();return m(money(s.available),"Disponible ce mois",[row("Entrées",money(s.income)),row("Dépenses",money(s.expenses)),row("Épargne",money(s.savings))]);},
  stock:async()=>{const s=await getStockSummary();return m(count(s.forSale,"en vente"),money(s.profit)+" de marge",[row("Produits",s.totalProducts),row("Vendus",s.sold),row("Valeur estimée",money(s.estimatedValue))]);},
  rental:async()=>{const s=await getRentalSummary();return m(count(s.active,"en cours"),count(s.upcoming,"à venir"),[row("Prochaine date",dateLabel(s.nextDate)),row("Client",s.nextCustomer||"—"),row("Revenus annuels",money(s.revenueYear))]);},
  documents:async()=>{const s=await getDocumentsSummary();return m(count(s.due,"à renouveler"),count(s.soon,"bientôt"),[row("Documents suivis",s.total),row("À renouveler",s.due),row("Échéances proches",s.soon)]);},
  living:async()=>{const s=await getLivingSummary();return m(count(s.due,"soin(s) à faire"),count(s.upcoming,"à venir"),[row("Aquariums",s.aquariums),row("Plantes",s.plants)]);},
  meals:async()=>{const s=await getMealsSummary();return m(count(s.today,"aujourd’hui"),count(s.plannedWeek,"cette semaine"),[row("Bibliothèque",s.library),row("Favoris",s.favorites)]);},
  shopping:async()=>{const s=await getShoppingSummary();return m(count(s.todo,"à acheter"),count(s.done,"dans le panier"),[row("Total",s.total),row("Pris",s.done)],s.total?s.done/s.total:0);},
  stats:async()=>{const s=await getGlobalStatsSummary();return m(count(s.tasksCompleted,"tâches faites"),"Ce mois",[row("Sport",s.sportSessions),row("Tracker",s.trackerScore==null?"—":s.trackerScore+" %"),row("Apprentissage",duration(s.learningMinutes))]);}
};
async function readWidget(id,active){
  if(id==="shortcuts")return m("","",[]);
  if(id==="alerts"){
    const rows=[];
    const b=await getBackupStatus();if(b.due)rows.push(row("Sauvegarde","Recommandée"));
    const t=await getTasksSummary();if(t.late)rows.push(row("Tâches en retard",t.late));
    const tr=await getTrackerSummary();if(tr.essentialUnanswered)rows.push(row("Essentiels Tracker",tr.essentialUnanswered));
    if(active.has("maintenance")){const s=await getMaintenanceSummary();if(s.due)rows.push(row("Entretiens",s.due));}
    if(active.has("people")){const s=await getPeopleSummary();if(s.upcoming)rows.push(row("Personnes",s.upcoming));}
    if(active.has("objectives")){const s=await getObjectivesSummary();if(s.behind)rows.push(row("Objectifs à surveiller",s.behind));}
    if(active.has("documents")){const s=await getDocumentsSummary();if(s.due)rows.push(row("Documents à renouveler",s.due));}
    if(active.has("living")){const s=await getLivingSummary();if(s.due)rows.push(row("Soins",s.due));}
    if(active.has("ideas")){const s=await getIdeasSummary();if(s.inbox)rows.push(row("Idées à traiter",s.inbox));}
    return m(count(rows.length,"alerte(s)"),rows[0]?.[0]||"Tout est à jour",rows);
  }
  return summaries[id](active);
}
const widgetActions={tasks:"quick-tasks",tracker:"quick-tracker",timeclock:"quick-clock",sport:"workout",planning:"new-planning",objectives:"new-objective",projects:"new-project",ideas:"new-idea",budget:"new-budget",stock:"new-stock",maintenance:"new-maintenance",people:"new-person",learning:"new-learning",documents:"new-document",living:"new-living",rental:"new-rental",meals:"new-meal",shopping:"new-shopping"};
function shortcutMarkup(size,active,favorites){
  const n=size==="small"?2:size==="wide"?4:6;
  const actions=visibleFavorites(favorites,active,n);
  return `<div class="dw-shortcuts">${actions.map(a=>`<button type="button" class="dw-shortcut" data-action="${a.id}" aria-label="${e(a.label)}"><span>${e(a.icon)}</span><small>${e(a.short)}</small></button>`).join("")||'<button class="ghost-btn" id="dw-shortcut-empty">Choisir les favoris</button>'}</div>`;
}
function widgetMarkup(w,data,editing,active,visible,favorites){
  const def=widgetById.get(w.id),size=w.size;
  const quick=!editing?actionById.get(widgetActions[w.id]):null;
  const idx=visible.findIndex(v=>v.id===w.id);
  const position=`grid-column:${w.col}/span ${w.width};grid-row:${w.row}/span ${w.height}`;
  const detail=size==="large"&&data?.rows?.length?`<div class="dw-details">${data.rows.slice(0,5).map(([label,value])=>`<div><span>${e(label??"")}</span><strong>${e(value??"—")}</strong></div>`).join("")}</div>`:"";
  const progress=data?.progress!=null?`<div class="dw-progress" role="progressbar" aria-label="Progression" aria-valuenow="${Math.round(Math.max(0,Math.min(1,data.progress))*100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.max(0,Math.min(100,Number(data.progress)*100))}%"></span></div>`:"";
  const metric=data?`<div class="dw-value">${e(data.value)}</div><div class="dw-sub">${e(data.sub)}</div>${progress}`:"<div class='dw-sub'>Chargement…</div>";
  const wideRows=size==="wide"&&data?.rows?.length?`<div class="dw-wide-extra">${data.rows.slice(0,2).map(([label,value])=>`<div><small>${e(label??"")}</small><strong>${e(value??"—")}</strong></div>`).join("")}</div>`:"";
  const body=wideRows?`<div class="dw-wide-body"><div class="dw-wide-main">${metric}</div>${wideRows}</div>`:metric+detail;
  const header=`<div class="dw-widget-head"><span class="dw-icon">${e(def.icon)}</span><strong>${e(def.name)}</strong>${!editing&&def.route&&!quick?'<span class="dw-chevron" aria-hidden="true">›</span>':""}</div>`;
  const controls=editing?`<div class="dw-edit-controls">
    <select aria-label="Taille de ${e(def.name)}" data-size="${w.id}">${SIZES.map(s=>`<option value="${s}" ${size===s?"selected":""}>${SIZE_LABELS[s]}</option>`).join("")}</select>
    <div class="dw-move-controls"><button type="button" data-move="-1" aria-label="Déplacer ${e(def.name)} avant" ${idx===0?"disabled":""}>←</button><button type="button" class="dw-drag" data-drag="${w.id}" aria-label="Glisser ${e(def.name)}" title="Faire glisser">⠿</button><button type="button" data-move="1" aria-label="Déplacer ${e(def.name)} après" ${idx===visible.length-1?"disabled":""}>→</button><button type="button" data-remove="${w.id}" aria-label="Retirer ${e(def.name)}">×</button></div>
    </div>`:"";
  const content=editing?header+controls:w.id==="shortcuts"?header+shortcutMarkup(size,active,favorites):def.route?`<button type="button" class="dw-open" data-open="${def.route}">${header}${body}</button>`:header+body;
  return `<article class="dw-widget dw-${size} dw-tone-${def.tone} ${editing?"dw-editing":""} ${quick?"dw-has-quick":""}" data-widget="${w.id}" style="${position}">${content}${quick?`<button type="button" class="dw-quick-action" data-action="${quick.id}" title="${e(quick.label)}" aria-label="${e(quick.label)}">${quick.id==="quick-tasks"?"✎":quick.id==="workout"?"▶":e(quick.icon)}</button>`:""}</article>`;
}
let renderId=0;
export async function renderDashboard(container){
  const id=++renderId;
  const alive=()=>id===renderId&&document.documentElement.dataset.route==="dashboard";
  container.innerHTML='<section class="dw-shell"><p class="dw-loading">Chargement de ton accueil…</p></section>';
  let activation,saved,favorites;
  try{[activation,saved,favorites]=await Promise.all([getModuleActivationState(),getOne("settings",DASHBOARD_KEY),loadFavorites()]);}
  catch{if(alive())container.innerHTML='<p class="dw-loading">Impossible de charger l’accueil. Réouvre MyHub.</p>';return;}
  if(!alive())return;
  const active=new Set(activation.activeIds);
  let layout=normalizeLayout(saved?.value);
  let editing=false,busy=false,notice="",models=new Map(),drag=null;
  const getVisible=()=>visibleLayout(layout,active);
  const load=async wid=>{
    if(models.has(wid))return;
    try{models.set(wid,await readWidget(wid,active));}catch(err){console.warn("Widget indisponible",wid,err);models.set(wid,m("—","Données indisponibles"));}
  };
  function render(){
    if(!alive())return;
    const visible=getVisible(),date=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long"}).format(new Date());
    const hidden=layout.length-visible.length;
    container.innerHTML=`<section class="dw-shell">
      <header class="dw-header"><div><h2 class="mh-dashboard-greeting">Mon espace</h2><p>${e(date)}</p></div><button type="button" class="dw-edit-button" id="dw-edit" ${busy?"disabled":""}>${editing?"Terminer":"✎ Modifier"}</button></header>
      ${editing?`<div class="dw-editbar"><button type="button" id="dw-add" ${busy?"disabled":""}>＋ Ajouter un widget</button><button type="button" id="dw-reset" ${busy?"disabled":""}>Réinitialiser</button></div><button type="button" class="ghost-btn" id="dw-favorites">Personnaliser les raccourcis</button><p class="dw-hint">Glisse une poignée sur un autre bloc ou utilise les flèches. Choisis Petit, Long ou Grand.</p>${hidden?`<p class="dw-hint">${hidden} widget(s) masqué(s) : module désactivé.</p>`:""}`:""}
      <p class="dw-status" role="status" ${notice?"":"hidden"}>${e(notice)}</p>
      <div class="dw-grid-wrap"><div class="dw-grid">${gridPositions(visible).map(w=>widgetMarkup(w,models.get(w.id),editing,active,visible,favorites)).join("")}</div></div>
      ${visible.length?"":'<div class="dw-empty">Ton accueil est vide. <button type="button" id="dw-empty-add">Ajouter un widget</button></div>'}
      ${editing&&visible.length?'<button type="button" class="dw-add-bottom" id="dw-add-bottom">＋ Ajouter un widget</button>':""}
      </section>`;
    const $=s=>container.querySelector(s);
    $("#dw-edit").onclick=()=>{if(busy)return;editing=!editing;notice="";render();};
    $("#dw-add")?.addEventListener("click",showCatalog);
    $("#dw-add-bottom")?.addEventListener("click",showCatalog);
    $("#dw-empty-add")?.addEventListener("click",()=>{editing=true;render();showCatalog();});
    $("#dw-reset")?.addEventListener("click",()=>{if(confirm("Rétablir les widgets par défaut ? Tes données et modules ne seront pas modifiés."))save(normalizeLayout(DEFAULT_LAYOUT));});
    container.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{if(b.dataset.open==="construction")prepareConstructionReview();nav(b.dataset.open);});
    container.querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>dispatchQuickAction(b.dataset.action));
    const showFavorites=()=>editFavorites(favorites,active,next=>{favorites=next;render();});
    $("#dw-favorites")?.addEventListener("click",showFavorites);
    $("#dw-shortcut-empty")?.addEventListener("click",showFavorites);
    if(!editing)return;
    container.querySelectorAll("[data-size]").forEach(s=>s.onchange=()=>save(changeSize(layout,s.dataset.size,s.value)));
    container.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>save(layout.filter(w=>w.id!==b.dataset.remove)));
    container.querySelectorAll("[data-move]").forEach(b=>b.onclick=()=>{
      const from=b.closest("[data-widget]").dataset.widget,i=visible.findIndex(w=>w.id===from),target=visible[i+Number(b.dataset.move)];
      if(target)save(moveWidget(layout,from,target.id));
    });
    container.querySelectorAll("[data-drag]").forEach(b=>{
      b.onpointerdown=ev=>{
        if(busy||ev.button!==0)return;
        ev.preventDefault();b.setPointerCapture(ev.pointerId);
        drag={id:b.dataset.drag,target:null,pointer:ev.pointerId};
        b.closest("[data-widget]").classList.add("dw-dragging");
      };
      b.onpointermove=ev=>{
        if(!drag||drag.pointer!==ev.pointerId)return;
        const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest("[data-widget]");
        container.querySelectorAll(".dw-drop").forEach(el=>el.classList.remove("dw-drop"));
        drag.target=target?.dataset.widget===drag.id?null:target?.dataset.widget;
        if(drag.target)target.classList.add("dw-drop");
        if(ev.clientY<90)window.scrollBy(0,-12);
        else if(ev.clientY>window.innerHeight-110)window.scrollBy(0,12);
      };
      const finish=ev=>{
        if(!drag||drag.pointer!==ev.pointerId)return;
        const {id:from,target}=drag;drag=null;
        if(b.hasPointerCapture(ev.pointerId))b.releasePointerCapture(ev.pointerId);
        container.querySelectorAll(".dw-drop,.dw-dragging").forEach(el=>el.classList.remove("dw-drop","dw-dragging"));
        if(ev.type==="pointerup"&&target&&target!==from)save(moveWidget(layout,from,target));
      };
      b.onpointerup=finish;b.onpointercancel=finish;b.onlostpointercapture=finish;
    });
  }
  async function save(next){
    if(busy||!alive())return;
    busy=true;notice="Enregistrement…";
    const previous=layout;layout=normalizeLayout(next);render();
    try{
      const db=await getDb();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction("settings","readwrite");
        tx.oncomplete=()=>resolve();
        tx.onerror=tx.onabort=()=>reject(tx.error||new Error("Enregistrement annulé"));
        tx.objectStore("settings").put({key:DASHBOARD_KEY,value:layout,updatedAt:new Date().toISOString()});
      });
      notice="Disposition enregistrée.";
    }catch{layout=previous;notice="Enregistrement impossible. Disposition précédente conservée.";}
    busy=false;render();
    await Promise.all(getVisible().map(w=>load(w.id)));
    if(alive()&&!editing)render();
  }
  function showCatalog(){
    if(!alive()||busy)return;
    const added=new Set(layout.map(w=>w.id));
    const available=WIDGETS.filter(w=>widgetAvailable(w.id,active)&&!added.has(w.id));
    const inactive=WIDGETS.filter(w=>!widgetAvailable(w.id,active)&&!added.has(w.id));
    const hidden=layout.filter(w=>!widgetAvailable(w.id,active));
    openModal(`<div class="modal-head"><h2>Catalogue des widgets</h2><button class="icon-btn" id="dw-catalog-close" aria-label="Fermer">×</button></div>
      <div class="dw-catalog">${available.map(w=>`<article class="dw-catalog-card dw-tone-${w.tone}"><div class="dw-widget-head"><span class="dw-icon">${e(w.icon)}</span><strong>${e(w.name)}</strong></div><p>${e(w.description)}</p><div class="dw-catalog-sizes">${SIZES.map(s=>`<button type="button" data-catalog="${w.id}" data-catalog-size="${s}"><span class="dw-size-preview dw-preview-${s}"></span>${SIZE_LABELS[s]}</button>`).join("")}</div></article>`).join("")||'<p>Tous les widgets des modules actifs sont déjà présents.</p>'}
      ${inactive.length?'<p class="dw-hint">Active un module pour accéder à son widget : '+e(inactive.map(w=>w.name).join(", "))+'</p>':""}
      ${hidden.length?`<div class="dw-catalog-hidden"><h3>Widgets suspendus</h3>${hidden.map(w=>`<button class="ghost-btn" data-remove-hidden="${w.id}">Retirer ${e(widgetById.get(w.id).name)} de l’accueil</button>`).join("")}</div>`:""}
      </div>`);
    const root=document.getElementById("modal-root");
    root.querySelector("#dw-catalog-close").onclick=closeModal;
    root.querySelectorAll("[data-catalog]").forEach(b=>b.onclick=()=>{closeModal();save(addWidget(layout,b.dataset.catalog,b.dataset.catalogSize));});
    root.querySelectorAll("[data-remove-hidden]").forEach(b=>b.onclick=()=>{closeModal();save(layout.filter(w=>w.id!==b.dataset.removeHidden));});
  }
  render();
  await Promise.all(getVisible().map(w=>load(w.id)));
  if(alive()&&!editing)render();
}
