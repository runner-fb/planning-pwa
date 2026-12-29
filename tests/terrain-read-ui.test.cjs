const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,40));
async function session(role='benevole',existingDB,prepare=()=>{}){
 const dom=new JSDOM(read('index.html').replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.scrollTo=()=>{};w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=()=>{};w.indexedDB=existingDB||new IDBFactory();
 w.eval(read('tests/admin-ux-fixture.js'));Object.defineProperty(w.navigator,'onLine',{get:()=>false});
 const d=w.fixtureData;d.user={id:role==='referent'?'p3':'p1',name:'Test',role};
 d.publications=[{id:'pub',number:4,mode:'final'}];d.reads=[{id:'read',personId:d.user.id,messageId:'publication-pub'}];
 d.terrain=[{id:'change',personId:'p1',shiftId:'Je1',role:'Chargeur',note:'Relais',createdAt:'2026-11-12T11:00Z',acknowledged:false}];
 d.rotations=[{id:'rot',personId:'p1',shiftId:'Je1',role:'Conducteur',start:'12:00',end:'18:00'}];
 // Même stockage et même édition publiée que dans la PWA hors ligne.
 w.localStorage.setItem('runner_session_v3',JSON.stringify({token:'test-local',expires:new Date(Date.now()+3600000).toISOString()}));
 w.eval(read('js/runner-planning.js'));
 prepare(d);
 d.publications[0].snapshot=w.RunnerPlanning.snapshot(d);
 w.localStorage.setItem('planning_v2_bundle',JSON.stringify({uiVersion:4,version:7,role,data:d}));
 let calls=[];w.Transport.mutate=async(...args)=>{calls.push(args);return {}};
 for(const f of ['js/queue.js','js/screens-team.js','js/screens-shifts.js','js/admin-ux.js','js/terrain-state.js','js/handover.js','js/shift-people.js','js/screens-handover.js','js/runner-operational.js','js/runner-planning-ui.js','contact-photos.js','app.js'])w.eval(read(f));
 await tick();return {w,dom,d,calls,q:s=>w.document.querySelector(s)};
}
test('Le bénévole lit le changement, le planning reste intact et la lecture survit au redémarrage hors ligne',async()=>{
 let t=await session();try{
 t.w.navigate('myshifts');assert.match(t.q('#terrainNotices').textContent,/Chargeur · Relais/);
 assert.match(t.q('[data-personal-shift="Je1"]').textContent,/Conducteur/);
 assert.equal(t.d.rotations[0].role,'Conducteur');t.q('[data-terrain-ack]').click();await tick();
 assert.equal((await t.w.Queue.list())[0].action,'ack');assert.equal(t.calls.length,0);
 assert.match(t.q('#terrainNotices').textContent,/envoi en attente/);assert.equal(t.d.terrain[0].acknowledged,false);
 const db=t.w.indexedDB;t.dom.window.close();t=await session('benevole',db);t.w.navigate('myshifts');
 assert.match(t.q('#terrainNotices').textContent,/envoi en attente/);assert.equal(t.q('[data-terrain-ack]'),null);
 }finally{t.dom.window.close();}
});
test('Le référent enregistre un changement durable sans annoncer une présence confirmée',async()=>{
 const t=await session('referent');try{
 t.w.navigate('terrain');t.q('[data-command=posts]').click();const select=t.q('#terrainShift');select.value='Je1';select.dispatchEvent(new t.w.Event('change'));
 assert.equal(t.q('#movePerson').value,'p1');
 t.q('#shiftChangeNote').value='Renfort';t.q('#movePerson').value='p1';t.q('#movePost').value='Conducteur';t.q('#moveConfirm').click();await tick();
 const queued=(await t.w.Queue.list()).find(r=>r.action==='save');assert.equal(queued.payload.row.role,'Conducteur');
 assert.equal(queued.payload.row.personId,'p1');assert.equal(queued.payload.row.note,'Renfort');
 assert.equal(queued.payload.row.presence,undefined);assert.equal(queued.payload.row.acknowledged,false);
 assert.match(t.q('#terrainNotices').textContent,/Changement en attente d’envoi/);assert.equal(t.calls.length,0);
 }finally{t.dom.window.close();}
});

test('Les alertes de deux incidents sur la même voiture se ferment séparément et la consigne reste',async()=>{
 const t=await session('referent',null,d=>{
  d.vehicles=[{id:'a',letter:'A',active:true},{id:'b',letter:'B',sourceReturned:true}];
  d.incidents=[
   {id:'panne',vehicleId:'a',status:'Clos',type:'Panne'},
   {id:'casse',vehicleId:'a',status:'Ouvert',type:'Casse'},
   {id:'plein',vehicleId:'b',status:'Ouvert',type:'Plein à faire'}
  ];
  d.messages=d.incidents.map(i=>({id:'vehicle-alert-'+i.id,incidentId:i.id,title:i.type,body:i.type,priority:'Important'}));
  d.messages.push({id:'info',title:'Consigne',body:'Rendez-vous au parking',priority:'Info'});
 });
 try{
  assert.ok(t.q('.br-reception[data-open-reception]'));
  assert.match(t.q('#pageContent').textContent,/Casse/);
  assert.doesNotMatch(t.q('#pageContent').textContent,/Panne|Plein à faire/);
  t.w.navigate('messages');
  const bodies=()=>Array.from(t.w.document.querySelectorAll('.message-body'),el=>el.textContent).sort();
  assert.deepEqual(bodies(),['Casse','Rendez-vous au parking']);
  assert.equal(JSON.parse(t.w.localStorage.getItem('planning_v2_bundle')).data.incidents.length,3);
  assert.equal(t.calls.length,0);
 }finally{t.dom.window.close();}
});

test('Les rappels de formulaire et de validation cessent après réponse, la consigne reste lisible',async()=>{
 const t=await session('benevole',null,d=>{
  d.config.formReceived=true;
  d.publications[0].reviews={p1:{publicationId:'pub',sentAt:'2026-12-27T09:00:00Z',days:{}}};
  d.messages=[
   {id:'opening-form',openingKind:'form',title:'Le formulaire est ouvert'},
   {id:'publication-pub',publicationId:'pub',title:'Valider le planning'},
   {id:'info',title:'Rendez-vous',body:'Au parking'},
   {id:'vehicle-alert-fuel',title:'Plein demandé',incidentId:'fuel'}
  ];
 });
 try{
  t.w.navigate('messages');
  assert.equal(t.q('.br-reception'),null);
  assert.deepEqual(Array.from(t.w.document.querySelectorAll('.message-body'),el=>el.textContent),['Au parking']);
  assert.equal(t.calls.length,0);
 }finally{t.dom.window.close();}
});

test('Une relève reçue en attente de lecture ne propose jamais une annulation de conflit',async()=>{
 const db=new IDBFactory(), first=await session('referent',db);
 try{
   for(const [opId,state] of [['acceptee','received'],['rejetee','conflict']]){
     await first.w.Queue.enqueue({action:'runnerRelief',payload:{type:'handover',incomingId:'p1'},opId,state});
   }
 }finally{first.dom.window.close();}
 const t=await session('referent',db);
 try{
   t.w.navigate('terrain');
   assert.ok(t.q('[data-discard-relief="rejetee"]'));
   assert.equal(t.q('[data-discard-relief="acceptee"]'),null);
   assert.equal((await t.w.Queue.list()).length,2);
 }finally{t.dom.window.close();}
});
