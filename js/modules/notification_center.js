import {REVIEW_MODULES} from "../core/progression.js";
import {CATEGORIES,DETAIL_KINDS,loadCenter,saveCenter,getCenterStatus,syncCenter,testWeeklyReview} from "../core/notification_center.js";
import {getModuleActivationState} from "../core/modules.js";

export async function renderCenter(container){
  let cfg,active;
  try{
    [cfg,active]=await Promise.all([loadCenter(),getModuleActivationState()]);
  }catch{
    container.textContent="Impossible de charger les réglages du centre. Rouvre MyHub.";
    return;
  }
  const enabledModules=new Set(active.activeIds);
  const check=(id,label,checked)=>`<label class="center-check"><input id="${id}" type="checkbox" ${checked?"checked":""}><span>${label}</span></label>`;
  const time=(id,label,value)=>`<div class="field"><label for="${id}">${label}</label><input id="${id}" type="time" value="${value}" required></div>`;
  const lead=(kind,value)=>`<div class="field"><label for="nc-${kind}-lead">Préavis (jours)</label><input id="nc-${kind}-lead" type="number" min="1" max="30" value="${value}" required></div>`;
  container.innerHTML=`
    <div class="center-heading"><h2>Notifications par module</h2><p>Choisis les rappels que tu souhaites recevoir. Tous les horaires sont en heure de Paris.</p></div>
    <div class="center-grid">${CATEGORIES.map(([kind,icon,label,desc])=>{
      const c=cfg[kind],inactive=kind!=="backup"&&!enabledModules.has(kind);
      return `<section class="notification-card center-card module-tone-${kind}" data-kind="${kind}">
        <div class="center-card-head"><span class="center-icon">${icon}</span><div><h3>${label}</h3><p class="notification-small">${desc}</p></div>
        <label class="notification-switch" aria-label="Activer les rappels ${label}"><input type="checkbox" id="nc-${kind}-enabled" ${c.enabled?"checked":""}><span></span></label></div>
        ${inactive?'<p class="notification-small">Module désactivé : rappels suspendus jusqu’à son activation.</p>':""}
        <div class="center-fields" id="nc-${kind}-fields" ${c.enabled?"":"hidden"}>
        <details class="mh-center-details" id="nc-${kind}-options"><summary id="nc-${kind}-summary">Horaire ${c.time} · options</summary><div class="mh-center-options">
        ${time("nc-"+kind+"-time",kind==="tracker"?"Premier rappel":"Heure",c.time)}
        ${kind==="tasks"?check("nc-tasks-near","Avant l’échéance",c.near)+lead(kind,c.lead)+check("nc-tasks-due","Le jour de l’échéance",c.due)+check("nc-tasks-overdue","Chaque jour de retard, jusqu’à réalisation",c.overdue):""}
        ${kind==="objectives"?lead(kind,c.lead):""}
        ${kind==="tracker"?check("nc-tracker-second","Deuxième rappel quotidien",c.second)+`<div id="nc-tracker-second-fields" ${c.second?"":"hidden"}>${time("nc-tracker-time2","Deuxième rappel",c.time2)}</div>`:""}
        ${DETAIL_KINDS.has(kind)?check("nc-"+kind+"-details","Inclure le nom dans la notification",c.details):""}
        ${kind==="construction"?'<div class="field"><label for="nc-construction-day">Jour</label><select id="nc-construction-day">'+["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"].map((n,i)=>'<option value="'+i+'" '+(c.day===i?"selected":"")+'>'+n+'</option>').join("")+'</select></div>'+check("nc-construction-share","Inclure les chiffres agrégés",c.share)+REVIEW_MODULES.map(([id,n])=>check("nc-review-"+id,n,c.modules.includes(id))).join("")+'<p class="notification-small">Si le bilan n’a pas été synchronisé, un rappel générique sera envoyé. Les conseils restent sur ton appareil.</p>':""}
        ${kind==="backup"?'<p class="notification-small">Utilise le délai de sauvegarde défini dans Réglages (3 jours par défaut).</p>':""}
        </div></details></div></section>`;
    }).join("")}</div>
    <section class="notification-card center-save">
      <p class="notification-small">Les titres complets des tâches sont transmis à Cloudflare. Pour les autres modules, les noms ne sont transmis que si l’option correspondante est activée. Les données complètes restent sur cet appareil.</p>
      <p class="notification-small">Les rappels sont programmés sur 30 jours glissants, sauf le Tracker, le bilan hebdomadaire et les sauvegardes (Worker V36.2) qui restent actifs. Ouvre MyHub régulièrement pour actualiser les échéances. Une modification hors ligne ne prend effet sur le serveur qu’après synchronisation. Une tâche générée par un autre module peut aussi déclencher son rappel dédié.</p>
      <div class="center-status" id="nc-status" role="status" aria-live="polite"></div>
      <button type="button" class="primary-btn" id="nc-save">Enregistrer les notifications</button>
      <button type="button" class="ghost-btn" id="nc-test-review">Tester le bilan hebdomadaire</button>
      <button type="button" class="ghost-btn" id="nc-sync">Resynchroniser les réglages enregistrés</button>
    </section>`;
  const $=id=>container.querySelector("#"+id);
  const statusEl=$("nc-status"),save=$("nc-save"),sync=$("nc-sync");
  let dirty=false,busy=false;
  function show(s){
    if(dirty)return;
    statusEl.dataset.state=s.state;
    statusEl.textContent=s.message+(s.state==="ok"&&s.date?" · "+new Date(s.date).toLocaleString("fr-FR"):"");
  }
  show(getCenterStatus());
  // Un seul écouteur actif, retiré lorsque la page est remplacée.
  const listener=event=>{if(!container.isConnected){window.removeEventListener("myhub:center-status",listener);return;}show(event.detail);};
  window.addEventListener("myhub:center-status",listener);
  container.addEventListener("change",()=>{
    if(busy)return;dirty=true;
    statusEl.dataset.state="idle";statusEl.textContent="Modifications non enregistrées.";
    for(const [kind] of CATEGORIES){
      const fields=$("nc-"+kind+"-fields"),on=$("nc-"+kind+"-enabled").checked;
      if(on&&fields.hidden)$("nc-"+kind+"-options").open=true;
      fields.hidden=!on;
      $("nc-"+kind+"-summary").textContent="Horaire "+$("nc-"+kind+"-time").value+" · options";
    }
    $("nc-tracker-second-fields").hidden=!$("nc-tracker-second").checked;
  });
  async function run(action){
    if(busy)return;busy=true;save.disabled=sync.disabled=true;
    const inputs=[...container.querySelectorAll("input")];
    inputs.forEach(i=>i.disabled=true);
    try{const s=await action();dirty=false;show(s);}
    catch(e){statusEl.dataset.state="error";statusEl.textContent=e.message||"Impossible d’enregistrer.";}
    finally{busy=false;save.disabled=sync.disabled=false;inputs.forEach(i=>i.disabled=false);}
  }
  save.addEventListener("click",()=>run(async()=>{
    const next={};
    for(const [kind] of CATEGORIES){
      const on=$("nc-"+kind+"-enabled").checked, t=$("nc-"+kind+"-time").value;
      if(on&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw new Error("Choisis un horaire valide pour chaque rappel actif.");
      const value={...cfg[kind],enabled:on,time:t};
      if(DETAIL_KINDS.has(kind))value.details=$("nc-"+kind+"-details").checked;
      if(kind==="tasks"||kind==="objectives"){
        value.lead=Number($("nc-"+kind+"-lead").value);
        if(on&&(!Number.isInteger(value.lead)||value.lead<1||value.lead>30))throw new Error("Le préavis doit être compris entre 1 et 30 jours.");
      }
      if(kind==="tasks"){
        for(const phase of ["near","due","overdue"])value[phase]=$("nc-tasks-"+phase).checked;
        if(on&&!value.near&&!value.due&&!value.overdue)throw new Error("Choisis au moins un type de rappel pour les tâches.");
      }
      if(kind==="construction"){value.day=Number($("nc-construction-day").value);value.share=$("nc-construction-share").checked;value.modules=REVIEW_MODULES.filter(([id])=>$("nc-review-"+id).checked).map(([id])=>id);}
      if(kind==="tracker"){
        value.second=$("nc-tracker-second").checked;value.time2=$("nc-tracker-time2").value;
        if(on&&value.second&&(!value.time2||value.time2===t))throw new Error("Choisis un deuxième horaire Tracker différent.");
      }
      next[kind]=value;
    }
    dirty=false;
    const result=await saveCenter(next);cfg=next;return result;
  }));
  $("nc-test-review").addEventListener("click",()=>{if(dirty){statusEl.textContent="Enregistre tes modifications avant le test.";return;}run(testWeeklyReview);});
  sync.addEventListener("click",()=>{
    if(dirty){statusEl.textContent="Enregistre d’abord tes modifications.";return;}
    run(()=>syncCenter(true));
  });
}
