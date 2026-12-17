const pathFromRoot = p => require('node:path').resolve(__dirname, '..', p);
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
async function scenario(){
 const api=vm.createContext({Date,Intl,crypto:require('node:crypto').webcrypto,TextEncoder,location:{origin:'https://test.invalid',pathname:'/'},localStorage:{getItem:()=> 'terrain'},structuredClone});
 for(const source of ['js/handover.js','js/runner-planning.js','js/runner-operational.js','backend/RunnerWorkflow.gs','backend/RunnerTerrainPublication.gs','backend/RunnerHandover.gs'])vm.runInContext(fs.readFileSync(pathFromRoot(source),'utf8'),api);
 vm.runInContext(fs.readFileSync(pathFromRoot('tests/fixtures/recette.js'),'utf8'),api);
 const s=await api.initial(),user={id:'p0',role:'referent'},at='2027-07-02T16:02:00Z';let op=0;
 function run(data){const sh={fromShiftId:'vendredi1',shiftId:'vendredi2',outgoingId:'p2',incomingId:'p1',vehicleId:'vA',at,...data};const snap=api.RunnerPlanning.latest(s).snapshot;sh.expected=api.RunnerHandover.expectations({...s,assignments:snap.assignments,rotations:snap.rotations},sh);const id='op'+(++op);const out=api.runnerRelief_(s,user,sh,id);return {id,out};}
 return {api,s,user,run};
}
test('Relève prévue puis annulation : aucune publication ni notification',async()=>{const {run,s}=await scenario();const {id}=run({type:'handover'});assert.equal(s.publications.length,1);run({type:'undo',undoGroup:id});assert.equal(s.publications.length,1);assert.equal(s.deliveries.length,0);});
test('Remplacement : seules les deux personnes modifiées reçoivent une demande, une seule fois',async()=>{const {api,run,s}=await scenario();const {id}=run({type:'planReplacement',incomingId:'p0',note:'Remplacement fictif'});const p=s.publications.at(-1);assert.deepEqual(Array.from(p.affectedIds).sort(),['p0','p1']);assert.equal(s.deliveries.length,2);assert.equal(api.RunnerHandover.state(s,'p0','vendredi2',Date.parse('2027-07-02T16:02Z')).presence,'Attendu');run({type:'handover',incomingId:'p0'});assert.equal(s.publications.length,2);assert.equal(s.deliveries.length,2);});
test('Retard et absence visibles, double affectation et véhicule HS refusés',async()=>{const {api,run,s}=await scenario();run({type:'late',personId:'p1',lateUntil:'2027-07-02T16:20:00Z',note:'Test'});assert.equal(api.RunnerHandover.state(s,'p1','vendredi2',Date.now()).presence,'En retard');run({type:'absent',personId:'p1'});assert.throws(()=>run({type:'handover'}),/absent/);assert.throws(()=>run({type:'handover',incomingId:'p5'}),/autre véhicule/);s.vehicles[0].active=false;assert.throws(()=>run({type:'handover',incomingId:'p0',note:'test'}),/hors service/);});
test('Correction individuelle : les journées déjà validées restent acquises, remplacement annulé tracé',async()=>{const {api,s,run}=await scenario();const p=s.publications[0],member={id:'p1'};for(const date of Object.keys(p.reviews.p1.days))api.RunnerPlanning.respond(s,member,{publicationId:p.id,revision:p.reviews.p1.revision,date,command:'ok'},p.at);api.RunnerPlanning.respond(s,member,{publicationId:p.id,revision:p.reviews.p1.revision,command:'send'},p.at);const {id}=run({type:'handover',incomingId:'p0',note:'Urgence test'});const review=s.publications.at(-1).reviews.p1;assert.equal(review.days['2027-07-03'].locked,true);assert.equal(review.days['2027-07-02'].state,'pending');assert.ok(review.days['2027-07-02'].before.length);run({type:'undo',undoGroup:id});assert.equal(s.publications.length,3);assert.equal(s.publications.at(-1).snapshot.rotations.filter(r=>r.personId==='p1'&&r.shiftId==='vendredi2').length,1);});
test('Les dates du formulaire historique reconnaissent l’édition en français et au format ISO',async()=>{const {api}=await scenario();assert.equal(api.runnerFormDate_('2/7/2027'),'2027-07-02');assert.equal(api.runnerFormDate_('2027-07-02'),'2027-07-02');});
test('La vue bénévole masque les coordonnées des collègues et les journaux de gestion',async()=>{const {api,s}=await scenario();const me={id:'p1',role:'benevole'};const v=api.view(s,me);assert.equal(v.people.find(x=>x.id==='p0').email,undefined);assert.equal(v.people.find(x=>x.id==='p1').email,'lou@example.invalid');assert.equal(v.config.runnerHistory,undefined);assert.deepEqual(Object.keys(v.publications[0].reviews),['p1']);});

for(const type of ['absent','late']){
  test('Un chargeur couvre un conducteur '+type+' avant +15, avec réservation puis prise de poste',async()=>{
    const {run,s,api}=await scenario();
    run({type,personId:'p1',lateUntil:'2027-07-02T16:30Z',note:'Signalé'});
    run({type:'planReplacement',incomingId:'p7',note:'Couverture chargeur'});
    assert.equal(api.RunnerHandover.state(s,'p7','vendredi2',Date.parse('2027-07-02T16:02Z')).presence,'Attendu');
    assert.throws(()=>run({type:'handover',incomingId:'p7',outgoingId:'p3',vehicleId:'vB',note:'Autre véhicule'}),/autre véhicule/);
    const {out}=run({type:'handover',incomingId:'p7'});
    const entrant=out.rows.find(r=>r.personId==='p7');
    assert.equal(entrant.presence,'Présent');assert.equal(entrant.temporary,true);
    assert.equal(s.publications.length,2);
  });
}
test('À son arrivée le conducteur reprend le véhicule et le chargeur retrouve son poste',async()=>{
  const {run,s}=await scenario();
  run({type:'late',personId:'p1',lateUntil:'2027-07-02T16:30Z',note:'Trajet'});
  run({type:'handover',incomingId:'p7',note:'Couverture'});
  const {out}=run({type:'handover',fromShiftId:'vendredi2',outgoingId:'p7',incomingId:'p1',note:'Arrivée confirmée'});
  assert.equal(out.rows.find(r=>r.personId==='p1').temporary,false);
  const rotations=s.publications.at(-1).snapshot.rotations.filter(r=>r.shiftId==='vendredi2');
  assert.equal(rotations.find(r=>r.personId==='p7').role,'Chargeur');
  assert.equal(rotations.find(r=>r.personId==='p1').vehicleId,'vA');
});
