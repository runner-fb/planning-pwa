function vehicleDay71(s){
  const day=String(s?.day||'').trim().toLowerCase();
  const n=new Date(String(s?.date||'').slice(0,10)+'T12:00Z').getUTCDay();
  return day==='mardi'||n===2?'Réception des véhicules':day==='lundi'||n===1?'Restitution des véhicules':'';
}
function last73(slots){
  const closing=new Set(),days=new Map();
  for(const s of slots){
    if(s.brunch||vehicleDay71(s))continue;
    if(!days.has(s.date))days.set(s.date,[]);
    days.get(s.date).push(s);
  }
  const time=s=>s.start?(s.start<'06:00'?'1':'0')+s.start:String(s.order||'');
  for(const rows of days.values())if(rows.length>1){
    rows.sort((a,b)=>time(a).localeCompare(time(b)));
    closing.add(rows[rows.length-1].id);
  }
  return closing;
}
function coverage73(slots,p,choices){
  const last=last73(slots);
  if(p.forbidC3){
    if(choices.some(c=>last.has(c.first)||last.has(c.second)))throw Error('Dernier créneau interdit.');
  }else if(slots.some(s=>!before71(s)&&last.has(s.id))&&!slots.some(s=>!before71(s)&&last.has(s.id)&&choices.some(c=>c.date===s.date&&(c.first==='ANY'||c.first===s.id||c.second===s.id))))throw Error('Du jeudi au dimanche, propose au moins un dernier créneau ou une journée sans préférence.');
}
function before71(s){
  return String(s?.day||'').trim().toLowerCase()==='mercredi'||new Date(String(s?.date||'').slice(0,10)+'T12:00Z').getUTCDay()===3;
}
/* Runner 68 — à appeler dans mutate_ avant l’enregistrement du formulaire. */
function runnerChoices68_(s,p,choices,admin){
  const close=Date.parse(s.config.closeAt);
  if((!admin&&(!s.config.formOpen||!Number.isFinite(close)))||Date.now()>=close)
    throw Error('Le formulaire est fermé.');
  const slots=s.shifts.filter(sh=>BG.active(sh)&&!sh.brunch&&(!before71(sh)||p.wednesday===true));
  const dates=[...new Set(slots.map(sh=>sh.date))].sort();
  if(!dates.length||!Array.isArray(choices)||new Set(choices.map(c=>c?.date)).size!==choices.length||choices.some(c=>!dates.includes(c?.date)))throw Error('Vérifie les journées sélectionnées.');
  coverage73(slots,p,choices);
  return dates.map(date=>{
    const row=choices.find(ch=>ch&&ch.date===date);
    const vehicle=vehicleDay71(slots.find(sh=>sh.date===date));
    if(vehicle&&!row)return null;
    const valid=id=>slots.some(sh=>sh.id===id&&sh.date===date);
    if(!vehicle&&row?.first==='ANY'&&!row.second&&!row.work)return {date,first:'ANY',second:'',work:false,confirmWork:false,brunchAvailable:row.brunchAvailable===true};
    if(!row||!valid(row.first))throw Error('Premier choix invalide le '+date);
    if(vehicle){
      if(row.second||row.brunchAvailable)throw Error('Disponibilité véhicule incorrecte.');
      return {date,first:row.first,second:'',work:false,confirmWork:false,brunchAvailable:false};
    }
    const work=row.work===true;
    if(work?row.confirmWork!==true||!!row.second:!valid(row.second)||row.first===row.second)
      throw Error('Deux créneaux différents sont obligatoires le '+date+', sauf en cas d’impératif confirmé.');
    return {date,first:row.first,second:work?'':row.second,work,confirmWork:work,brunchAvailable:row.brunchAvailable===true};
  }).filter(Boolean);
}

function clearWednesday71_(s,id){
  const dates=new Set(s.shifts.filter(sh=>sh.day==='mercredi').map(sh=>sh.date));
  s.forms=s.forms.map(f=>{
    if(!runnerFormEdition_(f,s,id)||!Array.isArray(f.choices))return f;
    const choices=f.choices.filter(c=>!dates.has(c.date)&&new Date(c.date+'T12:00Z').getUTCDay()!==3);
    return choices.length===f.choices.length?f:touch_(s,{...f,choices});
  });
}

function runnerGroup71_(s,id){
  const me=s.people.find(p=>p.id===id);
  if(!me?.mandatoryGroupId)return null;
  const others=s.people.filter(p=>p.id!==id&&p.mandatoryGroupId===me.mandatoryGroupId&&runnerPartnerEligible_(p));
  if(!others.length)return null;
  const replies=others.map(p=>({p,f:s.forms.find(f=>runnerFormEdition_(f,s,p.id)&&(f.submittedAt||f.status==='Reçu'))}));
  const result={};
  for(const sh of s.shifts.filter(sh=>BG.active(sh)&&!sh.brunch)){
    let conflict=false,pending=false;
    for(const {p,f} of replies){
      if(sh.day==='mercredi'&&!p.wednesday)continue;
      if(!f){pending=true;continue;}
      const c=(f.choices||[]).find(c=>c.date===sh.date);
      if(c?.first&&c.first!=='ANY'&&![c.first,c.second].includes(sh.id))conflict=true;
    }
    result[sh.id]=conflict?'conflict':pending?'pending':'ok';
  }
  return result;
}
