(function(){
  'use strict';
  const get=id=>document.getElementById(id);
  const success='Si ton adresse e-mail correspond à un bénévole enregistré, tu vas recevoir ton nouveau code de connexion. Pense à vérifier tes courriers indésirables.';
  const recovery=get('runnerRecovery'),login=get('accessCode');
  get('runnerForgot').onclick=()=>{recovery.showModal();recovery.querySelector('input').focus();};
  recovery.querySelector('[data-close]').onclick=()=>recovery.close();
  recovery.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,button=f.querySelector('[type=submit]');
    button.disabled=true;const error=f.querySelector('[role=alert]');error.textContent='';
    try {
      await Transport.call('runnerRequestCode',{email:f.elements.email.value},{public:true});
      f.reset();recovery.close();get('loginError').textContent=success;login.focus();
    } catch(e){error.textContent='La demande n’a pas pu être transmise. Vérifie ta connexion puis réessaie.';}
    finally{button.disabled=false;}
  };
  const install=get('runnerInstall'),installButton=get('runnerInstallButton'),guide=get('runnerInstallGuide');
  const standalone=()=>window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ua=navigator.userAgent,ios=/iPad|iPhone|iPod/.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  let prompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;installButton.hidden=false;});
  installButton.onclick=async()=>{if(!prompt)return;const event=prompt;prompt=null;installButton.hidden=true;await event.prompt();const choice=await event.userChoice;if(choice.outcome==='accepted')done();};
  function done(){try{localStorage.setItem('runner-install-seen','1');}catch(e){}if(install.open)install.close();}
  get('runnerInstallSkip').onclick=done;install.addEventListener('cancel',done);window.addEventListener('appinstalled',done);
  if(!standalone() && !Transport.token()){
    let seen=false;try{seen=localStorage.getItem('runner-install-seen')==='1';}catch(e){}
    if(!seen){
      guide.textContent=/FBAN|FBAV|Instagram|; wv\)|GSA\//i.test(ua)?'Ouvre le menu de ta messagerie, puis choisis « Ouvrir dans le navigateur ».':ios?'Dans Safari, touche Partager puis « Sur l’écran d’accueil ». Si cette option manque, ouvre ce lien dans Safari.':/Android/i.test(ua)?'Dans le menu de ton navigateur, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».':'Tu peux utiliser Beauregard directement dans ton navigateur.';
      install.showModal();
    }
  }
})();
