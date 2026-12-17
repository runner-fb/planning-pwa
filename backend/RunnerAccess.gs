/* Le mode d'envoi est défini uniquement dans les propriétés du projet serveur. */
function runnerMailMode_() {
  const prop=PropertiesService.getScriptProperties();
  const mode=prop.getProperty('RUNNER_ENV');
  if (mode==='production' && prop.getProperty('RUNNER_MAIL_ENABLED')==='true') return mode;
  if (mode==='test' && prop.getProperty('RUNNER_TEST_SHEET_ID')===prop.getProperty('V2_SPREADSHEET_ID') &&
      prop.getProperty('RUNNER_TEST_SHEET_ID') && prop.getProperty('V2_SPREADSHEET_ID')!=='1lDjo1yA1WNsuih89lQSdTHYCkN193mwTRBdppnZmAvs') return mode;
  return 'off';
}
function runnerAddress_(value) {return String(value||'').trim().normalize('NFC').toLowerCase();}
function runnerCanMail_(to) {
  const address=runnerAddress_(to),mode=runnerMailMode_();
  if (!/^[^\s,;@<>]+@[^\s,;@<>]+\.[^\s,;@<>]+$/.test(address)) return false;
  return mode==='production' || (mode==='test' && (PropertiesService.getScriptProperties().getProperty('RUNNER_TEST_ADDRESSES')||'').split(',').map(runnerAddress_).includes(address));
}
function runnerSendEmail_(recipient,subject,body,options) {
  const msg=typeof recipient==='object'?{...recipient}:{...(options||{}),to:recipient,subject,body};
  if (!runnerCanMail_(msg.to) || msg.cc || msg.bcc) throw Error('Envoi désactivé pour ce destinataire.');
  MailApp.sendEmail(msg);
}
function runnerMac_(value) {
  const key=PropertiesService.getScriptProperties().getProperty('RUNNER_SECRET');
  if(!key || key.length<43) throw Error('La clé de génération doit être configurée.');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(value,key)).replace(/=+$/,'');
}
function runnerEnabled_(p) {return p && BG.active(p) && !['Désisté','Inactif'].includes(p.status);}
function runnerAccessAllowed_(s,p) {
  const a=s.access.filter(x=>x.personId===p.id);
  return runnerEnabled_(p) && (!a.length || a.some(x=>x.active && !x.deleted));
}
/* File uniforme : aucune adresse ni aucun code en clair dans le journal ou dans les demandes. */
function runnerRequestCode_(s,input) {
  const email=runnerAddress_(input.email);
  if (!email || email.length>254 || !runnerCanMail_(email)) return {received:true};
  const key=runnerMac_('mail/'+email),now=Date.now();
  s.codeRequests=(s.codeRequests||[]).filter(r=>r.time>now-86400000);
  const recent=s.codeRequests.filter(r=>r.key===key);
  if(s.codeRequests.filter(r=>r.time>now-600000).length>=50 || recent.length>=4 || recent.some(r=>r.time>now-600000)) return {received:true};
  s.codeRequests.push({id:Utilities.getUuid(),key,time:now,status:'waiting'});save_(s);
  return {received:true};
}
function runnerProcessCode_(s,req) {
  const matches=s.people.filter(p=>runnerAddress_(p.email) && runnerMac_('mail/'+runnerAddress_(p.email))===req.key);
  req.status='closed';
  if(matches.length!==1 || !runnerAccessAllowed_(s,matches[0]) || !runnerCanMail_(matches[0].email)) return;
  const person=matches[0];let code,digest;
  do {
    code=runnerMac_('code/'+req.id+'/'+Utilities.getUuid()).slice(0,20);
    digest=hash_(code);
  } while(s.access.some(a=>a.hash===digest || a.hash===hash_(code.toUpperCase())) || digest===s.vehicleHash || digest===PropertiesService.getScriptProperties().getProperty('V2_ADMIN_HASH'));
  // Le condensat de secours permet de récupérer un envoi accepté juste avant une interruption de sauvegarde.
  (s.codeRequests||[]).filter(r=>r.personId===person.id && r.pendingHash).forEach(r=>delete r.pendingHash);
  req.status='sending';req.personId=person.id;req.pendingHash=digest;save_(s);
  try {
    runnerSendEmail_(person.email,'Ton code de connexion – Application Beauregard',
      'Salut '+person.firstName+' !\n\nVoici ton nouveau code personnel de connexion à l’application des bénévoles Borgar du festival Beauregard.\n\nTon code : '+code+'\n\nTu peux dès maintenant accéder à l’application :\n'+s.config.appUrl+'\n\nSi tu avais déjà un code de connexion, celui-ci n’est désormais plus valable.\n\nCe code est personnel. Ne le communique à personne.\n\nÀ très bientôt sur le festival !\nL’équipe Borgar');
  } catch(e) {req.status='failed';delete req.pendingHash;audit_(s,{id:'SYSTEM',role:'system'},'code_mail_failed',{requestId:req.id});return;}
  runnerActivateCode_(s,req);
}
function runnerActivateCode_(s,req){
  const person=s.people.find(x=>x.id===req.personId),digest=req.pendingHash;
  if(!digest||!person||!runnerAccessAllowed_(s,person))return;
  s.access=s.access.filter(a=>a.personId!==person.id);
  s.access.push({personId:person.id,active:true,hash:digest,version:s.version+1});
  s.sessions=s.sessions.filter(session=>session.personId!==person.id);
  delete req.pendingHash;req.status='sent';audit_(s,{id:'SYSTEM',role:'system'},'code_renewed',{personId:person.id,requestId:req.id});
}
function runnerJobs() {
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try {
    if(runnerMailMode_()==='off')return;
    const s=load_();
    const waiting=(s.codeRequests||[]).filter(q=>q.status==='waiting' && q.time>Date.now()-3600000).slice(0,3);
    for(const q of waiting){runnerProcessCode_(s,q);save_(s);}
    runnerReviewJobs_(s);
    runnerPushJobs_(s);
  } finally {lock.releaseLock();}
}
function installRunnerJobs() {
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='runnerJobs'))ScriptApp.newTrigger('runnerJobs').timeBased().everyMinutes(1).create();
}
