/* Beauregard V2 — app.js (socle, Équipe, Créneaux, Concerts, Préparation)
 * Transport = fetch GET JSON, repris de la V1.
 * Queue = file d'actions hors ligne (IndexedDB, point 62 du cahier des charges).
 *
 * Synchronisation : le serveur renvoie un paquet complet au premier appel,
 * puis seulement les éléments modifiés. L'application FUSIONNE ces paquets.
 *
 * Créneaux et Concerts : un seul écouteur de clic, posé sur #pageContent qui
 * existe en permanence. Il n'est jamais posé sur les boutons eux-mêmes :
 * les boutons sont détruits et recréés à chaque render().
 * L'enregistrement ne dépend plus de l'événement submit.
 *
 * SUPPRESSION : une action "remove", jamais un active:false.
 * La ligne est retirée par son id, rien d'autre.
 *
 * PRÉPARATION : quatre blocs dépliables, chacun s'enregistrant seul.
 * Voir renderSetup et saveSetupBloc pour la double nomenclature
 * lecture (bundle) / écriture (feuille CONFIG_EDITION).
 */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s === undefined || s === null ? "" : s).replace(
      /[&<>"']/g,
      function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      }
    );
  };

  var ROLE = { benevole: "Bénévole", referent: "Référent", admin: "Organisation", vehicles: "Véhicules" };

  function vehicleIcon(kind){
    const paths={
      car:'<path d="M3 11l2.4-6a2 2 0 0 1 1.9-1.3h9.4A2 2 0 0 1 18.6 5l2.4 6M2 9l2 1m16 0 2-1M4 17v3h3v-3m10 0v3h3v-3"/><rect x="2.5" y="10" width="19" height="7" rx="2"/><path d="M6 13.5h2m8 0h2"/>',
      shift:'<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
      fuel:'<path d="M3 21h12m-10 0V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M5 10h9m0 3h1a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4m4 7h-1a2 2 0 0 1-2-2V6"/>',
      damage:'<path d="M3 4h18v16H3zM14 4l-4 6 5 2-5 8M12 14l-5-1M13 8l5 1"/>',
      repair:'<path d="M21 5a6 6 0 0 1-7.5 7.5l-8 8a2.1 2.1 0 0 1-3-3l8-8A6 6 0 0 1 18 2l-4 4 3 3z"/>',
      stop:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
      start:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
      done:'<path d="m4 12 5 5L20 6"/>',
      pending:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'
    };
    return '<svg class="vehicle-symbol" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[kind]+'</svg>';
  }
  function navIcon(key){
    if(key==='mail')return '<span class="br-mail-icon" aria-hidden="true">@</span>';
    if(key==='vehicles'||key==='terrain')return vehicleIcon(key==='vehicles'?'car':'shift');
    const paths={
      home:'M3 11 12 3l9 8v10h-6v-7H9v7H3z',dashboard:'M3 3h7v10H3zM14 3h7v6h-7zM14 13h7v8h-7zM3 17h7v4H3z',
      myshifts:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5 3 3 5-5',
      brunches:'M3 9h14v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 10h2a3 3 0 0 1 0 6h-2M2 22h17M6 3v3m4-4v4m4-3v3',
      planning:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M3 15h18M9 10v11m6-11v11',
      contacts:'M6 3h14v18H6zM3 7h4M3 12h4M3 17h4M15 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 17c0-4 8-4 8 0',
      team:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21c0-8 14-8 14 0m1-16c4 1 4 6 0 7m1 3c3 1 4 3 4 5',
      messages:'M3 5h18v14H3zM3 6l9 7 9-7',sms:'M3 4h18v13H9l-6 4zM7 9h10M7 12h6',
      tel:'M7 3H4Q2 3 3 8c2 7 6 11 13 13q5 1 5-1v-4l-5-2-2 2a14 14 0 0 1-6-6l2-2z',
      concerts:'M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
      syncstatus:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
      simulations:'M4 4v16M12 4v16M20 4v16M1 8h6m2 8h6m2-6h6',
      menu:'M3 6h18M3 12h18M3 18h18',
      setup:'M5 5h14v14H5zM10 2v5M14 2v5M10 17v5M14 17v5M2 10h5m-5 4h5m10-4h5m-5 4h5'
    };
    return '<svg class="br-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[key==='creneaux'?'myshifts':key]||'M5 4h14v17H5zM9 3h6v4H9zM8 12h8M8 16h6')+'"/></svg>';
  }

  /* Navigation par parcours : les entrées pointent uniquement vers des écrans existants. */
  var NAV_GROUPS = {
    admin: [
      {title:"Pilotage",items:[["Tableau de bord","dashboard"]]},
      {title:"Préparer",items:[["Édition","setup"],["Besoins véhicules","vehicles"],["Bénévoles","team"],["Créneaux","creneaux"],["Concerts","concerts"],["Formulaire","forms"]]},
      {title:"Organiser",items:[["Simulation","simulations"],["Planning final","planning"],["Brunchs","brunches"]]},
      {title:"Communiquer",items:[["Messages","messages"],["Contacts","contacts"]]}
    ],
    referent:[{title:"Sur le terrain",items:[["Accueil","home"],["Shift","terrain"],["Équipe","team"],["Véhicules","vehicles"]]}],
    benevole:[{title:"Mon festival",items:[["Accueil","home"],["Véhicules","vehicles"]]}],
    vehicles:[{title:"Logistique",items:[["Accueil","home"],["Véhicules","vehicles"]]}]
  };
  for(const role of ['referent','benevole']) NAV_GROUPS[role].push(
    {title:'Mon organisation',items:[['Mes créneaux','myshifts'],['Planning','planning'],...(role==='benevole'?[['Disponibilités','form']]:[])]},
    {title:'Vie du festival',items:[['Contacts','contacts'],['Messages','messages'],['Concerts','concerts']]},
    {title:'Sur cet appareil',items:[['Synchronisation','syncstatus']]});
  var NAV = Object.keys(NAV_GROUPS).reduce(function(out,role){
    out[role] = NAV_GROUPS[role].reduce(function(rows,g){return rows.concat(g.items);},[]);
    return out;
  },{});
  var NAV_MOBILE = {
    admin: [["Accueil", "dashboard"], ["Préparer", "prepare"], ["Organiser", "simulations"], ["Planning","planning"]],
    referent: [["Accueil", "home"], ["Shift", "terrain"], ["Planning", "planning"], ["Équipe", "team"], ["Véhicules", "vehicles"]],
    benevole: [["Accueil", "home"], ["Mes créneaux", "myshifts"], ["Planning", "planning"], ["Contacts", "contacts"], ["Véhicules", "vehicles"]],
    vehicles: [["Accueil", "home"], ["Véhicules", "vehicles"]]
  };

  var META = {
    syncstatus: ['SUR CET APPAREIL','Synchronisation','Version locale et actions à envoyer.'],
    prepare: ["PRÉPARER", "Préparer l’édition", "Les étapes avant de construire le planning."],
    dashboard: ["PILOTAGE DE L’ÉDITION", "Tableau de bord", "Avancement réel, indicateurs et prochaines actions."],
    home: ["MON FESTIVAL", "Accueil", "L'essentiel de ton engagement, disponible hors ligne."],
    myshifts: ["MON ENGAGEMENT", "Mes créneaux", "Tes missions, tes rôles et tes horaires."],
    brunches: ["ORGANISER", "Brunchs", "Horaires et affectations en complément du planning."],
    planning: ["ORGANISER", "Planning final", "Publication, modifications et prise de connaissance."],
    contacts: ["CARNET D'ÉQUIPE", "Contacts", "Les personnes utiles pendant le festival."],
    team: ["ÉQUIPE", "Bénévoles", "Fiches, contraintes, groupes et accès de l'édition."],
    vehicles: ["LOGISTIQUE", "Véhicules", "Parc, états des lieux et incidents."],
    messages: ["INFORMATIONS", "Messages", "Consignes et actualités de l'équipe."],
    tools: ["ESPACE RÉFÉRENT", "Outils", "Accès aux modules de suivi."],
    setup: ["PRÉPARER", "Édition", "Paramètres, état et remise à zéro."],
    creneaux: ["CYCLE DE L'ÉDITION", "Créneaux", "Horaires, effectifs et journées de l'édition."],
    concerts: ["PROGRAMMATION", "Concerts", "Artistes, scènes et horaires de passage."],
    forms: ["PRÉPARER", "Formulaire", "Ouverture, envois et réponses depuis Sheets."],
    simulations: ["ORGANISER", "Simulation", "Une seule simulation en cours, à contrôler avant publication."],
    arbitrations: ["DÉCISIONS", "Arbitrages", "Traiter les points à décider."],
    rotations: ["ÉQUILIBRE", "Rotations", "Répartition Conducteur / Chargeur."],
    checks: ["QUALITÉ", "Contrôles", "Repérer et résoudre les anomalies."],
    validation: ["AVANT PUBLICATION", "Validation", "Dernières vérifications du planning."],
    publication: ["MISE EN LIGNE", "Publication", "Publier la version retenue."],
    form: ["DISPONIBILITÉS", "Mon formulaire", "Choix de créneaux et concerts."],
    terrain: ["PENDANT LE FESTIVAL", "Suivi terrain", "Créneaux et changements sur place."]
  };

  var COLLECTIONS = [
    "people", "access", "shifts", "missions", "concerts", "forms", "simulations",
    "assignments", "rotations", "arbitrations", "terrain", "vehicles",
    "receptions", "incidents", "messages", "reads", "publications",
    "conflicts", "amendments", "deliveries"
  ];

  var state = {
    user: null, role: "", data: null, page: "home", version: 0, pending: 0,
    syncError: "", lastSyncAt: 0, syncing: false, personId: "", shiftMode: "", shiftId: "", concertMode: "", concertId: "", open: ""
  };
  var CACHE_KEY = "planning_v2_bundle";
  var BOOT = window.Boot || null;
  var writeBusy = false;

  function bootDone() { if (BOOT && BOOT.done) BOOT.done(); else hideBoot(); }
  function bootFail(m) { if (BOOT && BOOT.fail) BOOT.fail(m); else { hideBoot(); showLogin(); } }
  function bootSkip() { if (BOOT && BOOT.skip) BOOT.skip(); else hideBoot(); }
  function hideBoot() { var b = $("#bootScreen"); if (b) b.classList.add("hidden"); }
  function showLogin() { var l = $("#loginScreen"); if (l) l.classList.remove("hidden"); }

  function sessionStore(){
    return !sessionStorage.getItem('runner_session_v3') && localStorage.getItem('runner_session_v3') ? localStorage : sessionStorage;
  }
  function saveLocal() {
    if(state.testMode)return;
    try {
      sessionStore().setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), uiVersion: 4, sessionExpires: Transport.session?.()?.expires, version: state.version, lastSyncAt: state.lastSyncAt, role: state.role, authRole: state.authRole || state.role, data: state.data }));
    } catch (e) { throw new Error("Stockage local indisponible : les données ne sont pas garanties après fermeture."); }
  }
  function readLocal() {
    try {
      var raw = JSON.parse(sessionStore().getItem(CACHE_KEY) || "null");
      return raw && raw.data ? raw : null;
    } catch (e) { return null; }
  }

  var keyOf = function (k, row) {
    if (!row) return "";
    return k === "access" ? row.personId : row.id;
  };

  function mergeBundle(bundle) {
    if (!bundle) return state.data || {};
    var current = state.data || {};

    if (bundle.full === true || !current.config) {
      var fresh = { config: bundle.config || current.config || {}, user: bundle.user || current.user || {} };
      COLLECTIONS.forEach(function (k) { fresh[k] = bundle[k] || []; });
      if (bundle.responseStats) fresh.responseStats = bundle.responseStats;
      return fresh;
    }

    var next = { config: bundle.config || current.config, user: bundle.user || current.user, responseStats: bundle.responseStats || current.responseStats || null };
    COLLECTIONS.forEach(function (k) {
      var received = bundle[k];
      var hasIds = bundle.ids && Object.prototype.hasOwnProperty.call(bundle.ids, k);
      if (received === undefined && !hasIds) { next[k] = current[k] || []; return; }

      var byKey = {};
      (current[k] || []).forEach(function (row) { var id = keyOf(k, row); if (id) byKey[id] = row; });
      (received || []).forEach(function (row) { var id = keyOf(k, row); if (id) byKey[id] = row; });
      if (hasIds) {
        var keep = {};
        (bundle.ids[k] || []).forEach(function (id) { if (byKey[id]) keep[id] = byKey[id]; });
        byKey = keep;
      }
      next[k] = Object.keys(byKey).map(function (id) { return byKey[id]; });
    });
    return next;
  }

  function notice(msg,type){
    const problem=document.querySelector('#runnerSurvey[open] [data-problem]');
    if(problem&&type==='error'){problem.textContent=msg;problem.scrollIntoView({block:'nearest'});return;}
    var n=$('#appNotice'),t=$('#noticeText');if(!n)return;
    (t||n).textContent=msg;n.dataset.type=type||'info';n.classList.remove('hidden');
    clearTimeout(notice.t);
    if(type==='success')notice.t=setTimeout(function(){n.classList.add('hidden');},10000);
  }

  function lastUpdate(){
    if(!state.lastSyncAt)return 'Aucune synchronisation';
    const at=new Date(state.lastSyncAt);
    const time=at.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
    return at.toDateString()===new Date().toDateString()?time:
      at.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})+' à '+time;
  }

  function syncBadge() {
    const el = $('#connectionText');
    if (!el) return;
    let text,kind;
    if(!navigator.onLine){text='Hors ligne';kind='offline';}
    else if(state.slow){text='Réseau lent';kind='offline';}
    else if(state.syncing){text='↻ Synchronisation…';kind='busy';}
    else if(state.syncError){text=state.networkIssue?'Réseau instable':'Échec de synchronisation';kind='bad';}
    else if(state.blocked){text='Synchronisation incomplète';kind='bad';}
    else if(state.received){text='Reçu · actualisation en attente';kind='busy';}
    else if(state.pending){text='Sur ce téléphone';kind='busy';}
    else {text=state.lastSyncAt?'✓ Synchronisé · '+lastUpdate():'Synchronisation nécessaire';kind='ok';}
    if(state.retryablePending)text+=' · '+state.retryablePending+(state.retryablePending>1?' envois en attente':' envoi en attente');
    if(state.blocked)text+=' · '+state.blocked+' à vérifier';
    if((kind==='offline'||kind==='bad')&&!state.pending&&state.lastSyncAt)text+=' · '+lastUpdate();
    var detail=$('#volunteerSyncDetails');
    if(!detail&&$('#mobileSyncStatus')){detail=document.createElement('button');detail.id='volunteerSyncDetails';detail.className='quiet-button';detail.textContent='Détails';detail.onclick=function(){go('syncstatus');};$('#mobileSyncStatus').appendChild(detail);}
    if(detail)detail.hidden=state.page==='syncstatus'||!(state.pending||state.received||state.syncError||state.slow||!navigator.onLine);
    if(state.testMode)text='Mode test · données locales · '+new Date(appNow()).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    const info=$('#syncSummary');
    if(info){
      let detailText='Dernière synchronisation · '+lastUpdate();
      if(!navigator.onLine)detailText+='\nHors ligne. La synchronisation reprendra avec le réseau, quand Runner sera ouvert.';
      else if(state.slow||state.networkIssue)detailText+='\nRéseau instable. Tu peux continuer ici. Runner réessaie automatiquement.';
      else if(state.syncError)detailText+='\n'+state.syncError;
      else if(state.syncing)detailText+='\nSynchronisation en cours…';
      if(state.retryablePending)detailText+='\nLes envois en attente sont enregistrés ici. Le serveur n’a pas encore confirmé leur réception.';
      if(state.received)detailText+='\nLe serveur a reçu des actions. Cet appareil attend la mise à jour.';
      info.textContent=detailText;
      const btn=$('#syncChanges');
      if(btn)btn.disabled=state.syncing;
      const check=$('#checkRunnerUpdate');
      if(check)check.disabled=!navigator.onLine;
      const retry=$('#retryPending');
      if(retry)retry.disabled=state.syncing||!navigator.onLine;
    }
    el.textContent = text;
    var mobile=$("#mobileConnectionText");if(mobile)mobile.textContent=text;
    var status=$("#mobileSyncStatus");if(status)status.dataset.kind=kind;
    if (el.parentElement) el.parentElement.dataset.kind = kind;
  }

  function refreshPending() {
    if(state.testMode)return Promise.resolve(0);
    if (!window.Queue) return Promise.resolve(0);
    return Queue.list().then(function(rows){
      if(state.testMode)return 0;
      const authorId=state.user?.id,own=rows.filter(r=>r.authorId===authorId);
      const pending=RunnerTerrain.pending(own,authorId);
      state.received=own.filter(r=>r.state==='received').length;
      state.retryablePending=own.filter(r=>r.state==='pending').length;
      state.blocked=own.filter(r=>r.state==='blocked'||r.state==='conflict').length;
      localTerrain=pending.changes;
      reliefPending=own.filter(r=>r.action==='runnerRelief');
      state.pendingTerrainAcks=pending.acks;state.pendingReads=pending.publications;state.pendingMessageReads=pending.reads;
      fleetPending={};
      for(const row of own.filter(r=>r.state==='pending'||r.state==='received')){
        const p=row.payload||{};
        if(p.vehicleId&&['incident','vehicleAvailability','closeIncident'].includes(row.action)){
          const item=fleetPending[p.vehicleId]||={};
          if(row.state==='received')item.received=true;
          if(row.action==='incident'&&p.type==='Plein à faire')item.fuel=true;
          if(row.action==='incident'&&p.type==='Panne')item.panne=true;
          if(row.action==='incident'&&p.type==='Casse')item.damage=true;
          if(row.action==='closeIncident'){
            const incident=(state.data?.incidents||[]).find(i=>i.id===p.id);
            if(incident?.type==='Plein à faire'||p.incidentType==='Plein à faire')item.fuelClosing=true;
            else item.closing=true;
          }
          if(row.action==='vehicleAvailability')item.active=p.active;
        }
      }
      state.pending=state.retryablePending+state.blocked;
      syncBadge();return state.pending;
    }).catch(function(e){state.syncError='File locale inaccessible · '+e.message;syncBadge();throw e;});
  }

  function selfPersonId(){
    if(state.testMode)return "demo-person-0";
    if((state.authRole||state.role)!=='admin')return (state.user||{}).id;
    var matches=((state.data||{}).people||[]).filter(function(p){return !p.deleted&&String(p.firstName).trim().toLowerCase()==='anthony'&&String(p.lastName).trim().toLowerCase()==='bodereau';});
    return matches.length===1?matches[0].id:(state.user||{}).id;
  }
  function currentMessage(m,source){
    if(m.deleted||m.resolvedAt||m.active===false)return false;
    const id=String(m.id||''),me=selfPersonId();
    if(id.startsWith('vehicle-alert-')){
      if(state.role!=='referent')return false;
      const key=m.incidentId||id.slice('vehicle-alert-'.length);
      const incident=(source.incidents||[]).find(i=>i.id===key||state.testMode&&'demo-'+i.id===key);
      if(!incident||incident.deleted||incident.status==='Clos')return false;
      return (source.vehicles||[]).some(v=>v.id===incident.vehicleId&&!v.deleted&&!v.sourceReturned);
    }
    if(isVehicleMessage(m)&&state.role!=='referent')return false;
    if(state.role==='admin')return true;
    if(m.publicationId){
      const review=RunnerPlanning.latest(source)?.reviews?.[me];
      return !!review&&!review.sentAt&&review.publicationId===m.publicationId;
    }
    if(m.openingKind==='form'||id.startsWith('opening-')&&m.title==='Le formulaire est ouvert'){
      return formPending();
    }
    return true;
  }
  // L'application Réception reste montée pendant les synchronisations de Runner.
  function openReception(){
    const ref=state.role==='referent';
    const authorized=()=>ref?state.role==='referent'&&['admin','referent'].includes(state.authRole):state.authRole==='admin'&&state.role==='admin';
    if(!authorized()||document.querySelector('#runnerReception')||!canLeave())return;
    if(!state.testMode&&!navigator.onLine){notice('Connecte-toi au réseau pour ouvrir Réception véhicules.','info');return;}
    closeNavDrawer();saveScreen();
    const trial=!!state.testMode,owner=state.user;
    const dlg=document.createElement('dialog');
    dlg.id='runnerReception';dlg.setAttribute('aria-label','Réception véhicules');
    dlg.innerHTML='<header><button type="button" class="br-back">‹ Runner</button><strong>Réception véhicules</strong><small>'+(trial?'TEST':ref?'Référent':'Admin')+'</small></header>'+
      '<div class="br-loading" role="status">Ouverture de Réception véhicules…</div>'+
      '<iframe title="Réception véhicules" allow="camera; fullscreen" referrerpolicy="no-referrer" hidden></iframe>';
    const frame=dlg.querySelector('iframe'),back=dlg.querySelector('.br-back'),progress=dlg.querySelector('.br-loading');
    let waiting=false,loaded=false,timer,slowTimer,linked=false;
    const opening=new AbortController();
    function stopOpening(){clearTimeout(timer);clearTimeout(slowTimer);opening.abort();}
    const target=new URL('/beauregard-vehicules/',location.origin);
    target.search=(ref?'?runnerReferent':'?runnerAdmin')+'=1&embedded=1&version=59'+(trial?'&trial=1':'');
    const valid=()=>dlg.open&&!opening.signal.aborted&&owner?.id===state.user?.id&&authorized()&&trial===!!state.testMode;
    const notifyCar=data=>frame.contentWindow?.postMessage({channel:'beauregard-54',...data},target.origin);
    function finish(){
      if(loaded){notifyCar({type:'leave'});return;}
      dlg.close();
    }
    function failed(reason){
      if(!valid()||loaded)return;
      stopOpening();
      frame.remove();
      progress.hidden=false;progress.textContent=reason;
      const retry=document.createElement('button');retry.type='button';retry.className='button secondary';retry.textContent='Réessayer';
      retry.onclick=()=>{dlg.close();dlg.remove();openReception();};progress.append(retry);
    }
    async function receive(event){
      if(event.origin!==target.origin||event.source!==frame.contentWindow||event.data?.channel!=='beauregard-54'||!valid())return;
      const action=event.data.type;
      if(action==='ready'&&!waiting&&!linked){
        waiting=true;
        try{
          const pass=trial?null:await Transport.read(ref?'vehicleReferentAccess':'vehicleAdminAccess',{},{signal:opening.signal,timeout:12000,retries:0});
          if(!valid())return;
          if(!trial&&!pass?.ticket)throw Error();
          linked=true;
          notifyCar({type:'start',trial,ticket:pass?.ticket||''});
        }catch(_){failed('Accès indisponible. Vérifie ta connexion et ta session Runner.');}
        finally{waiting=false;}
      }else if(action==='opened'){
        clearTimeout(timer);clearTimeout(slowTimer);loaded=true;progress.hidden=true;frame.hidden=false;frame.focus();
      }else if(action==='failed'){
        failed('La connexion à Réception véhicules a échoué. Vérifie le réseau puis réessaie.');
      }else if(action==='closed'){
        loaded=false;dlg.close();
        if(!trial&&!ref&&event.data.refresh)importReceipts();
      }
    }
    async function importReceipts(){
      if(state.authRole!=='admin'||state.testMode||!navigator.onLine)return;
      try{
        const result=await onlineAction('syncReceivedVehicles',{});
        if(result?.count)notice('Véhicules actualisés dans Runner · '+result.count,'success');
      }catch(_){notice('Les dossiers restent dans Réception. Dans Préparer, ouvre Besoins véhicules pour actualiser les prises en charge.','error');}
    }
    back.onclick=finish;
    dlg.oncancel=e=>{e.preventDefault();finish();};
    dlg.onclose=()=>{stopOpening();window.removeEventListener('message',receive);dlg.remove();};
    document.body.append(dlg);dlg.showModal();
    window.addEventListener('message',receive);
    slowTimer=setTimeout(()=>{
      if(valid()&&!loaded)progress.textContent='Connexion lente. Réception véhicules a besoin du réseau. Tu peux revenir dans Runner.';
    },4000);
    timer=setTimeout(()=>failed('Réception véhicules nécessite une connexion. Reviens dans Runner ou réessaie quand le réseau sera disponible.'),12000);
    frame.src=target.href;
  }
  function viewData(){
    var source=state.data||{},d=Object.assign({},source,{messages:(source.messages||[]).filter(function(m){return currentMessage(m,source);})});if(state.role==='benevole'||state.role==='referent'){
      const published=RunnerPlanning.latest(d),snap=published?.snapshot;
      const terrain=RunnerDuties.ordinary(snap||{});
      d.shifts=state.page==='form'?(d.config.formSlots||d.shifts):terrain.shifts;
      if(snap){d.assignments=terrain.assignments;d.rotations=terrain.rotations;}
    }
    if(state.authRole!=='admin'||state.role==='admin')return d;
    var pub=AdminUX.latest(d),snapshot=pub&&pub.snapshot||{},id=selfPersonId();
    var out=Object.assign({},d,{assignments:snapshot.assignments||[],rotations:snapshot.rotations||[]});
    if(state.role==='benevole')out.messages=(d.messages||[]).filter(function(m){var t=m.targets||{};return t.all||t.volunteers||(t.people||[]).includes(id)||(out.assignments||[]).some(function(a){return a.personId===id&&(t.shifts||[]).includes(a.shiftId);})||(out.rotations||[]).some(function(r){return r.personId===id&&(t.roles||[]).includes(r.role);});});
    return out;
  }
  function identityHeader(){
    if(typeof RunnerAlerts!=='undefined')RunnerAlerts.show(state.authRole||state.role,state.testMode,()=>{
      if(state.role==='referent'){openReception();return;}
      if(state.authRole!=='admin'||state.testMode||!canLeave())return;
      if(state.role!=='admin'){state.role='admin';state.page='dashboard';state.adminVehicleView=false;nav();setTitle();render();}
      openReception();
    },state.user?.id);
    var admin=(state.authRole||state.role)==='admin',label=$('#userLabel'),host=$('#identityExtras');
    if(!host){host=document.createElement('div');host.id='identityExtras';label.parentElement.insertBefore(host,label.nextSibling);}
    label.textContent=state.testMode?'Camille Test':admin?'Anthony':(state.user||{}).name||'Mon espace';
    document.body.classList.toggle('br-admin',admin);
    host.classList.toggle('referent-reception',state.role==='referent'&&!admin);
    if(admin||state.role==='referent')$('#appShell .topbar').after(host);else if(host.parentElement!==label.parentElement)label.after(host);
    host.innerHTML=admin?'<div class="view-switch" role="group" aria-label="Choisir la vue">'+[['admin','Admin','Administration'],['referent','Référent','Référent'],['benevole','Bénévole','Bénévole']].map(function(x){return '<button type="button" data-view-role="'+x[0]+'" title="'+x[2]+'" aria-label="'+x[2]+'" aria-pressed="'+((state.adminVehicleView?'fleetadmin':state.role)===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>'+(state.role==='admin'?'<button type="button" class="br-reception" data-view-role="fleetadmin" aria-haspopup="dialog">'+navIcon('vehicles')+' Réception véhicules <span aria-hidden="true">›</span></button>':'')+'<div class="test-controls"><label><input id="testModeSwitch" type="checkbox" '+(state.testMode?'checked':'')+'> Version test</label>'+(state.testMode?'<button type="button" id="testClock" aria-label="Régler le jour et l’heure fictifs">◷</button>':'')+'</div>':state.role==='referent'?'<small>Référent</small>':'';
    if(state.role==='referent'){
      const b=document.createElement('button');b.type='button';b.className='br-reception';b.dataset.openReception='';b.setAttribute('aria-haspopup','dialog');
      b.innerHTML=navIcon('vehicles')+' Réception véhicules <span aria-hidden="true">›</span>';b.onclick=openReception;host.appendChild(b);
    }
    document.body.classList.toggle('runner-header',admin||['referent','benevole'].includes(state.role));
    host.querySelectorAll('[data-view-role]').forEach(function(b){b.onclick=function(){if(b.dataset.viewRole==='fleetadmin'){openReception();return;}if(!canLeave()||b.dataset.viewRole===(state.adminVehicleView?'fleetadmin':state.role))return;closeNavDrawer();state.reviewPage='all';state.reviewFilter='';state.expandedShift='';state.fleetFromShift='';state.adminVehicleView=false;state.role=b.dataset.viewRole;state.page=state.role==='admin'?'dashboard':'home';state.personId='';state.vehicleId='';saveLocal();nav();setTitle();syncBadge();render();};});
  }
  function isVehicleMessage(m){return m.audience==='referents'||String(m.id||'').indexOf('vehicle-alert-')===0;}
  function setTitle() {
    identityHeader();
    document.body.classList.toggle('volunteer-space',['benevole','referent'].includes(state.role));
    document.body.classList.toggle('admin-space',state.role==='admin');
    trainingStrip();
    wireTestControls();
    document.body.classList.toggle('referent-space',state.role==='referent');
    document.body.dataset.currentPage=state.page;
    var m = META[state.page] || META.home;
    $("#pageEyebrow").textContent = m[0];
    $("#pageTitle").textContent = m[1];
    $("#pageSubtitle").textContent = m[2];
    $("#pageCrumb").textContent = m[1];
    document.title = "Runner Fb27";
  }

  function nav() {
    var groups = NAV_GROUPS[state.role] || NAV_GROUPS.benevole;
    var current = state.page;
    var make = function(it, cls) {
      var active = ((current===it[1]||current==='brunches'&&it[0]==='Organiser'&&it[1]==='simulations')&&!state.adminVehicleView) || (it[1]==='prepare'&&state.role==='admin'&&!state.adminVehicleView&&['setup','vehicles','team','creneaux','concerts','forms'].includes(current));
      return '<button type="button" class="'+(cls||'nav-link')+(active?' active':'')+'" data-page="'+it[1]+'"'+
        (active?' aria-current="page"':'')+'><span class="nav-icon" aria-hidden="true">'+
        navIcon(it[1])+
        '</span><span>'+esc(it[0])+'</span></button>';
    };
    var dn = $("#desktopNav");
    if (dn) dn.innerHTML = groups.map(function(g){
      return '<div class="nav-group-label">'+esc(g.title)+'</div>'+g.items.map(function(it){return make(it);}).join('');
    }).join('');
    if(dn&&referenceTraining())dn.insertAdjacentHTML('beforeend',trainingButton('nav-link'));
    var mn = $("#mobileNav");
    if (mn) {
      var primary = NAV_MOBILE[state.role] || NAV_MOBILE.benevole;
      mn.innerHTML = primary.map(function(it){return make(it);}).join('')+
        (['benevole','referent'].includes(state.role)?'':'<button type="button" class="nav-more" id="navMore" aria-expanded="false" aria-controls="navDrawer" aria-label="Ouvrir toutes les rubriques"><span class="nav-icon" aria-hidden="true">'+navIcon('menu')+'</span><span>Menu</span></button>');
      const extraMenu=$('#mobileSyncStatus [data-all-pages]');
      if(extraMenu)extraMenu.remove();
      if(['benevole','referent'].includes(state.role)) {
        const pages=document.createElement('button');
        pages.type='button';pages.id='navMore';pages.dataset.allPages='true';pages.className='quiet-button';
        pages.setAttribute('aria-expanded','false');pages.setAttribute('aria-controls','navDrawer');
        pages.setAttribute('aria-label','Toutes les rubriques');pages.textContent='☰ Menu';
        $('#mobileSyncStatus').appendChild(pages);
      }
      var more = $("#navMore");
      if (more) more.onclick = toggleMore;
    }
    wireNav();
  }

  function closeNavDrawer() {
    var drawer = $("#navDrawer");
    if(drawer){drawer.close();drawer.remove();}
    var more = $("#navMore");
    if (more) more.setAttribute('aria-expanded','false');
  }

  function toggleMore() {
    var more = $("#navMore");
    if (!more) return;
    if (more.getAttribute('aria-expanded') === 'true') {closeNavDrawer();more.focus();return;}
    closeNavDrawer();
    var groups = NAV_GROUPS[state.role] || NAV_GROUPS.benevole;
    var drawer = document.createElement('dialog');
    drawer.id = 'navDrawer';
    drawer.className = 'nav-drawer nav-drawer-v2';
    drawer.setAttribute('role','dialog');
    drawer.setAttribute('aria-label','Toutes les rubriques');
    drawer.innerHTML = '<div class="nav-drawer-head"><b>Navigation</b><button type="button" id="closeNavDrawer" aria-label="Fermer le menu">✕</button></div>'+
      groups.map(function(g){return '<div class="nav-drawer-section"><div class="nav-drawer-heading">'+esc(g.title)+'</div>'+g.items.map(function(it){
        return '<button type="button" class="nav-drawer-link'+(state.page===it[1]?' active':'')+'" data-page="'+it[1]+'"'+(state.page===it[1]?' aria-current="page"':'')+'><span class="nav-icon" aria-hidden="true">'+navIcon(it[1])+'</span><span>'+esc(it[0])+'</span></button>';
      }).join('')+'</div>';}).join('');
    if(referenceTraining())drawer.insertAdjacentHTML('beforeend',trainingButton('nav-drawer-link'));
    $("#appShell").appendChild(drawer);
    drawer.oncancel=e=>{e.preventDefault();closeNavDrawer();more.focus();};
    drawer.onclick=e=>{if(e.target===drawer){const r=drawer.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)closeNavDrawer();}};
    drawer.showModal();
    more.setAttribute('aria-expanded','true');
    $("#closeNavDrawer").onclick = function(){closeNavDrawer();more.focus();};
    wireNav();
    $("#closeNavDrawer").focus();
  }

  function installNavigationStyles() {
    if (document.getElementById('bg-nav-v2-style')) return;
    var style=document.createElement('style');
    style.id='bg-nav-v2-style';
    style.textContent = '.bg-day-fold>summary{cursor:pointer;font-weight:800;padding:12px 4px}.bg-day-fold>.card{margin-top:12px}.bg-day-fold>summary::marker{color:var(--primary)}#bg-busy-overlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:24px}.bg-busy-card{display:flex;flex-direction:column;align-items:center;gap:12px;padding:28px;border-radius:18px;background:var(--surface);color:var(--text);text-align:center;max-width:380px}.bg-busy-card small{color:var(--muted)}.bg-busy-spinner{height:42px;width:42px;border-radius:50%;border:4px solid var(--border);border-top-color:var(--primary);animation:bgspin .75s linear infinite}@keyframes bgspin{to{transform:rotate(360deg)}}'+
      '.desktop-nav .nav-group-label{padding:8px 12px 3px;margin-top:12px;font-size:11px;letter-spacing:.11em;text-transform:uppercase;opacity:.65;font-weight:800}'+
      '.desktop-nav .nav-link{min-height:42px;width:100%}.desktop-nav .nav-link:focus-visible,.nav-drawer-v2 button:focus-visible,.mobile-nav button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}'+
      '.nav-drawer-v2{position:fixed;left:12px;right:12px;bottom:calc(72px + env(safe-area-inset-bottom,0px));max-height:min(72vh,650px);overflow-y:auto;overscroll-behavior:contain;background:var(--surface);border:1px solid var(--border);border-radius:18px;box-shadow:0 12px 38px #0005;padding:14px;z-index:90}'+
      '.nav-drawer-v2 .nav-drawer-head{display:flex;justify-content:space-between;align-items:center;padding:2px 4px 10px;position:sticky;top:-14px;background:var(--surface);z-index:1}'+
      '.nav-drawer-v2 .nav-drawer-head button{border:0;border-radius:10px;padding:9px 14px;background:var(--background);color:var(--text);font:inherit}'+
      '.nav-drawer-v2 .nav-drawer-heading{font-size:11px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:var(--muted);padding:14px 10px 5px}'+
      '.nav-drawer-v2 .nav-drawer-link.active{background:var(--background);color:var(--primary)}'+
      '.mobile-nav .nav-link,.mobile-nav .nav-more{min-width:0}'+
      '@media(min-width:900px){.nav-drawer-v2{display:none}.desktop-nav{overflow-y:auto;min-height:0}.side-rail{position:sticky;top:0;height:100vh;overflow:hidden}.side-bottom{flex-shrink:0}}';
    document.head.appendChild(style);
  }
  installNavigationStyles();
  document.addEventListener('keydown',function(e){if(e.key==='Escape' && $("#navDrawer")){closeNavDrawer();var b=$("#navMore");if(b)b.focus();}});

  function wireNav() {
    document.querySelectorAll('button[data-training]').forEach(b=>b.onclick=trainingPrompt);
    Array.prototype.forEach.call(document.querySelectorAll("button[data-page], a[data-page]"), function (b) {
      b.onclick = function () { var section=b.dataset.openSetup; go(b.dataset.page); if(section && state.page === "setup") {state.open=section;render();var el=document.querySelector("[data-setup=\""+section+"\"]");if(el)el.scrollIntoView({block:"start",behavior:"smooth"});} };
    });
  }

  // Les référents consultent leurs affectations. Seuls les bénévoles saisissent leurs disponibilités.
  function formAccess(page){
    if(page==='forms'||page==='brunches')return state.role==='admin';
    if(page!=='form')return true;
    return state.role==='benevole'||(state.role==='admin'&&!!state.editFormPerson);
  }
  function go(key) {
    if(!formAccess(key)||!canLeave())return;
    closeNavDrawer();
    $('#modalRoot').replaceChildren();
    if ((state.role !== "admin" && ["setup", "creneaux"].indexOf(key) >= 0) || (state.role === "benevole" && ["team", "terrain"].indexOf(key) >= 0)) { notice("Accès réservé à l’organisation.", "error"); return; }
    state.adminVehicleView=false;
    if(key!=='vehicles'||state.page!=='terrain')state.fleetFromShift='';
    if(key!==state.page)state.expandedShift='';
    if(key==='syncstatus'&&state.page!=='syncstatus')state.syncReturn=state.page;
    if(key!=='planning'){state.reviewPage='all';state.reviewFilter='';}
    if(formPending()&&key!=='home')key='form';
    state.page = key;

    state.open = "";
    if (key !== "team") state.personId = "";
    if (key !== "creneaux") { state.shiftMode = ""; state.shiftId = ""; }
    if (key !== "concerts") { state.concertMode = ""; state.concertId = ""; }
    nav();
    setTitle();
    render();
    syncBadge();
  }

  function card(title, body) {
    return '<article class="card"><h2>' + esc(title) + "</h2>" + body + "</article>";
  }
  function empty(title, text) {
    return '<div class="empty"><b>' + esc(title) + "</b>" + esc(text) + "</div>";
  }
  function listRow(main, sub, badge, kind) {
    return '<div class="list-row"><div class="list-main"><b>' + esc(main) + "</b>" +
      (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div>" +
      (badge ? '<span class="badge ' + (kind || "") + '">' + esc(badge) + "</span>" : "") + "</div>";
  }
  function personLabel(id) {
    var p = ((state.data && state.data.people) || []).filter(function (x) { return x.id === id; })[0];
    return p ? [p.firstName, p.lastName].filter(Boolean).join(" ") : "—";
  }
  function shift(id) {
    return ((state.data && state.data.shifts) || []).filter(function (x) { return x.id === id; })[0] || null;
  }

  var viewMemory={}, renderedView='';
  function render() {
    if(!state.user||!state.data)return;
    if(!formAccess(state.page)){state.page=state.role==='admin'?'dashboard':'home';nav();setTitle();}
    if(formPending()&&!['form','home'].includes(state.page)){state.page='form';nav();setTitle();}
    var key=[state.testMode?'test':'real',state.role,state.adminVehicleView?'fleet':'',state.page,state.page==='planning'?state.reviewPage:'',state.personId||'',state.vehicleId||'',state.shiftMode,state.shiftId,state.concertMode,state.concertId,state.editFormPerson||''].join(':');
    if(renderedView){viewMemory[renderedView]={y:window.scrollY,waiting:Array.from(document.querySelectorAll('.rv-suspended')).map(el=>el.dataset.person).join(','),open:Array.from(document.querySelectorAll('#pageContent details:not([data-fold])')).map(function(el){return el.open;})};}
    var memory=viewMemory[key];
    if(key!==renderedView&&['home','myshifts'].includes(state.page)){memory=null;state.expandedShift='';}
    var oldScroll={};
    if(state.page==='simulations') document.querySelectorAll('.sim-day').forEach(function(el){var cols=el.querySelector('[data-sim-date]'),sc=el.querySelector('div');if(cols&&sc)oldScroll[cols.dataset.simDate]=sc.scrollLeft;});
    if(reliefCleanup){reliefCleanup();reliefCleanup=null;}
    renderPage();
    renderedView=key;
    // Après ouverture, le lien du courriel ne doit pas imposer le même écran aux prochains lancements.
    if((state.page==='planning'&&['#validation','#planning','#demandes'].includes(location.hash))||
       (state.page==='messages'&&location.hash==='#messages')){
      try{history.replaceState(history.state,'',location.pathname+location.search);}catch(_){}
    }
    saveScreen();
    if(memory)document.querySelectorAll('#pageContent details:not([data-fold])').forEach(function(el,i){if(memory.open[i]===undefined)return;
      if(el.classList.contains('review-done'))return;
      if(el.classList.contains('rv-extras')&&memory.waiting!==Array.from(el.querySelectorAll('.rv-suspended')).map(row=>row.dataset.person).join(','))return;
      el.open=memory.open[i];});
    requestAnimationFrame(function(){if(renderedView===key)window.scrollTo(0,memory?memory.y:0);});
    if(window.RunnerPhotos)RunnerPhotos.mount();
    renderTerrainNotices(reliefView(viewData()));
    var c=$('#pageContent');
    if(state.role==='admin'&&!state.adminVehicleView){
      if(state.page==='team'&&!state.personId&&c.querySelector('#teamSearch')) teamTools(c,state.data);
      if(state.data.config.validated&&['setup','vehicles','creneaux','concerts','team','forms'].includes(state.page)){c.insertAdjacentHTML('afterbegin','<aside class="notice">Le planning est validé. Pour modifier sa préparation, ouvre le planning et choisis « Rouvrir les modifications ». '+uxButton('Ouvrir le planning','planning')+'</aside>');wireNav();}
      
      if(state.page==='simulations')enhanceSimulation();
      if(['setup','vehicles','creneaux','concerts','team','forms'].includes(state.page)&&!state.personId&&!state.shiftMode&&!state.concertMode){
        c.insertAdjacentHTML('beforeend',nextStep(state.page));wireNav();
      }
      if(['creneaux','concerts'].includes(state.page)&&!state.shiftMode&&!state.concertMode){
        var b=document.createElement('button');b.className='button secondary';b.textContent=state.page==='creneaux'?'Marquer les créneaux vérifiés':'Marquer les concerts vérifiés';
        b.onclick=function(){var payload={};payload[state.page==='creneaux'?'creneaux_verifies':'concerts_verifies']=true;submitTask(b,function(){return onlineAction('config',payload);});};c.append(b);
      }
    }
    if(state.role==='admin'&&!state.adminVehicleView&&['setup','vehicles','team','forms'].includes(state.page)&&!state.personId&&!state.vehicleId&&!(state.page==='team'&&state.open)){c.insertAdjacentHTML('afterbegin',uxButton('‹ Préparer','prepare'));wireNav();}
    if(state.page==='simulations')document.querySelectorAll('.sim-day').forEach(function(el){var cols=el.querySelector('[data-sim-date]'),sc=el.querySelector('div');if(cols&&sc&&oldScroll[cols.dataset.simDate]!=null)sc.scrollLeft=oldScroll[cols.dataset.simDate];});
  }

  function renderPage() {
    var c = $("#pageContent");
    if (!c) return;
    c.onclick=null;
    var d = viewData();
    var p = state.page;
    if (p === "syncstatus") return renderSyncStatus(c);
    if (p === "prepare") return renderPreparation(c,d);
    if (p === "dashboard") return renderAdminDashboard(c, d);
    if (p === "home") {renderHome(c, d);return showActions(c,d);}
    if (p === "team") return renderTeam(c, d);
    if (p === "creneaux") return renderCreneaux(c, d);
    if (p === "concerts") return renderConcerts(c, d);
    if (p === "myshifts") {if(!RunnerPlanning.latest(d))return renderPlanning(c,d);return renderMyShifts(c,d);}
    if (p === "planning") return renderPlanning(c, d);
    if (p === "simulations") return renderSimulationPage(c,d);
    if (p === "forms") return renderFormsPage(c,d);
    if (p === "brunches") return renderBrunches(c,d);
    if (p === "contacts") return renderContacts(c, d);
    if (p === "terrain") return renderTerrain(c, d);
    if (p === "form") return renderVolunteerForm(c, d);
    if (p === "messages") return renderMessages(c, d);
    if (p === "vehicles") return renderVehicles(c, d);
    if (p === "setup") return renderSetup(c, d);
    c.innerHTML = empty("Module en préparation", "Cet écran sera branché à l'étape suivante.");
  }

  /* ---------- Équipe ---------- */
  function renderTeam(c, d) {
    var T = window.ScreenTeam;
    if (!T) { c.innerHTML = empty("Écran indisponible", "Le module Équipe n'est pas chargé."); return; }
    c.innerHTML = state.personId ? T.sheet({ data: d, role: state.role }, state.personId) : T.list({ data: d, role: state.role });
    if (state.role === "admin" && state.personId) {
      var p = (d.people || []).find(function(x){return String(x.id)===String(state.personId);});
      var form = c.querySelector("#personForm");
      if (p && form) {
        var escGroup = function(v){return String(v||"").replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
        var groups = {};
        (d.people||[]).forEach(function(x){if(x.mandatoryGroupId && !x.deleted){(groups[x.mandatoryGroupId]||(groups[x.mandatoryGroupId]=[])).push([x.firstName,x.lastName].filter(Boolean).join(' '));}});
        var choices = Object.keys(groups).sort().map(function(id){return '<option value="'+escGroup(id)+'">'+escGroup(id)+' — '+escGroup(groups[id].join(', '))+'</option>';}).join('');
        var el = document.createElement('div');el.className='full card';
        el.innerHTML='<h3>Groupe indivisible · Administration</h3><p>Les membres d’un même groupe seront affectés ensemble sur chaque journée. Un groupe ne peut pas être séparé par la simulation.</p><label>Groupe existant<select id="groupChoice"><option value="">Aucun groupe / saisir un nouveau</option>'+choices+'</select></label><label>Identifiant du groupe<input name="mandatoryGroupId" id="mandatoryGroupId" maxlength="48" placeholder="Ex. groupe-dupont" value="'+escGroup(p.mandatoryGroupId||'')+'"></label><p class="muted">Pour créer un groupe, renseigne le même identifiant dans chaque fiche puis enregistre. Pour le dissoudre, vide ce champ sur toutes les fiches.</p>';
        var note = form.querySelector('textarea[name="internalNote"]');
        var anchor = note && note.closest('.full');if(anchor)form.insertBefore(el,anchor);else form.appendChild(el);
        var select=el.querySelector('#groupChoice');select.value=p.mandatoryGroupId||'';
        select.onchange=function(){el.querySelector('#mandatoryGroupId').value=select.value;};
      }
    }
    wireTeam();
  }

  function wireTeam() {
    var T = window.ScreenTeam;
    if (!T) return;
    if(['admin','referent'].includes(state.role)){
      const d=viewData(),c=$('#pageContent');
      if(!state.personId)c.querySelectorAll('.team-card').forEach(el=>{
        const person=(d.people||[]).find(p=>p.id===el.querySelector('[data-person]')?.dataset.person);
        if(person)el.querySelector('.team-actions').innerHTML=addressButtons(person,true);
      });
      else {
        const person=d.people.find(x=>x.id===state.personId),top=c.querySelector('.contact-head');
        if(top&&person)top.insertAdjacentHTML('afterend','<div class="team-actions br-person-actions">'+addressButtons(person,true)+'</div>');
      }
      wireContactActions(c,d);
    }
    if(window.RunnerPhotos)RunnerPhotos.mount();
    renderTerrainNotices(reliefView(viewData()));

    var search = $("#teamSearch");
    if (search) {
      search.oninput = function () {
        T.setFilter(search.value);
        var c = $("#pageContent");
        c.innerHTML = T.list({ data: state.data || {}, role: state.role });
        wireTeam();
        if(state.role==='admin')teamTools(c,state.data);
        var again = $("#teamSearch");
        if (again) { again.focus(); }
      };
    }

    Array.prototype.forEach.call(document.querySelectorAll("[data-person]"), function (b) {
      b.onclick = function () {
        state.personId = String(b.dataset.person || "");
        render();
      };
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-team]"), function (b) {
      b.onclick = function () {
        var act = b.dataset.team;
        if (act === "access" || act === "access-one") { if (b.disabled) return; b.disabled = true; }
        if (act === "back") { state.personId = ""; render(); return; }
        if (act === "new") { openPersonForm(); return; }
        if (act === "remove") { removePerson(); return; }
        if (act === "access-one") { createAccessOne(b.dataset.id || state.personId); return; }
        if (act === "access") { createAccessBatch(); return; }
        if (act === "copy") { copyCodes(b.dataset.payload || ""); return; }
      };
    });

    var form = $("#personForm");
    if (form) {
      form.onsubmit = function (e) { e.preventDefault(); if (writeBusy) return; savePerson(form); };
    }
  }

  function openPersonForm() {
    if (state.role !== "admin") return;
    var c = $("#pageContent");
    c.innerHTML = window.ScreenTeam.blank();
    state.personId = "";
    wireTeam();
  }

  function savePerson(form) {
    var data = window.ScreenTeam.readForm(form);
    if (state.role === "admin" && form.elements.mandatoryGroupId) data.mandatoryGroupId = form.elements.mandatoryGroupId.value.trim();
    if (!data.lastName || !data.firstName) { notice("Nom et prénom obligatoires.", "error"); return; }

    if (state.role !== "admin") {
      var original = (state.data.people || []).find(function(p){return p.id===state.personId;});
      if (!original) { notice("Création réservée à l’Admin.", "error"); return; }
      data=Object.assign({},original,{status:data.status,internalNote:data.internalNote});
    }
    var row = data, base = null, baseVersion = 0;
    if (state.personId) {
      var old = (state.data.people || []).filter(function (x) { return x.id === state.personId; })[0];
      if (old) {
        row = Object.assign({}, old, data);
        row.id = old.id;
        base = old;
        baseVersion = old.version || 0;
      }
    } else {
      row.id = "p-" + Transport.requestId().slice(0, 8);
    }

    writeBusy = true;
    sendSave("people", row, baseVersion, base)
      .then(function (out) {
        row = out && out.row ? out.row : row;
        markClean();
        notice(out && out.queued ? "Fiche gardée hors ligne." : "Fiche enregistrée.", "success");
        state.data.people = (state.data.people || []).filter(function (x) { return x.id !== row.id; }).concat([row]);
        saveLocal();
        state.personId = row.id;
        render();
      })
      .catch(function (e) { notice(String(e.message || e), "error"); })
      .then(function () { writeBusy = false; });
  }

  function removePerson() {
    if (state.role !== "admin") return;
    var id = state.personId;
    if (!id) return;
    var p = (state.data.people || []).filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (!window.confirm("Supprimer la fiche de " + personLabel(id) + " ?\nLa personne sera retirée de la base active.")) return;
    var row = Object.assign({}, p, { deleted: true });
    sendSave("people", row, p.version || 0, p)
      .then(function () {
        state.data.people = (state.data.people || []).filter(function (x) { return x.id !== id; });
        saveLocal();
        state.personId = "";
        notice("Fiche supprimée.", "success");
        render();
      })
      .catch(function (e) { notice(String(e.message || e), "error"); wireTeam(); });
  }

  function accessRow(personId, code, alreadyShown) {
    var p = (state.data.people || []).filter(function (x) { return x.id === personId; })[0];
    if (!p) return { nom: personId, prenom: "(fiche locale inconnue)", code: code || "", alreadyShown: !!alreadyShown };
    return { nom: p.lastName, prenom: p.firstName, code: code || "", alreadyShown: !!alreadyShown };
  }

  function createAccessOne(id) {
    if (state.role !== "admin") return;
    var target = String(id || state.personId || "");
    if (!target) { notice("Aucune fiche sélectionnée.", "error"); return; }

    var person = (state.data.people || []).find(function(p){return p.id===target;});
    if (!person || !AdminUX.accessInfo(state.data,person).enabled) { render(); notice("Cette fiche est désactivée.", "error"); return; }
    if (AdminUX.accessInfo(state.data,person).hasCode && !window.confirm("Réinitialiser ce code et fermer les sessions de cette personne ?")) { render(); return; }
    Transport.mutate("access", { personId: target })
      .then(function (out) {
        var pid = (out && out.personId) || target;
        rememberAccess(pid);
        var code = (out && out.code) || "";
        var shown = !!(out && out.codeAlreadyShown);
        var c = $("#pageContent");
        c.innerHTML = window.ScreenTeam.accessResult([accessRow(pid, code, shown)]);
        wireTeam();
      })
      .catch(function (e) { notice(String(e.message || e), "error"); render(); });
  }

  function createAccessBatch() {
    if (state.role !== "admin") return;
    var people = AdminUX.people(state.data).filter(function(p) {
      var access=AdminUX.accessInfo(state.data,p);
      return access.enabled && !access.hasCode;
    });
    if (!people.length) { render(); notice("Aucun code à créer pour les fiches actives.", "info"); return; }
    if (!window.confirm("Chaque personne peut demander son code par e-mail avec son adresse d’inscription. Créer manuellement les " + people.length + " codes manquants ?")) { render(); return; }

    var rows = [], failures = [];
    var chain = Promise.resolve();
    people.forEach(function (p) {
      chain = chain.then(function () {
        return Transport.mutate("access", { personId: p.id, onlyMissing: true }).then(function (out) {
          var pid = (out && out.personId) || p.id;
          rememberAccess(pid);
          rows.push(accessRow(pid, (out && out.code) || "", !!(out && out.codeAlreadyShown)));
        }).catch(function (e) { failures.push(personLabel(p.id) + " : " + String(e.message || e)); });
      });
    });
    chain.then(function () {
      var c = $("#pageContent");
      c.innerHTML = window.ScreenTeam.accessResult(rows);
      wireTeam();
      if (failures.length) notice("Accès non créés : " + failures.join(" ; "), "error");
    });
  }

  function rememberAccess(id) {
    var list = state.data.access || [];
    var previous = list.find(function(a){return a.personId===id;}) || {};
    state.data.access = list.filter(function (a) { return a.personId !== id; }).concat([Object.assign({},previous,{ personId: id, hasCode: true, active: true })]); saveLocal();
  }

  function copyCodes(text) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        function () { notice("Liste copiée.", "success"); },
        function () { notice("Copie impossible sur cet appareil.", "error"); }
      );
    } else {
      notice("Copie impossible sur cet appareil.", "error");
    }
  }

  function foldDaySections(container){
    // Le module historique renvoie un titre suivi d'une carte par journée.
    // On les regroupe sans toucher aux boutons ni aux écouteurs délégués.
    var titles=Array.prototype.slice.call(container.querySelectorAll('.section-title'));
    titles.forEach(function(t){
      var next=t.nextElementSibling;
      if(!next||!next.classList.contains('card'))return;
      var detail=document.createElement('details');detail.className='card bg-day-fold';
      var summary=document.createElement('summary');summary.textContent=t.textContent||'Journée';
      detail.appendChild(summary);next.parentNode.insertBefore(detail,t);detail.appendChild(next);t.remove();
    });
  }
  /* ---------- Créneaux ---------- */
  function renderCreneaux(c, d) {
    if (state.role !== "admin") { c.innerHTML = empty("Accès réservé", "Gestion des shifts réservée à l’admin."); return; }
    var S = window.ScreenShifts;
    if (!S) { c.innerHTML = empty("Écran indisponible", "Le module Créneaux n'est pas chargé."); return; }
    if (!state.shiftMode) { c.innerHTML = S.shifts({ data: d }); foldDaySections(c); return; }
    c.innerHTML = S.shiftForm({ data: d }, state.shiftMode, state.shiftId);
  }

  /* ---------- Concerts ---------- */
  function renderConcerts(c, d) {
    if (state.role !== "admin") { c.innerHTML = concertPanel(d, true); wireNav(); return; }
    var S = window.ScreenShifts;
    if (!S) { c.innerHTML = empty("Écran indisponible", "Le module Concerts n'est pas chargé."); return; }
    if (!state.concertMode) { c.innerHTML = S.concerts({ data: d }); foldDaySections(c); return; }
    c.innerHTML = S.concertForm({ data: d }, state.concertMode, state.concertId);
  }

  /* ---------- Action déléguée des créneaux et concerts ---------- */
  function scenesAction(b) {
    if (state.role !== "admin") return;
    if (b.dataset.creneaux !== undefined) { if (!state.shiftMode) { go(state.role === "admin" ? "prepare" : "team"); return; } state.shiftMode = ""; state.shiftId = ""; render(); return; }
    if (b.dataset.concerts !== undefined) { if (!state.concertMode) { go("prepare"); return; } state.concertMode = ""; state.concertId = ""; render(); return; }
    if (b.dataset.newShift !== undefined) { state.shiftMode = "new"; state.shiftId = ""; render(); return; }
    if (b.dataset.newConcert !== undefined) { state.concertMode = "new"; state.concertId = ""; render(); return; }
    if (b.dataset.shift) { state.shiftMode = "edit"; state.shiftId = String(b.dataset.shift); render(); return; }
    if (b.dataset.concert) { state.concertMode = "edit"; state.concertId = String(b.dataset.concert); render(); return; }
    if (b.dataset.shiftReset !== undefined || b.dataset.concertReset !== undefined) {
      notice("Champs rechargés depuis les données enregistrées.", "info");
      render();
      return;
    }
    if (b.dataset.shiftRemove !== undefined) { removeShift(); return; }
    if (b.dataset.concertRemove !== undefined) { removeConcert(); return; }
  }

  function removeShift() {
    var s = (state.data.shifts || []).filter(function (x) { return x.id === state.shiftId; })[0];
    if (!s) return;
    if (!window.confirm("Supprimer le créneau " + (s.name || s.id) + " ?")) return;

    /* Meme regle que pour les concerts : suppression reelle par id.
     * On n'envoie jamais active:false pour simuler une suppression. */
    sendRemove("shifts", s.id).then(function () {
      state.data.shifts = (state.data.shifts || []).filter(function (x) { return x.id !== s.id; });
      saveLocal();
      state.shiftMode = "";
      state.shiftId = "";
      notice("Créneau supprimé.", "success");
      render();
    }).catch(function (e) { notice(String(e.message || e), "error"); });
  }

  function removeConcert() {
    var k = (state.data.concerts || []).filter(function (x) { return x.id === state.concertId; })[0];
    if (!k) return;
    if (!window.confirm("Supprimer le concert " + (k.artist || k.id) + " ?")) return;

    /* Suppression reelle : le serveur retire la ligne par son id et
     * renumeroie la programmation. On ne simule rien avec active:false. */
    sendRemove("concerts", k.id).then(function () {
      state.data.concerts = (state.data.concerts || []).filter(function (x) { return x.id !== k.id; });
      saveLocal();
      state.concertMode = "";
      state.concertId = "";
      notice("Concert supprimé.", "success");
      render();
    }).catch(function (e) { notice(String(e.message || e), "error"); });
  }

  function saveShift(row, old) {
    var full = old ? Object.assign({}, old, row) : row;
    full.version = old ? old.version || 0 : 0;
    sendSave("shifts", full, old ? old.version || 0 : 0, old).then(function (out) {
      /* Le serveur est la source de verite : il calcule `day`, `order`,
       * `c3` et le libelle. Sa reponse remplace la copie locale, sinon
       * un creneau cree sans date garde une date vide et se retrouve
       * dans un groupe separe. */
      var definitif = (out && out.row) ? out.row : full;
      state.data.shifts = (state.data.shifts || []).filter(function (x) { return x.id !== definitif.id; }).concat([definitif]);
      saveLocal();
      state.shiftMode = "";
      state.shiftId = "";
      markClean();
      notice("Créneau " + full.id + " enregistré.", "success");
      render();
    }).catch(function (e) { notice(String(e.message || e), "error"); }).then(function () { writeBusy = false; });
  }

  function saveConcert(row, old) {
    var full = old ? Object.assign({}, old, row) : row;
    if (!full.id) full.id = "co-" + Transport.requestId().slice(0, 8);
    full.version = old ? old.version || 0 : 0;
    sendSave("concerts", full, old ? old.version || 0 : 0, old).then(function (out) {
      /* Le serveur renvoie la ligne definitive, avec sa `date` deduite
       * du jour choisi. C'est ELLE qu'on garde : sans ca, un concert
       * cree arrive avec date vide et forme un second groupe « Mercredi »
       * a cote du vrai groupe « Mercredi 30/06 ». */
      var definitif = (out && out.row) ? out.row : full;
      state.data.concerts = (state.data.concerts || []).filter(function (x) { return x.id !== definitif.id; }).concat([definitif]);
      saveLocal();
      state.concertMode = "";
      state.concertId = "";
      markClean();
      notice("Concert enregistré.", "success");
      render();
    }).catch(function (e) { notice(String(e.message || e), "error"); }).then(function () { writeBusy = false; });
  }

  /* ------------------------------------------------------------------
   * ÉCOUTEUR UNIQUE DES CRÉNEAUX ET CONCERTS
   * Un seul écouteur, posé sur #pageContent qui existe en permanence.
   * Il n'est jamais posé sur un bouton : les boutons sont recréés à
   * chaque render(), un gestionnaire posé dessus ne survivrait pas.
   * L'enregistrement ne dépend pas de l'événement submit.
   * ------------------------------------------------------------------ */

  var SELECTEUR_ACTIONS = [
    "[data-creneaux]", "[data-concerts]",
    "[data-new-shift]", "[data-new-concert]",
    "[data-shift]", "[data-concert]",
    "[data-shift-reset]", "[data-concert-reset]",
    "[data-shift-remove]", "[data-concert-remove]",
    "[data-save-shift]", "[data-save-concert]"
  ].join(",");

  function actionsListener(e) {
    var b = e.target && e.target.closest ? e.target.closest(SELECTEUR_ACTIONS) : null;
    if (!b) return;
    var host = document.getElementById("pageContent");
    if (host && !host.contains(b)) return;
    e.preventDefault();

    if (b.dataset.saveShift !== undefined) { if (!writeBusy) handleShiftSave(); return; }
    if (b.dataset.saveConcert !== undefined) { if (!writeBusy) handleConcertSave(); return; }
    scenesAction(b);
  }

  function wirePageContent() {
    var host = document.getElementById("pageContent");
    if (!host) return;
    if (host.dataset.wired === "1") return;
    host.dataset.wired = "1";
    host.addEventListener("click", actionsListener);
  }

  /* Enregistrement d'un créneau : le mode est lu DANS le formulaire. */
  function handleShiftSave() {
    var f = document.getElementById("shiftForm");
    var S = window.ScreenShifts;
    if (!f || !S) { notice("Formulaire Créneaux indisponible.", "error"); return; }

    if (!f.reportValidity()) return;
    var row = S.readShift(f, { data: state.data });
    if (!row.id) { notice("Identifiant obligatoire (ex. Ma1).", "error"); return; }
    if (!row.start || !row.end) { notice("Horaires obligatoires.", "error"); return; }
    row.name = S.slotLabel(row.start, row.end, row.id);

    var isNew = f.getAttribute("data-mode") === "new";
    var current = f.getAttribute("data-id") || "";
    var existant = (state.data.shifts || []).filter(function (x) { return x.id === row.id; })[0];
    if (isNew && existant) { notice("Cet identifiant existe déjà.", "error"); return; }

    var old = isNew ? null : (state.data.shifts || []).filter(function (x) { return x.id === current; })[0];
    writeBusy = true;
    saveShift(row, old);
  }

  /* Enregistrement d'un concert : même principe. */
  function handleConcertSave() {
    var f = document.getElementById("concertForm");
    var S = window.ScreenShifts;
    if (!f || !S) { notice("Formulaire Concerts indisponible.", "error"); return; }

    if (!f.reportValidity()) return;
    var con = S.readConcert(f);
    if (!con.artist) { notice("Artiste obligatoire.", "error"); return; }
    if (!con.start || !con.end) { notice("Horaires obligatoires.", "error"); return; }

    var isNew = f.getAttribute("data-mode") === "new";
    var current = f.getAttribute("data-id") || "";
    var old = isNew ? null : (state.data.concerts || []).filter(function (x) { return x.id === current; })[0];
    writeBusy = true;
    saveConcert(con, old);
  }

  /* Installation de l'écouteur, une seule fois, dès que #pageContent existe. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wirePageContent);
  } else {
    wirePageContent();
  }

  /* ------------------------------------------------------------------
   * PRÉPARATION — LES GRANDES LIGNES DE L'ÉDITION
   *
   * Quatre blocs dépliables. Chaque bloc s'enregistre SEUL : on n'envoie
   * que ses champs, jamais la configuration entière. L'action serveur
   * "config" accepte les modifications partielles.
   *
   * DEUX NOMENCLATURES, UNE SEULE RÈGLE :
   *   en LECTURE  → les propriétés reçues dans le bundle :
   *                 year, name, phase, date_debut, date_fin,
   *                 vehiclesPlanned, reserveA, quotaMin, quotaMax,
   *                 formOpen, appOpen
   *   en ÉCRITURE → les clés de la feuille CONFIG_EDITION :
   *                 annee, nom_edition, phase, date_debut, date_fin,
   *                 vehicules_prevus, reserve_a, quota_min, quota_max,
   *                 formulaire_ouvert, app_ouverte
   * C'est asymétrique, et c'est voulu : le backend traduit à la lecture.
   * ------------------------------------------------------------------ */
  var PHASES = ["Préparation", "Migration à contrôler", "Test", "Active", "Formulaire ouvert", "Validé", "Réouvert", "Publié", "Archive"];

  /* Une date ISO pour un champ type=date : les dix premiers caractères. */
  function isoJour(v) {
    var s = String(v || "").trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  /* Enregistrement d'UN bloc. On n'envoie que ses champs, sous les clés
   * attendues par la feuille CONFIG_EDITION. */
  function saveSetupBloc(id) {
    var host = document.getElementById("pageContent");
    if (!host) return;
    var ouvert = host.querySelector(".acc-body");
    if (!ouvert) { notice("Ouvre un bloc avant d'enregistrer.", "error"); return; }

    var champs = ouvert.querySelectorAll("input, select");
    var get = function (nom) {
      for (var i = 0; i < champs.length; i++) if (champs[i].name === nom) return champs[i];
      return null;
    };
    var val = function (nom) { var e = get(nom); return e ? String(e.value).trim() : ""; };
    var on = function (nom) { var e = get(nom); return !!(e && e.checked); };

    var charge = {};
    if (id === "edition") {
      var annee = val("annee");
      var d1 = val("date_debut"), d2 = val("date_fin");
      if (!/^\d{4}$/.test(annee)) { notice("L\u2019année doit comporter 4 chiffres.", "error"); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d1) || !/^\d{4}-\d{2}-\d{2}$/.test(d2)) {
        notice("Les deux dates sont obligatoires.", "error"); return;
      }
      if (d1 >= d2) { notice("Le premier jour doit précéder le dernier.", "error"); return; }
      charge = { annee: Number(annee), nom_edition: val("nom_edition"), date_debut: d1, date_fin: d2 };
    } else if (id === "planning") {
      var vp = Number(val("vehicules_prevus")), qmin = Number(val("quota_min")), qmax = Number(val("quota_max"));
      if (!isFinite(vp) || vp < 0) { notice("Nombre de véhicules invalide.", "error"); return; }
      if (!isFinite(qmin) || !isFinite(qmax) || qmin < 0 || qmax > 100) { notice("Quotas hors limites (0 à 100).", "error"); return; }
      if (qmin > qmax) { notice("Le quota minimal dépasse le maximal.", "error"); return; }
      charge = { vehicules_prevus: vp, quota_min: qmin, quota_max: qmax, reserve_a: on("reserve_a") };
    } else if (id === "ouvertures") {
      var close = val("date_cloture");
      if (close && !isFinite(new Date(close).getTime())) { notice("Date de clôture invalide.", "error"); return; }
      charge = { formulaire_ouvert: on("formulaire_ouvert"), date_cloture: close ? new Date(close).toISOString() : "", equipe_verifiee: on("equipe_verifiee"), creneaux_verifies: on("creneaux_verifies"), concerts_verifies: on("concerts_verifies") };
    } else {
      return;
    }

    var button=ouvert.querySelector('[data-setup-save]');
    submitTask(button,function(){return onlineAction('config',charge).then(function(){notice('Paramètres enregistrés.','success');});});
  }

  function renderSetup(c, d) {
    var cfg = d.config || {};
    var n = function (k) { return (d[k] || []).filter(function (x) { return !x.deleted; }).length; };
    var eligible = AdminUX.people(d), ready = eligible.filter(function(p){return AdminUX.accessInfo(d,p).ready;}).length;
    var ouvre = function (id) { return state.open === id; };


    var entete = function (id, titre, resume) {
      return '<button type="button" class="acc-head" data-setup="' + id + '" aria-expanded="' + (ouvre(id) ? "true" : "false") + '">' +
        '<span class="acc-title">' + esc(titre) + "</span>" +
        '<span class="acc-sub">' + esc(resume) + "</span>" +
        '<span class="acc-arrow">' + (ouvre(id) ? "\u25B4" : "\u25BE") + "</span>" +
        "</button>";
    };

    var bloc = function (id, titre, resume, corps) {
      return '<article class="card acc">' + entete(id, titre, resume) +
        (ouvre(id) ? '<div class="acc-body">' + corps + "</div>" : "") + "</article>";
    };

    /* ---------- 1. ÉDITION ---------- */
    var blocEdition =
      '<div class="form-grid">' +
      '<div><label>Année<input name="annee" type="number" min="2000" max="2100" step="1" inputmode="numeric" value="' + esc(cfg.year || "") + '"></label></div>' +
      '<div><label>Nom de l\u2019édition<input name="nom_edition" value="' + esc(cfg.name || "") + '"></label></div>' +
      '<div><label>Premier jour<input name="date_debut" type="date" value="' + esc(isoJour(cfg.date_debut)) + '"></label></div>' +
      '<div><label>Dernier jour<input name="date_fin" type="date" value="' + esc(isoJour(cfg.date_fin)) + '"></label></div>' +
      '<div class="full modal-actions"><button type="button" class="button primary" data-setup-save="edition">Enregistrer l\u2019édition</button></div>' +
      "</div>";

    /* ---------- 2. PARAMÈTRES PLANNING ---------- */
    var blocPlanning =
      '<div class="form-grid">' +
      '<div><label>Véhicules prévus<input name="vehicules_prevus" type="number" min="0" step="1" inputmode="numeric" value="' + esc(cfg.vehiclesPlanned || 0) + '"></label></div>' +
      '<div><label>Part Conducteur minimale (%)<input name="quota_min" type="number" min="0" max="100" step="1" inputmode="numeric" value="' + esc(cfg.quotaMin || 0) + '"></label></div>' +
      '<div><label>Part Conducteur maximale (%)<input name="quota_max" type="number" min="0" max="100" step="1" inputmode="numeric" value="' + esc(cfg.quotaMax || 0) + '"></label></div>' +
      '<div class="full contraintes">' +
      '<label class="check"><input type="checkbox" name="reserve_a"' + (cfg.reserveA === false ? "" : " checked") + "><span>Véhicule A réservé aux référents</span></label>" +
      "</div>" +
      '<div class="full modal-actions"><button type="button" class="button primary" data-setup-save="planning">Enregistrer les paramètres</button></div>' +
      "</div>";

    /* ---------- 3. OUVERTURES ---------- */
    var closeDate = cfg.closeAt ? new Date(cfg.closeAt) : null;
    var validClose = closeDate && isFinite(closeDate.getTime());
    var localClose = validClose ? new Date(closeDate.getTime() - closeDate.getTimezoneOffset() * 60000).toISOString().slice(0,16) : "";
    var blocOuvertures =
      '<div class="form-grid">' +
      (cfg.closeAt && !validClose ? '<p class="full" role="alert">La date de clôture enregistrée est invalide. Renseigne une nouvelle date avant d’ouvrir le formulaire.</p>' : '') +
      '<div class="full"><label>Clôture du formulaire<input type="datetime-local" name="date_cloture" value="' + esc(localClose) + '"></label></div>' +
      '<div class="full contraintes">' +
      [ ["equipe_verifiee", "teamChecked", "Équipe vérifiée"], ["creneaux_verifies", "shiftsChecked", "Créneaux vérifiés"], ["concerts_verifies", "concertsChecked", "Concerts vérifiés"] ].map(function (x) { return '<label class="check"><input type="checkbox" name="' + x[0] + '"' + (cfg[x[1]] ? " checked" : "") + '><span>' + x[2] + '</span></label>'; }).join("") +
      '<label class="check"><input type="checkbox" name="formulaire_ouvert"' + (cfg.formOpen ? " checked" : "") + "><span>Formulaire ouvert aux bénévoles</span></label>" +
      "</div>" +
      '<div class="full modal-actions"><button type="button" class="button primary" data-setup-save="ouvertures">Enregistrer le formulaire</button></div>' +
      "</div>";

    /* ---------- 4. ÉTAT DE LA PRÉPARATION ---------- */
    var blocsEtat = [
      ["Équipe", n("people") + " fiche(s)", n("people") ? "good" : "bad"],
      ["Créneaux", n("shifts") + " créneau(x)", n("shifts") ? "good" : "bad"],
      ["Concerts", n("concerts") + " concert(s)", n("concerts") ? "good" : "bad"],
      ["Missions", n("missions") + " mission(s)", n("missions") ? "good" : ""],
      ["Véhicules prévus", cfg.vehiclesPlanned ? cfg.vehiclesPlanned + " véhicule(s)" : "à renseigner", cfg.vehiclesPlanned ? "good" : "bad"],
      ["Accès", ready + " / " + eligible.length + " accès possibles", ready && ready === eligible.length ? "good" : "bad"],
      ["Formulaire", cfg.formOpen ? "ouvert" : "fermé", cfg.formOpen ? "good" : ""]
    ];
    var corpsEtat = blocsEtat.map(function (b) { return listRow(b[0], b[1], "", b[2]); }).join("") +
      "";

    c.innerHTML =
      '<div class="hero-card"><div><p class="eyebrow">' + esc(cfg.year || "") + "</p><h2>" +
      esc(cfg.name || "Beauregard") + "</h2><p>" + esc(cfg.phase || "Préparation") + "</p></div>" +
      '<span class="hero-date">V' + esc(state.version) + "</span></div>" +

      bloc("edition", "Édition", cfg.year ? "Année " + cfg.year : "à renseigner", blocEdition) +
      bloc("ouvertures", "Formulaire", (cfg.formOpen ? "Formulaire ouvert" : "Formulaire fermé"), blocOuvertures + formTracking(d)) +
      bloc("etat", "État de la préparation", "compteurs et accès", corpsEtat) +

      card("Ouverture terrain", "<p>État : "+(cfg.appOpen?"ouvert":"fermé")+". L’ouverture peut envoyer un email d’information à l’équipe.</p>"+'<button class="button secondary" id="toggleTerrain">'+(cfg.appOpen?"Fermer l’espace terrain":"Ouvrir l’espace terrain et informer l’équipe")+'</button>') +
      resetPanel() +
      card("État de l\u2019appareil",
        listRow("Version des données", "V" + state.version, "", "") +
        listRow("Modifications en attente", String(state.pending), state.pending ? "À envoyer" : "Aucune", state.pending ? "bad" : "good") +
        listRow("Réseau", $('#mobileConnectionText').textContent, "", "") +
        '<button class="button secondary" id="retryQueue">Réessayer les actions bloquées</button>' + '<div id="queueDetails"></div>');
    if (window.Queue) Queue.list().then(function (rows) {
      var target = $("#queueDetails"); if (!target) return;
      target.innerHTML = rows.filter(function (r) { return r.authorId === (state.user && state.user.id); }).map(function (r) { return listRow(r.action + " · " + (r.collection || ""), r.error || "En attente", r.state); }).join("");
    }).catch(function () {
      var target = $("#queueDetails");
      if (target) target.textContent = "Stockage hors ligne indisponible sur cet appareil. Les actions en attente ne peuvent pas être vérifiées.";
    });
    if(state.page==="setup"){var fb=c.querySelector('[data-setup="ouvertures"]');if(fb)fb.closest('.card').remove();}
    wireManagement();
    var terrain=$('#toggleTerrain');if(terrain)terrain.onclick=function(){if(!canLeave())return;var open=!state.data.config.appOpen;if(!window.confirm(open?'Ouvrir l’espace terrain et informer toute l’équipe par email ?':'Fermer l’espace terrain ?'))return;submitTask(terrain,function(){return onlineAction('appOpen',{open:open});});};
    var retry = $("#retryQueue"); if (retry) retry.onclick = function () { Queue.retryBlocked().then(function () { syncNow(); }).catch(function (e) { notice("Impossible de relancer les actions : " + String(e.message || e), "error"); }); };

    /* Les boutons sont recréés à chaque rendu : les écouteurs sont posés
     * sur le conteneur, jamais sur les boutons eux-mêmes. */
    var host = document.getElementById("pageContent");
    if (host) {
      Array.prototype.forEach.call(host.querySelectorAll("[data-setup]"), function (b) {
        b.onclick = function () {
          var id = String(b.dataset.setup || "");
          state.open = state.open === id ? "" : id;
          render();
        };
      });
      Array.prototype.forEach.call(host.querySelectorAll("[data-setup-save]"), function (b) {
        b.onclick = function () { saveSetupBloc(String(b.dataset.setupSave || "")); };
      });
    }
    wireNav();
  }

  function formQuestionLabels(){
    const defaults={title:'Mes disponibilités',first:'Premier choix',second:'Second choix',work:'J’ai un impératif et je ne peux proposer qu’un seul créneau.',brunch:'Je suis disponible pour le brunch si besoin, en plus de mon créneau.',concerts:'Concerts souhaités (3 maximum)',partners:'Tu souhaites travailler avec un autre bénévole ?',note:'Un petit mot à nous laisser ?'};
    const saved=state.data.config?.formQuestions||{};
    for(const key of Object.keys(defaults))if(saved[key]&&!(key==='work'&&saved[key]==='Contrainte professionnelle : je confirme ne pouvoir proposer qu’un seul choix'))defaults[key]=saved[key];
    return defaults;
  }
  function formClosed(cfg){
    const limit=Date.parse(cfg.closeAt);
    return Number.isFinite(limit)&&appNow()>=limit;
  }
  function formAccepting(cfg){
    return cfg.formOpen&&Number.isFinite(Date.parse(cfg.closeAt))&&!formClosed(cfg);
  }
  function renderBrunches(c,d){
    if(state.role!=='admin')return;
    const B=RunnerBrunch,P=RunnerPlanning,pub=P.latest(d),snap=B.published(d),days=B.days(d);
    const rows=B.list(d).slice().sort((a,b)=>period(a)[0]-period(b)[0]);
    const base={base:d.config.draftRevision,baseId:pub?.id||''};
    const names=ids=>ids.map(id=>esc(personLabel(id))).join(', ');
    const when=r=>esc(friendlyDay(r.date)+' · '+r.start+'–'+r.end);
    const live=r=>snap.shifts.find(sh=>sh.id===r.id);
    const before=r=>P.roster(snap,r.id);
    const same=r=>live(r)&&B.same(r,live(r))&&before(r).length===r.members.length&&r.members.every(id=>before(r).includes(id));
    const action=(command,label,i,main=false)=>'<button type="button" class="button '+(main?'primary':'secondary')+'" data-brunch="'+command+'" data-index="'+i+'">'+label+'</button>';
    const heading=pub?'Planning '+(pub.mode==='draft'?'provisoire':'définitif')+' publié':'Planning en préparation';
    c.innerHTML=card('Brunchs supplémentaires',
      '<p>Tu peux choisir les bénévoles plus tard. Chacun garde son créneau habituel.</p><div role="status" data-brunch-status></div>'+
      (days.length?action('new','Créer un brunch','',true):'<p>Crée d’abord les journées du festival.</p>'+uxButton('Voir les créneaux','creneaux'))+
      '<p class="muted">'+heading+' · '+(pub?'Publie chaque brunch séparément pour prévenir les personnes concernées.':'Après la première publication du planning, reviens ici pour publier chaque brunch.')+'</p>')+
      rows.map((r,i)=>{
        const sh=live(r),unchanged=same(r);
        const status=unchanged?'Publié':sh?'Modifications à publier':r.members.length?'Brouillon':'Équipe à choisir';
        return card(when(r),'<span class="badge">'+status+'</span><p>'+(r.members.length?'<b>Équipe du brunch</b><br>'+names(r.members):'Aucun bénévole affecté.')+'</p>'+
          (sh&&!unchanged?'<p class="muted">Actuellement publié<br>'+when(sh)+'<br>'+names(before(r))+'</p>':'')+
          '<div class="brunch-actions">'+action('edit',r.members.length?'Modifier les horaires ou l’équipe':'Affecter des bénévoles',i,!r.members.length)+
          (pub&&!unchanged&&r.members.length?action('publish',sh?'Publier les modifications':'Publier ce brunch',i,true):'')+
          (sh?action('cancel','Annuler le brunch publié',i):action('remove','Supprimer le brouillon',i))+'</div>');
      }).join('')+uxButton('Voir le planning','planning');
    wireNav();
    function send(fields,message){
      return onlineAction('runnerBrunch',{...base,...fields}).then(()=>{
        const status=c.querySelector('[data-brunch-status]');
        if(status)status.textContent=(state.testMode?'Exercice sans envoi · ':'')+message;
      });
    }
    function edit(r={members:[]}){
      const label=date=>{const n=B.volunteers(d,date).length;return friendlyDay(date)+' · '+n+' volontaire'+(n>1?'s':'');};
      runnerDialog(r.id?'Modifier le brunch':'Créer un brunch',
        '<div class="brunch-fields"><label>Journée du festival<select required name="date"><option value="">Choisir le jour</option>'+
        options(days.map(id=>({id})),r.date,x=>label(x.id))+'</select></label>'+
        '<div class="brunch-time">'+['start','end'].map((k,i)=>'<label>'+(i?'Fin':'Début')+'<input type="time" required min="06:00" name="'+k+'" value="'+esc(r[k]||'')+'"></label>').join('')+'</div>'+
        '<p>Équipe facultative à cette étape. Seule la publication prévient les bénévoles.</p>'+
        '<div data-brunch-team></div><p role="alert" data-brunch-error></p></div>',
        'Enregistrer le brouillon',f=>{
          const next=read();
          try{B.check(d,next);}catch(e){error.textContent=e.message;throw e;}
          return send({...next,command:'save'},'Brunch enregistré en brouillon.');
        });
      const f=$('#runnerDialogForm'),team=f.querySelector('[data-brunch-team]'),error=f.querySelector('[data-brunch-error]');
      const read=()=>({id:r.id,date:f.elements.date.value,start:f.elements.start.value,end:f.elements.end.value,
        members:Array.from(team.querySelectorAll('input:checked'),x=>x.value)});
      let previous=r.date,checked=r.members;
      function draw(){
        const x=read();
        error.textContent='';
        if(x.date!==previous)checked=[];
        previous=x.date;
        const people=B.volunteers(d,x.date).sort((a,b)=>personLabel(a.id).localeCompare(personLabel(b.id),'fr'));
        const ready=x.start&&x.end&&x.start<x.end&&x.start>='06:00';
        if(!x.date){team.innerHTML='';return;}
        const missing=r.members.filter(id=>!people.some(p=>p.id===id));
        team.innerHTML='<h3>Volontaires du jour</h3>'+
          (missing.length?'<p class="notice">Retrait du brouillon pour ce jour · '+names(missing)+'</p>':'')+
          (!people.length?'<p>Personne n’a coché la case brunch pour cette journée.</p>':!ready?'<p>Renseigne les deux horaires pour vérifier les disponibilités.</p>':
          people.map(p=>{
            const busy=B.booked(d,x,p.id);
            const slots=snap.shifts.filter(s=>s.id!==r.id&&s.date===x.date&&P.roster(snap,s.id).includes(p.id));
            const detail=busy?'Chevauchement · '+busy.start+'–'+busy.end:slots.length?'Déjà prévu · '+slots.map(s=>s.start+'–'+s.end).join(', '):'Aucun autre créneau publié';
            return '<label class="brunch-person"><input type="checkbox" name="members" value="'+esc(p.id)+'"'+(checked.includes(p.id)?' checked':'')+(busy&&!checked.includes(p.id)?' disabled':'')+'><span>'+esc(personLabel(p.id))+'<small>'+esc(detail)+'</small></span></label>';
          }).join(''));
      }
      f.onchange=e=>{if(e.target.name==='members'){checked=read().members;error.textContent='';}else draw();};
      draw();
    }
    function confirm(r,command){
      const remove=command==='remove',cancel=command==='cancel';
      if(remove)return runnerDialog('Supprimer ce brouillon ?','<p>'+when(r)+'</p><p>Le planning reste inchangé.</p>','Supprimer',()=>send({command,id:r.id},'Brouillon supprimé.'));
      if(!cancel)B.check(d,r);
      const source=B.update(d,cancel?{...r,members:[]}:r);
      const preview=P.publish({...d,config:{...d.config},publications:[pub]},{id:selfPersonId()},{mode:pub.mode,baseId:pub.id},'preview',new Date(appNow()).toISOString(),source);
      const title=cancel?'Annuler ce brunch ?':'Publier ce brunch ?';
      const review='<p><b>'+when(cancel?live(r):r)+'</b></p>'+(cancel?'':'<p>Équipe du brunch<br>'+names(r.members)+'</p>')+
        '<p>Seules les personnes suivantes recevront une demande de validation pour les journées modifiées.</p><p><b>'+names(preview.affectedIds)+'</b></p>'+
        '<p>Les créneaux habituels et les autres brouillons restent inchangés.</p>';
      runnerDialog(title,review,cancel?'Confirmer l’annulation':'Publier et prévenir',()=>send({command,id:r.id},cancel?'Brunch annulé.':'Brunch publié.'));
    }
    c.querySelectorAll('[data-brunch]').forEach(b=>b.onclick=()=>{
      const k=b.dataset.brunch,r=rows[b.dataset.index];
      try{if(k==='new'||k==='edit')edit(r);else confirm(r,k);}catch(e){notice(e.message,'error');}
    });
  }
  function brunchRoster(d,people){
    const days=new Map();
    for(const person of people){
      const reply=submittedForm(d,person.id);
      for(const row of reply?.choices||[]){
        if(row.brunchAvailable!==true)continue;
        if(!days.has(row.date))days.set(row.date,new Set());
        days.get(row.date).add(person.id);
      }
    }
    if(!days.size)return '';
    return '<details class="brunch-list"><summary>Disponibilités pour le brunch</summary><p>En plus du créneau habituel, sans affectation automatique.</p>'+
      [...days.keys()].sort().map(date=>'<h4>'+esc(friendlyDay(date))+' · '+days.get(date).size+'</h4><ul>'+
      [...days.get(date)].map(personLabel).sort((a,b)=>a.localeCompare(b,'fr')).map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>').join('')+'</details>';
  }
  function renderFormsPage(c,d){
    var cfg=d.config||{},date=cfg.closeAt&&new Date(cfg.closeAt),value=date&&isFinite(date)?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):'',q=formQuestionLabels();
    var ps=AdminUX.people(d).filter(function(p){return p.role!=='referent';}),received=new Set(((d.responseStats||{}).receivedIds||[]).map(String)),known=Array.isArray((d.responseStats||{}).receivedIds),count=ps.filter(function(p){return received.has(String(p.id));}).length;
    var rows=ps.map(function(p){return listRow(personLabel(p.id),received.has(String(p.id))?'Réponse reçue':known?'Sans réponse':'État non synchronisé');}).join('');
    c.innerHTML=card('1. Édition','<form id="formSettings" class="form-grid"><label>Clôture des réponses<input name="closeAt" type="datetime-local" value="'+esc(value)+'" required></label><label class="check"><input name="formOpen" type="checkbox" '+(cfg.formOpen?'checked':'')+'>Ouvert aux bénévoles</label><details class="full"><summary>Éditer les questions</summary><p class="muted">Tu peux modifier tous les intitulés. Les créneaux, les concerts et les réponses sont conservés.</p>'+Object.keys(q).map(function(k){return '<label>'+esc(({title:'Titre du formulaire',first:'Choix 1',second:'Choix 2',work:'Impératif (un seul choix)',brunch:'Disponibilité pour le brunch',concerts:'Concerts',partners:'Coéquipiers',note:'Mot de fin'})[k])+'<input data-question="'+k+'" maxlength="300" required value="'+esc(q[k])+'"></label>';}).join('')+'</details><details class="full"><summary>Éditer le mail</summary><label>Objet<input name="mailSubject" maxlength="200" required value="'+esc(cfg.formMailSubject||'Beauregard — formulaire ouvert')+'"></label><label>Texte du mail<textarea name="mailBody" rows="6" required>'+esc(cfg.formMailBody||'Bonjour {Prénom},\nMerci de renseigner tes préférences pour le festival.')+'</textarea></label><p class="muted">{Prénom} et {Nom} sont personnalisés. La date de clôture et le lien du formulaire sont ajoutés automatiquement.</p></details><button class="button secondary" type="button" id="previewQuestions">Aperçu bénévole</button><button class="button primary" type="submit">Enregistrer l’édition</button></form><p id="formDirty" role="status" hidden>Enregistre tes modifications avant l’envoi ou la relance.</p><button class="button secondary" id="openFormSend">Envoyer le formulaire</button>')+
      card('2. Réponses','<p>'+ (known?count+' / '+ps.length+' réponses reçues':'Réponses à synchroniser')+'</p><progress max="'+Math.max(ps.length,1)+'" value="'+count+'"></progress><details><summary>Voir les réponses par bénévole</summary>'+rows+'</details>'+brunchRoster(d,ps)+uxButton('Gérer les brunchs','brunches'))+
      card(formClosed(cfg)?'3. Consultation':'3. Correction','<label>Bénévole<select id="formPerson">'+options(ps,state.editFormPerson,function(p){return [p.firstName,p.lastName].join(' ');})+'</select></label><button class="button secondary" id="editFormReply">'+(formClosed(cfg)?'Consulter la réponse</button>':'Consulter / corriger la réponse</button><p class="muted">Les corrections enregistrées sont utilisées pour la prochaine simulation.</p>'))+
      card('4. Relance','<p>'+(known?(ps.length-count)+' bénévole(s) sans réponse.':'Synchronise les réponses avant de relancer.')+'</p><button class="button secondary" id="openFormReminder" '+(!known?'disabled':'')+'>Choisir les personnes à relancer</button><details><summary>Historique des envois</summary>'+(d.deliveries||[]).filter(function(x){return x.kind==='form';}).slice().sort(function(a,b){return String(b.at).localeCompare(String(a.at));}).map(function(x){return listRow(personLabel(x.personId),x.status+(x.error?' · '+x.error:''),new Date(x.at).toLocaleDateString('fr-FR'));}).join('')+'</details>')+
      card('Avancement et validation','<p>'+count+' / '+ps.length+' réponses · '+(cfg.formsChecked?'Étape validée':'Étape à valider')+'</p><button class="button secondary" id="validateForms" '+(!known?'disabled':'')+'>'+(cfg.formsChecked?'Rouvrir cette étape':'Valider cette étape')+'</button>');
    wireNav();$('#formSettings').onsubmit=function(e){e.preventDefault();var f=this,close=new Date(f.elements.closeAt.value);if(!f.reportValidity()||!isFinite(close))return;var labels={};f.querySelectorAll('[data-question]').forEach(function(x){labels[x.dataset.question]=x.value.trim();});submitTask(f.querySelector('[type=submit]'),function(){return onlineAction('formSettings',{closeAt:close.toISOString(),formOpen:f.elements.formOpen.checked,questions:labels,mailSubject:f.elements.mailSubject.value.trim(),mailBody:f.elements.mailBody.value.trim()});});};
    $('#previewQuestions').onclick=()=>previewQuestions(d,ps);
    $('#formSettings').addEventListener('input',()=>{
      $('#formDirty').hidden=false;
      $('#openFormSend').disabled=$('#openFormReminder').disabled=true;
    });
    $('#editFormReply').onclick=function(){if(!$('#formPerson').value)return;state.editFormPerson=$('#formPerson').value;go('form');};
    $('#openFormSend').onclick=function(){chooseFormRecipients(false);};$('#openFormReminder').onclick=function(){chooseFormRecipients(true);};
    $('#validateForms').onclick=function(){if(!cfg.formsChecked&&count<ps.length&&!window.confirm('Il manque '+(ps.length-count)+' réponse(s). Valider malgré cela ?'))return;submitTask(this,function(){return onlineAction('validateForms',{checked:!cfg.formsChecked});});};
  }
  function chooseFormRecipients(reminder){
    if(!canLeave())return;
    var d=state.data,received=new Set(((d.responseStats||{}).receivedIds||[]).map(String)),ps=AdminUX.people(d).filter(function(p){return p.role!=='referent'&&(!reminder||!received.has(String(p.id)));});
    adminModal(reminder?'Relancer les bénévoles':'Envoyer le formulaire','<label class="check"><input id="allFormRecipients" type="checkbox">'+(reminder?'Sélectionner tous les non-répondants':'Envoyer à tout le monde')+'</label><div class="form-recipients">'+ps.map(function(p){return '<label class="check"><input name="sendFormPerson" type="checkbox" value="'+esc(p.id)+'" '+(!p.email?'disabled':'')+'><span>'+esc(personLabel(p.id))+(!p.email?' · Email manquant':'')+'</span></label>';}).join('')+'</div><p class="muted">Les référents sont exclus de cet envoi.</p>',state.testMode?'Simuler sans envoyer':'Confirmer l’envoi',function(close,b){var ids=checkedIds('[name="sendFormPerson"]');if(!ids.length){notice('Sélectionne au moins une personne.','error');return;}submitTask(b,function(){return onlineAction('sendForms',{people:ids,reminder:reminder}).then(function(){close();notice(state.testMode?'Simulation terminée. Aucun e-mail envoyé.':'Envoi traité. Consulte l’historique pour les éventuels échecs.','success');});});});
    $('#allFormRecipients').onchange=function(){var checked=this.checked;document.querySelectorAll('[name="sendFormPerson"]:not(:disabled)').forEach(function(x){x.checked=checked;});};
  }
  function renderSimulationPage(c,d){
    if(state.role!=='admin'){go('home');return;}
    var sim=activeRows(d,'simulations').slice().sort(function(a,b){return String(b.at||'').localeCompare(String(a.at||''));})[0];
    c.innerHTML=organiseSteps('simulations')+renderSimulations(d)+(sim&&sim.stale?'<p class="notice">Cette simulation est périmée. Relance le calcul après les dernières modifications.</p>':'')+(sim&&!sim.stale?card('Appliquer au planning de travail','<p>Cette action applique la dernière simulation et les déplacements enregistrés à ton planning de travail. Elle ne publie rien.</p><button type="button" class="button primary" id="useLatestSimulation">Appliquer au planning de travail</button>'):'');
    wireManagement();wireSimulationMoves();wireNav();
    c.querySelectorAll('[data-sim-day-pick]').forEach(function(b){b.onclick=function(){state.simDay=b.dataset.simDayPick;render();};});
    var button=$('#useLatestSimulation');if(button)button.onclick=function(){
      if(!window.confirm('Appliquer cette simulation au planning de travail ?'))return;
      submitTask(button,function(){return onlineAction('useSimulation',{id:sim.id,moves:simulationDraft(sim).filter(function(a){return !(sim.assignments||[]).some(function(o){return String(o.personId)===String(a.personId)&&String(o.shiftId)===String(a.shiftId);});}).map(function(a){return {personId:a.personId,shiftId:a.shiftId};})}).then(function(){notice('Simulation appliquée. Contrôle maintenant le planning.','success');go('planning');});});
    };
  }
  /* Tableau de bord : indicateurs calculés à partir du bundle, sans modifier les données. */

  function personalAssignments(d){
    if(state.role==='benevole'&&!AdminUX.latest(d))return [];
    var rows=activeRows(d,'assignments').filter(function(a){return a.personId===selfPersonId()&&shift(a.shiftId)&&shift(a.shiftId).active!==false;});activeRows(d,'terrain').filter(function(t){return t.kind==='relief'&&t.personId===selfPersonId();}).forEach(function(t){if(!rows.some(function(a){return a.shiftId===t.shiftId;}))rows.push({personId:t.personId,shiftId:t.shiftId});});return rows;
  }
  function shiftsFor(d,id){
    const pub=RunnerPlanning.latest(d);
    if(!pub)return [];
    const snap=RunnerPlanning.snapshot(pub.snapshot||{});
    return snap.shifts.filter(s=>RunnerPlanning.roster(snap,s.id).includes(id)).sort((a,b)=>period(a)[0]-period(b)[0]).map(s=>{
      const rotations=snap.rotations.filter(x=>x.personId===id&&x.shiftId===s.id);
      const posts=(rotations.length?rotations:snap.assignments.filter(x=>x.personId===id&&x.shiftId===s.id))
        .map(x=>[rotations.length>1?x.start+'–'+x.end:'',x.role,x.vehicleId?'Véhicule '+(snap.vehicles.find(v=>v.id===x.vehicleId)?.letter||x.vehicleId):''].filter(Boolean).join(' · '));
      return {...s,posts:[...new Set(posts)].filter(Boolean)};
    });
  }
  function personSchedule(d,id){
    const rows=shiftsFor(d,id);
    if(!rows.length)return '<p>'+(RunnerPlanning.latest(d)?'Aucun créneau attribué.':'Le planning est en cours de préparation.')+'</p>';
    return rows.map(s=>'<div class="br-slot"><b>'+esc(friendlyDay(s.date))+'</b> · '+esc(RunnerDuties.special(s.id)?dutyTime(s):s.start+'–'+s.end)+'<small>'+esc(s.posts.join(' / ')||s.name||'')+'</small></div>').join('');
  }
  function dutyTime(r){
    if(!r.start||!r.end)return '';
    return r.start+'–'+r.end+(r.start<'06:00'?' · début le lendemain matin':r.end<r.start?' · fin le lendemain':'');
  }
  function dutyPanel(host,d){
    if(state.role!=='admin')return;
    const cfg=d.config,list=(cfg.runnerDuties||[]).slice().sort((a,b)=>period(a)[0]-period(b)[0]);
    const days=RunnerDuties.dates(d),refs=d.people.filter(RunnerDuties.eligible).sort((a,b)=>personLabel(a.id).localeCompare(personLabel(b.id),'fr'));
    const panel=document.createElement('details');
    panel.className='card br-duties';panel.open=!!state.dutiesOpen;
    panel.ontoggle=()=>{if(panel.isConnected)state.dutiesOpen=panel.open;};
    const invalid=r=>!days.includes(r.date)||!refs.some(x=>x.id===r.personId);
    const line=r=>esc(personLabel(r.personId))+' · '+esc(friendlyDay(r.date))+' · '+esc(dutyTime(r));
    panel.innerHTML='<summary>Permanences référents ('+list.length+')</summary>'+
      '<p>Règle les horaires de chaque référent indépendamment des créneaux bénévoles. Les changements restent en brouillon jusqu’à la publication du planning.</p><div data-duty-status role="status"></div>'+
      (days.length&&refs.length?'<button type="button" class="button secondary" data-duty-add>Ajouter une permanence</button>':'<p>Pour commencer, crée les journées du festival et active au moins un référent.</p>')+
      list.map((r,i)=>'<div class="br-duty-line"><div><b>'+esc(personLabel(r.personId))+'</b><br>'+esc(friendlyDay(r.date))+'<br>'+esc(dutyTime(r))+(invalid(r)?'<p role="alert">Journée ou référent à corriger.</p>':'')+'</div><div class="toolbar"><button type="button" class="button secondary" data-duty-edit="'+i+'">Modifier</button><button type="button" class="button secondary" data-duty-remove="'+i+'">Supprimer</button></div></div>').join('');
    host.prepend(panel);
    const base=cfg.draftRevision;
    function save(fields){
      return onlineAction('runnerDuty',{base,...fields}).then(()=>{const status=$('[data-duty-status]');if(status)status.textContent='Brouillon enregistré. Publie le planning pour transmettre la modification.';});
    }
    function edit(r={}){
      const choice=(items,value,label)=>'<option value="">Choisir…</option>'+options(items,value,label);
      runnerDialog(r.id?'Modifier la permanence':'Ajouter une permanence',
        '<label>Référent<select required name="personId">'+choice(refs,r.personId,x=>personLabel(x.id))+'</select></label>'+
        '<label>Journée du festival<select required name="date">'+choice(days.map(id=>({id})),r.date,x=>friendlyDay(x.id))+'</select></label>'+
        '<div class="br-duty-times"><label>Début<input type="time" required step="60" name="start" value="'+esc(r.start||'')+'"></label><label>Fin<input type="time" required step="60" name="end" value="'+esc(r.end||'')+'"></label></div>'+
        '<p>Heure de Paris. Un début avant 6 h correspond au lendemain matin de la journée choisie.</p><p data-duty-preview aria-live="polite"></p><p data-duty-error role="alert"></p>',
        'Enregistrer le brouillon',f=>save({...values(f),id:r.id||''}));
      const form=$('#runnerDialogForm');
      function values(f){return Object.fromEntries(new FormData(f).entries());}
      function refresh(){
        const x=values(form),preview=form.querySelector('[data-duty-preview]'),err=form.querySelector('[data-duty-error]');
        preview.textContent='';err.textContent='';
        $('#uxConfirm').disabled=!x.date||!x.start||!x.end||!x.personId;
        if($('#uxConfirm').disabled)return;
        try{
          const delta=RunnerDuties.change(d,{...x,id:r.id},'preview');
          const fmt=t=>new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).format(new Date(t));
          const [a,b]=period(x),length=Math.round((b-a)/60000);
          preview.textContent=fmt(a)+' → '+fmt(b)+' · '+Math.floor(length/60)+' h '+String(length%60).padStart(2,'0');
          const standard=d.assignments.some(a=>a.personId===x.personId&&d.shifts.some(s=>s.id===a.shiftId&&s.date===x.date));
          if(standard)preview.textContent+=' Cette permanence remplace l’horaire de référent sur les créneaux bénévoles de cette journée.';
          RunnerDuties.source({...d,config:{...cfg,...delta}});
        }catch(e){err.textContent=e.message;$('#uxConfirm').disabled=true;}
      }
      form.oninput=form.onchange=refresh;refresh();
    }
    const add=panel.querySelector('[data-duty-add]');if(add)add.onclick=()=>edit();
    panel.querySelectorAll('[data-duty-edit]').forEach(b=>b.onclick=()=>edit(list[b.dataset.dutyEdit]));
    panel.querySelectorAll('[data-duty-remove]').forEach(b=>b.onclick=()=>{
      const r=list[b.dataset.dutyRemove];
      runnerDialog('Supprimer la permanence ?','<p>'+line(r)+'</p><p>Le planning déjà publié reste inchangé jusqu’à la prochaine publication.</p>','Supprimer du brouillon',()=>save({id:r.id,remove:true}));
    });
  }
  function teamAt(s,d,live){
    const H=RunnerHandover,now=appNow(),me=selfPersonId(),snap=RunnerPlanning.snapshot(RunnerPlanning.latest(d)?.snapshot||{});
    let members=[];
    if(live){
      const ctx=reliefView(d),pair=H.boundary(ctx,now);
      if(pair){
        const rows=ShiftRoster.build(ctx,pair,now);
        const priority=x=>x.active?0:x.ready?1:2;
        const seen=new Set();
        for(const x of rows.sort((a,b)=>priority(a)-priority(b))){
          if(!x.sh||seen.has(x.id)||x.group==='left'||x.group==='absent'||!x.ready&&x.sh.id!==s.id)continue;
          seen.add(x.id);
          const confirmed=x.ready&&!x.st.checkIn&&!x.pending;
          members.push({id:x.id,name:x.name,post:x.post,caption:x.pending?'À synchroniser':x.st.checkIn?'Arrivé · en attente de poste':x.status,confirmed});
        }
      }
    }else{
      members=[s,...RunnerDuties.related(snap,s)].flatMap(slot=>RunnerPlanning.roster(snap,slot.id).map(id=>{
        const person=snap.people.find(x=>x.id===id);
        const item=shiftsFor(d,id).find(sh=>sh.id===slot.id);
        return {id,name:[person?.firstName,person?.lastName].filter(Boolean).join(' ')||personLabel(id),
          post:item?.posts.join(' / ')||(person?.role==='referent'?'Référent':'Poste à préciser'),caption:slot===s?'':dutyTime(slot),confirmed:true};
      }));
    }
    const group=(title,rows)=>rows.length?'<h3>'+esc(title)+'</h3>'+rows.map(m=>'<div class="br-member'+(m.id===me?' br-me':'')+'"><b>'+esc(m.name)+(m.id===me?' · Moi':'')+'</b><small>'+esc([m.post,m.caption&&m.caption!==m.post?m.caption:''].filter(Boolean).join(' · '))+'</small></div>').join(''):'';
    const current=members.filter(m=>m.confirmed);
    return (live&&!current.length?'<p>Aucune prise de poste confirmée.</p>':'')+group(live?'Équipe en place':'Équipe du créneau',current)+
      group('Arrivées et présences à confirmer',members.filter(m=>!m.confirmed))||'<p>Équipe à préciser.</p>';
  }
  function shiftCard(s,d,live=false){
    const sub=live?'Équipe en place':(s.posts||shiftsFor(d,selfPersonId()).find(x=>x.id===s.id)?.posts||[]).join(' / ')||s.name;
    return '<details class="br-shift" data-fold="shift" name="personal-shifts"><summary data-personal-shift="'+esc(s.id)+'"><span><b>'+esc(friendlyDay(s.date))+'</b><strong>'+esc(RunnerDuties.special(s.id)?dutyTime(s):s.start+'–'+s.end)+'</strong><small>'+esc(sub||'')+'</small></span></summary><div class="br-team">'+teamAt(s,d,live)+'</div></details>';
  }
  function wirePersonalShifts(){
    const items=Array.from(document.querySelectorAll('#pageContent .br-shift'));
    items.forEach(item=>{
      if(item.querySelector('summary').dataset.personalShift===state.expandedShift)item.open=true;
      item.ontoggle=()=>{
        if(!item.isConnected)return;
        const id=item.querySelector('summary').dataset.personalShift;
        if(item.open){
          state.expandedShift=id;
          for(const other of items)if(other!==item)other.open=false;
          const top=item.getBoundingClientRect().top;
          if(top<0)item.scrollIntoView({block:'start'});
        }else if(state.expandedShift===id)state.expandedShift='';
      };
    });
  }
  function renderMyShifts(c,d){
    const rows=shiftsFor(d,selfPersonId());
    c.innerHTML=card('Mes créneaux',rows.map(s=>shiftCard(s,d)).join('')||'<p>Aucun créneau attribué dans le planning publié.</p>');
    wirePersonalShifts();
  }
  function addressButtons(p,team=false){
    const name=esc([p.firstName,p.lastName].filter(Boolean).join(' ')),number=String(p.phone||'').replace(/[^+0-9]/g,'');
    function route(type,text){
      const mail=type==='mail',address=mail?String(p.email||'').trim():number;
      const content=navIcon(type)+text;
      const label=text+' · '+name;
      if(state.testMode||(!team&&!address)){
        return '<button type="button" class="br-quick" data-phone="'+type+'" data-id="'+esc(p.id)+'" aria-label="'+label+'">'+content+'</button>';
      }
      if(!address){
        const reason=mail?'Adresse e-mail manquante':'Numéro manquant';
        return '<button type="button" class="br-quick" disabled title="'+reason+'" aria-label="'+label+' · '+reason+'">'+content+'</button>';
      }
      return '<a class="br-quick" href="'+(mail?'mailto':type)+':'+esc(address)+'" aria-label="'+label+'">'+content+'</a>';
    }
    const mobile=(team||number||p.canCall||(p.canCall===undefined&&state.role==='benevole'&&!p.phone&&p.id!==selfPersonId())||state.testMode)?route('sms','SMS')+route('tel','Appeler'):'<small class="br-no-phone">Sans numéro</small>';
    if(!team)return mobile;
    const email=route('mail','Mail');
    const plan='<button type="button" class="br-quick" data-person-plan="'+esc(p.id)+'" aria-label="Planning de '+name+'">'+navIcon('planning')+'Planning</button>';
    return email+mobile+plan;
  }
  function wireContactActions(c,d){
    c.querySelectorAll('[data-person-plan]').forEach(b=>b.onclick=()=>{
      const id=b.dataset.personPlan;
      adminModal('Planning de '+personLabel(id),personSchedule(d,id),'');
      $('#uxCancel').textContent='Fermer';
    });
    c.querySelectorAll('[data-phone]').forEach(b=>b.onclick=async()=>{
      if(state.testMode){notice('Mode test · aucun appel ni message réel.','info');return;}
      if(!navigator.onLine){notice('Reconnecte-toi pour obtenir ce numéro.','error');return;}
      const action=b.dataset.phone,id=b.dataset.id;
      if(!['tel','sms'].includes(action))return;
      b.disabled=true;b.setAttribute('aria-busy','true');
      try{
        const result=await Transport.read('runnerContact',{personId:id});
        if(!b.isConnected)return;
        if(!/^\+?[0-9]{6,15}$/.test(result?.phone))throw Error('Numéro indisponible.');
        const url=action+':'+result.phone;
        b.disabled=false;
        const link=document.createElement('a');
        link.className=b.className;link.href=url;link.innerHTML=b.innerHTML;
        link.setAttribute('aria-label',b.getAttribute('aria-label'));
        b.replaceWith(link);link.click();
      }catch(err){notice(err.message||'Numéro indisponible.','error');}
      finally{b.disabled=false;b.removeAttribute('aria-busy');}
    });
  }
  function renderContacts(c,d){
    const people=activeRows(d,'people').filter(p=>p.status!=='Désisté').sort((a,b)=>String(a.firstName).localeCompare(String(b.firstName),'fr'));
    const fold=t=>t.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
    function list(title,rows){
      return rows.length?'<article class="card br-directory"><h2>'+title+'</h2>'+rows.map(p=>{
        const name=[p.firstName,p.lastName].filter(Boolean).join(' ');
        return '<div class="br-contact" data-contact-name="'+esc(fold(name))+'"><details name="contacts"><summary>'+photo(p)+'<b>'+esc(name)+'</b></summary><div class="br-schedule">'+personSchedule(d,p.id)+
          (p.email&&!state.testMode?'<a class="button secondary" href="mailto:'+esc(p.email)+'">Écrire par e-mail</a>':'')+'</div></details><div class="br-contact-tools">'+addressButtons(p)+'</div></div>';
      }).join('')+'</article>':'';
    }
    c.innerHTML='<input class="search" id="contactSearch" type="search" placeholder="Rechercher un nom" aria-label="Rechercher un contact"><p class="br-contact-empty" hidden>Aucun contact trouvé.</p>'+
      list('Référents',people.filter(p=>p.role==='referent'))+list('Bénévoles',people.filter(p=>p.role!=='referent'));
    const search=$('#contactSearch');
    search.oninput=()=>{
      const term=fold(search.value);
      c.querySelectorAll('[data-contact-name]').forEach(row=>row.hidden=!row.dataset.contactName.includes(term));
      c.querySelectorAll('.br-directory').forEach(section=>section.hidden=!section.querySelector('[data-contact-name]:not([hidden])'));
      c.querySelector('.br-contact-empty').hidden=!!c.querySelector('[data-contact-name]:not([hidden])');
    };
    wireContactActions(c,d);
  }

  /* Rôles, préparation et suivi terrain. Toutes les écritures sensibles sont
     contrôlées une seconde fois par Apps Script. */
  function activeRows(d, k) { return (d[k] || []).filter(function (x) { return !x.deleted && x.active !== false; }); }
  function options(rows, selected, label) { return rows.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === selected ? ' selected' : '') + '>' + esc(label(x)) + '</option>'; }).join(''); }
  function photo(p){return window.RunnerPhotos.html(p);}
  function field(f, key) { return f.elements[key] ? f.elements[key].value.trim() : ''; }
  function checkedIds(selector) { return Array.prototype.map.call(document.querySelectorAll(selector + ':checked'), function (x) { return x.value; }); }
  function onlineAction(action, payload) {
    if (!state.testMode && !navigator.onLine) return Promise.reject(new Error('Connexion nécessaire pour cette action.'));
    const review=action==='runnerReview'||action==='runnerRequest';
    return Transport.mutate(action, payload, Transport.requestId(),review?{timeout:12000,retries:0}:undefined).then(function (out) {
      if (out && out.conflict) throw new Error('Une autre modification existe : synchronise et recommence.');
      return syncNow().then(function () { markClean(); render(); return out; });
    });
  }
  var busyCount=0;
  function busyOverlay(active){
    busyCount=Math.max(0,busyCount+(active?1:-1));
    var el=document.getElementById('bg-busy-overlay');
    if(!el){el=document.createElement('div');el.id='bg-busy-overlay';el.setAttribute('role','status');el.setAttribute('aria-live','assertive');el.innerHTML='<div class="bg-busy-card"><span class="bg-busy-spinner" aria-hidden="true"></span><b>Enregistrement en cours…</b><small>Merci de patienter, ne ferme pas cette page.</small></div>';document.body.appendChild(el);}
    el.style.display=busyCount?'flex':'none';
    document.body.setAttribute('aria-busy',busyCount?'true':'false');
  }
  function submitTask(button, task) {
    if (button && button.disabled) return;
    if (button) button.disabled = true;
    busyOverlay(true);
    return Promise.resolve().then(task).then(function(out){if(out&&out.queued&&button){button.dataset.queued='true';button.textContent='Enregistré sur ce téléphone';var form=button.closest('form');if(form)form.addEventListener('input',function changed(){delete button.dataset.queued;button.disabled=false;button.textContent='Enregistrer';form.removeEventListener('input',changed);});}return out;}).catch(function (e) { notice(String(e.message || e), 'error'); }).then(function () { if (button) button.disabled = button.dataset.queued==='true'; busyOverlay(false); });
  }
  function putRow(collection, row) {
    var old = (state.data[collection] || []).find(function (x) { return x.id === row.id; });
    return onlineAction('save', {collection: collection, row: Object.assign({}, old || {}, row), baseVersion: old ? old.version : 0, baseRow: old || null});
  }
  function period(row) {
    // Les horaires avant 06 h appartiennent à la nuit du jour du festival.
    function stamp(time, extra) {
      var date = new Date(row.date + 'T12:00:00Z'); if (!isFinite(date.getTime())) return Infinity; date.setUTCDate(date.getUTCDate() + extra);
      var day = date.toISOString().slice(0, 10), target = Date.parse(day + 'T' + time + ':00Z'), guess = target;
      for (var n = 0; n < 3; n++) {
        var parts = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess));
        var p = {}; parts.forEach(function (v) { p[v.type] = v.value; });
        guess += target - Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');
      }
      return guess;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date || '') || !/^\d{2}:\d{2}$/.test(row.start || '') || !/^\d{2}:\d{2}$/.test(row.end || '')) return [Infinity, Infinity];
    var extra = row.start < '06:00' ? 1 : 0;
    return [stamp(row.start, extra), stamp(row.end, extra + (row.end <= row.start ? 1 : 0))];
  }
  function priorityClass(priority){var p=String(priority||'Info').toLowerCase();return /urgent|critique/.test(p)?'priority-urgent':/important|haut/.test(p)?'priority-important':/normal/.test(p)?'priority-normal':'priority-info';}
  function messageRow(m){return listRow(m.title,m.body,m.priority||'Info',priorityClass(m.priority));}
  function concertPanel(d, all) {
    var rows = activeRows(d, 'concerts').sort(function (a,b) { return period(a)[0] - period(b)[0]; });
    var now = appNow(), current = rows.filter(function (x) { var p=period(x); return p[0]<=now && now<p[1]; });
    var scheduled = rows.filter(function (x) { return Number.isFinite(period(x)[0]); });
    var next = scheduled.find(function (x) { return period(x)[0] > now; });
    function row(x) {
      var src = String(x.photo || '').trim();
      var time = [x.start, x.end].filter(Boolean).join('–');
      var details = [x.scene || x.stage, x.description || x.notes].filter(Boolean).join(' · ');
      return '<article class="concert-tile '+(period(x)[1] <= now ? 'concert-past' : '')+'">' +
        (/^https:\/\//i.test(src) ? '<img class="concert-photo" src="'+esc(src)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
        '<div class="concert-caption"><b>'+esc(x.artist || x.name || 'Concert')+'</b>' +
        (time ? '<span>'+esc(time)+'</span>' : '') + (details ? '<small>'+esc(details)+'</small>' : '') + '</div></article>';
    }

    var today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date(appNow()));
    var days=Array.from(new Set(rows.map(function(x){return x.date;}))).sort(function(a,b){return (a<today)-(b<today)||a.localeCompare(b);});
    var grouped=days.map(function(day){var concerts=rows.filter(function(x){return x.date===day;}).sort(function(a,b){return (period(a)[1]<=now)-(period(b)[1]<=now)||period(a)[0]-period(b)[0];});return '<section class="concert-day"><h3>'+esc(friendlyDay(day))+'</h3>'+concerts.map(row).join('')+'</section>';}).join('');
    return card('Concerts', (all || !scheduled.length ? grouped : '<h3>En cours</h3>' + (current.map(row).join('') || '<p>Aucun concert en cours.</p>') + '<h3>Suivant</h3>' + (next ? row(next) : '<p>Aucun concert à venir.</p>') + '<details><summary>Tous les concerts</summary>' + grouped + '</details>') || '<p>Programmation à venir.</p>');
  }
  function durationText(ms){var minutes=Math.max(1,Math.ceil(ms/60000));return minutes<60?minutes+' min':Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':'');}
  function renderHome(c,d) {
    var ref=state.role==='referent', now=appNow(), ids=personalAssignments(d).map(function(a){return a.shiftId;});
    var shifts=activeRows(d,'shifts').filter(function(s){return ref||ids.includes(s.id);}).sort(function(a,b){return period(a)[0]-period(b)[0];});
    if(!ref)shifts=shifts.concat(shiftsFor(d,selfPersonId()).filter(x=>RunnerBrunch.extra(x.id))).sort((a,b)=>period(a)[0]-period(b)[0]);
    var current=shifts.find(function(s){var p=period(s);return p[0]<=now&&now<p[1];}), next=shifts.find(function(s){return period(s)[0]>now;}), chosen=current||(!ref&&next), body='';
    if(current)body=ref?'<button class="br-countdown" data-terrain-shift="'+esc(current.id)+'"><span>Relève <b>dans '+esc(durationText(period(current)[1]-now))+'</b></span><span aria-hidden="true">›</span></button>':'<p><strong>En poste jusqu’à '+esc(current.end)+'</strong></p>';
    else if(!ref&&next){
      var parisDay=function(t){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date(t));};
      var day=parisDay(period(next)[0]), today=parisDay(now), tomorrow=parisDay(now+86400000);
      body=day===today||day===tomorrow?'<p><strong>'+esc(day===today?'Dans '+durationText(period(next)[0]-now):'Demain')+'</strong></p>':'';
    }else body='<p>'+(ref?'Aucun créneau en cours.':'Aucun créneau publié à venir.')+'</p>';
    if(chosen)body+=shiftCard(chosen,d,ref);
    var msgs=activeRows(d,'messages').slice(-3).reverse();
    const duty=ref&&shiftsFor(d,selfPersonId()).find(s=>RunnerDuties.special(s.id)&&period(s)[1]>now);
    const own=duty?card(period(duty)[0]<=now?'Ma permanence en cours':'Ma prochaine permanence',shiftCard(duty,d)):'';
    c.innerHTML=own+card(ref?'Relève des bénévoles':current?'Créneau en cours':next?'Prochain créneau':'Mes créneaux',body)+card('Messages',msgs.map(function(m){return messageRow(m);}).join('')+'<button class="button secondary" data-page="messages">'+(ref?'Envoyer / gérer les messages':'Tous les messages')+'</button>')+concertPanel(d,false);
    wireManagement();wireNav();wirePersonalShifts(d);
  }
  /* Suivi unifié : seule REPONSES_FORMULAIRE décide si un bénévole a répondu.
     L'historique des envois (deliveries) reste totalement indépendant. */
  function formTracking(d) {
    var people=activeRows(d,'people').filter(function(p){return p.role!=='referent'&&p.status!=='Désisté';});
    var stats=d.responseStats||null;
    var ids=stats&&Array.isArray(stats.receivedIds)?stats.receivedIds:null;
    var answered=ids?new Set(ids.map(String)):null;
    var sent=0;
    var items=people.map(function(p){
      var reports=(d.deliveries||[]).filter(function(x){return String(x.personId)===String(p.id)&&x.kind==='form';}).sort(function(a,b){return String(b.at||'').localeCompare(String(a.at||''));});
      var last=reports[0];
      var ok=answered?answered.has(String(p.id)):null;
      var sentOk=reports.some(function(x){return x.status!=='Échec';});
      if(sentOk)sent++;
      return {p:p,last:last,ok:ok,sentOk:sentOk};
    });
    var count=answered?items.filter(function(x){return x.ok;}).length:null;
    var status=count===null?'Réponses non synchronisées':count+' / '+people.length+(state.testMode?' réponses fictives':' réponses reçues (Sheets)');
    return '<section class="form-tracking" id="formTracking"><h3>Envoi et réponses</h3>'+
      '<p class="muted">'+(state.testMode?'Les réponses et les envois sont simulés sur cet appareil.':'Les réponses proviennent uniquement de Google Sheets. L’état d’envoi est suivi séparément.')+'</p>'+
      '<p role="status"><b>'+esc(status)+'</b> · '+sent+' envoi(s) signalé(s)</p>'+
      (answered?'':'<p role="alert">Suivi individuel indisponible. Actualise les données. Les réponses inconnues ne sont pas considérées comme manquantes.</p>')+
      '<div class="toolbar"><label for="formTrackingSearch">Rechercher un bénévole</label><input id="formTrackingSearch" type="search" placeholder="Nom ou prénom" autocomplete="off" style="min-width:180px;flex:1">'+
      '<label for="formTrackingFilter">Afficher</label><select id="formTrackingFilter"><option value="all">Tous</option><option value="unanswered">Sans réponse</option><option value="answered">Réponse reçue</option><option value="unsent">Non envoyés</option></select></div>'+
      '<div class="toolbar"><button type="button" class="button secondary" id="selectUnanswered"'+(answered?'':' disabled')+'>Cocher les non-répondants affichés</button><button type="button" class="button secondary" id="clearFormRecipients">Tout décocher</button><span id="formRecipientCount" aria-live="polite">0 sélectionné</span></div>'+
      '<div id="formTrackingRows" style="max-height:430px;overflow:auto;border:1px solid var(--border,#dce1e8);border-radius:12px">'+items.map(function(x){
        var p=x.p, label=[p.firstName,p.lastName].filter(Boolean).join(' ');
        var mail=x.last?(x.last.status+(x.last.error?' · '+x.last.error:'')):'Non envoyé';
        var answer=x.ok===null?'Réponse non synchronisée':(x.ok?'Réponse reçue':'Sans réponse');
        return '<label class="check form-track-row" data-name="'+esc(label.toLowerCase())+'" data-answer="'+(x.ok===null?'unknown':x.ok?'yes':'no')+'" data-sent="'+(x.sentOk?'yes':'no')+'" style="display:flex;gap:12px;align-items:center;padding:12px;border-bottom:1px solid var(--border,#e5e7eb);cursor:pointer">'+
          '<input type="checkbox" name="formRecipient" value="'+esc(p.id)+'" data-answered="'+(x.ok===null?'unknown':x.ok?'yes':'no')+'" aria-label="Sélectionner '+esc(label)+'">'+
          '<span style="min-width:0;flex:1"><b>'+esc(label)+'</b><small style="display:block">'+esc(mail)+' · '+esc(answer)+'</small></span></label>';
      }).join('')+'</div><p id="formTrackingEmpty" class="muted" hidden>Aucun bénévole pour ce filtre.</p>'+
      '<div class="toolbar" style="position:sticky;bottom:0;background:var(--surface,#fff);padding:10px 0"><button type="button" class="button primary" id="sendForms">Envoyer aux personnes cochées</button></div></section>';
  }
  function resetPanel() { return '<details class="card"><summary>Remise à zéro de l’édition</summary><p>Efface concerts, affectations, rotations, formulaires, messages, véhicules et suivis. Conserve les fiches bénévoles et les horaires des shifts. Les accès seront à recréer.</p><p>Les dossiers archivés dans Drive ne sont pas supprimés.</p><label>Recopie REMISE A ZERO<input id="resetConfirm" autocomplete="off"></label><button class="button danger" id="resetEdition">Remettre l’édition à zéro</button></details>'; }
  /* Simulations : consultation et calcul uniquement, jamais d'application automatique. */
  /* Simulations : vue par jour / colonnes de shifts. Brouillon local uniquement. */
  function simulationDraft(sim) {
    var key='bg_sim_draft_'+sim.id;
    if (!state.simDrafts) state.simDrafts={};
    if (!state.simDrafts[sim.id]) {
      var rows=null;
      try { rows=state.testMode?null:JSON.parse(localStorage.getItem(key)||'null'); } catch(e) {}
      state.simDrafts[sim.id]=Array.isArray(rows)?rows:(sim.assignments||[]).map(function(a){return Object.assign({},a);});
    }
    return state.simDrafts[sim.id];
  }
  function simShiftOrder(sh) {
    var id=String(sh.id||'');
    var match=id.match(/(\d+)$/);
    return match?Number(match[1]):999;
  }
  function simChoiceInfo(d, personId, sh, sim) {
    if((d.people||[]).some(p=>p.id===personId&&p.role==='referent')){
      return {color:'neutral',style:{bg:'#eef5fa',border:'#638198',fg:'#243c50'},lines:['Référent · horaire attribué'],reasons:[]};
    }
    var forms=(sim&&sim.snapshot&&Array.isArray(sim.snapshot.forms))?sim.snapshot.forms:(d.forms||[]);
    var f=forms.filter(function(x){return x.personId===personId&&!x.deleted;})[0];
    var issues=[], color='red', info=[], concerts=[];
    if (!f) issues.push('Réponse au formulaire absente');
    var ch=f&&(f.choices||[]).find(function(x){return String(x.date||'').slice(0,10)===String(sh.date||'').slice(0,10);});
    var first=ch?String(ch.first||ch.choix_1||'').trim():'', second=ch?String(ch.second||ch.choix_2||'').trim():'';
    info.push(first==='ANY'?'Sans préférence':'C1 : '+(first||'—')+' · C2 : '+(second||'—'));
    if(f&&!ch) issues.push('Aucun choix pour cette journée');
    if(ch?.brunchAvailable===true)info.push('Disponible pour le brunch en plus de son créneau');
    if(sh.brunch&&ch&&ch.brunchAvailable!==true)issues.push('Disponibilité pour le brunch non indiquée');
    if(ch&&!sh.brunch){
      if(first!=='ANY'&&sh.id!==first&&sh.id!==second) issues.push('Shift '+sh.id+' hors des choix C1/C2');
      var work=ch.work===true||ch.work==='oui'||ch.contrainte_pro==='oui';
      var confirmed=ch.confirmWork===true||ch.confirmWork==='oui'||ch.confirmation_pro==='oui';
      if(work){
        info.push('Impératif'+(confirmed?' (confirmé)':''));
        if(!confirmed) issues.push('Impératif non confirmé');
      }
    }
    var wished=(f&&Array.isArray(f.concerts))?f.concerts:[];
    var catalogue=(sim&&sim.snapshot&&Array.isArray(sim.snapshot.concerts))?sim.snapshot.concerts:(d.concerts||[]);
    wished.forEach(function(id){
      var concert=catalogue.find(function(x){return String(x.id)===String(id);});
      if(!concert){return;} // Sans date vérifiable, ne pas attribuer un conflit à une journée arbitraire.
      // Les souhaits de concerts ne concernent que leur journée de festival.
      // Comparer les dates métier, sans reporter un concert du vendredi sur le jeudi.
      var jourConcert=String(concert.date||'').slice(0,10);
      var jourShift=String(sh.date||'').slice(0,10);
      if(!jourConcert||jourConcert!==jourShift)return;
      var label=concert.artist||concert.name||concert.id;
      var a=period(sh), b=period(concert);
      if(!isFinite(a[0])||!isFinite(a[1])||!isFinite(b[0])||!isFinite(b[1])){
        issues.push('Horaires non vérifiables : '+label);
        concerts.push(label+' (horaires inconnus)');
      }else if(a[0]<b[1]&&b[0]<a[1]){
        issues.push('Conflit concert : '+label);
        concerts.push(label+' (conflit)');
      }else concerts.push(label+' (compatible)');
    });
    if(concerts.length)info.push('Concerts : '+concerts.join(', '));
    if(!issues.length) color=sh.brunch||first==='ANY'||sh.id===first?'green':sh.id===second?'orange':'red';
    var palette={green:{bg:'#d8f5df',border:'#27834a',fg:'#124f2c'},orange:{bg:'#ffe5bf',border:'#c67812',fg:'#754300'},red:{bg:'#ffe0df',border:'#bf3939',fg:'#781b1b'}};
    return {color:color,style:palette[color],lines:info,reasons:issues};
  }
  function closureNotes73(d,assignments){
    const slots=activeRows(d,'shifts').filter(s=>!s.brunch&&!vehicleDay71(s)),last=last73(slots),notes=[];
    if(!last.size)return '';
    const first=new Set([...new Set(slots.map(s=>s.date))].map(date=>slots.filter(s=>s.date===date).sort((a,b)=>period(a)[0]-period(b)[0])[0].id));
    for(const p of activeRows(d,'people').filter(p=>p.role!=='referent'&&!['Désisté','Inactif','Absent'].includes(p.status))){
      const mine=new Set(assignments.filter(a=>a.personId===p.id&&!a.deleted).map(a=>a.shiftId));
      const late=slots.filter(s=>mine.has(s.id)&&last.has(s.id));
      if(!late.some(s=>!before71(s))&&!p.forbidC3)notes.push(personLabel(p.id)+' · Fermeture manquante du jeudi au dimanche');
      if(late.length&&p.forbidC3)notes.push(personLabel(p.id)+' · Fermeture interdite');
      for(const s of late)if(slots.some(x=>mine.has(x.id)&&first.has(x.id)&&Date.parse(x.date)-Date.parse(s.date)===86400000))notes.push(personLabel(p.id)+' · Fermeture le '+friendlyDay(s.date)+' puis ouverture le lendemain');
    }
    return notes.length?'<details class="notice"><summary>Fermetures à vérifier ('+notes.length+')</summary><ul>'+notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>':'';
  }
  function demoPlacement73(d){
    const shifts=activeRows(d,'shifts').filter(s=>!s.brunch),last=last73(shifts),groups=new Map(),assignments=[];
    const free=new Map(shifts.map(s=>[s.id,Number(s.target)||0]));
    const concerts=new Map(activeRows(d,'concerts').map(c=>[c.id,period(c)])),times=new Map(shifts.map(s=>[s.id,period(s)]));
    for(const p of activeRows(d,'people')){
      if(p.role==='referent'||['Désisté','Inactif','Absent'].includes(p.status))continue;
      const key=p.mandatoryGroupId?'g'+p.mandatoryGroupId:'p'+p.id;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push({p,f:submittedForm(d,p.id)});
    }
    function rank(x,s){
      const c=x.f?.choices?.find(c=>c.date===s.date);
      if(!c||last.has(s.id)&&x.p.forbidC3||before71(s)&&!x.p.wednesday)return 0;
      const [a,b]=times.get(s.id);
      if(x.f.concerts?.some(id=>{const z=concerts.get(id);return z&&a<z[1]&&z[0]<b;}))return 0;
      return c.first==='ANY'?3:c.first===s.id?1:c.second===s.id?2:c.work?0:4;
    }
    const units=[...groups.values()],reserved=new Map();
    const fits=(g,s)=>free.get(s.id)>=g.length&&g.every(x=>rank(x,s));
    const cost=(g,s)=>g.reduce((n,x)=>n+[0,0,10,15,100][rank(x,s)],0)-free.get(s.id)/100;
    const closings=g=>shifts.filter(s=>!before71(s)&&last.has(s.id)&&fits(g,s));
    units.sort((a,b)=>closings(a).length-closings(b).length||b.length-a.length);
    for(const g of units){
      const s=closings(g).sort((a,b)=>cost(g,a)-cost(g,b))[0];
      if(s){reserved.set(g,s);free.set(s.id,free.get(s.id)-g.length);}
    }
    for(const date of [...new Set(shifts.map(s=>s.date))].sort()){
      const slots=shifts.filter(s=>s.date===date).sort((a,b)=>times.get(a.id)[0]-times.get(b.id)[0]);
      const options=g=>slots.filter(s=>fits(g,s));
      const flexible=g=>g.every(x=>x.f?.choices?.some(c=>c.date===date&&c.first==='ANY'));
      for(const g of units.sort((a,b)=>Number(flexible(a))-Number(flexible(b))||options(a).length-options(b).length||b.length-a.length)){
        const price=s=>cost(g,s)+(s===slots[0]&&g.some(x=>last.has(x.prior?.id)&&Date.parse(date)-Date.parse(x.prior.date)===86400000)?1000:0);
        const fixed=reserved.get(g);
        const s=fixed?.date===date?fixed:options(g).sort((a,b)=>price(a)-price(b))[0];
        if(!s)continue;
        if(s!==fixed)free.set(s.id,free.get(s.id)-g.length);
        for(const x of g){assignments.push({personId:x.p.id,shiftId:s.id,rank:rank(x,s)});x.prior=s;}
      }
    }
    return assignments;
  }
  function renderSimulations(d) {
    var sims=activeRows(d,'simulations').slice().sort(function(a,b){return String(b.at||'').localeCompare(String(a.at||''));}).slice(0,1);
    var html='<p class="muted">Vue par journée : sur mobile, utilise les flèches gauche/droite sous chaque fiche ; sur ordinateur, glisse la fiche ou utilise « Déplacer ici ». Aucun changement du planning officiel.</p>'+
      '<button type="button" class="button primary" id="runSimulation">Lancer une simulation</button><p class="muted">Vert : premier choix ou sans préférence · Orange : second choix · Rouge : contrainte ou choix non respecté. Les motifs sont précisés sur chaque fiche.</p>';
    if(!sims.length)return card('Simulations',html+'<p>Aucune simulation enregistrée.</p>');
    html+=sims.map(function(sim,idx){
      var assignments=simulationDraft(sim), shifts=activeRows(d,'shifts');
      var dates={};
      shifts.forEach(function(sh){if(sh.date)dates[sh.date]=true;});
      assignments.forEach(function(a){var sh=shift(a.shiftId);if(sh&&sh.date)dates[sh.date]=true;});
      var simDates=Object.keys(dates).sort();if(!simDates.includes(state.simDay))state.simDay=simDates[0];
      var dayNav='<nav class="day-carousel" aria-label="Journées de simulation">'+simDates.map(function(date){return '<button type="button" class="day-chip" data-sim-day-pick="'+esc(date)+'" aria-pressed="'+(state.simDay===date)+'">'+esc(friendlyDay(date))+'</button>';}).join('')+'</nav>';
      var days=simDates.filter(function(date){return date===state.simDay;}).map(function(date){
        var cols=shifts.filter(function(sh){return sh.date===date;}).sort(function(a,b){return simShiftOrder(a)-simShiftOrder(b)||String(a.start||'').localeCompare(String(b.start||''));});
        var ids=cols.map(function(sh){return sh.id;});
        assignments.forEach(function(a){var sh=shift(a.shiftId);if(sh&&sh.date===date&&ids.indexOf(a.shiftId)<0){cols.push(sh);ids.push(sh.id);}});
        cols.sort(function(a,b){return simShiftOrder(a)-simShiftOrder(b)||String(a.start||'').localeCompare(String(b.start||''));});
        var total=assignments.filter(function(a){var sh=shift(a.shiftId);return sh&&sh.date===date;}).length;
        var label=new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
        var columns=cols.map(function(sh){
          var members=assignments.filter(function(a){return a.shiftId===sh.id;});
          return '<section class="sim-shift-column" data-sim-target="'+esc(sim.id)+'" data-sim-shift="'+esc(sh.id)+'" data-sim-date="'+esc(date)+'" style="flex:0 0 210px;min-width:210px;border:1px solid #d0d6dd;border-radius:10px;padding:10px;background:var(--card,#fff)">'+
            '<h3>'+esc(sh.id)+' <small>('+members.length+')</small></h3>'+
            '<p class="muted">'+esc((sh.start||'')+' – '+(sh.end||''))+'</p>'+
            '<button type="button" class="button secondary" data-sim-target="'+esc(sim.id)+'" data-sim-shift="'+esc(sh.id)+'" data-sim-date="'+esc(date)+'" style="width:100%;margin-bottom:8px">Déplacer ici</button>'+
            members.map(function(a){
              var check=simChoiceInfo(d,a.personId,sh,sim);
              var index=cols.findIndex(function(x){return x.id===sh.id;});
              var arrow=function(delta, label, symbol){
                var dest=cols[index+delta];
                return '<button type="button" class="button secondary" data-sim-arrow="'+delta+'" data-sim-person-id="'+esc(a.personId)+'" data-sim-source-id="'+esc(sh.id)+'" data-sim-id="'+esc(sim.id)+'" data-sim-day="'+esc(date)+'" data-sim-destination="'+esc(dest?dest.id:'')+'" '+(!dest?'disabled ':'')+'aria-label="'+esc(label+(dest?' vers '+dest.id:''))+'" style="flex:1;min-height:44px;padding:7px">'+symbol+'</button>';
              };
              return '<div style="margin:4px 0;background:'+check.style.bg+';border:2px solid '+check.style.border+';border-radius:8px;padding:4px;color:'+check.style.fg+'">'+
                '<button type="button" class="button secondary" draggable="true" data-sim-person="'+esc(a.personId)+'" data-sim-source="'+esc(sh.id)+'" data-sim-id="'+esc(sim.id)+'" data-sim-date="'+esc(date)+'" style="display:block;width:100%;text-align:left;white-space:normal;background:transparent;color:inherit;border:0">'+
                '<b>'+esc(personLabel(a.personId))+'</b>'+
                check.lines.map(function(line){return '<small style="display:block;margin-top:4px;font-weight:400">'+esc(line)+'</small>';}).join('')+
                (check.reasons.length?'<small style="display:block;margin-top:5px;font-weight:700">⚠ '+esc(check.reasons.join(' ; '))+'</small>':'')+'</button>'+
                '<div style="display:flex;gap:6px;margin-top:5px">'+arrow(-1,'Déplacer à gauche','←')+arrow(1,'Déplacer à droite','→')+'</div></div>';
            }).join('')+'</section>';
        }).join('');
        return '<details class="sim-day" open><summary>'+esc(label)+' — '+total+' affectation(s), '+cols.length+' shifts</summary>'+
          '<div class="simulation-columns" style="display:flex;gap:10px;overflow-x:auto;padding:12px 0;align-items:stretch">'+columns+'</div></details>';
      }).join('');
      return '<details class="sim-result" '+(idx===0?'open':'')+'><summary>'+esc(sim.name||'Simulation')+' — '+assignments.length+' affectation(s)'+(sim.stale?' (périmée)':'')+'</summary>'+
        closureNotes73(d,assignments)+'<p class="notice">Brouillon conservé sur cet appareil uniquement. Applique-le au planning de travail pour le transmettre au serveur.</p><p class="muted" id="simSelection-'+esc(sim.id)+'">Sélectionne une personne pour la déplacer.</p>'+
        '<button type="button" class="button secondary" data-sim-reset="'+esc(sim.id)+'">Annuler les déplacements locaux</button>'+dayNav+days+'</details>';
    }).join('');
    return card('Simulation',html);
  }
  function wireSimulationMoves(){
    var host=$('#pageContent');
    if(!host)return;
    Array.prototype.forEach.call(host.querySelectorAll('.sim-day'),function(d){
      d.addEventListener('toggle',function(){if(d.open){var sim=d.closest('.sim-result');var id=sim&&sim.querySelector('[data-sim-reset]');state.simOpenDay=(id?id.dataset.simReset:'')+'|'+(d.querySelector('[data-sim-date]')||{}).dataset.simDate;}});
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-sim-person]'),function(b){
      b.onclick=function(){
        state.simPick={id:b.dataset.simId,personId:b.dataset.simPerson,source:b.dataset.simSource,date:b.dataset.simDate};
        Array.prototype.forEach.call(host.querySelectorAll('[data-sim-person]'),function(x){x.style.outline='';});
        b.style.outline='3px solid #16a34a';
        var msg=document.getElementById('simSelection-'+state.simPick.id);
        if(msg)msg.textContent=personLabel(state.simPick.personId)+' sélectionné : clique sur « Déplacer ici » dans une autre colonne.';
      };
      b.addEventListener('dragstart',function(e){
        state.simPick={id:b.dataset.simId,personId:b.dataset.simPerson,source:b.dataset.simSource,date:b.dataset.simDate};
        if(e.dataTransfer)e.dataTransfer.setData('text/plain',b.dataset.simPerson);
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll('.sim-shift-column'),function(b){
      function move(){
        var pick=state.simPick;
        if(!pick||pick.id!==b.dataset.simTarget||pick.date!==b.dataset.simDate){notice('Sélectionne un bénévole de cette journée.','error');return;}
        if(pick.source===b.dataset.simShift){notice('Ce bénévole est déjà dans ce shift.','info');return;}
        var sim=activeRows(state.data,'simulations').find(function(x){return x.id===pick.id;});
        if(!sim)return;
        if(sim.stale){notice('Cette simulation est périmée. Relance le calcul avant de la modifier.','error');return;}
        var rows=simulationDraft(sim);
        var row=rows.find(function(a){return a.personId===pick.personId&&a.shiftId===pick.source;});
        if(!row){notice('Affectation introuvable.','error');return;}
        if(rows.some(function(a){return a.personId===pick.personId&&a.shiftId===b.dataset.simShift;})){notice('Ce bénévole est déjà affecté à ce shift.','error');return;}
        if(!state.simUndo)state.simUndo={};if(!state.simUndo[sim.id])state.simUndo[sim.id]=[];
        state.simUndo[sim.id].push(rows.map(function(a){return Object.assign({},a);}));
        var person=(state.data.people||[]).find(function(p){return p.id===pick.personId;}),group=person&&person.mandatoryGroupId;
        if(group){var ids=(state.data.people||[]).filter(function(p){return p.mandatoryGroupId===group&&!p.deleted;}).map(function(p){return p.id;});rows.forEach(function(a){var sh=shift(a.shiftId);if(ids.includes(a.personId)&&sh&&sh.date===pick.date)a.shiftId=b.dataset.simShift;});}else row.shiftId=b.dataset.simShift;
        try{(state.testMode?function(){}:localStorage.setItem.bind(localStorage))('bg_sim_draft_'+sim.id,JSON.stringify(rows));}catch(e){notice('Déplacement local non sauvegardé : stockage indisponible.','error');}
        state.simOpenDay=sim.id+'|'+pick.date;
        state.simPick=null;
        render();
        notice(group?'Groupe déplacé ensemble dans le brouillon.':'Bénévole déplacé dans le brouillon.','success');
      }
      b.moveSim=move;
      var button=b.querySelector('button[data-sim-target]');
      if(button)button.onclick=move;
      b.addEventListener('dragover',function(e){
        var pick=state.simPick;
        if(!pick||pick.id!==b.dataset.simTarget||pick.date!==b.dataset.simDate)return;
        e.preventDefault();
        if(e.dataTransfer)e.dataTransfer.dropEffect='move';
        b.style.outline='3px dashed #268a9d';
      });
      b.addEventListener('dragleave',function(e){
        if(!e.relatedTarget||!b.contains(e.relatedTarget))b.style.outline='';
      });
      b.addEventListener('drop',function(e){
        e.preventDefault();e.stopPropagation();b.style.outline='';move();
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-sim-arrow]'),function(button){
      button.onclick=function(e){
        e.preventDefault();e.stopPropagation();
        var dest=button.dataset.simDestination;
        if(!dest)return;
        state.simPick={id:button.dataset.simId,personId:button.dataset.simPersonId,source:button.dataset.simSourceId,date:button.dataset.simDay};
        var target=Array.prototype.find.call(host.querySelectorAll('.sim-shift-column'),function(col){
          return col.dataset.simTarget===state.simPick.id&&col.dataset.simDate===state.simPick.date&&col.dataset.simShift===dest;
        });
        if(target&&target.moveSim)target.moveSim();
        else notice('Créneau de destination introuvable.','error');
      };
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-sim-reset]'),function(b){
      b.onclick=function(){
        if(!window.confirm('Annuler tous les déplacements locaux de cette simulation ?'))return;
        var id=b.dataset.simReset,sim=activeRows(state.data,'simulations').find(function(x){return x.id===id;});
        if(!sim)return;
        if(!state.simDrafts)state.simDrafts={};
        state.simDrafts[id]=(sim.assignments||[]).map(function(a){return Object.assign({},a);});
        try{if(!state.testMode)localStorage.removeItem('bg_sim_draft_'+id);}catch(e){}
        state.simPick=null;if(state.simUndo)state.simUndo[id]=[];render();
      };
    });
  }
  function friendlyDay(date){
    var d=/^\d{4}-\d{2}-\d{2}$/.test(String(date))?new Date(date+'T12:00:00'):null;
    return d&&!isNaN(d.getTime())?new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(d):String(date||'Date non renseignée');
  }
  function friendlyTime(t){var m=String(t||'').match(/^(\d{1,2}):(\d{2})/);return m?Number(m[1])+'h'+(m[2]==='00'?'':m[2]):'';}
  function friendlyShift(sh,count){
    var start=friendlyTime(sh.start),end=friendlyTime(sh.end),name=String(sh.name||'').trim();
    // Ne pas afficher deux horaires contradictoires : l'horaire structuré fait foi.
    var title=start&&end?start+' – '+end:(name||'Créneau sans horaire');
    var suffix=name&&!/\d{1,2}\s*h\s*\d*/i.test(name)&&!/^je\d+$/i.test(name)?' · '+name:'';
    return title+suffix+' · '+count+' bénévole'+(count>1?'s':'');
  }
  function describeCheck(x,i){
    var title=x.message||x.title||x.description||x.type||x.code||'';
    var details=x.detail||x.reason||x.explanation||'';
    if(!title||title==='Contrôle')title='Anomalie n°'+(i+1)+' — '+(x.level==='red'?'à corriger':x.level==='orange'?'à examiner':'à vérifier');
    if(!details){var parts=[];['personId','shiftId','date','type','code'].forEach(function(k){if(x[k]!=null&&x[k]!=='')parts.push(k+': '+x[k]);});details=parts.join(' · ')||'Le moteur n’a pas fourni de détail. Cette alerte ne peut pas être résolue sérieusement sans sa cause.';}
    return listRow(title,details,x.level==='red'?'Bloquant':x.level==='orange'?'À examiner':'Information',x.level);
  }

  function renderMessages(c,d) {
    var can=state.role==='admin'||state.role==='referent', msgs=activeRows(d,'messages');
    c.innerHTML=uxButton('‹ Accueil',state.role==='admin'?'dashboard':'home')+(can?'<article class="card"><h2>Rédiger un message</h2><form id="messageForm" class="form-grid"><input type="hidden" name="id"><label>Titre<input name="title" required></label><label>Priorité<select name="priority"><option>Info</option><option>Normal</option><option>Important</option><option>Urgent</option></select></label><label class="full">Message<textarea name="body" rows="4" required></textarea></label><fieldset class="full message-targets"><legend>Destinataires</legend>'+[['all','Toute l’équipe'],['referents','Référents'],['volunteers','Tous les bénévoles'],['current','Créneaux en cours']].map(function(x){return '<label class="check"><input type="checkbox" name="targetGroup" value="'+x[0]+'">'+x[1]+'</label>';}).join('')+'<details><summary>Choisir des personnes</summary>'+activeRows(d,'people').map(function(p){return '<label class="check"><input type="checkbox" name="targetPerson" value="'+esc(p.id)+'">'+esc([p.firstName,p.lastName].join(' '))+'</label>';}).join('')+'</details></fieldset><p class="full muted">Les alertes importantes ou urgentes destinées à toute l’équipe sont aussi envoyées aux appareils déconnectés qui les ont activées.</p><button class="button primary">Envoyer / enregistrer</button></form></article>':'')+
      msgs.slice().reverse().map(function(m){return card(m.title,'<span class="badge '+priorityClass(m.priority)+'">'+esc(m.priority||'Info')+'</span><p class="message-body">'+esc(m.body)+'</p>'+(can&&!isVehicleMessage(m)&&!m.publicationId?'<button class="button secondary" data-message-edit="'+esc(m.id)+'">Modifier</button>':'')+((d.reads||[]).some(function(r){return r.messageId===m.id&&r.personId===(state.user||{}).id;})?'<span class="badge good">Lu</span>':(state.pendingMessageReads&&state.pendingMessageReads[m.id]?'<span class="badge">'+(state.pendingMessageReads[m.id]==='received'?'Lecture reçue':'Lecture enregistrée · envoi en attente')+'</span>':'<button class="button secondary" data-message-read="'+esc(m.id)+'">J’ai lu</button>')));}).join('');
    wireManagement();wireNav();
  }
  var reliefBoard={}, localTerrain=[], reliefPending=[], reliefCleanup=null, reliefPaused=false, reliefPosts=false;
  // Un rafraîchissement automatique ne doit pas déplacer une fiche sous le doigt.
  var boardContact=null;
  document.addEventListener('pointerdown',function(event){
    if(event.isPrimary&&event.target.closest?.('.rp-people,.rv-board,.rp-head,.rp-feedback'))boardContact=event.pointerId;
  },{capture:true,passive:true});
  ['pointerup','pointercancel'].forEach(function(type){
    document.addEventListener(type,function(event){
      if(boardContact===event.pointerId)boardContact=null;
    },{capture:true,passive:true});
  });
  window.addEventListener('blur',function(){boardContact=null;});
  function reliefView(d){
    var pub=AdminUX.latest(d),snapshot=pub&&pub.snapshot||{},out=Object.assign({},d,{assignments:snapshot.assignments||d.assignments||[],rotations:snapshot.rotations||d.rotations||[],terrain:(d.terrain||[]).slice()});
    if(snapshot.shifts)Object.assign(out,RunnerDuties.ordinary(snapshot));
    // Un signalement local arrête immédiatement la conduite. La reprise doit
    // attendre la confirmation du serveur, même pendant une coupure réseau.
    if(!state.testMode)out.vehicles=(d.vehicles||[]).map(v=>{
      const p=fleetPending[v.id];
      if(!p||!(p.panne||p.closing||p.active!==undefined))return v;
      return {...v,pendingService:true,active:p.active===false?false:v.active,breakdownAlert:!!(p.panne||v.breakdownAlert)};
    });
    RunnerHandover.projectPositions(out,out.terrain.filter(t=>t.awaitingSnapshot));
    for(const r of state.testMode?[]:reliefPending){
      if(r.state!=='pending')continue;
      try{
        const rows=RunnerHandover.prepare(out,{id:r.authorId,role:r.authorRole},r.payload,r.id)
          .map(t=>({...t,pendingState:'pending'}));
        RunnerHandover.projectPositions(out,rows);
        out.terrain.push(...rows);
      }catch(e){/* Une action concurrente reste visible dans les détails de synchronisation. */}
    }
    return out;
  }
  function saveRelief(payload){
    var d=reliefView(viewData()),op=Transport.requestId();payload.expected??=RunnerHandover.expectations(d,payload);
    var rows=RunnerHandover.prepare(d,{id:state.testMode?selfPersonId():(state.user||{}).id,role:state.role},payload,op);
    if(state.testMode){
      const copy=JSON.parse(JSON.stringify(state.data));copy.terrain.push(...rows);
      RunnerOperational.apply(copy,{id:selfPersonId()},payload,op,rows,new Date(appNow()).toISOString());state.data=copy;
      return Promise.resolve({op});
    }
    return Queue.enqueue({action:'runnerRelief',payload:payload,opId:op}).then(refreshPending).then(function(){scheduleSend();return {op};});
  }
  window.addEventListener('runner-relief-sent',function(e){if(state.testMode||!state.user||!e.detail||e.detail.authorId!==state.user.id)return;var rows=e.detail.rows||[];state.data.terrain=(state.data.terrain||[]).filter(function(t){return !rows.some(function(r){return r.id===t.id;});}).concat(rows.map(r=>({...r,awaitingSnapshot:true})));saveLocal();});
  function renderTerrain(c,d){
    if(reliefPosts){renderPostChanges(c,d);var back=document.createElement('button');back.className='button secondary';back.textContent='‹ Relève en direct';back.onclick=function(){reliefPosts=false;render();};c.prepend(back);return;}
    if(!AdminUX.latest(d)){c.innerHTML='<p>Le planning n’est pas encore publié.</p>';return;}
    var currentPair=RunnerHandover.boundary(d,appNow());if(currentPair)state.terrainShift=currentPair.to.id;
    const key=[state.user.id,d.config.epoch,d.config.year,state.testMode,currentPair?.to.id].join('/');
    if(key!==reliefBoard.key)reliefBoard={key,view:'people',query:'',filter:''};
    // Une relève reçue peut attendre son actualisation, sans être à arbitrer.
    const failed=state.testMode?[]:reliefPending.filter(r=>r.state==='blocked'||r.state==='conflict');
    reliefCleanup=ScreenHandover.mount(c,reliefView(d),{board:reliefBoard,sending:!state.testMode&&reliefPending.some(r=>r.state==='pending'),failed:failed.length>0,now:appNow,esc:esc,save:saveRelief,fleet:terrainAction,pause:function(){reliefPaused=true;},resume:function(){reliefPaused=false;},refresh:function(){reliefPaused=false;render();},vehicle:function(id){state.vehicleId=id;state.fleetFromShift=id;go('vehicles');},posts:function(){reliefPosts=true;render();}});
    const title=c.querySelector('.rp-head h2');
    if(title&&currentPair){
      const start=RunnerHandover.period(currentPair.to)[0];
      title.insertAdjacentHTML('beforeend','<small class="br-timer" data-start="'+start+'"></small>');
      tickRelief();
    }
    function actionLabel(r){
      const p=r.payload||{},v=(d.vehicles||[]).find(x=>x.id===p.vehicleId);
      const type=({vehicleWait:'Arrêt du véhicule',changePost:'Changement de poste',arrival:'Arrivée',handover:'Relève',startDuty:'Prise de poste',planReplacement:'Remplacement',absent:'Absence',late:'Retard',depart:'Départ',undo:'Annulation',resetArrival:'Correction d’arrivée'})[p.type]||'Relève';
      const id=p.incomingId||p.personId;
      return [v&&(v.letter||v.plate),type,id&&personLabel(id),new Date(r.at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · ');
    }
    if(failed.length){var box=document.createElement('article');box.className='card';box.innerHTML='<h2>Relèves à arbitrer</h2><p>Ces actions ne sont pas appliquées au serveur. Synchronise puis compare avant de les annuler et de saisir la bonne relève.</p>'+failed.map(function(r){return '<p>'+esc(actionLabel(r))+'</p><p>'+esc(r.error||r.state)+'</p><button class="button secondary" data-discard-relief="'+esc(r.id)+'">Annuler cette action non envoyée</button>';}).join('');c.appendChild(box);box.querySelectorAll('[data-discard-relief]').forEach(function(b){b.onclick=function(){if(confirm('Annuler uniquement cette action locale rejetée ? Les données serveur restent inchangées.'))Queue.remove(b.dataset.discardRelief).then(refreshPending).then(render);};});}
  }
  function renderPostChanges(c,d){
    if(!AdminUX.latest(d)){c.innerHTML='<p>Le planning n’est pas encore publié.</p>';return;}
    var shifts=activeRows(d,'shifts').sort(function(a,b){return period(a)[0]-period(b)[0];}), now=appNow();
    var selected=shifts.find(function(s){return s.id===state.terrainShift;})||shifts.find(function(s){return period(s)[1]>now;})||shifts[shifts.length-1];
    if(!selected){c.innerHTML='<p>Aucun créneau disponible.</p>';return;}
    var sid=selected.id;state.terrainShift=sid;
    localTerrain=localTerrain.filter(function(t){return !activeRows(d,'terrain').some(function(x){return x.id===t.id;});});
    var history=RunnerTerrain.merge(activeRows(d,'terrain'),localTerrain).filter(function(t){return t.shiftId===sid;});
    var members=activeRows(d,'assignments').filter(function(a){return a.shiftId===sid;}).map(function(a){var p=(d.people||[]).find(function(p){return p.id===a.personId;});if(!p)return null;var changes=history.filter(function(t){return t.personId===p.id;}),change=changes[changes.length-1],rotations=activeRows(d,'rotations').filter(function(r){return r.personId===p.id&&r.shiftId===sid;}),rotation=rotations.find(function(r){return period(Object.assign({date:selected.date},r))[1]>now;})||rotations[0];return {p:p,role:change?change.role:rotation?rotation.role:'À affecter',change:change};}).filter(Boolean);
    c.innerHTML=card('Changement de poste','<label>Créneau<select id="terrainShift">'+options(shifts,sid,s=>friendlyDay(s.date)+' · '+s.start+'–'+s.end)+'</select></label><label>Bénévole<select id="movePerson">'+members.map(m=>'<option value="'+esc(m.p.id)+'">'+esc(personLabel(m.p.id)+' · '+m.role)+'</option>').join('')+'</select></label><label>Nouveau poste<select id="movePost"><option>Conducteur</option><option>Chargeur</option></select></label><label>Motif (facultatif)<input id="shiftChangeNote" maxlength="1000"></label><button class="button primary" id="moveConfirm">Enregistrer le changement</button>')+'<details class="card"><summary>Historique du shift</summary>'+history.slice().reverse().map(t=>listRow(personLabel(t.personId),t.role+' · '+(t.note||''),RunnerTerrain.label(t,state.pendingTerrainAcks))).join('')+'</details>';
    var moving=false;
    function move(id,role){if(moving||!id||!['Conducteur','Chargeur'].includes(role))return;var m=members.find(function(x){return x.p.id===id;});if(!m||m.role===role){notice('Choisis un poste différent.','info');return;}if(role==='Chargeur'&&(m.p.driverOnly||m.p.noLoader)){notice('Conducteur uniquement : passage Chargeur interdit.','error');return;}var note=$('#shiftChangeNote');var row={id:Transport.requestId(),personId:id,shiftId:sid,role:role,note:note.value.trim(),status:'Modification',acknowledged:false,at:new Date(appNow()).toISOString()};moving=true;terrainSave('terrain',row).then(function(){render();}).catch(function(e){notice(e.message,'error');}).finally(function(){moving=false;});}
    $('#moveConfirm').onclick=()=>move($('#movePerson').value,$('#movePost').value);
    $('#terrainShift').onchange=function(){state.terrainShift=this.value;render();};
  }
  function renderTerrainNotices(d){
    if(!['home','myshifts','terrain'].includes(state.page)||!['benevole','referent','admin'].includes(state.role))return;
    var can=state.role!=='benevole',rows=RunnerTerrain.merge(activeRows(d,'terrain'),localTerrain).filter(function(t){return can?state.page==='terrain'&&(t.shiftId===state.terrainShift||t.targetShiftId===state.terrainShift&&t.fromRole):t.personId===selfPersonId()&&!t.kind&&!t.reviewPublication;});
    if(!rows.length)return;
    var host=document.createElement('article');host.className='card';host.id='terrainNotices';
    host.innerHTML='<h2>'+ (can?'Prise de connaissance des changements':'Mes changements de poste')+'</h2><p class="muted">Ces changements terrain s’ajoutent au planning publié. La confirmation indique que l’information a été reçue.</p>'+rows.slice().reverse().map(function(t){
      var sh=(d.shifts||[]).find(function(x){return x.id===t.shiftId;}),current=RunnerTerrain.latest(rows,t.personId,t.shiftId),superseded=current&&current.id!==t.id;
      var pending=(state.pendingTerrainAcks||{})[t.id];
      const position=(id,role)=>id?'Véhicule '+((d.vehicles||[]).find(v=>v.id===id)?.letter||id):role==='Disponible'?'Sans véhicule':role;
      const label=t.kind==='standby'?t.note:t.fromRole?[t.cause,position(t.fromVehicleId,t.fromRole)+' → '+position(t.vehicleId,t.role),t.note].filter(Boolean).join(' · '):t.role+' · '+(t.presence?t.presence+' · ':'')+(t.note||'');
      return '<div class="terrain-notice-row"><strong>'+esc(can?(t.kind==='standby'?position(t.vehicleId):personLabel(t.personId)):sh?friendlyDay(sh.date)+' · '+sh.start+'–'+sh.end:t.shiftId)+'</strong><p>'+esc(label)+'</p><span class="badge">'+esc(t.kind?'Journal de relève':t.reviewPublication?'Suivi dans le planning':RunnerTerrain.label(t,state.pendingTerrainAcks))+'</span>'+(superseded?'<small>Remplacé par un changement plus récent</small>':!t.kind&&!t.reviewPublication&&!t.acknowledged&&!t.pendingState&&!pending?'<button type="button" class="button secondary" data-terrain-ack="'+esc(t.id)+'">'+(can?'Informé directement':'J’ai lu')+'</button>':'')+'</div>';
    }).join('');
    if(can){const history=document.createElement('details');history.innerHTML='<summary>Historique des changements ('+rows.length+')</summary>';while(host.firstChild)history.appendChild(host.firstChild);host.appendChild(history);}
    $('#pageContent').appendChild(host);
    host.querySelectorAll('[data-terrain-ack]').forEach(function(b){b.onclick=function(){if(can&&!window.confirm('Confirmer que cette personne a été informée directement de ce changement ?'))return;submitTask(b,function(){return terrainAction('ack',{id:b.dataset.terrainAck}).then(function(){render();});});};});
  }
  function receptionDetails(r) {
    var labels={plate:'Immatriculation',make:'Marque',model:'Modèle',color:'Couleur',type:'Type',driverName:'Conducteur',operatorName:'Opérateur',mileage:'Kilométrage',fuel:'Carburant',notes:'Observations'};
    function media(url,label){return url && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(url)?'<figure><img class="reception-evidence" src="'+esc(url)+'" alt="'+esc(label)+'"><figcaption>'+esc(label)+'</figcaption></figure>':'';}
    return Object.keys(labels).map(function(k){return listRow(labels[k],r[k]===undefined?'Non renseigné':String(r[k]),'');}).join('')+
      media(r.odometerPhoto,'Photo du compteur')+media(r.fuelPhoto,'Photo de la jauge')+
      (r.damages||[]).map(function(x){return listRow(x.zone||'Dommage',(x.type||'')+' · '+(x.description||''),x.status||'')+media(x.photo,'Photo du dommage');}).join('')+
      [r.signature1,r.signature2].filter(Boolean).map(function(x){return listRow('Signé par',x.name||'',x.at||'');}).join('');
  }
  function vehicleSettings(d){
    var cfg=d.config||{}, driver=Math.round((Number(cfg.quotaMin==null?40:cfg.quotaMin)+Number(cfg.quotaMax==null?60:cfg.quotaMax))/2);
    return card('Paramètres véhicules','<div class="form-grid"><label>Nombre de véhicules prévus<input id="vehiclePlanned" type="number" min="0" value="'+esc(cfg.vehiclesPlanned||0)+'"></label><div class="full"><label for="vehicleBalance">Répartition conduite / chargement</label><div style="display:flex;justify-content:space-between;gap:12px"><b>Conducteur <output id="vehicleDriverLabel">'+driver+'</output> %</b><b>Chargeur <output id="vehicleLoaderLabel">'+(100-driver)+'</output> %</b></div><input style="width:100%" id="vehicleBalance" type="range" min="0" max="100" step="5" value="'+driver+'" aria-label="Répartition conducteur chargeur"><small>Part cible des rotations en conduite. Vers la droite : plus de conduite ; vers la gauche : plus de chargement.</small></div><label class="check"><input id="vehicleReserve" type="checkbox" '+(cfg.reserveA===false?'':'checked')+'>Réserver le véhicule A aux référents</label><button type="button" class="button primary" id="saveVehicleSettings">Enregistrer les paramètres</button></div>');
  }
  function wireVehicleSettings(){
    var slider=$('#vehicleBalance');if(slider)slider.oninput=function(){var v=Number(slider.value);$('#vehicleDriverLabel').textContent=v;$('#vehicleLoaderLabel').textContent=100-v;};
    var btn=$('#saveVehicleSettings');if(btn)btn.onclick=function(){
      var n=Number($('#vehiclePlanned').value),driver=Number($('#vehicleBalance').value);
      if(!Number.isInteger(n)||n<0){notice('Indique un nombre de véhicules valide.','error');return;}
      // Le serveur conserve les deux champs historiques : ils reçoivent la même valeur cible.
      submitTask(btn,function(){return onlineAction('config',{vehicules_prevus:n,quota_min:driver,quota_max:driver,reserve_a:$('#vehicleReserve').checked}).then(function(){notice('Paramètres enregistrés.','success');});});
    };
  }
  var fleetPending={};
  function renderFleet(c,d){
    const manager=['referent','admin'].includes(state.role),focus=state.role==='referent'&&state.fleetFromShift;
    const vehicles=(d.vehicles||[]).filter(v=>!v.deleted);
    if(focus)vehicles.sort((a,b)=>Number(b.id===focus)-Number(a.id===focus));
    const back=focus?'<button class="button secondary" data-page="terrain">Retour aux relèves</button>':'';
    const pendingFor=v=>state.testMode?{}:fleetPending[v.id]||{};
    const fuelFor=v=>(d.incidents||[]).find(i=>i.vehicleId===v.id&&!i.deleted&&i.type==='Plein à faire'&&i.status!=='Clos');
    const damagesFor=v=>(d.incidents||[]).filter(i=>i.vehicleId===v.id&&!i.deleted&&i.type==='Casse'&&i.status!=='Clos');
    const letter=v=>v.letter||(/^[A-Z]$/.test(String(v.id))?v.id:'—');
    const label=v=>'Véhicule '+(letter(v)==='—'?v.plate:letter(v));
    function fleetCard(v){
      const p=pendingFor(v),queued=!!Object.keys(p).length;
      const fuel=!!(p.fuel||v.fuelAlert||fuelFor(v)),faults=RunnerHandover.breakdowns(d,v);
      const broken=!!(p.panne||v.breakdownAlert||faults.length);
      const damages=damagesFor(v),damage=!!(damages.length||v.damageAlert||p.damage);
      const off=v.active===false||p.active===false;
      const status=v.sourceReturned?'Restitué':broken?'En panne':off?'Hors service':'En service';
      const disabled=off||broken||v.sourceReturned;
      const meta=[v.model,v.gearbox||v.transmission,v.letter==='A'?'Référents':''].filter(Boolean).join(' · ');
      const chips=[];
      if(broken&&off)chips.push('Hors service');
      if(fuel)chips.push('Plein demandé');
      if(damage)chips.push(damages.length>1?damages.length+' casses signalées':'Casse signalée');
      if(queued)chips.push(p.received?'Reçu · actualisation en attente':'Envoi en attente');
      function action(key,icon,text,style='',locked=false){
        return '<button type="button" class="car-action '+style+'" data-fleet="'+key+'" data-id="'+esc(v.id)+'" aria-label="'+esc(text+' · '+label(v))+'"'+(queued||locked?' disabled':'')+'>'+vehicleIcon(icon)+'<span>'+esc(text)+'</span></button>';
      }
      let buttons='';
      if(!v.sourceReturned){
        buttons+=fuel?action('fuelDone','fuel',manager&&fuelFor(v)?'Plein fait':'Plein signalé','car-fuel',!manager||!fuelFor(v)):action('fuel','fuel','Essence');
        buttons+=broken?action('repair','repair',manager&&faults.length?'Réparer':'En panne','car-repair',!manager||!faults.length):action('breakdown','repair','Panne');
        buttons+=damage&&manager&&damages.length?action('damageDone','damage','Gérer la casse','car-repair'):action('damage','damage',damage?'Autre casse':'Casse');
        if(manager)buttons+=off?action('availability','start',broken?'Hors service':'Réactiver','car-enable',broken):action('availability','stop','Mettre HS');
      }
      return '<article class="card fleet-card'+(focus===v.id?' fleet-selected':'')+'"><div class="fleet-heading">'+
        '<span class="vehicle-letter">'+esc(letter(v))+'</span><div class="car-name"><b>'+esc(v.plate||'Sans immatriculation')+'</b>'+
        (meta?'<small>'+esc(meta)+'</small>':'')+'</div><span class="car-status '+(disabled?'car-stop':'')+'">'+esc(status)+'</span></div>'+
        (chips.length?'<div class="car-flags">'+esc(chips.join(' · '))+'</div>':'')+
        (buttons?'<div class="fleet-actions">'+buttons+'</div>':'')+'</article>';
    }
    c.innerHTML=back+'<div class="fleet-list">'+vehicles.map(fleetCard).join('')+'</div>';
    if(!vehicles.length)c.insertAdjacentHTML('beforeend','<p>Aucun véhicule reçu.</p>');
    wireNav();
    function confirmFleet(v,key){
      if(!v||v.sourceReturned||Object.keys(pendingFor(v)).length)return;
      const fuel=fuelFor(v),faults=RunnerHandover.breakdowns(d,v),off=v.active===false;
      const title=label(v)+' · '+(v.plate||'');
      const detail='<label>Précision (facultatif)<textarea id="fleetDescription" rows="2" maxlength="1000"></textarea></label>';
      let message,confirmLabel,operation;
      const closePayload=i=>['closeIncident',{id:i.id,vehicleId:v.id,incidentType:i.type}];
      if(key==='fuel'&&!fuel&&!v.fuelAlert){
        message='<p>Demander le plein aux référents ? Le véhicule garde son état actuel.</p>';
        confirmLabel='Demander le plein';
        operation=()=>['incident',{vehicleId:v.id,type:'Plein à faire'}];
      }else if(key==='fuelDone'&&manager&&fuel){
        message='<p>Le plein a été fait ? La demande sera clôturée.</p>';
        confirmLabel='Confirmer le plein';
        operation=()=>closePayload(fuel);
      }else if(key==='breakdown'){
        message='<p>Le véhicule sera à l’arrêt. Les conducteurs présents apparaîtront parmi les bénévoles sans véhicule.</p>'+detail;
        confirmLabel='Signaler la panne';
        operation=()=>['incident',{vehicleId:v.id,type:'Panne',description:$('#fleetDescription').value.trim()}];
      }else if(key==='repair'&&manager&&faults.length){
        message=faults.length===1?'<p><b>'+esc(faults[0].description||'Panne signalée')+'</b></p>':
          '<label>Panne résolue<select id="repairChoice">'+faults.map((i,j)=>'<option value="'+j+'">'+esc(i.description||'Panne signalée')+'</option>').join('')+'</select></label>';
        message+='<p>'+(faults.length>1?'La navette restera à l’arrêt tant qu’une panne est ouverte.':off?'La navette restera hors service jusqu’à sa réactivation.':'Confirme que la navette peut rouler. Les conducteurs encore présents et affectés retrouveront leur véhicule.')+'</p>'+
          '<button class="button secondary" id="anotherFault">Signaler une autre panne</button>';
        confirmLabel='Confirmer la réparation';
        operation=()=>closePayload(faults[Number($('#repairChoice')?.value||0)]);
      }else if(key==='damage'){
        message='<p>Signale un dégât matériel. Le véhicule garde son état actuel. S’il ne peut plus rouler, signale aussi une panne.</p>'+detail;
        confirmLabel='Signaler la casse';
        operation=()=>['incident',{vehicleId:v.id,type:'Casse',description:$('#fleetDescription').value.trim()}];
      }else if(key==='damageDone'&&manager&&damagesFor(v).length){
        const reports=damagesFor(v);
        const info=i=>[i.description||'Casse signalée',i.personId&&personLabel(i.personId),i.at&&new Date(i.at).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})].filter(Boolean).join(' · ');
        message=(reports.length===1?'<p>'+esc(info(reports[0]))+'</p>':'<label>Signalement à clôturer<select id="damageChoice">'+reports.map((i,n)=>'<option value="'+n+'">'+esc(info(i))+'</option>').join('')+'</select></label>')+
          '<p>La clôture ne change ni la panne ni la mise hors service.</p><button class="button secondary" id="anotherDamage">Signaler une autre casse</button>';
        confirmLabel='Clôturer la casse';
        operation=()=>closePayload(reports[Number($('#damageChoice')?.value||0)]);
      }else if(key==='availability'&&manager){
        if(off&&(faults.length||v.breakdownAlert))return;
        if(off&&RunnerHandover.reservedA(v,appNow())){notice('Le véhicule A est réservé de 19 h à 22 h.','info');return;}
        message='<p>'+(off?'Remettre cette navette en service ?':'La navette sera retirée du service jusqu’à sa réactivation, même si une panne est réparée.')+'</p>';
        confirmLabel=off?'Remettre en service':'Mettre hors service';
        operation=()=>['vehicleAvailability',{vehicleId:v.id,active:off,baseVersion:v.version||0}];
      }else return;
      adminModal(title,message,confirmLabel,(close,btn)=>{
        if(Object.keys(pendingFor(v)).length){close();return;}
        const [action,payload]=operation();
        submitTask(btn,()=>terrainAction(action,payload).then(()=>{close();render();}));
      });
      const extra=$('#anotherDamage');
      if(extra)extra.onclick=()=>confirmFleet(v,'damage');
      const more=$('#anotherFault');
      if(more)more.onclick=()=>confirmFleet(v,'breakdown');
    }
    c.querySelectorAll('[data-fleet]').forEach(b=>b.onclick=()=>confirmFleet(vehicles.find(v=>v.id===b.dataset.id),b.dataset.fleet));
  }
  function renderVehicles(c,d) {
    if(['referent','benevole'].includes(state.role)){renderFleet(c,d);return;}
    if(state.role==='admin'){renderVehicleNeeds(c,d);return;}

    var rows=activeRows(d,'vehicles'), v=(d.vehicles||[]).find(function(x){return x.id===state.vehicleId&&!x.deleted;});
    if(!v) {c.innerHTML=(state.role==='admin'?vehicleSettings(d):'')+(state.role==='vehicles'?'<a class="button primary" href="./reception.html">Réception / retour véhicule</a>':'')+(d.vehicles||[]).filter(function(x){return !x.deleted;}).map(function(x){return '<button class="card person-row" data-vehicle="'+esc(x.id)+'"><span class="person-main"><b>'+esc(x.plate||'Véhicule')+'</b><small>'+esc([x.make,x.model].filter(Boolean).join(' '))+'</small></span><span class="badge">'+(x.active===false?'HS':'En service')+'</span></button>';}).join('');if(!c.innerHTML)c.innerHTML=empty('Aucun véhicule','Les véhicules reçus apparaîtront ici.');wireManagement();wireVehicleSettings();return;}
    var manager=state.role==='admin'||state.role==='referent';
    c.innerHTML=(state.role==='admin'?vehicleSettings(d):'')+'<button class="button secondary" id="vehiclesBack">‹ Tous les véhicules</button>'+card(v.plate,[['Marque',v.make],['Modèle',v.model],['Type',v.type],['Couleur',v.color],['État',v.active===false?'Hors service':'En service'],['Essence',v.fuelAlert?'Plein à faire':'Aucune alerte']].map(function(x){return listRow(x[0],x[1]||'Non renseigné','');}).join(''))+
      card('Pannes, casse et essence',(d.incidents||[]).filter(function(i){return i.vehicleId===v.id&&!i.deleted;}).map(function(i){return listRow(i.type,i.description||'',i.status)+(manager&&i.status!=='Clos'?'<button class="button secondary" data-incident-close="'+esc(i.id)+'">'+(i.type==='Plein à faire'?'Plein effectué':'Clore l’incident')+'</button>':'');}).join('')||'<p>Aucun signalement.</p>')+
      (manager?'<form id="incidentForm" class="form-grid"><input type="hidden" name="vehicleId" value="'+esc(v.id)+'"><label>Signalement<select name="type"><option>Panne</option><option>Casse</option><option>Plein à faire</option><option>Autre</option></select></label><label>Description<textarea name="description"></textarea></label><button class="button primary">Enregistrer le signalement</button></form>':'')+
      card('Réceptions et retours — consultation',(d.receptions||[]).filter(function(r){return r.vehicleId===v.id||String(r.plate).replace(/[^A-Z0-9]/gi,'').toUpperCase()===String(v.plate).replace(/[^A-Z0-9]/gi,'').toUpperCase();}).map(function(r){return '<details><summary>'+esc((r.direction||'Réception')+' · '+(r.status||'')+' · '+(r.createdAt||r.at||''))+'</summary>'+receptionDetails(r)+(r.pdfUrl&&/^https:\/\//.test(r.pdfUrl)?'<a class="button secondary" target="_blank" rel="noopener" href="'+esc(r.pdfUrl)+'">Voir le constat PDF</a>':'')+'</details>';}).join('')||'<p>Aucun constat disponible.</p>');wireManagement();wireVehicleSettings();
  }
  function submittedForm(d,id){
    return (d.forms||[]).find(f=>currentForm(f,d,id) && (f.submittedAt || ['reçu','recu','validé','valide'].includes(String(f.status||'').trim().toLowerCase())));
  }
  function formNote(f){
    return [...new Set([f.note||f.notes,f.partnerNote].map(value=>String(value||'').trim()).filter(Boolean))].join('\n\n');
  }
  function renderSubmittedForm(c,d,p,reply){
    const labels=formQuestionLabels();
    const slots=new Map([...(d.shifts||[]),...(d.config.formSlots||[])].map(s=>[s.id,s]));
    const shiftLabel=id=>{if(id==='ANY')return 'Pas de préférence de créneau';const sh=slots.get(id);return sh?[sh.start,sh.end].filter(Boolean).join(' – ')||sh.name||id:id;};
    const choices=(reply.choices||[]).filter(ch=>!before71(ch)||p.wednesday).map(ch=>vehicleDay71(ch)?'<section><h3>'+esc(friendlyDay(ch.date))+'</h3><p>'+vehicleDay71(ch)+' · Disponible</p></section>':'<section><h3>'+esc(friendlyDay(ch.date))+'</h3><p>'+esc(labels.first)+' · '+esc(shiftLabel(ch.first)||'Non renseigné')+'</p>'+
      (ch.work?'<p>'+esc(labels.work)+'</p>':ch.second?'<p>'+esc(labels.second)+' · '+esc(shiftLabel(ch.second))+'</p>':'')+
      (ch.brunchAvailable===true?'<p><strong>Brunch</strong> · Disponible en plus du créneau.</p>':'')+'</section>').join('');
    const concerts=(reply.concerts||[]).map(id=>(d.concerts||[]).find(x=>x.id===id)?.artist||id);
    const partners=(reply.partners||[]).map(id=>{const person=(d.people||[]).find(x=>x.id===id);return person?[person.firstName,person.lastName].filter(Boolean).join(' '):id;});
    const note=formNote(reply);
    const title=state.role==='admin'?personLabel(p.id):labels.title;
    c.innerHTML=card(title,(state.role==='admin'?'':'<p>Tu as transmis ton formulaire. Tu peux consulter tes réponses ici.</p>')+choices+
      (concerts.length?'<h3>'+esc(labels.concerts)+'</h3><p>'+esc(concerts.join(', '))+'</p>':'')+
      (partners.length?'<h3>'+esc(labels.partners)+'</h3><p>'+esc(partners.join(', '))+'</p>':'')+
      (note?'<h3>'+esc(labels.note)+'</h3><p class="form-response-note">'+esc(note)+'</p>':''));
  }
function vehicleDay71(s){
  const day=String(s?.day||'').trim().toLowerCase();
  const n=new Date(String(s?.date||'').slice(0,10)+'T12:00Z').getUTCDay();
  return day==='mardi'||n===2?'Réception des véhicules':day==='lundi'||n===1?'Restitution des véhicules':'';
}
function last73(slots){
  const closing=new Set(),days=new Map();
  for(const s of slots){
    if(s.brunch||vehicleDay71(s))continue;
    if(!days.has(s.date))days.set(s.date,[]);
    days.get(s.date).push(s);
  }
  const time=s=>s.start?(s.start<'06:00'?'1':'0')+s.start:String(s.order||'');
  for(const rows of days.values())if(rows.length>1){
    rows.sort((a,b)=>time(a).localeCompare(time(b)));
    closing.add(rows[rows.length-1].id);
  }
  return closing;
}
function coverage73(slots,p,choices){
  const last=last73(slots);
  if(p.forbidC3){
    if(choices.some(c=>last.has(c.first)||last.has(c.second)))throw Error('Dernier créneau interdit.');
  }else if(slots.some(s=>!before71(s)&&last.has(s.id))&&!slots.some(s=>!before71(s)&&last.has(s.id)&&choices.some(c=>c.date===s.date&&(c.first==='ANY'||c.first===s.id||c.second===s.id))))throw Error('Du jeudi au dimanche, propose au moins un dernier créneau ou une journée sans préférence.');
}
function before71(s){
  return String(s?.day||'').trim().toLowerCase()==='mercredi'||new Date(String(s?.date||'').slice(0,10)+'T12:00Z').getUTCDay()===3;
}
  function fillChoices(d,p){
    return activeRows({...d,shifts:d.config.formSlots||d.shifts},'shifts').filter(s=>!s.brunch&&(!before71(s)||p.wednesday===true));
  }
  function checkChoices(d,p,choices){
    const slots=fillChoices(d,p),dates=new Set(slots.map(s=>s.date));
    if(!dates.size||!Array.isArray(choices)||new Set(choices.map(c=>c?.date)).size!==choices.length||choices.some(c=>!dates.has(c?.date)))throw Error('Vérifie les journées sélectionnées.');
    coverage73(slots,p,choices);
    for(const date of dates){
      const ch=choices.find(c=>c.date===date);
      if(vehicleDay71(slots.find(s=>s.date===date))&&!ch)continue;
      const valid=id=>slots.some(s=>s.id===id&&s.date===date);
      if(ch?.first==='ANY'&&!vehicleDay71({date})&&!ch.second&&!ch.work)continue;
      if(!ch||!valid(ch.first))throw Error('Choisis un premier créneau pour le '+friendlyDay(date)+'.');
      if(vehicleDay71(slots.find(s=>s.date===date))){
        if(ch.second||ch.work||ch.brunchAvailable)throw Error('Disponibilité véhicule incorrecte.');
        continue;
      }
      if(ch.work===true?ch.confirmWork!==true||!!ch.second:!valid(ch.second)||ch.second===ch.first)
        throw Error('Choisis deux créneaux différents pour le '+friendlyDay(date)+' ou coche la case si tu as un impératif.');
    }
  }
  function runnerWizard(f,d,p,slots,preview){
    const find=q=>f.querySelector(q),all=q=>[...f.querySelectorAll(q)];
    const days=all('[data-choice-date]'),submit=find('[type=submit]');
    const extras=all('fieldset:not([data-choice-date])');
    const pages=[
      ['Concerts',[extras[0]]],
      ['Réception et restitution',days.filter(x=>vehicleDay71({date:x.dataset.choiceDate}))],
      ['Mercredi · Before',days.filter(x=>before71({date:x.dataset.choiceDate}))],
      ['Du jeudi au dimanche',days.filter(x=>!before71({date:x.dataset.choiceDate})&&!vehicleDay71({date:x.dataset.choiceDate}))],
      ['Binômes',[extras[1]]],['Remarques',[find('[data-final-note]')]]
    ].filter(x=>x[1].length);
    const help=find('.choice-help');
    if(help)help.textContent='Choisis deux créneaux par jour sauf impératif, ou « Pas de préférence de créneau » pour compléter les effectifs selon les besoins.'+(p.forbidC3?'':' Du jeudi au dimanche, propose au moins une fermeture ou une journée sans préférence. Le mercredi ne compte pas.');
    const dialog=document.createElement('dialog');
    if(!preview){
      dialog.id='runnerSurvey';
      dialog.style.cssText='width:min(94vw,600px);max-width:96vw;max-height:90dvh;overflow:auto;overscroll-behavior:contain;border:0;border-radius:20px;padding:18px;background:#fff;color:#12243a;box-shadow:0 12px 80px #06192d66';
      f.before(dialog);dialog.append(f);
      const resume=document.createElement('button');resume.className='button primary';resume.type='button';resume.textContent='Reprendre le formulaire';
      dialog.before(resume);resume.onclick=()=>dialog.showModal();
    }
    const head=document.createElement('div');head.className='full';
    head.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between"><strong data-step></strong>'+(preview?'':'<button type="button" class="button secondary" data-close>Fermer</button>')+'</div><progress style="width:100%;accent-color:#008568"></progress><h3 tabindex="-1" style="margin:8px 0"></h3>';
    find('h2').after(head);
    if(!preview)find('[data-close]').onclick=()=>dialog.close();
    const nav=document.createElement('div');nav.className='full';
    nav.innerHTML='<div data-summary aria-live="polite"></div><p role="alert" data-problem style="color:#982a13"></p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="button secondary" type="button" data-prev>‹ Précédent</button><button class="button primary" type="button" data-next>Suivant ›</button></div>';
    f.append(nav);nav.lastElementChild.append(submit);
    const members=p.mandatoryGroupId?activeRows(d,'people').filter(q=>q.id!==p.id&&q.mandatoryGroupId===p.mandatoryGroupId&&q.role!=='referent'&&!['Absent','Désisté','Inactif'].includes(q.status)):[];
    function group(sh){
      if(!members.length)return d.config.groupChecks71?.[sh.id];
      let pending=false;
      for(const q of members){
        if(before71(sh)&&!q.wednesday)continue;
        const reply=submittedForm(d,q.id);
        if(!reply){pending=true;continue;}
        const ch=reply.choices?.find(c=>c.date===sh.date);
        if(ch?.first&&ch.first!=='ANY'&&![ch.first,ch.second].includes(sh.id))return 'conflict';
      }
      return pending?'pending':'ok';
    }
    const ranges=new Map();
    function interval(x){if(!ranges.has(x))ranges.set(x,period(x));return ranges.get(x);}
    days.forEach(x=>x.insertAdjacentHTML('beforeend','<div data-check aria-live="polite"></div>'));
    function warnings(){
      const ids=all('[name=favoriteConcert]:checked').map(x=>x.value);
      const concerts=activeRows(d,'concerts').filter(c=>ids.includes(c.id));
      const total=[];
      for(const box of days){
        const messages=[];
        for(const input of box.querySelectorAll('select,input[name^=vehicle]:checked')){
          if(input.disabled||!input.value)continue;
          const sh=slots.find(s=>s.id===input.value);if(!sh)continue;
          const [a,b]=interval(sh),status=group(sh);
          const prefix=(input.name.startsWith('first')?'Choix 1':input.name.startsWith('second')?'Choix 2':'Véhicules')+' · '+sh.start+'–'+sh.end+' — ';
          for(const c of concerts){
            const [u,v]=interval(c);
            if(a<v&&u<b)messages.push(prefix+'Conflit avec '+c.artist+' ('+c.start+'–'+c.end+').');
            else if((!Number.isFinite(u)||!Number.isFinite(a))&&c.date===sh.date)messages.push(prefix+'Horaires à vérifier pour '+c.artist+'.');
          }
          if(status==='conflict')messages.push(prefix+'Ton binôme a choisi un autre créneau.');
        }
        const target=box.querySelector('[data-check]');
        target.innerHTML=messages.map(m=>'<p style="background:#fff1cf;color:#733609;padding:10px;border-radius:10px">⚠ '+esc(m)+'</p>').join('');
        for(const m of messages)total.push(friendlyDay(box.dataset.choiceDate)+' · '+m);
      }
      find('[data-summary]').innerHTML=total.length?'<strong>Points à vérifier avant l’envoi</strong><ul>'+total.map(m=>'<li>'+esc(m)+'</li>').join('')+'</ul><p>Tu peux revenir sur tes choix ou envoyer ta réponse.</p>':'';
    }
    let i=0;
    function page(n){
      i=n;const [title,fields]=pages[i],last=i===pages.length-1;
      for(const [,nodes] of pages)for(const x of nodes)x.style.display=fields.includes(x)?'':'none';
      if(help)help.style.display=fields.some(x=>x.dataset.choiceDate&&!vehicleDay71({date:x.dataset.choiceDate}))?'':'none';
      find('[data-step]').textContent='Étape '+(i+1)+' sur '+pages.length;
      find('progress').max=pages.length;find('progress').value=i+1;
      find('h3').textContent=title;
      find('[data-prev]').style.display=i?'':'none';find('[data-next]').style.display=last?'none':'';
      submit.style.display=last?'':'none';find('[data-summary]').style.display=last?'':'none';
      find('[data-problem]').textContent='';warnings();
      if(preview)head.scrollIntoView({block:'nearest'});else dialog.scrollTop=0;
      find('h3').focus({preventScroll:true});
    }
    function advance(){
      for(const node of pages[i][1])for(const field of node.querySelectorAll('select,input'))if(!field.reportValidity())return;
      if(pages[i][0]==='Du jeudi au dimanche'){
        try{coverage73(slots,p,days.map((box,k)=>({date:box.dataset.choiceDate,first:f.elements['first'+k]?.value,second:f.elements['second'+k]?.value})));}
        catch(error){find('[data-problem]').textContent=error.message;return;}
      }
      if(i<pages.length-1)page(i+1);
    }
    find('[data-prev]').onclick=()=>page(i-1);find('[data-next]').onclick=advance;
    f.addEventListener('change',()=>{find('[data-problem]').textContent='';warnings();});
    f.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();advance();}});
    f.addEventListener('submit',e=>{if(i!==pages.length-1){e.preventDefault();e.stopImmediatePropagation();advance();}},true);
    if(!preview)dialog.showModal();page(0);
  }
  function fillQuestions(host,d,p,old,labels,preview){
    const slots=fillChoices(d,p);
    const dates=[...new Set(slots.map(s=>s.date))].sort();
    const rows=dates.map((date,i)=>{
      const choice=(old.choices||[]).find(c=>c.date===date)||{},items=slots.filter(s=>s.date===date).sort((a,b)=>period(a)[0]-period(b)[0]);
      const task=vehicleDay71(items[0]);
      if(task)return '<fieldset class="full" data-choice-date="'+esc(date)+'"><legend>'+esc(friendlyDay(date))+' · '+task+'</legend><label class="check"><input type="checkbox" name="vehicle'+i+'" value="'+esc(items[0].id)+'"'+(items.some(s=>s.id===choice.first)?' checked':'')+'><span>Je suis disponible · '+esc([items[0].start,items[0].end].filter(Boolean).join(' – '))+' (facultatif)</span></label></fieldset>';
      const closing=last73(items);
      if(p.forbidC3&&closing.size)items.pop();
      const slotLabel=s=>[s.name,s.start+'–'+s.end,closing.has(s.id)?'Dernier créneau':''].filter(Boolean).join(' · ');
      return '<fieldset class="full" data-choice-date="'+esc(date)+'"><legend>'+esc(friendlyDay(date).replace(' 1 ',' 1er '))+'</legend>'+
        '<label>'+esc(labels.first)+'<select required name="first'+i+'"><option value="">Choisir</option>'+options(items,choice.first,slotLabel)+'<option value="ANY"'+(choice.first==='ANY'?' selected':'')+'>Pas de préférence de créneau</option></select></label>'+
        '<label>'+esc(labels.second)+'<select required name="second'+i+'"><option value="">Choisir</option>'+options(items,choice.second,slotLabel)+'</select></label>'+
        '<label class="check"><input type="checkbox" name="work'+i+'"'+(choice.work?' checked':'')+'><span>'+esc(labels.work)+'</span></label>'+
        '<label class="check brunch-option"><input type="checkbox" name="brunchAvailable'+i+'"'+(choice.brunchAvailable===true?' checked':'')+'><span>'+esc(labels.brunch)+'</span></label></fieldset>';
    }).join('');
    const concerts=activeRows(d,'concerts').map(x=>'<label class="check"><input type="checkbox" name="favoriteConcert" value="'+esc(x.id)+'"'+((old.concerts||[]).includes(x.id)?' checked':'')+'><span>'+esc([x.artist,x.date,x.start].filter(Boolean).join(' · '))+'</span></label>').join('');
    const contacts=activeRows(d,'people').filter(q=>q.id!==p.id&&q.role!=='referent'&&q.canBePartner!==false&&!['Absent','Désisté','Inactif'].includes(q.status)).map(q=>'<label class="check"><input type="checkbox" name="partner" value="'+esc(q.id)+'" '+((old.partners||[]).includes(q.id)?'checked':'')+'><span>'+esc([q.firstName,q.lastName].filter(Boolean).join(' '))+'</span></label>').join('');
    const admin=!preview&&state.role==='admin';
    host.innerHTML='<form id="volunteerForm" class="form-grid"><h2 class="full">'+esc(labels.title)+'</h2>'+
      (admin?'<p class="full"><strong>'+esc(personLabel(p.id))+'</strong> · '+(old.id?'Correction de la réponse':'Saisie pour ce bénévole')+'</p>':'')+
      (rows?'<p class="full choice-help">Le mardi et le lundi sont facultatifs. Pour les autres jours affichés, choisis deux créneaux différents par jour. Si un impératif t’en empêche, coche la case sous le second choix. Le brunch est facultatif.</p>':'')+
      (rows||'<p class="full">Aucun créneau disponible pour cette personne.</p>')+
      '<fieldset class="full"><legend>'+esc(labels.concerts)+'</legend>'+(concerts||'<p>Aucun concert proposé.</p>')+'</fieldset>'+
      '<fieldset class="full"><legend>'+esc(labels.partners)+'</legend><label>Rechercher un bénévole<input type="search" data-partner-search></label>'+
      '<p>Tu peux choisir jusqu’à deux bénévoles.</p><div class="runner-partners">'+contacts+'</div><p>Je ferai au mieux pour respecter tes souhaits.</p></fieldset>'+
      '<label class="full" data-final-note>'+esc(labels.note)+'<textarea name="note">'+esc(formNote(old))+'</textarea></label>'+
      '<button class="button primary" type="submit" '+(rows?'':'disabled')+'>'+(admin?'Enregistrer la réponse':'Envoyer ma réponse')+'</button></form>';
    const f=host.querySelector('form');
    function limited(sel,limit){
      const fields=[...f.querySelectorAll(sel)];
      const update=()=>{const full=fields.filter(x=>x.checked).length>=limit;fields.forEach(x=>x.disabled=full&&!x.checked);};
      f.addEventListener('change',update);update();
    }
    limited('[name=partner]',2);limited('[name=favoriteConcert]',3);
    f.querySelector('[data-partner-search]').oninput=e=>{
      const text=e.target.value.toLocaleLowerCase('fr');
      f.querySelectorAll('.runner-partners .check').forEach(l=>{l.hidden=!l.textContent.toLocaleLowerCase('fr').includes(text);});
    };
    dates.forEach((date,i)=>{
      if(f.elements['vehicle'+i])return;
      const first=f.elements['first'+i],one=f.elements['work'+i],second=f.elements['second'+i];
      function refreshChoice(){
        const flexible=first.value==='ANY',single=first.options.length===3;
        if(flexible)one.checked=false;
        else if(single)one.checked=true;
        one.disabled=flexible||single;
        one.closest('label').style.display=one.disabled?'none':'';
        second.closest('label').style.display=one.disabled?'none':'';
        if(flexible||single){second.value='';second.required=false;second.disabled=true;second.setCustomValidity('');return;}
        for(const option of second.options)option.disabled=!!option.value&&option.value===first.value;
        if(one.checked||second.value===first.value)second.value='';
        second.disabled=one.checked;
        second.required=!one.checked;
        second.setCustomValidity(!one.checked&&!second.value?'Choisis un autre créneau ou coche la case si tu as un impératif.':'');
      }
      first.onchange=one.onchange=second.onchange=refreshChoice;
      refreshChoice();
    });
    runnerWizard(f,d,p,slots,preview);
    if(preview)f.onsubmit=e=>{e.preventDefault();host.closest('.modal').querySelector('[data-preview-feedback]').textContent='Essai uniquement. Aucune réponse enregistrée.';};
  }
  function previewQuestions(d,ps){
    const labels={},inputs=[...$('#formSettings').querySelectorAll('[data-question]')];
    for(const input of inputs){
      if(!input.value.trim()){input.closest('details').open=true;input.focus();notice('Complète chaque intitulé avant l’aperçu.','error');return;}
      labels[input.dataset.question]=input.value.trim();
    }
    const people=ps.length?ps:[{id:'',wednesday:true}];
    adminModal('Aperçu bénévole','<div class="form-preview"><p data-preview-feedback role="status">Tu peux essayer le formulaire sans envoyer de réponse.</p>'+
      (ps.length?'<label>Afficher comme<select id="previewFor">'+options(ps,$('#formPerson').value,x=>personLabel(x.id))+'</select></label>':'')+
      '<div id="previewBody"></div></div>','Retour à l’édition',close=>close());
    const select=$('#previewFor'),render=()=>fillQuestions($('#previewBody'),d,people.find(p=>p.id===select?.value)||people[0],{},labels,true);
    if(select)select.onchange=render;
    $('#uxCancel').hidden=true;render();
  }
  function renderVolunteerForm(c,d) {
    const admin=state.role==='admin',p=(d.people||[]).find(p=>p.id===(admin&&state.editFormPerson||selfPersonId()));
    const back='<button type="button" class="button secondary form-back" data-page="'+(admin?'forms':'home')+'">‹ Retour '+(admin?'aux formulaires':'à l’accueil')+'</button>';
    const finish=()=>{c.insertAdjacentHTML('afterbegin',back);c.insertAdjacentHTML('beforeend',back);wireNav();};
    if(!p||p.role==='referent'&&admin){c.innerHTML=empty('Formulaire personnel','Sélectionne un bénévole.');finish();return;}
    const sent=submittedForm(d,p.id),old=sent||(d.forms||[]).find(f=>currentForm(f,d,p.id))||{};
    if(!admin&&(sent||state.authRole!=='admin'&&d.config.formReceived||d.responseStats?.receivedIds?.includes(p.id))){
      renderSubmittedForm(c,d,p,old);finish();return;
    }
    if(formClosed(d.config)||(!admin&&!formAccepting(d.config))){
      if(sent)renderSubmittedForm(c,d,p,sent);
      else c.innerHTML=card(admin?personLabel(p.id):'Ton formulaire de disponibilités',admin?'<p>Aucune réponse reçue.</p>':'<p>Le formulaire est fermé.</p>');
      finish();return;
    }
    fillQuestions(c,d,p,old,formQuestionLabels(),false);
    if(!state.testMode&&!navigator.onLine)c.insertAdjacentHTML('afterbegin','<p class="notice">Reconnecte-toi pour enregistrer la réponse.</p>');
    wireManagement();finish();
    if(!admin&&!old.id&&navigator.onLine&&!state.startingForm){
      const token=String(d.config.year)+'/'+p.id;
      if(state.formStarted!==token){state.startingForm=true;Transport.mutate('formStart',{personId:p.id}).then(()=>{state.formStarted=token;}).catch(()=>{}).finally(()=>{state.startingForm=false;});}
    }
  }
  function wireManagement() {
    function clicks(selector, fn) {Array.prototype.forEach.call(document.querySelectorAll(selector),function(b){b.onclick=function(){return fn(b);};});}
    clicks('[data-terrain-shift]',function(b){state.terrainShift=b.dataset.terrainShift;go('terrain');});
    clicks('[data-vehicle]',function(b){state.vehicleId=b.dataset.vehicle;render();});
    var back=$('#vehiclesBack');if(back)back.onclick=function(){state.vehicleId='';render();};
    var rows=Array.prototype.slice.call(document.querySelectorAll('.form-track-row'));
    var search=$('#formTrackingSearch'), filter=$('#formTrackingFilter'), countLabel=$('#formRecipientCount');
    function refreshTracking(){
      var q=String(search&&search.value||'').trim().toLocaleLowerCase('fr');
      var f=filter&&filter.value||'all', visible=0, selected=0;
      rows.forEach(function(row){
        var show=(!q||row.dataset.name.indexOf(q)>=0)&&(f==='all'||(f==='unanswered'&&row.dataset.answer==='no')||(f==='answered'&&row.dataset.answer==='yes')||(f==='unsent'&&row.dataset.sent==='no'));
        row.hidden=!show;row.style.display=show?'flex':'none';if(show)visible++;
        if(row.querySelector('input').checked)selected++;
      });
      if(countLabel){var hiddenSelected=rows.filter(function(r){return r.hidden&&r.querySelector('input').checked;}).length;countLabel.textContent=selected+' sélectionné(s)'+(hiddenSelected?' dont '+hiddenSelected+' masqué(s) par le filtre':'');}
      var none=$('#formTrackingEmpty');if(none)none.hidden=visible>0;
    }
    if(search)search.oninput=refreshTracking;
    if(filter)filter.onchange=refreshTracking;
    rows.forEach(function(row){row.querySelector('input').onchange=refreshTracking;});
    var select=$('#selectUnanswered');if(select)select.onclick=function(){rows.forEach(function(row){if(!row.hidden)row.querySelector('input').checked=row.dataset.answer==='no';});refreshTracking();};
    var clear=$('#clearFormRecipients');if(clear)clear.onclick=function(){rows.forEach(function(row){row.querySelector('input').checked=false;});refreshTracking();};
    refreshTracking();
    var sendForms=$('#sendForms');if(sendForms)sendForms.onclick=function(){reviewFormsSend(checkedIds('[name="formRecipient"]'),sendForms);};
    var reset=$('#resetEdition');if(reset)reset.onclick=function(){if($('#resetConfirm').value!=='REMISE A ZERO'){notice('Recopie REMISE A ZERO pour confirmer.','error');return;}submitTask(reset,function(){return (window.Queue?Queue.list():Promise.resolve([])).then(function(rows){if(rows.length)throw Error('Vide ou résous les actions hors ligne avant la remise à zéro.');if(!window.confirm('Effacer les données de l’édition ? Fiches bénévoles et horaires seront conservés.'))return;return onlineAction('resetEdition',{confirm:'REMISE A ZERO'});});});};
    clicks('[data-message-read]',function(b){submitTask(b,function(){return terrainAction('read',{messageId:b.dataset.messageRead});});});
    clicks('[data-message-edit]',function(b){var m=(state.data.messages||[]).find(function(m){return m.id===b.dataset.messageEdit;}),f=$('#messageForm');if(!f||!m)return;['id','title','body','priority'].forEach(function(k){f.elements[k].value=m[k]|| (k==='priority'?'Info':'');});f.querySelectorAll('[name=targetGroup],[name=targetPerson]').forEach(function(x){x.checked=x.name==='targetPerson'?((m.targets||{}).people||[]).includes(x.value):x.value==='all'?!!m.targets?.all:x.value==='referents'?!!m.targets?.referents:x.value==='volunteers'?!!m.targets?.volunteers:false;});f.dataset.originalTargets=JSON.stringify(m.targets||{});f.dataset.targetsChanged='';f.querySelector('.message-targets').onchange=function(){f.dataset.targetsChanged='yes';};f.scrollIntoView({block:'start'});});
    var message=$('#messageForm');
    if(message)message.addEventListener('change',ev=>{
      if(!ev.target.matches('[name="targetGroup"],[name="targetPerson"]')||!ev.target.checked)return;
      const all=message.querySelector('[name=targetGroup][value=all]');
      if(ev.target===all){
        message.querySelectorAll('[name="targetGroup"],[name="targetPerson"]').forEach(x=>{x.checked=x===all;});
      }else all.checked=false;
    });
    if(message)message.onsubmit=function(e){e.preventDefault();var groups=checkedIds('[name="targetGroup"]'),ids=checkedIds('[name="targetPerson"]'),targets={all:groups.includes('all'),referents:groups.includes('referents'),volunteers:groups.includes('volunteers'),people:ids,shifts:groups.includes('current')?activeRows(viewData(),'shifts').filter(function(sh){var t=period(sh);return t[0]<=appNow()&&appNow()<t[1];}).map(function(sh){return sh.id;}):[]};
      if(message.dataset.originalTargets&&!message.dataset.targetsChanged)targets=JSON.parse(message.dataset.originalTargets);
      if(!targets.all&&!targets.referents&&!targets.volunteers&&!(targets.people||[]).length&&!(targets.shifts||[]).length){notice('Sélectionne au moins un destinataire. Aucun créneau n’est en cours si cette option est cochée seule.','error');return;}
      submitTask(message.querySelector('button[type=submit],button.primary'),function(){return terrainSave('messages',{id:field(message,'id')||Transport.requestId(),title:field(message,'title'),body:field(message,'body'),priority:field(message,'priority'),urgent:field(message,'priority')==='Urgent',targets:targets,active:true}).then(function(){markClean();render();});});};
    clicks('[data-assignment-edit]',function(b){var a=(state.data.assignments||[]).find(function(a){return a.id===b.dataset.assignmentEdit;}),f=$('#assignmentForm');if(a&&f){var panel=f.closest('details');if(panel)panel.open=true;['id','personId','shiftId'].forEach(function(k){f.elements[k].value=a[k]||'';});f.scrollIntoView({block:'start'});}});
    clicks('[data-assignment-remove]',function(b){if(window.confirm('Retirer cette affectation du planning de travail ?'))submitTask(b,function(){return onlineAction('remove',{collection:'assignments',id:b.dataset.assignmentRemove});});});
    var assignment=$('#assignmentForm');if(assignment)assignment.onsubmit=function(e){e.preventDefault();submitTask(assignment.querySelector('button'),function(){return putRow('assignments',{id:field(assignment,'id')||Transport.requestId(),personId:field(assignment,'personId'),shiftId:field(assignment,'shiftId')});});};
    var runSimulation = $('#runSimulation');
    if (runSimulation) runSimulation.onclick = function () {
      if (!window.confirm('Lancer une nouvelle simulation ? Les ajustements de la précédente ne sont pas repris. Le planning officiel reste inchangé.')) return;
      submitTask(runSimulation, function () {
        return onlineAction('simulate', {name:'Simulation ' + new Date().toLocaleString('fr-FR')})
          .then(function () { notice('Simulation calculée. Consulte les résultats ci-dessus.', 'success'); });
      });
    };
    clicks('[data-plan]',function(b){
      if(!canLeave())return;
      var action=b.dataset.plan;
      if(action==='publish'||action==='draft'||action==='targeted'){publicationReview(action==='draft'?'draft':'final');return;}
      if(action==='rotations'){submitTask(b,function(){return onlineAction('rotations',{}).then(function(){state.planningCheckKey='';state.planningChecks=null;notice('Postes répartis. Tu peux contrôler le planning.','success');render();});});return;}
      if(action==='checks'){
        submitTask(b,function(){return Transport.mutate('planningChecks',{},Transport.requestId()).then(function(out){state.planningChecks=out.checks||[];state.planningCheckKey=AdminUX.checkSignature(state.data);render();});});return;
      }
      var payload={};if(action==='reopen'){payload.reason=window.prompt('Motif de la correction ou de la réouverture :');if(!payload.reason)return;}
      submitTask(b,function(){return onlineAction(action,payload).then(function(){if(action==='reopen'){state.planningCheckKey='';state.planningChecks=null;}notice(action==='validate'?'Planning validé. Vérifie maintenant la publication.':'Planning rouvert. La version publiée reste consultable.','success');render();});});
    });
    clicks('[data-accept-check]',function(b){submitTask(b,function(){return onlineAction('acceptCheck',{id:b.dataset.acceptCheck});});});
    var terrain=$('#terrainForm');if(terrain)terrain.onsubmit=function(e){e.preventDefault();submitTask(terrain.querySelector('button'),function(){return terrainSave('terrain',{id:Transport.requestId(),personId:field(terrain,'personId'),shiftId:field(terrain,'shiftId'),role:field(terrain,'role'),note:field(terrain,'note'),status:'Modification'});});};
    var ts=$('#terrainShift');if(ts)ts.onchange=function(){state.terrainShift=ts.value;render();};
    var incident=$('#incidentForm');if(incident)incident.onsubmit=function(e){e.preventDefault();submitTask(incident.querySelector('button'),function(){return terrainAction('incident',{vehicleId:field(incident,'vehicleId'),type:field(incident,'type'),description:field(incident,'description')});});};
    clicks('[data-incident-close]',function(b){submitTask(b,function(){return terrainAction('closeIncident',{id:b.dataset.incidentClose});});});
    var vf=$('#volunteerForm');if(vf)vf.onsubmit=function(e){e.preventDefault();if(!formAccess('form')||!vf.reportValidity())return;
      if(formClosed(state.data.config)||(state.role!=='admin'&&!formAccepting(state.data.config))){notice('Le formulaire est fermé.','error');return;}
      var formPerson=state.role==='admin'&&state.editFormPerson||selfPersonId();var old=(state.data.forms||[]).find(f=>currentForm(f,state.data,formPerson))||{};var choices=Array.prototype.map.call(vf.querySelectorAll('[data-choice-date]'),function(x,i){const v=vf.elements['vehicle'+i];if(v)return v.checked?{date:x.dataset.choiceDate,first:v.value,second:'',work:false,confirmWork:false,brunchAvailable:false}:null;var work=vf.elements['work'+i].checked;return {date:x.dataset.choiceDate,first:field(vf,'first'+i),second:work?'':field(vf,'second'+i),work:work,confirmWork:work,brunchAvailable:vf.elements['brunchAvailable'+i].checked};}).filter(Boolean);
      try{checkChoices(state.data,state.data.people.find(p=>p.id===formPerson),choices);}catch(error){notice(error.message,'error');return;}
      var data=Object.assign({},old,{personId:formPerson,choices:choices,partners:checkedIds('[name="partner"]'),partnerNote:'',concerts:checkedIds('[name="favoriteConcert"]'),note:field(vf,'note')});submitTask(vf.querySelector('[type=submit]'),function(){return onlineAction(state.role==='admin'?'adminFormSubmit':'formSubmit',data).then(function(result){if(state.role==='benevole'){
        const saved=result?.row;
        if(saved && currentForm(saved,state.data,formPerson)){
          state.data.forms=(state.data.forms||[]).filter(f=>!currentForm(f,state.data,formPerson)).concat(saved);
        }
        state.data.config.formReceived=true;saveLocal();
        const fromMail=location.hash==='#validation'||location.hash==='#demandes';
        if(fromMail)state.reviewPage=location.hash==='#validation'?'review':'requests';
        go(fromMail?'planning':location.hash==='#messages'?'messages':'home');}notice('Tes disponibilités ont bien été enregistrées. Nous te préviendrons dès que ton planning provisoire sera disponible !','success');});});};
  }

  // Uniquement des repères de navigation. Aucun champ saisi ou panneau de confirmation.
  const resumeKey='runner-screen-v1';
  function allowedScreen(role,page){
    return page==='syncstatus' || NAV[role]?.some(link=>link[1]===page) ||
      NAV_MOBILE[role]?.some(link=>link[1]===page);
  }
  function saveScreen(){
    if(!state.user || !state.data || state.testMode || !allowedScreen(state.role,state.page))return;
    try{
      const session=Transport.session?.();
      if(!session || state.sessionExpires!==session.expires)return;
      const view={
        id:state.user.id,expires:session.expires,edition:String(state.data.config.year),
        auth:state.authRole,role:state.role,page:state.page,tab:state.reviewPage||'all',
        fleet:!!state.adminVehicleView,day:state.planDay||''
      };
      sessionStore().setItem(resumeKey,JSON.stringify(view));
    }catch(_){}
  }
  function resumeScreen(){
    try{
      const back=JSON.parse(sessionStore().getItem(resumeKey)||'null');
      if(!back || back.expires!==state.sessionExpires || back.id!==state.user.id ||
          back.edition!==String(state.data.config.year) || back.auth!==state.authRole)return;
      const role=back.role;
      if(role!==state.authRole && !(state.authRole==='admin' && ['referent','benevole'].includes(role)))return;
      if(!allowedScreen(role,back.page))return;
      state.role=role;
      state.adminVehicleView=false;
      state.page=back.page;
      if(state.page==='planning'){
        if(['mine','all','review','requests'].includes(back.tab) ||
            (back.tab==='track' && ['admin','referent'].includes(role)) ||
            (back.tab==='work' && role==='admin'))state.reviewPage=back.tab;
        if((state.data.shifts||[]).some(x=>x.date===back.day))state.planDay=back.day;
      }
    }catch(_){}
  }
  function pushPanel(){
    if(!state.user||!['#notifications','#blocages'].includes(location.hash))return false;
    const fleet=location.hash==='#blocages';
    history.replaceState(history.state,'',location.pathname+location.search);
    if(!state.testMode&&typeof RunnerAlerts!=='undefined')RunnerAlerts.open(fleet);
    return true;
  }
  navigator.serviceWorker?.addEventListener?.('message',e=>{
    if(e.data?.type!=='RUNNER_ALERT'||!['planning','messages','validation','notifications','blocages'].includes(e.data.destination))return;
    if(document.querySelector('dialog[open]')||state.testMode){notice('Termine ton action avant de consulter cette notification.','info');return;}
    if(state.user&&!canLeave())return;
    location.hash=e.data.destination;
  });
  window.addEventListener('hashchange',()=>{
    if(pushPanel())return;
    if(!state.user||!['#validation','#demandes','#planning','#messages'].includes(location.hash))return;
    if(!canLeave())return;
    if(location.hash==='#messages'){go('messages');return;}
    state.reviewPage=location.hash==='#validation'?'review':location.hash==='#demandes'?'requests':'all';
    go('planning');
  });
  window.addEventListener('pagehide',saveScreen);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)saveScreen();});
  function start(resume) {
    state.sessionExpires=Transport.session?.()?.expires;
    state.page=state.role==='admin'?'dashboard':'home';
    if(resume)resumeScreen();
    resumeAfterUpdate();
    // Une invitation, une notification ou le formulaire obligatoire est prioritaire.
    if(location.hash==='#planning'){state.page='planning';state.reviewPage='all';}
    if(location.hash==='#messages')state.page='messages';
    if(location.hash==='#validation'){state.page='planning';state.reviewPage='review';}
    if(location.hash==='#demandes'){state.page='planning';state.reviewPage='requests';}
    if(formPending())state.page='form';
    hideBoot();
    var l = $("#loginScreen"); if (l) l.classList.add("hidden");
    var s = $("#appShell"); if (s) s.classList.remove("hidden");
    var rl = $("#roleLabel"); if (rl) rl.textContent = ROLE[state.role] || "Bénévole";
    var ul = $("#userLabel"); if (ul) ul.textContent = (state.user && state.user.name) || "Mon espace";
    var ua = $("#userAvatar");
    if (ua) ua.textContent = String((state.user && state.user.name) || "B").trim().slice(0, 1).toUpperCase();
    nav();
    setTitle();
    render();
    syncBadge();
    wirePageContent();
    if(!pushPanel()&&!state.testMode&&typeof RunnerAlerts!=='undefined')RunnerAlerts.welcome(state.user?.id);
  }

  /* ---------- Envoi ---------- */
  function send(action, data, okMessage) {
    if(state.testMode)return demoAction(action,data);
    var opId = Transport.requestId();
    if (!navigator.onLine && window.Queue) {
      return Queue.enqueue({ action: action, payload: data, opId: opId }).then(function () {
        notice("Action enregistrée hors ligne. Elle partira au retour du réseau.", "info");
        return refreshPending();
      });
    }
    return Transport.mutate(action, data, opId).then(function (out) {
      if (okMessage) notice(okMessage, "success");
      return out;
    }).catch(function (e) {
      var msg = String((e && e.message) || e);
      if (window.Queue && ((e && e.name === "TypeError") || msg === "Failed to fetch" || msg.indexOf("ne répond pas") >= 0)) {
        return Queue.enqueue({ action: action, payload: data, opId: opId }).then(function () {
          notice("Réseau instable : action gardée et envoyée plus tard.", "info");
          return refreshPending();
        });
      }
      notice(msg, "error");
      throw e;
    });
  }

  /* ------------------------------------------------------------------
   * SUPPRESSION RÉELLE
   *
   * Une suppression n'est PAS une sauvegarde avec active:false. Elle
   * envoie l'action "remove" et la seule clé qui identifie la ligne :
   * son id. Jamais la date, le jour, l'artiste ou un rang de tableau.
   *
   * Le serveur fait le reste : recherche par id, retrait, renumérotation
   * de la journée, réécriture de la feuille.
   * ------------------------------------------------------------------ */
  function sendRemove(collection, id) {
    if(state.testMode)return demoAction('remove',{collection:collection,id:id});
    var opId = Transport.requestId();
    var cible = String(id || "");
    if (!cible) {
      return Promise.reject(new Error("Suppression impossible : identifiant manquant."));
    }

    if (!navigator.onLine && window.Queue) {
      return Queue.enqueue({ opId: opId, collection: collection, action: "remove", entityId: cible, payload: { collection: collection, id: cible } })
        .then(function () {
          notice("Suppression enregistrée hors ligne. Envoi au retour du réseau.", "info");
          return refreshPending();
        });
    }

    return Transport.mutate("remove", { collection: collection, id: cible }, opId)
      .then(function (out) { return out; })
      .catch(function (e) {
        var msg = String((e && e.message) || e);
        if (window.Queue && ((e && e.name === "TypeError") || msg === "Failed to fetch" || msg.indexOf("ne répond pas") >= 0)) {
          return Queue.enqueue({ opId: opId, collection: collection, action: "remove", entityId: cible, payload: { collection: collection, id: cible } })
            .then(function () {
              notice("Réseau instable : suppression gardée pour envoi.", "info");
              return refreshPending();
            });
        }
        throw e;
      });
  }

  function sendSave(collection, row, baseVersion, baseRow) {
    if(state.testMode)return demoAction('save',{collection:collection,row:row});
    var opId = Transport.requestId();
    if (!navigator.onLine && window.Queue) {
      return Queue.enqueue({ opId: opId, collection: collection, action: "save", value: row, baseVersion: baseVersion, baseRow: baseRow })
        .then(function () { notice("Enregistré hors ligne. Envoi au retour du réseau.", "info"); return refreshPending().then(function () { return { queued: true, row: row }; }); });
    }
    return Transport.save(collection, row, baseVersion, baseRow, opId).then(function (out) {
      if (out && out.conflict) {
        notice("Conflit détecté : une autre personne a modifié cette fiche.", "error");
        throw new Error("Conflit détecté. La fiche n’a pas été enregistrée : synchronise avant de reprendre.");
      }
      return out;
    }).catch(function (e) {
      var msg = String((e && e.message) || e);
      if (window.Queue && ((e && e.name === "TypeError") || msg === "Failed to fetch" || msg.indexOf("ne répond pas") >= 0)) {
        return Queue.enqueue({ opId: opId, collection: collection, action: "save", value: row, baseVersion: baseVersion, baseRow: baseRow })
          .then(function () { notice("Réseau instable : fiche gardée pour envoi.", "info"); return refreshPending().then(function () { return { queued: true, row: row }; }); });
      }
      throw e;
    });
  }

  // The rehearsal lives only in memory: production cache, transport and queue stay separate.
  var demoBackup=null;
  function appNow(){return state.testMode&&Number.isFinite(state.testClock)?state.testClock:Date.now();}
  // Un référent garde son rôle pendant l'exercice. Aucun identifiant du parc réel
  // ni aucun contact ne sert à constituer l'équipe d'entraînement.
  function referenceTraining(){
    return state.authRole==='referent'&&state.role==='referent';
  }
  function trainingButton(css){
    if(!referenceTraining()||state.testMode)return '';
    return '<button type="button" class="'+css+' ref-train" data-training aria-haspopup="dialog"><span class="nav-icon">'+navIcon('terrain')+'</span><span>Mode test</span></button>';
  }
  function trainingPrompt(){
    if(!referenceTraining()||!canLeave())return;
    closeNavDrawer();
    const leave=!!state.testMode;
    adminModal(leave?'Quitter le mode test ?':'Essayer le mode test',
      leave?'<p>Tes exercices seront effacés. Tu retrouveras ton équipe et ton planning réels.</p>':
      '<p>Entraîne-toi avec une équipe et trois véhicules fictifs. Tu peux gérer une relève, signaler une panne ou rédiger un message.</p><p><strong>Aucun envoi à l’équipe.</strong> Tout reste sur cet écran et disparaît quand tu quittes le test ou recharges la page.</p>',
      leave?'Revenir au réel':'Démarrer le test',close=>{
        if(!referenceTraining()||leave!==!!state.testMode)return;
        close();changeTestMode(!leave);
      });
  }
  function trainingStrip(){
    let box=$('#refTraining');
    if(!referenceTraining()||!state.testMode){if(box)box.remove();return;}
    if(!box){
      box=document.createElement('section');box.id='refTraining';box.setAttribute('aria-label','Exercice en cours');
      $('#appShell .topbar').after(box);
      box.innerHTML='<b>Mode test · données fictives</b><div><button id="testClock" type="button">Régler l’heure</button><button type="button" id="quitTraining">Quitter le test</button></div>';
      box.querySelector('#quitTraining').onclick=trainingPrompt;
    }
  }
  function changeTestMode(enabled){
    if(!state.user||(!referenceTraining()&&state.authRole!=='admin')||enabled===!!state.testMode)return false;
    if(writeBusy||busyCount||syncFlight||state.startingForm||$('#modalRoot [role=dialog]')||document.querySelector('dialog[open]')){
      notice('Attends la fin de l’action en cours puis réessaie.','info');return false;
    }
    const keys=['data','planDay','planningChecks','planningCheckKey','terrainShift','reviewPage','reviewFilter','formStarted','editFormPerson','pendingReads','pendingMessageReads','pendingTerrainAcks','pending','blocked','retryablePending','received','networkIssue','syncError','fleetFromShift','expandedShift','openingReview'];
    if(enabled){
      const backup=Object.fromEntries(keys.map(k=>[k,state[k]]));
      const fiction=fictionalEdition(state.data);
      demoBackup={state:backup,fleetPending,localTerrain,reliefPending};clearTimeout(syncTimer);
      const pending=RunnerTerrain.pending([],'demo-person-0');
      Object.assign(state,{data:fiction,testMode:true,testClock:Date.now(),pending:0,blocked:0,retryablePending:0,received:0,networkIssue:false,syncError:'',
        pendingMessageReads:pending.reads,pendingReads:pending.publications,pendingTerrainAcks:pending.acks,
        reviewPage:'all',reviewFilter:'',openingReview:'',formStarted:'',expandedShift:'',fleetFromShift:''});
      localTerrain=[];reliefPending=[];fleetPending={};
      createDemoShifts();
      if(state.authRole==='admin')startDemoCollection();
    }else{
      if(!demoBackup)return false;
      Object.assign(state,demoBackup.state,{testMode:false,testClock:null});
      fleetPending=demoBackup.fleetPending;localTerrain=demoBackup.localTerrain;reliefPending=demoBackup.reliefPending;
      demoBackup=null;
    }
    if(referenceTraining())state.page=enabled?'terrain':'home';
    else if(state.page==='form'&&state.role==='admin')state.page='forms';
    state.simDrafts={};state.simUndo={};state.personId='';state.vehicleId='';state.editFormPerson='';
    viewMemory={};renderedView='';reliefBoard={};reliefPaused=false;reliefPosts=false;
    markClean();nav();setTitle();syncBadge();render();
    if(!enabled)syncNow();
    return true;
  }
  // La collecte et l'exercice terrain ont chacun leur état, limité à cette session de test.
  function demoTime(value){
    const time=value.slice(11,16),day=new Date(value.slice(0,10)+'T12:00:00Z');
    if(time<'06:00')day.setUTCDate(day.getUTCDate()-1);
    return period({date:day.toISOString().slice(0,10),start:time,end:time})[0];
  }
  function demoDate(ms){
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms)).replace(' ','T');
  }
  function collectionScenarios71(d){
    const year=Number(d.config.year)||2027;
    let base=new Date((d.shifts.find(s=>s.day==='jeudi')?.date||year+'-07-01')+'T12:00Z');
    base.setUTCDate(base.getUTCDate()+(4-base.getUTCDay()+7)%7);
    const date=n=>new Date(base.getTime()+n*86400000).toISOString().slice(0,10);
    const days=['mardi','mercredi','jeudi','vendredi','samedi','dimanche','lundi'];
    d.shifts=days.flatMap((day,i)=>{
      const existing=d.shifts.filter(s=>s.date===date(i-2)&&!s.brunch&&s.active!==false&&!s.deleted);
      const car=i===0||i===6;
      if(car?existing.length===1:existing.length>=3)return existing;
      return (car?[['09:00','13:00']]:[['14:00','19:00'],['19:00','00:30'],['00:30','04:30']]).map(([start,end],n)=>({id:'demo71-'+i+'-'+n,day,date:date(i-2),start,end,name:'Créneau '+(n+1),active:true}));
    });
    for(const sh of d.shifts)if(!sh.target)sh.target=8;
    d.config.formSlots=d.shifts;
    d.concerts=days.slice(1,6).flatMap((day,i)=>[['16:00','17:00'],['20:30','21:30'],['00:45','01:45']].map(([start,end],n)=>({id:'music71-'+i+'-'+n,artist:['Les Dunes','Éclipse','Minuit Bleu'][n]+' · '+day,date:date(i-1),day,start,end,active:true})));
    d.people.forEach((p,i)=>{p.wednesday=i%4!==3;p.forbidC3=i===10;p.mandatoryGroupId=i<3?'Trio_A':i===3||i===4?'Duo_B':i===7||i===8?'Duo_C':'';});
  }
  function startDemoCollection(){
    const festival=state.data;
    const start=demoTime(festival.config.year+'-06-01T12:00');
    const first=period(festival.shifts[0])[0];
    const collection=fictionalEdition(demoBackup.state.data);
    collectionScenarios71(collection);
    collection.config.closeAt=new Date(first>start?first:start+14*86400000).toISOString();
    Object.assign(collection.config,{phase:'Collecte des disponibilités',validated:false,formsChecked:false,formReceived:false,formOpen:true});
    collection.vehicles=festival.vehicles.map(v=>({...v}));
    demoBackup.sessions={collection,festival,start,first,exercise:state.testClock,current:'collection'};
    state.data=collection;
    state.testClock=start;
    state.formStarted='';state.editFormPerson='';state.planningChecks=null;
  }
  function demoSessionAt(sessions,ms){
    return ms>=sessions.first&&ms!==sessions.start?'festival':'collection';
  }
  function setDemoTime(ms){
    const sessions=demoBackup?.sessions;
    if(sessions){
      const key=demoSessionAt(sessions,ms);
      if(key!==sessions.current){
        sessions[sessions.current]=state.data;
        sessions.current=key;
        Object.assign(state,{data:sessions[key],reviewPage:'all',reviewFilter:'',openingReview:'',formStarted:'',
          planningChecks:null,planningCheckKey:'',expandedShift:'',editFormPerson:'',personId:'',vehicleId:'',
          concertMode:'',shiftMode:'',simDrafts:{},simUndo:{}});
        if(state.page==='form'&&state.role==='admin')state.page='forms';
        reliefBoard={};reliefPaused=false;reliefPosts=false;viewMemory={};renderedView='';
        nav();setTitle();
      }
    }
    state.testClock=ms;
    syncBadge();render();
  }
  function wireTestControls(){
    var toggle=$('#testModeSwitch'),clock=$('#testClock');
    if(toggle)toggle.onchange=function(){
      if(!canLeave()||!changeTestMode(this.checked))this.checked=!!state.testMode;
    };
    if(clock)clock.onclick=function(){
      if(!canLeave()||busyCount||state.startingForm)return;
      const sessions=demoBackup?.sessions;
      const shortcuts=sessions?'<p>Chaque exercice garde ses propres données jusqu’à ce que tu quittes le test.</p>'+
        '<div class="toolbar"><button class="button secondary" type="button" id="demoCollect">Collecte · 1er juin à 12 h</button>'+
        '<button class="button secondary" type="button" id="demoFestival">Festival · premier créneau</button></div>':'';
      adminModal('Horloge fictive',shortcuts+'<label>Jour et heure de Paris<input id="demoDate" type="datetime-local" value="'+esc(demoDate(appNow()))+'" required></label>'+
        '<p id="demoPhase" role="status"></p>','Appliquer',function(close){
          const field=$('#demoDate');if(!field.reportValidity())return;
          const time=demoTime(field.value);close();setDemoTime(time);
        });
      if(sessions){
        const field=$('#demoDate');
        const update=()=>{
          const ms=field.value?demoTime(field.value):NaN;
          $('#demoPhase').textContent=!Number.isFinite(ms)?'':demoSessionAt(sessions,ms)==='festival'?
            'Festival · planning et réponses d’exemple.':'Collecte · seules tes saisies de test sont comptées.';
        };
        $('#demoCollect').onclick=()=>{field.value=demoDate(sessions.start);update();};
        $('#demoFestival').onclick=()=>{field.value=demoDate(sessions.exercise);update();};
        field.oninput=update;update();
      }
    };
  }
  function fictionalEdition(source){
    const d={config:{year:source.config.year,vehiclesPlanned:3,formOpen:false,closeAt:'',name:'Édition fictive'},responseStats:{receivedIds:[],received:0},user:{id:'demo-person-0',role:'admin',name:'Camille Test'},version:1};
    COLLECTIONS.forEach(k=>d[k]=[]);d.shifts=RunnerPlanning.snapshot({...source,shifts:(source.shifts||[]).filter(sh=>!sh.brunch&&!RunnerBrunch.extra(sh.id))}).shifts;
    const date=d.shifts[0]?.date;
    if(date)d.concerts=[{id:'co-2027-test',date,artist:'Groupe fictif',start:'20:00',end:'20:45',active:true}];
    d.people=Array.from({length:24},(_,i)=>({id:'demo-person-'+i,firstName:['Camille','Lou','Alex','Nora','Sam','Alix'][i%6],lastName:'Test '+(i+1),email:'test'+i+'@example.invalid',role:i===6?'referent':'benevole',active:true,status:'Actif',wednesday:true}));
    if(referenceTraining()||!d.shifts.length){
      const year=Number(source.config.year)||2027;
      if(referenceTraining())d.user.role=d.people[0].role='referent';
      d.config.formOpen=false;
      d.shifts=['07-01','07-02'].flatMap((date,index)=>[
        ['14:00','18:00'],['18:00','23:00'],['23:00','03:00']
      ].map(([start,end],n)=>{
        const iso=year+'-'+date;
        const day=new Intl.DateTimeFormat('fr-FR',{weekday:'long',timeZone:'Europe/Paris'}).format(new Date(iso+'T12:00:00Z'));
        return {id:'training-'+index+'-'+n,name:'Shift '+(n+1),day,date:iso,start,end,active:true};
      }));
      d.concerts=[{id:'co-2027-test',date:d.shifts[0].date,artist:'Groupe fictif',start:'20:00',end:'20:45',active:true}];
      d.config.closeAt=year+'-07-04T20:00:00.000Z';
      d.config.formSlots=d.shifts;d.config.epoch='training-'+year;
    }
    return d;
  }
  function createDemoShifts(){
    var d=state.data,ps=activeRows(d,'people').filter(function(p){return p.status!=='Désisté'&&(p.role!=='referent'||p.id===selfPersonId());}),slots=activeRows(d,'shifts').slice().sort(function(a,b){return period(a)[0]-period(b)[0];});
    var testConcert = (d.concerts || []).find(function (concert) { return concert.id === 'co-2027-test'; });
    if (testConcert) testConcert.active = true;
    d.shifts=JSON.parse(JSON.stringify(slots));d.assignments=[];d.rotations=[];d.simulations=[];d.publications=[];d.terrain=[];d.incidents=[];d.messages=[];d.reads=[];d.deliveries=[];
    d.vehicles=Array.from({length:Math.max(1,Number(d.config.vehiclesPlanned)||1)},function(_,i){return {id:'demo-vehicle-'+i,letter:vehicleLetter(i),plate:'TEST '+vehicleLetter(i),make:'Véhicule fictif',model:'',gearbox:i%2?'Automatique':'Manuelle',active:true};});
    var days=Array.from(new Set(slots.map(function(s){return s.date;}))).sort(),vehicles=activeRows(d,'vehicles');
    days.forEach(function(day,di){var daily=slots.filter(function(s){return s.date===day&&!s.brunch;});if(!daily.length)daily=slots.filter(function(s){return s.date===day;});daily.forEach(function(sh,i){ps.filter(function(p,n){return (n+di)%daily.length===i;}).forEach(function(p,n){var role=p.driverOnly||p.noLoader?'Conducteur':n%2?'Chargeur':'Conducteur',v=vehicles.length?vehicles[n%vehicles.length]:null;d.assignments.push({id:'demo-'+sh.id+'-'+p.id,personId:p.id,shiftId:sh.id});d.rotations.push({id:'demo-r-'+sh.id+'-'+p.id,personId:p.id,shiftId:sh.id,start:sh.start,end:sh.end,role:role,vehicleId:role==='Conducteur'&&vehicles[Math.floor(n/2)]?vehicles[Math.floor(n/2)].id:''});});});});
    d.config=Object.assign({},d.config,{validated:true});
    if(!referenceTraining()){
      d.config.closeAt=new Date(period(slots[0])[0]).toISOString();
      const sample=ps.filter(p=>p.role==='benevole'&&p.id!==selfPersonId()&&!submittedForm(d,p.id)).slice(0,4);
      for(const p of sample){
        const choices=days.map(date=>({date,brunchAvailable:true,first:slots.find(sh=>sh.date===date)?.id,second:slots.filter(sh=>sh.date===date)[1]?.id}));
        d.forms.push({id:'demo-form-'+p.id,personId:p.id,edition:d.config.year,status:'Reçu',choices});
      }
      const receivedIds=d.forms.filter(f=>submittedForm(d,f.personId)).map(f=>f.personId);
      d.responseStats={receivedIds,received:receivedIds.length};
    }
    if(referenceTraining()){
      // Trois navettes par créneau. Aucun conducteur sans navette.
      for(const sh of slots){
        const team=d.rotations.filter(r=>r.shiftId===sh.id);
        team.forEach((r,i)=>{
          const idx=team.slice(0,i).filter(x=>x.role==='Conducteur').length;
          if(r.personId===selfPersonId()){r.role='Référent';r.vehicleId='';}
          else if(idx<3){r.role='Conducteur';r.vehicleId=vehicles[idx].id;}
          else{r.role='Chargeur';r.vehicleId='';}
        });
      }
      // L'équipe sortante a déjà pris son poste. L'entrant reste à confirmer.
      const first=slots[0],at=new Date(period(first)[0]).toISOString();
      d.terrain=d.rotations.filter(r=>r.shiftId===first.id).map(r=>({
        id:'exercise-'+r.id,personId:r.personId,shiftId:first.id,role:r.role,vehicleId:r.vehicleId,
        at,kind:'relief',action:'startDuty',presence:'Présent',acknowledged:true
      }));
    }
    if(referenceTraining()){
      d.config.runnerDuties=days.map((date,i)=>({id:'ref58-exercice-'+i,date,personId:selfPersonId(),start:i?'17:45':'13:30',end:i?'23:30':'18:30'}));
    }
    RunnerPlanning.publish(d,{id:'demo-person-0'},{baseId:'',mode:'draft'},'demo-publication',new Date().toISOString(),RunnerDuties.source(d));
    state.testClock=referenceTraining()?period(slots[1])[0]-5*60000:period(slots[0])[0]+60000;state.planDay=days[0];state.terrainShift=slots[0].id;
  }
  function installDemoTransport(){
    var mutate=Transport.mutate,save=Transport.save;
    Transport.mutate=function(action,data,op,options){
      if((state.role==='referent'||state.authRole==='referent')&&['formStart','formSubmit','adminFormSubmit'].includes(action))
        return Promise.reject(Error('Les disponibilités sont réservées aux bénévoles.'));
      return state.testMode?demoAction(action,data):mutate.call(Transport,action,data,op,options);
    };
    Transport.save=function(collection,row,version,base,op,options){return state.testMode?demoAction('save',{collection:collection,row:row}):save.call(Transport,collection,row,version,base,op,options);};
  }
  function demoAction(action,p){return Promise.resolve().then(function(){
    if(!state.testMode||!demoBackup||(state.authRole!=='admin'&&!referenceTraining()))throw Error('Mode test indisponible.');
    if(referenceTraining()&&!(action==='save'&&['terrain','messages'].includes(p?.collection))&&
      !['incident','closeIncident','vehicleAvailability','ack','read','runnerEditDraft','runnerRequest','runnerResolve','runnerReview','runnerRemind','publish'].includes(action))
      throw Error('Cette action est indisponible en mode test.');
    var d=state.data;p=p||{};var row;
    function put(k,value){value=Object.assign({},value,{id:value.id||'demo-'+Transport.requestId(),version:1});d[k]=(d[k]||[]).filter(function(x){return x.id!==value.id;}).concat([value]);return value;}
    if(action==='save'){
      if(p.collection==='terrain')RunnerOperational.apply(d,{id:selfPersonId()},{...p.row,type:'post'},p.row.id,[],new Date(appNow()).toISOString());
      if(p.collection==='people'&&p.row.wednesday===false){
        for(const f of d.forms||[])if(currentForm(f,d,p.row.id))f.choices=(f.choices||[]).filter(c=>!before71(c));
      }
      row=put(p.collection,p.row);
    }
    else if(action==='remove'){d[p.collection]=(d[p.collection]||[]).filter(function(x){return x.id!==p.id;});}
    else if(action==='config'){var aliases={annee:'year',nom_edition:'name',vehicules_prevus:'vehiclesPlanned',quota_min:'quotaMin',quota_max:'quotaMax',reserve_a:'reserveA',date_cloture:'closeAt',formulaire_ouvert:'formOpen',equipe_verifiee:'teamChecked',creneaux_verifies:'shiftsChecked',concerts_verifies:'concertsChecked'};Object.keys(p).forEach(function(k){d.config[aliases[k]||k]=p[k];});}
    else if(action==='formSettings'){Object.assign(d.config,{closeAt:p.closeAt,formOpen:p.formOpen,formQuestions:p.questions,formMailSubject:p.mailSubject,formMailBody:p.mailBody,formsChecked:false});}
    else if(action==='validateForms'){d.config.formsChecked=p.checked;}
    else if(action==='formSubmit'||action==='adminFormSubmit'){
      if(formClosed(d.config)||action==='formSubmit'&&!formAccepting(d.config))throw Error('Le formulaire est fermé.');
      checkChoices(d,d.people.find(x=>x.id===p.personId),p.choices);
      if(action==='formSubmit'&&submittedForm(d,p.personId))throw Error('Ton formulaire a déjà été transmis.');
      const old=d.forms.find(f=>currentForm(f,d,p.personId));
      row=put('forms',{...p,id:old?.id||p.personId,edition:d.config.year,status:'Reçu',submittedAt:new Date(appNow()).toISOString()});
      const receivedIds=d.people.filter(x=>x.role==='benevole'&&submittedForm(d,x.id)).map(x=>x.id);
      d.responseStats={receivedIds,received:receivedIds.length};
      d.config.formsChecked=false;
    }
    else if(action==='sendForms'){
      if(state.role!=='admin')throw Error('Accès réservé à l’administration.');
      for(const id of new Set(p.people)){
        if(!d.people.some(x=>x.id===id&&x.role==='benevole')||(p.reminder&&submittedForm(d,id)))continue;
        put('deliveries',{personId:id,kind:'form',status:p.reminder?'Relance simulée':'Envoi simulé',at:new Date(appNow()).toISOString()});
      }
    }
    else if(action==='formStart'){row=put('forms',{id:p.personId,personId:p.personId,status:'En cours'});}
    else if(action==='simulate'){row=put('simulations',{id:'demo-sim-'+Transport.requestId(),name:'Simulation fictive locale',at:new Date().toISOString(),assignments:d.config.formOpen?demoPlacement73(d):JSON.parse(JSON.stringify(d.assignments)),rotations:d.config.formOpen?[]:JSON.parse(JSON.stringify(d.rotations)),snapshot:JSON.parse(JSON.stringify({people:d.people,shifts:d.shifts,forms:d.forms,config:d.config})),stale:false});}
    else if(action==='useSimulation'){var sim=d.simulations.find(function(x){return x.id===p.id;});if(!sim)throw Error('Simulation absente.');d.assignments=simulationDraft(sim).map(function(x){return Object.assign({},x);});d.rotations=(sim.rotations||[]).slice();d.config.validated=false;}
    else if(action==='rotations'){d.rotations=d.assignments.map(function(a,i){var sh=shift(a.shiftId);return {id:'demo-r-'+i,personId:a.personId,shiftId:a.shiftId,start:sh.start,end:sh.end,role:i%2?'Chargeur':'Conducteur'};});}
    else if(action==='planningChecks'){return {checks:[{id:'demo-not-production',level:'info',message:'Version test : les contrôles métier de production ne sont pas exécutés.'}]};}
    else if(action==='validate'){d.config.validated=true;}
    else if(action==='reopen'){d.config.validated=false;}
    else if(action==='runnerBrunch'){
      if(state.role!=='admin')throw Error('Accès réservé à l’administration.');
      return RunnerBrunch.change(d,p,Transport.requestId(),appNow(),null,(opts,source)=>
        RunnerPlanning.publish(d,{id:selfPersonId()},opts,'demo-'+Transport.requestId(),new Date(appNow()).toISOString(),source));
    }
    else if(action==='runnerDuty'){
      if(state.role!=='admin')throw Error('Accès réservé à l’administration.');
      Object.assign(d.config,RunnerDuties.change(d,p,Transport.requestId()),{validated:false,phase:'En cours de correction'});
    }
    else if(action==='publish'){row=RunnerPlanning.publish(d,{id:selfPersonId()},p,'demo-'+Transport.requestId(),new Date(appNow()).toISOString(),RunnerDuties.source(d));d.config.validated=true;}
    else if(action==='runnerRequest'){RunnerPlanning.request(d,{id:selfPersonId()},p,'demande-'+Transport.requestId(),new Date(appNow()).toISOString());}
    else if(action==='runnerResolve'&&p.requestId){RunnerPlanning.resolveRequest(d,{id:selfPersonId()},p,new Date(appNow()).toISOString());}
    else if(action==='runnerReview'){RunnerPlanning.respond(d,{id:selfPersonId()},p,new Date(appNow()).toISOString());}
    else if(action==='runnerResolve'){const v=RunnerPlanning.latest(d).reviews[p.personId].days[p.date];v.handledAt=new Date(appNow()).toISOString();}
    else if(action==='runnerRemind'){return {count:0};}
    else if(action==='runnerEditDraft'){
      const x=d.rotations.find(x=>x.id===p.id)||d.assignments.find(x=>x.id===p.id);
      if(!x||x.personId!==p.personId&&d.assignments.some(a=>a.personId===p.personId&&a.shiftId===x.shiftId))throw Error('Affectation incompatible.');
      const a=d.assignments.find(a=>a.personId===x.personId&&a.shiftId===x.shiftId);if(a)a.personId=p.personId;x.personId=p.personId;x.role=p.role;x.vehicleId=p.vehicleId||'';d.config.validated=false;
    }
    else if(action==='read'){row=put('reads',{id:'demo-read-'+p.messageId,personId:selfPersonId(),messageId:p.messageId});}
    else if(action==='vehicleAvailability'){var v=d.vehicles.find(function(x){return x.id===p.vehicleId;});if(!v)throw Error('Véhicule absent.');var now=appNow(),hour=Number(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'}).format(new Date(now)));if(v.letter==='A'&&p.active&&hour>=19&&hour<22)throw Error('Véhicule A indisponible entre 19 h et 22 h');var sh=d.shifts.find(function(x){var t=period(x);return t[0]<=now&&now<t[1];}),r=sh&&d.rotations.find(function(x){var t=period(Object.assign({date:sh.date},x));return x.shiftId===sh.id&&x.vehicleId===v.id&&x.role==='Conducteur'&&t[0]<=now&&now<t[1];}),driver=r&&d.people.find(function(x){return x.id===r.personId;});if(!p.active&&driver&&(driver.driverOnly||driver.noLoader))throw Error('Conducteur uniquement : arbitrer son remplacement avant de désactiver le véhicule');if(driver&&v.active!==p.active)put('terrain',{personId:driver.id,shiftId:sh.id,role:p.active?'Conducteur':'Chargeur',status:'Modification',note:p.active?'Véhicule remis en service':'Véhicule hors service',acknowledged:false});v.active=p.active;}
    else if(action==='ack'){var t=d.terrain.find(function(x){return x.id===p.id;});if(!t)throw Error('Modification absente.');t.acknowledged=true;t.ackAt=new Date(appNow()).toISOString();t.ackBy=selfPersonId();t.direct=state.role!=='benevole';}

    else if(action==='assignVehicleLetter'){var v=d.vehicles.find(function(x){return x.id===p.vehicleId;});if(p.vehicleId&&!v)throw Error('Véhicule absent.');d.vehicles.forEach(function(x){if(x.letter===p.letter)x.letter='';});if(v)v.letter=p.letter;}
    else if(action==='incident'){var v=d.vehicles.find(function(x){return x.id===p.vehicleId;});if(!v)throw Error('Véhicule absent.');v[p.type==='Plein à faire'?'fuelAlert':p.type==='Casse'?'damageAlert':'breakdownAlert']=true;row=put('incidents',Object.assign({},p,{status:'Ouvert'}));put('messages',{id:'vehicle-alert-demo-'+row.id,incidentId:row.id,title:p.type+' · '+v.plate,body:p.description||(p.type==='Panne'?'Panne signalée':p.type==='Casse'?'Casse signalée':'Besoin d’essence'),audience:'referents',targets:{referents:true},priority:'Important'});}
    else if(action==='closeIncident'){var incident=d.incidents.find(function(x){return x.id===p.id;});if(incident){
      incident.status='Clos';const vehicle=d.vehicles.find(v=>v.id===incident.vehicleId);
      if(vehicle){
        vehicle.breakdownAlert=!!RunnerHandover.breakdowns(d,vehicle).length;
        vehicle.damageAlert=d.incidents.some(i=>i.vehicleId===vehicle.id&&!i.deleted&&i.type==='Casse'&&i.status!=='Clos');
        vehicle.fuelAlert=d.incidents.some(i=>i.vehicleId===vehicle.id&&!i.deleted&&i.type==='Plein à faire'&&i.status!=='Clos');
      }
    }}
    else throw Error('Cette opération reste désactivée en version test. Aucun envoi réel effectué.');
    if(action!=='formStart'){markClean();notice('Mode test · exercice enregistré sur cet écran.','info');}return {row:row};
  });}
  function renderVehicleNeeds(c,d){
    var count=Math.max(0,Math.floor(Number(d.config.vehiclesPlanned)||0)),real=(d.vehicles||[]).filter(function(v){return !v.deleted;});
    c.innerHTML=vehicleSettings(d)+'<button class="button secondary" id="refreshReceivedVehicles">Actualiser les prises en charge</button>'+card('Véhicules prévus',Array.from({length:count},function(_,i){var letter=vehicleLetter(i),v=real.find(function(x){return x.letter===letter;});return '<div class="vehicle-need"><b>'+letter+(letter==='A'?' · Référents':'')+'</b><label>Véhicule reçu<select data-letter="'+letter+'"><option value="">En attente de prise en charge</option>'+real.filter(function(x){return (!x.sourceReturned||x.letter===letter)&&(!x.letter||x.letter===letter);}).map(function(x){return '<option value="'+esc(x.id)+'"'+(v&&v.id===x.id?' selected':'')+'>'+esc(x.plate+' · '+[x.make,x.model,x.gearbox].filter(Boolean).join(' '))+'</option>';}).join('')+'</select></label><button type="button" class="button secondary" data-assign-letter="'+letter+'">Associer</button>'+(v?'<small>'+esc([v.plate,v.make,v.model,v.gearbox].filter(Boolean).join(' · '))+'</small>':'')+'</div>';}).join('')||'<p>Renseigne le nombre de véhicules prévus.</p>');
    wireVehicleSettings();$('#refreshReceivedVehicles').onclick=function(){submitTask(this,function(){return onlineAction('syncReceivedVehicles',{});});};c.querySelectorAll('[data-assign-letter]').forEach(function(b){b.onclick=function(){var letter=b.dataset.assignLetter,select=c.querySelector('[data-letter="'+letter+'"]');if(!window.confirm(select.value?'Confirmer cette association ?':'Retirer l’association de ce véhicule ?'))return;submitTask(b,function(){return onlineAction('assignVehicleLetter',{letter:letter,vehicleId:select.value,previousVehicleId:(real.find(function(x){return x.letter===letter;})||{}).id||''});});};});
  }
  function vehicleLetter(i){var out='';for(i++;i>0;i=Math.floor((i-1)/26))out=String.fromCharCode(65+(i-1)%26)+out;return out;}

  // Admin workflow: rendering only, existing server actions remain authoritative.
  function organiseSteps(page){return '<nav class="organise-steps" aria-label="Organiser le planning">'+uxButton('‹ Préparer','prepare')+'<button type="button" class="button '+(page==='simulations'?'primary':'secondary')+'" data-page="simulations">1. Simulation</button><button type="button" class="button '+(page==='planning'?'primary':'secondary')+'" data-page="planning">2. Planning et publication</button></nav>';}
  function uxButton(label, page) {return '<button type="button" class="button secondary" data-page="'+page+'">'+esc(label)+'</button>';}
  function checksCurrent(){return state.planningCheckKey===AdminUX.checkSignature(state.data||{});}
  function nextStep(page){
    var steps=AdminUX.steps(state.data||{},checksCurrent()),index=steps.findIndex(function(s){return s.page===page;});
    var next=steps[index+1];return next?'<aside class="workflow-next"><span>Étape suivante : '+esc(next.label)+'</span>'+uxButton('Continuer →',next.page)+'</aside>':'';
  }
  function renderPreparation(c,d){
    if(state.role!=='admin'){go('home');return;}
    var steps=AdminUX.steps(d,checksCurrent()).slice(0,6);
    c.innerHTML=card('Préparer l’édition','<p>Complète chaque rubrique, puis vérifie les questions et le mail avant l’envoi.</p>'+steps.map(function(s){return '<button class="workflow-row" data-page="'+s.page+'"><span class="badge '+(s.done?'good':'')+'">'+(s.done?'Prêt':'À compléter')+'</span><span><b>'+esc(s.label)+'</b><small>'+esc(s.detail)+'</small></span><span>›</span></button>';}).join(''));wireNav();
  }
  function renderAdminDashboard(c,d){
    var steps=AdminUX.steps(d,checksCurrent()),next=steps.find(function(s){return !s.done;}),done=steps.filter(function(s){return s.done;}).length;
    const collection=state.testMode&&demoBackup?.sessions?.current==='collection';
    c.innerHTML=(collection?card('Collecte des disponibilités','<p><b>'+d.responseStats.receivedIds.length+' / '+AdminUX.people(d).filter(p=>p.role==='benevole').length+' réponses fictives</b></p><p>Passe en vue Bénévole pour remplir un formulaire. Reviens en vue Admin pour suivre les réponses.</p>'+uxButton('Voir les formulaires','forms')):card('Prochaine action',next?'<h3>'+esc(next.label)+'</h3><p>'+esc(next.detail)+'</p><button class="button primary" data-page="'+next.page+'">Continuer la préparation →</button>':'<p>Le planning validé correspond à la dernière version finale publiée.</p>'+uxButton('Consulter le planning','planning')))+
      card((d.config.name||'Beauregard')+' '+(d.config.year||''),'<p>'+done+(done===1?' étape terminée sur ':' étapes terminées sur ')+steps.length+'</p><progress max="'+steps.length+'" value="'+done+'" aria-label="Avancement"></progress><p class="muted">Tu peux revenir sur chaque rubrique. Toute modification du planning nécessite un nouveau contrôle.</p>')+
      card('Parcours de l’administrateur',steps.map(function(s,i){return '<button class="workflow-row" data-page="'+s.page+'"><span class="step-number">'+(s.done?'✓':i+1)+'</span><span><b>'+esc(s.label)+'</b><small>'+esc(s.detail)+'</small></span><span class="badge '+(s.done?'good':'')+'">'+(s.done?'Terminé':'À faire')+'</span></button>';}).join(''));
    wireNav();
  }
  function adminModal(title,body,confirmLabel,onConfirm){
    var root=$('#modalRoot'),previous=document.activeElement;
    root.innerHTML='<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="uxDialogTitle" tabindex="-1"><div class="modal-head"><h2 id="uxDialogTitle">'+esc(title)+'</h2><button class="button secondary" id="uxClose" aria-label="Fermer">✕</button></div>'+body+'<div class="modal-actions"><button class="button secondary" id="uxCancel">Annuler</button>'+(confirmLabel?'<button class="button primary" id="uxConfirm">'+esc(confirmLabel)+'</button>':'')+'</div></section></div>';
    function close(){root.innerHTML='';if(previous&&previous.isConnected)previous.focus({preventScroll:true});}
    $('#uxClose').onclick=close;$('#uxCancel').onclick=close;
    var dialog=root.querySelector('.modal');dialog.focus();
    dialog.onkeydown=function(e){if(e.key==='Escape'){e.stopPropagation();close();}if(e.key==='Tab'){var els=Array.from(dialog.querySelectorAll('button,input,select,textarea,a[href]')).filter(function(x){return !x.disabled;});var first=els[0],last=els[els.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
    if(confirmLabel)$('#uxConfirm').onclick=function(){onConfirm(close,this);};
  }
  function currentForm(f,d,id){return !f.deleted && f.personId===id && (!f.edition||String(f.edition)===String(d.config.year));}
  function formPending(){
    const d=state.data;
    if(state.role!=='benevole'||!d?.config?.formOpen||!(d.config.formSlots||d.shifts)?.some(s=>!s.deleted&&s.active!==false&&!s.brunch))return false;
    const id=selfPersonId();
    if((state.authRole!=='admin'&&d.config.formReceived) || submittedForm(d,id) || d.responseStats?.receivedIds?.includes(id))return false;
    return formAccepting(d.config);
  }
  function showActions(c,d){
    const pub=RunnerPlanning.latest(d),r=pub?.reviews?.[selfPersonId()],rows=[];
    if(formPending())rows.push(['Compléter ton formulaire de disponibilités','form','Prioritaire',d.config.closeAt]);
    if(r&&!r.sentAt)rows.push([Object.values(r.days).some(x=>x.changed)?'Confirmer une modification de ton planning':'Valider ton planning '+(pub.mode==='draft'?'provisoire':'définitif'),'review',r.urgent?'Urgent':'À faire',pub.deadline]);
    (d.messages||[]).filter(m=>!m.deleted && (m.requiresAck||m.ackRequired||m.priority==='Important'||m.priority==='Urgent')&&!m.publicationId && !(d.reads||[]).some(a=>a.messageId===m.id && a.personId===selfPersonId())).forEach(m=>rows.push([m.title,'messages',m.priority||'Important',m.to]));
    if(state.role==='referent'){
      const todo=(state.testMode?RunnerPlanning.requests(d):d.config.runnerRequests||[]).filter(x=>!x.handledAt);
      if(todo.length)rows.push(['Traiter les demandes de planning ('+todo.length+')','track','À faire']);
    }
    if(!rows.length)return;
    const box=document.createElement('section');box.className='card br-actions';box.innerHTML='<h2>Tes actions à effectuer</h2>'+rows.map(([label,where,priority,limit])=>'<p><button class="button secondary" data-action-link="'+esc(where)+'">'+esc(label)+'</button> '+esc(priority)+(limit?' · '+esc(new Date(limit).toLocaleDateString('fr-FR')):'')+'</p>').join('');
    c.prepend(box);box.onclick=e=>{const b=e.target.closest('[data-action-link]');if(!b)return;const dest=b.dataset.actionLink;if(['review','track'].includes(dest)){state.reviewPage=dest;go('planning');}else go(dest);};
  }
  function runnerDialog(title,body,confirm,fn){
    adminModal(title,'<form id="runnerDialogForm">'+body+'</form>',confirm,(close,b)=>{
      const f=$('#runnerDialogForm');if(!f.reportValidity())return;
      submitTask(b,()=>Promise.resolve(fn(f)).then(close));
    });
    $('#runnerDialogForm').onsubmit=e=>{e.preventDefault();$('#uxConfirm').click();};
  }
  function publicationReview(mode){
    const pub=RunnerPlanning.latest(state.data),stage=mode==='draft'?'provisoire':'définitif';
    const checks=state.data.config.runnerChecks||[],red=checks.filter(i=>i.level==='red');
    const warnings=checks.filter(i=>i.level==='orange');
    if(red.length){
      adminModal('Planning à corriger','<p>Corrige ces points avant de publier.</p><ul>'+red.map(i=>'<li>'+esc(i.text)+'</li>').join('')+'</ul>','Compris',close=>close());
      return;
    }
    const work=state.data.config.runnerDraft||state.data;
    const candidate={...state.data,assignments:work.assignments,rotations:work.rotations,publications:pub?[pub]:[]};
    let recipients=[];
    try{
      const draft=RunnerPlanning.publish({...candidate,config:{...candidate.config}},{id:selfPersonId()},{mode,baseId:pub?.id||''},'apercu',new Date(appNow()).toISOString(),RunnerDuties.source(candidate));
      recipients=draft.affectedIds;
    } catch(error){notice(error.message,'error');return;}
    const summary='<details><summary>Destinataires ('+recipients.length+')</summary><ul>'+recipients.map(id=>'<li>'+esc(personLabel(id))+'</li>').join('')+'</ul></details>';
    const alerts=warnings.length?'<fieldset><legend>Alertes à examiner</legend><ul>'+warnings.map(i=>'<li>'+esc(i.text)+'</li>').join('')+'</ul><label class="runner-inline"><input type="checkbox" required name="acceptAlerts"><span>J’ai vérifié ces alertes et je les accepte.</span></label></fieldset>':'';
    runnerDialog('Publier le planning '+stage,alerts+summary+(state.testMode?'<p>Mode test. Aucune demande ne sera envoyée.</p>':'<p>Les bénévoles concernés recevront leur demande de validation.</p>')+'<label>Date limite de réponse<input name="deadline" type="datetime-local"></label><label>Relance automatique avant la limite<select name="hours"><option value="0">Désactivée</option><option value="24">24 heures avant</option><option value="48">48 heures avant</option></select></label><label>Motif de la modification<textarea name="reason" maxlength="1000"></textarea></label>',
      'Publier le planning '+stage,f=>onlineAction('publish',{mode,baseId:pub?.id||'',acceptedChecks:f.elements.acceptAlerts?.checked?warnings.map(i=>i.id):[],draftRevision:state.data.config.draftRevision||state.data.config.runnerDraft?.revision,deadline:f.deadline.value?new Date(f.deadline.value).toISOString():'',reminderHours:Number(f.hours.value),reason:f.reason.value}));
  }
  function renderPlanning(c,d){
    if(state.role==='admin'&&state.reviewPage==='work'){renderWorkingPlanning(c,d);dutyPanel(c,d);c.insertAdjacentHTML('afterbegin',uxButton('Gérer les brunchs','brunches'));wireNav();const b=document.createElement('button');b.className='button secondary';b.textContent='Voir le planning publié et le suivi';b.onclick=()=>{state.reviewPage='track';render();};c.prepend(b);return;}
    RunnerPlanningUI.mount(c,d,{esc,period,notice,testMode:state.testMode,role:state.role,me:selfPersonId(),act:onlineAction,page:state.reviewPage||'all',filter:state.reviewFilter,
      setFilter:f=>state.reviewFilter=f,setPage:p=>{state.reviewPage=p;saveScreen();},day:friendlyDay,dialog:runnerDialog,
      openOnce:(id,fn)=>{
        if(state.openingReview===id||(!state.testMode&&(!navigator.onLine||state.slow||state.networkIssue)))return;
        state.openingReview=id;
        fn().catch(e=>{if(!networkFailure(e))notice(e.message,'error');})
          .finally(()=>{if(state.openingReview===id)state.openingReview='';});
      },
      management:host=>{
        const pub=RunnerPlanning.latest(d),box=document.createElement('section');box.className='card';
        const work=state.role==='admin',stage=!pub?'En préparation':d.config.validated?d.config.phase||'Planning publié':'En cours de correction';
        box.innerHTML='<h3>Gestion du planning</h3><p>'+esc(stage)+'</p>'+(work?'<button class="button secondary" data-work>Ouvrir le planning de travail</button>':'')+'<button class="button secondary" data-draft>Modifier une affectation en brouillon</button>'+
          ((!pub||pub.mode==='draft')?'<button class="button secondary" data-publish="draft">Publier le planning provisoire</button>':'')+'<button class="button primary" data-publish="final">Publier le planning définitif</button>';host.append(box);
        if(work){
          dutyPanel(host,d);
          box.insertAdjacentHTML('beforeend',uxButton('Gérer les brunchs','brunches'));
          box.querySelector('[data-page="brunches"]').onclick=()=>go('brunches');
        }
        if(work)box.querySelector('[data-work]').onclick=()=>{state.reviewPage='work';render();};
        box.querySelector('[data-draft]').onclick=()=>editDraft(d);
        box.querySelectorAll('[data-publish]').forEach(b=>b.onclick=()=>publicationReview(b.dataset.publish));
      }});
  }
  function editDraft(d){
    const choose=(state.testMode||state.role==='admin')?state.data:d.config.runnerDraft||{}, assignments=choose.assignments||[],rotations=choose.rotations||[];
    const rows=rotations.concat(assignments.filter(a=>!rotations.some(r=>r.personId===a.personId&&r.shiftId===a.shiftId))).filter(a=>!d.people.some(p=>p.id===a.personId&&p.role==='referent'));
    if(!rows.length){notice('Prépare les premières affectations dans le planning de travail.','info');return;}
    runnerDialog('Modifier une affectation en brouillon','<label>Affectation<select name="row" required>'+options(rows,'',x=>[x.shiftId,personLabel(x.personId),x.role,x.start,x.end].filter(Boolean).join(' · '))+'</select></label><label>Bénévole<select name="person" required>'+options(activeRows(d,'people').filter(p=>p.role!=='referent'),'',x=>personLabel(x.id))+'</select></label><label>Poste<select name="role"><option>Conducteur</option><option>Chargeur</option><option>À affecter</option></select></label><label>Véhicule<select name="vehicle"><option value="">Sans véhicule</option>'+options(activeRows(d,'vehicles'),'',v=>v.letter||v.plate||v.id)+'</select></label>','Enregistrer le brouillon',f=>onlineAction('runnerEditDraft',{id:f.row.value,personId:f.person.value,role:f.elements.role.value,vehicleId:f.vehicle.value,base:choose.revision||d.config.draftRevision}));
    const f=$('#runnerDialogForm');f.row.onchange=()=>{const x=rows.find(x=>x.id===f.row.value);f.person.value=x.personId;f.elements.role.value=x.role||'À affecter';f.vehicle.value=x.vehicleId||'';};f.row.onchange();

  }
  function draftSignature(d){
    try{return AdminUX.signature(RunnerDuties.source(d));}catch(e){return '';}
  }
  function renderWorkingPlanning(c,d){
    if(['benevole','referent'].includes(state.role)&&!AdminUX.latest(d)){c.innerHTML='<p>Le planning n’est pas encore publié.</p>';return;}
    var admin=state.role==='admin',cfg=d.config||{},pub=AdminUX.latest(d),valid=!!cfg.validated,same=!!(pub&&AdminUX.signature(pub.snapshot||{})===draftSignature(d));
    var checks=checksCurrent()?state.planningChecks:null,accepted=cfg.checksAccepted||[],blocking=checks&&checks.some(function(x){return x.level==='red'||x.level==='orange'&&!accepted.some(function(a){return a.id===x.id;});});
    var intro='';
    if(admin){
      var action=!activeRows(d,'assignments').length?uxButton('Construire une simulation','simulations'):!valid&&!activeRows(d,'rotations').length?'<button class="button primary" data-plan="rotations">Répartir les postes Conducteur / Chargeur</button>':valid?(pub&&same?'<button class="button primary" data-plan="reopen">Préparer une correction</button>':'<button class="button primary" data-plan="publish">Vérifier puis publier</button>'):checks&&!blocking?'<button class="button primary" data-plan="validate">Valider le planning</button>':'<button class="button primary" data-plan="checks">Contrôler le planning</button>';
      intro=card('Prochaine action','<p class="badge">'+(valid?(pub&&same?'Planning publié et validé':'Planning validé · publication à vérifier'):'Planning de travail · non validé')+'</p><p>Simulation → postes → contrôle → validation → publication</p>'+action+'<details><summary>Autres actions</summary><div class="toolbar">'+uxButton('Revenir à la simulation','simulations')+(valid?'<button class="button secondary" data-plan="reopen">Rouvrir les modifications</button>':'<button class="button secondary" data-plan="rotations">Recalculer les postes</button><button class="button secondary" data-plan="checks">Relancer les contrôles</button>')+'</div></details>');
      if(checks)intro+=card('Résultats des contrôles',checks.map(function(x,i){return describeCheck(x,i)+(x.level==='orange'&&x.id&&!accepted.some(function(a){return a.id===x.id;})?'<button class="button secondary" data-accept-check="'+esc(x.id)+'">Accepter cette alerte</button>':'');}).join('')||'<p>Aucune anomalie détectée. Tu peux valider le planning.</p>');
      if(!valid)intro+='<details class="card" id="assignmentEditor"><summary>Ajouter ou modifier une affectation</summary><form id="assignmentForm" class="form-grid"><input type="hidden" name="id"><label>Bénévole<select name="personId">'+options(AdminUX.people(d).filter(p=>p.role!=='referent'),'',function(p){return personLabel(p.id);})+'</select></label><label>Créneau<select name="shiftId">'+options(activeRows(d,'shifts'),'',function(s){return friendlyDay(s.date)+' · '+s.id+' · '+s.start+'–'+s.end;})+'</select></label><button class="button primary">Enregistrer l’affectation</button></form></details>';
    }
    var shifts=activeRows(d,'shifts').slice().sort(function(a,b){return String(a.date).localeCompare(String(b.date))||(['benevole','referent'].includes(state.role)?period(a)[0]-period(b)[0]:simShiftOrder(a)-simShiftOrder(b));}),rows=activeRows(d,'assignments'),days=Array.from(new Set(shifts.map(function(s){return s.date;}))).sort();
    var dayPick=state.planDay&&days.includes(state.planDay)?state.planDay:(days.find(function(x){return x>=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date(appNow()));})||days[days.length-1]);
    state.planDay=dayPick;
    var board=days.map(function(date){var columns=shifts.filter(function(s){return s.date===date;});return '<details class="card plan-day'+(date!==dayPick?' mobile-day-hidden':'')+'" open><summary>'+esc(friendlyDay(date))+'</summary><div class="planning-columns">'+columns.map(function(s){var members=rows.filter(function(a){return a.shiftId===s.id;});return '<section class="planning-column"><header><h3>'+esc(['benevole','referent'].includes(state.role)?(s.name||s.id):s.id)+'</h3><p>'+esc(RunnerDuties.special(s.id)?dutyTime(s):s.start+'–'+s.end)+'</p><span class="badge">'+members.length+(s.target?' / '+s.target:'')+' personnes</span></header>'+members.map(function(a){return '<article class="assignment-card"><b>'+esc(personLabel(a.personId))+'</b>'+activeRows(d,'rotations').filter(function(r){return r.personId===a.personId&&r.shiftId===s.id;}).map(function(r){return '<small>'+esc(r.start+'–'+r.end+' · '+r.role)+'</small>';}).join('')+(admin&&!valid?'<div class="toolbar"><button class="button secondary" data-assignment-edit="'+esc(a.id)+'">Modifier</button><button class="button danger" data-assignment-remove="'+esc(a.id)+'">Retirer</button></div>':'')+'</article>';}).join('')+(members.length?'':'<p class="muted">Aucune affectation</p>')+'</section>';}).join('')+'</div></details>';}).join('');
    var status='';if(admin&&pub){var audience=pub.affectedIds||(pub.snapshot&&pub.snapshot.people||AdminUX.people(d)).map(function(p){return p.id;}),read=audience.filter(function(id){return !!pub.reviews?.[id]?.openedAt||(d.reads||[]).some(function(r){return r.messageId==='publication-'+pub.id&&r.personId===id;});}),reports=(d.deliveries||[]).filter(function(r){return r.publicationId===pub.id||r.reviewPublication===pub.id&&r.kind==='publication';});status=card('Suivi de la version '+pub.number,'<p>'+read.length+' / '+audience.length+' prises de connaissance · '+reports.filter(function(r){return r.status==='Envoyé';}).length+' emails envoyés</p><p class="muted">Une prise de connaissance n’est pas une acceptation du planning.</p><details><summary>Voir le détail par personne</summary>'+audience.map(function(id){var r=reports.find(function(r){return r.personId===id;});return listRow(personLabel(id),(r?r.status:'Envoi non renseigné')+' · '+(read.includes(id)?'A pris connaissance':'Lecture en attente'),'');}).join('')+'</details>');}
    c.innerHTML=(admin?organiseSteps('planning'):'')+intro+(pub&&pub.mode==='draft'?'<p class="notice">Planning provisoire</p>':'')+(days.length?'<div class="planning-tools"><button class="quiet-button" id="printPlanning">Imprimer le planning</button></div><nav class="day-carousel" aria-label="Journées du planning">'+days.map(function(date){return '<button type="button" data-plan-day="'+esc(date)+'" aria-pressed="'+(date===dayPick)+'" class="day-chip'+(date===dayPick?' active':'')+'">'+esc(friendlyDay(date))+'</button>';}).join('')+'</nav>':days.length?'<label class="mobile-day-picker">Journée<select id="planningDay">'+days.map(function(date){return '<option value="'+esc(date)+'"'+(date===dayPick?' selected':'')+'>'+esc(friendlyDay(date))+'</option>';}).join('')+'</select></label>':'')+(board||empty('Aucun créneau','Prépare les créneaux avant de construire le planning.'))+status;
    var print=$('#printPlanning');if(print)print.onclick=function(){window.print();};
    document.querySelectorAll('[data-plan-day]').forEach(function(b){b.onclick=function(){state.planDay=b.dataset.planDay;render();};});
    var chosen=c.querySelector('.day-chip.active');if(chosen&&chosen.parentElement)chosen.parentElement.scrollLeft=Math.max(0,chosen.offsetLeft-chosen.parentElement.offsetLeft-30);
    wireManagement();wireNav();var daySelect=$('#planningDay');if(daySelect)daySelect.onchange=function(){state.planDay=this.value;render();};
  }
  var unsaved=false;
  function markClean(){unsaved=false;var b=$('#unsavedStatus');if(b)b.hidden=true;}
  function canLeave(){if(!unsaved)return true;if(!window.confirm('Des modifications ne sont pas enregistrées. Quitter et les abandonner ?'))return false;markClean();return true;}
  function installUX(){
    document.addEventListener('input',function(e){if(e.target.closest('#pageContent form, #pageContent .form-grid')&&!e.target.closest('#formTracking')){unsaved=true;var b=$('#unsavedStatus');if(b)b.hidden=false;}});
    document.addEventListener('change',function(e){if(e.target.closest('#pageContent form, #pageContent .form-grid')&&!e.target.closest('#formTracking')){unsaved=true;var b=$('#unsavedStatus');if(b)b.hidden=false;}});
    document.addEventListener('click',function(e){var b=e.target.closest('[data-team],[data-person],[data-creneaux],[data-concerts],[data-setup],[data-shift],[data-concert],[data-new-shift],[data-new-concert],#vehiclesBack');if(b&&unsaved&&!canLeave()){e.preventDefault();e.stopImmediatePropagation();}},true);
    window.addEventListener('beforeunload',function(e){if(unsaved||busyCount||writeBusy){e.preventDefault();e.returnValue='';}});
    var status=$('#mobileSyncStatus');if(status&&!$('#showSyncDetails')){status.insertAdjacentHTML('beforeend','<button id="showSyncDetails" class="quiet-button">Voir les envois</button>');$('#showSyncDetails').onclick=function(){go('syncstatus');};}
    var sync=$('#syncMobile');if(sync)sync.onclick=function(){syncNow();};
    var dismiss=$('#dismissNotice');if(dismiss)dismiss.onclick=function(){$('#appNotice').classList.add('hidden');};
  }
  function teamTools(c,d){
    var tools=document.createElement('details');tools.className='card team-tools';tools.innerHTML='<summary>Outils de préparation de l’équipe</summary><div class="toolbar"><button class="button secondary" id="importTeam">Importer un CSV</button><button class="button secondary" id="manageGroups">Gérer les groupes</button></div><p class="muted">'+AdminUX.people(d).filter(function(p){return !p.email;}).length+' fiche(s) sans email.</p><button class="button secondary" id="checkTeam">Marquer l’équipe vérifiée</button>';var anchor=c.querySelector('.team-list');if(anchor)anchor.before(tools);else c.append(tools);
    $('#checkTeam').onclick=function(){submitTask(this,function(){return onlineAction('config',{equipe_verifiee:true});});};
    $('#importTeam').onclick=function(){
      adminModal('Importer des bénévoles','<p>Ajout de nouvelles fiches uniquement. Les doublons sont ignorés. Colonnes : Nom, Prénom, Email, Téléphone ; facultatives : Rôle, Boîte de vitesses, Groupe.</p><input id="teamCSV" type="file" accept=".csv,text/csv"><div id="csvResult" role="status"></div>','Importer les nouvelles fiches',function(close,b){var data=state.csvImport||[];if(!data.length){notice('Choisis un CSV contenant de nouvelles fiches.','error');return;}submitTask(b,async function(){var done=0;try{for(var p of data){await putRow('people',p);done++;state.csvImport=data.slice(done);}close();notice(done+' fiches importées. Vérifie leurs contraintes.','success');}catch(e){$('#csvResult').textContent=done+' fiches ajoutées. '+e.message;throw e;}});});
      state.csvImport=[];$('#teamCSV').onchange=async function(){try{var f=this.files[0];if(!f)return;if(f.size>2*1024*1024)throw Error('CSV limité à 2 Mo.');var candidates=AdminUX.parseCSV(await f.text()),seen=new Set();var names=(state.data.people||[]).map(function(p){return (p.firstName+'|'+p.lastName).toLocaleLowerCase('fr');});state.csvImport=candidates.filter(function(p){var key=(p.firstName+'|'+p.lastName).toLocaleLowerCase('fr');if(names.includes(key)||seen.has(key)||(p.email&&(state.data.people||[]).some(function(x){return String(x.email||'').toLowerCase()===p.email.toLowerCase();})))return false;seen.add(key);p.id='p-'+Transport.requestId().slice(0,8);return true;});$('#csvResult').innerHTML='<p>'+state.csvImport.length+' nouvelles fiches · '+(candidates.length-state.csvImport.length)+' doublons ignorés</p><ul>'+state.csvImport.map(function(p){return '<li>'+esc(p.firstName+' '+p.lastName+' — '+(p.email||'Email manquant'))+'</li>';}).join('')+'</ul>';}catch(e){state.csvImport=[];$('#csvResult').textContent=e.message;}};
    };
    $('#manageGroups').onclick=function(){var ps=AdminUX.people(state.data),groups=Array.from(new Set(ps.map(function(p){return p.mandatoryGroupId;}).filter(Boolean)));adminModal('Gérer un groupe indivisible','<p>Choisis un groupe existant ou saisis un nom. Coche tous ses membres. Les personnes décochées seront retirées de ce groupe.</p><label>Groupe existant<select id="uxGroupSelect"><option value="">Nouveau groupe</option>'+groups.map(function(g){return '<option>'+esc(g)+'</option>';}).join('')+'</select></label><label>Nom du groupe<input id="uxGroupName" maxlength="48"></label><div class="group-members">'+ps.map(function(p){return '<label class="check"><input type="checkbox" name="uxGroupMember" value="'+esc(p.id)+'"><span>'+esc(personLabel(p.id))+(p.mandatoryGroupId?' · '+esc(p.mandatoryGroupId):'')+'</span></label>';}).join('')+'</div><p>Pour dissoudre un groupe existant, décoche tous ses membres puis enregistre.</p>','Enregistrer le groupe',function(close,b){var name=$('#uxGroupName').value.trim(),old=$('#uxGroupSelect').value,ids=checkedIds('[name="uxGroupMember"]');if(!name){notice('Indique le nom du groupe.','error');return;}if(!old&&groups.includes(name)){notice('Sélectionne ce groupe dans la liste avant de le modifier.','error');return;}var changes=ps.filter(function(p){return ids.includes(p.id)||old&&p.mandatoryGroupId===old;});submitTask(b,async function(){var done=0;try{for(var p of changes){await putRow('people',{id:p.id,mandatoryGroupId:ids.includes(p.id)?name:''});done++;}close();notice('Groupe mis à jour : '+ids.length+' membres.','success');}catch(e){notice(done+' fiches mises à jour avant interruption. '+e.message,'error');throw e;}});});$('#uxGroupSelect').onchange=function(){$('#uxGroupName').value=this.value;var g=this.value;document.querySelectorAll('[name="uxGroupMember"]').forEach(function(x){x.checked=!!g&&ps.find(function(p){return p.id===x.value;}).mandatoryGroupId===g;});};
    };
  }
  function reviewFormsSend(ids,button){
    if(!canLeave())return;
    if(!ids.length){notice('Coche au moins une personne.','error');return;}
    var ps=ids.map(function(id){return state.data.people.find(function(p){return p.id===id;});}).filter(Boolean);
    adminModal('Vérifier les destinataires','<p>'+ps.length+' personnes sélectionnées, y compris celles masquées par le filtre.</p><ul>'+ps.map(function(p){return '<li>'+esc(personLabel(p.id)+' — '+(p.email||'Email manquant'))+'</li>';}).join('')+'</ul><details><summary>Voir le mail pour '+esc(ps[0].firstName)+'</summary><pre class="mail-preview">'+esc(AdminUX.formMail(state.data.config,ps[0]))+'</pre><p>Modèle du script sauvegardé ; le serveur effectue l’envoi.</p></details>','Envoyer à ces personnes',function(close,b){submitTask(b,function(){return onlineAction('sendForms',{people:ids}).then(function(){close();notice('Envoi traité. Vérifie les éventuels échecs dans le suivi.','success');});});});
  }
  function enhanceSimulation(){
    if(state.role!=='admin')return;
    var host=$('#pageContent'),sim=activeRows(state.data,'simulations').slice().sort(function(a,b){return String(b.at||'').localeCompare(String(a.at||''));})[0];if(!sim||!host.querySelector('[data-sim-reset]'))return;
    var undo=document.createElement('button');undo.className='button secondary';undo.textContent='Annuler le dernier déplacement';undo.disabled=!(state.simUndo&&state.simUndo[sim.id]&&state.simUndo[sim.id].length);host.querySelector('[data-sim-reset]').before(undo);
    undo.onclick=function(){var rows=state.simUndo[sim.id].pop();state.simDrafts[sim.id]=rows;try{(state.testMode?function(){}:localStorage.setItem.bind(localStorage))('bg_sim_draft_'+sim.id,JSON.stringify(rows));}catch(e){notice('Stockage indisponible : garde cette page ouverte.','error');}render();};
    host.querySelectorAll('[data-sim-person]').forEach(function(b){var select=document.createElement('select');select.className='sim-destination';select.setAttribute('aria-label','Déplacer '+personLabel(b.dataset.simPerson)+' vers un créneau');select.innerHTML='<option value="">Déplacer vers…</option>'+activeRows(state.data,'shifts').filter(function(s){return s.date===b.dataset.simDate;}).sort(function(a,b){return simShiftOrder(a)-simShiftOrder(b);}).map(function(s){var count=simulationDraft(sim).filter(function(a){return a.shiftId===s.id;}).length;return '<option value="'+esc(s.id)+'" '+(s.id===b.dataset.simSource?'disabled':'')+'>'+esc(s.id+' · '+s.start+'–'+s.end+' · '+count+' personnes')+'</option>';}).join('');b.parentElement.append(select);select.onchange=function(){if(!this.value)return;state.simPick={id:sim.id,personId:b.dataset.simPerson,source:b.dataset.simSource,date:b.dataset.simDate};var target=Array.from(host.querySelectorAll('.sim-shift-column')).find(function(x){return x.dataset.simShift===select.value;});if(target)target.moveSim();};});
  }

  installDemoTransport();
  installUX();

  var loginForm = $("#loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = $("#loginError");
      if(!navigator.onLine){
        err.textContent='Une connexion est nécessaire pour ouvrir une nouvelle session.';
        return;
      }
      err.textContent = "Connexion…";
      if (BOOT && BOOT.start) BOOT.start();
      Transport.login($("#accessCode").value, ($("#operatorName") || {}).value || "", $("#rememberMe").checked)
        .then(function (out) {
          if (!out || !out.user) throw new Error("Réponse de connexion incomplète.");
          state.user = out.user;
          state.authRole = out.user.role || "benevole";state.role=state.authRole;
          err.textContent = "";
          $("#accessCode").value="";state.version=0;state.data=null;
          return Transport.sync(state.version,state.authRole||state.role);
        })
        .then(function (bundle) {
          if(!bundle)return;
          state.data = mergeBundle(bundle);
          state.version = (bundle && bundle.version) || 0;
          state.lastSyncAt=Date.now();saveLocal();
          bootDone();
          start();
          return refreshPending();
        })
        .then(function () { if(state.retryablePending||state.received)return syncNow(); })
        .catch(function (x) {
          var msg = (x && x.message) || "Connexion impossible";
          err.textContent = msg;
          bootFail(msg);
        });
    });
  }

  window.addEventListener('runner-session-ended',()=>endSession(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && state.user){if(!Transport.token())endSession(true);else if(!state.testMode)syncNow();}});
  setInterval(()=>{if(state.user&&!Transport.token())endSession(true);},15000);
  window.logout=()=>endSession(false);
  function endSession(forced) {
    document.querySelector('#runnerReception')?.close();
    if(!forced&&!canLeave())return;
    if(!forced&&state.pending&&!window.confirm('Des actions attendent encore leur envoi. La déconnexion supprimera les données de consultation ; les actions resteront liées à ce compte. Continuer ?'))return;
    resetSync();
    clearTimeout(notice.t);
    if(reliefCleanup){reliefCleanup();reliefCleanup=null;}
    reliefPaused=reliefPosts=false;
    state.terrainShift='';state.vehicleId='';state.fleetFromShift='';localTerrain=[];closeNavDrawer();
    if(typeof RunnerAlerts!=='undefined')RunnerAlerts.end();
    state.sessionExpires=null;
    viewMemory={};renderedView='';reliefBoard={};fleetPending={};state.fleetFromShift='';
    try{sessionStorage.removeItem(updateReturnKey);sessionStore().removeItem(resumeKey);}catch(_){}
    $('#noticeText').textContent='';
    $('#appNotice').classList.add('hidden');
    $('#refTraining')?.remove();state.testMode=false;demoBackup=null;state.adminVehicleView=false;
    try { if(!forced)Transport.logout().catch(function () {}); } catch (e) {}
    document.querySelectorAll('dialog[open]').forEach(x=>x.close());$('#modalRoot').replaceChildren();$('#pageContent').replaceChildren();$('#rememberMe').checked=false;state.reviewPage='';state.openingReview='';state.pending=0;reliefPending=[];markClean();
    state.user = null; state.data = null;state.version=0;state.authRole='';state.role=''; state.personId = "";
    state.shiftMode = ""; state.shiftId = ""; state.concertMode = ""; state.concertId = "";
    state.open = "";state.planDay="";state.formStarted='';state.reviewPage='';state.reviewFilter='';state.openingReview='';
    try { localStorage.removeItem(CACHE_KEY);sessionStorage.removeItem(CACHE_KEY); } catch (e) {}
    Transport.setToken("");
    state.syncError = "";
    var s = $("#appShell"); if (s) s.classList.add("hidden");
    showLogin();
    var ac = $("#accessCode"); if (ac) ac.value = "";
  };

  window.navigate = go;

  // Une seule synchronisation, y compris au retour en ligne. L'interface lit
  // toujours le dernier lot reçu, même si le réseau mobile ne répond plus.
  var syncFlight=null,syncTimer=null,activeSync=null,activeRead=null,failures=0,nextRetry=0;
  function resetSync(){
    clearTimeout(syncTimer);
    activeSync?.abort();activeSync=activeRead=null;syncFlight=null;state.syncReturn='';
    failures=nextRetry=0;
    Object.assign(state,{syncing:false,slow:false,networkIssue:false,received:0,
      retryablePending:0,blocked:0,lastSyncAt:0,syncError:''});
  }
  function scheduleSync(ms){
    clearTimeout(syncTimer);
    if(!state.user||state.testMode||!navigator.onLine)return;
    syncTimer=setTimeout(()=>{syncTimer=null;syncNow();},ms);
  }
  function applySync(bundle,rows,userId){
      if(bundle.user && bundle.user.id!==userId){endSession(true);return;}
      const roleChange=bundle.user?.role && bundle.user.role!==state.authRole;
      const nextEdition=bundle.config?.year && String(bundle.config.year)!==String(state.data.config.year);
      if(roleChange||nextEdition){
        // Ne pas réutiliser une sélection ou des informations privées de l'ancien espace.
        document.querySelectorAll('dialog[open]').forEach(x=>x.close());
        $('#modalRoot').replaceChildren();closeNavDrawer();markClean();
        viewMemory={};renderedView='';reliefBoard={};state.adminVehicleView=false;
        state.reviewPage=state.reviewFilter=state.personId=state.vehicleId=state.planDay=state.editFormPerson='';
        state.shiftMode=state.concertMode=state.open='';reliefPaused=false;
        state.user=bundle.user;state.authRole=state.role=bundle.user.role;
        state.data=mergeBundle(bundle);state.version=bundle.version;state.lastSyncAt=Date.now();
        saveLocal();start();return;
      }
      var previous={data:state.data,user:state.user,version:state.version,at:state.lastSyncAt};
      state.data=mergeBundle(bundle);state.user=state.data.user;
      rows.filter(function(r){return r.authorId===userId&&(r.state==='pending'||r.state==='blocked');}).forEach(function(r){
        if(!r.collection)return;
        if(r.action==='remove')state.data[r.collection]=(state.data[r.collection]||[]).filter(function(x){return x.id!==r.entityId;});
        else state.data[r.collection]=(state.data[r.collection]||[]).filter(function(x){return x.id!==(r.value||{}).id;}).concat([r.value]);
      });
      state.version=bundle.version||state.version;state.lastSyncAt=Date.now();
      try{saveLocal();}catch(e){state.data=previous.data;state.user=previous.user;state.version=previous.version;state.lastSyncAt=previous.at;throw e;}
  }
  function networkFailure(e){
    return e.name==='TypeError'||e.name==='AbortError'||/ne répond pas|Réseau instable|HTTP_(408|429|5\d\d)|Failed to fetch|Réponse non JSON/.test(e.message||'');
  }
  function syncNow(){
    if(syncFlight)return syncFlight;
    if(state.testMode||!state.user||!state.role||!navigator.onLine){syncBadge();return Promise.resolve();}
    if(!Transport.token()){endSession(true);return Promise.resolve();}
    clearTimeout(syncTimer);syncTimer=null;
    const userId=state.user.id,token=Transport.token(),run=new AbortController();
    const current=()=>activeSync===run && state.user?.id===userId && !state.testMode && Transport.token()===token;
    activeSync=run;state.syncing=true;state.slow=false;state.networkIssue=false;syncBadge();
    let slowTimer;
    // Réarmer à chaque réponse pour distinguer un long lot d'un réseau muet.
    function watch(){
      clearTimeout(slowTimer);
      if(!current()||run.signal.aborted)return;
      if(state.slow){state.slow=false;syncBadge();}
      slowTimer=setTimeout(()=>{if(current()){state.slow=true;syncBadge();}},4000);
    }
    function failed(e){
      if(!current())return;
      state.syncError=String(e.message||e);
      state.networkIssue=networkFailure(e);
      // Décaler les téléphones pour qu'ils ne redémarrent pas tous ensemble.
      const delay=Math.min(60000,5000*2**Math.min(failures++,4));
      nextRetry=Date.now()+delay+Math.round(Math.random()*1200);
    }
    async function runSync(){
      watch();
      try{
        const result=await Queue.flush({authorId:userId,signal:run.signal,progress:watch,keepReceipts:true});
        if(!current()||run.signal.aborted)return;
        if(result?.networkError)throw Error('Réseau instable. Envois conservés.');
        // Ne pas effacer un envoi qui arriverait pendant le téléchargement.
        const receipts=(await Queue.list()).filter(r=>r.authorId===userId&&r.state==='received').map(r=>r.id);
        if(!current()||run.signal.aborted)return;
        if(receipts.length)await refreshPending();
        watch();
        const timeout=failures>=2?45000:failures?25000:14000;
        activeRead=run;
        const bundle=await Transport.sync(state.version,state.authRole||state.role,{signal:run.signal,timeout});
        if(activeRead===run)activeRead=null;
        const rows=await Queue.list();
        if(!current()||run.signal.aborted)return;
        if(!bundle||!Number.isFinite(Number(bundle.version)))throw Error('Réponse de synchronisation incomplète.');
        applySync(bundle,rows,userId);
        if(!current())return;
        if(receipts.length)await Queue.forgetReceipts(receipts);
        if(!current())return;
        state.syncError='';state.networkIssue=false;failures=nextRetry=0;
      }catch(e){if(!run.signal.aborted)failed(e);}
      finally{
        if(activeRead===run)activeRead=null;
        clearTimeout(slowTimer);
        if(current())await refreshPending().catch(failed);
      }
    }
    syncFlight=runSync().finally(()=>{
      if(activeSync!==run)return;
      const valid=current();
      activeSync=null;syncFlight=null;state.syncing=state.slow=false;syncBadge();
      if(!valid)return;
      if(run.signal.aborted){
        if(navigator.onLine)scheduleSync(150);
      }else if(state.networkIssue)scheduleSync(Math.max(100,nextRetry-Date.now()));
      else if(state.retryablePending&&!state.syncError)scheduleSync(100);
      if(boardContact===null&&!unsaved&&!reliefPaused&&!$('#modalRoot [role=dialog]')&&!document.activeElement?.matches('input,textarea,select')&&(state.page==='messages'||state.page==='form'&&state.data.config.formReceived||!document.querySelector('#pageContent form, .acc-body .form-grid')))render();
    });
    return syncFlight;
  }

  function scheduleSend(){
    // Un signalement n'attend pas la fin d'un téléchargement. Ne jamais
    // interrompre une écriture en cours pour en démarrer une autre.
    if(activeRead)activeRead.abort();
    else if(!syncFlight)scheduleSync(Math.max(100,Math.min(5000,nextRetry-Date.now())));
  }
  function terrainAction(action,payload){
    if(state.testMode)return demoAction(action,payload).then(function(out){markClean();return out;});
    if(!window.Queue)return Promise.reject(Error('Stockage des actions indisponible.'));
    return Queue.enqueue({action:action,payload:payload,opId:Transport.requestId()}).then(function(){
      markClean();return refreshPending();
    }).then(function(){scheduleSend();
      return {queued:true};
    });
  }
  function terrainSave(collection,row){
    var old=(state.data[collection]||[]).find(function(x){return x.id===row.id;});
    return terrainAction('save',{collection:collection,row:Object.assign({},old||{},row),baseVersion:old?old.version:0,baseRow:old||null});
  }
  function renderSyncStatus(c){
    if(state.testMode){c.innerHTML=card('Synchronisation','<p>Les données fictives restent sur cet écran de test.</p>');return;}
    c.innerHTML='<button type="button" class="button secondary" id="closeSyncDetails">‹ Fermer les détails</button>'+card('Version sur ce téléphone','<p id="syncSummary" style="white-space:pre-line"></p><p id="offlineAvailability">Vérification des fichiers déjà présents…</p><button class="button primary" id="syncChanges">Synchroniser les changements</button>')+card('Suivi des envois','<div id="pendingActions">Lecture du stockage local…</div><button class="button secondary" id="retryPending">Réessayer les actions bloquées</button>');
    if(runnerBuild && 'serviceWorker' in navigator){
      const box=$('#syncChanges');
      box.insertAdjacentHTML('afterend','<p class="muted">Runner · version '+esc(runnerBuild.replace(/^beauregard/,''))+'</p><button class="button secondary" type="button" id="checkRunnerUpdate">Vérifier les mises à jour</button><span id="buildStatus" role="status"></span>');
    }
    $('#closeSyncDetails').onclick=function(){go(state.syncReturn||(state.role==='admin'?'dashboard':'home'));};
    $('#syncChanges').onclick=()=>{if(navigator.onLine)syncNow();else notice('Pas de réseau. Runner réessaiera automatiquement à la reconnexion.','info');};
    syncBadge();
    var essential=['./index.html'].concat(Array.from(document.querySelectorAll('script[src],link[rel=stylesheet]')).map(function(x){return x.src||x.href;}));
    if(window.caches)Promise.all(essential.map(function(url){return caches.match(new URL(url,document.baseURI).href);})).then(function(results){var el=$('#offlineAvailability');if(!el)return;
      const local=readLocal();
      const ready=results.every(Boolean)&&navigator.serviceWorker?.controller&&local?.data?.user?.id&&local.data.user.id===state.user?.id&&
        local.uiVersion===4&&Transport.token()&&(!local.sessionExpires||local.sessionExpires===Transport.session()?.expires);
      el.textContent=ready?(sessionStore()===localStorage?
        'Prêt hors ligne sur cet appareil tant que ta session reste valide.':
        'Prêt hors ligne pour cette session. Garde Runner ouvert. Pour le rouvrir sans réseau, coche « Se souvenir de moi pendant 30 jours » à ta prochaine connexion sur ton téléphone personnel.'):
        'Préparation hors ligne incomplète. Ouvre Runner avec une connexion avant le festival.';}).catch(function(){var el=$('#offlineAvailability');if(el)el.textContent='Disponibilité hors réseau non vérifiable.';});
    else $('#offlineAvailability').textContent='Disponibilité hors réseau non vérifiable.';
    $('#retryPending').onclick=function(){Queue.retryBlocked().then(syncNow).catch(function(e){notice(e.message,'error');});};
    const host=$('#pendingActions');
    Queue.list().then(function(rows){
      if(!host?.isConnected)return;
      const own=rows.filter(r=>r.authorId===state.user?.id);
      $('#retryPending').hidden=!own.some(r=>r.state==='blocked');
      const labels={read:'Confirmation de lecture',save:'Enregistrement',incident:'Signalement',
        closeIncident:'Clôture de signalement',runnerRelief:'Relève',vehicleAvailability:'Disponibilité du véhicule',
        ack:'Confirmation de poste',remove:'Suppression'};
      host.innerHTML=own.map(function(r){
        const p=r.payload||{},v=(state.data.vehicles||[]).find(x=>x.id===p.vehicleId);
        const title=(p.type||labels[r.action]||'Modification')+(v?.letter?' · Navette '+v.letter:'');
        const status={pending:'En attente',received:'Reçu par le serveur',conflict:'Conflit à résoudre',blocked:'Envoi bloqué'}[r.state];
        const reason=r.state==='conflict'?'À faire arbitrer par l’organisation.':r.state==='blocked'?r.error:'';
        return listRow(title,new Date(r.at).toLocaleString('fr-FR')+(reason?' · '+reason:''),status);
      }).join('')||'<p>Aucune action en attente.</p>';
    }).catch(function(e){notice(e.message,'error');});
  }

  function tickRelief(){
    const t=$('.br-timer');if(!t||document.hidden)return;
    const min=Math.ceil((Number(t.dataset.start)-appNow())/60000);
    const msg=min>0?'Dans '+min+' min':'En cours';
    if(t.textContent!==msg){t.textContent=msg;t.classList.toggle('live',min<=0);}
  }
  setInterval(tickRelief,1000);
  function refreshClock(){tickRelief();if(state.user&&boardContact===null&&!document.activeElement?.matches('#findRunner')&&!unsaved&&['home','myshifts','terrain'].includes(state.page)&&!reliefPaused&&!document.querySelector('#modalRoot [role=dialog]')&&!document.hidden)render();}
  setInterval(refreshClock,30000);
  setInterval(()=>{if(state.user&&!state.testMode&&!document.hidden&&navigator.onLine&&!state.syncing&&Date.now()>=nextRetry&&!unsaved&&!reliefPaused&&!$('#modalRoot [role=dialog]')&&Date.now()-state.lastSyncAt>25000)syncNow();},30000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)refreshClock();});
  var sn = $("#syncNow");
  if (sn) sn.onclick = function () { syncNow(); };
  window.addEventListener('online',()=>{nextRetry=0;syncNow();});
  window.addEventListener('pageshow',e=>{if(e.persisted&&state.user&&!state.testMode)syncNow();});
  window.addEventListener('offline',function(){
    clearTimeout(syncTimer);syncTimer=null;
    activeSync?.abort();state.slow=false;syncBadge();
  });

  // La page reste en mémoire pendant qu'un lot complet s'installe en arrière-plan.
  const runnerBuild = new URL(document.currentScript?.src || location.href).searchParams.get('v') || '';
  const updateReturnKey = 'runner-reprise-interface';
  function resumeAfterUpdate(){
    try {
      const back = JSON.parse(sessionStorage.getItem(updateReturnKey) || 'null');
      sessionStorage.removeItem(updateReturnKey);
      if(!back || back.build!==runnerBuild || back.id!==state.user?.id || back.role!==state.role ||
         Date.now()-back.time>600000 || !NAV[state.role]?.some(item=>item[1]===back.page)) return;
      state.page=back.page;
      if(back.page==='planning' && ['mine','all','review','requests'].includes(back.tab)) state.reviewPage=back.tab;
    } catch(_) {}
  }
  function setupRunnerUpdates(){
    const banner=$('#runnerUpdate'), sw=navigator.serviceWorker;
    if(!banner || !sw || !runnerBuild) return;
    const hint=$('#updateHint'), apply=$('#applyUpdate');
    let ready='', deferred='', checking=null, registration=null;
    const status=text=>{const el=$('#buildStatus');if(el)el.textContent=text;};
    function announce(build){
      if(!build || build===runnerBuild){
        ready='';banner.hidden=true;
        return;
      }
      if(ready!==build)hint.textContent='';
      ready=build;
      banner.hidden=build===deferred;
      status('Nouvelle version disponible.');
    }
    function readActive(){
      const worker=sw.controller;
      if(!worker)return;
      const channel=new MessageChannel();
      const close=()=>channel.port1.close();
      const timer=setTimeout(close,4000);
      channel.port1.onmessage=e=>{
        clearTimeout(timer);close();
        if(worker===sw.controller && typeof e.data==='string')announce(e.data);
      };
      try{worker.postMessage({type:'RUNNER_BUILD'},[channel.port2]);}catch(_){clearTimeout(timer);close();}
    }
    function watch(reg){
      registration=reg;
      readActive();
      function installing(){
        const worker=reg.installing;
        if(!worker)return;
        status('Téléchargement de la mise à jour…');
        worker.addEventListener('statechange',()=>{
          if(worker.state==='activated')readActive();
          if(worker.state==='redundant' && !ready)status('Téléchargement interrompu. Ta version reste disponible.');
        });
      }
      reg.addEventListener('updatefound',installing);
      installing();
    }
    async function check(manual){
      if(manual)deferred='';
      if(ready)announce(ready);
      readActive();
      if(!navigator.onLine){if(manual)status('Hors ligne. Réessaie quand tu auras du réseau.');return;}
      if(checking || document.hidden)return;
      if(manual)status('Vérification en cours…');
      checking=(async()=>{
        try{
          if(!registration)watch(await sw.register('./sw.js',{updateViaCache:'none'}));
          else await registration.update();
          if(manual && !registration.installing && !registration.waiting && !ready)status('Ton application est à jour.');
          if(ready)announce(ready);
        }catch(_){if(manual)status('Vérification impossible. Réessaie avec du réseau.');}
        finally{checking=null;}
      })();
      return checking;
    }
    $('#deferUpdate').onclick=()=>{deferred=ready;banner.hidden=true;};
    apply.onclick=()=>{
      if(!ready || apply.disabled)return;
      if(!navigator.onLine){hint.textContent='Reconnecte-toi puis réessaie.';return;}
      if(state.testMode){hint.textContent='Quitte le mode test avant de mettre à jour.';return;}
      if(unsaved || $('#accessCode')?.value){hint.textContent='Termine ta saisie avant de mettre à jour.';return;}
      if(reliefPaused || document.querySelector('dialog[open], #modalRoot [role=dialog], .pub-ack-backdrop')){
        hint.textContent='Termine l’action en cours puis réessaie.';return;
      }
      if(busyCount || writeBusy || syncFlight || state.syncing || !$('#bootScreen')?.classList.contains('hidden')){
        hint.textContent='Un envoi est en cours. Réessaie dans un instant.';return;
      }
      // Le jeton, les réponses et la file hors ligne ne sont jamais effacés.
      try {
        if(state.user)sessionStorage.setItem(updateReturnKey,JSON.stringify({
          id:state.user.id,role:state.role,page:state.page,tab:state.reviewPage,build:ready,time:Date.now()
        }));
      }catch(_){}
      apply.disabled=true;
      hint.textContent='Ouverture de la nouvelle version…';
      location.reload();
    };
    sw.addEventListener('controllerchange',readActive);
    window.addEventListener('online',()=>check(false));
    window.addEventListener('pageshow',e=>{if(e.persisted)check(false);});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(false);});
    document.addEventListener('click',e=>{if(e.target.closest('#checkRunnerUpdate'))check(true);});
    setInterval(()=>{if(!document.hidden && navigator.onLine)check(false);},5*60*1000);
    check(false);
  }
  setupRunnerUpdates();


  async function restoreLogin(){
    try {
      await Transport.restoreLegacy();
      const token=Transport.token(), local=readLocal();
      if(!token){bootSkip();showLogin();return;}
      const cached=local?.data;
      if(local?.uiVersion===4 && cached?.config && cached.user?.id && NAV[cached.user.role] &&
         cached.user.role===(local.authRole||local.role) &&
         (!local.sessionExpires || local.sessionExpires===Transport.session?.()?.expires)){
        // Même cache qu'en mode hors ligne. Les actions locales priment sur l'ancien planning.
        state.data=cached;state.user=cached.user;state.authRole=state.role=cached.user.role;
        state.version=local.version||0;state.lastSyncAt=local.lastSyncAt||0;
        await refreshPending().catch(()=>{});
        if(Transport.token()!==token){bootSkip();showLogin();return;}
        bootSkip();start(true);
        if(navigator.onLine)syncNow();
        return;
      }
      if(!navigator.onLine){bootSkip();showLogin();return;}
      const bundle=await Transport.sync(0,'');
      if(Transport.token()!==token){bootSkip();showLogin();return;}
      state.data=mergeBundle(bundle);state.version=bundle.version;state.user=bundle.user;
      state.authRole=state.role=bundle.user.role;state.lastSyncAt=Date.now();saveLocal();
      bootDone();start(true);
      refreshPending().then(()=>{if(state.retryablePending)syncNow();}).catch(()=>{});
    } catch (e) {
      bootFail(String(e.message || e));
    }
  }
  restoreLogin();
})();
