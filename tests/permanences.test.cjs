/* node --test tests/permanences.test.cjs — aucune requête réseau. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const day='2027-07-01',base={date:day,personId:'r',start:'13:23',end:'19:41'};
const admin={id:'a',role:'admin'},ref={id:'r',role:'referent'};
function fixture(){
  let seq=0;
  const s={config:{year:2027,validated:true},version:1,people:[ref,{id:'s',role:'referent'},{id:'v',role:'benevole'}],
    shifts:[['14:00','18:00'],['18:00','23:00'],['23:00','03:00'],['06:00','12:00']].map(([start,end],i)=>({id:'s'+i,start,end,date:i===3?'2027-07-02':day})),
    assignments:[{id:'one',personId:'r',shiftId:'s0'},{id:'two',personId:'v',shiftId:'s0'}],
    rotations:[{id:'rr',personId:'r',shiftId:'s0',role:'Référent'},{id:'vr',personId:'v',shiftId:'s0',role:'Chargeur'}],
    vehicles:[],publications:[],forms:[],terrain:[],messages:[],deliveries:[]};
  const c={role_:(u,roles)=>{if(!roles.includes(u.role))throw Error('interdit')},Utilities:{getUuid:()=>String(++seq)},
    BG:{active:x=>!x.deleted&&x.active!==false},runnerEnabled_:p=>!!p&&p.active!==false,
    hash_:x=>x,now_:()=>'2027-05-01T10:00:00Z',upsert_:()=>{},push55Id_:x=>x};
  vm.runInNewContext(read('backend/RunnerHandover.gs')+'\n'+read('backend/RunnerDuties.gs')+'\n'+read('backend/RunnerPush.gs').match(/function push55Events_[\s\S]+?(?=function push55Send_)/)[0],c);
  c.runnerChecks_=()=>[];c.runnerQueueReview_=()=>{};
  const edit=(d,u=admin)=>c.runnerDuty58_(s,u,{base:c.runnerDraft_(s).revision,...d});
  const publish=()=>{c.runnerPublish_(s,admin,{mode:'final',baseId:c.RunnerPlanning.latest(s)?.id||'',draftRevision:c.runnerDraft_(s).revision},'p'+s.publications.length);return c.RunnerPlanning.latest(s)};
  return {c,s,edit,publish};
}
test('Modèle du navigateur et du serveur identiques, droits admin et contrôle des conflits',()=>{
  assert.ok(read('js/runner-planning.js').endsWith(read('backend/RunnerDuties.gs').split('function runnerDuty58_')[0]));
  const {s,c,edit}=fixture(),before=c.runnerDraft_(s).revision;
  assert.throws(()=>edit(base,ref),/interdit/);assert.throws(()=>edit(base,{role:'benevole'}),/interdit/);
  for(const x of [{personId:'v'},{date:'2027-08-03'},{start:'24:00'},{end:'12:60'},{start:base.end},{remove:true}])assert.throws(()=>edit({...base,...x}));
  edit(base);assert.throws(()=>edit({...base,base:before}),/brouillon/);
  assert.throws(()=>edit({...base,start:'19:40'}),/déjà/);
  edit({...base,personId:'s'});edit({...base,start:'19:41',end:'00:45'});
  assert.equal(s.config.runnerDuties.length,3);assert.equal(s.publications.length,0);assert.equal(s.config.validated,false);
});
test('Nuit du jour choisi, début après minuit et chevauchement le lendemain',()=>{
  const {s,c,edit,publish}=fixture();
  edit({...base,start:'22:21',end:'00:45'});
  assert.throws(()=>edit({...base,start:'00:20',end:'06:15'}),/déjà/);
  edit({...base,start:'00:45',end:'06:15'});
  assert.throws(()=>edit({...base,date:'2027-07-02',start:'06:00',end:'07:45'}),/déjà/);
  const pub=publish(),last=pub.snapshot.shifts.at(-1);
  assert.equal(new Date(c.RunnerHandover.period(last)[0]).toISOString(),'2027-07-01T22:45:00.000Z');
  const events=t=>c.push55Events_(s,ref,{shifts:true},Date.parse(t),[]);
  assert.equal(events('2027-07-01T22:14:59Z').length,0);
  assert.equal(events('2027-07-01T22:15:00Z')[0].hour,'00:45');
  assert.equal(events('2027-07-01T22:45:00Z').length,0);
});
test('Relève inchangée, pas de double affectation, publication puis correction ciblée et suppression',()=>{
  const {s,c,edit,publish}=fixture();const first=publish();
  const before=JSON.stringify(first);edit(base);assert.equal(JSON.stringify(first),before);
  const second=publish(),snap=second.snapshot,sh=snap.shifts.at(-1);
  assert.equal(second.affectedIds.join(','),'r');assert.equal(second.reviews.r.days[day].after.length,1);
  assert.equal(second.reviews.r.days[day].after[0].start,base.start);
  assert.equal(c.RunnerDuties.related(snap,sh).map(x=>x.id).join(','),'s0,s1');
  const regular=c.RunnerDuties.ordinary(snap);
  assert.equal(regular.shifts.length,4);assert.equal(regular.assignments.length,1);
  assert.equal(c.RunnerHandover.boundary(regular,Date.parse(day+'T15:55:00Z')).to.id,'s1');
  const id=sh.id;edit({...base,id,end:'20:01'});assert.equal(sh.end,base.end);
  const third=publish();assert.equal(third.snapshot.shifts.at(-1).id,id);assert.equal(third.snapshot.shifts.at(-1).end,'20:01');
  edit({id,remove:true});const last=publish();assert.equal(last.reviews.r.days[day].after.length,0);
  assert.equal(last.affectedIds.join(','),'r');assert.equal(s.shifts.length,4);assert.equal(s.assignments.length,2);
});
test('Un poste de conduite ou un référent désactivé ne peuvent pas être publiés par erreur',()=>{
  const {s,edit,publish}=fixture();edit(base);
  s.rotations[0].role='Conducteur';assert.throws(()=>publish(),/conduite/);
  s.rotations[0].role='Référent';s.people[0].active=false;
  assert.throws(()=>publish(),/actif/);assert.equal(s.publications.length,0);
});
test('Panneau admin, vérification des horaires et envoi du seul brouillon',async()=>{
  const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom');
  const dom=new JSDOM(read('index.html').replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,q=x=>w.document.querySelector(x);
  try{
    w.scrollTo=w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.eval(read('tests/admin-ux-fixture.js'));
    const d=w.fixtureData;d.config.draftRevision='r1';d.people.push({id:'special',firstName:'Test',lastName:'Matin',role:'referent',active:true});
    for(const f of ['contact-photos','js/screens-team','js/screens-shifts','js/admin-ux','js/terrain-state','js/handover','js/screens-handover','js/runner-planning','js/runner-operational','js/runner-planning-ui','app'])w.eval(read(f+'.js'));
    const pause=()=>new Promise(r=>setTimeout(r,80));await pause();
    w.navigate('planning');q('.br-duties summary').click();q('[data-duty-add]').click();
    const f=q('#runnerDialogForm');f.elements.personId.value='special';f.elements.date.selectedIndex=1;
    f.elements.start.value='21:42';f.elements.end.value='21:42';f.oninput();
    assert.ok(q('#uxConfirm').disabled);f.elements.end.value='01:25';f.oninput();
    assert.match(q('[data-duty-preview]').textContent,/3 h 43/);q('#uxConfirm').click();await pause();
    const calls=w.fixtureCalls.filter(x=>['publish','runnerDuty'].includes(x.action));
    assert.equal(calls.length,1);assert.equal(calls[0].action,'runnerDuty');assert.equal(calls[0].payload.end,'01:25');assert.equal(calls[0].payload.base,'r1');
  }finally{w.close()}
});
