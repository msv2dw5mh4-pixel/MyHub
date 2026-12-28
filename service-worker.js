const CACHE = "myhub-v36-2-fiabilite";

const ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./css/theme.css",
  "./css/minimal.css",
  "./css/dashboard.css",
  "./css/construction.css",
  "./css/stats.css",
  "./css/stock.css",
  "./css/tracker.css",
  "./css/sport.css",
  "./css/objectives.css",
  "./css/planning.css",
  "./css/maintenance.css",
  "./css/living.css",
  "./css/documents.css",
  "./css/budget.css",
  "./css/projects.css",
  "./css/learning.css",
  "./css/ideas.css",
  "./css/search.css",
  "./css/people.css",
  "./css/meals.css",
  "./css/rental.css",
  "./css/notifications.css",
  "./css/timeclock.css",
  "./js/app.js",
  "./js/core/db.js",
  "./js/core/dashboard_layout.js",
  "./js/core/quick_actions.js",
  "./js/core/construction.js",
  "./js/core/progression.js",
  "./js/core/notification_center.js",
  "./js/core/version.js",
  "./js/core/theme.js",
  "./js/core/updater.js",
  "./js/core/modules.js",
  "./js/core/ui.js",
  "./js/core/task_modal_guard.js",
  "./js/core/task_folders.js",
  "./js/core/objective_tasks.js",
  "./js/core/maintenance_tasks.js",
  "./js/core/document_tasks.js",
  "./js/core/learning_sync.js",
  "./js/core/sport_planner.js",
  "./js/core/sport_insights.js",
  "./js/core/sport_catalog.js",
  "./js/core/integrity.js",
  "./js/core/tracker_automation.js",
  "./js/core/tracker_lifecycle.js",
  "./js/core/living_tasks.js",
  "./js/core/backup.js",
  "./js/core/backup_policy.js",
  "./js/core/data_audit.js",
  "./js/core/people_tasks.js",
  "./js/core/meal_seed.js",
  "./js/modules/dashboard.js",
  "./js/modules/construction.js",
  "./js/modules/stats.js",
  "./js/modules/tasks.js",
  "./js/modules/stock.js",
  "./js/modules/tracker.js",
  "./js/modules/sport.js",
  "./js/modules/objectives.js",
  "./js/modules/planning.js",
  "./js/modules/maintenance.js",
  "./js/modules/living.js",
  "./js/modules/documents.js",
  "./js/modules/budget.js",
  "./js/modules/projects.js",
  "./js/modules/learning.js",
  "./js/modules/ideas.js",
  "./js/modules/modules.js",
  "./js/modules/settings.js",
  "./js/modules/search.js",
  "./js/modules/people.js",
  "./js/modules/meals.js",
  "./js/modules/shopping.js",
  "./js/modules/rental.js",
  "./js/modules/notifications.js",
  "./js/modules/notification_center.js",
  "./js/modules/timeclock.js",
  "./manifest.webmanifest",
  "./assets/icons/icon-192.svg",
  "./assets/icons/icon-512.svg",
  "./assets/icons/genesis-180.png",
  "./assets/icons/genesis-192.png",
  "./assets/icons/genesis-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(()=>self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith("myhub-") && key !== CACHE)
          .map(key => caches.delete(key))
      )
    ).then(()=>self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  // Les appels Cloudflare authentifiés ne doivent jamais être mis en cache.
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(
      fetch(new Request(event.request, { cache: "no-store" }))
    );
    return;
  }

  event.respondWith(
    fetch(event.request).then(async response => {
        if(!response.ok)throw Error("Ressource indisponible");
        const type=response.headers.get("content-type")||"";
        if(event.request.destination==="script"&&/text\/html/i.test(type))throw Error("Script invalide");
        if(event.request.destination==="style"&&/text\/html/i.test(type))throw Error("Style invalide");
        try{const cache=await caches.open(CACHE);await cache.put(event.request,response.clone());}catch{}
        return response;
      })
      .catch(() =>
        caches.open(CACHE).then(cache=>cache.match(event.request,{ignoreSearch:true}).then(cached=>cached||(event.request.mode==="navigate"?cache.match("./index.html"):Response.error())))
      )
  );
});


self.addEventListener("push", event => {
  let payload = {
    title: "MyHub",
    body: "C’est l’heure de compléter MyHub"
  };

  try {
    if (event.data) {
      const incoming = event.data.json();
      payload = { ...payload, ...incoming };
    }
  } catch {}

  event.waitUntil(
    self.registration.showNotification(payload.title || "MyHub", {
      body: payload.body || "C’est l’heure de compléter MyHub",
      icon: "./assets/icons/icon-192.png",
      badge: "./assets/icons/icon-192.png",
      tag: payload.tag || "myhub-reminder",
      data: payload.data || { route: "dashboard" }
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      const review=event.notification.data?.route==="construction";
      const backup=event.notification.data?.route==="settings";
      const target=new URL(review?"./?review=weekly":backup?"./?backup=1":"./",self.registration.scope).href;
      for (const client of list) {
        if ("focus" in client) return (review||backup)&&"navigate" in client ? client.navigate(target).then(c=>c?.focus()||clients.openWindow(target)) : client.focus();
      }
      if (clients.openWindow) return clients.openWindow(target);
      return null;
    })
  );
});


self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
