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
