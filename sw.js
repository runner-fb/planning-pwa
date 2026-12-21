/* Beauregard V2 — service worker.
 * Rôle : servir la coquille (CSS/JS) hors réseau. L'API Apps Script n'est
 * jamais mise en cache. Le HTML est rafraîchi par le réseau et conservé
 * uniquement pour permettre un redémarrage hors ligne.
 */
const SHELL = 'beauregard-v2-shell-49-parcours';
const SHELL_FILES = [
  './',
  './index.html',
  './reception.html','./planning.html',
  './style.css','./style.css?v=1',
  './base.css?v=borgar49',
  './theme.css',
  './themes/2027/theme.css?v=20261028-admin9',
  './config.js',
  './contact-photos.js',
  './js/boot.js',
  './js/terrain-state.js',
  './js/handover.js?v=borgar49',
  './js/screens-handover.js?v=borgar49',
  './js/queue.js?v=borgar49',
  './js/transport.js?v=borgar49',
  './js/screens-team.js',
  './js/screens-shifts.js',
  './app.js?v=borgar49',
  './js/admin-ux.js?v=borgar49',
  './assets/beauregard-2027.jpg',

  './js/runner-entry.js?v=borgar49','./js/runner-operational.js?v=borgar49', './js/runner-planning.js?v=borgar49', './js/runner-planning-ui.js?v=borgar49',
  './manifest.json?v=borgar49',
  './icon-192.png','./icon-512.png','./icon-512-maskable.png','./icon.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => Promise.all(SHELL_FILES.map((f) => c.add(f).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('beauregard-') && k !== SHELL)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (err) {
    return;
  }
  // Photos déjà consultées : conserver les originaux pour la consultation hors ligne.
  if (url.origin !== self.location.origin) {
    if(req.destination==='image' && url.protocol==='https:'){
      e.respondWith(caches.open('runner-contact-photos-v1').then(async cache=>{
        const local=await cache.match(req);if(local)return local;
        try {const response=await fetch(req);if(response.ok||response.type==='opaque'){await cache.put(req,response.clone());return response;}return (await cache.match(req))||response;}
        catch(error){const saved=await cache.match(req);if(saved)return saved;throw error;}
      }));
    }
    return;
  }

  if(req.mode==='navigate'){
    e.respondWith(caches.open(SHELL).then(async cache=>{
      const key=url.pathname.endsWith('/')?'./index.html':url.pathname;
      try{
        const res=await fetch(req,{cache:'no-cache'});
        if(res.ok)await cache.put(key,res.clone());
        if(res.ok||res.status<500)return res;
      }catch(e){}
      return (await cache.match(key))||(await cache.match('./index.html'))||Response.error();
    }));
    return;
  }
  // Coquille locale immédiate ; actualisation discrète pour la prochaine ouverture.
  e.respondWith(caches.open(SHELL).then(async cache => {
    const hit = await cache.match(req);
    const update = fetch(req).then(async response => {
      if(response.ok) await cache.put(req,response.clone());
      return response;
    });
    e.waitUntil(update.catch(()=>{}));
    if(hit) return hit;
    try{return await update;}catch(error){
      if(req.mode==='navigate')return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    }
  }));
});

self.addEventListener('push',event=>{
  if(!event.data)return;
  const data=event.data.json(),destination=data.destination==='messages'?'messages':'validation';
  event.waitUntil(self.registration.showNotification(data.title||'Borgar',{icon:'./icon-192.png',tag:data.id,data:{destination},body:'Ouvre ton espace pour consulter les détails.'}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL('./',self.registration.scope);url.hash=event.notification.data?.destination==='messages'?'messages':'validation';
  event.waitUntil(clients.openWindow(url.href));
});
