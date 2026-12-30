/* Moteur partagé navigateur / Apps Script : relève réelle, sans modifier le prévu. */
var RunnerHandover = (function () {
  'use strict';
  var MIN=60000;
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
  function ordered(rows){return effective(rows).map(function(r,i){return {r:r,i:i};}).sort(function(a,b){return (Date.parse(a.r.at||a.r.createdAt)||0)-(Date.parse(b.r.at||b.r.createdAt)||0)||a.i-b.i;}).map(function(x){return x.r;});}
  function latest(d,pid,sid){return ordered(d.terrain).filter(function(r){return r.kind!=='reliefPlan'&&r.personId===pid&&r.shiftId===sid;}).slice(-1)[0]||null;}
  function planned(d,pid,sid,at){var sh=(d.shifts||[]).find(function(s){return s.id===sid;}),rs=(d.rotations||[]).filter(function(r){return active(r)&&r.personId===pid&&r.shiftId===sid;}).sort(function(a,b){return period(Object.assign({date:sh.date},a))[0]-period(Object.assign({date:sh.date},b))[0];});
    return rs.find(function(r){var t=period(Object.assign({date:sh.date},r));return t[0]<=at&&at<t[1];})||rs.find(function(r){return period(Object.assign({date:sh.date},r))[0]>=at;})||rs[rs.length-1]||{};}
  function personState(d,pid,sid,at){var last=latest(d,pid,sid),relief=ordered(d.terrain).filter(function(r){return r.kind==='relief'&&r.personId===pid&&r.shiftId===sid;}).slice(-1)[0],plan=planned(d,pid,sid,at);
    return {personId:pid,shiftId:sid,head:last?last.id:'',role:last&&last.role||plan.role||'À affecter',vehicleId:relief?relief.vehicleId||'':plan.vehicleId||'',presence:relief?relief.presence:'Attendu',lateUntil:relief&&relief.lateUntil||'',at:relief&&relief.at||'',temporary:!!(relief&&relief.temporary),replacedBy:relief&&relief.replacedBy||'',pending:!!(last&&last.pendingState)};}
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
    return ['Absent','En retard'].includes(state.presence)||person?.status==='Absent'||unavailableAt(d,shift,state.personId,at)?state:null;
  }
  function vehicleHead(d,id){return id?ordered(d.terrain).filter(function(t){return t.kind==='relief'&&t.vehicleId===id;}).map(function(t){return t.id;}).slice(-1)[0]||'':'';}
  // Une proposition est réservée jusqu’à son remplacement ou à la prise de poste.
  function reservations(d,sid){
    const cars=new Map();
    for(const r of ordered(d.terrain)){
      if(r.shiftId!==sid || !r.vehicleId)continue;
      if(r.kind==='reliefPlan' || (['handover','startDuty'].includes(r.action) && r.presence==='Présent' && !r.replacedBy))
        cars.set(r.vehicleId,{incoming:r.personId,outgoing:r.outgoingId||r.replaces||''});
    }
    return cars;
  }
  function reservedElsewhere(d,p){
    return [...reservations(d,p.shiftId)].some(([v,r])=>v!==p.vehicleId &&
      ([r.incoming,r.outgoing].includes(p.incomingId) || (p.outgoingId && [r.incoming,r.outgoing].includes(p.outgoingId))));
  }
  function expectations(d,p){var e={};
    const plan=ordered(d.terrain).filter(x=>x.kind==='reliefPlan'&&x.shiftId===p.shiftId&&(p.vehicleId?x.vehicleId===p.vehicleId:x.outgoingId===p.outgoingId)).at(-1);
    if(plan)e.plan=plan.id;
[[p.correctOutgoing,p.fromShiftId||p.shiftId],[p.personId,p.shiftId],[p.outgoingId,p.fromShiftId],[p.incomingId,p.shiftId]].filter(function(x){return x[0]&&x[1];}).forEach(function(x){e[x[1]+'/'+x[0]]=(latest(d,x[0],x[1])||{}).id||'';});if(p.vehicleId)e['vehicle/'+p.vehicleId]=vehicleHead(d,p.vehicleId);return e;}
  function reservedA(v,at){
    if((v.letter||v.id)!=='A')return false;
    const hour=Number(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'})
      .formatToParts(new Date(at)).find(part=>part.type==='hour').value);
    return hour>=19&&hour<22;
  }
  function prepare(d,u,p,op){
    if(!u||!['admin','referent'].includes(u.role))throw Error('Action réservée aux référents.');
    if(!p||!['arrival','late','absent','depart','handover','undo','startDuty','planReplacement'].includes(p.type))throw Error('Action de relève inconnue.');
    if(!op||typeof op!=='string')throw Error('Identifiant d’action manquant.');
    var at=Date.parse(p.at);if(!Number.isFinite(at))throw Error('Heure de relève invalide.');
    var target=(d.shifts||[]).find(function(s){return active(s)&&s.id===p.shiftId;});if(!target)throw Error('Créneau inconnu.');
    var span=period(target);if(at<span[0]-30*MIN||at>span[1]+6*60*MIN)throw Error('Cette action concerne uniquement la relève en temps réel.');
    var expected=expectations(d,p);if(p.expected?.plan!==expected.plan)throw Error('Le remplaçant prévu a changé.');Object.keys(expected).forEach(function(k){if(!p.expected||p.expected[k]!==expected[k])throw Error('Conflit de relève : état modifié sur un autre appareil. Actualise puis arbitre cette action.');});
    function person(id,sid,external){var who=(d.people||[]).find(function(x){return active(x)&&x.id===id&&x.status!=='Désisté'&&x.status!=='Inactif'&&x.status!=='Absent';});if(!who)throw Error('Personne absente ou indisponible.');if(!members(d,sid).includes(id)&&!external)throw Error('Personne non affectée à ce créneau.');return who;}
    function row(id,sid,next){var current=personState(d,id,sid,at);return Object.assign({id:op+'-'+id+'-'+sid,kind:'relief',personId:id,shiftId:sid,role:current.role,vehicleId:current.vehicleId,presence:current.presence,lateUntil:current.lateUntil,temporary:current.temporary,at:new Date(at).toISOString(),author:u.id,action:p.type,note:String(p.note||'').slice(0,1000),acknowledged:false,notificationId:op},next);}
    if(['handover','startDuty','planReplacement'].includes(p.type)&&reservedElsewhere(d,p))throw Error('Cette personne est déjà sélectionnée pour un autre véhicule.');
    if(['handover','startDuty','planReplacement'].includes(p.type)&&unavailableAt(d,target,p.incomingId,at))
      throw Error('Ce bénévole est indisponible à cette heure.');
    if(p.type==='planReplacement'){
      if(!p.note||!String(p.note).trim())throw Error('Indique le motif du remplacement.');
      const effectiveRows=prepare(d,u,{...p,type:p.fromShiftId?'handover':'startDuty'},op);
      const incoming=effectiveRows.find(r=>r.personId===p.incomingId&&r.shiftId===p.shiftId);
      return [{id:op+'-prevu',kind:'reliefPlan',action:'planReplacement',at:p.at,author:u.id,shiftId:p.shiftId,outgoingId:p.outgoingId,correctOutgoing:p.correctOutgoing||'',personId:p.incomingId,role:incoming.role,vehicleId:incoming.vehicleId,temporary:!!incoming.temporary,coverFor:incoming.coverFor||'',previousRole:incoming.previousRole||'',note:String(p.note).slice(0,1000),notificationId:op}];
    }
    if(p.type==='undo'){
      const records=ordered(d.terrain).filter(r=>r.notificationId===p.undoGroup && ['handover','startDuty'].includes(r.action));
      const entry=records.find(r=>r.shiftId===target.id && r.presence==='Présent' && !r.correctedOutgoing && !r.replacedBy);
      if(!entry || entry.vehicleId!==(p.vehicleId||'') || records.some(r=>latest(d,r.personId,r.shiftId).id!==r.id) ||
        (p.vehicleId && !records.some(r=>r.id===vehicleHead(d,p.vehicleId))))throw Error('Une action plus récente empêche cette annulation.');
      return records.map(r=>Object.assign(row(r.personId,r.shiftId,{}),{undoId:r.id,undoGroup:p.undoGroup}));
    }
    function checkVehicle(v,who){
      if(!v || !active(v) || v.sourceReturned || v.breakdownAlert || (d.incidents||[]).some(i=>active(i)&&i.vehicleId===v.id&&i.type==='Panne'&&i.status!=='Clos'))throw Error('Ce véhicule est hors service.');
      if(who.forbidC3 && /C3/i.test(v.model||''))throw Error('Ce conducteur ne peut pas prendre la C3.');
      if(who.gearbox==='Automatique' && v.gearbox==='Manuelle')throw Error('Ce conducteur nécessite une boîte automatique.');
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
      (d.shifts||[]).filter(relevantShift).forEach(function(sh){if(sh.id!==p.shiftId){var st=personState(d,p.incomingId,sh.id,at);if(st.presence==='Présent'&&st.role==='Conducteur'&&st.vehicleId)throw Error('L’arrivant conduit déjà un véhicule sur un autre créneau.');}});
      if((d.assignments||[]).some(a=>active(a)&&a.personId===p.incomingId&&a.shiftId!==p.shiftId&&a.shiftId!==p.fromShiftId&&(d.shifts||[]).some(sh=>sh.id===a.shiftId&&period(sh)[0]<span[1]&&period(sh)[1]>span[0])))throw Error('Ce bénévole est prévu sur un autre créneau à la même heure.');
    }
    if(p.type==='startDuty'){
      const pair=boundary(d,at),who=person(p.incomingId,p.shiftId,false),st=personState(d,who.id,p.shiftId,at);
      const incident=unavailableDriver(d,target,p.vehicleId,at);
      const cover=st.role==='Chargeur' && incident && incident.personId!==who.id && !['En retard','Absent','Parti'].includes(st.presence);
      const savedPlan=ordered(d.terrain).filter(r=>r.kind==='reliefPlan'&&r.shiftId===target.id&&r.vehicleId===p.vehicleId).at(-1);
      const reserved=savedPlan?.personId===who.id?savedPlan:null;
      if(cover && !reserved && !String(p.note||'').trim())throw Error('Indique le motif du remplacement.');
      // Certaines rotations publiées indiquent le poste sans indiquer le véhicule.
      // Seul le choix explicite du référent crée alors le lien sur le terrain.
      const unlinked=st.role==='Conducteur' && !st.vehicleId && (reserved||String(p.note||'').trim());
      if(!pair || pair.to.id!==target.id || pair.from || (!cover && !unlinked && (st.role!=='Conducteur'||st.vehicleId!==p.vehicleId)) || ['Parti','Absent'].includes(st.presence))throw Error('Cette prise de poste ne correspond pas au premier créneau.');
      const v=(d.vehicles||[]).find(x=>x.id===p.vehicleId);checkVehicle(v,who);
      if(reservedA(v,at))throw Error('Véhicule A réservé entre 19 h et 22 h.');
      if(ordered(d.terrain).some(x=>x.action==='startDuty'&&x.shiftId===target.id&&x.personId===who.id))throw Error('Prise de poste déjà validée.');
      if(members(d,target.id).some(id=>id!==who.id && !(cover && id===incident.personId) && personState(d,id,target.id,at).vehicleId===v.id && personState(d,id,target.id,at).role==='Conducteur'))throw Error('Plusieurs conducteurs sont prévus sur ce véhicule.');
      return [row(who.id,target.id,{presence:'Présent',lateUntil:'',role:'Conducteur',vehicleId:p.vehicleId,temporary:!!(cover||reserved?.temporary),coverFor:cover?incident.personId:reserved?.coverFor||'',previousRole:cover?st.role:reserved?.previousRole||'',arrivedAt:p.at})];
    }
    if(p.type!=='handover'){
      person(p.personId,p.shiftId,false);var state=personState(d,p.personId,p.shiftId,at),status={arrival:'Présent',late:'En retard',absent:'Absent',depart:'Parti'}[p.type];
      if(state.presence==='Parti')throw Error('Départ déjà enregistré.');
      if(p.type==='late'&&(!p.note||!Number.isFinite(Date.parse(p.lateUntil))||Date.parse(p.lateUntil)<=at||Date.parse(p.lateUntil)>span[1]))throw Error('Précise le motif et une heure d’arrivée avant la fin du créneau.');
      if(p.type==='depart' && p.vehicleId){
        const assigned=reservations(d,p.targetShiftId||p.shiftId);
        if([...assigned].some(([v,r])=>v!==p.vehicleId && r.outgoing===p.personId))throw Error('Ce sortant est retenu sur un autre véhicule.');
        if(state.vehicleId && state.vehicleId!==p.vehicleId)throw Error('Le sortant est affecté à un autre véhicule.');
        if(!state.vehicleId && state.presence!=='Présent')throw Error('La présence du sortant doit être confirmée.');
        if(members(d,p.shiftId).some(id=>{const st=personState(d,id,p.shiftId,at);return id!==p.personId && id!==p.correctOutgoing && st.vehicleId===p.vehicleId && st.presence==='Présent';}))throw Error('Un autre conducteur est en poste sur ce véhicule.');
        if(!state.vehicleId)checkVehicle((d.vehicles||[]).find(v=>v.id===p.vehicleId),person(p.personId,p.shiftId,false));
        return [...releasePrevious(p.shiftId),row(p.personId,p.shiftId,{role:'Conducteur',vehicleId:p.vehicleId,presence:'Parti',departedAt:p.at,lastRole:state.role})];
      }
      return [row(p.personId,p.shiftId,{presence:status,lateUntil:p.type==='late'?p.lateUntil:'',departedAt:p.type==='depart'?p.at:'',lastRole:state.role})];
    }
    if(p.outgoingId===p.incomingId)throw Error('Choisis deux personnes différentes.');
    var source=(d.shifts||[]).find(function(s){return active(s)&&s.id===p.fromShiftId;});if(!source||(source.id!==target.id&&(period(source)[0]>=span[0]||period(source)[1]<span[0]-30*MIN)))throw Error('Les créneaux ne forment pas une relève.');
    var outgoing=person(p.outgoingId,p.fromShiftId,false);var incoming=person(p.incomingId,p.shiftId,!!p.external),out=personState(d,p.outgoingId,p.fromShiftId,at),inc=personState(d,p.incomingId,p.shiftId,at);
    var handback=source.id===target.id;
    const corrections=releasePrevious(source.id);
    if(handback&&((!out.temporary&&out.presence!=='Parti')||out.role!=='Conducteur'||out.replacedBy))throw Error('Seul un conducteur temporaire peut rendre le véhicule sur ce créneau.');
    if(p.vehicleId && !out.vehicleId && !handback && (p.correctOutgoing || (out.presence==='Présent' && out.role!=='Conducteur'))){
      if(out.presence!=='Présent' || !(String(p.note||'').trim() || reservations(d,p.shiftId).get(p.vehicleId)?.outgoing===p.outgoingId))throw Error('Choisis un sortant présent et précise la correction du poste.');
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
    if(inc.presence==='Parti'||inc.presence==='Absent')throw Error('L’arrivant est absent ou déjà parti.');
    if((latest(d,p.incomingId,p.shiftId)||{}).replaces&&!inc.replacedBy)throw Error('Cet arrivant a déjà pris une relève.');
    if(!['Conducteur','Chargeur'].includes(out.role))throw Error('Le poste du sortant doit être défini avant la relève.');
    if(out.role==='Chargeur'&&(incoming.driverOnly||incoming.noLoader))throw Error('Conducteur uniquement : passage Chargeur interdit.');
    if(inc.presence==='Présent'&&inc.role==='Conducteur'&&inc.vehicleId&&inc.vehicleId!==p.vehicleId)throw Error('L’arrivant conduit déjà un autre véhicule.');
    var incomingPlan=planned(d,p.incomingId,p.shiftId,at),promoted=out.role==='Conducteur'&&incomingPlan.role!=='Conducteur';
    const incident=p.vehicleId?unavailableDriver(d,target,p.vehicleId,at):null;
    const loaderCover=incident && incident.personId!==incoming.id && incomingPlan.role==='Chargeur' &&
      inc.role==='Chargeur' && !['En retard','Absent','Parti'].includes(inc.presence);
    const holderEvent=handback && ordered(d.terrain).filter(r=>r.personId===p.outgoingId&&r.shiftId===target.id&&r.temporary&&r.coverFor).at(-1);
    const returning=holderEvent && holderEvent.coverFor===p.incomingId;
    if(inc.presence==='En retard' && promoted && !returning)throw Error('Confirme son arrivée avant de lui attribuer le véhicule.');
    if(promoted&&!loaderCover&&!returning&&incoming.role!=='referent'&&at<span[0]+15*MIN)throw Error('Avant +15 minutes, seul un conducteur prévu ou un référent peut assurer cette conduite.');
    const priorPlan=ordered(d.terrain).filter(x=>x.kind==='reliefPlan'&&x.shiftId===p.shiftId&&x.outgoingId===p.outgoingId&&x.vehicleId===(p.vehicleId||'')).at(-1);
    if(p.type==='handover' && priorPlan && priorPlan.personId!==p.incomingId && !String(p.note||'').trim())throw Error('Le remplaçant prévu a changé.');
    if((p.external||promoted)&&!(priorPlan&&priorPlan.personId===p.incomingId)&&!String(p.note||'').trim())throw Error('Indique le motif de ce remplacement.');
    if(out.role==='Conducteur'||p.vehicleId){
      var vehicle=(d.vehicles||[]).find(function(v){return active(v)&&v.id===p.vehicleId;});checkVehicle(vehicle,incoming);
      if(inc.role==='Conducteur' && inc.vehicleId && inc.vehicleId!==p.vehicleId)throw Error('Ce conducteur est déjà affecté à un autre véhicule.');
      if(out.vehicleId&&out.vehicleId!==p.vehicleId)throw Error('Le véhicule ne correspond pas au sortant.');
    }
    if(out.role==='Conducteur'){
      if(reservedA(vehicle,at))throw Error('Véhicule A réservé entre 19 h et 22 h.');
      (d.shifts||[]).filter(relevantShift).forEach(function(sh){members(d,sh.id).forEach(function(id){var st=personState(d,id,sh.id,at);if(!(id===p.correctOutgoing && sh.id===source.id)&&id!==p.outgoingId&&id!==p.incomingId&&st.vehicleId===p.vehicleId&&st.role==='Conducteur'&&st.presence==='Présent')throw Error('Ce véhicule est déjà conduit par une autre personne.');});});
    }
    var vehicleId=p.vehicleId||'';
    const savedCover=priorPlan?.personId===p.incomingId?priorPlan:null;
    const coverDetails={temporary:!returning && !!(p.external||promoted||savedCover?.temporary),coverFor:loaderCover?incident.personId:savedCover?.coverFor||'',previousRole:loaderCover?incomingPlan.role:savedCover?.previousRole||''};
    if(handback){var prior=planned(d,p.outgoingId,p.fromShiftId,at);return [row(p.outgoingId,p.fromShiftId,{presence:out.presence==='Parti'?'Parti':'Présent',role:holderEvent?.previousRole||prior.role||'Disponible',vehicleId:'',temporary:false,lastRole:out.role,replacedBy:p.incomingId}),row(p.incomingId,p.shiftId,{presence:'Présent',role:out.role,vehicleId:vehicleId,arrivedAt:p.at,lateUntil:'',replaces:p.outgoingId,...coverDetails})];}
    return [...corrections,row(p.outgoingId,p.fromShiftId,{presence:'Parti',role:out.role,vehicleId:vehicleId,departedAt:out.presence==='Parti'?out.at:p.at,lastRole:out.role,replacedBy:p.incomingId}),row(p.incomingId,p.shiftId,{presence:'Présent',role:out.role,vehicleId:vehicleId,arrivedAt:p.at,lateUntil:'',replaces:p.outgoingId,...coverDetails})];
  }
  function vehicleReliefs(d,pair,at){
    if(!pair||!pair.from)return [];
    var result=[],byVehicle={};
    members(d,pair.from.id).forEach(function(id){
      var st=personState(d,id,pair.from.id,at);if(st.role!=='Conducteur')return;
      var key=st.vehicleId||'unknown/'+id;
      if(!byVehicle[key]){byVehicle[key]={vehicleId:st.vehicleId,outgoingIds:[],incomingId:'',status:'todo',pending:false};result.push(byVehicle[key]);}
      byVehicle[key].outgoingIds.push(id);
    });
    result.forEach(function(item){
      var occupants=members(d,pair.to.id).map(function(id){return personState(d,id,pair.to.id,at);}).filter(function(st){
        if(!item.vehicleId||st.vehicleId!==item.vehicleId||st.role!=='Conducteur'||st.presence!=='Présent')return false;
        return ordered(d.terrain).some(function(t){return t.kind==='relief'&&t.action==='handover'&&t.personId===st.personId&&t.shiftId===pair.to.id&&t.vehicleId===item.vehicleId&&t.replaces;});
      });
      var st=occupants[occupants.length-1];
      if(st){item.incomingId=st.personId;item.pending=st.pending;item.status=st.pending?'pending':st.temporary?'temporary':'done';}
      else if(item.outgoingIds.some(function(id){return personState(d,id,pair.from.id,at).presence==='Parti';}))item.status='vacant';
    });
    return result;
  }
  return {unavailableAt:unavailableAt,reservedA:reservedA,reservations:reservations,vehicleReliefs:vehicleReliefs,effective:effective,planned:planned,period:period,latest:latest,state:personState,members:members,boundary:boundary,colour:colour,expectations:expectations,prepare:prepare};
})();
if(typeof module==='object'&&module.exports)module.exports=RunnerHandover;

