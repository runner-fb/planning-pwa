const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

function board() {
  const dom = new JSDOM('<main></main>',{runScripts:'outside-only'});
  const w = dom.window;
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  for (const file of ['handover.js','screens-handover.js']) {
    w.eval(fs.readFileSync(path.join(__dirname,'..','js',file),'utf8'));
  }
  const shifts = [{id:'s1',date:'2027-07-02',start:'12:00',end:'18:00'}, {id:'s2',date:'2027-07-02',start:'18:00',end:'23:00'}];
  const data = {vehicles:[{id:'a',letter:'A'}],people:[{id:'a1',firstName:'Alex'},{id:'a2',firstName:'Lou'}],shifts,terrain:[]};
  data.assignments = shifts.map((s,i)=>({shiftId:s.id,personId:data.people[i].id}));
  data.rotations = data.assignments.map((a,i)=>({...a,role:'Conducteur',vehicleId:'a',start:shifts[i].start,end:shifts[i].end}));
  const calls=[];
  const ctx={now:()=>Date.parse('2027-07-02T16:02:00Z'),esc:String,save:p=>calls.push(p),pause(){},resume(){},refresh(){},posts(){}};
  dom.fixture={w,data,ctx};
  w.ScreenHandover.mount(w.document.querySelector('main'),data,ctx);
  return {dom,doc:w.document,calls};
}

test('Une pression ouvre le véhicule et la suivante confirme sa relève', async()=>{
  const {dom,doc,calls}=board();
  try {
    doc.querySelector('[data-car]').click();
    assert.equal(doc.querySelector('dialog h2').textContent,'Véhicule A');
    assert.equal(calls.length,0);
    doc.querySelector('[data-command=confirm]').click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.length,1);
    assert.deepEqual([calls[0].vehicleId,calls[0].outgoingId,calls[0].incomingId],['a','a1','a2']);
    assert.equal(doc.querySelector('dialog'),null);
  } finally {dom.window.close();}
});
test('Fermer le panneau conserve la relève en attente',()=>{
  const {dom,doc,calls}=board();
  try {
    doc.querySelector('[data-car]').click();
    doc.querySelector('[data-command=close]').click();
    assert.equal(calls.length,0);
    assert.equal(doc.querySelector('progress').value,0);
  } finally {dom.window.close();}
});

test('Le départ laisse le véhicule à l’arrêt jusqu’à la prise de poste',async()=>{
  const {dom,doc,calls}=board();
  try{
    doc.querySelector('[data-car]').click();
    assert.equal(doc.querySelector('[name=outgoing]').value,'a1');
    assert.equal(doc.querySelector('[name=incoming]').value,'a2');
    assert.equal(doc.querySelector('[data-command=pick]'),null);
    doc.querySelector('[data-command=out]').click();
    doc.querySelector('[data-command=yes]').click();
    await new Promise(resolve=>setImmediate(resolve));
    const {w,data,ctx}=dom.fixture;
    for(const [index,p] of calls.entries()){
      Object.assign(p,{expected:w.RunnerHandover.expectations(data,p)});
      data.terrain.push(...w.RunnerHandover.prepare(data,{role:'referent',id:'r'},p,'test'+index));
    }
    w.ScreenHandover.mount(doc.querySelector('main'),data,ctx);
    assert.match(doc.querySelector('[data-car]').textContent,/Véhicule à l’arrêt → Lou/);
    assert.equal(doc.querySelector('progress').value,0);
    doc.querySelector('[data-car]').click();
    doc.querySelector('[data-command=confirm]').click();
    await new Promise(resolve=>setImmediate(resolve));
    const p=calls.at(-1);p.expected=w.RunnerHandover.expectations(data,p);
    data.terrain.push(...w.RunnerHandover.prepare(data,{role:'referent',id:'r'},p,'relève'));
    w.ScreenHandover.mount(doc.querySelector('main'),data,ctx);
    assert.equal(doc.querySelector('progress').value,1);
    assert.doesNotMatch(doc.querySelector('[data-car]').textContent,/arrêt/);
  }finally{dom.window.close();}
});

for(const incident of ['late','absent']){
  test('Le déroulant propose le chargeur dès le signalement '+incident,()=>{
    const {dom,doc}=board();
    try{
      const {data,w,ctx}=dom.fixture,H=w.RunnerHandover,s=data.shifts[1];
      data.people.push({id:'c',firstName:'Lise'});
      data.assignments.push({personId:'c',shiftId:s.id});
      data.rotations.push({personId:'c',shiftId:s.id,role:'Chargeur',start:s.start,end:s.end});
      const p={type:incident,shiftId:s.id,personId:'a2',at:new Date(ctx.now()).toISOString(),lateUntil:'2027-07-02T16:30:00Z',note:'Signalement'};
      p.expected=H.expectations(data,p);
      data.terrain.push(...H.prepare(data,{role:'referent'},p,'signal'));
      w.ScreenHandover.mount(doc.querySelector('main'),data,ctx);
      const car=doc.querySelector('[data-car]');
      assert.match(car.textContent,incident==='late'?/Entrant en retard · 18:30/:/Entrant absent/);
      assert.match(doc.querySelector('.rv-count').textContent,incident==='late'?/1 en retard/:/0 en retard/);
      car.click();
      const field=doc.querySelector('[name=incoming]');
      assert.equal(field.querySelector('[value=c]').textContent,'Lise · Chargeur');
      if(incident==='absent')assert.equal(doc.querySelector('[data-command=confirm]'),null);
      field.value='c';field.dispatchEvent(new w.Event('change'));
      assert.ok(doc.querySelector('[data-command=confirm]'));
    }finally{dom.window.close();}
  });
}
test('Sans chargeur, retard et arrêt restent visibles ensemble après le départ',()=>{
  const {dom,doc}=board();
  try{
    const {data,w,ctx}=dom.fixture,H=w.RunnerHandover;
    for(const p of [{type:'late',personId:'a2',shiftId:'s2',lateUntil:'2027-07-02T16:30Z',note:'Retard'},{type:'depart',personId:'a1',shiftId:'s1',vehicleId:'a',targetShiftId:'s2'}]){
      p.at=new Date(ctx.now()).toISOString();p.expected=H.expectations(data,p);
      data.terrain.push(...H.prepare(data,{role:'referent'},p,p.type));
    }
    w.ScreenHandover.mount(doc.querySelector('main'),data,ctx);
    const car=doc.querySelector('[data-car]');assert.match(car.textContent,/Véhicule à l’arrêt → Lou/);
    assert.match(car.textContent,/Entrant en retard · 18:30/);assert.equal(doc.querySelector('progress').value,0);
    car.click();assert.match(doc.querySelector('dialog').textContent,/Aucun chargeur disponible/);
    assert.match(doc.querySelector('[data-command=confirm]').textContent,/Confirmer son arrivée/);
  }finally{dom.window.close();}
});
