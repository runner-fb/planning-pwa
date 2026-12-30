const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm');
const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../backend/RunnerForms.gs'),'utf8');
const now=Date.parse('2027-04-15T17:00:00Z');
const server=vm.createContext({Date:class extends Date{static now(){return now}},BG:{active:x=>x.active!==false&&!x.deleted}});
vm.runInContext(code,server);
const s={config:{closeAt:new Date(now+10000).toISOString(),formOpen:true},shifts:[
 {id:'a',date:'2027-07-01'},{id:'b',date:'2027-07-01'},{id:'c',date:'2027-07-01',brunch:true},
 {id:'j2',date:'2027-07-02'},{id:'h',date:'2027-07-02',active:false},{id:'m',day:'mercredi',date:'2027-06-30'}
]};
const two={date:'2027-07-01',first:'a',second:'b',brunchAvailable:true};
const one={date:'2027-07-02',first:'j2',work:true,confirmWork:true};
const save=(rows,config=s.config,admin=false)=>server.runnerChoices68_({...s,config},{},rows,admin);
test('Deux choix distincts par jour, sauf impératif confirmé. Le brunch est indépendant.',()=>{
 const result=save([one,two]);
 assert.equal(result[0].brunchAvailable,true);assert.equal(result[1].brunchAvailable,false);
 assert.equal(result[1].second,'');
 assert.equal(save([two,{...one,brunchAvailable:true}])[1].brunchAvailable,true);
 assert.equal(save([{...two,brunchAvailable:'non'},one])[0].brunchAvailable,false);
 for(const second of ['','a','c','j2','h'])assert.throws(()=>save([{...two,second},one]));
 assert.throws(()=>save([two,{...one,confirmWork:false}]));
 assert.throws(()=>save([two,two]));assert.throws(()=>save([one]));
 assert.throws(()=>save([{...two,work:true,confirmWork:true},one]));
 assert.throws(()=>save([{...two,first:'c'},one]));
});
test('Clôture stricte, même pour une page déjà ouverte et une correction administrative',()=>{
 for(const admin of [false,true])for(const offset of [0,-1,-1800001])
   assert.throws(()=>save([two,one],{...s.config,closeAt:new Date(now+offset).toISOString()},admin),/fermé/);
 assert.throws(()=>save([two,one],{...s.config,formOpen:false}),/fermé/);
 assert.throws(()=>save([two,one],{...s.config,closeAt:''}),/fermé/);
});

test('Réception et restitution facultatives, mercredi conditionnel, jeudi à dimanche obligatoires',()=>{
 const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
 const ui=vm.createContext({activeRows:d=>d.shifts,friendlyDay:d=>d});
 vm.runInContext(app.slice(app.indexOf('function vehicleDay71'),app.indexOf('function fillQuestions')),ui);
 const days=['2027-06-29','2027-06-30','2027-07-01','2027-07-02','2027-07-03','2027-07-04','2027-07-05'];
 const d={config:s.config,shifts:days.flatMap((date,i)=>(i===0||i===6?['a']:['a','b']).map(k=>({date,id:i+k})))};
 const rows=days.map((date,i)=>({date,first:i+'a',second:i===0||i===6?'':i+'b'}));
 for(const wednesday of [true,false]){
   const p={wednesday};
   for(const check of [r=>server.runnerChoices68_(d,p,r),r=>ui.checkChoices(d,p,r)]){
     const required=rows.slice(wednesday?1:2,6);
     for(const opt of [[],[rows[0]],[rows[6]],[rows[0],rows[6]]])check(required.concat(opt));
     for(const row of required)assert.throws(()=>check(required.filter(x=>x!==row)));
     if(!wednesday)assert.throws(()=>check(rows));
   }
 }
});
test('Retrait du mercredi limité à la bonne personne',()=>{
 server.runnerFormEdition_=(f,s,id)=>f.personId===id;
 server.touch_=(s,f)=>f;
 const d={shifts:s.shifts,forms:['x','y'].map(personId=>({personId,choices:[two,{date:'2027-06-30'}]}))};
 server.clearWednesday71_(d,'x');
 assert.equal(d.forms[0].choices.length,1);assert.equal(d.forms[1].choices.length,2);
});

test('Groupe indivisible : attente, choix commun et conflit sans détail nominatif',()=>{
 server.runnerPartnerEligible_=()=>true;
 server.runnerFormEdition_=(f,s,id)=>f.personId===id;
 const d={shifts:s.shifts,people:['x','y'].map(id=>({id,mandatoryGroupId:'g',wednesday:true})),forms:[]};
 assert.equal(server.runnerGroup71_(d,'x').a,'pending');
 d.forms.push({personId:'y',status:'Reçu',choices:[two]});
 const result=server.runnerGroup71_(d,'x');
 assert.equal(result.a,'ok');assert.equal(result.j2,'ok');
 d.forms[0].choices=[{...two,second:''}];
 assert.equal(server.runnerGroup71_(d,'x').b,'conflict');
 assert.equal(server.runnerGroup71_(d,'x').m,'ok');
});
test('Fermeture de nuit, souplesse par date et exemption C3',()=>{
 const date='2027-07-01';
 const d={config:s.config,shifts:['14:00','19:00','00:30'].map((start,i)=>({id:String(i),date,start}))};
 const check=(first,second,forbidC3=false)=>server.runnerChoices68_(d,{forbidC3},[{date,first,second}],false);
 assert.throws(()=>check('0','1'),/dernier/);
 assert.equal(check('ANY','')[0].first,'ANY');
 assert.equal(check('0','2')[0].second,'2');
 assert.throws(()=>check('ANY','0'));
 assert.throws(()=>check('2','1',true));
 assert.equal(check('0','1',true)[0].first,'0');
 assert.equal(check('ANY','',true)[0].first,'ANY');
});
test('Le mercredi ne compte jamais dans le minimum, même sans préférence',()=>{
 const wed='2027-06-30',thu='2027-07-01';
 const d={config:s.config,shifts:[wed,thu].flatMap(date=>['14:00','19:00','00:30'].map((start,i)=>({id:date+i,date,start})))};
 const ui=vm.createContext({activeRows:d=>d.shifts,friendlyDay:d=>d});
 const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
 vm.runInContext(app.slice(app.indexOf('function vehicleDay71'),app.indexOf('function fillQuestions')),ui);
 const p={wednesday:true};
 for(const save of [r=>server.runnerChoices68_(d,p,r),r=>ui.checkChoices(d,p,r)]){
   for(const w of [{date:wed,first:wed+2,second:wed+1},{date:wed,first:'ANY'}]){
     assert.throws(()=>save([w,{date:thu,first:thu+0,second:thu+1}]),/jeudi au dimanche/);
     save([w,{date:thu,first:'ANY'}]);
     save([w,{date:thu,first:thu+0,second:thu+2}]);
   }
 }
});
