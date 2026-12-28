/* node --test tests/accueil-referent.test.cjs — navigateur hors ligne avec une équipe fictive */
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const settle=()=>new Promise(r=>setTimeout(r,45));
async function start(role){
 const dom=new JSDOM(read('index.html').replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://demo.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,q=s=>w.document.querySelector(s),calls=[];
 w.scrollTo=w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.confirm=()=>true;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.indexedDB=new IDBFactory();w.eval(read('tests/admin-ux-fixture.js'));
 Object.defineProperty(w.navigator,'onLine',{get:()=>false});
 const d=w.fixtureData;d.user={id:role==='referent'?'p3':'p1',role,name:'Compte fictif'};
 d.config.formOpen=false;d.publications=[];d.shifts=[];d.assignments=[];d.rotations=[];
 const expires=new Date(Date.now()+3600000).toISOString();
 w.localStorage.setItem('runner_session_v3',JSON.stringify({token:'test',expires}));
 w.localStorage.setItem('planning_v2_bundle',JSON.stringify({version:1,uiVersion:4,role,data:d}));
 w.Transport.session=()=>({expires});w.Transport.mutate=w.Transport.call=w.Transport.read=w.Transport.sync=async a=>{calls.push(a);return {}};
 for(const f of ['queue','screens-team','screens-shifts','admin-ux','terrain-state','handover','shift-people','screens-handover','runner-planning','runner-operational','runner-planning-ui'])w.eval(read('js/'+f+'.js'));
 w.eval(read('contact-photos.js'));w.eval(read('js/notifications.js')+'\nwindow.RunnerAlerts=RunnerAlerts;');w.eval(read('app.js'));
 await settle();return {w,q,calls,end:()=>dom.window.close()};
}
test('Invitation après identification, report, cloche disponible et pas de test bénévole',async()=>{
 const {q,w,calls,end}=await start('benevole');
 try{
  assert.ok(q('#runnerAlerts').open);q('.ra-later').click();w.RunnerAlerts.welcome('p1');
  assert.equal(q('#runnerAlerts').open,false);q('#alertBell').click();assert.ok(q('#runnerAlerts').open);
  assert.equal(q('[data-training]'),null);assert.deepEqual(calls,[]);
 }finally{end()}
});
test('Entraînement référent sans planning réel, sans accès admin, écriture ni envoi en attente',async()=>{
 const {q,w,calls,end}=await start('referent');
 try{
  q('.ra-later').click();
  const cached=()=>w.localStorage.getItem('planning_v2_bundle'),before=cached();
  q('#desktopNav [data-training]').click();q('#uxConfirm').click();
  assert.ok(q('#refTraining'));assert.ok(q('#alertBell').hidden);assert.equal(q('[data-view-role]'),null);
  assert.match(q('#pageContent').textContent,/18:00/);
  w.navigate('vehicles');q('[data-fleet=breakdown]').click();q('#fleetDescription').value='Exercice de panne';q('#uxConfirm').click();await settle();
  assert.ok(q('[data-fleet=repair]'));w.navigate('messages');assert.match(q('#pageContent').textContent,/Exercice de panne/);
  assert.equal(before,cached());assert.equal((await w.Queue.list()).length,0);assert.deepEqual(calls,[]);
  q('#quitTraining').click();q('#uxConfirm').click();await settle();
  assert.equal(q('#refTraining'),null);assert.equal(q('#alertBell').hidden,false);assert.equal(q('#userLabel').textContent,'Compte fictif');
  assert.equal(q('#runnerAlerts').open,false);w.navigate('messages');assert.doesNotMatch(q('#pageContent').textContent,/Exercice de panne/);
 }finally{end()}
});

