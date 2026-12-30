/* Notifications Web Push — une seule invitation par installation. */
const RunnerAlerts=(()=>{
  'use strict';
  const labels={
    planning:['Planning','Publication, modification à valider et relance.'],
    messages:['Messages importants','Annonces à toute l’équipe et messages qui te concernent.'],
    shifts:['Avant mon shift','Environ 30 minutes avant le début prévu au planning définitif.'],
    vehicles:['Véhicules bloqués','Un contrôle non signé est inactif depuis 10 minutes.']
  };
  const button=document.getElementById('alertBell');
  const dialog=document.createElement('dialog');
  dialog.id='runnerAlerts';dialog.setAttribute('aria-labelledby','alertTitle');
  dialog.innerHTML=`<header><div><small>Sur cet appareil</small><h2 id="alertTitle">Notifications</h2></div>
    <button class="ra-close" aria-label="Fermer">×</button></header>
    <div id="ra-body"></div><p id="ra-feedback" role="status" aria-live="polite"></p>`;
  document.body.append(dialog);
  dialog.querySelector('.ra-close').onclick=()=>dialog.close();
  const body=dialog.querySelector('#ra-body'),feedback=dialog.querySelector('#ra-feedback');
  let context=null,sequence=0;
  // L’invitation est unique sur cette installation. Les choix restent propres au titulaire.
  const intro='runner-notifications-phone-v59';
  const marker='runner-notifications-v55';
  const prefKey=id=>'runner-device-prefs-v59:'+id;
  const get=key=>{try{return localStorage.getItem(key)||''}catch(_){return ''}};
  const set=(key,v)=>{try{if(v)localStorage.setItem(key,v);else localStorage.removeItem(key)}catch(_){}};
  const subscribed=()=>get(marker);
  // Le service worker doit pouvoir filtrer une livraison retardée même sans réseau.
  // Aucun code, identifiant de personne ou jeton de connexion dans ce cache.
  const generalKey='runner-general-v68';
  const bindingKey='runner-binding-v68';
  const generalOff=document.querySelector('#runnerGeneralOff');
  let writing=Promise.resolve();
  function storeBinding(binding,expires,general){
    set(generalKey,general?'1':'');set(bindingKey,binding||'');
    if(generalOff)generalOff.hidden=!general;
    const record=JSON.stringify({binding,expires:Date.parse(expires)||0,general});
    writing=writing.then(async()=>{
      if(!window.caches)return;
      const cache=await caches.open('runner-alerts-v68');
      await cache.put(new URL('./.runner-notifications',location.href),new Response(record));
    }).catch(()=>{});
    return writing;
  }
  if(generalOff){
    generalOff.hidden=!get(generalKey);
    generalOff.onclick=async()=>{
      generalOff.disabled=true;
      try{
        const sub=await (await managerPhone()).getSubscription();
        if(sub)await sub.unsubscribe();
        const key=get('runner-active-prefs-v68');
        if(key)set(key,'');
        set(marker,'');set('runner-active-prefs-v68','');
        await storeBinding('','',false);
      }catch(_){generalOff.textContent='Réessayer de désactiver les annonces';}
      finally{generalOff.disabled=false;}
    };
  }
  function hasSeen(id){
    if(get(intro)||get('runner-alerts-intro-v1:'+id)||subscribed()||window.Notification?.permission==='denied')return true;
    try{for(let i=0;i<localStorage.length;i++)if(localStorage.key(i)?.startsWith('runner-alerts-intro-v1:'))return true;}catch(_){}
    return false;
  }
  function remember(enabled,prefs,binding){
    if(!context)return;
    set(marker,enabled?context.expires:'');
    if(enabled&&prefs&&context.userId){
      set(prefKey(context.userId),JSON.stringify(prefs));
      set('runner-active-prefs-v68',prefKey(context.userId));
      if(binding)storeBinding(binding,context.expires,prefs.messages===true);
    }
    button.classList.toggle('ra-on',enabled);
  }
  function show(role,test,openFleet,userId){
    button.hidden=test||!['admin','referent','benevole'].includes(role);
    const expires=Transport.session?.()?.expires;
    if(button.hidden){context=null;if(dialog.open)dialog.close();return;}
    if(get(bindingKey)&&get('runner-active-prefs-v68')!==prefKey(userId))
      storeBinding(get(bindingKey),'',!!get(generalKey));
    context={role,openFleet,expires,userId};
    button.classList.toggle('ra-on',!!expires&&subscribed()===expires&&window.Notification?.permission==='granted');
    if(expires&&userId)restore(context);
  }
  let pendingRestore='',restored='',releaseDone=Promise.resolve();
  async function restore(owner){
    const prefs=get(prefKey(owner.userId));
    const key=owner.userId+'|'+owner.expires;
    if(!prefs&&subscribed()!==owner.expires||!navigator.onLine||!window.isSecureContext||window.Notification?.permission!=='granted'||pendingRestore===key||restored===key)return;
    const valid=()=>owner.expires===context?.expires&&owner.userId===context?.userId&&Transport.session()?.expires===owner.expires&&!dialog.open;
    pendingRestore=key;
    try{
      await releaseDone;if(!valid())return;
      const manager=await managerPhone();let sub=await manager.getSubscription();
      if(!valid())return;
      let info=await api('status',{endpoint:sub?.endpoint||''});
      if(!valid())return;
      if((!info.enabled||!info.binding)&&prefs){
        const previous=JSON.parse(prefs);
        const permitted=Object.fromEntries(Object.keys(info.prefs).map(k=>[k,previous[k]===true]));
        if(!Object.values(permitted).some(Boolean))return;
        if(!sub)sub=await subscribe(manager,info,null);
        if(!valid()||get(prefKey(owner.userId))!==prefs)return;
        info=await api('enable',{deviceAlerts:true,subscription:sub.toJSON(),prefs:permitted});
      }
      if(valid()&&info.enabled&&sub){remember(true,info.prefs,info.binding);restored=key;}
    }catch(_){/* Hors connexion, réessayer à la prochaine ouverture ou avec la cloche. */}
    finally{if(pendingRestore===key)pendingRestore='';}
  }
  async function subscribe(manager,info,sub){
    const raw=atob(info.publicKey.replace(/-/g,'+').replace(/_/g,'/'));
    const key=Uint8Array.from(raw,x=>x.charCodeAt(0)),old=sub?.options?.applicationServerKey;
    if(old&&String(new Uint8Array(old))!==String(key)){await sub.unsubscribe();sub=null;}
    return sub||await manager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  }
  window.addEventListener('online',()=>{if(context?.userId)restore(context);});
  const managerPhone=async()=>{
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg?.active||!reg.pushManager)throw Error('Ferme puis rouvre Runner pour terminer la mise à jour.');
    return reg.pushManager;
  };
  async function release(){
    const current=subscribed(),binding=get(bindingKey),general=!!get(generalKey);
    if(!current&&!binding)return;
    if(context&&current&&current!==context.expires)return;
    set(marker,'');button.classList.remove('ra-on');
    await storeBinding(general?binding:'','',general);
    try{
      const reg=await navigator.serviceWorker.getRegistration();
      const list=await reg?.getNotifications?.();
      for(const n of list||[])if(n.tag?.startsWith('runner-')&&!n.data?.general)n.close();
      if(!general&&!subscribed()){
        const sub=await reg?.pushManager?.getSubscription();
        if(sub&&!subscribed())await sub.unsubscribe();
      }
    }catch(_){}
  }
  function end(){
    if(dialog.open)dialog.close();sequence++;restored='';releaseDone=release();context=null;
  }
  const iOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  const api=(command,data={})=>Transport.call('runnerPush',{command,...data},{timeout:32000});
  function message(text,error=false){
    feedback.textContent=text;feedback.classList.toggle('ra-error',!!error);
  }
  function help(text,retry){
    body.innerHTML='<p></p>';body.firstChild.textContent=text;
    if(retry){const b=document.createElement('button');b.textContent='Réessayer';body.append(b);b.onclick=()=>open()}
  }
  async function open(fleet=false){
    if(!context||button.hidden)return;
    const seq=++sequence,owner=context;
    const valid=()=>dialog.open&&sequence===seq&&context?.expires===owner.expires&&owner.expires===Transport.session()?.expires;
    if(!dialog.open)dialog.showModal();
    message('');body.innerHTML='<p role="status">Vérification de cet appareil…</p>';
    if(iOS()&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches)
      return help('Sur iPhone ou iPad, ouvre Runner dans Safari. Touche Partager, puis « Sur l’écran d’accueil ». Ouvre l’icône ajoutée et touche la cloche. iOS 16.4 ou plus récent est nécessaire.');
    if(!window.isSecureContext||!navigator.serviceWorker||!window.PushManager||!window.Notification)
      return help('Ce navigateur ne gère pas les notifications de Runner. Utilise un navigateur à jour ou ouvre l’application installée.');
    if(!navigator.onLine)return help('Reconnecte-toi pour gérer tes notifications.',true);
    try{
      const manager=await managerPhone();
      let sub=await manager.getSubscription();
      if(!valid())return;
      let info=await api('status',{endpoint:sub?.endpoint||'',fleet});
      if(!valid())return;
      const paint=()=>{
        if(!valid())return;
        const denied=Notification.permission==='denied';
        const enabled=info.enabled&&!!sub&&Notification.permission==='granted';
        remember(enabled,info.prefs,info.binding);
        const activeGeneral=!enabled&&!!sub&&!!get(generalKey);
        const keys=Object.keys(labels).filter(k=>Object.hasOwn(info.prefs,k));
        const count=info.blocked;
        body.innerHTML=`${fleet&&info.manager?`<section class="ra-fleet"><strong>${Number.isInteger(count)?count===0?'Plus aucun véhicule bloqué':count+' véhicule'+(count>1?'s bloqués':' bloqué'):'État du parc indisponible'}</strong>
         ${info.manager?'<button data-cmd="fleet">Ouvrir Réception véhicules</button>':''}</section>`:''}
         <p class="ra-state ${enabled?'active':''}">${denied?'Autorisations bloquées':enabled?'Notifications activées':activeGeneral?'Annonces générales uniquement':'Notifications désactivées'}</p>
         ${denied?'<p>Autorise les notifications de Runner dans les réglages de ton appareil ou du navigateur, puis rouvre ce panneau.</p>':`<fieldset><legend>Mes alertes</legend>${keys.map(k=>`<label>
           <span>${labels[k][0]}<small>${labels[k][1]}</small></span><input type="checkbox" name="${k}" ${info.prefs[k]?'checked':''}></label>`).join('')}</fieldset>
         <p class="ra-privacy">Après déconnexion, seules les annonces à toute l’équipe restent actives si tu as coché « Messages importants ».</p>
         <button data-cmd="save" ${enabled?'hidden':''}>${enabled?'Enregistrer mes choix':'Activer les notifications'}</button>
         ${enabled?'<button data-cmd="test" class="ra-outline">Tester sur cet appareil</button>':''}`}
         ${info.enabled||activeGeneral||denied&&sub?'<button data-cmd="off" class="ra-off">Désactiver sur cet appareil</button>':''}`;
        body.onchange=()=>{const save=body.querySelector('[data-cmd=save]');if(save)save.hidden=false;message('')};
        if(enabled&&info.status==='retry')message('Le dernier envoi a échoué. Un nouvel essai est prévu.',true);
      };
      paint();
      body.onclick=async e=>{
        const cmd=e.target.closest('button')?.dataset.cmd;
        if(!cmd||!valid())return;
        if(cmd==='fleet'){dialog.close();owner.openFleet();return}
        const prefs=Object.fromEntries([...body.querySelectorAll('input')].map(x=>[x.name,x.checked]));
        if(cmd==='save'&&!Object.values(prefs).some(Boolean))return message('Choisis au moins une alerte ou désactive les notifications.',true);
        const controls=body.querySelectorAll('input,button');
        controls.forEach(b=>b.disabled=true);
        try{
          if(cmd==='save'){
            // L'autorisation est demandée uniquement à la suite du geste de l'utilisateur.
            const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
            if(!valid())return;
            if(permission!=='granted'){paint();message('Aucune notification activée.',true);return}
            message('Enregistrement…');
            sub=await subscribe(manager,info,sub);
            if(!valid())return;
            info=await api('enable',{deviceAlerts:true,subscription:sub.toJSON(),prefs});
            if(!valid())return;
            paint();message('Tes choix sont enregistrés.');
          }else if(cmd==='test'){
            message('Envoi du test…');await api('test',{endpoint:sub.endpoint});
            if(valid())message('Test accepté par le service d’envoi. Vérifie les notifications de cet appareil.');
          }else if(cmd==='off'){
            message('Désactivation…');await api('disable');
            if(!valid())return;
            const deviceKey=get('runner-active-prefs-v68');
            if(deviceKey)set(deviceKey,'');
            set(prefKey(owner.userId),'');set('runner-active-prefs-v68','');
            await storeBinding('','',false);
            if(sub)await sub.unsubscribe().catch(()=>{});
            sub=null;info.enabled=false;paint();message('Les envois sont arrêtés sur cet appareil.');
          }
        }catch(error){
          if(valid())message(error.name==='NotAllowedError'?'Autorise les notifications dans les réglages de ton appareil.':error.message||'Envoi impossible. Réessaie.',true);
        }finally{controls.forEach(b=>b.disabled=false)}
      };
    }catch(error){if(valid())help(error.message||'Notifications indisponibles.',true)}
  }
  // La première ouverture se fait après identification, afin de proposer
  // uniquement les catégories correspondant au compte connecté.
  const offered=new Set();
  function welcome(userId){
    if(!userId||!context||button.hidden||dialog.open||!context.expires)return;
    const key=intro;
    if(offered.has(key)||hasSeen(userId)){set(intro,'seen');return;}
    if(document.querySelector('dialog[open],#modalRoot [role=dialog]'))return;
    const owner=context;
    const categories=owner.role==='admin'?'les messages importants et les contrôles de véhicules bloqués':
      'ton planning, les messages importants et les rappels de shift'+(owner.role==='referent'?' ainsi que les contrôles de véhicules bloqués':'');
    const onIOS=iOS()&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches;
    const explain=onIOS?'Sur iPhone ou iPad, ajoute d’abord Runner à ton écran d’accueil avec Safari. Ouvre ensuite l’icône et touche la cloche.':
      'Tu peux changer tes choix à tout moment avec la cloche près de ton nom.';
    message('');
    body.innerHTML=`<div class="ra-intro"><b>Recevoir les alertes sur cet appareil ?</b>
      <p>Choisis les notifications pour ${categories}.</p><p>${explain}</p></div>
      <button type="button" class="ra-choose">${onIOS?'Voir les instructions':'Choisir mes alertes'}</button>
      <button type="button" class="ra-later">Plus tard</button>`;
    body.onclick=null;body.onchange=null;
    body.querySelector('.ra-later').onclick=()=>dialog.close();
    body.querySelector('.ra-choose').onclick=()=>{if(context?.expires===owner.expires)open()};
    dialog.showModal();
    offered.add(key);
    try{localStorage.setItem(key,'seen')}catch(_){}
  }
  button.onclick=()=>open();
  return {show,open,end,welcome};
})();

