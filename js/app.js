import {ensureBackupPolicy} from "./core/backup_policy.js";
import {openImmediateTaskModal} from "./core/task_modal_guard.js";
import {ACTIONS,actionById,actionAvailable,loadFavorites,visibleFavorites,editFavorites} from "./core/quick_actions.js";
import { renderDashboard } from "./modules/dashboard.js";
import { renderConstruction, prepareConstructionReview } from "./modules/construction.js";
import { renderStats } from "./modules/stats.js";
import { renderTasks, showQuickTasks } from "./modules/tasks.js";
import { renderStock, requestNewProduct } from "./modules/stock.js";
import { renderTracker, requestNewTrackerItem, syncTrackerForToday, showQuickTracker } from "./modules/tracker.js";
import { renderSport, requestNewSportActivity, prepareWorkoutShortcut, openWorkoutStarter } from "./modules/sport.js";
import { renderObjectives, requestNewObjective } from "./modules/objectives.js";
import { renderPlanning, requestNewPlanningEvent } from "./modules/planning.js";
import { renderMaintenance, requestNewMaintenanceAsset } from "./modules/maintenance.js";
import { renderLiving, requestNewLivingItem } from "./modules/living.js";
import { renderDocuments, requestNewDocument } from "./modules/documents.js";
import { renderBudget, requestNewBudgetEntry } from "./modules/budget.js";
import { renderProjects, requestNewProject } from "./modules/projects.js";
import { renderLearning, requestNewLearningTopic } from "./modules/learning.js";
import { renderIdeas, requestNewIdea } from "./modules/ideas.js";
import { renderPeople, requestNewPerson } from "./modules/people.js";
import { renderMeals, requestNewMeal, ensureMealsSeeded } from "./modules/meals.js";
import { renderShopping, requestNewShoppingItem } from "./modules/shopping.js";
import { renderRental, requestNewRentalBooking } from "./modules/rental.js";
import { renderNotifications, startMyHubReminderScheduler, clearMyHubBadge } from "./modules/notifications.js";
import { renderTimeclock, showQuickTimeclock } from "./modules/timeclock.js";
import { renderModules } from "./modules/modules.js";
import { renderSettings } from "./modules/settings.js";
import { renderSearch } from "./modules/search.js";
import { openModal, closeModal, escapeHtml, todayISO } from "./core/ui.js";
import { syncRecurringObjectiveTasks } from "./core/objective_tasks.js";
import { syncMaintenanceTasks } from "./core/maintenance_tasks.js";
import { syncDocumentTasks } from "./core/document_tasks.js";
import { syncLearningObjective } from "./core/learning_sync.js";
import { syncSportPlanTasks } from "./core/sport_planner.js";
import { syncLivingCareTasks } from "./core/living_tasks.js";
import { syncPeopleReminderTasks } from "./core/people_tasks.js";
import { runDataIntegrityRepair } from "./core/integrity.js";
import { initTheme } from "./core/theme.js";
import { getModuleActivationState, getModuleByRoute, isRouteActive } from "./core/modules.js";
import { startAppUpdateWatcher } from "./core/updater.js";

const view = document.getElementById("view");
const pageTitle = document.getElementById("page-title");

const routes = {
  dashboard: { title: "Tableau de bord", render: renderDashboard },
  construction: { title: "Construction Arc", render: renderConstruction },
  stats: { title: "Stats globales", render: renderStats },
  planning: { title: "Planning", render: renderPlanning },
  maintenance: { title: "Entretien", render: renderMaintenance },
  living: { title: "Aquariums & Plantes", render: renderLiving },
  documents: { title: "Documents", render: renderDocuments },
  budget: { title: "Budget", render: renderBudget },
  projects: { title: "Projets", render: renderProjects },
  learning: { title: "Apprentissage", render: renderLearning },
  ideas: { title: "Idées", render: renderIdeas },
  people: { title: "Personnes", render: renderPeople },
  meals: { title: "Repas", render: renderMeals },
  shopping: { title: "Courses", render: renderShopping },
  rental: { title: "Location", render: renderRental },
  notifications: { title: "Notifications", render: renderNotifications },
  timeclock: { title: "Badgeuse", render: renderTimeclock },
  tasks: { title: "Tâches", render: renderTasks },
  stock: { title: "Stock", render: renderStock },
  tracker: { title: "Tracker", render: renderTracker },
  sport: { title: "Sport", render: renderSport },
  objectives: { title: "Objectifs", render: renderObjectives },
  modules: { title: "Modules", render: renderModules },
  settings: { title: "Réglages", render: renderSettings },
  search: { title: "Recherche", render: renderSearch }
};

