/* Moteur partagé navigateur / Apps Script : relève réelle, sans modifier le prévu. */
var RunnerHandover = (function () {
  'use strict';
  var MIN=60000;
  function lastWhere(rows,match){
    for(let i=rows.length-1;i>=0;i--)if(match(rows[i]))return rows[i];
  }
  function active(r){return r&&!r.deleted&&r.active!==false;}
  var periodCache=new Map();
  function period(r){
    function stamp(t,extra){var d=new Date(r.date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+extra);var target=Date.parse(d.toISOString().slice(0,10)+'T'+t+':00Z'),guess=target;
      for(var i=0;i<3;i++){var p={};new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).forEach(function(x){p[x.type]=x.value;});guess+=target-Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');}return guess;}
    if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')||!/^\d{2}:\d{2}$/.test(r.start||'')||!/^\d{2}:\d{2}$/.test(r.end||''))return [Infinity,Infinity];
    var key=[r.date,r.start,r.end].join('/');if(!periodCache.has(key)){if(periodCache.size>1000)periodCache.clear();var extra=r.start<'06:00'?1:0;periodCache.set(key,[stamp(r.start,extra),stamp(r.end,extra+(r.end<=r.start?1:0))]);}return periodCache.get(key);
  }
  function effective(rows){
    var all=(rows||[]).filter(active), undone=new Set(all.filter(r=>r.action==='undo').map(r=>r.undoId));
    return all.filter(r=>r.action!=='undo'&&!undone.has(r.id));
  }
  const screenEvents=new WeakMap();
  function ordered(rows){
    if(screenEvents.has(rows))return screenEvents.get(rows);
    const entries=effective(rows).map((r,i)=>({r,i,time:Date.parse(r.at||r.createdAt)||0}))
      .sort((a,b)=>a.time-b.time||a.i-b.i).map(x=>x.r);
    if(rows&&Object.isFrozen(rows))screenEvents.set(rows,entries);
    return entries;
  }
  function latest(d,pid,sid){return ordered(d.terrain).filter(function(r){return r.kind!=='reliefPlan'&&r.personId===pid&&r.shiftId===sid;}).slice(-1)[0]||null;}
  function planned(d,pid,sid,at){var sh=(d.shifts||[]).find(function(s){return s.id===sid;}),rs=(d.rotations||[]).filter(function(r){return active(r)&&r.personId===pid&&r.shiftId===sid;}).sort(function(a,b){return period(Object.assign({date:sh.date},a))[0]-period(Object.assign({date:sh.date},b))[0];});
    return rs.find(function(r){var t=period(Object.assign({date:sh.date},r));return t[0]<=at&&at<t[1];})||rs.find(function(r){return period(Object.assign({date:sh.date},r))[0]>=at;})||rs[rs.length-1]||{};}
  // Un pointage constate l’arrivée sans donner les clés. Une permutation ne
  // déplace que la proposition du collègue, jamais sa présence ou son poste réel.
  function personState(d,pid,sid,at){
    const events=ordered(d.terrain).filter(r=>r.shiftId===sid);
    const last=lastWhere(events,r=>r.personId===pid&&r.kind!=='reliefPlan');
    const relief=lastWhere(events,r=>r.personId===pid&&r.kind==='relief');
    const plan=planned(d,pid,sid,at);
    const checkIn=!!relief?.checkIn;
    const tentative=!relief||checkIn||['Attendu','Absent','En retard'].includes(relief.presence);
    const vehicleId=tentative&&plan.role?plan.vehicleId||'':relief?.vehicleId||'';
    const pending=!!last?.pendingState||!!d.pendingPositions?.has(sid+'/'+pid);
    return {personId:pid,shiftId:sid,head:last?.id||'',role:last?.role||plan.role||'À affecter',vehicleId,
      presence:relief?.presence||'Attendu',checkIn,lateUntil:relief?.lateUntil||'',at:relief?.at||'',
      temporary:!!relief?.temporary,replacedBy:relief?.replacedBy||'',pending};
  }
  function members(d,sid){return Array.from(new Set((d.assignments||[]).filter(function(a){return active(a)&&a.shiftId===sid;}).map(function(a){return a.personId;}).concat(effective(d.terrain).filter(function(t){return t.kind==='relief'&&t.shiftId===sid;}).map(function(t){return t.personId;}))));}
  function boundary(d,now){var shifts=(d.shifts||[]).filter(active).sort(function(a,b){return period(a)[0]-period(b)[0];}), candidates=shifts.filter(function(s){var t=period(s);return now>=t[0]-30*MIN&&now<t[1];});
    var to=candidates[candidates.length-1];if(!to)return null;var begin=period(to)[0],from=shifts.filter(function(s){return s.id!==to.id&&period(s)[0]<begin&&period(s)[1]>=begin-30*MIN;}).slice(-1)[0]||null;return {from:from,to:to};}
  function colour(state,start,now){if(state.presence==='Absent')return {kind:'red',label:'Absent'};if(state.presence==='Parti')return {kind:'neutral',label:'Parti'};if(state.presence==='Présent')return {kind:'green',label:'Présent'};
    var deadline=state.lateUntil?Date.parse(state.lateUntil):start+15*MIN;
    if(now>=deadline)return {kind:'red',label:state.presence==='En retard'?'Retard dépassé':'Arrivée non confirmée'};
    if(state.presence==='En retard')return {kind:'orange',label:'Retard validé'};
    return now>=start-30*MIN?{kind:'orange',label:'Attendu · relève imminente'}:{kind:'neutral',label:'Prévu'};}
  function unavailableAt(d,shift,id,at){
    if(!shift||!id)return false;
    const time=Math.max(at,period(shift)[0]);
    return (d.arbitrations||[]).some(a=>{
      if(!active(a)||a.status!=='Accepté'||a.personId!==id||a.shiftId!==shift.id||!a.absenceStart||!a.absenceEnd)return false;
      const span=period({date:shift.date,start:a.absenceStart,end:a.absenceEnd});
      return span[0]<=time && time<span[1];
    });
  }
  function unavailableDriver(d,shift,vehicle,at){
    if(!vehicle)return null;
    const time=Math.max(at,period(shift)[0]);
    const scheduled=members(d,shift.id).filter(id=>{
      const r=planned(d,id,shift.id,time);
      return r.role==='Conducteur' && r.vehicleId===vehicle;
    });
    if(scheduled.length!==1)return null;
    const state=personState(d,scheduled[0],shift.id,time);
    const person=(d.people||[]).find(p=>p.id===state.personId);
    return ['Absent','En retard','Parti'].includes(state.presence)||person?.status==='Absent'||unavailableAt(d,shift,state.personId,at)?state:null;
  }
  function incidentInfo(d,shift,id,at){
    if(!id||!shift)return null;
    const st=personState(d,id,shift.id,at), person=(d.people||[]).find(p=>p.id===id);
    if(unavailableAt(d,shift,id,at)||!active(person)||['Désisté','Inactif'].includes(person.status))
      return {type:'unavailable',label:'Indisponible',reason:'Indisponibilité',fixed:true};
    if(person.status==='Absent'||st.presence==='Absent')
      return {type:'absent',label:'Absent',reason:'Absence',fixed:person.status==='Absent'};
    if(st.presence==='Parti')return {type:'depart',label:'Parti',reason:'Départ',fixed:true};
    if(st.presence!=='En retard')return null;
    const eta=Number.isFinite(Date.parse(st.lateUntil))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'}).format(new Date(st.lateUntil)):'';
    return {type:'late',label:'En retard'+(eta?' · '+eta:''),reason:'Retard',eta};
  }
  function vehicleHead(d,id){return id?ordered(d.terrain).filter(function(t){return t.kind==='relief'&&t.vehicleId===id;}).map(function(t){return t.id;}).slice(-1)[0]||'':'';}
  function breakdowns(d,v){
    return (d.incidents||[]).filter(i=>active(i)&&i.vehicleId===v.id&&i.type==='Panne'&&i.status!=='Clos');
  }
  function vehicleBlock(d,v){
    if(!v||v.deleted||v.sourceReturned)return 'Véhicule restitué';
    if(v.breakdownAlert||breakdowns(d,v).length)return 'Panne signalée';
    if(v.active===false)return 'Véhicule HS';
    return '';
  }
  // Une proposition est réservée jusqu’à son remplacement ou à la prise de poste.
  function reservations(d,sid){
    const cars=new Map();
    for(const r of ordered(d.terrain)){
      if(r.action==='changePost'){
        if(r.shiftId===sid&&r.releasedVehicleId)cars.delete(r.releasedVehicleId);
        if(r.shiftId!==sid&&r.targetShiftId===sid){
          if(cars.has(r.vehicleId))cars.get(r.vehicleId).outgoing=r.personId;
          if(cars.has(r.releasedVehicleId))cars.get(r.releasedVehicleId).outgoing='';
        }
      }
      if(r.shiftId!==sid || !r.vehicleId)continue;
      if(r.action==='depart')cars.delete(r.vehicleId);
      if(r.kind==='reliefPlan' || (['handover','startDuty','changePost'].includes(r.action) && r.presence==='Présent' && !r.replacedBy))
        cars.set(r.vehicleId,{incoming:r.personId,outgoing:r.outgoingId||r.replaces||''});
    }
    return cars;
  }
  function reservedElsewhere(d,p){
    return [...reservations(d,p.shiftId)].some(([v,r])=>v!==p.vehicleId &&
      ([r.incoming,r.outgoing].includes(p.incomingId) || (p.outgoingId && [r.incoming,r.outgoing].includes(p.outgoingId))));
  }
  function expectations(d,p){var e={};
    if(p.vehicleId){
      const last=lastWhere(ordered(d.terrain),t=>t.vehicleId===p.vehicleId&&t.shiftId===p.shiftId&&t.kind==='standby');
      if(last||p.type==='vehicleWait')e.standby=last?.id||'';
    }
    if(p.type==='changePost')e.posts=postSignature(d,p,Date.parse(p.at));
    const plan=ordered(d.terrain).filter(x=>x.kind==='reliefPlan'&&x.shiftId===p.shiftId&&(p.vehicleId?x.vehicleId===p.vehicleId:x.outgoingId===p.outgoingId)).at(-1);
    if(plan)e.plan=plan.id;
    if(p.byPerson&&p.vehicleId){
      const ids=[p.incomingId,...(d.rotations||[]).filter(r=>active(r)&&r.shiftId===p.shiftId&&r.vehicleId===p.vehicleId).map(r=>r.personId)].filter(Boolean);
      e.choice=JSON.stringify([...new Set(ids)].sort().map(id=>{
        const st=personState(d,id,p.shiftId,Date.parse(p.at));
        return [id,st.vehicleId,st.role,st.head,vehicleHead(d,st.vehicleId)];
      }));
    }
[[p.correctOutgoing,p.fromShiftId||p.shiftId],[p.personId,p.shiftId],[p.outgoingId,p.fromShiftId],[p.incomingId,p.shiftId]].filter(function(x){return x[0]&&x[1];}).forEach(function(x){e[x[1]+'/'+x[0]]=(latest(d,x[0],x[1])||{}).id||'';});if(p.vehicleId)e['vehicle/'+p.vehicleId]=vehicleHead(d,p.vehicleId);return e;}
  function reservedA(v,at){
    if((v.letter||v.id)!=='A')return false;
    const hour=Number(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'})
      .formatToParts(new Date(at)).find(part=>part.type==='hour').value);
    return hour>=19&&hour<22;
  }
  function automatic(v){return /^auto/i.test(v?.gearbox||v?.transmission||'');}
  function compatible(v,who){
    return !!v&&!!who&&!(who.forbidC3&&/C3/i.test(v.model||''))&&
      (who.gearbox!=='Automatique'||automatic(v));
  }
  // Vérifie la proposition de terrain à partir des données du serveur.
  // Une affectation indicative peut bouger. Une réservation explicite ou une
  // présence au volant ne peut pas être écrasée depuis un autre poste.
  function personChoice(d,p,shift,at){
    const who=d.people.find(x=>x.id===p.incomingId);
    const target=d.vehicles.find(x=>x.id===p.vehicleId);
    const st=personState(d,p.incomingId,shift.id,at);
    if(!who||!target||!shift)throw Error('Poste ou personne introuvable.');
    const holds=reservations(d,shift.id);
    const slots=ordered(d.terrain).filter(r=>r.shiftId===shift.id);
    const inPost=id=>slots.some(r=>r.personId===id&&['handover','startDuty','changePost'].includes(r.action)&&r.presence==='Présent'&&!r.replacedBy&&
      personState(d,id,shift.id,at).presence==='Présent'&&!personState(d,id,shift.id,at).replacedBy);
    if(inPost(p.incomingId))throw Error('Cette personne est déjà en poste.');
    if(slots.some(r=>r.vehicleId===p.vehicleId&&r.personId!==p.outgoingId&&!r.replacedBy&&
      ['handover','startDuty','changePost'].includes(r.action)&&inPost(r.personId)&&personState(d,r.personId,shift.id,at).vehicleId===r.vehicleId))throw Error('Ce véhicule est déjà en poste.');
    const changing=st.role==='Conducteur'&&st.vehicleId&&st.vehicleId!==target.id;
    if(changing&&(p.type==='planReplacement'||(st.presence==='Présent'&&!st.checkIn)))
      throw Error('Cette personne est déjà au volant ou réservée.');
    const assigned=members(d,shift.id).map(id=>personState(d,id,shift.id,at)).filter(x=>x.role==='Conducteur'&&!x.replacedBy&&x.presence!=='Parti');
    const other=assigned.filter(x=>x.vehicleId===target.id&&x.personId!==who.id);
    if(other.length>1)throw Error('Plusieurs conducteurs sont prévus sur ce véhicule.');
    const displaced=other[0],partner=displaced&&d.people.find(x=>x.id===displaced.personId);
    const free=v=>active(v)&&!vehicleBlock(d,v)&&!reservedA(v,at)&&!holds.has(v.id)&&v.id!==target.id;
    const needed=assigned.filter(x=>x.personId!==who.id&&d.people.find(a=>a.id===x.personId)?.gearbox==='Automatique'&&
      !['absent','unavailable','depart'].includes(incidentInfo(d,shift,x.personId,at)?.type)&&
      ![...holds.values()].some(h=>h.incoming===x.personId));
    if(automatic(target)&&who.gearbox!=='Automatique'&&needed.length){
      const autos=d.vehicles.filter(v=>free(v)&&automatic(v));
      const restricted=needed.filter(x=>d.people.find(a=>a.id===x.personId)?.forbidC3);
      if(autos.length<needed.length||autos.filter(v=>!/C3/i.test(v.model||'')).length<restricted.length)
        throw Error('Garde une boîte automatique pour les conducteurs qui en ont besoin.');
    }
    if(!partner||!changing&&!(st.role==='Conducteur'&&!st.vehicleId)||
      ['absent','unavailable','depart'].includes(incidentInfo(d,shift,partner.id,at)?.type))return null;
    const source=d.vehicles.find(x=>x.id===st.vehicleId);
    if(holds.has(st.vehicleId)&&holds.get(st.vehicleId).incoming===who.id)throw Error('Cette personne est déjà réservée.');
    // Une proposition incompatible reste sans véhicule jusqu’au prochain choix.
    return {personId:partner.id,fromVehicleId:st.vehicleId||'',vehicleId:source&&free(source)&&compatible(source,partner)?source.id:''};
  }
  // Appliquer les changements non synchronisés à une copie de la vue du terrain.
  // Le journal conserve les deux propositions avant/après, même si le réseau coupe.
  function projectPositions(d,rows){
    for(const row of rows){
      const undo=row.action==='undo';
      const entry=undo?d.terrain.find(t=>t.id===row.undoId):row;
      if(row.pendingState&&undo&&entry){
        (d.pendingPositions||(d.pendingPositions=new Set())).add(entry.shiftId+'/'+entry.personId);
      }
      const swap=entry?.suggestion;
      if(!swap)continue;
      const shift=(d.shifts||[]).find(sh=>sh.id===entry.shiftId);
      if(!shift)continue;
      const at=Math.max(Date.parse(entry.at),period(shift)[0]);
      const change=new Map([[entry.personId,undo?swap.fromVehicleId:entry.vehicleId],
        [swap.personId,undo?entry.vehicleId:swap.vehicleId]]);
      if(row.pendingState)for(const id of change.keys())(d.pendingPositions||(d.pendingPositions=new Set())).add(entry.shiftId+'/'+id);
      d.rotations=d.rotations.map(r=>{
        if(!change.has(r.personId)||r.shiftId!==shift.id||r.role!=='Conducteur')return r;
        const span=period({...shift,start:r.start||shift.start,end:r.end||shift.end});
        return span[0]<=at&&at<span[1]?{...r,vehicleId:change.get(r.personId)}:r;
      });
    }
  }
  function postSignature(d,p,at){
    const sh=d.shifts.find(s=>s.id===p.shiftId);
    if(!sh)return '';
    const people=[p.personId,p.exchangeId].filter(Boolean).map(id=>{
      const st=personState(d,id,sh.id,at);
      return [id,st.head,st.presence,st.role,st.vehicleId];
    });
    const cars=new Set([p.vehicleId,...people.map(m=>m[4])].filter(Boolean));
    const trail=ordered(d.terrain);
    const heads=[...cars].map(id=>[id,lastWhere(trail,t=>t.vehicleId===id||t.releasedVehicleId===id)?.id||'']);
    return JSON.stringify([people,heads]);
  }
  // Une rectification porte sur les postes effectivement occupés d’un seul
  // créneau. La relève suivante et le pointage des arrivées restent distincts.
  function changePost(d,p,target,at,person,row,checkVehicle){
    const pair=boundary(d,at);
    if(!pair||![pair.to.id,pair.from?.id].includes(target.id)||pair.to.id!==p.targetShiftId)
      throw Error('La relève a changé. Rouvre la fiche.');
    const cars=vehicleReliefs(d,pair,at),events=ordered(d.terrain);
    const current=target.id===pair.to.id;
    function participant(id){
      const who=person(id,target.id,false),st=personState(d,id,target.id,at);
      if(st.presence!=='Présent'||st.checkIn||st.replacedBy||unavailableAt(d,target,id,at))
        throw Error('Choisis une personne présente et déjà en poste sur ce créneau.');
      if(!['Conducteur','Chargeur','Disponible'].includes(st.role)||who.role==='referent'&&st.role!=='Conducteur')
        throw Error('Ce poste est réservé au référent.');
      const vehicleId=st.role==='Conducteur'?st.vehicleId:'';
      const seat=cars.find(c=>c.v.id===vehicleId);
      if(vehicleId&&(!seat||(current?seat.done?.personId!==id:seat.done||seat.stopped||seat.out!==id)))
        throw Error('Le conducteur a changé. Actualise la relève.');
      return {id,who,st,vehicleId,role:st.role,seat};
    }
    const a=participant(p.personId),b=p.exchangeId?participant(p.exchangeId):null;
    const dest={role:p.role,vehicleId:p.vehicleId||''};
    if(b&&(a.id===b.id||dest.role!==b.role||dest.vehicleId!==b.vehicleId))
      throw Error('Vérifie les deux personnes de l’échange.');
    if(a.role===dest.role&&a.vehicleId===dest.vehicleId)throw Error('Choisis un autre poste.');
    const moves=b?[[a,b],[b,a]]:[[a,dest]];
    const ids=moves.map(([m])=>m.id);
    // Garder le conducteur temporaire et son retour liés au même véhicule.
    if(moves.some(([m])=>m.st.temporary))throw Error('Utilise « Rendre le véhicule » pour ce remplacement temporaire.');
    const touched=new Set(moves.flatMap(([m,to])=>[m.vehicleId,to.vehicleId]).filter(Boolean));
    for(const id of touched){
      const seat=cars.find(c=>c.v.id===id);
      if(!seat)throw Error('Véhicule introuvable.');
      const occupant=seat.done?.personId||(!seat.stopped&&seat.out);
      if(occupant&&!ids.includes(occupant))throw Error('Ce véhicule est occupé. Sélectionne aussi la personne à remplacer.');
      if(seat.done&&!current||!seat.done&&current&&seat.out&&!seat.stopped)
        throw Error('Valide la relève depuis la fiche du sortant.');
      if(!current&&seat.stopped&&seat.source?.id===pair.to.id)
        throw Error('Ce véhicule est passé au créneau suivant.');
      if(current&&!seat.done&&seat.inc&&!ids.includes(seat.inc))
        throw Error('Ce véhicule attend une relève. Ouvre la fiche de la personne prévue.');
      if(seat.plannedChange&&!seat.done&&ids.includes(seat.plannedChange.personId))
        throw Error('Cette personne est déjà prévue pour une autre relève.');
      if(seat.v.pendingService)throw Error('L’état du véhicule doit être synchronisé.');
    }
    const concurrent=(d.shifts||[]).filter(s=>active(s)&&s.id!==target.id&&
      (s.id===pair.to.id||s.id===pair.from?.id||period(s)[0]<=at&&at<period(s)[1]));
    for(const sh of concurrent){
      const conflict=members(d,sh.id).some(id=>{
        const st=personState(d,id,sh.id,at);
        return st.presence==='Présent'&&!st.checkIn&&!st.replacedBy&&
          (ids.includes(id)||st.role==='Conducteur'&&touched.has(st.vehicleId));
      });
      if(conflict)throw Error('Un poste est déjà occupé sur un autre créneau.');
    }
    return moves.map(([m,to])=>{
      if(!['Conducteur','Chargeur','Disponible'].includes(to.role)||(to.role==='Conducteur')!==!!to.vehicleId)
        throw Error('Sélectionne un véhicule ou un poste valide.');
      if(to.role==='Chargeur'&&(m.who.driverOnly||m.who.noLoader||m.who.role==='referent'))
        throw Error('Cette personne ne peut pas passer au chargement.');
      if(to.vehicleId){
        const car=cars.find(c=>c.v.id===to.vehicleId);
        checkVehicle(car.v,m.who);
        if(reservedA(car.v,at))throw Error('Ce véhicule est réservé de 19 h à 22 h.');
        if(members(d,target.id).some(id=>{
          const st=personState(d,id,target.id,at);
          return !ids.includes(id)&&st.role==='Conducteur'&&st.vehicleId===to.vehicleId&&!st.replacedBy&&st.presence!=='Parti';
        }))throw Error('Un autre conducteur est prévu sur ce véhicule.');
      }
      const released=!b&&m.vehicleId&&m.vehicleId!==to.vehicleId?m.vehicleId:'';
      const last=lastWhere(events,t=>t.personId===m.id&&t.shiftId===target.id&&t.kind==='relief');
      const seat=to.seat?.done;
      return row(m.id,target.id,{role:to.role,vehicleId:to.vehicleId,presence:'Présent',lateUntil:'',temporary:false,
        targetShiftId:pair.to.id,fromVehicleId:m.vehicleId,fromRole:m.role,releasedVehicleId:released,
        exchangeId:b?to.id:'',replaces:seat?.replaces||'',arrivedAt:last?.arrivedAt||last?.at||p.at,
        cause:'Changement de poste',note:String(p.note||'').trim().slice(0,1000)});
    });
  }
  function undoPost(d,p,target,at,records,row,checkVehicle){
    const trail=ordered(d.terrain),pair=boundary(d,at),affected=new Set(records.map(r=>r.personId));
    const cars=new Set(records.flatMap(r=>[r.vehicleId,r.fromVehicleId]).filter(Boolean));
    if(!pair||!records.some(r=>r.personId===p.personId)||records.some(r=>r.shiftId!==target.id||
      r.targetShiftId!==pair.to.id||latest(d,r.personId,target.id)?.id!==r.id))
      throw Error('Ce poste a changé depuis la modification.');
    const after=trail.slice(trail.indexOf(records.at(-1))+1);
    if(after.some(t=>cars.has(t.vehicleId)||cars.has(t.releasedVehicleId)||affected.has(t.personId)||affected.has(t.outgoingId)))
      throw Error('Une autre opération dépend de ce changement. Vérifie les postes.');
    return records.map(r=>{
      const who=d.people.find(x=>x.id===r.personId&&active(x));
      if(!who||['Absent','Désisté','Inactif'].includes(who.status)||unavailableAt(d,target,r.personId,at))
        throw Error('Cette personne n’est plus disponible.');
      if(r.fromRole==='Chargeur'&&(who.noLoader||who.driverOnly))throw Error('Chargement impossible.');
      if(r.fromVehicleId){
        const v=d.vehicles.find(v=>v.id===r.fromVehicleId);
        checkVehicle(v,who);
        if(reservedA(v,at))throw Error('Ce véhicule est réservé de 19 h à 22 h.');
      }
      return row(r.personId,r.shiftId,{undoId:r.id,undoGroup:p.undoGroup,targetShiftId:r.targetShiftId,
        fromRole:r.role,fromVehicleId:r.vehicleId,vehicleId:r.fromVehicleId,role:r.fromRole,cause:'Annulation du changement de poste'});
    });
  }
  function prepare(d,u,p,op){
    const rows=prepareAction(d,u,p,op);
    if(p.byPerson&&p.vehicleId&&['startDuty','handover'].includes(p.type)&&
      (p.fromShiftId!==p.shiftId||rows.some(r=>r.resumesAfter))){
      const change=personChoice(d,p,d.shifts.find(s=>s.id===p.shiftId),Date.parse(p.at));
      if(change)rows.find(r=>r.personId===p.incomingId&&r.shiftId===p.shiftId).suggestion=change;
    }
    return rows;
  }
  function prepareAction(d,u,p,op){
    if(!u||!['admin','referent'].includes(u.role))throw Error('Action réservée aux référents.');
    if(!p||!['vehicleWait','changePost','arrival','late','absent','resetArrival','depart','handover','undo','startDuty','planReplacement'].includes(p.type))throw Error('Action de relève inconnue.');
    if(!op||typeof op!=='string')throw Error('Identifiant d’action manquant.');
    var at=Date.parse(p.at);if(!Number.isFinite(at))throw Error('Heure de relève invalide.');
    var target=(d.shifts||[]).find(function(s){return active(s)&&s.id===p.shiftId;});if(!target)throw Error('Créneau inconnu.');
    var span=period(target);if(at<span[0]-30*MIN||at>span[1]+6*60*MIN)throw Error('Cette action concerne uniquement la relève en temps réel.');
    var expected=expectations(d,p);if(p.expected?.plan!==expected.plan)throw Error('Le remplaçant prévu a changé.');Object.keys(expected).forEach(function(k){if(!p.expected||p.expected[k]!==expected[k])throw Error('Conflit de relève : état modifié sur un autre appareil. Actualise puis arbitre cette action.');});
    function person(id,sid,external){var who=(d.people||[]).find(function(x){return active(x)&&x.id===id&&x.status!=='Désisté'&&x.status!=='Inactif'&&x.status!=='Absent';});if(!who)throw Error('Personne absente ou indisponible.');if(!members(d,sid).includes(id)&&!external)throw Error('Personne non affectée à ce créneau.');return who;}
    // La cause vient de l'état constaté par le serveur. Seul le complément est saisi.
    let cause='',comment=String(p.note||'').trim().slice(0,1000);
    function recordCause(incident){
      if(!incident||incident.personId===p.incomingId)return;
      const info=incidentInfo(d,target,incident.personId,at);
      if(info)cause=info.reason+' du conducteur prévu';
    }
    function row(id,sid,next){var current=personState(d,id,sid,at);return Object.assign({id:op+'-'+id+'-'+sid,kind:'relief',personId:id,shiftId:sid,role:current.role,vehicleId:current.vehicleId,presence:current.presence,lateUntil:current.lateUntil,temporary:current.temporary,at:new Date(at).toISOString(),author:u.id,action:p.type,note:[cause,comment].filter(Boolean).join(' · ').slice(0,1000),cause,acknowledged:false,notificationId:op},next);}
    if(['handover','startDuty','planReplacement'].includes(p.type)&&reservedElsewhere(d,p))throw Error('Cette personne est déjà sélectionnée pour un autre véhicule.');
    if(['handover','startDuty','planReplacement'].includes(p.type)&&unavailableAt(d,target,p.incomingId,at))
      throw Error('Ce bénévole est indisponible à cette heure.');
    if(p.type==='planReplacement'){
      if(p.byPerson&&p.vehicleId){
        const st=personState(d,p.incomingId,p.shiftId,at);
        if(st.role==='Conducteur'&&st.vehicleId&&st.vehicleId!==p.vehicleId)throw Error('Confirme la relève pour changer la prévision.');
      }
      const effectiveRows=prepare(d,u,{...p,type:p.fromShiftId?'handover':'startDuty'},op);
      const incoming=effectiveRows.find(r=>r.personId===p.incomingId&&r.shiftId===p.shiftId);
      return [{id:op+'-prevu',kind:'reliefPlan',action:'planReplacement',at:p.at,author:u.id,shiftId:p.shiftId,outgoingId:p.outgoingId,correctOutgoing:p.correctOutgoing||'',personId:p.incomingId,role:incoming.role,vehicleId:incoming.vehicleId,temporary:!!incoming.temporary,coverFor:incoming.coverFor||'',previousRole:incoming.previousRole||'',note:incoming.note,cause:incoming.cause,comment,notificationId:op}];
    }
    if(p.type==='vehicleWait'){
      // Cette décision concerne un arrêt précis. Une reprise ou une nouvelle
      // rotation rend la décision précédente caduque, sans changer l'état du parc.
      const pair=boundary(d,at);
      const car=pair?.to.id===target.id&&vehicleReliefs(d,pair,at).find(c=>c.v.id===p.vehicleId);
      const stop=car?.release||car?.departure;
      if(!car||car.done||car.blocked||!car.stopped||!stop||stop.id!==p.stopId||car.v.pendingService||
         typeof p.wait!=='boolean'||car.onHold===p.wait)throw Error('Cet arrêt a changé. Actualise la relève.');
      return [{id:op+'-attente',kind:'standby',action:p.type,author:u.id,at:new Date(at).toISOString(),
        shiftId:target.id,vehicleId:p.vehicleId,stopId:stop.id,wait:p.wait,notificationId:op,
        note:p.wait?'Maintenu à l’arrêt pour cette relève':'Prise de poste de nouveau attendue'}];
    }
    if(p.type==='changePost')return changePost(d,p,target,at,person,row,checkVehicle);
    if(p.type==='undo'){
      const changed=ordered(d.terrain).filter(r=>r.notificationId===p.undoGroup&&r.action==='changePost');
      if(changed.length)return undoPost(d,p,target,at,changed,row,checkVehicle);
      const records=ordered(d.terrain).filter(r=>r.notificationId===p.undoGroup && ['handover','startDuty'].includes(r.action));
      const entry=records.find(r=>r.shiftId===target.id && r.presence==='Présent' && !r.correctedOutgoing && !r.replacedBy);
      function superseded(r){
        const trail=ordered(d.terrain).filter(x=>x.kind!=='reliefPlan'&&x.personId===r.personId&&x.shiftId===r.shiftId);
        const next=trail.slice(trail.indexOf(r)+1);
        if(!next.length)return false;
        // Seule une suspension entièrement rétablie du même conducteur sur
        // la même voiture laisse la relève initiale annulable.
        if(r!==entry||!r.vehicleId||next.length%2!==0)return true;
        for(let i=0;i<next.length;i+=2){
          const off=next[i],on=next[i+1];
          if(!off.id||off.suspendedVehicleId!==r.vehicleId||off.role!=='Chargeur'||
             on.restoresSuspension!==off.id||on.role!=='Conducteur'||on.vehicleId!==r.vehicleId)return true;
        }
        return false;
      }
      if(entry?.suggestion){
        const proposal=entry.suggestion;
        const trail=ordered(d.terrain);
        if(trail.slice(trail.indexOf(entry)+1).some(r=>r.shiftId===entry.shiftId&&
            (r.personId===proposal.personId||(proposal.vehicleId&&r.vehicleId===proposal.vehicleId))&&
            ['handover','startDuty','changePost','planReplacement'].includes(r.action)))
          throw Error('Annule d’abord la relève suivante qui dépend de ce changement.');
      }
      if(!entry || entry.vehicleId!==(p.vehicleId||'') || records.some(superseded) ||
        (p.vehicleId && !records.some(r=>r.id===vehicleHead(d,p.vehicleId))))throw Error('Une action plus récente empêche cette annulation.');
      return records.map(r=>Object.assign(row(r.personId,r.shiftId,{}),{undoId:r.id,undoGroup:p.undoGroup}));
    }
    function checkVehicle(v,who){
      if(vehicleBlock(d,v))throw Error('Ce véhicule est hors service.');
      if(who.forbidC3 && /C3/i.test(v.model||''))throw Error('Ce conducteur ne peut pas prendre la C3.');
      if(who.gearbox==='Automatique' && !automatic(v))throw Error('Ce conducteur nécessite une boîte automatique.');
    }
    function releasePrevious(sourceId){
      if(!p.correctOutgoing || p.correctOutgoing===(p.outgoingId||p.personId))return [];
      const st=personState(d,p.correctOutgoing,sourceId,at);
      if(st.role!=='Conducteur'||st.vehicleId!==p.vehicleId||st.replacedBy||['Absent','Parti'].includes(st.presence))throw Error('Le conducteur sortant a changé. Actualise la relève.');
      return [row(p.correctOutgoing,sourceId,{vehicleId:'',role:'Disponible',lastRole:st.role,correctedOutgoing:true})];
    }
    // Une présence sur un créneau terminé la veille reste dans l’historique.
    function relevantShift(sh){
      return active(sh) && (sh.id===p.fromShiftId || sh.id===p.shiftId ||
        (period(sh)[1]>at && period(sh)[0]<span[1]));
    }
    if(p.type==='handover'||p.type==='startDuty'){
      (d.shifts||[]).filter(relevantShift).forEach(function(sh){if(sh.id!==p.shiftId){var st=personState(d,p.incomingId,sh.id,at);if(st.presence==='Présent'&&!st.checkIn&&st.role==='Conducteur'&&st.vehicleId)throw Error('L’arrivant conduit déjà un véhicule sur un autre créneau.');}});
      if((d.assignments||[]).some(a=>active(a)&&a.personId===p.incomingId&&a.shiftId!==p.shiftId&&a.shiftId!==p.fromShiftId&&(d.shifts||[]).some(sh=>sh.id===a.shiftId&&period(sh)[0]<span[1]&&period(sh)[1]>span[0])))throw Error('Ce bénévole est prévu sur un autre créneau à la même heure.');
    }
    if(p.type==='startDuty'){
      const pair=boundary(d,at),who=person(p.incomingId,p.shiftId,false),st=personState(d,who.id,p.shiftId,at);
      if(p.staffRole&&!p.vehicleId){
        const role=planned(d,who.id,target.id,Math.max(span[0],at)).role;
        const authorized=role==='Référent'?who.role==='referent':role==='Chargeur'&&!who.driverOnly&&!who.noLoader;
        if(!pair||pair.to.id!==target.id||!authorized||role!==p.staffRole||st.role!==role||st.vehicleId||
            st.replacedBy||['Absent','Parti'].includes(st.presence)||st.presence==='Présent'&&!st.checkIn||
            p.outgoingId||p.correctOutgoing||p.fromShiftId)throw Error('Vérifie le poste prévu sur ce créneau.');
        if(pair.from&&members(d,pair.from.id).some(id=>{
          const before=personState(d,id,pair.from.id,span[0]-1);
          return id!==who.id&&before.role===role&&before.presence==='Présent'&&!before.replacedBy&&!before.checkIn&&
            !incidentInfo(d,pair.from,id,at);
        }))throw Error('Choisis la personne à relever.');
        return [row(who.id,target.id,{presence:'Présent',role,vehicleId:'',lateUntil:'',arrivedAt:p.at})];
      }
      const incident=unavailableDriver(d,target,p.vehicleId,at);
      const cover=st.role==='Chargeur' && incident && incident.personId!==who.id && !['En retard','Absent','Parti'].includes(st.presence);
      const savedPlan=ordered(d.terrain).filter(r=>r.kind==='reliefPlan'&&r.shiftId===target.id&&r.vehicleId===p.vehicleId).at(-1);
      const reserved=savedPlan?.personId===who.id?savedPlan:null;
      recordCause(incident);
      if(reserved&&!comment)comment=reserved.comment||'';
      // Certaines rotations publiées indiquent le poste sans indiquer le véhicule.
      // Seul le choix explicite du référent crée alors le lien sur le terrain.
      const unlinked=st.role==='Conducteur' && (!st.vehicleId||p.byPerson);
      if(!pair || pair.to.id!==target.id || pair.from || (!cover && !unlinked && (st.role!=='Conducteur'||st.vehicleId!==p.vehicleId)) || ['Parti','Absent'].includes(st.presence))throw Error('Cette prise de poste ne correspond pas au premier créneau.');
      const v=(d.vehicles||[]).find(x=>x.id===p.vehicleId);checkVehicle(v,who);
      if(reservedA(v,at))throw Error('Véhicule A réservé entre 19 h et 22 h.');
      if(ordered(d.terrain).some(x=>x.action==='startDuty'&&x.shiftId===target.id&&x.personId===who.id))throw Error('Prise de poste déjà validée.');
      if(!p.byPerson&&members(d,target.id).some(id=>id!==who.id && !(cover && id===incident.personId) && personState(d,id,target.id,at).vehicleId===v.id && personState(d,id,target.id,at).role==='Conducteur'))throw Error('Plusieurs conducteurs sont prévus sur ce véhicule.');
      return [row(who.id,target.id,{presence:'Présent',lateUntil:'',role:'Conducteur',vehicleId:p.vehicleId,temporary:!!(cover||reserved?.temporary),coverFor:cover?incident.personId:reserved?.coverFor||'',previousRole:cover?st.role:reserved?.previousRole||'',arrivedAt:p.at})];
    }
    if(p.type!=='handover'){
      person(p.personId,p.shiftId,false);var state=personState(d,p.personId,p.shiftId,at),status={arrival:'Présent',resetArrival:'Attendu',late:'En retard',absent:'Absent',depart:'Parti'}[p.type];
      if(state.presence==='Parti')throw Error('Départ déjà enregistré.');
      if(p.type==='arrival'){
        if(state.presence==='Présent')throw Error('Cette arrivée a déjà été notée.');
        if(state.presence==='Absent'||unavailableAt(d,target,p.personId,at))throw Error('Corrige l’absence avant de noter l’arrivée.');
        if(p.checkIn)return [row(p.personId,p.shiftId,{presence:'Présent',checkIn:true,vehicleId:'',lateUntil:'',arrivedAt:p.at})];
      }
      if(p.type==='resetArrival'&&state.checkIn){
        const check=latest(d,p.personId,p.shiftId);
        if(!check?.checkIn)throw Error('Le poste a changé depuis cette arrivée.');
        return [row(p.personId,p.shiftId,{action:'undo',undoId:check.id,undoGroup:check.notificationId,vehicleId:''})];
      }
      if(p.type==='resetArrival'&&!['En retard','Absent'].includes(state.presence))throw Error('Il n’y a plus de retard ou d’absence à corriger.');
      if(['late','absent','resetArrival'].includes(p.type)){
        // Une correction d'arrivée ne doit pas vider une voiture en poste,
        // y compris si un chargeur a pris le relais ou si la relève est suspendue.
        const staffed=ordered(d.terrain).some(r=>{
          if(r.kind!=='relief'||r.shiftId!==p.shiftId||!r.vehicleId||r.replacedBy||r.correctedOutgoing||
             !['startDuty','handover','changePost'].includes(r.action)||r.presence!=='Présent')return false;
          if(r.personId!==p.personId&&r.vehicleId!==state.vehicleId&&
            (r.coverFor!==p.personId||r.suggestion?.personId===p.personId))return false;
          const holder=personState(d,r.personId,r.shiftId,at);
          return holder.presence==='Présent'&&!holder.replacedBy&&
            (r.personId===p.personId||holder.vehicleId===r.vehicleId);
        });
        if(staffed)throw Error('La prise de poste a déjà été validée. Annule la relève avant de modifier l’arrivée.');
      }
      if(p.type==='late'&&(!Number.isFinite(Date.parse(p.lateUntil))||Date.parse(p.lateUntil)<=at||Date.parse(p.lateUntil)>span[1]))throw Error('Indique une heure d’arrivée à venir avant la fin du créneau.');
      if(p.type==='depart' && p.vehicleId){
        const assigned=reservations(d,p.targetShiftId||p.shiftId);
        if([...assigned].some(([v,r])=>v!==p.vehicleId && r.outgoing===p.personId))throw Error('Ce sortant est retenu sur un autre véhicule.');
        if(state.vehicleId && state.vehicleId!==p.vehicleId)throw Error('Le sortant est affecté à un autre véhicule.');
        if(!state.vehicleId && state.presence!=='Présent')throw Error('La présence du sortant doit être confirmée.');
        if(members(d,p.shiftId).some(id=>{const st=personState(d,id,p.shiftId,at);return id!==p.personId && id!==p.correctOutgoing && st.vehicleId===p.vehicleId && !st.checkIn && st.presence==='Présent';}))throw Error('Un autre conducteur est en poste sur ce véhicule.');
        if(!state.vehicleId)checkVehicle((d.vehicles||[]).find(v=>v.id===p.vehicleId),person(p.personId,p.shiftId,false));
        return [...releasePrevious(p.shiftId),row(p.personId,p.shiftId,{role:'Conducteur',vehicleId:p.vehicleId,presence:'Parti',departedAt:p.at,lastRole:state.role})];
      }
      return [row(p.personId,p.shiftId,{presence:status,lateUntil:p.type==='late'?p.lateUntil:'',departedAt:p.type==='depart'?p.at:'',lastRole:state.role})];
    }
    if(p.outgoingId===p.incomingId)throw Error('Choisis deux personnes différentes.');
    var source=(d.shifts||[]).find(function(s){return active(s)&&s.id===p.fromShiftId;});if(!source||(source.id!==target.id&&(period(source)[0]>=span[0]||period(source)[1]<span[0]-30*MIN)))throw Error('Les créneaux ne forment pas une relève.');
    // Un changement de poste peut libérer une voiture sans que le conducteur
    // ait quitté l'équipe. Ne jamais le faire partir une deuxième fois.
    let release=null;
    if(p.releaseId){
      const pair=boundary(d,at),seat=vehicleReliefs(d,pair,at).find(x=>x.v.id===p.vehicleId);
      if(!seat?.release||seat.release.id!==p.releaseId||seat.source?.id!==source.id||pair.to.id!==target.id||
        p.outgoingId||p.correctOutgoing||seat.done||seat.blocked||seat.release.personId===p.incomingId)
        throw Error('Ce véhicule n’est plus libre. Actualise les postes.');
      release=seat.release;
    }
    var outgoing=release?{id:''}:person(p.outgoingId,p.fromShiftId,false);
    var incoming=person(p.incomingId,p.shiftId,!!p.external);
    var out=release?{role:'Conducteur',vehicleId:p.vehicleId}:personState(d,p.outgoingId,p.fromShiftId,at),inc=personState(d,p.incomingId,p.shiftId,at);
    var handback=source.id===target.id&&!release;
    const corrections=releasePrevious(source.id);
    if(handback&&((!out.temporary&&out.presence!=='Parti')||out.role!=='Conducteur'||out.replacedBy))throw Error('Seul un conducteur temporaire peut rendre le véhicule sur ce créneau.');
    if(p.vehicleId && !out.vehicleId && !handback && (p.correctOutgoing || (out.presence==='Présent' && out.role!=='Conducteur'))){
      if(out.presence!=='Présent')throw Error('Choisis un sortant présent.');
      checkVehicle((d.vehicles||[]).find(v=>v.id===p.vehicleId),outgoing);
      out=Object.assign({},out,{role:'Conducteur',vehicleId:p.vehicleId});
    }
    if(p.vehicleId && out.role==='Conducteur' && !out.vehicleId){
      if(members(d,source.id).some(id=>id!==p.outgoingId && id!==p.correctOutgoing &&
        personState(d,id,source.id,at).vehicleId===p.vehicleId))throw Error('Un autre sortant est déjà prévu sur ce véhicule.');
      checkVehicle((d.vehicles||[]).find(v=>v.id===p.vehicleId),outgoing);
    }
    if(out.presence==='Absent')throw Error('Le sortant est signalé absent.');
    if(out.replacedBy)throw Error('Ce sortant a déjà été relevé.');
    const holderEvent=handback && ordered(d.terrain).filter(r=>r.personId===p.outgoingId&&r.shiftId===target.id&&r.temporary&&r.coverFor).at(-1);
    const returning=holderEvent && holderEvent.coverFor===p.incomingId;
    if(inc.presence==='Parti'||(inc.presence==='Absent'&&!(returning&&p.confirmReturn===true)))throw Error('L’arrivant est absent ou déjà parti.');
    if((latest(d,p.incomingId,p.shiftId)||{}).replaces&&!inc.replacedBy)throw Error('Cet arrivant a déjà pris une relève.');
    if(p.staffRole==='Référent'&&out.role==='Référent'){
      const pair=boundary(d,at);
      if(!pair||pair.from?.id!==source.id||pair.to.id!==target.id||incoming.role!=='referent'||outgoing.role!=='referent'||
         out.presence!=='Présent'||out.checkIn||p.vehicleId||p.correctOutgoing||p.external||p.releaseId||
         planned(d,incoming.id,target.id,Math.max(span[0],at)).role!=='Référent'||inc.role!=='Référent'||
         inc.replacedBy||inc.presence==='Présent'&&!inc.checkIn)throw Error('Seuls les référents prévus peuvent se relever.');
      return [row(outgoing.id,source.id,{presence:'Parti',departedAt:p.at,replacedBy:incoming.id}),
        row(incoming.id,target.id,{presence:'Présent',arrivedAt:p.at,lateUntil:'',replaces:outgoing.id})];
    }
    if(!['Conducteur','Chargeur'].includes(out.role))throw Error('Le poste du sortant doit être défini avant la relève.');
    if(out.role==='Chargeur'&&(incoming.driverOnly||incoming.noLoader))throw Error('Conducteur uniquement : passage Chargeur interdit.');
    if(inc.presence==='Présent'&&!inc.checkIn&&inc.role==='Conducteur'&&inc.vehicleId&&inc.vehicleId!==p.vehicleId)throw Error('L’arrivant conduit déjà un autre véhicule.');
    var incomingPlan=planned(d,p.incomingId,p.shiftId,at),promoted=out.role==='Conducteur'&&incomingPlan.role!=='Conducteur';
    const incident=p.vehicleId?unavailableDriver(d,target,p.vehicleId,at):null;
    const loaderCover=incident && incident.personId!==incoming.id && incomingPlan.role==='Chargeur' &&
      inc.role==='Chargeur' && !['En retard','Absent','Parti'].includes(inc.presence);
    if(!returning)recordCause(incident);
    if(inc.presence==='En retard' && promoted && !returning)throw Error('Confirme son arrivée avant de lui attribuer le véhicule.');
    if(promoted&&!loaderCover&&!returning&&incoming.role!=='referent'&&at<span[0]+15*MIN)throw Error('Avant +15 minutes, seul un conducteur prévu ou un référent peut assurer cette conduite.');
    const priorPlan=ordered(d.terrain).filter(x=>x.kind==='reliefPlan'&&x.shiftId===p.shiftId&&x.outgoingId===p.outgoingId&&x.vehicleId===(p.vehicleId||'')).at(-1);
    if(priorPlan&&priorPlan.personId!==p.incomingId && p.replacePlan!==priorPlan.id)
      throw Error('Le remplaçant prévu a changé. Sélectionne à nouveau le remplaçant.');
    if(priorPlan?.personId===p.incomingId&&!comment)comment=priorPlan.comment||'';
    if(out.role==='Conducteur'||p.vehicleId){
      var vehicle=(d.vehicles||[]).find(function(v){return active(v)&&v.id===p.vehicleId;});checkVehicle(vehicle,incoming);
      if(!(p.byPerson&&(!handback||out.presence==='Parti'))&&inc.role==='Conducteur' && inc.vehicleId && inc.vehicleId!==p.vehicleId)throw Error('Ce conducteur est déjà affecté à un autre véhicule.');
      if(out.vehicleId&&out.vehicleId!==p.vehicleId)throw Error('Le véhicule ne correspond pas au sortant.');
    }
    if(out.role==='Conducteur'){
      if(reservedA(vehicle,at))throw Error('Véhicule A réservé entre 19 h et 22 h.');
      (d.shifts||[]).filter(relevantShift).forEach(function(sh){members(d,sh.id).forEach(function(id){var st=personState(d,id,sh.id,at);if(!(id===p.correctOutgoing && sh.id===source.id)&&id!==p.outgoingId&&id!==p.incomingId&&st.vehicleId===p.vehicleId&&st.role==='Conducteur'&&!st.checkIn&&st.presence==='Présent')throw Error('Ce véhicule est déjà conduit par une autre personne.');});});
    }
    var vehicleId=p.vehicleId||'';
    const savedCover=priorPlan?.personId===p.incomingId?priorPlan:null;
    const coverDetails={temporary:!returning && !!(p.external||promoted||savedCover?.temporary),coverFor:!returning&&incident&&incident.personId!==incoming.id?incident.personId:savedCover?.coverFor||'',previousRole:loaderCover?incomingPlan.role:savedCover?.previousRole||''};
    // Après un départ, seule la nouvelle prise de poste est à enregistrer.
    // Son annulation doit ramener au véhicule vide, sans annuler le départ.
    if(release)return [row(incoming.id,target.id,{presence:'Présent',role:'Conducteur',vehicleId,arrivedAt:p.at,lateUntil:'',resumesAfter:release.id,...coverDetails})];
    if(vehicleId && out.presence==='Parti'){
      const departure=latest(d,outgoing.id,source.id);
      if(departure?.action!=='depart'||departure.vehicleId!==vehicleId||out.role!=='Conducteur')throw Error('Le départ a changé. Actualise la relève.');
      return [row(incoming.id,target.id,{presence:'Présent',role:'Conducteur',vehicleId,arrivedAt:p.at,lateUntil:'',replaces:outgoing.id,resumesAfter:departure.id,...coverDetails})];
    }
    if(handback){var prior=planned(d,p.outgoingId,p.fromShiftId,at);return [row(p.outgoingId,p.fromShiftId,{presence:'Présent',role:holderEvent?.previousRole||prior.role||'Disponible',vehicleId:'',temporary:false,lastRole:out.role,replacedBy:p.incomingId}),row(p.incomingId,p.shiftId,{presence:'Présent',role:out.role,vehicleId:vehicleId,arrivedAt:p.at,lateUntil:'',replaces:p.outgoingId,...coverDetails})];}
    return [...corrections,row(p.outgoingId,p.fromShiftId,{presence:'Parti',role:out.role,vehicleId:vehicleId,departedAt:out.presence==='Parti'?out.at:p.at,lastRole:out.role,replacedBy:p.incomingId}),row(p.incomingId,p.shiftId,{presence:'Présent',role:out.role,vehicleId:vehicleId,arrivedAt:p.at,lateUntil:'',replaces:p.outgoingId,...coverDetails})];
  }
  // Un arrêt matériel suspend la relève. Un départ sans remplaçant laisse
  // au contraire une prise de poste à confirmer sur un véhicule disponible.
  function vehicleReliefs(d,pair,now){
    if(!pair)return [];
    const {from,to}=pair,start=period(to)[0],events=ordered(d.terrain);
    const drivers=(shift,at)=>shift?members(d,shift.id).map(id=>personState(d,id,shift.id,at))
      .filter(st=>st.role==='Conducteur'&&st.vehicleId&&!st.replacedBy):[];
    const outs=drivers(from,start-1),ins=drivers(to,start);
    return (d.vehicles||[]).filter(v=>!v.deleted).map(v=>{
      const blocked=vehicleBlock(d,v);
      const carEvents=events.filter(t=>t.vehicleId===v.id);
      const out=outs.filter(st=>st.vehicleId===v.id);
      const inc=ins.filter(st=>st.vehicleId===v.id&&st.presence!=='Parti'&&
        (planned(d,st.personId,to.id,start).vehicleId===v.id||st.presence==='Présent'));
      const taken=carEvents.filter(t=>!t.replacedBy&&t.shiftId===to.id&&['startDuty','handover','changePost'].includes(t.action)&&t.presence==='Présent').at(-1);
      const holder=taken&&personState(d,taken.personId,to.id,now);
      const done=holder?.presence==='Présent'&&holder.vehicleId===v.id&&holder.role==='Conducteur'?taken:null;
      const lastMove=lastWhere(events,t=>(t.shiftId===from?.id||t.shiftId===to.id)&&
        (t.releasedVehicleId===v.id||t.vehicleId===v.id&&!t.replacedBy&&['depart','changePost','startDuty','handover'].includes(t.action)));
      const release=!done&&lastMove?.releasedVehicleId===v.id?lastMove:null;
      const departure=lastMove?.action==='depart'?lastMove:null;
      const stopped=!done&&!!(release||departure);
      const decision=stopped&&lastWhere(carEvents,t=>t.kind==='standby'&&t.shiftId===to.id&&t.stopId===(release||departure).id);
      const onHold=!!decision?.wait;
      const sameShift=stopped&&(release||departure).shiftId===to.id;
      const plannedChange=carEvents.filter(t=>t.kind==='reliefPlan'&&t.shiftId===to.id&&(!sameShift||events.indexOf(t)>events.indexOf(release||departure))).at(-1);
      const originalOut=out.length===1?out[0].personId:'';
      const changedOut=lastMove?.action==='changePost'&&events.indexOf(lastMove)>events.indexOf(plannedChange);
      const outgoing=done?.replaces||(release?'':stopped?departure.personId:changedOut?originalOut:plannedChange?.outgoingId||originalOut);
      const assigned=done?.personId||plannedChange?.personId||(inc.length===1?inc[0].personId:'');
      const status=assigned&&personState(d,assigned,to.id,now);
      const declaredLate=status?.presence==='En retard';
      const unavailable=unavailableAt(d,to,assigned,now);
      const absent=unavailable||status?.presence==='Absent'||(d.people||[]).some(p=>p.id===assigned&&p.status==='Absent');
      const late=!blocked&&!done&&!absent&&(declaredLate||(status?colour(status,start,now).kind==='red':now>=start+15*MIN));
      const eta=declaredLate&&Number.isFinite(Date.parse(status.lateUntil))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'}).format(new Date(status.lateUntil)):'';
      const delayLabel=declaredLate?'Entrant en retard'+(eta?' · '+eta:''):'Relève en retard';
      const issue=blocked||(done?'':reservedA(v,now)?'Réservé de 19 h à 22 h':(!stopped&&out.length>1)||inc.length>1?'Double affectation':!assigned?'Entrant à affecter':from&&!outgoing&&!stopped?'Sortant à identifier':unavailable?'Entrant indisponible':absent?'Entrant absent':late?delayLabel:!stopped&&out.some(x=>x.presence==='Absent')?'Sortant absent':'');
      const pending=!!(decision?.pendingState||done?.pendingState||v.pendingService||(!done&&(lastMove?.pendingState||out.some(st=>st.pending)||departure?.pendingState||plannedChange?.pendingState||status?.pending)));
      return {v,vehicleId:v.id,blocked,originalOut,correctOutgoing:stopped||changedOut?'':plannedChange?.correctOutgoing||'',
        out:outgoing,inc:assigned,done,late,issue,entrantIncident:!done&&(absent||declaredLate),plannedChange,
        stopped,onHold,departure,release,source:sameShift?to:from,pending,
        status:blocked?'blocked':done?(pending?'pending':done.temporary?'temporary':'done'):stopped?'vacant':'todo'};
    });
  }
  // Une panne ne modifie ni le planning ni la prise de poste. L'état présent
  // est relu à chaque affichage pour respecter un départ ou une réaffectation.
  function suspendedDrivers(d,pair,items){
    const waiting=new Map();
    if(!pair)return waiting;
    const boundaryTime=period(pair.to)[0];
    const stopped=new Map(items.filter(x=>x.blocked&&!x.v.sourceReturned).map(x=>[x.v.id,x]));
    if(!stopped.size)return waiting;
    for(const sh of [pair.to,pair.from].filter(Boolean)){
      for(const id of members(d,sh.id)){
        const st=personState(d,id,sh.id,sh===pair.to?boundaryTime:boundaryTime-1);
        const car=stopped.get(st.vehicleId);
        if(!car||st.checkIn||st.role!=='Conducteur'||st.presence!=='Présent'||st.replacedBy||waiting.has(id))continue;
        if(car.done && car.done.personId!==id)continue;
        if((d.people||[]).some(p=>p.id===id&&(!active(p)||['Absent','Désisté','Inactif'].includes(p.status))))continue;
        waiting.set(id,{car,shiftId:sh.id});
      }
    }
    return waiting;
  }
  function totals(items){
    const ready=items.filter(x=>!x.blocked&&!x.onHold);
    const done=ready.filter(x=>['done','temporary'].includes(x.status)).length;
    const late=ready.filter(x=>x.late).length;
    const sending=ready.filter(x=>x.status==='pending').length;
    return {total:ready.length,done,late,sending,waiting:ready.length-done-late-sending,blocked:items.length-ready.length};
  }
  return {projectPositions,compatible,incidentInfo,suspendedDrivers,vehicleBlock,breakdowns,totals,unavailableAt:unavailableAt,reservedA:reservedA,reservations:reservations,vehicleReliefs:vehicleReliefs,effective:effective,planned:planned,period:period,latest:latest,state:personState,members:members,boundary:boundary,colour:colour,expectations:expectations,prepare:prepare};
})();
if(typeof module==='object'&&module.exports)module.exports=RunnerHandover;
