/* node --test tests/brunchs.test.cjs — serveur local fictif, aucune requête. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const day='2027-07-02',yesterday='2027-07-01',admin={role:'admin',id:'org'},at='2027-06-30T10:00:00Z';
const slot={date:day,start:'10:00',end:'13:30',members:[]};
function fixture(){
  let seq=0;
  const s={config:{year:2027,validated:true,formOpen:false,closeAt:'2026-03-01T10:00:00Z'},version:1,
    people:['a','b','c','d','e','f','g','h'].map(id=>({id,role:id==='c'?'referent':'benevole',active:id!=='d',status:id==='f'?'Absent':'Actif'})),
    shifts:[{id:'one',date:yesterday,start:'18:00',end:'23:00'},{id:'two',date:day,start:'14:00',end:'18:00'}],
    assignments:['a','b'].flatMap(id=>['one','two'].map(shiftId=>({id:id+shiftId,personId:id,shiftId,role:'Chargeur'}))),
    forms:['a','b','c','d','e','f','g','h'].map(id=>({personId:id,status:id==='h'?'En cours':'Reçu',edition:id==='g'?2026:2027,choices:[{date:day,brunchAvailable:id!=='e'}]})),
    rotations:[],vehicles:[],terrain:[],messages:[],publications:[],deliveries:[]};
  const c={role_:(u,roles)=>{if(!roles.includes(u.role))throw Error('interdit')},Utilities:{getUuid:()=>String(++seq)},
    BG:{active:p=>!!p&&!p.deleted&&p.active!==false},runnerEnabled_:p=>!!p&&p.active!==false,
    now_:()=>at,hash_:t=>t,upsert_:(d,k,r)=>d[k].push(r),push55Id_:x=>x,runnerPushKey_:()=>'',runnerFormEdition_:()=>true,runnerOwnSubmittedForm_:()=>null};
  vm.runInNewContext(read('backend/RunnerHandover.gs')+'\n'+read('backend/RunnerDuties.gs')+'\n'+read('backend/RunnerPush.gs').match(/function push55Events_[\s\S]+?(?=function push55Send_)/)[0],c);
  const latest=()=>c.RunnerPlanning.latest(s),base=()=>c.runnerDraft_(s).revision;
  const act=(command,fields={},u=admin)=>c.runnerBrunch69_(s,u,{base:base(),baseId:latest()?.id||'',command,...fields},'p'+(++seq));
  function publish(mode='final'){c.runnerPublish_(s,admin,{mode,baseId:latest()?.id||'',draftRevision:base()},'p'+(++seq));return latest();}
  const save=p=>{act('save',{...slot,...p});return s.config.runnerBrunches.at(-1).id;};
  return {s,c,act,save,base,latest,publish};
}
test('Brunchs réservés à l’administration, créables à vide avant ou après clôture, sans rouvrir le planning',()=>{
  const {s,c,act,save,publish,base}=fixture(),initial=base();
  for(const role of ['referent','benevole'])assert.throws(()=>act('save',slot,{role}),/interdit/);
  const id=save();assert.ok(id.startsWith('br69-'));assert.notEqual(initial,base());
  assert.equal(s.config.validated,true);assert.equal(s.config.formOpen,false);
  assert.throws(()=>act('save',{...slot,id,base:initial}),/changé/);
  assert.throws(()=>act('publish',{id}),/abord/);
  const pub=publish('draft');assert.equal(pub.snapshot.shifts.length,2);
  assert.throws(()=>act('publish',{id}),/au moins un/);
  assert.throws(()=>act('publish',{id,baseId:''}),/changé/);
  assert.equal(s.publications.length,1);
  act('remove',{id});assert.equal(c.RunnerBrunch.list(s).length,0);
});
test('Volontariat de la bonne édition et du bon jour, horaires et cumuls contrôlés au serveur',()=>{
  const {c,s,save,act,publish}=fixture();publish();
  assert.equal(c.RunnerBrunch.volunteers(s,day).map(p=>p.id).join(','),'a,b');
  for(const bad of [{date:yesterday,members:['a']},{date:'2027-07-04'},{start:'20:00'},{end:'25:00'},{end:'10:00'},{members:['b','b']},{members:['a'],end:'14:01'},...['c','d','e','f','g','h','x'].map(id=>({members:[id]}))])
    assert.throws(()=>save(bad));
  const id=save({members:['a'],end:'14:00'});assert.throws(()=>save({members:['a']}),/déjà/);
  assert.throws(()=>save({members:['b'],end:'14:00'}),/existe/);
  s.forms[0].choices[0].brunchAvailable=false;assert.throws(()=>act('publish',{id}),/disponibles/);
  s.forms[0].choices[0].brunchAvailable=true;s.shifts[1].start='13:55';
  assert.throws(()=>act('publish',{id}),/déjà/);assert.equal(s.publications.length,1);
});
test('Une publication tardive ne diffuse aucun autre brouillon et ne rouvre que le jour des personnes concernées',()=>{
  const {s,c,publish,save,act,latest}=fixture(),old=publish();
  const P=c.RunnerPlanning;
  for(const id of ['a','b']){
    const review=old.reviews[id];
    for(const date of [day,yesterday])P.respond(s,{id},{publicationId:old.id,revision:review.revision,date,command:'ok'},at);
    P.respond(s,{id},{publicationId:old.id,revision:review.revision,command:'send'},at);
  }
  s.messages=[];s.deliveries=[];s.config.validated=false;s.assignments[0].role='Conducteur';
  const original=JSON.stringify(old);
  const id=save();save({id,members:['a']});save({start:'08:00',end:'09:45',members:['b']});
  assert.equal(s.messages.length,0);assert.equal(s.deliveries.length,0);
  assert.equal(act('publish',{id,members:['b']}).affectedCount,1);
  const pub=latest();assert.equal(pub.mode,'final');assert.equal(pub.affectedIds.join(','),'a');
  assert.equal(JSON.stringify(old),original);assert.equal(pub.snapshot.assignments[0].role,'Chargeur');assert.equal(s.config.validated,false);
  assert.equal(pub.snapshot.shifts.length,3);assert.equal(s.shifts.length,2);
  assert.equal(s.deliveries.map(j=>j.personId).join(','),'a');assert.equal(s.messages[0].targets.people.join(','),'a');
  assert.equal(pub.reviews.a.days[yesterday].locked,true);assert.equal(pub.reviews.a.days[day].after.length,2);
  assert.equal(pub.reviews.a.days[day].state,'pending');assert.equal(JSON.stringify(pub.reviews.b),JSON.stringify(old.reviews.b));
  assert.equal(c.RunnerDuties.ordinary(pub.snapshot).shifts.length,2);
  assert.equal(c.push55Events_(s,{id:'a'},{shifts:true},Date.parse(day+'T07:30:00Z'),[])[0].hour,'10:00');
  assert.throws(()=>act('publish',{id}),/modification/);
  assert.throws(()=>act('remove',{id}),/Annule/);
  save({id,members:['a','b']});act('publish',{id});assert.equal(latest().affectedIds.join(','),'b');
  save({id,start:'09:55',members:['a','b']});act('publish',{id});assert.equal([...latest().affectedIds].sort().join(','),'a,b');
  act('cancel',{id});assert.equal(latest().snapshot.shifts.length,2);
  assert.equal(s.config.runnerBrunches.length,1);assert.equal(s.config.formOpen,false);
});
test('Le définitif conserve le brunch publié au provisoire et ignore une modification non transmise',()=>{
  const {s,c,save,act,publish,latest}=fixture();
  const id=save({members:['b']});publish('draft');act('publish',{id});
  assert.equal(latest().mode,'draft');save({id,start:'09:00',members:['a']});
  const snap=publish('final').snapshot;
  assert.equal(snap.shifts.find(sh=>sh.id===id).start,'10:00');
  assert.equal(c.RunnerPlanning.roster(snap,id).join(','),'b');
  s.shifts[1].start='13:15';assert.throws(()=>publish('final'),/conflit/);
});
test('Le brouillon reste privé et le modèle du navigateur est identique au serveur',()=>{
  const {s,c,save,publish}=fixture();c.runnerPushKey_=()=>'';publish();save({members:['a']});
  const view=role=>c.runnerMemberView_(s,{id:'b',role},{config:{...s.config},forms:[],people:[],access:[]});
  assert.equal(view('benevole').config.runnerBrunches,undefined);
  assert.equal(view('referent').config.runnerBrunches,undefined);
  assert.equal(view('admin').config.runnerBrunches.length,1);
  assert.ok(read('js/runner-planning.js').includes(read('backend/RunnerDuties.gs').split('function runnerDuty58_')[0]));
});