let currentRoute = "dashboard";

async function navigate(routeName) {
  if (!(await isRouteActive(routeName))) {
    routeName = "modules";
  }

  const route = routes[routeName] || routes.dashboard;
  currentRoute = routes[routeName] ? routeName : "dashboard";
  document.documentElement.dataset.route = currentRoute;
  pageTitle.textContent = route.title;

  document.querySelectorAll(".nav-item[data-route]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.route === currentRoute);
  });

  await route.render(view);
  window.scrollTo({ top: 0, behavior: "instant" });
}

// Tous les accès rapides réutilisent les formulaires et les modules d'origine.
const quickHandlers={
  "new-task":()=>openImmediateTaskModal({returnRoute:currentRoute}),
  "quick-tasks":showQuickTasks,
  "quick-tracker":showQuickTracker,
  "quick-clock":showQuickTimeclock,
  "workout":async()=>{const ongoing=await prepareWorkoutShortcut();await navigate("sport");if(!ongoing&&currentRoute==="sport")await openWorkoutStarter();},
  "new-stock":()=>requestNewProduct(),
  "new-tracker":()=>requestNewTrackerItem(),
  "new-sport":()=>requestNewSportActivity({date:todayISO()}),
  "new-objective":()=>requestNewObjective(),
  "new-planning":()=>requestNewPlanningEvent({date:todayISO()}),
  "new-maintenance":()=>requestNewMaintenanceAsset(),
  "new-living":()=>requestNewLivingItem(),
  "new-document":()=>requestNewDocument(),
  "new-budget":()=>requestNewBudgetEntry(),
  "new-project":()=>requestNewProject(),
  "new-learning":()=>requestNewLearningTopic(),
  "new-idea":()=>requestNewIdea(),
  "new-person":()=>requestNewPerson(),
  "new-rental":()=>requestNewRentalBooking(),
  "new-meal":()=>requestNewMeal(),
  "new-shopping":()=>requestNewShoppingItem({stayOnPage:currentRoute==="dashboard"})
};
let quickBusy=false;
async function runQuickAction(id){
  if(quickBusy)return;
  quickBusy=true;
  const origin=currentRoute;
  try{
    const active=new Set((await getModuleActivationState()).activeIds),action=actionById.get(id);
    if(!action||!actionAvailable(id,active)||origin!==currentRoute)return;
    if(action.kind==="route")await navigate(id);
    else await quickHandlers[id]?.();
  }catch(err){console.error("Action rapide",err);alert("Impossible d’ouvrir cette action. Réessaie.");}
  finally{quickBusy=false;}
}
window.addEventListener("myhub:quick-action",event=>runQuickAction(event.detail));
async function showQuickAdd() {
  const origin=currentRoute;
  let active,favorites;
  try{const [state,saved]=await Promise.all([getModuleActivationState(),loadFavorites()]);active=new Set(state.activeIds);favorites=saved;}
  catch(err){alert("Impossible de charger les raccourcis.");return;}
  if(origin!==currentRoute)return;
  const fav=visibleFavorites(favorites,active,12),available=ACTIONS.filter(a=>a.kind==="action"&&actionAvailable(a.id,active)&&!fav.some(f=>f.id===a.id));
  const buttons=items=>items.map(a=>`<button type="button" class="list-item qa-menu-row" data-qa-action="${a.id}"><span>${escapeHtml(a.icon)}</span><strong>${escapeHtml(a.label)}</strong><span>›</span></button>`).join("");
  openModal(`<div class="modal-head"><h2>Actions rapides</h2><button class="icon-btn" id="qa-menu-close" aria-label="Fermer">×</button></div>
    <div class="qa-section-head"><h3>Favoris</h3><button class="ghost-btn" id="qa-menu-edit">Modifier</button></div>
    <div class="qa-favorite-list">${buttons(fav)||"<p>Aucun favori.</p>"}</div>
    <h3>Autres actions</h3><div class="qa-favorite-list">${buttons(available)||"<p>Aucune autre action disponible.</p>"}</div>`);
  const root=document.getElementById("modal-root");
  root.querySelector("#qa-menu-close").onclick=closeModal;
  root.querySelector("#qa-menu-edit").onclick=()=>editFavorites(favorites,active,()=>showQuickAdd());
  root.querySelectorAll("[data-qa-action]").forEach(b=>b.onclick=()=>{closeModal();runQuickAction(b.dataset.qaAction);});
}

