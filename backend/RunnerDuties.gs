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
    return {shifts:(s.shifts||[]).filter(x=>!special(x.id)),
      assignments:(s.assignments||[]).filter(x=>!special(x.shiftId)),
      rotations:(s.rotations||[]).filter(x=>!special(x.shiftId))};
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
    const out=RunnerPlanning.snapshot(d),list=d.config.runnerDuties||[];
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