function runnerRelief_(s,u,d,op){
  role_(u,['admin','referent']);
  const pub=RunnerPlanning.latest(s);
  if(!pub)throw Error('Publie le planning avant la relève.');
  const snap=runnerLegacySnapshot_(s,pub);
  if(snap.assignments.some(a=>a.personId===d.incomingId && !snap.shifts.some(sh=>sh.id===a.shiftId)))throw Error('Un autre créneau de ce bénévole est introuvable. Vérifie le planning.');
  const input={...s,...RunnerDuties.ordinary(snap)};
  const rows=RunnerHandover.prepare(input,u,d,op);
  rows.forEach(row=>upsert_(s,'terrain',row));
  runnerOperational_(s,u,d,op,rows);
  return {ok:true,rows};
}

;
/* Modèle partagé avec Apps Script. Le contrat public ne contient que les données du planning. */
var RunnerPlanning = (function () {
  'use strict';
  function active(rows) { return (rows || []).filter(r => r && !r.deleted && r.active !== false); }
  function select(rows, keys) {
    return active(rows).map(row => Object.fromEntries(keys.filter(k => row[k] !== undefined).map(k => [k, row[k]])));
  }
  function snapshot(d) {
    return {
      people: select(d.people, ['id','firstName','lastName','role']),
      shifts: select(d.shifts, ['id','name','date','start','end','day']),
      assignments: select(d.assignments, ['id','personId','shiftId','missionId','role','vehicleId']),
      rotations: select(d.rotations, ['id','personId','shiftId','role','vehicleId','date','start','end']),
      vehicles: (d.vehicles || []).filter(v => !v.deleted).map(v => ({id:v.id,letter:v.letter || v.id})),
      missions: select(d.missions,['id','name'])
    };
  }
  function roster(s, shiftId) {
    const ids = new Set(s.assignments.concat(s.rotations).filter(x => x.shiftId === shiftId).map(x => x.personId));
    return Array.from(ids);
  }
  function duties(s, id) {
    const result = {};
    s.shifts.forEach(sh => {
      if (!roster(s, sh.id).includes(id)) return;
      const as = s.assignments.filter(a => a.personId === id && a.shiftId === sh.id);
      const rotations = s.rotations.filter(r => r.personId === id && r.shiftId === sh.id);
      const segments = (rotations.length ? rotations : as).map(r => ({
        start:r.start || sh.start,end:r.end || sh.end,role:r.role || 'À affecter',vehicle:r.vehicleId || '',
        vehicleLabel:(s.vehicles.find(v=>v.id===r.vehicleId)||{}).letter || r.vehicleId || ''
      })).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
      (result[sh.date] || (result[sh.date]=[])).push({shiftId:sh.id,start:sh.start,end:sh.end,
        missions:as.map(a=>a.missionId).filter(Boolean).sort(),segments});
    });
    Object.values(result).forEach(list=>list.sort((a,b)=>a.shiftId.localeCompare(b.shiftId)));
    return result;
  }
  function dates(a,b) { return Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).sort(); }
  function difference(a,b) { return dates(a,b).filter(k=>JSON.stringify(a[k] || [])!==JSON.stringify(b[k] || [])); }
  function latest(s) { return active(s.publications).filter(p=>p.edition?String(p.edition)===String(s.config.year):!s.runnerInitialEdition||String(s.runnerInitialEdition)===String(s.config.year)).slice().sort((a,b)=>b.number-a.number)[0]; }
  function issue(message) { throw Error(message); }
  function publish(s,u,options,id,at,source) {
    const prev=latest(s), mode=options.mode;
    if (!['draft','final'].includes(mode)) issue('Choisis une étape de publication.');
    if (options.baseId!==(prev ? prev.id : '')) issue('Une version plus récente existe. Actualise le planning.');
    if (prev && prev.mode!=='draft' && mode==='draft') issue('Le planning définitif est déjà publié.');
    const deadline=options.deadline || '';
    if (deadline && (!Number.isFinite(Date.parse(deadline)) || Date.parse(deadline)<=Date.parse(at))) issue('Choisis une date limite à venir.');
    const snap=snapshot(source || s), old=prev ? snapshot({...prev.snapshot,vehicles:prev.snapshot?.vehicles||s.vehicles,shifts:prev.snapshot?.shifts||s.shifts}) : snapshot({});
    const correction=!!prev && prev.mode===mode;
    const pub={id,edition:s.config.year,number:(prev ? Number(prev.number) : 0)+1,at,author:u.id,mode,deadline,
      reminderHours:Math.max(0,Math.min(168,Number(options.reminderHours)||0)),
      reason:String(options.reason||'').trim().slice(0,1000),urgent:!!options.urgent,
      changeType:correction?'correction':'initial',snapshot:snap,affectedIds:[],reviews:{},version:s.version+1};
    const ids=new Set(old.assignments.concat(old.rotations,snap.assignments,snap.rotations).map(x=>x.personId));
    if(correction)Object.keys(prev.reviews||{}).forEach(pid=>ids.add(pid));
    ids.forEach(pid=>{
      const before=duties(old,pid),after=duties(snap,pid),changed=correction?difference(before,after):dates({},after);
      const prior=prev && prev.reviews && prev.reviews[pid];
      if (!changed.length && (!prior || !correction)) return;
      if (!changed.length && correction) { pub.reviews[pid]=JSON.parse(JSON.stringify(prior)); return; }
      const days={};
      if (correction && prior) Object.entries(prior.days).forEach(([date,v])=>{
        if (after[date] || !prior.sentAt) days[date]={...JSON.parse(JSON.stringify(v)),locked:!!prior.sentAt||!!v.locked};
      });
      changed.forEach(date=>{days[date]={state:'pending',before:correction?(prior && !prior.sentAt && prior.days[date]?.changed && !prior.days[date].locked?prior.days[date].before:before[date]||[]):[],after:after[date]||[],changed:correction,urgent:pub.urgent,reason:pub.reason};});
      pub.reviews[pid]={publicationId:id,urgent:Object.values(days).some(day=>day.urgent&&!day.locked),revision:0,openedAt:'',sentAt:'',days};pub.affectedIds.push(pid);
    });
    if (correction && !pub.affectedIds.length && JSON.stringify(old)===JSON.stringify(snap)) issue('Aucune modification à publier.');
    s.publications.push(pub);s.config.phase=mode==='draft'?'Provisoire publié':correction?'Définitif modifié':'Définitif publié';
    return pub;
  }
  function status(r) {
    if(r.sentAt) return Object.values(r.days).some(x=>x.state==='problem')?'Problème signalé':'Validé';
    if(Object.values(r.days).some(x=>x.state!=='pending')) return 'Réponse partielle';
    return r.openedAt?'Consulté':'Non consulté';
  }
  function respond(s,u,p,at) {
    const pub=latest(s),r=pub && pub.reviews && pub.reviews[u.id];
    if(!r || r.publicationId!==p.publicationId) issue('Le planning a changé. Ouvre la dernière version.');
    if(p.command==='open') {r.openedAt=r.openedAt||at;return r;}
    if(r.sentAt || r.revision!==p.revision) issue('Ta réponse a changé. Actualise le planning.');
    if(p.command==='send') {
      if(Object.values(r.days).some(day=>day.state==='pending')) issue('Examine toutes les journées avant de transmettre.');
      r.sentAt=at;
    } else {
      const day=r.days[p.date];if(!day || day.locked || !['ok','problem'].includes(p.command)) issue('Réponse invalide.');
      const note=String(p.note||'').trim().slice(0,1000);
      if(p.command==='problem' && !note) issue('Précise la difficulté rencontrée.');
      if(p.shiftId && !day.after.concat(day.before).some(v=>v.shiftId===p.shiftId)) issue('Créneau inconnu pour cette journée.');
      day.state=p.command;day.note=p.command==='problem'?note:'';day.shiftId=p.shiftId||'';day.at=at;day.handledAt='';
    }
    r.revision++;return r;
  }
  return {snapshot,roster,duties,latest,publish,respond,status};
})();

