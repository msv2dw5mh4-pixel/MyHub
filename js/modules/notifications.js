import { renderCenter } from "./notification_center.js";
import { startCenterSync, scheduleCenterSync } from "../core/notification_center.js";
import { getOne, putOne } from "../core/db.js";
import { escapeHtml } from "../core/ui.js";

const SETTINGS_KEY = "notifications.myhubReminder";
// Identifiants propres à cet appareil, exclus de la sauvegarde IndexedDB.
const TOKEN_KEY = "myhub.push.accessToken.v1";
const ENDPOINT_KEY = "myhub.push.endpoint.v1";
const WORKER = "https://myhub-notifications.louisvales.workers.dev";
const MESSAGE = "C’est l’heure de compléter MyHub";
const CONNECT_LABEL = "Vérifier et enregistrer le jeton";
const DAY_LABELS = [
  {value:1,label:"Lun"},{value:2,label:"Mar"},{value:3,label:"Mer"},
  {value:4,label:"Jeu"},{value:5,label:"Ven"},{value:6,label:"Sam"},{value:0,label:"Dim"}
];

function defaults() {
  return {enabled:false,time:"20:30",days:[1,2,3,4,5,6,0],message:MESSAGE};
}

async function getSettings() {
  const row=await getOne("settings",SETTINGS_KEY).catch(()=>null);
  const value={...defaults(),...(row?.value||{})};
  if(!Array.isArray(value.days))value.days=defaults().days;
  return value;
}

async function saveSettings(value) {
  // Seuls les choix de rappel sont exportables; aucun jeton ni abonnement.
  await putOne("settings",{key:SETTINGS_KEY,value:{
    enabled:value.enabled,time:value.time,days:value.days,message:MESSAGE
  },updatedAt:new Date().toISOString()});
}

function support() {
  return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}
function permissionText() {
  if(!support())return "Web Push non disponible";
  if(Notification.permission==="granted")return "Autorisées";
  if(Notification.permission==="denied")return "Refusées — vérifier Réglages iOS";
  return "Autorisation nécessaire";
}
function readLocal(key) {
  try{return localStorage.getItem(key)||"";}catch{return "";}
}
function storeLocal(key,value) {
  try{
    if(value)localStorage.setItem(key,value);
    else localStorage.removeItem(key);
  }catch{throw new Error("Impossible de conserver la configuration sur cet appareil.");}
}

function decodeKey(value) {
  if(typeof value!=="string"||! /^[A-Za-z0-9_-]{87}$/.test(value))
    throw new Error("La clé publique Cloudflare est invalide.");
  const bytes=Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/").padEnd(88,"=")),c=>c.charCodeAt(0));
  if(bytes.length!==65||bytes[0]!==4)throw new Error("La clé publique Cloudflare est invalide.");
  return bytes;
}
function sameKey(subscription,key) {
  const stored=subscription?.options?.applicationServerKey;
  if(!stored)return true;
  const bytes=new Uint8Array(stored);
  return bytes.length===key.length&&bytes.every((b,i)=>b===key[i]);
}
function cloudReminder(value) {
  const [hour,minute]=value.time.split(":").map(Number);
  return {
    enabled:value.enabled,hour,minute,
    weekday_mask:value.days.reduce((mask,d)=>mask|(1<<((d+6)%7)),0)
  };
}
async function cloud(path,token,body) {
  if(!token)throw new Error("Renseigne ton jeton d’accès Cloudflare.");
  const origin=window.location?.origin;
  if(origin&&origin!=="https://msv2dw5mh4-pixel.github.io")
    throw new Error("Cette adresse MyHub n’est pas autorisée par le Worker. Ouvre MyHub depuis son adresse GitHub Pages habituelle.");
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
    let response;
    try{
      response=await fetch(WORKER+path,{
        method:body===undefined?"GET":"POST",
        headers:{Authorization:"Bearer "+token,...(body===undefined?{}:{"Content-Type":"application/json"})},
        body:body===undefined?undefined:JSON.stringify(body),
        cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal
      });
    }catch{throw new Error("Cloudflare est inaccessible. Vérifie Internet puis réessaie.");}
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const error=new Error(response.status===401?"Jeton d’accès incorrect.":
        response.status===403?"L’adresse de cette application n’est pas autorisée par Cloudflare.":
        response.status===404?"Appareil non enregistré sur Cloudflare.":
        response.status===410?"Abonnement expiré. Réactive les notifications.":
        response.status===502?"Le service de notifications a refusé l’envoi.":
        "Cloudflare n’a pas confirmé l’opération ("+response.status+").");
      error.status=response.status;throw error;
    }
    return data;
  }finally{clearTimeout(timer);}
}
function waitRegistration() {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("Service Worker non prêt. Rouvre MyHub depuis l’écran d’accueil.")),10000);
    navigator.serviceWorker.ready.then(r=>{clearTimeout(timer);resolve(r);},e=>{clearTimeout(timer);reject(e);});
  });
}

