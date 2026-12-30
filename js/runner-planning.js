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

/* Les brunchs sont préparés à part. Seule leur publication modifie les horaires visibles. */
var RunnerBrunch = (function(){
  'use strict';
  const extra=id=>String(id||'').startsWith('br69-');
  const same=(a,b)=>a.date===b.date&&a.start===b.start&&a.end===b.end;
  const list=d=>d.config.runnerBrunches||[];
  const days=d=>RunnerDuties.dates({...d,shifts:d.shifts.filter(x=>!extra(x.id)&&!x.brunch)});
  const clock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  function volunteers(d,date){
    return d.people.filter(p=>p.role==='benevole'&&!p.deleted&&p.active!==false&&!['Désisté','Inactif','Absent'].includes(p.status)&&
      (d.forms||[]).some(f=>!f.deleted&&f.personId===p.id&&(!f.edition||String(f.edition)===String(d.config.year))&&
        (f.submittedAt||/^(reçu|recu|validé|valide)$/i.test(String(f.status||'').trim()))&&
        (f.choices||[]).some(c=>c.date===date&&c.brunchAvailable===true)));
  }
  function conflict(s,r,id){
    const [start,end]=RunnerHandover.period(r);
    return s.shifts.find(sh=>{
      if(sh.id===r.id||!RunnerPlanning.roster(s,sh.id).includes(id))return false;
      const t=RunnerHandover.period(sh);
      return t[0]<end&&start<t[1];
    });
  }
  function published(d){
    return RunnerPlanning.snapshot(RunnerPlanning.latest(d)?.snapshot||{});
  }
  function booked(d,r,id){
    const other=list(d).find(x=>x.id!==r.id&&x.members.includes(id)&&x.date===r.date&&x.start<r.end&&r.start<x.end);
    return other||conflict(published(d),r,id)||conflict(RunnerPlanning.snapshot(d),r,id);
  }
  function check(d,r,enabled){
    if(!days(d).includes(r.date))throw Error('Choisis une journée du festival.');
    if(!clock(r.start)||!clock(r.end)||r.start<'06:00'||r.end<=r.start)throw Error('Vérifie les horaires du brunch. La fin doit suivre le début, le même jour à partir de 6 h.');
    if(list(d).some(x=>x.id!==r.id&&same(x,r)))throw Error('Ce brunch existe déjà. Modifie son équipe.');
    if(!Array.isArray(r.members)||new Set(r.members).size!==r.members.length)throw Error('Vérifie la liste des bénévoles.');
    const available=volunteers(d,r.date);
    for(const id of r.members){
      const person=available.find(p=>p.id===id);
      if(!person||enabled&&!enabled(person))throw Error('Choisis uniquement les bénévoles disponibles pour le brunch ce jour-là.');
      if(booked(d,r,id))throw Error('Un bénévole a déjà un créneau sur ces horaires. Vérifie les affectations.');
    }
  }
  function insert(s,r,people){
    if(!r.members.length)return;
    const {id,date,start,end}=r;
    s.shifts.push({id,date,start,end,name:'Brunch',day:s.shifts.find(x=>x.date===date)?.day});
    for(const personId of r.members){
      if(!s.people.some(x=>x.id===personId))s.people.push(people.find(p=>p.id===personId));
      s.assignments.push({id:id+'-'+personId,shiftId:id,personId,role:'Brunch'});
    }
  }
  function without(s,match){
    s.shifts=s.shifts.filter(x=>!match(x.id));
    s.assignments=s.assignments.filter(x=>!match(x.shiftId));
    s.rotations=s.rotations.filter(x=>!match(x.shiftId));
    return s;
  }
  function update(d,r){
    const s=without(published(d),id=>id===r.id);
    insert(s,r,RunnerPlanning.snapshot(d).people);
    return s;
  }
  function preserve(d){
    const s=without(RunnerPlanning.snapshot(d),extra),prev=published(d);
    for(const sh of prev.shifts.filter(x=>extra(x.id))){
      const members=RunnerPlanning.roster(prev,sh.id);
      if(members.some(id=>!s.people.some(p=>p.id===id)||conflict(s,sh,id)))throw Error('Vérifie les affectations qui entrent en conflit avec un brunch publié.');
      insert(s,{...sh,members},s.people);
    }
    return s;
  }
  function change(s,d,uuid,now,enabled,publish){
    const prev=RunnerPlanning.latest(s);
    const rows=list(s).slice(),old=rows.find(x=>x.id===d.id);
    if((d.id||d.command!=='save')&&!old)throw Error('Brunch introuvable. Actualise le planning.');
    const live=published(s).shifts.find(x=>x.id===d.id);
    if(d.command==='publish'||d.command==='cancel'){
      if(!prev)throw Error('Publie d’abord le planning.');
      const cancel=d.command==='cancel';
      if(cancel&&!live)throw Error('Ce brunch n’est pas publié.');
      if(!cancel){
        check(s,old,enabled);
        if(!old.members.length)throw Error('Choisis au moins un bénévole.');
      }
      const source=update(s,cancel?{...old,members:[]}:old);
      const reason=cancel?'Brunch annulé.':live?'Modification des affectations ou des horaires du brunch.':'Ajout d’un brunch en plus du créneau habituel.';
      const deadline=Date.parse(prev.deadline)>now?prev.deadline:'';
      const result=publish({mode:prev.mode,baseId:prev.id,reason,deadline,reminderHours:prev.reminderHours},source);
      if(cancel)s.config.runnerBrunches=rows.filter(x=>x!==old);
      return result;
    }
    if(d.command==='remove'){
      if(live)throw Error('Annule d’abord le brunch publié.');
      rows.splice(rows.indexOf(old),1);
    }else if(d.command==='save'){
      const r={id:old?old.id:'br69-'+uuid,date:d.date,start:d.start,end:d.end,members:d.members};
      check(s,r,enabled);
      if(old)rows[rows.indexOf(old)]=r;else rows.push(r);
    }else throw Error('Action inconnue.');
    s.config.runnerBrunches=rows;
    return {ok:true};
  }
  return {extra,same,list,days,volunteers,published,booked,check,update,preserve,change};
})();

