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
