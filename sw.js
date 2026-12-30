/* Un lot par version. À chaque livraison, changer RELEASE et les paramètres
 * ?v=beauregard… dans index.html ensemble. Les données de travail et les photos
 * sont indépendantes de ce cache d'interface. */
const RELEASE = 'beauregard73';
const PREFIX = 'beauregard-v2-shell-';
const SHELL = PREFIX + RELEASE.replace(/^beauregard/,'') + '-parcours';
const SHELL_FILES = [
  './index.html',
  './reception.html','./planning.html',
  './style.css','./style.css?v=1',
  './base.css?v=RELEASE',
  './theme.css',
  './themes/2027/theme.css?v=RELEASE',
  './terrain.css?v=RELEASE',
  './assets/roboto-condensed-800.woff2',
  './assets/festival-2027.css?v=RELEASE',
  './themes/2027/interface.css?v=RELEASE',
  './config.js',
  './contact-photos.js',
  './js/boot.js',
  './js/terrain-state.js?v=RELEASE',
  './js/handover.js?v=RELEASE',
  './js/shift-people.js?v=RELEASE',
  './js/screens-handover.js?v=RELEASE',
  './js/queue.js?v=RELEASE',
  './js/transport.js?v=RELEASE',
  './js/screens-team.js?v=RELEASE',
  './js/screens-shifts.js?v=RELEASE',
  './js/notifications.js?v=RELEASE',
  './app.js?v=RELEASE',
  './js/admin-ux.js?v=RELEASE',
  './assets/beauregard-2027.jpg',

  './js/runner-entry.js?v=RELEASE','./js/runner-operational.js?v=RELEASE', './js/runner-planning.js?v=RELEASE', './js/runner-planning-ui.js?v=RELEASE',
  './manifest.json',
  './icon-192.png?v=RELEASE','./icon-512.png?v=RELEASE','./icon.svg?v=RELEASE',
  './icon-192-maskable.png?v=RELEASE','./icon-512-maskable.png?v=RELEASE',
  './badge-navette-96.png?v=RELEASE'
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
  // Les anciennes installations peuvent encore demander le manifeste avec un numéro de version.
  const legacyManifest = path==='manifest.json' && /^\?v=beauregard\d+$/.test(url.search);
  if (entry || legacyManifest || SHELL_FILES.includes('./'+path+url.search)) {
    e.respondWith(caches.open(SHELL).then(async cache => {
      const key = entry ? './index.html' : legacyManifest ? './manifest.json' : req;
      const match = await cache.match(key);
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

// Une notification n'ouvre qu’un écran connu de Runner, jamais une URL du message.
self.addEventListener('push',event=>{
  let msg={};try{msg=event.data?.json()||{}}catch(_){}
  const hour=/^\d\d:\d\d$/.test(msg.hour||'')?msg.hour:'';
  const types=new Map([
    ['planning',[msg.reminder?'Pense à valider ton planning':msg.changed?'Ton planning a changé':'Ton planning est disponible','Ouvre Runner pour le vérifier.','validation']],
    ['shifts',['Ton shift commence bientôt',hour?'Début prévu à '+hour+'. Vérifie ton affectation.':'Vérifie ton affectation dans Runner.','planning']],
    ['messages',[msg.urgent?'Message urgent':'Message important','Ouvre Runner pour le lire.','messages']],
    ['vehicles',['Contrôle véhicule bloqué','Vérifie si une intervention est nécessaire.','blocages']],
    ['test',['Beauregard · Test réussi','Cet appareil reçoit les notifications.','notifications']]
  ]);
  const [title,body,destination]=types.get(msg.kind)||['Beauregard','Une information t’attend dans Runner.',msg.destination==='messages'?'messages':'validation'];
  // Android utilise le masque du badge près de l'heure et l'icône couleur dans la notification.
  event.waitUntil((async()=>{
    const general=msg.kind==='messages'&&msg.general===true;
    if(typeof caches!=='undefined'){
      let state;
      try{
        const cache=await caches.open('runner-alerts-v68');
        const record=await cache.match(new URL('./.runner-notifications',self.registration.scope));
        if(record)state=await record.json();
      }catch(_){return;}
      if(msg.binding||state){
        if(!state||!msg.binding||state.binding!==msg.binding)return;
        if(general?!state.general:!(state.expires>Date.now()))return;
      }
    }
    await self.registration.showNotification(title,{body,icon:'./icon-192.png?v='+RELEASE,
    badge:'./badge-navette-96.png?v='+RELEASE,
    tag:'runner-'+(msg.kind==='vehicles'?'blocages':String(msg.id||destination).slice(0,40)),data:{destination,general}});
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const dest=event.notification.data?.destination;
  const url=new URL('./',self.registration.scope);
  if(['planning','validation','messages','blocages','notifications'].includes(dest))url.hash=dest;
  event.waitUntil((async()=>{
    for(const c of await self.clients.matchAll({type:'window'})){
      const open=new URL(c.url);
      if(open.origin!==url.origin||![url.pathname,url.pathname+'index.html'].includes(open.pathname)||open.search)continue;
      try{await c.focus();c.postMessage({type:'RUNNER_ALERT',destination:dest});return}catch(_){}
    }
    await self.clients.openWindow(url.href);
  })());
});

