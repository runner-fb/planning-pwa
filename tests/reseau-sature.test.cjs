/* node --test tests/reseau-sature.test.cjs. Données fictives, aucune sortie réseau. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {IDBFactory}=require('fake-indexeddb');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

function device(t,db=new IDBFactory(),id='p1'){
  const {window:w}=new JSDOM('',{url:'https://test.invalid/',runScripts:'outside-only'});
  t.after(()=>w.close());
  w.indexedDB=db;
  w.BEAUREGARD_CONFIG={API_URL:'https://example.invalid/test'};
  w.localStorage.setItem('runner_session_v3',JSON.stringify({token:'fictif',expires:new Date(Date.now()+3600000).toISOString()}));
  w.localStorage.setItem('planning_v2_bundle',JSON.stringify({role:'benevole',data:{user:{id}}}));
  for(const file of ['js/transport.js','js/queue.js','js/terrain-state.js'])w.eval(read(file));
  w.fetch=()=>{throw Error('Requête imprévue')};
  return w;
}
const post={opId:'alerte-B',action:'incident',payload:{vehicleId:'B',type:'Panne'}};
const success=()=>({ok:true,json:async()=>({ok:true,data:{}})});

test('Téléphone en ligne et serveur muet, un essai borné puis reprise avec le même identifiant',async t=>{
  const w=device(t),calls=[];
  let expire;
  const timers=[];
  w.setTimeout=(fn,ms)=>{timers.push(ms);expire=fn;return timers.length;};
  w.clearTimeout=()=>{};
  w.fetch=async(_,options)=>{
    calls.push(JSON.parse(options.body));
    if(calls.length===1){
      expire();
      assert.equal(options.signal.aborted,true);
      throw new w.DOMException('Délai dépassé','AbortError');
    }
    return success();
  };
  await w.Queue.enqueue(post);
  await w.Queue.enqueue({action:'ack',opId:'relève',payload:{id:'t'}});
  const first=await w.Queue.flush();
  assert.ok(w.navigator.onLine);
  assert.equal(first.networkError,true);
  assert.equal(first.remaining,2);
  assert.equal(calls.length,1);
  assert.deepEqual(timers,[12000]);
  await w.Queue.flush();
  assert.deepEqual(calls.map(c=>c.opId),['alerte-B','alerte-B','relève']);
  assert.deepEqual(timers,[12000,24000,12000]);
  assert.equal(await w.Queue.count(),0);
});

test('Coupure pendant la lecture de la réponse, la file reste disponible',async t=>{
  const w=device(t);
  await w.Queue.enqueue(post);
  for(const error of [new w.TypeError('Failed to fetch'),new w.SyntaxError('Truncated JSON'),new w.DOMException('aborted','AbortError')]){
    w.fetch=async()=>({ok:true,json:async()=>{throw error;}});
    assert.equal((await w.Queue.flush()).networkError,true);
    const [row]=await w.Queue.list();
    assert.equal(row.state,'pending');
    assert.equal(row.id,post.opId);
  }
  w.fetch=async()=>({ok:false,status:503});
  assert.equal((await w.Queue.flush()).networkError,true);
  w.fetch=async()=>success();
  assert.equal((await w.Queue.flush()).sent,1);
});

test('Un reçu survit au redémarrage entre écriture et lecture, sans renvoi ni effacement des actions suivantes',async t=>{
  const db=new IDBFactory(),a=device(t,db);
  await a.Queue.enqueue(post);
  a.fetch=async()=>success();
  await a.Queue.flush({keepReceipts:true});
  const b=device(t,db);
  const [receipt]=await b.Queue.list();
  assert.equal(receipt.state,'received');
  let calls=0;
  b.fetch=async()=>{calls++;return success();};
  await b.Queue.flush({keepReceipts:true});
  assert.equal(calls,0);
  await b.Queue.enqueue({action:'read',opId:'lecture',payload:{messageId:'m'}});
  await b.Queue.forgetReceipts([receipt.id]);
  assert.deepEqual(Array.from(await b.Queue.list(),r=>r.id),['lecture']);
  await b.Queue.flush({keepReceipts:true});
  const pending=b.RunnerTerrain.pending(await b.Queue.list(),'p1');
  assert.equal(pending.reads.m,'received');
  assert.equal(calls,1);
});

test('La coupure et le changement de compte ne déclenchent ni rejet métier ni envoi pour un autre bénévole',async t=>{
  const db=new IDBFactory(),a=device(t,db),other=device(t,db,'p2');
  await a.Queue.enqueue(post);
  const ctrl=new a.AbortController();
  a.fetch=async(_,o)=>{
    ctrl.abort();
    assert.ok(o.signal.aborted);
    throw new a.DOMException('aborted','AbortError');
  };
  await a.Queue.flush({signal:ctrl.signal});
  assert.equal((await a.Queue.list())[0].state,'pending');
  assert.equal((await other.Queue.flush()).sent,0);
  assert.equal((await a.Queue.flush({authorId:'p2'})).sent,0);
  assert.equal(await a.Queue.count(),1);
});

test('Deux onglets se partagent la file sans renvoyer le même signalement',async t=>{
  const db=new IDBFactory(),a=device(t,db),b=device(t,db);
  let jobs=Promise.resolve(),sent=0;
  const locks={request:(key,fn)=>jobs=jobs.then(fn)};
  for(const w of [a,b]){
    Object.defineProperty(w.navigator,'locks',{value:locks});
    w.fetch=async()=>{sent++;return success();};
  }
  await a.Queue.enqueue(post);
  await Promise.all([a.Queue.flush({keepReceipts:true}),b.Queue.flush({keepReceipts:true})]);
  assert.equal(sent,1);
});

test('Un refus de droits demeure bloqué sans répétition automatique',async t=>{
  const w=device(t);
  await w.Queue.enqueue(post);
  let calls=0;
  w.fetch=async()=>{calls++;return {ok:true,json:async()=>({ok:false,error:'Accès refusé'})};};
  await w.Queue.flush();
  await w.Queue.flush();
  assert.equal(calls,1);
  assert.equal((await w.Queue.list())[0].state,'blocked');
});
