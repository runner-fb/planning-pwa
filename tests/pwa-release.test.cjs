/* node --test tests/pwa-release.test.cjs — aucun réseau, aucune donnée bénévole */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const read = file=>fs.readFileSync(path.join(root,file),'utf8');
const index = read('index.html');
const activeBuild = index.match(/src="\.\/app\.js\?v=([^"]+)"/)[1];
const scope = 'https://festival.example.invalid/planning-pwa/';

function worker(html=index, fail=false) {
  const events={}, log=[], removed=[];
  const files=new Set();
  const cache={
    async addAll(requests) {
      if(fail) throw Error('Coupure fictive');
      for(const r of requests) {
        assert.equal(r.cache,'reload');
        assert.ok(r.url.startsWith(scope));
        files.add(r.url.slice(scope.length));
      }
    },
    async put(key){files.add(new URL(key,scope).href.slice(scope.length));},
  };
  const self = {
    registration:{scope},location:new URL('sw.js',scope),
    addEventListener:(name,cb)=>events[name]=cb,
    clients:{claim:async()=>log.push('claim')},
    skipWaiting:async()=>log.push('ready')
  };
  const caches={
    open:async()=>cache,
    keys:async()=>['beauregard-v2-shell-31-connexion','runner-contact-photos-v1','beauregard-vehicules'],
    delete:async k=>removed.push(k)
  };
  class LocalRequest extends Request {constructor(url,opts){super(new URL(url,scope),opts);}}
  const fetch=async (url,options)=>{
    assert.equal(url,'./index.html');
    assert.equal(options.cache,'reload');
    return new Response(html);
  };
  vm.runInNewContext(read('sw.js'),{self,caches,URL,Request:LocalRequest,fetch});
  function run(name) {
    let promise;
    events[name]({waitUntil:value=>promise=value});
    return promise;
  }
  return {run,events,files,log,removed};
}

test('La PWA annonce la version de la page et prépare ses dépendances',async()=>{
  const w=worker();
  await w.run('install');
  assert.deepEqual(w.log,['ready']);
  let build;
  w.events.message({data:{type:'RUNNER_BUILD'},ports:[{postMessage:b=>{build=b;}}]});
  assert.equal(build,activeBuild);
  for(const [,file] of index.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) {
    assert.ok(w.files.has(file),'Fichier absent du cache '+file);
  }
  for(const name of w.files)assert.ok(fs.existsSync(path.join(root,name.split('?')[0])),name);
});

test('Le lot reste inactif si le HTML diverge ou si le réseau est coupé',async()=>{
  for(const w of [worker(index.replaceAll(activeBuild,'ancienne')),worker(index,true)]) {
    await assert.rejects(w.run('install'),/incomplète|Coupure/);
    assert.deepEqual(w.log,[]);
    assert.deepEqual(w.removed,[]);
  }
});

test('Seuls les anciens fichiers de l’interface sont retirés',async()=>{
  const w=worker();
  await w.run('activate');
  assert.deepEqual(w.removed,['beauregard-v2-shell-31-connexion']);
  assert.deepEqual(w.log,['claim']);
});

test('Les appels de données sont exclus du cache',()=>{
  const w=worker();
  for(const method of ['GET','POST'])for(const url of [scope+'api','https://api.example.invalid/exec']){
    w.events.fetch({request:{url,method,destination:''},respondWith:()=>assert.fail('Appel intercepté')});
  }
});
