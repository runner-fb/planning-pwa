/* Un lot par version. À chaque livraison, changer RELEASE et les paramètres
 * ?v=beauregard… dans index.html ensemble. Les données de travail et les photos
 * sont indépendantes de ce cache d'interface. */
const RELEASE = 'beauregard52';
const PREFIX = 'beauregard-v2-shell-';
const SHELL = PREFIX + RELEASE.replace(/^beauregard/,'') + '-parcours';
const SHELL_FILES = [
  './index.html',
  './reception.html','./planning.html',
  './style.css','./style.css?v=1',
  './base.css?v=RELEASE',
  './theme.css',
  './themes/2027/theme.css?v=20261028-admin9',
  './terrain.css?v=RELEASE',
  './config.js',
  './contact-photos.js',
  './js/boot.js',
  './js/terrain-state.js',
  './js/handover.js?v=RELEASE',
  './js/shift-people.js?v=RELEASE',
  './js/screens-handover.js?v=RELEASE',
  './js/queue.js?v=RELEASE',
  './js/transport.js?v=RELEASE',
  './js/screens-team.js?v=RELEASE',
  './js/screens-shifts.js',
  './app.js?v=RELEASE',
  './js/admin-ux.js?v=RELEASE',
  './assets/beauregard-2027.jpg',

  './js/runner-entry.js?v=RELEASE','./js/runner-operational.js?v=RELEASE', './js/runner-planning.js?v=RELEASE', './js/runner-planning-ui.js?v=RELEASE',
  './manifest.json?v=RELEASE',
  './icon-192.png','./icon-512.png','./icon-512-maskable.png','./icon.svg'
].map(path => path.replace('?v=RELEASE', '?v=' + RELEASE));


self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Un serveur en cours de publication ou une coupure ne doivent pas
    // remplacer une application complète par un téléchargement partiel.
    const html = await fetch('./index.html', { cache:'reload' });
    if (!html.ok || !(await html.clone().text()).includes('src="./app.js?v=' + RELEASE + '"')) {
      throw Error('Publication encore incomplète');
    }
    const assets = SHELL_FILES.filter(file=>file!=='./index.html');
    await cache.addAll(assets.map(file=>new Request(file,{cache:'reload'})));
    await cache.put('./index.html',html);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== SHELL);
    await Promise.all(old.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Une page déjà ouverte reste utilisable. Seul l'utilisateur la recharge.
self.addEventListener('message', event => {
  if (event.data?.type === 'RUNNER_BUILD' && event.ports[0]) {
    event.ports[0].postMessage(RELEASE);
  }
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

  if(!url.href.startsWith(self.registration.scope)) return;

  // Pour l'application installée, HTML et scripts proviennent du même lot.
  // Les liens directs et les paramètres de l'URL restent intacts.
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const entry = req.mode==='navigate' && (path==='' || path==='index.html');
  if (entry || SHELL_FILES.includes('./'+path+url.search)) {
    e.respondWith(caches.open(SHELL).then(async cache => {
      const match = await cache.match(entry?'./index.html':req);
      return match || fetch(req,{cache:'reload'});
    }));
    return;
  }
  if (req.mode==='navigate') {
    e.respondWith(fetch(req,{cache:'no-cache'}).catch(async () => {
      const cache = await caches.open(SHELL);
      return (await cache.match(url.pathname)) || (await cache.match('./index.html')) || Response.error();
    }));
    return;
  }
  // Ne pas mémoriser les réponses d'API ni les requêtes inconnues.
  if(req.destination!=='image') return;
  e.respondWith(caches.open(SHELL).then(async cache => {
    const hit = await cache.match(req);
    if(hit) return hit;
    const res = await fetch(req);
    if(res.ok) await cache.put(req,res.clone()).catch(()=>{});
    return res;
  }));
});

self.addEventListener('push',event=>{
  if(!event.data)return;
  const data=event.data.json(),destination=data.destination==='messages'?'messages':'validation';
  event.waitUntil(self.registration.showNotification(data.title||'Beauregard',{icon:'./icon-192.png',tag:data.id,data:{destination},body:'Ouvre ton espace pour consulter les détails.'}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL('./',self.registration.scope);url.hash=event.notification.data?.destination==='messages'?'messages':'validation';
  event.waitUntil(clients.openWindow(url.href));
});
