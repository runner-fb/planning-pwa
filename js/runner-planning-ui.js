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
   if(page==='review'&&!r)page='mine';
   function team(sh){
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
     return Object.entries(groups).filter(x=>x[1].length).map(([k,v])=>'<p><b>'+k+'</b><br>'+v.join('<br>')+'</p>').join('');
   }
   function block(sh,open){return '<details class="card" '+(open?'open':'')+'><summary>'+e(ctx.day(sh.date)+' · '+sh.start+'–'+sh.end)+'</summary>'+team(sh)+'</details>';}
   function describe(rows){return rows.length?rows.map(s=>e(s.start+'–'+s.end)+' · '+s.segments.map(x=>e([x.start+'–'+x.end,x.role,x.vehicleLabel&&'Véhicule '+x.vehicleLabel].filter(Boolean).join(' · '))).join(', ')).join('<br>'):'Aucun créneau';}
   const slotLabel=id=>{const sh=snap.shifts.find(x=>x.id===id);return sh?[sh.name,sh.start+'–'+sh.end].filter(Boolean).join(' · '):id;};
   const stage=pub.mode==='draft'?'provisoire':'définitif',tabs=button('Mon planning','mine')+button('Planning général','all')+(r?button('Mes validations','review'):'')+(manager?button('Suivi des validations','track'):'');
   function review(){
     const entries=Object.entries(r.days),n=entries.filter(([,v])=>v.state!=='pending').length;
     return '<h2>'+(r.urgent&&!r.sentAt?'Ton planning a été modifié':'Ton planning '+stage)+'</h2><p>Vérifie tes créneaux et découvre avec qui tu vas travailler. Si quelque chose ne te convient pas, signale-le-nous directement.</p><p>'+n+' / '+entries.length+' journées examinées'+(r.sentAt?' · Réponses transmises':'')+'</p>'+
       entries.sort().map(([date,v])=>{
         const tag=attr('date',date),shifts=(v.after||[]).map(x=>snap.shifts.find(sh=>sh.id===x.shiftId)).filter(Boolean);
         return '<section class="card"><h3>'+e(ctx.day(date))+'</h3><p>'+({pending:'À valider',ok:'Validé',problem:'Problème signalé'}[v.state])+'</p>'+
         (v.changed?'<h4>Ancienne affectation</h4>'+describe(v.before)+'<h4>Nouvelle affectation</h4>'+describe(v.after)+(v.reason?'<p>'+e(v.reason)+'</p>':''):'')+shifts.map(sh=>block(sh,true)).join('')+(v.note?'<p>'+e(v.note)+'</p>':'')+
         (r.sentAt||v.locked?'':button(v.changed?'J’ai pris connaissance et je valide':'Je valide '+(shifts.length>1?'mes créneaux':'mon créneau'),'ok',tag,true)+button('Je souhaite signaler un problème','problem',tag))+'</section>';}).join('')+
       (!r.sentAt&&entries.length===n?button('Transmettre mes réponses','send','',true):'');
   }
   const statuses=['Validé','Problème signalé','Réponse partielle','Consulté','Non consulté'];
   function tracking(){
     const rows=Object.entries(pub.reviews||{}).sort((a,b)=>Number(!!b[1].urgent&&!b[1].sentAt)-Number(!!a[1].urgent&&!a[1].sentAt)),counts=statuses.map(st=>st+' ('+rows.filter(([,x])=>P.status(x)===st).length+')');
     return '<h2>Suivi des validations</h2><p>'+e(counts.join(' · '))+'</p>'+(rows.some(([,x])=>x.urgent&&!x.sentAt)?'<p>Modification urgente · '+rows.filter(([,x])=>x.urgent&&!x.sentAt).length+' confirmations attendues</p>':'')+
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
     host.innerHTML='<div class="runner-plan"><nav class="toolbar" aria-label="Vues du planning">'+tabs+'</nav><p>Planning '+stage+' · version '+e(pub.number)+(pub.deadline?' · réponse avant le '+e(new Date(pub.deadline).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})):'')+'</p><div data-body></div><p role="alert"></p></div>';
     const body=host.querySelector('[data-body]');
     if(page==='review')body.innerHTML=review();else if(page==='track'&&manager)body.innerHTML=tracking()+archive();else {
       const shifts=snap.shifts.filter(sh=>page==='all'||P.roster(snap,sh.id).includes(me)).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
       body.innerHTML=(page==='all'?'<label>Rechercher un bénévole<input type="search" data-search></label>':'')+'<section data-shifts></section>';
       const list=q=>{const visible=shifts.filter(sh=>!q || P.roster(snap,sh.id).some(id=>label(id).toLocaleLowerCase('fr').includes(q)));
         body.querySelector('[data-shifts]').innerHTML=visible.map(sh=>block(sh,false)).join('')||'<p>Aucun créneau correspondant.</p>';};
       list('');if(page==='all')body.querySelector('[data-search]').oninput=ev=>list(ev.target.value.trim().toLocaleLowerCase('fr'));
     }
     if(manager)ctx.management(body);
     const f=host.querySelector('[data-filter]');if(f)f.onchange=()=>{filter=f.value;ctx.setFilter(filter);draw();};
   }
   function respond(command,fields){return act('runnerReview',{publicationId:r.publicationId,revision:r.revision,command,...fields});}
   host.onclick=async ev=>{
     const b=ev.target.closest('[data-do]');if(!b||!host.contains(b)||b.disabled)return;
     const cmd=b.dataset.do,date=b.dataset.date,pid=b.dataset.person;
     b.disabled=true;
     try{
       if(['mine','all','review','track'].includes(cmd)){ctx.setPage(cmd);page=cmd;draw();if(r && !r.openedAt && role!=='admin')ctx.openOnce(r.publicationId,()=>respond('open',{}));return;}
       if(cmd==='problem'){
         const day=r.days[date],options=[...new Set(day.before.concat(day.after).map(x=>x.shiftId))];
         ctx.dialog('Signaler une difficulté','<label>Créneau<select name="shift"><option value="">Toute la journée</option>'+options.map(id=>'<option value="'+e(id)+'">'+e(slotLabel(id))+'</option>').join('')+'</select></label><label>Explique ta difficulté<textarea name="note" maxlength="1000" required>'+e(day.note||'')+'</textarea></label>',
           'Enregistrer',(f)=>respond('problem',{date,note:f.elements.note.value,shiftId:f.elements.shift.value}));return;
       }
       if(cmd==='ok'||cmd==='send')await respond(cmd,{date});
       if(cmd==='remind')await act('runnerRemind',{publicationId:pub.id,personId:pid||''});
       if(cmd==='resolve')await act('runnerResolve',{publicationId:pub.id,personId:pid,date,revision:pub.reviews[pid].revision});
     }catch(err){const alert=host.querySelector('[role=alert]');if(alert)alert.textContent=err.message;}finally{b.disabled=false;}
   };
   draw();
   if(r&&!r.openedAt && role!=='admin')ctx.openOnce(r.publicationId,()=>respond('open',{}));
 }
 root.RunnerPlanningUI={mount};
})(window);
