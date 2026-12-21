(function(root){
  'use strict';
  function mount(host,d,ctx){
    const H=root.RunnerHandover, now=ctx.now(), pair=H.boundary(d,now), e=ctx.esc;
    let dialog,focusFrom;
    const people=new Map((d.people||[]).map(p=>[p.id,p]));
    const name=id=>{const p=people.get(id);return p?[p.firstName,p.lastName].filter(Boolean).join(' '):(id||'À affecter');};
    const button=(text,action,primary=false)=>'<button type="button" class="button '+(primary?'primary':'secondary')+'" data-command="'+action+'">'+e(text)+'</button>';
    function close(){if(dialog){dialog.close();dialog.remove();dialog=null;ctx.resume();if(focusFrom&&focusFrom.isConnected)focusFrom.focus();}}
    function open(title,body,actions){
      if(!dialog){focusFrom=document.activeElement;dialog=document.createElement('dialog');dialog.className='runner-sheet';document.body.append(dialog);ctx.pause();dialog.addEventListener('cancel',ev=>{ev.preventDefault();close();});}
      dialog.innerHTML='<h2 id="reliefTitle">'+e(title)+'</h2>'+body+'<p role="alert"></p>'+button('Fermer','close');dialog.setAttribute('aria-labelledby','reliefTitle');
      dialog.onclick=async ev=>{const b=ev.target.closest('button[data-command]');if(!b||b.disabled)return;
        if(b.dataset.command==='close'){close();return;}
        const fn=actions[b.dataset.command];if(!fn)return;
        b.disabled=true;try{await fn(b);}catch(err){if(dialog)dialog.querySelector('[role=alert]').textContent=err.message;}finally{b.disabled=false;}
      };
      if(!dialog.open)dialog.showModal();
    }
    function finish(payload){return Promise.resolve().then(()=>ctx.save({...payload,at:new Date(ctx.now()).toISOString()})).then(()=>{close();ctx.refresh();});}
    if(!pair){host.innerHTML='<article class="card"><h2>Relève en direct</h2><p>La prochaine relève s’ouvre 30 minutes avant le début du créneau.</p>'+button('Changements de poste','posts')+'</article>';host.querySelector('button').onclick=ctx.posts;return close;}
    const {from,to}=pair, boundary=H.period(to)[0],events=H.effective(d.terrain),vehicles=(d.vehicles||[]).filter(v=>!v.deleted);
    const members=sh=>sh?H.members(d,sh.id).map(id=>({id,st:H.state(d,id,sh.id,sh===from?boundary-1:boundary)})):[];
    const outs=members(from),ins=members(to);
    function record(v){const drivers=(rows)=>rows.filter(p=>p.st.role==='Conducteur' && p.st.vehicleId===v.id);
      const out=drivers(outs),inc=drivers(ins).filter(m=>{
        const plan=H.planned(d,m.id,to.id,boundary);
        return (plan.role==='Conducteur' && plan.vehicleId===v.id) || m.st.presence==='Présent';
      });
      const taken=events.filter(t=>!t.replacedBy && t.shiftId===to.id && t.vehicleId===v.id && ['startDuty','handover'].includes(t.action) && t.presence==='Présent').at(-1);
      const holder=taken && H.state(d,taken.personId,to.id,now);
      const done=holder && holder.presence==='Présent' && holder.vehicleId===v.id?taken:null;
      const departure=events.filter(t=>t.action==='depart' && t.vehicleId===v.id && (t.shiftId===from?.id || t.shiftId===to.id)).at(-1);
      const stopped=!done && !!departure;
      const plannedChange=events.filter(t=>t.kind==='reliefPlan'&&t.shiftId===to.id&&t.vehicleId===v.id).at(-1);
      const assigned=done?done.personId:stopped&&departure.shiftId===to.id?'':plannedChange?plannedChange.personId:inc.length===1?inc[0].id:'', outgoing=done?.replaces || (stopped?departure.personId:plannedChange?.outgoingId || (out.length===1?out[0].id:''));
      const status=assigned&&H.state(d,assigned,to.id,now),colour=status&&H.colour(status,boundary,now);
      const declaredLate=status?.presence==='En retard';
      const unavailable=H.unavailableAt(d,to,assigned,now);
      const absent=unavailable||status?.presence==='Absent'||people.get(assigned)?.status==='Absent';
      const eta=declaredLate && Number.isFinite(Date.parse(status.lateUntil))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'}).format(new Date(status.lateUntil)):'';
      const delayLabel=declaredLate?'Entrant en retard'+(eta?' · '+eta:''):'Relève en retard';
      const late=!done && !absent && (declaredLate || colour && colour.kind==='red' && status.presence!=='Absent' || (!status && now>=boundary+15*60000));
      const issue=v.active===false?'Véhicule HS':v.breakdownAlert?'Panne signalée':done?'':H.reservedA(v,now)?'Réservé de 19 h à 22 h':out.length>1||inc.length>1?'Double affectation':!assigned?'Entrant à affecter':from&&!outgoing?'Sortant à identifier':unavailable?'Entrant indisponible':absent?'Entrant absent':late?delayLabel:out.some(x=>x.st.presence==='Absent')?'Sortant absent':'';
      return {v,originalOut:out.length===1?out[0].id:'',correctOutgoing:stopped?'':plannedChange?.correctOutgoing||'',out:outgoing,inc:assigned,done,late,issue,entrantIncident:!done && (absent||declaredLate),plannedChange,stopped,source:stopped&&departure.shiftId===to.id?to:from};
    }
    const items=vehicles.map(record), completed=items.filter(x=>x.done).length;
    function line(x){
      const label=(x.stopped && !x.issue?'En attente':x.issue)|| (x.done?(x.done.pendingState?'Effectuée · à synchroniser':'Effectuée'):'En attente');
      return '<button class="rv-line '+(x.issue||x.stopped?'rv-alert':x.done?'rv-done':'rv-wait')+'" data-car="'+e(x.v.id)+'"><b>'+e(x.v.letter||x.v.plate||x.v.id)+'</b><span>'+(x.stopped?'Véhicule à l’arrêt → ':!x.done&&from?e(name(x.out))+' → ':'')+e(name(x.inc))+'</span><small>'+e((x.issue?'! ':x.done?'✓ ':'◷ ')+label)+'</small></button>';
    }
    function extra(rows,side){return rows.filter(x=>x.st.role!=='Conducteur'||!vehicles.some(v=>v.id===x.st.vehicleId)).map(x=>'<button class="rv-line" data-person="'+e(x.id)+'" data-side="'+side+'"><b>'+e(name(x.id))+'</b><span>'+e(x.st.role)+'</span><small>'+e(side==='out'&&x.st.presence==='Attendu'?'Présence non confirmée':x.st.presence)+'</small></button>').join('');}
    host.innerHTML='<section class="rv-board"><h2>Relève de '+e(to.start)+'</h2><div class="rv-count"><b>'+completed+(completed===1?' effectuée':' effectuées')+'</b><span>'+(items.length-completed)+' en attente</span><span>'+items.filter(x=>x.late).length+' en retard</span></div><progress aria-label="Relèves effectuées" max="'+Math.max(items.length,1)+'" value="'+completed+'"></progress>'+
      items.filter(x=>x.issue||x.stopped).map(line).join('')+items.filter(x=>!x.done&&!x.issue&&!x.stopped).map(line).join('')+
      '<details><summary>Relèves effectuées ('+completed+')</summary>'+items.filter(x=>x.done&&!x.issue).map(line).join('')+'</details><details><summary>Chargeurs et bénévoles sans véhicule</summary><h3>Sortants</h3>'+extra(outs,'out')+'<h3>Entrants</h3>'+extra(ins,'in')+'</details>'+button('Changements de poste','posts')+'</section>';
    function presence(id,sh){const state=H.state(d,id,sh.id,now);
      open(name(id),'<p>'+e(state.role+' · '+state.presence)+'</p><label>Situation<select name="status"><option value="arrival">Présent</option><option value="late">En retard</option><option value="absent">Absent</option><option value="depart">Parti</option></select></label><label>Heure prévue en cas de retard<input name="time" type="time"></label><label>Motif<textarea name="note"></textarea></label>'+button('Enregistrer','save',true),{save:()=>{const time=dialog.querySelector('[name=time]').value;return finish({type:dialog.querySelector('select').value,shiftId:sh.id,personId:id,note:dialog.querySelector('textarea').value,lateUntil:time?new Date(H.period({...sh,start:time})[0]).toISOString():''});}});
    }
    function payload(x,id){
      const source=x.source||from;
      return {correctOutgoing:x.correctOutgoing||'',type:source?'handover':'startDuty',fromShiftId:source?.id||'',shiftId:to.id,outgoingId:x.out,incomingId:id,vehicleId:x.v.id||'',external:!ins.some(m=>m.id===id)};
    }
    function canTake(x,id){
      if(!id || id===x.out || items.some(r=>r.v.id!==x.v.id && (r.inc===id||r.out===id)))return false;
      const p={...payload(x,id),note:'Sélection terrain',at:new Date(now).toISOString()};
      try{p.expected=H.expectations(d,p);H.prepare(d,{id:'selection',role:'referent'},p,'selection');return true;}catch{return false;}
    }
    function choices(x){
      const options=[...people.keys()].filter(id=>canTake(x,id));
      open('Choisis le bénévole',select('Entrant','entrant','',options)+button('Continuer','next',true),{next:()=>{const id=dialog.querySelector('select').value;if(id)panel(x,id,true);}});
    }
    function select(label,field,current,ids,blank='Choisis une personne',optionLabel=name){
      const opts=[...new Set([current,...ids].filter(Boolean))].map(id=>'<option value="'+e(id)+'"'+(id===current?' selected':'')+'>'+e(optionLabel(id))+'</option>').join('');
      return '<label>'+e(label)+'<select name="'+field+'"><option value="">'+e(blank)+'</option>'+opts+'</select></label>';
    }
    function incident(id){
      open(name(id),'<label>Situation<select name="status"><option value="late">Retard</option><option value="absent">Absence</option></select></label><label data-time>Arrivée prévue<input type="time"></label><label>Motif<textarea maxlength="1000"></textarea></label>'+button('Enregistrer','save',true),{save:()=>{
        const type=dialog.querySelector('select').value,time=dialog.querySelector('[type=time]').value;
        return finish({type,shiftId:to.id,personId:id,note:dialog.querySelector('textarea').value,lateUntil:type==='late'&&time?new Date(H.period({...to,start:time})[0]).toISOString():''});
      }});
      dialog.querySelector('select').onchange=ev=>{dialog.querySelector('[data-time]').hidden=ev.target.value==='absent';};
    }
    function panel(x,id,changed=false){
      const title=x.v.id?'Véhicule '+(x.v.letter||x.v.plate||x.v.id):'Relève du chargeur',source=x.source||from;
      const car=items.find(r=>r.v.id===x.v.id);
      const noteNeeded=changed || (id && !ins.some(p=>p.id===id) && !x.plannedChange && !x.done);
      let body='';
      if(x.done)body='<p>En poste · <b>'+e(name(id))+'</b></p>';
      else {
        if(x.stopped)body='<p><b>Véhicule à l’arrêt</b> · dernier départ : '+e(name(x.out))+'</p>';
        else if(source && x.v.id){
          const options=outs.filter(m=>m.id!==id && !m.st.replacedBy &&
            (m.st.presence==='Présent' || (!car?.originalOut && !m.st.vehicleId && m.st.role==='Conducteur' && m.st.presence==='Attendu')) &&
            (!m.st.vehicleId||m.st.vehicleId===x.v.id) && !['Absent','Désisté'].includes(people.get(m.id)?.status) && people.get(m.id)?.active!==false && !items.some(r=>r.v.id!==x.v.id && (r.out===m.id || r.inc===m.id)));
          body=select('Sortant','outgoing',x.out,options.map(m=>m.id),'Choisis la personne en poste');
          if(!x.out)body+='<p>Identifie d’abord le conducteur en poste sur ce véhicule.</p>';
        }else body='<p>Sortant · '+e(source?name(x.out):'Premier créneau')+'</p>';
        const chargers=new Set(ins.filter(m=>m.st.role==='Chargeur').map(m=>m.id));
        const candidates=[...people.keys()].filter(pid=>pid!==id && (H.state(d,pid,to.id,now).presence!=='En retard' || pid===x.returningId) && canTake(x,pid));
        if(!x.inc && !x.entrantIncident)candidates.sort((a,b)=>Number(ins.some(m=>m.id===b&&m.st.role==='Conducteur'))-Number(ins.some(m=>m.id===a&&m.st.role==='Conducteur')));
        if(x.entrantIncident)candidates.sort((a,b)=>Number(chargers.has(b))-Number(chargers.has(a)));
        body+=select('Entrant prévu','incoming',id,candidates,'Choisis une personne',pid=>name(pid)+(chargers.has(pid)?' · Chargeur':''));
        if(x.entrantIncident && id===car?.inc && !candidates.some(pid=>chargers.has(pid)))body+='<p>Aucun chargeur disponible pour ce véhicule.</p>';
      }
      if(x.issue && (!changed || !['Entrant à affecter','Sortant à identifier'].includes(x.issue)))body+='<p role="status">'+e(x.issue)+'</p>';
      if(noteNeeded)body+='<label>Motif de la modification<textarea maxlength="1000" required></textarea></label>';
      if(!x.done && id && canTake(x,id))body+=button(H.state(d,id,to.id,now).presence==='En retard'?'Confirmer son arrivée et valider la relève':'Valider la relève','confirm',true);
      if(changed && id && canTake(x,id))body+=button('Enregistrer la relève prévue','plan');
      if(x.done)body+=button('Annuler cette relève','undo');
      if(x.done?.temporary)body+=button('Rendre le véhicule','return');
      if(!x.done && id)body+=button('Retard ou absence de l’entrant','inc');
      if(!x.done && !x.stopped && x.out && source)body+=button('Départ du sortant','out');
      if(x.v.id)body+=button('État du véhicule / panne','vehicle');
      body+=button('Réaffecter un poste','posts');
      const commit=(plan)=>{const note=(dialog.querySelector('textarea')?.value||'').trim();if(noteNeeded&&!note)throw Error('Indique le motif de la modification.');const p=payload(x,id);return finish({...p,type:plan?'planReplacement':p.type,note});};
      open(title,body,{confirm:()=>commit(false),plan:()=>commit(true),inc:()=>incident(id),
        return:()=>panel({...x,out:id,source:to,done:null,returningId:x.done.coverFor},'',true),
        out:()=>open('Enregistrer le départ de '+name(x.out)+' ?',button('Confirmer le départ','yes',true),{yes:()=>finish({type:'depart',shiftId:source.id,targetShiftId:to.id,correctOutgoing:x.correctOutgoing,personId:x.out,vehicleId:x.v.id})}),
        undo:()=>open('Annuler cette relève ?',button('Confirmer l’annulation','yes',true),{yes:()=>finish({...payload(x,id),type:'undo',undoGroup:x.done.notificationId})}),
        vehicle:()=>{close();ctx.vehicle(x.v.id);},posts:()=>{close();ctx.posts();}});
      const incoming=dialog.querySelector('[name=incoming]'),outgoing=dialog.querySelector('[name=outgoing]');
      if(incoming)incoming.onchange=()=>panel(x,incoming.value,x.out!==car?.out || incoming.value!==car?.inc);
      if(outgoing)outgoing.onchange=()=>{const next={...x,out:outgoing.value,correctOutgoing:outgoing.value===car?.originalOut?'':car?.originalOut};panel(next,id===next.out?'':id,next.out!==car?.out || id!==car?.inc);};
    }
    host.querySelectorAll('[data-car]').forEach(b=>b.onclick=()=>{const x=items.find(r=>r.v.id===b.dataset.car);panel(x,x.inc);});
    host.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{const id=b.dataset.person,side=b.dataset.side==='out',sh=side?from:to;
      const match=events.find(t=>t.shiftId===sh.id && t.personId===id && t.action==='handover' && (side?t.presence==='Parti':t.presence==='Présent'));
      if(match){panel({v:{id:''},out:side?id:match.replaces,done:match},side?match.replacedBy:id);return;}
      if(!from){presence(id,to);return;}
      open(name(id),button(side?'Est remplacé par…':'Remplace…','choose',true)+button('Présence / départ','presence'),{presence:()=>presence(id,sh),choose:()=>{
        if(side){choices({v:{id:''},out:id});return;}
        const opts=outs.filter(x=>x.id!==id && x.st.role==='Chargeur' && !events.some(t=>t.shiftId===from.id&&t.personId===x.id&&t.action==='handover'&&t.presence==='Parti'));
        open('Qui est remplacé ?','<label>Sortant<select>'+opts.map(x=>'<option value="'+e(x.id)+'">'+e(name(x.id))+'</option>').join('')+'</select></label>'+button('Continuer','next',true),{next:()=>{const out=dialog.querySelector('select').value;if(out)panel({v:{id:''},out},id);}});
      }});
    });
    host.querySelector('[data-command=posts]').onclick=ctx.posts;
    return close;
  }
  root.ScreenHandover={mount};
})(window);
