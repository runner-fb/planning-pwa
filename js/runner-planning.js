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
  // Les réclamations sont liées à la version consultée, sans toucher à la validation.
  function request(s,user,p,op,at){
    const pub=latest(s),note=String(p.note||'').trim(),shiftId=String(p.shiftId||'');
    if(!pub||pub.id!==p.publicationId)issue('Le planning a changé. Vérifie la dernière version.');
    if(!note||note.length>1000)issue('Précise ta demande en 1 à 1 000 caractères.');
    const snap=snapshot(pub.snapshot||{}),sh=snap.shifts.find(x=>x.id===shiftId);
    if(shiftId&&(!sh||!roster(snap,shiftId).includes(user.id)))issue('Choisis un de tes créneaux.');
    const requests=pub.requests||(pub.requests=[]);
    if(requests.some(r=>r.personId===user.id&&r.shiftId===shiftId&&r.note===note&&!r.handledAt))return;
    requests.push({id:op,publicationId:pub.id,number:pub.number,personId:user.id,shiftId,
      date:sh?.date||'',hours:sh?sh.start+'–'+sh.end:'',note,at});
  }
  function requests(s){
    return active(s.publications).filter(v=>!v.edition||String(v.edition)===String(s.config.year))
      .flatMap(v=>v.requests||[]).sort((a,b)=>b.at.localeCompare(a.at));
  }
  function resolveRequest(s,user,p,at){
    const pub=active(s.publications).find(x=>x.id===p.publicationId&&(!x.edition||String(x.edition)===String(s.config.year)));
    const task=pub?.requests?.find(x=>x.id===p.requestId&&x.personId===p.personId);
    if(!task)issue('Cette demande est introuvable. Actualise le planning.');
    if(!task.handledAt){task.handledAt=at;task.handledBy=user.id;}
    return pub;
  }
  return {snapshot,roster,duties,latest,publish,respond,status,request,requests,resolveRequest};
})();
