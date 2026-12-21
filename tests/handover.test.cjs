const test=require('node:test'),assert=require('node:assert/strict'),H=require('../js/handover.js');
function data(){return {people:[{id:'out'},{id:'in'},{id:'loader'},{id:'ref',role:'referent'}],shifts:[{id:'s1',date:'2027-07-01',start:'12:00',end:'18:00'},{id:'s2',date:'2027-07-01',start:'18:00',end:'00:00'}],assignments:[{personId:'out',shiftId:'s1'},{personId:'in',shiftId:'s2'},{personId:'loader',shiftId:'s2'}],rotations:[{personId:'out',shiftId:'s1',role:'Conducteur',start:'12:00',end:'18:00'},{personId:'in',shiftId:'s2',role:'Conducteur',start:'18:00',end:'00:00'},{personId:'loader',shiftId:'s2',role:'Chargeur',start:'18:00',end:'00:00'}],vehicles:[{id:'v',letter:'B',active:true}],terrain:[]};}
const user={id:'ref',role:'referent'},at='2027-07-01T16:00:00Z';
function command(d,extra={}){const p={type:'handover',outgoingId:'out',incomingId:'in',fromShiftId:'s1',shiftId:'s2',vehicleId:'v',at,...extra};p.expected=H.expectations(d,p);return p;}
test('Seuils T-30 et +15, minuit et retard validé',()=>{const d=data(),start=H.period(d.shifts[1])[0];assert.equal(H.boundary(d,start-31*60000).to.id,'s1');assert.equal(H.boundary(d,start-30*60000).to.id,'s2');assert.equal(H.colour({presence:'Attendu'},start,start+14*60000).kind,'orange');assert.equal(H.colour({presence:'Attendu'},start,start+15*60000).kind,'red');assert.equal(H.colour({presence:'En retard',lateUntil:'2027-07-01T17:00Z'},start,start+20*60000).kind,'orange');assert.equal(H.period(d.shifts[1])[1],Date.parse('2027-07-01T22:00Z'));});
test('Relève atomique : deux états, aucune mutation du planning',()=>{const d=data(),before=JSON.stringify(d);const rows=H.prepare(d,user,command(d),'op');assert.equal(rows.length,2);assert.equal(rows[0].presence,'Parti');assert.equal(rows[1].presence,'Présent');assert.equal(rows[1].vehicleId,'v');assert.equal(JSON.stringify(d),before);});
test('Un chargeur ne devient pas conducteur avant +15 ; référent temporaire autorisé',()=>{const d=data();assert.throws(()=>H.prepare(d,user,command(d,{incomingId:'loader',note:'Retard'}),'op'),/Avant \+15/);assert.equal(H.prepare(d,user,command(d,{incomingId:'ref',external:true,note:'Retard'}),'op')[1].temporary,true);assert.equal(H.prepare(d,user,command(d,{incomingId:'loader',at:'2027-07-01T16:15Z',note:'Retard'}),'op')[1].role,'Conducteur');});
test('Deux téléphones ne remplacent pas silencieusement la même relève',()=>{const d=data(),p=command(d);d.terrain.push(...H.prepare(d,user,p,'first'));assert.throws(()=>H.prepare(d,user,p,'second'),/Conflit de relève/);assert.throws(()=>H.prepare(d,user,command(d),'third'),/déjà été relevé/);});
test('Un départ libère le poste sans promouvoir de remplaçant',()=>{const d=data(),p={type:'depart',personId:'out',shiftId:'s1',at};p.expected=H.expectations(d,p);const rows=H.prepare(d,user,p,'depart');assert.equal(rows.length,1);assert.equal(rows[0].lastRole,'Conducteur');d.terrain.push(...rows);assert.equal(H.state(d,'out','s1',Date.parse(at)).presence,'Parti');assert.equal(H.state(d,'loader','s2',Date.parse(at)).role,'Chargeur');});
test('Droits, véhicule HS et conducteur uniquement sont contrôlés côté serveur',()=>{const d=data();assert.throws(()=>H.prepare(d,{role:'benevole'},command(d),'op'),/référents/);d.vehicles[0].active=false;assert.throws(()=>H.prepare(d,user,command(d),'op'),/hors service/);d.vehicles[0].active=true;d.rotations[0].role='Chargeur';d.people[1].driverOnly=true;assert.throws(()=>H.prepare(d,user,command(d),'op'),/Conducteur uniquement/);});
test('Une sélection enregistrée réserve les deux personnes pour le véhicule',()=>{
  const d=data();d.terrain.push({id:'plan',kind:'reliefPlan',shiftId:'s2',vehicleId:'autre',personId:'in',outgoingId:'out',at});
  assert.throws(()=>H.prepare(d,user,command(d),'double'),/autre véhicule/);
});
test('Un sortant présent et libre peut corriger le conducteur prévu',()=>{
  const d=data();
  d.assignments.push({personId:'ref',shiftId:'s1'});
  d.rotations[0].vehicleId='v';
  for(const [id,role,v] of [['out','Conducteur','v'],['ref','Référent','']]){
    d.terrain.push({id:'présence-'+id,action:'arrival',kind:'relief',personId:id,shiftId:'s1',role,vehicleId:v,presence:'Présent',at});
  }
  const p=command(d,{outgoingId:'ref',correctOutgoing:'out',note:'Conducteur réel confirmé'});
  d.terrain.push(...H.prepare(d,user,p,'corrige'));
  assert.equal(H.state(d,'ref','s1',Date.parse(at)).presence,'Parti');
  assert.equal(H.state(d,'out','s1',Date.parse(at)).presence,'Présent');
  assert.equal(H.state(d,'out','s1',Date.parse(at)).vehicleId,'');
  assert.equal(H.state(d,'in','s2',Date.parse(at)).vehicleId,'v');
});
