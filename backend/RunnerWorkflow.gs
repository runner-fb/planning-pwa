function runnerLegacySnapshot_(s,p) {
  const x=p && p.snapshot || {};
  return RunnerPlanning.snapshot({...x,people:x.people||s.people,shifts:x.shifts||s.shifts.filter(sh=>(x.assignments||[]).some(a=>a.shiftId===sh.id)),vehicles:x.vehicles||s.vehicles,missions:x.missions||s.missions});
}
function runnerMemberView_(s,u,view) {
  if(!['benevole','referent','admin'].includes(u.role)) return view;
  view.config.pushKey=runnerPushKey_();
  const pub=RunnerPlanning.latest(s);
  view.config.phase=pub?(s.config.validated?(pub.mode==='draft'?'Provisoire publié':pub.changeType==='correction'?'Définitif modifié':'Définitif publié'):'En cours de correction'):s.assignments.some(BG.active)?'Brouillon':'En préparation';
  view.forms=(view.forms||[]).filter(f=>runnerFormEdition_(f,s,f.personId));
  if(u.role==='referent')view.config.runnerDraft=runnerDraft_(s);
  if(u.role==='admin')view.config.draftRevision=runnerDraft_(s).revision;
  if(u.role==='benevole') {
    view.people=view.people.map(person=>person.id===u.id ? person : {
      id:person.id,firstName:person.firstName,lastName:person.lastName,role:person.role,photo:person.photo,
      active:person.active,deleted:person.deleted,version:person.version
    });
    // Le formulaire réutilise le catalogue des horaires proposés, sans aucune affectation de travail.
    if(s.config.formOpen)view.config.formSlots=s.shifts.filter(BG.active).map(x=>({id:x.id,date:x.date,start:x.start,end:x.end,day:x.day,name:x.name,brunch:x.brunch}));
    view.shifts=pub?runnerLegacySnapshot_(s,pub).shifts.map(x=>({...x,version:pub.version})):[];
    view.access=view.access.filter(a=>a.personId===u.id);
    view.arbitrations=[];
  }
  if(!pub && u.role!=='admin'){view.publications=[];view.assignments=[];view.rotations=[];}
  if(pub && u.role!=='admin') {
    const snap=runnerLegacySnapshot_(s,pub);
    const safe={id:pub.id,edition:pub.edition,number:pub.number,mode:pub.mode,changeType:pub.changeType,reason:pub.reason,at:pub.at,deadline:pub.deadline,urgent:pub.urgent,version:pub.version,snapshot:snap};
    if(u.role==='referent')safe.affectedIds=pub.affectedIds;
    if(u.role==='benevole' && !pub.affectedIds?.includes(u.id))safe.reason='';
    safe.reviews=u.role==='referent'?(pub.reviews||{}):pub.reviews&&pub.reviews[u.id]?{[u.id]:pub.reviews[u.id]}:{};
    view.publications=[safe];
    view.assignments=snap.assignments.map(x=>({...x,version:pub.version}));
    view.rotations=snap.rotations.map(x=>({...x,version:pub.version}));
    // Les créneaux proposés dans le formulaire restent distincts des horaires publiés dans le planning.
  }
  if(u.role==='referent'||u.role==='admin'){
    // Les versions antérieures sont accessibles aux référents sans retransmettre les instantanés complets dans leur liste.
    view.config.runnerHistory=(s.publications||[]).filter(v=>!v.deleted&&(!v.edition||String(v.edition)===String(s.config.year))).map(v=>({
      number:v.number,mode:v.mode,at:v.at,author:v.author,reason:v.reason,events:v.responseHistory||[],
      problems:Object.entries(v.reviews||{}).flatMap(([personId,r])=>Object.entries(r.days||{}).filter(([,day])=>day.state==='problem').map(([date,day])=>({personId,date,shiftId:day.shiftId,note:day.note,handledAt:day.handledAt})))
    }));
    view.config.runnerEnvois=(s.deliveries||[]).filter(j=>j.reviewPublication===pub?.id&&j.reviewPublication).map(j=>({personId:j.personId,kind:j.kind,status:j.status,at:j.sentAt||j.at}));
  }
  if(u.role==='benevole') {
    const reply=runnerOwnSubmittedForm_(s,u.id);
    view.config.formReceived=!!reply;
    if(reply){
      // L’historique de la feuille est exposé uniquement au bénévole concerné.
      view.forms=[{...reply,id:reply.id||String(s.config.year)+'/'+u.id,version:reply.version||s.version}];
      const used=new Set((reply.choices||[]).flatMap(c=>[c.first,c.second]));
      if(!s.config.formOpen)view.config.formSlots=s.shifts.filter(sh=>used.has(sh.id)).map(sh=>({id:sh.id,date:sh.date,start:sh.start,end:sh.end,name:sh.name}));
    }
  }
  return view;
}
function runnerQueueReview_(s,pub,pid,kind,tag) {
  const id=[pub.id,pid,kind,tag||'initial'].join('/');
  if(s.deliveries.some(x=>x.id===id))return false;
  upsert_(s,'deliveries',{id,personId:pid,reviewPublication:pub.id,kind,status:'À envoyer',at:now_()});
  return true;
}
function runnerPublish_(s,u,d,op,source) {
  role_(u,['referent','admin']);
  if(!source && !s.config.validated) {
    const issues=controlesPlanningV2_({...s,assignments:s.assignments.filter(BG.active),rotations:s.rotations.filter(BG.active)});
    if(!s.assignments.some(BG.active)||issues.some(x=>x.level==='red'||x.level==='orange'&&!(s.config.checksAccepted||[]).some(a=>a.id===x.id)))throw Error('Le planning de travail nécessite un contrôle avant publication.');
    s.config.validated=true;
  }
  if(!source && d.draftRevision!==runnerDraft_(s).revision)throw Error('Le brouillon a changé. Actualise avant de publier.');
  const pub=RunnerPlanning.publish(s,u,d,op,now_(),source);
  pub.affectedIds.forEach(pid=>runnerQueueReview_(s,pub,pid,'publication'));
  if(pub.affectedIds.length)upsert_(s,'messages',{id:'publication-'+pub.id,title:pub.changeType==='correction'?'Ton planning a été modifié':'Ton planning '+(pub.mode==='draft'?'provisoire':'définitif')+' est disponible',body:'Retrouve les journées à examiner dans ton planning.',targets:{people:pub.affectedIds},active:true,urgent:pub.urgent,publicationId:pub.id});
  return {number:pub.number,mode:pub.mode,affectedCount:pub.affectedIds.length,emailsQueued:pub.affectedIds.length};
}
function runnerWorkflowAction_(s,u,action,d,op) {
  if(action==='runnerSubscribe')return runnerSubscribe_(s,u,d);
  if(action==='runnerEditDraft')return runnerEditDraft_(s,u,d);
  if(action==='publish')return runnerPublish_(s,u,d,op);
  const pub=RunnerPlanning.latest(s);
  if(!pub)throw Error('Aucun planning publié.');
  if(action==='runnerReview'){
    role_(u,['benevole','referent','admin']);
    const at=now_(),r=RunnerPlanning.respond(s,u,d,at);
    if(d.command!=='open') {
      pub.responseHistory=pub.responseHistory||[];
      pub.responseHistory.push({personId:u.id,publicationId:r.publicationId,revision:r.revision,at,command:d.command,date:d.date||'',note:d.command==='problem'?r.days[d.date].note:'',shiftId:d.shiftId||''});
    }
    touch_(s,pub);
    return {ok:true};
  }
  role_(u,['referent','admin']);
  if(pub.id!==d.publicationId)throw Error('La version affichée a changé.');
  if(action==='runnerResolve'){
    const review=pub.reviews[d.personId],day=review && review.days[d.date];
    if(!day || day.state!=='problem' || review.revision!==d.revision)throw Error('La remarque a changé.');
    day.handledAt=now_();day.handledBy=u.id;touch_(s,pub);return {ok:true};
  }
  if(action==='runnerRemind'){
    let count=0;
    for(const [pid,r] of Object.entries(pub.reviews||{})) {
      if((!d.personId || pid===d.personId) && !r.sentAt && !s.deliveries.some(j=>j.reviewPublication===pub.id&&j.personId===pid&&j.kind==='relance'&&String(j.at).slice(0,10)===now_().slice(0,10)) && runnerQueueReview_(s,pub,pid,'relance',now_().slice(0,10)))count++;
    }
    return {count};
  }
  throw Error('Action inconnue.');
}
function runnerReviewJobs_(s) {
  const current=RunnerPlanning.latest(s);if(!current)return;
  let dirtyState=false;
  const limit=Date.parse(current.deadline),now=Date.now();
  if(current.reminderHours && now<limit && now>=limit-current.reminderHours*3600000) {
    Object.entries(current.reviews||{}).forEach(([pid,r])=>{if(!r.sentAt && !s.deliveries.some(j=>j.reviewPublication===current.id&&j.personId===pid&&j.kind==='relance'&&String(j.at).slice(0,10)===now_().slice(0,10)) && runnerQueueReview_(s,current,pid,'relance','auto'))dirtyState=true;});
  }
  const dirty=s.deliveries.filter(j=>j.reviewPublication && j.status==='En cours' && Date.parse(j.startedAt)<now-600000);
  dirty.forEach(j=>{dirtyState=true;j.status='À vérifier';touch_(s,j);});
  for(const job of s.deliveries.filter(j=>j.reviewPublication && (j.status==='À envoyer'||j.status==='À réessayer'&&Date.parse(j.retryAt)<=now)).slice(0,5)) {
    dirtyState=true;
    const p=s.people.find(x=>x.id===job.personId),pub=s.publications.find(x=>x.id===job.reviewPublication),review=current.reviews&&current.reviews[job.personId];
    if(!runnerEnabled_(p) || !pub || !review || (job.kind==='relance' && review.sentAt) || (pub.reviews[job.personId]||{}).publicationId!==review.publicationId){job.status='Dépassé';continue;}
    const reminder=job.kind==='relance',stage=pub.mode==='draft'?'provisoire':'définitif',change=pub.changeType==='correction';
    const subject=reminder?'Pense à valider ton planning Borgar':change?'Ton planning Borgar a été modifié':'Ton planning '+stage+' Borgar est disponible !';
    const body='Salut '+p.firstName+' !\n\n'+(reminder?'Il reste des journées à examiner.':change?'Consulte ton ancienne et ta nouvelle affectation.':stage==='provisoire'?'Ton planning provisoire est disponible. Découvre ton équipe et vérifie tes créneaux.':'Ton planning définitif est disponible. Même si tu as validé le provisoire, vérifie cette nouvelle version.')+
      '\nPour chaque journée, valide tes créneaux ou signale une difficulté.'+(pub.deadline?'\nMerci de répondre avant le '+Utilities.formatDate(new Date(pub.deadline),'Europe/Paris','dd/MM/yyyy à HH:mm')+'.':'')+
      '\n\n'+s.config.appUrl.split('#')[0]+'#validation\n\nÀ très bientôt sur le festival !\nL’équipe Borgar';
    if(!runnerCanMail_(p.email)){job.status='Envoi bloqué';continue;}
    if(MailApp.getRemainingDailyQuota()<1){job.status='À réessayer';job.retryAt=new Date(now+3600000).toISOString();break;}
    job.status='En cours';job.startedAt=now_();touch_(s,job);save_(s);
    try {runnerSendEmail_(p.email,subject,body);job.status='Envoyé';job.sentAt=now_();}
    catch(e){job.status='À vérifier';}
    touch_(s,job);save_(s);
  }
  if(dirtyState)save_(s);
}
function runnerDraft_(s) {
  const clean=RunnerPlanning.snapshot(s);
  return {assignments:clean.assignments,rotations:clean.rotations,revision:hash_(JSON.stringify(clean))};
}
function runnerEditDraft_(s,u,d) {
  role_(u,['referent','admin']);
  if(d.base!==runnerDraft_(s).revision)throw Error('Le brouillon a changé. Actualise le planning.');
  const rotation=s.rotations.find(x=>BG.active(x)&&x.id===d.id);
  const a=rotation?s.assignments.find(x=>BG.active(x)&&x.shiftId===rotation.shiftId&&x.personId===rotation.personId):s.assignments.find(x=>BG.active(x)&&x.id===d.id);
  const person=s.people.find(x=>x.id===d.personId);
  if(!a||!runnerEnabled_(person))throw Error('Choisis une personne disponible.');
  const sh=s.shifts.find(x=>x.id===a.shiftId), nextRole=String(d.role||rotation?.role||a.role||'À affecter');
  if(!sh||!['Conducteur','Chargeur','À affecter','Référent'].includes(nextRole))throw Error('Créneau ou poste inconnu.');
  const vehicle=d.vehicleId?s.vehicles.find(v=>BG.active(v)&&!v.sourceReturned&&!v.breakdownAlert&&v.id===d.vehicleId):null;
  if(d.vehicleId&&(!vehicle||nextRole!=='Conducteur'))throw Error('Choisis un véhicule en service pour un conducteur.');
  if(nextRole==='Chargeur'&&(person.driverOnly||person.noLoader))throw Error('Cette personne ne peut pas assurer le chargement.');
  if(vehicle&&((person.forbidC3&&/C3/i.test(vehicle.model||''))||(person.gearbox==='Automatique'&&vehicle.gearbox==='Manuelle')))throw Error('Ce véhicule ne convient pas à ce conducteur.');
  if(person.id!==a.personId&&s.assignments.filter(BG.active).some(x=>x.personId===person.id&&(x.shiftId===a.shiftId||BG.overlap(sh,s.shifts.find(t=>t.id===x.shiftId)||{})>0)))throw Error('Cette personne travaille déjà sur ce créneau.');
  const begin=rotation?.start||sh.start,end=rotation?.end||sh.end, span=RunnerHandover.period({...sh,start:begin,end});
  if(vehicle && s.rotations.some(x=>{
    if(!BG.active(x)||x===rotation||x.vehicleId!==vehicle.id||x.role!=='Conducteur')return false;
    const slot=s.shifts.find(t=>t.id===x.shiftId);if(!slot)return false;
    const times=RunnerHandover.period({...slot,start:x.start||slot.start,end:x.end||slot.end});return times[0]<span[1]&&times[1]>span[0];
  }))throw Error('Le véhicule est déjà affecté à cette heure.');
  const rest=s.rotations.some(x=>BG.active(x)&&x.shiftId===a.shiftId&&x.personId===a.personId&&x!==rotation);
  if(person.id!==a.personId)upsert_(s,'assignments',{...a,id:rest?Utilities.getUuid():a.id,personId:person.id});
  upsert_(s,'rotations',{...rotation,id:rotation?.id||Utilities.getUuid(),personId:person.id,shiftId:sh.id,start:begin,end,role:nextRole,vehicleId:vehicle?.id||''});
  invalidatePlanning_(s);s.config.phase='En cours de correction';
  return {ok:true};
}
function runnerOwnSubmittedForm_(s,id) {
  const local=(s.forms||[]).find(f=>runnerFormEdition_(f,s,id) && (f.submittedAt || ['reçu','recu','validé','valide'].includes(String(f.status||'').trim().toLowerCase())));
  if(local)return local;
  if(!statistiquesReponsesSheet_(s).receivedIds.includes(String(id)))return null;
  const historic=simulationDepuisReponsesSheet_(s).forms.find(f=>runnerFormEdition_(f,s,id) && (f.submittedAt || f.status==='Reçu'));
  return historic || {personId:id,edition:s.config.year,status:'Reçu'};
}
function runnerFormEdition_(f,s,pid) {
  return f && !f.deleted && f.personId===pid && String(f.edition || s.runnerInitialEdition)===String(s.config.year);
}
function runnerPartners_(s,ids,pid) {
  const values=Array.from(new Set(Array.isArray(ids)?ids:[]));
  if(values.some(id=>id===pid||!s.people.some(p=>p.id===id&&runnerEnabled_(p))))throw Error('Choisis des bénévoles disponibles dans la liste.');
  return values;
}

function runnerFormDate_(value) {
  const text=String(value||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parts=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  return parts ? [parts[3],parts[2].padStart(2,'0'),parts[1].padStart(2,'0')].join('-') : '';
}
