/* node --test tests/accueil-referent.test.cjs — navigateur hors ligne avec une équipe fictive */
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const settle=()=>new Promise(r=>setTimeout(r,45));
async function start(role,open=false){
 const dom=new JSDOM(read('index.html').replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://demo.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,q=s=>w.document.querySelector(s),calls=[];
 w.scrollTo=w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.confirm=()=>true;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.indexedDB=new IDBFactory();w.eval(read('tests/admin-ux-fixture.js'));
 Object.defineProperty(w.navigator,'onLine',{get:()=>false});
 const d=w.fixtureData;d.user={id:role==='referent'?'p3':'p1',role,name:'Compte fictif'};
 d.config.formOpen=open;d.publications=[];d.assignments=[];d.rotations=[];
 if(open){
  d.config.closeAt=new Date(Date.now()+86400000).toISOString();
  d.forms=[];d.responseStats={receivedIds:[],received:0};
  d.messages=[{id:'opening-test',openingKind:'form',title:'Le formulaire est ouvert',priority:'Important'}];
 }else d.shifts=[];
 const expires=new Date(Date.now()+3600000).toISOString();
 w.localStorage.setItem('runner_session_v3',JSON.stringify({token:'test',expires}));
 w.localStorage.setItem('planning_v2_bundle',JSON.stringify({version:1,uiVersion:4,role,data:d}));
 w.Transport.session=()=>({expires});w.Transport.mutate=w.Transport.call=w.Transport.read=w.Transport.sync=async a=>{calls.push(a);return {}};
 for(const f of ['queue','screens-team','screens-shifts','admin-ux','terrain-state','handover','shift-people','screens-handover','runner-planning','runner-operational','runner-planning-ui'])w.eval(read('js/'+f+'.js'));
 w.eval(read('contact-photos.js'));w.eval(read('js/notifications.js')+'\nwindow.RunnerAlerts=RunnerAlerts;');w.eval(read('app.js'));
 for(let n=0;n<40&&!q('#runnerAlerts')?.open;n++)await settle();
 return {w,q,calls,end:()=>dom.window.close()};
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


test('Formulaire ouvert, aucune disponibilité pour le référent, y compris pendant un exercice',async()=>{
 const {q,w,calls,end}=await start('referent',true);
 try{
  q('.ra-later').click();
  async function check(){
   assert.equal(q('[data-page="form"],[data-action-link="form"],#volunteerForm'),null);
   assert.doesNotMatch(q('#pageContent').textContent,/disponibilités|Le formulaire est ouvert/i);
   assert.ok(q('[data-page="myshifts"]'));assert.ok(q('[data-page="planning"]'));
   q('#navMore').click();
   assert.ok(q('#navDrawer [data-page="myshifts"]'));
   assert.equal(q('#navDrawer [data-page="form"]'),null);
   q('#closeNavDrawer').click();
   w.navigate('messages');assert.doesNotMatch(q('#pageContent').textContent,/Le formulaire est ouvert/);
   w.navigate('form');w.navigate('forms');
   assert.equal(q('#volunteerForm,#formSettings'),null);
   for(const action of ['formStart','formSubmit','adminFormSubmit'])
    await assert.rejects(w.Transport.mutate(action,{}),/réservées aux bénévoles/);
  }
  await check();
  q('#desktopNav [data-training]').click();q('#uxConfirm').click();await settle();
  assert.ok(q('#refTraining'));w.navigate('home');await check();
  assert.deepEqual(calls,[]);
 }finally{end()}
});
test('Le bénévole conserve le formulaire et le rappel quand les disponibilités sont ouvertes',async()=>{
 const {q,w,end}=await start('benevole',true);
 try{
  assert.ok(q('#runnerSurvey').open);q('[data-close]').click();assert.ok(q('[data-page="form"]'));assert.ok(q('#volunteerForm'));
  w.navigate('home');assert.ok(q('[data-action-link="form"]'));
  q('[data-action-link="form"]').click();assert.ok(q('#volunteerForm [name=first0]'));
 }finally{end()}
});

test('Test admin le 1er juin à midi, collecte vierge et isolée du festival, même hors ligne',async()=>{
 const {q,w,calls,end}=await start('admin',true);
 try{
  const open=()=>q('#testModeSwitch').click();
  const switchClock=id=>{q('#testClock').click();q(id).click();q('#uxConfirm').click();};
  const count=n=>assert.match(q('#pageContent').textContent,new RegExp(n+' / 23 réponses reçues'));
  q('.ra-later').click();open();q('#testClock').click();
  assert.equal(q('#demoDate').value,'2027-06-01T12:00');
  q('#uxConfirm').click();w.navigate('forms');count(0);
  assert.ok(q('[name=formOpen]').checked);assert.equal(q('.brunch-list'),null);
  w.navigate('planning');assert.match(q('#pageContent').textContent,/en cours de préparation/);
  const role=r=>q('[data-view-role="'+r+'"]').click();
  role('benevole');q('[data-action-link=form]').click();
  assert.equal(q('[name=first1]').value,'');assert.equal(q('[name=second1]').value,'');
  assert.equal(q('[name=brunchAvailable1]').checked,false);
  role('admin');w.navigate('forms');count(0);
  role('benevole');q('[data-action-link=form]').click();
  const next=()=>q('#runnerSurvey [data-next]').click();
  assert.equal(w.document.querySelectorAll('[name=favoriteConcert]').length,15);
  q('[value=music71-1-2]').click();next();
  assert.ok(q('[name=vehicle0]'));assert.ok(q('[name=vehicle6]'));next();
  for(let i=1;i<=5;i++){
    for(const [key,index] of [['first',i===2?4:1],['second',2]]){
      const field=q('[name='+key+i+']');field.selectedIndex=index;field.dispatchEvent(new w.Event('change',{bubbles:true}));
    }
    if(i===1)next();
  }
  assert.match(q('#volunteerForm').textContent,/Conflit avec Minuit Bleu/);
  assert.doesNotMatch(q('#volunteerForm').textContent,/en attente de réponses|Ton binôme a choisi/);
  q('[name=brunchAvailable2]').checked=true;next();next();
  q('#volunteerForm button[type=submit]').click();
  for(let i=0;i<20&&q('#volunteerForm');i++)await settle();
  role('admin');w.navigate('forms');count(1);assert.ok(q('.brunch-list'));
  q('#openFormReminder').click();assert.equal(w.document.querySelectorAll('[name=sendFormPerson]').length,22);
  q('#allFormRecipients').click();q('#uxConfirm').click();await settle();count(1);
  assert.match(q('#pageContent').textContent,/Relance simulée/);
  switchClock('#demoFestival');count(4);
  switchClock('#demoCollect');count(1);
  open();open();w.navigate('forms');count(0);assert.deepEqual(calls,[]);
 }finally{end()}
});