document.querySelectorAll(".nav-item[data-route]").forEach(btn => {
  btn.addEventListener("click", () => navigate(btn.dataset.route));
});

document.getElementById("settings-btn").addEventListener("click", () => navigate("settings"));
document.getElementById("search-btn").addEventListener("click", () => navigate("search"));
document.getElementById("quick-add").addEventListener("click", showQuickAdd);

window.addEventListener("myhub:navigate", event => navigate(event.detail));

window.addEventListener("myhub:modules-changed", async () => {
  if (!(await isRouteActive(currentRoute))) {
    await navigate("modules");
    return;
  }
  if (currentRoute === "dashboard") await navigate("dashboard");
});

window.addEventListener("myhub:data-changed", async () => {
  try {
    const activation = await getModuleActivationState();
    const active = new Set(activation.activeIds);
    if (active.has("tracker")) await syncTrackerForToday();
    if (active.has("living")) await syncLivingCareTasks();
    if (active.has("people")) await syncPeopleReminderTasks();
    if (active.has("meals")) await ensureMealsSeeded();
  } catch (error) {
    console.error("Synchronisation Tracker :", error);
  }

  if (currentRoute === "dashboard") {
    navigate("dashboard");
  }
});

if ("serviceWorker" in navigator) {
  let reloadingForServiceWorker = false;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadingForServiceWorker) return;
    if (sessionStorage.getItem("myhub-sw-reloaded-v36.2") === "1") return;

    reloadingForServiceWorker = true;
    sessionStorage.setItem("myhub-sw-reloaded-v36.2", "1");
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register(
        "./service-worker.js?v=36.2",
        { updateViaCache: "none" }
      );

      await registration.update();
    } catch (error) {
      console.error("Mise à jour Service Worker :", error);
    }
  });
}

initTheme();


(async () => {
  try { await ensureBackupPolicy(); } catch(error) { console.error("Réglage sauvegarde :",error); }
  startMyHubReminderScheduler();
  try {
    await clearMyHubBadge();
    await runDataIntegrityRepair();
    const activation = await getModuleActivationState();
    const active = new Set(activation.activeIds);
    if (active.has("objectives")) await syncRecurringObjectiveTasks(7);
    if (active.has("maintenance")) await syncMaintenanceTasks();
    if (active.has("documents")) await syncDocumentTasks();
    if (active.has("learning")) await syncLearningObjective();
    if (active.has("sport")) await syncSportPlanTasks();
    if (active.has("tracker")) await syncTrackerForToday();
    if (active.has("living")) await syncLivingCareTasks();
    if (active.has("people")) await syncPeopleReminderTasks();
    if (active.has("meals")) await ensureMealsSeeded();
  } catch (error) {
    console.error("Synchronisation MyHub :", error);
  }

  const weekly=new URLSearchParams(location.search).get("review")==="weekly";
  if(weekly){prepareConstructionReview();const u=new URL(location.href);u.searchParams.delete("review");history.replaceState(null,"",u.href);}
  const backup=new URLSearchParams(location.search).get("backup")==="1";
  if(backup){const u=new URL(location.href);u.searchParams.delete("backup");history.replaceState(null,"",u.href);}
  await navigate(weekly?"construction":backup?"settings":"dashboard");
  startAppUpdateWatcher();
})();