/* Permanences indépendantes. Même modèle dans js/runner-planning.js. */
var RunnerDuties = (function(){
  'use strict';
  const special=id=>String(id||'').startsWith('ref58-');
  const active=x=>x&&!x.deleted&&x.active!==false;
  const eligible=p=>active(p)&&p.role==='referent'&&!['Désisté','Inactif','Absent'].includes(p.status);
  const key=r=>JSON.stringify([r.personId,r.date]);
  const clock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const period=r=>RunnerHandover.period(r);
  function overlaps(a,b){
    const x=period(a),y=period(b);
    return x[0]<y[1]&&y[0]<x[1];
  }
  function ordinary(s){
    return {shifts:(s.shifts||[]).filter(x=>!special(x.id)&&!RunnerBrunch.extra(x.id)),
      assignments:(s.assignments||[]).filter(x=>!special(x.shiftId)&&!RunnerBrunch.extra(x.shiftId)),
      rotations:(s.rotations||[]).filter(x=>!special(x.shiftId)&&!RunnerBrunch.extra(x.shiftId))};
  }
  function related(s,sh){
    return s.shifts.filter(x=>special(x.id)!==special(sh.id)&&overlaps(x,sh)).sort((a,b)=>period(a)[0]-period(b)[0]);
  }
  function dates(d){
    return [...new Set((d.shifts||[]).filter(x=>active(x)&&!special(x.id)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&
      (!d.config.year||String(d.config.year)===x.date.slice(0,4))).map(x=>x.date))].sort();
  }
  function validate(d,r,others){
    if(!(d.people||[]).some(p=>p.id===r.personId&&eligible(p)))throw Error('Choisis un référent actif.');
    if(!dates(d).includes(r.date))throw Error('Choisis une journée du festival.');
    if(!clock(r.start)||!clock(r.end)||r.start===r.end)throw Error('Indique deux heures différentes, au format 24 h.');
    if(others.some(x=>x.id!==r.id&&x.personId===r.personId&&overlaps(r,x)))
      throw Error('Ce référent a déjà une permanence sur ces horaires.');
  }
  function change(d,p,uuid){
    const list=(d.config.runnerDuties||[]).slice(),days=new Set(d.config.runnerDutyDays||[]);
    const old=p.id&&list.find(x=>x.id===p.id);
    if((p.id||p.remove)&&!old)throw Error('Permanence introuvable. Actualise le planning.');
    if(p.remove)list.splice(list.indexOf(old),1);
    else{
      const r={id:old?old.id:'ref58-'+uuid,personId:p.personId,date:p.date,start:p.start,end:p.end};
      validate(d,r,list);
      if(old)list[list.indexOf(old)]=r;else list.push(r);
      // Une suppression ne doit pas faire réapparaître un ancien horaire standard.
      days.add(key(r));
    }
    return {runnerDuties:list,runnerDutyDays:[...days]};
  }
  function source(d,enabled){
    const out=RunnerBrunch.preserve(d),list=d.config.runnerDuties||[];
    const days=new Set([...(d.config.runnerDutyDays||[]),...list.map(key)]);
    if(!days.size)return out;
    const slots=new Map(out.shifts.map(sh=>[sh.id,sh]));
    const superseded=new Set();
    for(const a of out.assignments.concat(out.rotations)){
      const sh=slots.get(a.shiftId);
      if(!sh||!days.has(key({personId:a.personId,date:sh.date})))continue;
      if(!out.people.some(p=>p.id===a.personId&&p.role==='referent'))continue;
      const posts=out.rotations.filter(x=>x.shiftId===a.shiftId&&x.personId===a.personId);
      if((posts.length?posts:[a]).some(r=>r.vehicleId||r.role&&r.role!=='Référent'&&r.role!=='À affecter')){
        if(list.some(x=>x.personId===a.personId&&overlaps(x,sh)))throw Error('Corrige le poste de conduite ou de chargement qui chevauche une permanence.');
        continue;
      }
      superseded.add(JSON.stringify([a.personId,a.shiftId]));
    }
    const keep=a=>!superseded.has(JSON.stringify([a.personId,a.shiftId]));
    out.assignments=out.assignments.filter(keep);
    out.rotations=out.rotations.filter(keep);
    for(const r of list){
      validate(d,r,list);
      if(enabled&&!enabled(d.people.find(p=>p.id===r.personId)))throw Error('Vérifie le référent de chaque permanence.');
      const {id,date,personId,start,end}=r;
      const sh=out.shifts.find(x=>x.date===date);
      out.shifts.push({id,date,start,end,day:sh.day,name:'Permanence référent'});
      out.assignments.push({id:'a-'+id,personId,shiftId:id,role:'Référent'});
      out.rotations.push({id:'r-'+id,personId,shiftId:id,date,start,end,role:'Référent',vehicleId:''});
    }
    return out;
  }
  return {special,eligible,ordinary,related,dates,change,source};
})();