;
var RunnerOperational=(function(){
/* N'applique au planning de travail que les lignes personnellement modifiées sur le terrain. */
function applyDelta(s,before,after) {
  ['assignments','rotations'].forEach(k=>{
    const old=new Map(before[k].map(a=>[a.id,a])),fresh=new Map(after[k].map(a=>[a.id,a]));
    const work=RunnerPlanning.snapshot(s)[k];
    new Set([...old.keys(),...fresh.keys()]).forEach(id=>{
      const a=old.get(id),b=fresh.get(id);
      if(JSON.stringify(a)===JSON.stringify(b))return;
      const working=work.find(x=>x.id===id);
      if(JSON.stringify(working)!==JSON.stringify(a) && JSON.stringify(working)!==JSON.stringify(b))throw Error('Une correction en brouillon concerne déjà ce poste. Réconcilie les affectations avant de publier.');
      const idx=s[k].findIndex(x=>x.id===id);
      if(!b){s[k]=s[k].filter(x=>x.id!==id);return;}
      const row={...(idx<0?{}:s[k][idx]),...b,version:(s.version||0)+1};
      if(idx<0)s[k].push(row);else s[k][idx]=row;
    });
  });
}
function normalize(s,p){
  const x=p?.snapshot||{};
  return RunnerPlanning.snapshot({...x,people:x.people||s.people,shifts:x.shifts||s.shifts.filter(sh=>(x.assignments||[]).some(a=>a.shiftId===sh.id)),vehicles:x.vehicles||s.vehicles,missions:x.missions||s.missions});
}
function apply(s,u,p,op,rows,at){
  const prior=RunnerPlanning.latest(s);if(!prior || prior.mode==='draft')return;
  const before=normalize(s,prior),next=JSON.parse(JSON.stringify(before));
  if(p.type==='undo'){
    const original=s.publications.find(x=>x.operation===p.undoGroup);
    if(!original)return;
    const predecessor=s.publications.find(x=>x.id===original.previousId);
    if(!predecessor)throw Error('La version antérieure est introuvable.');
    const inverse=normalize(s,predecessor),published=normalize(s,original);
    // Conserve toutes les corrections indépendantes intervenues depuis la relève.
    applyDelta(next,published,inverse);
  }else if(p.type==='handover'||p.type==='startDuty'){
    const start=Date.parse(p.at),sh=next.shifts.find(x=>x.id===p.shiftId);
    if(!sh)throw Error('Créneau publié introuvable.');
    const at=Math.max(start,RunnerHandover.period(sh)[0]);
    const role=rows.find(x=>x.personId===p.incomingId && x.shiftId===sh.id).role;
    const onSlot=r=>r.shiftId===sh.id && (RunnerHandover.period({...sh,start:r.start||sh.start,end:r.end||sh.end})[0]<=at && at<RunnerHandover.period({...sh,start:r.start||sh.start,end:r.end||sh.end})[1]);
    const target=next.rotations.filter(r=>onSlot(r) && r.role===role && (role!=='Conducteur'?r.personId===p.incomingId:r.vehicleId===p.vehicleId));
    if(target.some(r=>r.personId===p.incomingId))return;
    if(target.length>1)throw Error('Plusieurs rotations sont prévues pour ce véhicule.');
    const retired=target[0],local=next.rotations.filter(r=>onSlot(r) && r.personId===p.incomingId);
    if(local.length>1)throw Error('Les rotations de l’entrant se chevauchent.');
    const template=retired||local[0]||{start:sh.start,end:sh.end};
    next.rotations=next.rotations.filter(r=>r!==retired && !local.includes(r));
    next.rotations.push({...template,id:'terrain-rotation-'+op,personId:p.incomingId,shiftId:sh.id,date:sh.date,role,vehicleId:p.vehicleId||''});
    const handback=p.fromShiftId===p.shiftId && rows.find(r=>r.personId===p.outgoingId && r.replacedBy===p.incomingId && r.presence==='Présent');
    if(handback && retired?.personId===p.outgoingId && handback.role==='Chargeur'){
      next.rotations.push({...retired,id:'terrain-retour-'+op,role:'Chargeur',vehicleId:''});
    }
    if(retired && !next.rotations.some(r=>r.shiftId===sh.id && r.personId===retired.personId))next.assignments=next.assignments.filter(a=>a.shiftId!==sh.id||a.personId!==retired.personId);
    if(!next.assignments.some(a=>a.personId===p.incomingId&&a.shiftId===sh.id))next.assignments.push({id:'terrain-affectation-'+op,personId:p.incomingId,shiftId:sh.id});
  }else if(p.type==='post'){
    const r=next.rotations.filter(x=>x.personId===p.personId && x.shiftId===p.shiftId);
    const sh=next.shifts.find(x=>x.id===p.shiftId);if(!sh)return;
    const at=Math.max(Date.parse(p.at),RunnerHandover.period(sh)[0]);
    const current=r.find(x=>{const span=RunnerHandover.period({...sh,start:x.start,end:x.end});return span[0]<=at&&at<span[1];});
    if(current){if(current.role===p.role && (!p.vehicleId||current.vehicleId===p.vehicleId))return;current.role=p.role;current.vehicleId=p.role==='Conducteur'?p.vehicleId||current.vehicleId||'':'';}
    else next.rotations.push({id:'terrain-poste-'+op,personId:p.personId,shiftId:sh.id,date:sh.date,start:sh.start,end:sh.end,role:p.role,vehicleId:p.vehicleId||''});
  }else return;
  applyDelta(s,before,next);
  const pub=RunnerPlanning.publish(s,u,{baseId:prior.id,mode:'final',reason:p.note||'Modification terrain',urgent:true},'publication-'+op,at,next);
  pub.operation=op;pub.previousId=prior.id;
  return pub;
}
return {apply};
})();

