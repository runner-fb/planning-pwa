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
