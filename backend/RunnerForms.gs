/* Runner 68 — à appeler dans mutate_ avant l’enregistrement du formulaire. */
function runnerChoices68_(s,p,choices,admin){
  const close=Date.parse(s.config.closeAt);
  if((!admin&&(!s.config.formOpen||!Number.isFinite(close)))||Date.now()>=close)
    throw Error('Le formulaire est fermé.');
  const slots=s.shifts.filter(sh=>BG.active(sh)&&!sh.brunch&&(sh.day!=='mercredi'||p.wednesday));
  const dates=[...new Set(slots.map(sh=>sh.date))].sort();
  if(!dates.length||!Array.isArray(choices)||choices.length!==dates.length)
    throw Error('Indique tes choix pour chaque jour.');
  return dates.map(date=>{
    const row=choices.find(ch=>ch&&ch.date===date);
    const valid=id=>slots.some(sh=>sh.id===id&&sh.date===date);
    if(!row||!valid(row.first))throw Error('Premier choix invalide le '+date);
    const work=row.work===true;
    if(work?row.confirmWork!==true||!!row.second:!valid(row.second)||row.first===row.second)
      throw Error('Deux créneaux différents sont obligatoires le '+date+', sauf en cas d’impératif confirmé.');
    return {date,first:row.first,second:work?'':row.second,work,confirmWork:work,brunchAvailable:row.brunchAvailable===true};
  });
}
