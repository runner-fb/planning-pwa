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
})();