;
function runnerOperational_(s,u,p,op,rows) {
  const pub=RunnerOperational.apply(s,u,p,op,rows,now_());
  if(!pub)return;
  if(p.type==='post'&&p.id){const row=s.terrain.find(t=>t.id===p.id);if(row)row.reviewPublication=pub.id;}
  pub.affectedIds.forEach(pid=>runnerQueueReview_(s,pub,pid,'publication'));
  if(pub.affectedIds.length)upsert_(s,'messages',{id:'publication-'+pub.id,title:'Ton affectation a changé',body:'Consulte la modification et confirme que tu en as pris connaissance.',active:true,priority:'Urgent',urgent:true,targets:{people:pub.affectedIds},publicationId:pub.id});
}

;
function runnerPushKey_(){
  const p=PropertiesService.getScriptProperties();
  return runnerMailMode_()!=='off' && /^https:\/\//.test(p.getProperty('RUNNER_PUSH_URL')||'') && p.getProperty('RUNNER_PUSH_SECRET') ? p.getProperty('RUNNER_VAPID_PUBLIC') || '' : '';
}
function runnerSubscribe_(s,u,d){
  role_(u,['benevole','referent']);
  const p=s.people.find(x=>x.id===u.id);
  if(!p||!runnerAccessAllowed_(s,p)||!runnerPushKey_()||!runnerCanMail_(p.email))throw Error('Notifications indisponibles pour ce compte.');
  const sub=d.subscription||{},endpoint=String(sub.endpoint||'');
  if(!/^https:\/\/[a-z0-9.-]+\/[!-~]+$/i.test(endpoint)||endpoint.length>2048||!/^[a-zA-Z0-9_-]{87}$/.test(sub.keys?.p256dh||'')||!/^[a-zA-Z0-9_-]{22}$/.test(sub.keys?.auth||''))throw Error('Abonnement invalide.');
  s.pushDevices=(s.pushDevices||[]).filter(x=>x.sub.endpoint!==endpoint && x.session!==u.idSession);
  s.pushDevices.push({session:u.idSession,personId:u.id,sub:{endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}}});
  return {ok:true};
}
function runnerPushJobs_(s){
  if(!runnerPushKey_())return;
  const props=PropertiesService.getScriptProperties(),now=Date.now();
  const valid=(s.pushDevices||[]).filter(d=>s.sessions.some(t=>t.idSession===d.session && !t.revoked && Date.parse(t.expires)>now));
  const jobs=s.pushJobs||[];
  let dirty=valid.length!==(s.pushDevices||[]).length,processed=0;
  s.pushDevices=valid;
  for(const d of valid){
    const p=s.people.find(x=>x.id===d.personId);
    if(!p||!runnerAccessAllowed_(s,p)||!runnerCanMail_(p.email))continue;
    const pub=RunnerPlanning.latest(s),review=pub?.reviews?.[p.id], events=[];
    if(review && !review.sentAt){
      events.push({id:'review/'+review.publicationId,title:review.urgent?'Ton affectation a changé':'Ton planning attend ta validation',destination:'validation',urgent:!!review.urgent});
      s.deliveries.filter(j=>j.kind==='relance'&&j.reviewPublication===pub.id&&j.personId===p.id&&j.status==='Envoyé').forEach(j=>events.push({id:j.id,title:'Pense à valider ton planning',destination:'validation'}));
    }
    s.messages.filter(m=>BG.active(m)&&!m.publicationId&&(!m.from||Date.parse(m.from)<=now)&&(!m.to||Date.parse(m.to)>=now)&&['Important','Urgent'].includes(m.priority)&&targeting_(s,m,{id:p.id,role:p.role})&&!s.reads.some(r=>r.personId===p.id&&r.messageId===m.id)).forEach(m=>events.push({id:'msg/'+m.id,title:'Tu as un message important du référent',destination:'messages',urgent:m.priority==='Urgent'}));
    for(const ev of events){
      const id=d.session+'/'+ev.id,j=jobs.find(x=>x.id===id);
      if(processed>=5||j&&(j.done||Date.parse(j.retry)>now))continue;
      processed++;
      const job=j||{id,attempts:0};if(!j)jobs.push(job);
      try{
        const res=UrlFetchApp.fetch(props.getProperty('RUNNER_PUSH_URL'),{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+props.getProperty('RUNNER_PUSH_SECRET')},payload:JSON.stringify({subscription:d.sub,event:ev}),followRedirects:false,muteHttpExceptions:true});
        const code=res.getResponseCode();job.done=code===201||code===410;
        if(code===410)s.pushDevices=s.pushDevices.filter(x=>x!==d);
      }catch(e){}
      job.attempts++;job.retry=new Date(now+Math.min(1440,Math.pow(2,job.attempts))*60000).toISOString();dirty=true;
    }
  }
  if(dirty){s.pushJobs=jobs.filter(j=>s.pushDevices.some(d=>j.id.startsWith(d.session+'/')));save_(s);}
}

