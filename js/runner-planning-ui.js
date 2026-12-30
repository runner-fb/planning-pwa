(function(root){
 'use strict';
 function mount(host,d,ctx){
   const {esc:e,me,role,act}=ctx, P=root.RunnerPlanning,pub=P.latest(d),manager=['admin','referent'].includes(role);
   const button=(label,action,attrs='',main=false)=>'<button type="button" class="button '+(main?'primary':'secondary')+'" data-do="'+action+'" '+attrs+'>'+e(label)+'</button>';
   const attr=(name,val)=>'data-'+name+'="'+e(val)+'"';
   if(!pub){host.innerHTML='<section class="card"><h2>Ton planning est en cours de préparation</h2><p>Nous te préviendrons par e-mail dès que ton planning provisoire sera disponible.</p></section>';if(manager)ctx.management(host);return;}
   const snap=P.snapshot(pub.snapshot||{}),r=pub.reviews&&pub.reviews[me],names=new Map(snap.people.map(p=>[p.id,[p.firstName,p.lastName].filter(Boolean).join(' ')]));
   const label=id=>names.get(id)||id,name=id=>id===me?'<strong class="me">'+e(label(id))+' · Moi</strong>':e(label(id));
   let page=ctx.page,filter=ctx.filter||'Tous';
   if(!['requests','review','track','all'].includes(page)||page==='track'&&!manager||role==='admin'&&page!=='track')page='all';
   if(page==='review'&&(!r||r.sentAt))page='requests';
   function team(sh){
     const peers=root.RunnerDuties.related(snap,sh);
     const own=rosterHTML(sh);
     return own+peers.map(other=>'<h4>'+e((root.RunnerDuties.special(other.id)?'Permanence':other.name==='Brunch'?'Brunch':'Équipe')+' · '+other.start+'–'+other.end)+'</h4>'+rosterHTML(other)).join('');
   }
   function rosterHTML(sh){
     const groups={'Conducteurs':[],'Chargeurs':[],'Référents':[],'Autres postes':[]};
     P.roster(snap,sh.id).forEach(id=>{
       const p=snap.people.find(x=>x.id===id)||{},rot=snap.rotations.filter(x=>x.personId===id && x.shiftId===sh.id);
       if(p.role==='referent')groups['Référents'].push(name(id));
       (rot.length?rot:snap.assignments.filter(x=>x.personId===id&&x.shiftId===sh.id)).forEach(x=>{
         const vehicle=snap.vehicles.find(v=>v.id===x.vehicleId);
         const row=(x.vehicleId?'Véhicule '+e(vehicle?vehicle.letter:x.vehicleId)+' · ':'')+name(id)+(rot.length>1?' ('+e(x.start+'–'+x.end)+')':'');
         const group=x.role==='Conducteur'?'Conducteurs':x.role==='Chargeur'?'Chargeurs':'Autres postes';
         if((group!=='Autres postes'||p.role!=='referent')&&!groups[group].includes(row))groups[group].push(row);
       });
     });
     return Object.entries(groups).filter(x=>x[1].length).map(([k,v])=>'<p><b>'+(sh.name==='Brunch'&&k==='Autres postes'?'Équipe du brunch':k)+'</b><br>'+v.join('<br>')+'</p>').join('');
   }
   function block(sh,open){return '<details class="card br-plan-shift" '+(open?'open':'')+'><summary>'+e((root.RunnerDuties.special(sh.id)?'Permanence référent · ':sh.name==='Brunch'?'Brunch · ':'')+ctx.day(sh.date)+' · '+sh.start+'–'+sh.end+(root.RunnerDuties.special(sh.id)?sh.start<'06:00'?' · début le lendemain matin':sh.end<sh.start?' · fin le lendemain':'':''))+(P.roster(snap,sh.id).includes(me)?'<span class="br-tag">Moi</span>':'')+'</summary>'+team(sh)+'</details>';}
   function describe(rows){const key=s=>(s.start<'06:00'?'1':'0')+s.start;return rows.length?rows.slice().sort((a,b)=>key(a).localeCompare(key(b))).map(s=>e(s.start+'–'+s.end)+' · '+s.segments.map(x=>e([x.start!==s.start||x.end!==s.end?x.start+'–'+x.end:'',x.role,x.vehicleLabel&&'Véhicule '+x.vehicleLabel].filter(Boolean).join(' · '))).join(', ')).join('<br>'):'Aucun créneau';}
   const slotLabel=id=>{const sh=snap.shifts.find(x=>x.id===id);return sh?[sh.name,sh.start+'–'+sh.end].filter(Boolean).join(' · '):id;};
   const stage=pub.mode==='draft'?'provisoire':'définitif',pending=!!r&&!r.sentAt;
   const tasks=ctx.testMode?P.requests(d):d.config.runnerRequests||[];
   const personal=tasks.filter(x=>x.personId===me);
   const open=tasks.filter(x=>!x.handledAt);
   const stamp=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
   function tabs(){
     const tab=(label,key)=>button(label,key,'aria-pressed="'+(page===key||key==='requests'&&page==='review')+'"');
     return tab('Planning général','all')+(role==='admin'?'':tab('Mes demandes','requests'))+(manager?tab('Suivi'+(open.length?' ('+open.length+')':''),'track'):'');
   }
   function requestRow(t,manage){
     const slot=t.date?ctx.day(t.date)+' · '+t.hours:'Planning général';
     return '<section class="br-ticket"><b>'+e((manage?label(t.personId)+' · ':'')+slot)+'</b><small>'+e('Version '+t.number+' · '+stamp(t.at))+'</small><p class="message-body">'+e(t.note)+'</p>'+
       (t.handledAt?'<small>Traitée le '+e(stamp(t.handledAt))+'</small>':manage?button('Marquer comme traitée','clearRequest',attr('person',t.personId)+' '+attr('request',t.id)+' '+attr('version',t.publicationId)):'<small>Envoyée · en attente de traitement</small>')+'</section>';
   }
   function requestList(){
     const issues=Object.entries(r?.days||{}).filter(([,v])=>v.state==='problem');
     return '<section class="card"><h2>Mes demandes</h2>'+
       (pending?'<p>Ta réponse au planning est encore attendue.</p>'+button('Terminer la validation','review','',true):r?.sentAt?'<p>Réponses transmises le '+e(stamp(r.sentAt))+'.</p>':'')+
       button('Signaler un problème','request','',!pending)+
       (issues.length||personal.length?'':'<p class="muted">Aucune demande pour le moment.</p>')+
       issues.map(([date,v])=>'<div class="br-ticket"><b>'+e(ctx.day(date)+(v.shiftId?' · '+slotLabel(v.shiftId):''))+'</b><p class="message-body">'+e(v.note)+'</p><small>'+(v.handledAt?'Traitée':r.sentAt||v.locked?'Problème signalé':'À transmettre avec tes réponses')+'</small></div>').join('')+
       personal.map(t=>requestRow(t,false)).join('')+'</section>';
   }
   function openRequest(){
     const mine=snap.shifts.filter(s=>P.roster(snap,s.id).includes(me));
     ctx.dialog('Signaler un problème','<label>Créneau concerné<select name="shift"><option value="">Demande générale</option>'+
       mine.map(s=>'<option value="'+e(s.id)+'">'+e((s.name==='Brunch'?'Brunch · ':'')+ctx.day(s.date)+' · '+s.start+'–'+s.end)+'</option>').join('')+
       '</select></label><label>Ta demande<textarea name="note" rows="3" maxlength="1000" required></textarea></label><p>Le référent recevra ta demande. Tes créneaux et tes réponses restent inchangés.</p>',
       'Envoyer ma demande',f=>act('runnerRequest',{publicationId:pub.id,shiftId:f.elements.shift.value,note:f.elements.note.value}).then(()=>ctx.notice('Ta demande a été envoyée aux référents.')));
   }
   function review(){
     const entries=Object.entries(r.days).sort(([a],[b])=>a.localeCompare(b));
     const todo=entries.filter(([,v])=>v.state==='pending');
     const done=entries.filter(([,v])=>v.state!=='pending');
     function dayCard([date,v]){
       const tag=attr('date',date),shifts=(v.after||[]).map(x=>snap.shifts.find(sh=>sh.id===x.shiftId)).filter(Boolean).sort((a,b)=>ctx.period(a)[0]-ctx.period(b)[0]);
       const editable=!r.sentAt&&!v.locked;
       const details=(v.changed?'<h4>Ancienne affectation</h4>'+describe(v.before)+'<h4>Nouvelle affectation</h4>'+describe(v.after)+(v.reason?'<p>'+e(v.reason)+'</p>':''):'')+
         shifts.map(sh=>block(sh,true)).join('')+(v.note?'<p class="message-body">'+e(v.note)+'</p>':'')+
         (editable?button(v.changed?'J’ai pris connaissance et je valide':'Je valide '+(shifts.length>1?'mes créneaux':'mon créneau'),'ok',tag,true)+button('Je souhaite signaler un problème','problem',tag):'');
       if(v.state==='pending')return '<section class="card review-todo" '+tag+'><h3>'+e(ctx.day(date))+'</h3><p>À valider</p>'+details+'</section>';
       return '<details class="review-done" '+tag+'><summary>'+e(ctx.day(date))+' · '+(v.state==='ok'?'Validé':'Problème signalé')+(editable?' · Modifier':'')+'</summary>'+details+'</details>';
     }
     return button('‹ Mes demandes','requests')+'<h2>'+(r.urgent&&!r.sentAt?'Ton planning a été modifié':'Ton planning '+stage)+'</h2>'+
       '<div data-review-progress tabindex="-1" role="status"><strong>'+done.length+' / '+entries.length+(entries.length===1?' jour traité':' jours traités')+'</strong>'+
       '<progress value="'+done.length+'" max="'+Math.max(entries.length,1)+'" aria-label="Jours traités"></progress>'+
       (todo.length?'<p>Vérifie chaque jour puis valide tes horaires ou signale un problème. Tu pourras revoir tes réponses avant de les transmettre.</p>':
       '<p>Tu as répondu pour chaque jour. Il te reste à transmettre tes réponses.</p>')+'</div>'+
       todo.map(dayCard).join('')+
       (done.length?'<details data-fold class="card review-recap"><summary>Revoir mes réponses ('+done.length+')</summary>'+done.map(dayCard).join('')+'</details>':'')+
       (!r.sentAt&&done.length&&!todo.length?button('Transmettre mes réponses','send','',true):'');
   }
   const statuses=['Validé','Problème signalé','Réponse partielle','Consulté','Non consulté'];
   function tracking(){
     const rows=Object.entries(pub.reviews||{}).sort((a,b)=>Number(!!b[1].urgent&&!b[1].sentAt)-Number(!!a[1].urgent&&!a[1].sentAt)),counts=statuses.map(st=>st+' ('+rows.filter(([,x])=>P.status(x)===st).length+')');
     return (tasks.length?'<section class="card"><h2>Demandes à traiter ('+open.length+')</h2>'+open.map(t=>requestRow(t,true)).join('')+(tasks.length>open.length?'<details><summary>Demandes traitées</summary>'+tasks.filter(t=>t.handledAt).map(t=>requestRow(t,true)).join('')+'</details>':'')+'</section>':'')+'<h2>Suivi des validations</h2><p>'+e(counts.join(' · '))+'</p>'+(rows.some(([,x])=>x.urgent&&!x.sentAt)?'<p>Modification urgente · '+rows.filter(([,x])=>x.urgent&&!x.sentAt).length+' confirmations attendues</p>':'')+
       '<label>Afficher<select data-filter>'+['Tous',...statuses,'Avec une remarque'].map(x=>'<option '+(x===filter?'selected':'')+'>'+x+'</option>').join('')+'</select></label>'+button('Relancer les réponses manquantes','remind')+
       rows.filter(([,x])=>filter==='Tous'||P.status(x)===filter||filter==='Avec une remarque'&&Object.values(x.days).some(v=>v.state==='problem')).map(([pid,x])=>{
         const issues=Object.entries(x.days).filter(([,v])=>v.state==='problem');
         return '<details class="card"><summary>'+e(label(pid)+' · '+(x.urgent&&!x.sentAt?'Urgent · ':'')+P.status(x))+'</summary><p>'+Object.values(x.days).filter(v=>v.state!=='pending').length+' / '+Object.keys(x.days).length+' journées examinées</p>'+
         issues.map(([date,v])=>'<p>'+e(ctx.day(date)+' · '+(v.shiftId?slotLabel(v.shiftId):'Toute la journée'))+'</p>'+describe(v.after)+'<p>'+e(v.note)+'</p>'+(v.handledAt?'<p>Traitée</p>':button('Marquer comme traitée','resolve',attr('person',pid)+' '+attr('date',date)))).join('')+(!x.sentAt?button('Relancer','remind',attr('person',pid)):'')+'</details>';}).join('');
   }
   function archive(){
     const history=(d.config.runnerHistory||[]).slice().reverse();
     const mail=d.config.runnerEnvois||[];
     return '<details class="card"><summary>Historique des versions</summary>'+history.map(v=>'<details><summary>'+e('Version '+v.number+' · '+(v.mode==='draft'?'provisoire':'définitif'))+'</summary><p>'+e([v.at?new Date(v.at).toLocaleString('fr-FR'):'',v.author&&label(v.author),v.reason].filter(Boolean).join(' · '))+'</p>'+v.problems.map(q=>'<p>'+e([label(q.personId),ctx.day(q.date),q.shiftId,q.note,q.handledAt?'Traitée':'À traiter'].filter(Boolean).join(' · '))+'</p>').join('')+(v.events||[]).map(ev=>'<p>'+e([new Date(ev.at).toLocaleString('fr-FR'),label(ev.personId),ev.date,({ok:'Validé',problem:'Difficulté signalée',send:'Réponses transmises'})[ev.command],ev.note].filter(Boolean).join(' · '))+'</p>').join('')+'</details>').join('')+'</details><details class="card"><summary>Envois de cette version</summary>'+mail.map(j=>'<p>'+e([label(j.personId),j.kind,j.status,new Date(j.at).toLocaleString('fr-FR')].join(' · '))+'</p>').join('')+'</details>';
   }
   function draw(){
     host.innerHTML='<div class="runner-plan"><nav class="toolbar" aria-label="Vues du planning">'+tabs()+'</nav><p>Planning '+stage+' · version '+e(pub.number)+(pub.deadline?' · réponse avant le '+e(new Date(pub.deadline).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})):'')+'</p><div data-body></div><p role="alert"></p></div>';
     const body=host.querySelector('[data-body]');
     if(page==='requests')body.innerHTML=requestList();else if(page==='review')body.innerHTML=review();else if(page==='track'&&manager)body.innerHTML=tracking()+archive();else {
       const shifts=snap.shifts.slice().sort((a,b)=>ctx.period(a)[0]-ctx.period(b)[0]);
       body.innerHTML='<label>Rechercher un bénévole<input type="search" data-search></label>'+'<section data-shifts></section>';
       const simplify=s=>s.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');const list=q=>{const visible=shifts.filter(sh=>!q || P.roster(snap,sh.id).some(id=>simplify(label(id)).includes(q)));
         body.querySelector('[data-shifts]').innerHTML=visible.map(sh=>block(sh,false)).join('')||'<p>Aucun créneau correspondant.</p>';};
       list('');body.querySelector('[data-search]').oninput=ev=>list(simplify(ev.target.value.trim()));
     }
     if(manager&&['all','track'].includes(page))ctx.management(body);
     const f=host.querySelector('[data-filter]');if(f)f.onchange=()=>{filter=f.value;ctx.setFilter(filter);draw();};
   }
   async function respond(command,fields){
     const progressBox=host.querySelector('[data-review-progress]');
     const controls=command==='open'?[]:[...host.querySelectorAll('[data-do=ok],[data-do=problem],[data-do=send]')];
     let result;
     try{
       controls.forEach(b=>b.disabled=true);
       if(controls.length&&progressBox)progressBox.setAttribute('aria-busy','true');
       result=await act('runnerReview',{publicationId:r.publicationId,revision:r.revision,command,...fields});
     }finally{
       controls.forEach(b=>b.disabled=false);
       if(controls.length&&progressBox)progressBox.removeAttribute('aria-busy');
     }
     if(command==='ok'||command==='problem'){
       // Ne déplacer le focus qu’après synchronisation, jamais sur une réponse encore à confirmer.
       requestAnimationFrame(()=>{
         const progress=host.querySelector('[data-review-progress]');
         if(!progress||host.querySelector('.review-todo[data-date="'+CSS.escape(fields.date)+'"]'))return;
         progress.focus({preventScroll:true});
         progress.scrollIntoView({block:'start',behavior:'instant'});
       });
     }
     return result;
   }
   host.onclick=async ev=>{
     const b=ev.target.closest('[data-do]');if(!b||!host.contains(b)||b.disabled)return;
     const cmd=b.dataset.do,date=b.dataset.date,pid=b.dataset.person;
     b.disabled=true;
     try{
       if(cmd==='request'){openRequest();return;}
       if(cmd==='clearRequest'){await act('runnerResolve',{personId:pid,publicationId:b.dataset.version,requestId:b.dataset.request});return;}
       if(['all','requests','review','track'].includes(cmd)){ctx.setPage(cmd);page=cmd;draw();if(r && !r.openedAt && role!=='admin')ctx.openOnce(r.publicationId,()=>respond('open',{}));return;}
       if(cmd==='problem'){
         const day=r.days[date],options=[...new Set(day.before.concat(day.after).map(x=>x.shiftId))];
         ctx.dialog('Signaler une difficulté','<label>Créneau<select name="shift"><option value="">Toute la journée</option>'+options.map(id=>'<option value="'+e(id)+'"'+(id===day.shiftId?' selected':'')+'>'+e(slotLabel(id))+'</option>').join('')+'</select></label><label>Explique ta difficulté<textarea name="note" maxlength="1000" required>'+e(day.note||'')+'</textarea></label>',
           'Enregistrer',(f)=>respond('problem',{date,note:f.elements.note.value,shiftId:f.elements.shift.value}));return;
       }
       if(cmd==='ok'||cmd==='send'){await respond(cmd,{date});if(cmd==='send')ctx.notice('Tes réponses ont bien été transmises.');}
       if(cmd==='remind')await act('runnerRemind',{publicationId:pub.id,personId:pid||''});
       if(cmd==='resolve')await act('runnerResolve',{publicationId:pub.id,personId:pid,date,revision:pub.reviews[pid].revision});
     }catch(err){const alert=host.querySelector('[role=alert]');if(alert)alert.textContent=err.message;}finally{b.disabled=false;}
   };
   draw();
   if(r&&!r.openedAt && role!=='admin')ctx.openOnce(r.publicationId,()=>respond('open',{}));
 }
 root.RunnerPlanningUI={mount};
})(window);
