const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom');
const {IDBFactory}=require(process.env.IDB_PATH||'fake-indexeddb');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,30));
async function session(role='benevole'){
 const dom=new JSDOM(read('index.html').replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.scrollTo=()=>{};w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=()=>{};w.indexedDB=new IDBFactory();
 w.eval(read('tests/admin-ux-fixture.js'));let online=false;Object.defineProperty(w.navigator,'onLine',{get:()=>online});
 const d=w.fixtureData;d.user={id:role==='referent'?'p3':'p1',name:'Test',role};d.publications=[{id:'pub',number:4,mode:'final'}];
 d.publications[0].reviews={p1:{publicationId:'pub',sentAt:'',days:{}}};
 d.messages=[{id:'publication-pub',publicationId:'pub',title:'Planning définitif',body:'Relis tes créneaux',active:true},{id:'m1',title:'Consigne',body:'Test',active:true}];
 // Même stockage et même édition publiée que dans la PWA hors ligne.
 w.localStorage.setItem('runner_session_v3',JSON.stringify({token:'test-local',expires:new Date(Date.now()+3600000).toISOString()}));
 w.eval(read('js/runner-planning.js'));
 d.publications[0].snapshot=w.RunnerPlanning.snapshot(d);
 w.localStorage.setItem('planning_v2_bundle',JSON.stringify({uiVersion:4,version:7,lastSyncAt:1000,role,data:d}));
 let calls=[],syncs=[];w.Transport.mutate=async(a,p,id)=>{calls.push({a,p,id});return {}};
 w.Transport.sync=async v=>{syncs.push(v);return {version:v+1,full:false,config:d.config}};
 w.eval(read('js/queue.js'));for(const f of ['js/screens-team.js','js/screens-shifts.js','js/admin-ux.js','js/terrain-state.js','js/handover.js','js/shift-people.js','js/screens-handover.js','js/runner-operational.js','js/runner-planning-ui.js','contact-photos.js','app.js'])w.eval(read(f));await tick();
 return {w,dom,calls,syncs,online:v=>online=v,q:s=>w.document.querySelector(s)};
}
(async()=>{
 let t=await session(),{w,q}=t;
 // Lire la notification ne vaut pas validation du planning.
 w.navigate('messages');q('[data-message-read="publication-pub"]').click();await tick();
 w.navigate('messages');assert.equal((await w.Queue.list())[0].payload.messageId,'publication-pub');
 assert(!q('[data-message-read="publication-pub"]'));assert.equal((await w.Queue.list()).length,1);assert.equal(t.calls.length,0);
 w.navigate('home');assert(q('[data-action-link="review"]'));assert.match(q('#mobileConnectionText').textContent,/Hors ligne.*envoi en attente/);
 w.navigate('messages');q('[data-message-read="m1"]').click();await tick();assert.equal((await w.Queue.list()).length,2);
 w.navigate('messages');assert.match(q('#pageContent').textContent,/envoi en attente/);
 w.navigate('syncstatus');await tick();assert.equal(q('#pendingActions').children.length,2);
 t.online(true);q('#syncChanges').click();q('#syncChanges').click();await tick();await tick();
 assert.equal(t.calls.length,2);assert.deepEqual(t.syncs,[7]);assert.equal((await w.Queue.list()).length,0);
 assert.equal(JSON.parse(w.localStorage.getItem('planning_v2_bundle')).version,8);
 assert.equal(JSON.parse(w.localStorage.getItem('planning_v2_bundle')).data.people.length,3,'delta retains unchanged data');
 // A broken network stops the queue after the first error and retains stable operation IDs.
 await w.Queue.enqueue({action:'incident',payload:{description:'A'},opId:'stable-a'});await w.Queue.enqueue({action:'incident',payload:{description:'B'},opId:'stable-b'});
 let attempts=[];w.Transport.mutate=async(a,p,id)=>{attempts.push(id);throw new w.TypeError('Failed to fetch')};
 await w.Queue.flush();assert.deepEqual(attempts,['stable-a']);assert.equal((await w.Queue.list()).length,2);
 w.Transport.mutate=async(a,p,id)=>{attempts.push(id);return {}};await w.Queue.flush();assert.deepEqual(attempts,['stable-a','stable-a','stable-b']);
 // Conflicts stay visible, are not silently retried or lost.
 await w.Queue.enqueue({action:'save',payload:{},opId:'conflict'});w.Transport.mutate=async()=>({conflict:'Version différente'});await w.Queue.flush();assert.equal((await w.Queue.list())[0].state,'conflict');
 // Isolation between accounts.
 const cache=JSON.parse(w.localStorage.getItem('planning_v2_bundle'));cache.data.user.id='other';w.localStorage.setItem('planning_v2_bundle',JSON.stringify(cache));assert.equal(await w.Queue.count(),0);
 t.dom.window.close();
 t=await session('referent');w=t.w;q=t.q;w.navigate('terrain');q('[data-command=posts]').click();
 q('#terrainShift').value='Je1';q('#terrainShift').dispatchEvent(new w.Event('change'));
 q('#shiftChangeNote').value='Changement de poste';q('#movePerson').value='p1';q('#movePost').value='Chargeur';q('#moveConfirm').click();await tick();
 assert.equal((await w.Queue.list())[0].payload.collection,'terrain');assert.equal(t.calls.length,0);assert.match(q('#terrainNotices').textContent,/Changement en attente d’envoi/);
 t.dom.window.close();console.log('PASS: durable terrain queue, offline acknowledgement, pending UI, FIFO, stable retry IDs, conflict retention, account isolation, single delta sync and local version.');
})().catch(e=>{console.error(e);process.exitCode=1;process.exit(1)});