function runnerLegacySnapshot_(s,p) {
  const x=p && p.snapshot || {};
  return RunnerPlanning.snapshot({...x,people:x.people||s.people,shifts:x.shifts||s.shifts.filter(sh=>(x.assignments||[]).some(a=>a.shiftId===sh.id)),vehicles:x.vehicles||s.vehicles,missions:x.missions||s.missions});
}
function runnerMemberView_(s,u,view) {
  if(!['benevole','referent','admin'].includes(u.role)) return view;
  view.config.pushKey=runnerPushKey_();
  if(u.role==='admin')view.config.runnerBrunches=s.config.runnerBrunches||[];
  else delete view.config.runnerBrunches;
  if(u.role==='benevole'){delete view.config.runnerDuties;delete view.config.runnerDutyDays;}
  else {view.config.runnerDuties=s.config.runnerDuties||[];view.config.runnerDutyDays=s.config.runnerDutyDays||[];}
  const pub=RunnerPlanning.latest(s);
  view.config.phase=pub?(s.config.validated?(pub.mode==='draft'?'Provisoire publié':pub.changeType==='correction'?'Définitif modifié':'Définitif publié'):'En cours de correction'):s.assignments.some(BG.active)?'Brouillon':'En préparation';
  view.forms=(view.forms||[]).filter(f=>runnerFormEdition_(f,s,f.personId));
  if(u.role==='referent')view.config.runnerDraft=runnerDraft_(s);
  if(['admin','referent'].includes(u.role) && !s.config.validated) {
    view.config.runnerChecks=runnerChecks_(s).filter(x=>x.level==='red'||!(s.config.checksAccepted||[]).some(a=>a.id===x.id)).map(x=>({level:x.level,id:x.id,text:x.text}));
  }
  if(u.role==='admin')view.config.draftRevision=runnerDraft_(s).revision;
  if(u.role==='benevole') {
    view.people=view.people.map(person=>person.id===u.id ? person : {
      id:person.id,firstName:person.firstName,lastName:person.lastName,role:person.role,photo:person.photo,
      canBePartner:runnerPartnerEligible_(s.people.find(p=>p.id===person.id)),
      active:person.active,deleted:person.deleted,version:person.version
    });
    // Le formulaire réutilise le catalogue des horaires proposés, sans aucune affectation de travail.
    if(s.config.formOpen)view.config.formSlots=s.shifts.filter(BG.active).map(x=>({id:x.id,date:x.date,start:x.start,end:x.end,day:x.day,name:x.name,brunch:x.brunch}));
    view.shifts=pub?RunnerDuties.ordinary(runnerLegacySnapshot_(s,pub)).shifts.map(x=>({...x,version:pub.version})):[];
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
    const issues=runnerChecks_(s);
    const accepted=new Set(d.acceptedChecks||[]);
    s.config.checksAccepted=s.config.checksAccepted||[];
    for(const x of issues)if(x.level==='orange'&&accepted.has(x.id)&&!s.config.checksAccepted.some(a=>a.id===x.id))s.config.checksAccepted.push({id:x.id,author:u.id,at:now_()});
    if(!s.assignments.some(BG.active)||issues.some(x=>x.level==='red'||x.level==='orange'&&!(s.config.checksAccepted||[]).some(a=>a.id===x.id)))throw Error('Le planning de travail nécessite un contrôle avant publication.');
    s.config.validated=true;
  }
  if(!source && d.draftRevision!==runnerDraft_(s).revision)throw Error('Le brouillon a changé. Actualise avant de publier.');
  const pub=RunnerPlanning.publish(s,u,d,op,now_(),source||RunnerDuties.source(s,runnerEnabled_));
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
    if(!runnerAccessAllowed_(s,p) || !pub || !review || (job.kind==='relance' && review.sentAt) || (pub.reviews[job.personId]||{}).publicationId!==review.publicationId){job.status='Dépassé';continue;}
    const reminder=job.kind==='relance',stage=pub.mode==='draft'?'provisoire':'définitif',change=pub.changeType==='correction';
    const subject=reminder?'Pense à valider ton planning Beauregard':change?'Ton planning Beauregard a été modifié':'Ton planning '+stage+' Beauregard est disponible !';
    const body='Salut '+p.firstName+' !\n\n'+(reminder?'Il reste des journées à examiner.':change?'Consulte ton ancienne et ta nouvelle affectation.':stage==='provisoire'?'Ton planning provisoire est disponible. Découvre ton équipe et vérifie tes créneaux.':'Ton planning définitif est disponible. Même si tu as validé le provisoire, vérifie cette nouvelle version.')+
      '\nPour chaque journée, valide tes créneaux ou signale une difficulté.'+(pub.deadline?'\nMerci de répondre avant le '+Utilities.formatDate(new Date(pub.deadline),'Europe/Paris','dd/MM/yyyy à HH:mm')+'.':'')+
      '\n\n'+s.config.appUrl.split('#')[0]+'#validation\n\nÀ très bientôt sur le festival !\nL’équipe Beauregard';
    if(!runnerCanMail_(p.email) || s.people.filter(x=>runnerEnabled_(x)&&runnerAddress_(x.email)===runnerAddress_(p.email)).length!==1){job.status='Envoi bloqué';touch_(s,job);continue;}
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
  clean.runnerBrunches=s.config.runnerBrunches||[];
  clean.runnerDuties=s.config.runnerDuties||[];clean.runnerDutyDays=s.config.runnerDutyDays||[];
  return {assignments:clean.assignments,rotations:clean.rotations,revision:hash_(JSON.stringify(clean))};
}
function runnerEditDraft_(s,u,d) {
  role_(u,['referent','admin']);
  if(d.base!==runnerDraft_(s).revision)throw Error('Le brouillon a changé. Actualise le planning.');
  const rotation=s.rotations.find(x=>BG.active(x)&&x.id===d.id);
  const a=rotation?s.assignments.find(x=>BG.active(x)&&x.shiftId===rotation.shiftId&&x.personId===rotation.personId):s.assignments.find(x=>BG.active(x)&&x.id===d.id);
  const person=s.people.find(x=>x.id===d.personId);
  if(!a||!runnerEnabled_(person))throw Error('Choisis une personne disponible.');
  if(person.role==='referent'||s.people.some(x=>x.id===a.personId&&x.role==='referent'))throw Error('L’admin règle les permanences dans Permanences référents.');
  const sh=s.shifts.find(x=>x.id===a.shiftId), nextRole=String(d.role||rotation?.role||a.role||'À affecter');
  if((person.role==='referent')!==(nextRole==='Référent'))throw Error('Un poste de référent est réservé à un référent. Choisis une autre affectation.');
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
  upsert_(s,'rotations',{...rotation,id:rotation?.id||Utilities.getUuid(),personId:person.id,shiftId:sh.id,date:sh.date,start:begin,end,role:nextRole,vehicleId:vehicle?.id||''});
  invalidatePlanning_(s);s.config.phase='En cours de correction';
  return {ok:true};
}

