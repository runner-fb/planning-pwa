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
      events.push({id:'review/'+review.publicationId,title:pub.urgent?'Ton affectation a changé':'Ton planning attend ta validation',destination:'validation',urgent:!!pub.urgent});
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
