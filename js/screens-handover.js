(function(root){
  'use strict';
  function mount(host,d,ctx){
    // Geler uniquement la copie affichée. Les choix du panneau réutilisent
    // le journal trié et le serveur revalide l’état à l’enregistrement.
    d={...d,terrain:Object.freeze([...(d.terrain||[])])};
    const H=root.RunnerHandover, now=ctx.now(), pair=H.boundary(d,now), e=ctx.esc;
    let dialog,focusFrom;
    const people=new Map((d.people||[]).map(p=>[p.id,p]));
    const name=id=>{const p=people.get(id);return p?[p.firstName,p.lastName].filter(Boolean).join(' '):(id||'À affecter');};
    const button=(text,action,primary=false)=>'<button type="button" class="button '+(primary?'primary':'secondary')+'" data-command="'+action+'">'+e(text)+'</button>';
    function close(){if(dialog){dialog.close();dialog.remove();dialog=null;ui.editing=null;ctx.resume();if(focusFrom&&focusFrom.isConnected)focusFrom.focus({preventScroll:true});}}
    function open(title,body,actions){
      if(!dialog){focusFrom=document.activeElement;dialog=document.createElement('dialog');dialog.className='runner-sheet';document.body.append(dialog);ctx.pause();dialog.addEventListener('cancel',ev=>{ev.preventDefault();close();});}
      dialog.innerHTML='<h2 id="reliefTitle">'+e(title)+'</h2>'+body+'<p role="alert"></p>'+button('Fermer','close');dialog.setAttribute('aria-labelledby','reliefTitle');
      dialog.onclick=async ev=>{const b=ev.target.closest('button[data-command]');if(!b||b.disabled||busy)return;
        if(b.dataset.command==='close'){close();return;}
        const fn=actions[b.dataset.command];if(!fn)return;
        b.disabled=true;try{await fn(b);}catch(err){if(dialog)dialog.querySelector('[role=alert]').textContent=err.message;}finally{b.disabled=false;}
      };
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
    }
    const ui=ctx.board||{};
    const drafts=ui.drafts??=new Map();
    let receiptTimer,busy=false;
    function finish(payload){
      if(busy)return;
      const data={...payload,at:new Date(ctx.now()).toISOString()};
      const current=H.boundary(d,ctx.now());
      if(!current||current.to.id!==pair.to.id)throw Error('La relève a changé. Ferme la fiche et actualise.');
      busy=true;
      return Promise.resolve().then(()=>ctx.save({...data,expected:H.expectations(d,data)})).then(result=>{
        for(const who of [data.incomingId,data.outgoingId,data.personId,data.exchangeId,ui.editing])drafts.delete(who);
        ui.receipt=null;
        if(result?.op&&['startDuty','handover'].includes(data.type)){
          const person=findRow(data.incomingId),former=findRow(data.outgoingId);
          const where=data.vehicleId?'sur '+letter(items.find(x=>x.v.id===data.vehicleId)):data.staffRole==='Référent'?'comme référent':'au chargement';
          const message=(person?.first||name(data.incomingId))+(former&&!data.releaseId&&former.group!=='left'?' remplace '+former.first:' prend son poste')+' '+where+'.';
          ui.receipt={until:Date.now()+12000,message,op:result.op,undo:{...data,type:'undo',undoGroup:result.op}};
        }
        close();ctx.refresh();
      }).finally(()=>{busy=false;});
    }
    function feedback(){
      const receipt=ui.receipt;
      if(!receipt||receipt.until<=Date.now())return;
      const delivered=H.effective(d.terrain).filter(t=>t.notificationId===receipt.op);
      if(!delivered.length)return;
      const p=receipt.undo;
      try{
        const data={...p,at:new Date(now).toISOString()};
        H.prepare(d,{id:'selection',role:'referent'},{...data,expected:H.expectations(d,data)},'aperçu');
      }catch{ui.receipt=null;return;}
      const flash=document.createElement('aside');
      flash.className='rp-feedback';flash.setAttribute('role','status');
      flash.innerHTML='<span>'+e(receipt.message)+(delivered.some(t=>t.pendingState)?'<small>À synchroniser</small>':'')+'</span>'+
        '<button type="button">Annuler</button>';
      host.append(flash);
      const undo=flash.querySelector('button');
      undo.onclick=async()=>{
        if(undo.disabled||busy||dialog||ui.receipt!==receipt)return;
        undo.disabled=true;
        try{await finish(p);}catch(err){
          flash.querySelector('span').textContent=err.message;undo.hidden=true;
        }
      };
      receiptTimer=setTimeout(()=>{if(ui.receipt===receipt)ui.receipt=null;flash.remove();},Math.max(0,receipt.until-Date.now()));
    }
    if(!pair){host.innerHTML='<article class="card"><h2>Relève en direct</h2><p>La prochaine relève s’ouvre 30 minutes avant le début du créneau.</p>'+button('Changements de poste','posts')+'</article>';host.querySelector('button').onclick=ctx.posts;return close;}
    const {from,to}=pair, boundary=H.period(to)[0],events=H.effective(d.terrain),vehicles=(d.vehicles||[]).filter(v=>!v.deleted);
    const members=sh=>sh?H.members(d,sh.id).map(id=>({id,st:H.state(d,id,sh.id,sh===from?boundary-1:boundary)})):[];
    const outs=members(from),ins=members(to);
    const items=H.vehicleReliefs(d,pair,now), counts=H.totals(items);
    const completed=items.filter(x=>!x.blocked&&x.done&&!x.pending);
    const anomalies=items.filter(x=>x.blocked||x.issue||x.stopped);
    const ordinary=items.filter(x=>!x.blocked&&!x.issue&&!x.stopped&&(!x.done||x.pending));
    function line(x){
      const label=x.blocked||(x.onHold?'Maintenu à l’arrêt':x.issue)||(x.done?(x.pending?'Envoi en attente':'Effectuée'):'En attente');
      const occupants=x.blocked?'Véhicule à l’arrêt':(x.stopped?'Véhicule à l’arrêt → ':!x.done&&from?name(x.out)+' → ':'')+name(x.inc);
      const flag=x.onHold&&!x.blocked?'rp-held-line':x.issue||x.stopped?'rv-alert':x.done&&!x.pending?'rv-done':'rv-wait';
      const symbol=x.onHold&&!x.blocked?'Ⅱ ':x.issue?'! ':x.done&&!x.pending?'✓ ':'◷ ';
      return '<button type="button" class="rv-line '+flag+'" data-car="'+e(x.v.id)+'"><b>'+e(x.v.letter||x.v.plate||x.v.id)+'</b><span>'+e(occupants)+'</span><small>'+e(symbol+label)+(x.pending&&(!x.done||x.blocked)?'<br>À synchroniser':'')+'</small></button>';
    }
    function metric(n,label,kind=''){
      return '<span class="'+kind+'"><b>'+n+'</b> '+label+'</span>';
    }
    const dashboard='<div class="rv-count" aria-live="polite">'+metric(counts.done,counts.done>1?'effectuées':'effectuée','rv-ok')+metric(counts.waiting,'en attente')+metric(counts.late,'en retard')+
      (counts.blocked?metric(counts.blocked,'à l’arrêt','rv-halted'):'')+(counts.sending?metric(counts.sending,'à envoyer'):'')+'</div>'+
      (counts.total?'<progress aria-label="Relèves effectuées sur les véhicules en service" max="'+counts.total+'" value="'+counts.done+'"></progress>':'<p>Aucun véhicule en service.</p>');
    const suspended=H.suspendedDrivers(d,pair,items);
    function extra(rows,side){
      const parts=rows.map(({id,st})=>{
        const link=suspended.get(id);
        if(link&&link.shiftId!==(side==='out'?from?.id:to.id))return '';
        if(!link&&st.role==='Conducteur'&&vehicles.some(v=>v.id===st.vehicleId))return '';
        let role=st.role;
        if(link){
          const car=link.car;
          role='Sans véhicule · '+(car.v.letter||car.v.plate)+(car.blocked==='Panne signalée'?' en panne':' hors service');
        }
        const label=side==='out'&&st.presence==='Attendu'?'Présence non confirmée':st.presence;
        return '<button class="rv-line rv-extra'+(link?' rv-suspended':'')+'" data-person="'+e(id)+'" data-side="'+side+'"><span><b>'+e(name(id))+'</b><span>'+e(role)+'</span></span><small>'+e(label)+'</small></button>';
      }).join('');
      return parts||'<p class="muted">Aucun bénévole</p>';
    }
    const waitingLabel=suspended.size?' · '+suspended.size+' à l’arrêt':'';
    const peopleView=ctx.board&&ctx.board.view!=='vehicles';
    host.innerHTML=(ctx.board?root.ShiftRoster.markup(to.start,e,ctx.board.view):'')+
      '<section class="rv-board"'+(peopleView?' hidden':'')+'>'+(ctx.board?'':'<h2>Relève de '+e(to.start)+'</h2>')+dashboard+
      anomalies.map(line).join('')+ordinary.map(line).join('')+
      '<details><summary>Relèves effectuées ('+counts.done+')</summary>'+completed.map(line).join('')+'</details><details class="rv-extras"'+(suspended.size?' open':'')+'><summary>Chargeurs et bénévoles sans véhicule'+waitingLabel+'</summary><h3>Sortants</h3>'+extra(outs,'out')+'<h3>Entrants</h3>'+extra(ins,'in')+'</details></section>'+button('Changements de poste','posts');
    const optionalNote=()=>'<details class="rv-note"><summary>Ajouter une précision <small>(facultatif)</small></summary><textarea name="note" aria-label="Précision facultative" rows="2" maxlength="1000"></textarea></details>';
    const readNote=()=>dialog.querySelector('[name=note]')?.value.trim()||'';
    const arrivalTime=(sh,t)=>t?new Date(H.period({...sh,start:t})[0]).toISOString():'';
    function presence(id,sh){
      const st=H.state(d,id,sh.id,now),info=H.incidentInfo(d,sh,id,now);
      if(st.presence==='Parti')return open(name(id),'<p>Départ déjà enregistré.</p>',{});
      const actions=[['arrival','Présent'],['late','En retard'],['absent','Absent'],['depart','Parti']];
      const opts=actions.map(([key,label])=>'<option value="'+key+'"'+(st.presence===label?' selected':'')+'>'+label+'</option>').join('');
      open(name(id),'<p>'+e(st.role+' · '+st.presence)+'</p><label>Situation<select name="status">'+opts+'</select></label><label data-time>Arrivée prévue<input name="time" type="time" value="'+e(info?.eta||'')+'"></label>'+optionalNote()+button('Enregistrer','save',true),{save:()=>{
        const type=dialog.querySelector('select').value,t=dialog.querySelector('[type=time]').value;
        return finish({type,shiftId:sh.id,personId:id,checkIn:type==='arrival'&&sh.id===to.id,note:readNote(),lateUntil:type==='late'?arrivalTime(sh,t):''});
      }});
      const sel=dialog.querySelector('select');
      sel.onchange=()=>{dialog.querySelector('[data-time]').hidden=sel.value!=='late';};sel.onchange();
    }
    function payload(x,id){
      const source=x.individual?null:x.source||from;
      return {...(x.staffRole?{staffRole:x.staffRole}:{}),releaseId:x.release?.id||'',byPerson:!!ctx.board&&!!x.v.id,correctOutgoing:x.correctOutgoing||'',replacePlan:x.plannedChange?.id||'',confirmReturn:!!x.returningId&&id===x.returningId,type:source?'handover':'startDuty',fromShiftId:source?.id||'',shiftId:to.id,outgoingId:x.out,incomingId:id,vehicleId:x.v.id||'',external:!ins.some(m=>m.id===id)};
    }
    function preview(x,id,reason){
      if(!id||id===x.out||items.some(r=>r.v.id!==x.v.id&&(r.out===id||r.inc===id&&(!ctx.board||!x.v.id&&!x.staffRole||r.done||r.plannedChange))))return null;
      const p={...payload(x,id),at:new Date(now).toISOString()};
      try{p.expected=H.expectations(d,p);return H.prepare(d,{id:'selection',role:'referent'},p,'selection');}catch(err){if(reason)reason(err.message);return null;}
    }
    const canTake=(x,id)=>!!preview(x,id);
    function choices(x){
      const options=[...people.keys()].filter(id=>canTake(x,id));
      open('Choisis le bénévole',select('Entrant','entrant','',options)+button('Continuer','next',true),{next:()=>{const id=dialog.querySelector('select').value;if(id)panel(x,id,true);}});
    }
    function select(label,field,current,ids,blank='Choisis une personne',optionLabel=name,extra=[]){
      const option=id=>'<option value="'+e(id)+'"'+(id===current?' selected':'')+'>'+e(optionLabel(id))+'</option>';
      const main=[...new Set([current,...ids].filter(Boolean))];
      const external=extra.filter(id=>!main.includes(id));
      const opts=main.map(option).join('')+(external.length?'<optgroup label="Renforts hors créneau">'+external.map(option).join('')+'</optgroup>':'');
      return '<label>'+e(label)+'<select name="'+field+'"><option value="">'+e(blank)+'</option>'+opts+'</select></label>';
    }
    function flag(id,info){
      if(!info)return '';
      const what={absent:'Entrant absent',late:'Entrant en retard',unavailable:'Entrant indisponible',depart:'Départ enregistré'}[info.type];
      return '<div class="rv-incident" role="status"><strong>'+e(what)+(info.eta?' · '+e(info.eta):'')+'</strong><span>'+e(name(id))+'</span></div>';
    }
    function incident(id,type,back){
      const info=H.incidentInfo(d,to,id,now);
      const late=type==='late',reset=type==='resetArrival';
      const title=reset?'Corriger le signalement':late?'Retard de l’entrant':'Absence de l’entrant';
      const message=reset?'<p>La personne sera de nouveau attendue. Sa prise de poste restera à confirmer.</p>':
        late?'<label>Arrivée prévue<input type="time" value="'+e(info?.eta||'')+'"></label>':'<p>Tu pourras choisir un remplaçant sur ce véhicule.</p>';
      open(title,'<b>'+e(name(id))+'</b>'+message+optionalNote()+button(reset?'Annuler le signalement':late?'Enregistrer le retard':'Confirmer l’absence','save',true)+
        (reset&&info?.type==='absent'?button('Signaler plutôt un retard','late'):'')+button('Retour','back'),{back,late:()=>incident(id,'late',back),save:()=>{
        const time=dialog.querySelector('[type=time]')?.value;
        return finish({type,shiftId:to.id,personId:id,note:readNote(),lateUntil:late?arrivalTime(to,time):''});
      }});
    }
    function blockedPanel(x,parkedId){
      const v=x.v,title='Véhicule '+(v.letter||v.plate||v.id)+' à l’arrêt';
      const driver=parkedId||x.done?.personId||x.out,shift=parkedId?(suspended.get(parkedId).shiftId===to.id?to:from):x.done?to:x.source;
      const st=driver&&shift?H.state(d,driver,shift.id,now):null;
      const faults=H.breakdowns(d,v);
      const commands={vehicle:()=>{close();ctx.vehicle(v.id);},posts:()=>{close();ctx.posts();}};
      let body='<p class="rv-reason">'+e(x.blocked)+'</p>';
      if(driver)body+='<p>'+e(x.stopped||st?.presence==='Parti'?'Dernier départ':x.done?'Prise de poste déjà validée':st?.presence==='Présent'?'Conducteur avant l’arrêt':'Sortant prévu')+' · <b>'+e(name(driver))+'</b></p>';
      if(!x.done&&x.inc&&driver!==x.inc)body+=flag(x.inc,H.incidentInfo(d,to,x.inc,now))||'<p>Entrant prévu · <b>'+e(name(x.inc))+'</b></p>';
      body+='<p>Relève suspendue jusqu’à la remise en service.</p>';
      function service(action,data){
        return ctx.fleet(action,data).then(()=>{close();ctx.refresh();});
      }
      if(v.pendingService)body+='<p role="status">Modification du véhicule à synchroniser.</p>';
      else if(!v.sourceReturned){
        faults.forEach((fault,i)=>{
          const label=fault.description||'Panne signalée';
          if(label!==x.blocked)body+='<p>'+e(label)+'</p>';
          body+=button(faults.length>1?'Clôturer la panne '+(i+1):'Clôturer la panne','repair'+i,i===0);
          commands['repair'+i]=()=>open('Panne résolue ?', '<p>'+e(label)+'</p><p>'+((faults.length>1||v.active===false)?'Le véhicule restera à l’arrêt.':'Confirme uniquement si le véhicule peut reprendre la route.')+'</p>'+button('Confirmer la réparation','yes',true),
            {yes:()=>service('closeIncident',{id:fault.id,vehicleId:v.id})});
        });
        if(!faults.length&&!v.breakdownAlert&&v.active===false){
          body+=button('Remettre en service','enable',true);
          commands.enable=()=>open('Remettre le véhicule en service ?','<p>Confirme que le véhicule peut reprendre la route.</p>'+button('Confirmer la remise en service','yes',true),
            {yes:()=>service('vehicleAvailability',{vehicleId:v.id,active:true,baseVersion:v.version||0})});
        }
      }
      if(st?.presence==='Présent'&&st.role==='Conducteur'&&!st.replacedBy&&!x.stopped){
        body+=button('Départ de '+name(driver),'depart');
        commands.depart=()=>open('Enregistrer le départ de '+name(driver)+' ?',button('Confirmer le départ','yes',true),
          {yes:()=>finish({type:'depart',shiftId:shift.id,targetShiftId:to.id,personId:driver,vehicleId:v.id,correctOutgoing:x.correctOutgoing})});
      }
      if(x.done&&!x.pending&&x.done.action!=='changePost'){
        body+=button('Annuler cette relève','undo');
        commands.undo=()=>open('Annuler cette relève ?',button('Confirmer l’annulation','yes',true),
          {yes:()=>finish({...payload(x,x.inc),type:'undo',undoGroup:x.done.notificationId})});
      }
      const teamMember=ctx.board&&findRow(driver);
      if(teamMember&&canEditPost(teamMember)){
        body+=button('Réaffecter '+teamMember.first,'reassign');
        commands.reassign=()=>editCurrent(teamMember,()=>blockedPanel(x,parkedId));
      }
      open(title,body+button('État du véhicule / panne','vehicle')+button('Réaffecter un poste','posts'),commands);
    }
    function panel(x,id,changed=false,memo=''){
      if(x.blocked)return blockedPanel(x);
      const title=x.v.id?'Véhicule '+(x.v.letter||x.v.plate||x.v.id):x.staffRole==='Référent'?'Relève du référent':'Relève du chargeur',source=x.source||from;
      const car=items.find(r=>r.v.id===x.v.id),expected=x.returningId||x.inc;
      const info=!x.done&&!x.returningId&&H.incidentInfo(d,to,expected,now);
      const covered=x.done?.coverFor||x.plannedChange?.coverFor;
      const unavailable=!!info&&info.type!=='late';
      if(unavailable&&id===expected)id='';
      const back=()=>panel(x,id,changed,memo);
      let body=flag(expected,info);
      if(covered && covered!==expected && !x.returningId){
        const previous=H.incidentInfo(d,to,covered,now);
        if(previous)body+='<p class="rv-previous">'+e(name(covered)+' · '+previous.label)+'</p>';
      }
      if(x.done)body+='<p>'+(x.pending?'En attente d’envoi':'En poste')+' · <b>'+e(name(id))+'</b></p>';
      else {
        if(x.onHold)body+='<p class="rp-pair"><b>Arrêt maintenu</b> · '+(x.release?'Poste libéré par '+e(name(x.release.personId)):'Départ de '+e(name(x.out)))+'.</p>';
        else if(x.release)body+='<p><b>Véhicule à l’arrêt</b> · Poste libéré par '+e(name(x.release.personId))+'.</p>';
        else if(x.stopped)body+='<p><b>Véhicule à l’arrêt</b> · '+e(name(x.out))+' a quitté le poste.</p>';
        else if(x.returningId)body+='<p>Conducteur temporaire · <b>'+e(name(x.out))+'</b></p>';
        else if(source && x.v.id){
          const options=outs.filter(m=>m.id!==id && !m.st.replacedBy &&
            (m.st.presence==='Présent' || (!car?.originalOut && !m.st.vehicleId && m.st.role==='Conducteur' && m.st.presence==='Attendu')) &&
            (!m.st.vehicleId||m.st.vehicleId===x.v.id) && !['Absent','Désisté'].includes(people.get(m.id)?.status) && people.get(m.id)?.active!==false && !items.some(r=>r.v.id!==x.v.id && (r.out===m.id || r.inc===m.id)));
          body+=select('Sortant','outgoing',x.out,options.map(m=>m.id),'Choisis la personne en poste');
          if(!x.out)body+='<p>Identifie d’abord le conducteur en poste sur ce véhicule.</p>';
        }else body+='<p>Sortant · '+e(source?name(x.out):'Premier créneau')+'</p>';
        const chargers=new Set(ins.filter(m=>m.st.role==='Chargeur').map(m=>m.id));
        const candidates=[...people.keys()].filter(pid=>pid!==id && (H.state(d,pid,to.id,now).presence!=='En retard' || pid===x.returningId || pid===expected) && canTake(x,pid));
        if(!x.inc && !x.entrantIncident)candidates.sort((a,b)=>Number(ins.some(m=>m.id===b&&m.st.role==='Conducteur'))-Number(ins.some(m=>m.id===a&&m.st.role==='Conducteur')));
        if(info)candidates.sort((a,b)=>Number(chargers.has(b))-Number(chargers.has(a)));
        const here=new Set(ins.map(m=>m.id));
        const label=pid=>ctx.board?name(pid):name(pid)+(pid===x.returningId?' · Retour':!here.has(pid)?' · Hors créneau':chargers.has(pid)?' · Chargeur':people.get(pid)?.role==='referent'?' · Référent':'');
        const prompt=unavailable?'Remplaçant':info?'Entrant ou remplaçant':x.returningId?'Reprise du véhicule':'Entrant prévu';
        if(id||candidates.length)body+=select(prompt,'incoming',id,candidates.filter(pid=>here.has(pid)),unavailable?'Choisis un remplaçant':'Choisis une personne',label,candidates.filter(pid=>!here.has(pid)));
        else body+='<p class="rv-reason">Aucun remplaçant disponible.</p>';
        if(ctx.board&&id){
          const fromCar=items.find(y=>y!==car&&y.inc===id);
          const origin=!here.has(id)?'Renfort hors créneau':chargers.has(id)?'Chargeur':people.get(id)?.role==='referent'?'Référent':'';
          const note=[origin,fromCar?'Prévu sur '+letter(fromCar):''].filter(Boolean).join(' · ');
          if(note)body+='<p class="rp-context">'+e(note)+'</p>';
        }
        if(info && (id||candidates.length) && (!id||id===expected) && !candidates.some(pid=>chargers.has(pid)))body+='<p class="rv-help">Aucun chargeur disponible sur ce créneau.</p>';
      }
      if(x.issue&&!x.returningId&&!(info&&/^Entrant (absent|indisponible|en retard)/.test(x.issue))&&(!changed||!['Entrant à affecter','Sortant à identifier'].includes(x.issue)))body+='<p class="rv-reason" role="status">'+e(x.issue)+'</p>';
      const eligible=!x.done&&id&&canTake(x,id);
      const replacing=info&&id&&id!==expected;
      if(eligible){
        if(ctx.board&&changed){
          const proposal=preview(x,id)?.find(a=>a.personId===id)?.suggestion;
          if(proposal)body+='<p class="rv-help">'+e(name(proposal.personId)+(proposal.vehicleId?' reste à confirmer sur '+letter(items.find(y=>y.v.id===proposal.vehicleId))+'.':' reste sans véhicule.'))+'</p>';
        }
        if(changed||replacing)body+=optionalNote();
        const label=x.returningId&&id===x.returningId?'Confirmer le retour au volant':x.onHold?'Confirmer la remise en circulation':replacing?'Remplacer et valider la relève':H.state(d,id,to.id,now).presence==='En retard'?'Confirmer son arrivée et valider la relève':x.stopped?'Confirmer la prise de poste':'Valider la relève';
        body+=button(label,'confirm',true);
        if(changed&&x.v.id&&!x.returningId&&(!info||replacing)&&!items.some(y=>y!==car&&y.inc===id))body+=button('Prévoir sans valider','plan');
      }
      if(x.stopped&&!x.done&&!x.pending&&!x.returningId&&ctx.board){
        body+=button(x.onHold?'Rouvrir la relève':'Maintenir à l’arrêt pour cette relève','waitCar');
      }
      if(x.done&&!x.pending&&x.done.action!=='changePost')body+=button('Annuler cette relève','undo');
      if(ctx.board&&x.done?.action==='changePost'&&findRow(x.done.personId))body+=button('Modifier le poste','editPost');
      if(x.done?.temporary&&!x.pending)body+=button('Rendre le véhicule','return');
      const incidentId=id||expected;
      const editable=!x.done&&!x.returningId&&incidentId&&ins.some(m=>m.id===incidentId)&&(!info?.fixed||replacing);
      let secondary='';
      if(editable&&!replacing){
        if(info?.type==='late'){
          body+='<div class="rv-tools">'+button('Modifier le retard','late')+button('Signaler l’absence','absent')+'</div>';
          secondary+=button('Annuler le retard','reset');
        }else if(info)body+=button('Corriger l’absence','reset');
        else body+='<div class="rv-tools">'+button('Retard','late')+button('Absence','absent')+'</div>';
      }
      if(!x.done&&!x.returningId&&!x.stopped&&x.out&&source)body+=button('Départ du sortant','out');
      if(x.v.id)secondary+=button('État du véhicule / panne','vehicle');
      secondary+=button('Réaffecter un poste','posts');
      body+=ctx.board&&x.stopped?'<details class="rv-note rp-more"><summary>Autres options</summary>'+secondary+'</details>':secondary;
      const commit=plan=>{const p=payload(x,id);return finish({...p,type:plan?'planReplacement':p.type,note:readNote()});};
      open(title,body,{confirm:()=>commit(false),plan:()=>commit(true),
        waitCar:()=>open(x.onHold?'Rouvrir la relève ?':'Maintenir le véhicule à l’arrêt ?',
          '<p>'+(x.onHold?'La prise de poste sera de nouveau attendue.':'Le véhicule restera visible dans le bilan. Tu pourras le remettre en circulation à tout moment.')+'</p>'+
          button('Confirmer','yes',true)+button('Retour','back'),
          {back,yes:()=>finish({type:'vehicleWait',shiftId:to.id,vehicleId:x.v.id,stopId:(x.release||x.departure).id,wait:!x.onHold})}),
        editPost:()=>editCurrent(findRow(x.done.personId),back),
        late:()=>incident(incidentId,'late',back),absent:()=>incident(incidentId,'absent',back),reset:()=>incident(incidentId,'resetArrival',back),
        return:()=>{
          const next={...x,out:id,source:to,done:null,returningId:x.done.coverFor||'',inc:'',plannedChange:null,correctOutgoing:''};
          panel(next,next.returningId&&canTake(next,next.returningId)?next.returningId:'',true);
        },
        out:()=>open('Enregistrer le départ de '+name(x.out)+' ?', '<p>Le véhicule '+e(letter(x))+' restera à l’arrêt.</p>'+button('Confirmer le départ','yes',true),{yes:()=>finish({type:'depart',shiftId:source.id,targetShiftId:to.id,correctOutgoing:x.correctOutgoing,personId:x.out,vehicleId:x.v.id})}),
        undo:()=>open('Annuler cette relève ?',button('Confirmer l’annulation','yes',true),{yes:()=>finish({...payload(x,id),type:'undo',undoGroup:x.done.notificationId})}),
        vehicle:()=>{close();ctx.vehicle(x.v.id);},posts:()=>{close();ctx.posts();}});
      const note=dialog.querySelector('[name=note]');
      if(note&&memo){note.value=memo;note.closest('details').open=true;}
      const incoming=dialog.querySelector('[name=incoming]'),outgoing=dialog.querySelector('[name=outgoing]');
      if(incoming)incoming.onchange=()=>panel(x,incoming.value,x.out!==car?.out || incoming.value!==car?.inc,readNote());
      if(outgoing)outgoing.onchange=()=>{const next={...x,out:outgoing.value,correctOutgoing:outgoing.value===car?.originalOut?'':car?.originalOut};panel(next,id===next.out?'':id,next.out!==car?.out || id!==car?.inc,readNote());};
    }
    // Le choix part d’une personne. La voiture vient du poste réellement libéré.
    const roster=ctx.board?root.ShiftRoster.build(d,pair,now,items,suspended):[];
    const letter=x=>x?.v.letter||x?.v.plate||x?.v.id||'';
    const findRow=id=>roster.find(r=>r.id===id);
    const cache=new Map();
    const isOutgoing=r=>r&&!r.incoming&&r.ready&&(r.group==='out'||r.st.role==='Référent'&&!r.st.checkIn);
    const seatKey=x=>JSON.stringify([x.v.id,x.out||'',x.staffRole||'',x.release?.id||'',x.departure?.id||'']);
    const seatText=x=>x.v.id?'Véhicule '+letter(x):x.staffRole||'Chargeur';
    function optionsFor(r){
      if(cache.has(r.id))return cache.get(r.id);
      const inList=r.incoming?[r]:roster.filter(m=>m.incoming);
      const positions=items.filter(x=>!x.done&&!x.blocked&&(!r.incoming?x.out===r.id:true));
      if(from)for(const m of roster){
        if(isOutgoing(m)&&['Chargeur','Référent'].includes(m.st.role)&&(r.incoming||m.id===r.id))
          positions.push({v:{id:''},out:m.id,source:from,staffRole:m.st.role});
      }
      if(r.incoming&&['Chargeur','Référent'].includes(r.st.role)&&!positions.some(x=>x.staffRole===r.st.role))
        positions.push({v:{id:''},out:'',individual:true,staffRole:r.st.role});
      const result=[],restrictions=new Set();
      for(const x of positions)for(const entry of inList){
        if(!entry||entry.active||['left','parked','absent'].includes(entry.group)||entry.id===x.out)continue;
        if(!x.v.id&&entry.st.role!==x.staffRole&&!(x.staffRole==='Chargeur'&&entry.st.role==='Conducteur'&&!x.individual&&people.get(entry.id)?.role!=='referent'))continue;
        if(x.v.id&&x.plannedChange&&x.inc!==entry.id&&r.incoming)continue;
        if(!preview(x,entry.id,reason=>{
          if(r.incoming&&/Garde une boîte automatique/.test(reason))restrictions.add(letter(x));
        }))continue;
        const expected=x.inc===entry.id||!!x.staffRole&&x.staffRole===entry.st.role&&positions.filter(p=>p.staffRole===x.staffRole).length===1&&
          inList.filter(m=>m.st.role===x.staffRole&&!m.active&&m.group!=='absent').length===1;
        const other=r.incoming?findRow(x.out):entry;
        const loader=entry.st.role==='Chargeur';
        const urgent=x.entrantIncident&&loader&&entry.id!==x.inc;
        const rank=expected?0:urgent?(entry.ready?1:2):other?.ready?3:loader?5:4;
        result.push({x,entry,expected,rank,label:other?.name||seatText(x)});
      }
      result.sort((a,b)=>a.rank-b.rank||a.label.localeCompare(b.label,'fr'));
      const opts={list:result,automatic:[...restrictions]};
      cache.set(r.id,opts);
      return opts;
    }
    const postLabel=(role,id)=>id?'Véhicule '+(letter(items.find(x=>x.v.id===id))||id):role==='Disponible'?'Sans véhicule':role;
    const canEditPost=r=>r.ready&&!r.st.checkIn&&!r.st.replacedBy&&['Conducteur','Chargeur','Disponible'].includes(r.st.role)&&
      (r.active||r.st.role==='Disponible'||r.group==='parked'||!r.incoming);
    // Le poste réel reste indépendant du choix du remplaçant.
    // Le détail de l'échange apparaît avant l'enregistrement.
    function postMenu(r,back,calls){
      const current=r.st.role==='Conducteur'?r.st.vehicleId:'';
      const changesByKey=new Map(),posts=[],others=[],issues=new Set();
      const last=H.latest(d,r.id,r.sh.id);
      function evaluate(data){
        const p={...data,at:new Date(now).toISOString()};
        p.expected=H.expectations(d,p);
        return H.prepare(d,{id:'selection',role:'referent'},p,'aperçu');
      }
      function confirmChange(data,changes,undo=false){
        const changesList=changes.map(t=>'<li><b>'+e(name(t.personId))+'</b><span>'+e(postLabel(t.fromRole,t.fromVehicleId))+
          ' → <strong>'+e(postLabel(t.role,t.vehicleId))+'</strong></span></li>').join('');
        const left=changes.find(t=>t.releasedVehicleId);
        const reason=left?'<p class="rv-incident">'+e(postLabel('',left.releasedVehicleId))+' à l’arrêt. '+e(name(left.personId))+' reste sur place.</p>':
          !r.incoming?'<p class="rp-context">Les entrants prévus restent les mêmes. Aucune relève ne sera validée.</p>':'';
        const title=undo?'Annuler la modification ?':changes.length===2?'Confirmer l’échange ?':'Modifier le poste ?';
        const accept=undo?'Confirmer l’annulation':changes.length===2?'Confirmer l’échange':'Enregistrer le poste';
        open(title,'<ul class="rp-changes">'+changesList+'</ul>'+reason+(undo?'':optionalNote())+
          button(accept,'savePost',true)+button('Retour','edit'),{
            edit:back,savePost:()=>finish({...data,note:undo?'':readNote()})
          });
      }
      function offer(group,role,vehicleId,other,title){
        const data={type:'changePost',shiftId:r.sh.id,targetShiftId:to.id,personId:r.id,
          role,vehicleId,exchangeId:other?.id||''};
        let changes;
        try{changes=evaluate(data);}catch(err){
          if(err.message.includes('temporaire')||err.message.includes('chargement')||err.message.includes('automatique')||err.message.includes('C3'))issues.add(err.message);
          return;
        }
        const key='post'+changesByKey.size;
        const confirm=()=>confirmChange(data,changes);
        if(!group){calls.releasePost=confirm;return;}
        group.push('<option value="'+key+'">'+e(title)+'</option>');
        changesByKey.set(key,confirm);
      }
      for(const car of items){
        if(car.v.id===current||car.blocked)continue;
        const id=car.done?.personId||(!car.stopped&&car.out);
        const other=id&&findRow(id);
        if(id&&(!other||other.sh?.id!==r.sh.id||!canEditPost(other)))continue;
        if(!id&&car.done)continue;
        offer(posts,'Conducteur',car.v.id,other,postLabel('',car.v.id));
      }
      if(current){
        for(const m of roster){
          if(m.id===r.id||m.sh?.id!==r.sh.id||!canEditPost(m)||!['Chargeur','Disponible'].includes(m.st.role))continue;
          offer(others,m.st.role,'',m,m.name);
        }
      }
      if(r.st.role!=='Chargeur')offer(posts,'Chargeur','',null,'Chargeur');
      if(r.st.role!=='Disponible')offer(null,'Disponible','',null);
      const currentLabel=current&&!r.car?.blocked?postLabel('',current):r.st.role==='Chargeur'?'Chargeur':'Sans véhicule';
      const field='<label class="rp-choice rp-duty">Poste<select name="duty"'+(posts.length?'':' disabled')+'>'+
        '<option value="" selected'+(currentLabel==='Sans véhicule'?' hidden':'')+'>'+e(currentLabel)+'</option>'+posts.join('')+'</select></label>';
      let more='';
      if(others.length)more+='<label class="rp-choice">Échanger le poste avec<select name="exchange">'+
        '<option value="" selected hidden>Choisis une personne</option>'+others.join('')+'</select></label>';
      if(calls.releasePost)more+=button('Rester sur place sans véhicule','releasePost');
      if(issues.size)more+='<p class="rv-help">'+e([...issues].join(' '))+'</p>';

      let undo='';
      if(last?.action==='changePost'&&!last.pendingState){
        const data={type:'undo',shiftId:r.sh.id,personId:r.id,undoGroup:last.notificationId};
        try{
          const previous=evaluate(data);
          undo=button('Annuler la dernière modification','reverse');
          calls.reverse=()=>confirmChange(data,previous,true);
        }catch{/* Une relève ou un changement plus récent reste prioritaire. */}
      }
      return {field,more,undo,choose:key=>changesByKey.get(key)?.()};
    }
    function editCurrent(r,back){
      if(!r||!canEditPost(r))return;
      const calls={back},menu=postMenu(r,()=>editCurrent(r,back),calls);
      open('Modifier le poste actuel','<p><b>'+e(r.name)+'</b> · '+e(r.post)+'</p>'+menu.field+menu.more+
        menu.undo+button('Retour','back'),calls);
      for(const field of ['duty','exchange']){
        const select=dialog.querySelector('[name='+field+']');
        if(select)select.onchange=()=>menu.choose(select.value);
      }
    }
    const short=r=>roster.some(m=>m.id!==r.id&&m.first===r.first)?r.name:r.first||r.name;
    const labelSeat=x=>x.stopped||!x.out?'Poste libre · '+seatText(x):name(x.out);
    const planKey=c=>JSON.stringify([c.entry.id,seatKey(c.x)]);
    function signature(c){
      const p={...payload(c.x,c.entry.id),at:new Date(now).toISOString()};
      return JSON.stringify([planKey(c),H.expectations(d,p),c.x.inc,c.x.onHold,c.x.issue,c.entry.status]);
    }
    // Les deux menus partagent la même paire. Aucune écriture avant validation.
    function proposal(anchor){
      const incoming=anchor.incoming,base=optionsFor(anchor),saved=drafts.get(anchor.id);
      let pick=base.list.find(c=>c.expected),stale=false;
      if(saved?.empty)pick=null;
      else if(saved){
        const person=findRow(saved.id);
        const pool=person?.incoming?optionsFor(person).list:[];
        pick=pool.find(c=>planKey(c)===saved.key);
        if(!pick||signature(pick)!==saved.signature||saved.head!==anchor.st.head){
          pick=null;stale=true;
        }
      }
      const seat=pick?.x,other=seat&&!seat.stopped&&findRow(seat.out);
      const outgoing=incoming?null:other||anchor;
      const switched=!incoming&&seat&&(seat.stopped||seat.out!==anchor.id);
      const peopleList=incoming?base.list:switched&&!other?[pick]:optionsFor(outgoing).list;
      const places=incoming?base.list:pick?optionsFor(pick.entry).list:base.list.slice(0,1);
      const unique=new Map();
      for(const c of places)if(!unique.has(seatText(c.x))||seat&&seatKey(c.x)===seatKey(seat))unique.set(seatText(c.x),c);
      const placesList=Array.from(unique.values()).sort((a,b)=>Number(!a.x.v.id)-Number(!b.x.v.id)||seatText(a.x).localeCompare(seatText(b.x),'fr'));
      const byId=c=>incoming?labelSeat(c.x):c.entry.name;
      const selected=pick&&planKey(pick);
      const title=incoming?short(anchor)+' remplace':switched&&!other?'Prise de poste':short(outgoing)+' remplacé par';
      function choose(c){
        if(!c){drafts.set(anchor.id,{empty:true});return;}
        drafts.set(anchor.id,{id:c.entry.id,key:planKey(c),head:anchor.st.head,signature:signature(c)});
      }
      const list=(key,values,selectedIf,render,prompt)=>{
        const selectedIndex=values.findIndex(selectedIf);
        return '<select name="'+key+'"'+(key==='match'?' aria-labelledby="reliefTitle"':'')+'>'+
          (selectedIndex<0||key==='match'?'<option value="-1" hidden'+(selectedIndex<0?' selected':'')+'>'+e(prompt)+'</option>':'')+
          values.map((value,i)=>'<option value="'+i+'"'+(i===selectedIndex?' selected':'')+'>'+e(render(value))+'</option>').join('')+'</select>';
      };
      let fields='';
      if(peopleList.length){
        fields='<div class="rp-choice rp-replacement">'+list('match',peopleList,c=>planKey(c)===selected,byId,'Choisis une personne')+'</div>';
        fields+='<label class="rp-choice rp-duty">Poste'+list('duty',placesList,
          c=>seat?seatText(c.x)===seatText(seat):!incoming, c=>seatText(c.x),'Choisis un poste')+'</label>';
        if(switched)fields+='<p class="rv-incident">'+e(short(anchor)+' reste '+(anchor.live?'sur '+letter(anchor.live):'à son poste')+'.')+'</p>';
        if(stale)fields+='<p class="rv-incident">La situation a changé. Vérifie ton choix.</p>';
        if(saved&&(!pick||!base.list.some(c=>c.expected&&planKey(c)===selected)))fields+='<button type="button" class="rp-restore" data-command="restore">Revenir au prévu</button>';
      }
      const expected=seat?.inc?findRow(seat.inc):!incoming&&!switched&&anchor.car?findRow(anchor.car.inc):null;
      if(expected&&(expected.late||expected.group==='absent'||!incoming&&pick&&expected.id!==pick.entry.id&&(!pick.entry.car||pick.entry.car.v.id===seat.v.id))){
        fields+='<p class="'+(expected.late||expected.group==='absent'?'rv-incident':'rp-pair')+'"><span>Relève prévue · <b>'+e(expected.name)+'</b></span> <strong>'+e(expected.status)+'</strong></p>';
      }
      if(pick){
        const m=pick.entry;
        if(!incoming&&m.late&&m!==expected)fields+='<p class="rv-incident">'+e(m.name+' · '+(m.info?.label||'En retard'))+'</p>';
        if(!incoming&&m.ready)fields+='<p class="rp-pair">'+e(m.name)+' est sur place.</p>';
        if(seat.stopped)fields+='<p class="rp-pair">Ce véhicule est à l’arrêt. Cette prise de poste le remet en circulation.</p>';
        if(!pick.expected&&m.car&&m.car.v.id!==seat.v.id){
          const suggestion=preview(seat,m.id)?.find(t=>t.personId===m.id)?.suggestion;
          const previous=letter(m.car);
          fields+='<p class="rv-help">'+e(suggestion?.vehicleId?'Sur '+previous+' · '+name(suggestion.personId)+' reste à confirmer.':
            'Le poste '+previous+' reste à pourvoir.')+'</p>';
        }
        if(seat.v.id&&m.st.role==='Chargeur'){
          const n=roster.filter(o=>o.incoming&&o.id!==m.id&&o.ready&&!o.st.replacedBy&&o.st.role==='Chargeur').length;
          fields+='<p class="rv-help">'+e(short(m)+' prend le véhicule '+letter(seat)+'. '+
            (n===0?'Aucun autre chargeur entrant présent.':n+' autre'+(n>1?'s chargeurs entrants présents.':' chargeur entrant présent.')))+'</p>';
        }
        if(m.late)fields+='<p class="rv-help">Cette validation confirme aussi son arrivée.</p>';
      }
      if(!peopleList.length&&!anchor.car?.blocked)fields+='<p class="rv-help">'+(anchor.auto?'Aucun poste compatible en boîte automatique.':'Aucune relève disponible pour le moment.')+'</p>';
      if(base.automatic.length)fields+='<p class="rv-help">'+e(base.automatic.join(', '))+' · Boîte automatique réservée à un autre conducteur.</p>';
      const listen=()=>{
        for(const [key,values] of [['match',peopleList],['duty',placesList]]){
          const sel=dialog.querySelector('[name='+key+']');
          if(sel)sel.onchange=()=>{
            choose(values[Number(sel.value)]);
            personSheet(anchor);
            dialog.querySelector('[name='+key+']')?.focus?.({preventScroll:true});
          };
        }
      };
      return {title:peopleList.length?title:anchor.name,fields,pick,listen,switched,empty:!peopleList.length};
    }
    function personSheet(r){
      ui.editing=r.id;
      const x=r.car,incoming=r.incoming,back=()=>personSheet(r);
      const calls={posts:()=>{close();ctx.posts();},restore:()=>{drafts.delete(r.id);back();}};
      const stateLabel='<p class="rp-state"><strong>'+e(r.status)+'</strong> · '+e(r.post)+'</p>';
      if(r.group==='off')return open(r.name,stateLabel,{});
      if(r.group==='left'){
        let text=stateLabel;
        if(r.st.replacedBy)text+='<p>Relève assurée par <b>'+e(name(r.st.replacedBy))+'</b>.</p>';
        if(x?.done){text+=button('Voir la relève','post');calls.post=()=>panel(x,x.inc);}
        return open(r.name,text,calls);
      }
      const matching=isOutgoing(r)||incoming&&!r.active&&!['parked','absent'].includes(r.group)&&!r.prior;
      const plan=matching?proposal(r):null;
      const pick=plan?.pick;
      let body=plan&&!plan.empty?'':stateLabel,more='';
      const heading=plan?.title||r.name;
      if(plan)body+=plan.fields;
      if(incoming&&plan&&!plan.empty&&r.ready)body+='<p class="rp-pair">Sur place · En attente de prise de poste</p>';
      if(incoming&&plan&&!plan.empty&&r.late&&pick?.x.inc!==r.id)body+='<p class="rv-incident">'+e(r.info?.label||'En retard')+'</p>';
      if(r.pending)body+='<p class="rv-help">À synchroniser</p>';
      if(r.also)body+='<p>Autre créneau · '+e(r.also.sh.start+' · '+r.also.status+' · '+r.also.post)+'</p>';
      if(r.auto)body+='<p class="rv-help">Boîte automatique obligatoire</p>';
      if(x?.blocked)body+='<p class="rv-incident">'+e(x.blocked)+' · '+e(letter(x))+'</p>';
      if(r.prior&&!x)body+='<p>'+e(name(r.prior.inc))+' '+(r.prior.done?'assure':'doit assurer')+' la relève sur '+e(letter(r.prior))+'.</p>';
      const pointable=incoming&&!r.active&&r.group!=='parked'&&r.member&&!r.info?.fixed;
      const unconfirmed=pointable&&!r.ready&&r.group!=='absent';
      if(pick){
        const {x:post,entry}=pick;
        const take=payload(post,entry.id);
        const label=!post.source&&!from||post.stopped||post.individual?'Confirmer la prise de poste':
          entry.late?'Confirmer l’arrivée et la relève':'Valider la relève';
        body+=button(label+(post.v.id?' · '+letter(post):''),'take',true);
        calls.take=()=>finish(take);
      }
      if(unconfirmed){
        body+=button(r.late?'Confirmer son arrivée':pick?'Noter uniquement son arrivée':'Noter l’arrivée','arrive',!pick);
        calls.arrive=()=>finish({type:'arrival',personId:r.id,shiftId:to.id,checkIn:true});
      }
      if(pointable&&!r.prior){
        calls.reset=()=>incident(r.id,'resetArrival',back);
        calls.late=()=>incident(r.id,'late',back);
        calls.absent=()=>incident(r.id,'absent',back);
        if(r.group==='absent')body+=button('Corriger l’absence','reset');
        else if(r.st.checkIn){
          more+=button('Annuler le pointage','uncheck');
          calls.uncheck=()=>open('Annuler le pointage ?', '<p>'+e(r.name)+' retrouvera sa situation précédente.</p>'+button('Confirmer l’annulation','yes',true)+button('Retour','back'),
            {back,yes:()=>finish({type:'resetArrival',personId:r.id,shiftId:to.id})});
        }else if(!r.ready){
          body+='<div class="rv-tools">'+button(r.info?.type==='late'?'Modifier le retard':'Retard','late')+button('Absence','absent')+'</div>';
          if(r.info?.type==='late')more+=button('Annuler le retard','reset');
        }
      }
      if(r.ready&&!plan?.switched&&(!incoming||r.active)&&(!x?.done||r.active)){
        const departing=r.live&&(!incoming||x?.done);
        body+=button(isOutgoing(r)?'Départ sans relève':'Enregistrer le départ','depart');
        calls.depart=()=>open('Départ de '+r.name+' ?',
          (departing?'<p class="rv-incident">Le véhicule '+e(letter(r.live))+' restera à l’arrêt jusqu’à la prise de poste.</p>':'')+
          button('Confirmer le départ','yes',true)+button('Retour','back'),
          {back,yes:()=>finish({type:'depart',personId:r.id,shiftId:r.sh.id,...(x&&r.st.role==='Conducteur'?{targetShiftId:to.id,vehicleId:x.v.id,correctOutgoing:x.correctOutgoing}:{})})});
      }
      const link=pick?pick.x.v.id?pick.x:null:x||r.prior;
      if(link){
        const label=link.blocked?'Gérer l’arrêt':r.group==='absent'&&!r.prior?'Choisir un remplaçant':
          link.done?.temporary?'Retour ou annulation':link.done&&link.done.action!=='changePost'?'Voir ou annuler la relève':'Gérer le véhicule';
        const control=button(label+' · '+letter(link),'post',r.group==='absent'&&!r.prior||!!link.blocked&&!unconfirmed);
        if(link.blocked||link.done||r.group==='absent'||r.prior)body+=control;else more+=control;
        calls.post=()=>link.blocked?blockedPanel(link,r.group==='parked'?r.id:undefined):panel(link,pick?.entry.id||link.inc,!!pick&&pick.entry.id!==link.inc);
      }else if(incoming&&r.active&&r.history?.notificationId&&['handover','startDuty'].includes(r.history.action)){
        body+=button('Voir ou annuler la relève','post');
        calls.post=()=>panel({v:{id:''},out:r.history.replaces,done:r.history,staffRole:r.st.role},r.id);
      }else if(!incoming&&!r.ready&&!r.info?.fixed){
        body+=button('Vérifier la présence','presence');calls.presence=()=>presence(r.id,r.sh);
      }
      if(canEditPost(r)&&!r.st.temporary){
        const control=button(r.group==='parked'?'Réaffecter le bénévole':'Modifier le poste actuel','edit');
        calls.edit=()=>editCurrent(r,back);
        if(r.group==='parked'||r.active&&incoming||!plan)body+=control;else more=control+more;
      }
      if(!link||r.group==='parked')more+=button('Changements de poste','posts');
      if(more)body+='<details class="rv-note rp-more"><summary>Autres options</summary>'+more+'</details>';
      open(heading,body,calls);
      plan?.listen();
    }
    if(ctx.board){root.ShiftRoster.mount(host,roster,items,ctx.board,e,personSheet,x=>panel(x,x.inc),{time:to.start,failed:ctx.failed,sending:ctx.sending});feedback();}
    host.querySelectorAll('[data-car]').forEach(b=>b.onclick=()=>{const x=items.find(r=>r.v.id===b.dataset.car);panel(x,x.inc);});
    host.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{const id=b.dataset.person,side=b.dataset.side==='out',sh=side?from:to;
      const link=suspended.get(id);
      if(link){blockedPanel(link.car,id);return;}
      const match=events.find(t=>!t.vehicleId && t.shiftId===sh.id && t.personId===id && t.action==='handover' && (side?t.presence==='Parti':t.presence==='Présent'));
      if(match){panel({v:{id:''},out:side?id:match.replaces,done:match},side?match.replacedBy:id);return;}
      if(!from){presence(id,to);return;}
      open(name(id),button(side?'Est remplacé par…':'Remplace…','choose',true)+button('Présence / départ','presence'),{presence:()=>presence(id,sh),choose:()=>{
        if(side){choices({v:{id:''},out:id});return;}
        const opts=outs.filter(x=>x.id!==id && x.st.role==='Chargeur' && !events.some(t=>t.shiftId===from.id&&t.personId===x.id&&t.action==='handover'&&t.presence==='Parti'));
        open('Qui est remplacé ?','<label>Sortant<select>'+opts.map(x=>'<option value="'+e(x.id)+'">'+e(name(x.id))+'</option>').join('')+'</select></label>'+button('Continuer','next',true),{next:()=>{const out=dialog.querySelector('select').value;if(out)panel({v:{id:''},out},id);}});
      }});
    });
    host.querySelector('[data-command=posts]').onclick=ctx.posts;
    return ()=>{if(receiptTimer)clearTimeout(receiptTimer);close();};
  }
  root.ScreenHandover={mount};
})(window);