function runnerChecks_(s){
  const refs=new Set(s.people.filter(p=>runnerEnabled_(p)&&p.role==='referent').map(p=>p.id));
  const rotations=s.rotations.filter(BG.active),assignments=s.assignments.filter(BG.active);
  function supervisor(a) {
    return refs.has(a.personId)&&rotations.some(r=>r.personId===a.personId&&r.shiftId===a.shiftId&&r.role==='Référent'&&!r.vehicleId);
  }
  const issues=controlesPlanningV2_({...s,assignments:assignments.filter(a=>!supervisor(a)),rotations:rotations.filter(r=>!(supervisor(r)&&r.role==='Référent'&&!r.vehicleId))});
  const cars=new Map();
  for(const r of rotations){
    const sh=s.shifts.find(sh=>sh.id===r.shiftId&&BG.active(sh));
    if(!sh)continue;
    const key=r.vehicleId;
    if(r.role!=='Conducteur'||!key)continue;
    const times=RunnerHandover.period({...sh,start:r.start||sh.start,end:r.end||sh.end});
    if(!cars.has(key))cars.set(key,[]);
    const rows=cars.get(key);
    if(rows.some(([a,b])=>a<times[1]&&b>times[0]))issues.push({level:'red',id:'VEHICULE:'+r.id,text:'Véhicule déjà affecté le '+sh.date+' à '+(r.start||sh.start)+'.'});
    rows.push(times);
  }
  return issues;
}