// L'ancien minuteur local est volontairement supprimé : un seul expéditeur,
// Cloudflare, évite les rappels en double lorsque MyHub est ouvert.
export function startMyHubReminderScheduler() {startCenterSync();}
export async function clearMyHubBadge() {
  try{if("clearAppBadge" in navigator)await navigator.clearAppBadge();}catch{}
}
export async function getReminderSummary() {
  const value=await getSettings();
  return {enabled:value.enabled,time:value.time,days:value.days.length,permission:support()?Notification.permission:"unsupported"};
}
function remoteDescription(reminder) {
  if(!reminder)return "Aucun rappel programmé sur le serveur.";
  if(!reminder.enabled)return "Rappel désactivé sur le serveur.";
  const time=String(reminder.hour).padStart(2,"0")+":"+String(reminder.minute).padStart(2,"0");
  const days=DAY_LABELS.filter(d=>reminder.weekday_mask&(1<<((d.value+6)%7))).map(d=>d.label).join(", ");
  return "Rappel actif à "+time+" · "+days+" (heure de Paris).";
}

export async function renderNotifications(container) {
  let settings=await getSettings();
  const selected=new Set(settings.days.map(Number));
  container.innerHTML=`
    <section class="notification-module">
      <div class="notification-hero">
        <div><h2>Rappel quotidien MyHub</h2>
          <p>Un rappel sur ton téléphone, même lorsque MyHub est fermé.</p></div>
        <label class="notification-switch" aria-label="Activer le rappel programmé">
          <input id="notification-enabled" type="checkbox" ${settings.enabled?"checked":""}>
          <span></span>
        </label>
      </div>
      <section class="notification-card">
        <h3>Horaire et jours</h3>
        <div class="field notification-time-field">
          <label for="notification-time">Heure de Paris</label>
          <input type="time" id="notification-time" value="${escapeHtml(settings.time||"20:30")}">
        </div>
        <div class="notification-days">
          ${DAY_LABELS.map(d=>`<label class="${selected.has(d.value)?"active":""}">
             <input type="checkbox" value="${d.value}" ${selected.has(d.value)?"checked":""}>
             <span>${d.label}</span></label>`).join("")}
        </div>
        <div class="notification-actions-inline">
          <button class="ghost-btn" id="notification-everyday">Tous les jours</button>
          <button class="primary-btn" id="notification-save" disabled>Enregistrer</button>
        </div>
        <p id="push-remote" class="notification-small">Aucune programmation vérifiée.</p>
      </section>
      <section class="notification-card">
        <button class="notification-test-btn" id="notification-test" disabled>Tester un rappel</button>
        <p class="notification-small">Le test passe par les serveurs de notifications. Il est indépendant de l’interrupteur du rappel.</p>
      </section>
      <section class="notification-info" role="status" aria-live="polite">
        <strong id="push-feedback-title">Configuration</strong>
        <p id="push-feedback">Sur iPhone, ouvre MyHub depuis son icône sur l’écran d’accueil.</p>
      </section>
      <div id="notification-center"></div>
      <details class="mh-notification-details" id="push-config" ${!readLocal(TOKEN_KEY)?"open":""}>
        <summary>Connexion Cloudflare · <span id="push-compact-state">Vérification…</span></summary>
      <section class="notification-card">
        <div class="notification-status">
          <div><span>Connexion Cloudflare</span><strong id="push-server-status">Vérification…</strong></div>
          <span id="push-status-badge" class="push-status-badge">Connexion</span>
        </div>
        <div class="field">
          <label for="push-token">Jeton d’accès (MYHUB_ACCESS_TOKEN)</label>
          <input id="push-token" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-describedby="push-connect-feedback" placeholder="Coller le jeton généré sur ton Mac">
        </div>
        <button type="button" class="primary-btn" id="push-connect">${CONNECT_LABEL}</button>
        <div class="push-connect-feedback" id="push-connect-feedback" role="status" aria-live="polite">Saisis ton jeton puis appuie sur Vérifier.</div>
        <p class="notification-small">Le jeton reste sur cet appareil et ne figure pas dans les sauvegardes. Ne colle pas la clé VAPID privée.</p>
        <div class="notification-status"><div><span>Autorisation système</span><strong id="push-permission">${permissionText()}</strong></div></div>
        <button class="primary-btn" id="push-activate" disabled>Activer les notifications sur cet appareil</button>
        <button class="ghost-btn" id="push-disconnect" disabled>Déconnecter cet appareil</button>
      </section>
      </details>
      <p class="notification-small">Une connexion Internet est nécessaire pour modifier la programmation. Masquer le module ne désactive pas un rappel déjà enregistré sur Cloudflare : désactive le rappel général et les catégories, puis enregistre avant de masquer le module.</p>
    </section>
  `;

  const $=id=>container.querySelector("#"+id);
  const root=container.querySelector(".notification-module");
  const enabled=$("notification-enabled"),time=$("notification-time");
  const days=[...root.querySelectorAll(".notification-days input")];
  const tokenInput=$("push-token"),connect=$("push-connect");
  const activate=$("push-activate"),disconnect=$("push-disconnect");
  const save=$("notification-save"),test=$("notification-test");
  const status=$("push-server-status"),badge=$("push-status-badge");
  const remote=$("push-remote"),perm=$("push-permission");
  const feedback=$("push-feedback"),feedbackTitle=$("push-feedback-title");
  const connectionFeedback=$("push-connect-feedback");
  const alive=()=>container.contains(root);
  let token=readLocal(TOKEN_KEY),registration=null,key=null,subscription=null,registered=false,busy=false;
  let previousEndpoint=readLocal(ENDPOINT_KEY);

  function say(title,message) {
    if(!alive())return;
    feedbackTitle.textContent=title;feedback.textContent=message;
  }
  function showConnectionFeedback(message,kind="neutral") {
    if(!alive())return;
    connectionFeedback.textContent=message;
    connectionFeedback.dataset.state=kind;
  }
  function updateButtons() {
    const linked=Boolean(key&&subscription&&registered);
    connect.disabled=busy;
    activate.disabled=busy||!key||!registration||!support()||Notification.permission==="denied";
    save.disabled=busy||!linked;
    test.disabled=busy||!linked;
    disconnect.disabled=busy||!key||(!subscription&&!previousEndpoint);
    perm.textContent=permissionText();
    tokenInput.disabled=busy;
  }
  function mark(text,kind="neutral",label="Non connecté") {
    status.textContent=text;badge.textContent=label;badge.dataset.state=kind;
    $("push-compact-state").textContent=label;
    if(kind==="bad"||kind==="error"||!token||label==="À activer"||label==="À renouveler"||label==="À réactiver")$("push-config").open=true;
  }
  function repaintDays() {
    days.forEach(d=>d.closest("label")?.classList.toggle("active",d.checked));
  }
  days.forEach(d=>d.addEventListener("change",repaintDays));
  $("notification-everyday").addEventListener("click",()=>{days.forEach(d=>d.checked=true);repaintDays();});
  function formValue() {
    const value={enabled:enabled.checked,time:time.value,days:days.filter(d=>d.checked).map(d=>Number(d.value)),message:MESSAGE};
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time))throw new Error("Choisis une heure valide.");
    if(value.enabled&&!value.days.length)throw new Error("Choisis au moins un jour ou désactive le rappel.");
    return value;
  }
  function applyRemote(reminder) {
    if(!reminder)return;
    enabled.checked=Boolean(reminder.enabled);
    time.value=String(reminder.hour).padStart(2,"0")+":"+String(reminder.minute).padStart(2,"0");
    days.forEach(d=>d.checked=Boolean(reminder.weekday_mask&(1<<((Number(d.value)+6)%7))));
    repaintDays();
  }
  async function run(fn) {
    if(busy||!alive())return;
    busy=true;
    try{updateButtons();await fn();}catch(e){say("À vérifier",e?.message||"L’opération a échoué.");}
    finally{busy=false;if(alive())updateButtons();}
  }
  async function removeRemote(endpoint) {
    if(!endpoint)return;
    try{await cloud("/api/unsubscribe",token,{endpoint});}catch(e){if(e.status!==404)throw e;}
  }
  async function refresh(forcedToken=token,store=false) {
    if(!forcedToken){mark("Jeton d’accès nécessaire");return;}
    key=null;registered=false;
    const data=await cloud("/api/public-key",forcedToken);
    const parsed=decodeKey(data.publicKey);
    if(store)storeLocal(TOKEN_KEY,forcedToken);
    token=forcedToken;key=parsed;tokenInput.value="";
    tokenInput.placeholder="Jeton enregistré sur cet appareil";
    mark("Jeton vérifié","good","Vérifié");
    showConnectionFeedback("Jeton vérifié et connexion Cloudflare confirmée.","good");
    if(!support()){
      say("Web Push indisponible","Sur iPhone, ajoute MyHub à l’écran d’accueil et ouvre-le depuis son icône.");
      return;
    }
    registration=await waitRegistration();
    subscription=await registration.pushManager.getSubscription();
    if(!subscription){
      mark("Appareil à activer","neutral","À activer");
      say("Étape suivante","Clique sur Activer les notifications sur cet appareil.");
      return;
    }
    if(!sameKey(subscription,key)){
      mark("Abonnement à renouveler","neutral","À renouveler");
      say("Abonnement précédent","Déconnecte cet appareil, puis active-le avec les clés actuelles.");
      return;
    }
    try{
      const data=await cloud("/api/status",token,{endpoint:subscription.endpoint});
      registered=Boolean(data.ok);
      previousEndpoint=subscription.endpoint;storeLocal(ENDPOINT_KEY,previousEndpoint);
      scheduleCenterSync();
      remote.textContent=remoteDescription(data.reminder);
      applyRemote(data.reminder);
      mark("Appareil relié à Cloudflare","good","Connecté");
      say("Prêt","Modifie tes horaires puis enregistre, ou teste un envoi à distance.");
    }catch(e){
      if(e.status!==404)throw e;
      mark("Appareil à enregistrer","neutral","À activer");
      say("Étape suivante","Clique sur Activer pour enregistrer l’abonnement.");
    }
  }
  async function persist(value) {
    await cloud("/api/subscription",token,{subscription:subscription.toJSON(),reminder:cloudReminder(value)});
    registered=true;
    const old=previousEndpoint;
    previousEndpoint=subscription.endpoint;storeLocal(ENDPOINT_KEY,previousEndpoint);
    await saveSettings(value);
    window.dispatchEvent(new CustomEvent("myhub:data-changed"));
    remote.textContent=remoteDescription(cloudReminder(value));
    mark("Appareil relié à Cloudflare","good","Connecté");
    if(old&&old!==previousEndpoint){
      try{await removeRemote(old);}catch{say("Rappel enregistré","Le nouvel abonnement fonctionne, mais l’ancien n’a pas pu être retiré.");return;}
    }
    say("Rappel enregistré",value.enabled?"Cloudflare a confirmé la programmation.":"Cloudflare a confirmé la désactivation.");
  }
  async function checkConnection(event) {
    event?.preventDefault();
    if(busy||!alive())return;
    // Accepte aussi une ligne entière copiée depuis le terminal.
    const entered=tokenInput.value.trim().replace(/^MYHUB_ACCESS_TOKEN\s*=\s*/i,"").trim();
    const candidate=entered||token;
    if(!candidate||! /^[A-Za-z0-9_-]{43}$/.test(candidate)){
      const message=candidate?"Le jeton doit contenir 43 caractères. Colle MYHUB_ACCESS_TOKEN, pas une clé VAPID.":"Le champ est vide. Colle ton jeton MYHUB_ACCESS_TOKEN.";
      showConnectionFeedback(message,"bad");
      mark("Jeton à renseigner","bad","À vérifier");
      say("À vérifier",message);
      return;
    }
    tokenInput.blur();
    connect.textContent="Vérification en cours…";
    showConnectionFeedback("Connexion au serveur Cloudflare…");
    mark("Vérification…","neutral","En cours");
    await run(async()=>{
      try{
        await refresh(candidate,true);
        if(registered)showConnectionFeedback("Appareil connecté. Tu peux tester les notifications.","good");
        else if(key&&registration)showConnectionFeedback("Jeton accepté. Appuie sur Activer les notifications.","good");
      }catch(e){
        const message=e?.message||"Connexion impossible.";
        if(!key)mark("Connexion non confirmée","bad","À vérifier");
        showConnectionFeedback(message,"bad");
        throw e;
      }
    });
    if(alive())connect.textContent=CONNECT_LABEL;
  }
  connect.addEventListener("click",checkConnection);
  tokenInput.addEventListener("keydown",event=>{
    if(event.key==="Enter")checkConnection(event);
  });
  activate.addEventListener("click",()=>run(async()=>{
    const value=formValue();
    if(!key||!registration)throw new Error("Vérifie d’abord ton jeton.");
    if(subscription&&!sameKey(subscription,key))throw new Error("Déconnecte l’ancien abonnement avant de recommencer.");
    // subscribe doit être lancé directement depuis le clic iOS.
    if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    await persist(value);
  }));
  save.addEventListener("click",()=>run(async()=>{await persist(formValue());}));
  test.addEventListener("click",()=>run(async()=>{
    let result;
    try{result=await cloud("/api/test",token,{endpoint:subscription.endpoint});}
    catch(e){
      if(e.status===410){
        // Le service a supprimé l'abonnement expiré; repartir avec une nouvelle souscription.
        await subscription.unsubscribe().catch(()=>{});
        subscription=await registration.pushManager.getSubscription();
        registered=false;previousEndpoint="";storeLocal(ENDPOINT_KEY,"");
        mark("Abonnement expiré","bad","À réactiver");
        remote.textContent="Aucun rappel confirmé pour cet appareil.";
      }
      throw e;
    }
    if(!result.ok)throw new Error("Envoi non confirmé.");
    say("Test accepté","Le service Web Push a accepté la notification. Vérifie sa réception sur ton iPhone.");
  }));
  disconnect.addEventListener("click",()=>run(async()=>{
    if(!confirm("Arrêter les rappels Cloudflare pour cet appareil et supprimer son abonnement ?"))return;
    for(const endpoint of new Set([subscription?.endpoint,previousEndpoint].filter(Boolean)))await removeRemote(endpoint);
    if(subscription)await subscription.unsubscribe();
    storeLocal(ENDPOINT_KEY,"");storeLocal(TOKEN_KEY,"");
    subscription=null;registered=false;token="";key=null;previousEndpoint="";
    settings={...settings,enabled:false};await saveSettings(settings);
    enabled.checked=false;tokenInput.placeholder="Coller le jeton généré sur ton Mac";
    mark("Appareil déconnecté");remote.textContent="Aucun rappel programmé.";
    showConnectionFeedback("Saisis ton jeton pour reconnecter cet appareil.");
    say("Déconnecté","Les rappels de cet appareil ont été arrêtés.");
  }));

  await renderCenter($("notification-center"));
  updateButtons();
  if(token) {
    connect.textContent="Vérification en cours…";
    showConnectionFeedback("Vérification du jeton enregistré…");
    await run(async()=>{try{await refresh();}catch(e){
      if(!key)mark("Connexion non confirmée","bad","À vérifier");
      showConnectionFeedback(e?.message||"Connexion impossible.","bad");
      throw e;
    }});
    if(alive())connect.textContent=CONNECT_LABEL;
  }else{
    mark("Jeton d’accès nécessaire");updateButtons();
  }
}
