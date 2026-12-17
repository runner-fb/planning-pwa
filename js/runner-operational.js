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
  }else if(p.type==='handover'||p.type==='startDuty'||p.type==='planReplacement'){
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
    next.rotations.push({...template,id:'terrain-rotation-'+op,personId:p.incomingId,shiftId:sh.id,role,vehicleId:p.vehicleId||''});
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
    else next.rotations.push({id:'terrain-poste-'+op,personId:p.personId,shiftId:sh.id,start:sh.start,end:sh.end,role:p.role,vehicleId:p.vehicleId||''});
  }else return;
  applyDelta(s,before,next);
  const pub=RunnerPlanning.publish(s,u,{baseId:prior.id,mode:'final',reason:p.note||'Modification terrain',urgent:true},'publication-'+op,at,next);
  pub.operation=op;pub.previousId=prior.id;
  return pub;
}
return {apply};
})();
