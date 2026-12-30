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

function runnerDuty58_(s,u,d){
  role_(u,['admin']);
  if(!d.base||d.base!==runnerDraft_(s).revision)throw Error('Le brouillon a changé. Actualise le planning.');
  const delta=RunnerDuties.change(s,d,Utilities.getUuid());
  if(!d.remove&&!runnerEnabled_(s.people.find(p=>p.id===d.personId)))throw Error('Choisis un référent actif.');
  Object.assign(s.config,delta,{validated:false,phase:'En cours de correction'});
  return {ok:true};
}

function runnerBrunch69_(s,u,d,op){
  role_(u,['admin']);
  const prev=RunnerPlanning.latest(s);
  if(!d.base||d.base!==runnerDraft_(s).revision||d.baseId!==(prev?.id||''))throw Error('Le planning a changé. Actualise avant de continuer.');
  return RunnerBrunch.change(s,d,Utilities.getUuid(),Date.now(),runnerEnabled_,(opts,source)=>runnerPublish_(s,u,opts,op,source));
}
