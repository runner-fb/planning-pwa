/* node --test tests/notifications.test.cjs — aucun service réel ni fichier Google */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const day='2027-07-02',now=Date.parse(day+'T14:32:00+02:00');
const endpoint='https://fcm.googleapis.com/fcm/send/fiction-A';
function setup(){
 const properties={},cache={},triggers=[],sent=[],responses=[];
 const props={getProperty:k=>properties[k]||null,getProperties:()=>({...properties}),getKeys:()=>Object.keys(properties),
  setProperty(k,v){properties[k]=v;return this},deleteProperty:k=>delete properties[k]};
 const user={role:'benevole',id:'aa',personId:'aa',idSession:'fiction-session',expires:'2030-01-01'};
 const pub={id:'pu1',mode:'final',edition:2027,reviews:{aa:{publicationId:'pu1',sentAt:''}},
  snapshot:{shifts:[{id:'jan',date:day,start:'15:00',end:'19:00'}],assignments:[{personId:'aa',shiftId:'jan'}],rotations:[]}};
 const state={config:{year:2027},sessions:[user],people:[{id:'aa',role:'benevole'}],terrain:[],messages:[],publications:[pub],reads:[],deliveries:[]};
 const data={Operations:[{id:'settings:service',production:true}],Records:[]};
 const c={console:{log(){},warn(){}},Date:class extends Date{static now(){return now}},
   load_:()=>state,runnerAccessAllowed_:(s,p)=>!p.deleted&&p.active!==false,targeting_:(s,m,u)=>u.manager||m.targets?.all||m.targets?.people?.includes(u.id),
   BG:{active:v=>!v.deleted&&v.active!==false},
   Utilities:{getUuid:crypto.randomUUID,newBlob:s=>({getBytes:()=>Array.from(Buffer.from(s))}),Charset:{UTF_8:1},DigestAlgorithm:{SHA_256:1},
    base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url'),base64DecodeWebSafe:x=>Array.from(Buffer.from(x,'base64url')),
    computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest()},
   push55Project_:()=>'fixture',push55Database_:()=>'fake',ScriptApp:{getScriptId:()=>'fixture',getProjectTriggers:()=>triggers,
    newTrigger:n=>({timeBased(){return this},everyMinutes(n){assert.equal(n,5);return this},create:()=>triggers.push({getHandlerFunction:()=>n})})},
   PropertiesService:{getScriptProperties:()=>props},CacheService:{getScriptCache:()=>({get:k=>cache[k],put:(k,v)=>cache[k]=v})},
   SpreadsheetApp:{openById:()=>({getSheetByName:n=>({getDataRange:()=>({getValues:()=>[[],...data[n].map(r=>[r.id,'~'+JSON.stringify(r)])]})})})},
   UrlFetchApp:{fetchAll:batch=>batch.map(req=>{sent.push(req);const code=responses.shift()||201;return {getResponseCode:()=>code}})},
   LockService:{getScriptLock:()=>({waitLock(){},tryLock:()=>true,releaseLock(){}})}};
 vm.createContext(c);
 for(const f of ['backend/RunnerHandover.gs','backend/RunnerPush.gs'])vm.runInContext(read(f),c,{filename:f});
 const pair=crypto.createECDH('prime256v1');pair.generateKeys();
 const auth=crypto.randomBytes(16),subscription={endpoint,keys:{auth:auth.toString('base64url'),p256dh:pair.getPublicKey().toString('base64url')}};
 const manage=(command,opts={})=>c.runnerPush55_(state,user,{command,endpoint,subscription,...opts});
 const events=()=>{const u=c.push55User_(state,user);return c.push55Events_(state,u,c.push55Preferences_(u),now,c.push55Blocked_(state,now))};
 return {c,manage,events,pair,auth,sent,state,subscription,pub,data,properties,user,triggers,responses};
}
test('Installation idempotente et test sur le seul appareil de la session',()=>{
 const {c,manage,sent,triggers,properties}=setup();
 c.installerAlertesRunner();const key=properties.BG55_VAPID;
 c.installerAlertesRunner();assert.equal(properties.BG55_VAPID,key);assert.equal(triggers.length,1);assert.equal(sent.length,0);
 assert.throws(()=>manage('test'));assert.equal(manage('status').enabled,false);
 assert.equal(manage('enable').enabled,true);assert.equal(manage('status').enabled,true);manage('test');
 assert.equal(sent.length,1);assert.throws(()=>manage('test'),/minute/);
 manage('disable');c.runnerPushPulse55_();assert.equal(sent.length,1);assert.equal(manage('status').enabled,false);
});
test('Interopérabilité avec Node pour une notification reçue sur un abonnement fictif',()=>{
 const {c,manage,sent,pair,auth}=setup();
 c.installerAlertesRunner();const status=manage('enable');manage('test');
 const request=sent[0],hd=request.headers;
 assert.equal(hd['Content-Encoding'],'aes128gcm');assert.equal(request.followRedirects,false);assert.equal(request.url,endpoint);
 const [,header,body,sig,key]=hd.Authorization.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
 assert.equal(key,status.publicKey);const d=x=>Buffer.from(x,'base64url'),k=d(key);
 const pk=crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:k.subarray(1,33).toString('base64url'),y:k.subarray(33).toString('base64url')},format:'jwk'});
 assert.equal(JSON.parse(d(body)).aud,new URL(endpoint).origin);
 assert.ok(crypto.verify('sha256',Buffer.from(header+'.'+body),{key:pk,dsaEncoding:'ieee-p1363'},d(sig)));
 const b=Buffer.from(request.payload),salt=b.subarray(0,16),server=b.subarray(21,86);
 assert.equal(b.readUInt32BE(16),4096);assert.equal(b[20],65);
 const hk=(secret,salt,info,n)=>Buffer.from(crypto.hkdfSync('sha256',secret,salt,info,n));
 const ikm=hk(pair.computeSecret(server),auth,Buffer.concat([Buffer.from('WebPush: info\0'),pair.getPublicKey(),server]),32);
 const cipher=crypto.createDecipheriv('aes-128-gcm',hk(ikm,salt,'Content-Encoding: aes128gcm\0',16),hk(ikm,salt,'Content-Encoding: nonce\0',12));
 cipher.setAuthTag(b.subarray(-16));
 const payload=Buffer.concat([cipher.update(b.subarray(86,-16)),cipher.final()]);
 assert.equal(payload.at(-1),2);assert.equal(JSON.parse(payload.subarray(0,-1)).kind,'test');
});
test('Brouillon, heures de Paris, nuit, absence de doublons et personnes réellement affectées',()=>{
 const {c,events,pub,state,manage,sent}=setup();
 assert.equal(events().map(e=>e.kind).join(','),'planning,shifts');
 pub.mode='draft';assert.equal(events().length,1);pub.mode='final';
 pub.reviews.aa.sentAt='ok';pub.snapshot.assignments[0].personId='autre';assert.equal(events().length,0);
 pub.snapshot.assignments[0].personId='aa';const sh=pub.snapshot.shifts[0];
 sh.start='15:04';assert.equal(events().length,0);
 sh.start='01:00';sh.end='03:30';const t=Date.parse('2027-07-03T00:31:00+02:00');
 const u=c.push55User_(state,state.sessions[0]);
 assert.equal(c.push55Events_(state,u,{shifts:true},t,[])[0].hour,'01:00');
 assert.equal(c.push55Events_(state,u,{shifts:true},t+30*60000,[]).length,0);
 sh.start='15:00';sh.end='19:00';c.installerAlertesRunner();manage('enable');c.runnerPushPulse55_();c.runnerPushPulse55_();
 assert.equal(sent.length,1);assert.equal(sent[0].headers.TTL,'1680');
});
test('Messages importants ciblés, non lus, non résolus, en cours de validité',()=>{
 const {events,state}=setup();const m={id:'m',priority:'Important',targets:{people:['aa']}};
 state.messages=[m,{...m,id:'u',priority:'Urgent'},...[
  {id:'g',priority:'Info'},{id:'r',resolvedAt:'ok'},{id:'f',from:'2030-01-01'},{id:'l'},{id:'t',to:'2020-01-01'},{id:'me',targets:{people:['bb']}}
 ].map(v=>({...m,...v}))];
 state.reads=[{messageId:'l',personId:'aa'}];const messages=events().filter(e=>e.kind==='messages');
 assert.equal(messages.length,2);assert.ok(messages[1].urgent);
 state.people[0].role='referent';assert.equal(events().filter(e=>e.kind==='messages').length,2);
});
test('Blocages du parc réel, réservés aux responsables, disparition et nouveau blocage',()=>{
 const {c,user,state,manage,events,data,sent}=setup();
 const row={id:'controle',data:{vehicle:{plate:'AA111BB'}},edition:2027,state:'draft',lastActivityAt:new Date(now-600000).toISOString()};
 data.Records=[row,{...row,archived:true},{...row,deleted:true},{...row,edition:2026},{...row,signatures:{loueur:{image:'x'}}}];
 c.installerAlertesRunner();assert.equal(c.push55Blocked_(state,now).length,1);
 assert.equal(events().some(e=>e.kind==='vehicles'),false);
 assert.throws(()=>manage('enable',{prefs:{vehicles:true}}));
 state.people[0].role='referent';assert.ok(events().some(e=>e.kind==='vehicles'));
 Object.assign(user,{role:'admin',personId:null,id:'ADMIN'});
 const prefs=manage('enable').prefs;assert.ok(prefs.vehicles);assert.equal(prefs.shifts,undefined);
 data.Operations[0].production=false;c.runnerPushPulse55_();assert.equal(sent.length,0);
 data.Operations[0].production=true;c.runnerPushPulse55_();c.runnerPushPulse55_();assert.equal(sent.length,1);
 row.lastActivityAt=new Date(now).toISOString();assert.equal(events().length,0);
 row.lastActivityAt=new Date(now-800000).toISOString();c.runnerPushPulse55_();assert.equal(sent.length,2);
 assert.ok(!JSON.stringify(sent).includes('AA111BB'));
});
test('Choix par appareil, refus des autres destinations et purge des sessions ou abonnements périmés',()=>{
 const {c,user,manage,sent,subscription,responses}=setup();c.installerAlertesRunner();
 for(const url of ['https://invalide.example/message','http://fcm.googleapis.com/fcm/send/exemple','https://fcm.googleapis.com.invalid/fcm/send/x'])assert.throws(()=>manage('enable',{subscription:{...subscription,endpoint:url}}));
 manage('enable',{prefs:{planning:true,shifts:false}});responses.push(410);c.runnerPushPulse55_();
 assert.equal(sent.length,1);assert.ok(!manage('status').enabled);
 manage('enable');user.revoked=true;c.runnerPushPulse55_();user.revoked=false;
 assert.equal(sent.length,1);assert.ok(!manage('status').enabled);
});


test('Affichage discret, ouverture du bon écran et refus des liens fournis par un message',async()=>{
 const calls={},display=[],opened=[],messages=[];
 const self={registration:{scope:'https://demo.invalid/runner/',showNotification:async(...a)=>display.push(a)},
  clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)},
  addEventListener:(name,fn)=>calls[name]=fn};
 vm.runInNewContext(read('sw.js'),{self,URL});
 for(const [kind,dest] of Object.entries({planning:'validation',messages:'messages',shifts:'planning',vehicles:'blocages',test:'notifications'})){
   let done;
   const waitUntil=p=>done=p;
   calls.push({data:{json:()=>({kind,body:'NE_PAS_MONTRER',destination:'https://ailleurs.invalid'})},waitUntil});await done;
   const [title,options]=display.pop();assert.ok(title);assert.equal(options.data.destination,dest);
   const mainIcon=JSON.parse(read('manifest.json')).icons.find(i=>i.sizes==='192x192'&&i.purpose==='any').src;
   assert.equal(options.icon,mainIcon);
   assert.equal(options.badge,mainIcon.replace('icon-192.png','badge-navette-96.png'));
   assert.ok(!JSON.stringify(options).includes('NE_PAS_MONTRER'));
   calls.notificationclick({notification:{...options,close(){}},waitUntil});await done;
   assert.equal(opened.pop(),self.registration.scope+'#'+dest);
 }
 self.clients.matchAll=async()=>[{url:self.registration.scope,focus:async()=>{},postMessage:m=>messages.push(m)}];
 await new Promise(resolve=>calls.notificationclick({notification:{data:{destination:'planning'},close(){}},waitUntil:resolve}));
 assert.equal(messages.pop().destination,'planning');assert.equal(opened.length,0);
});
test('Les réglages et les messages de test restent propres au téléphone authentifié',()=>{
 const {c,manage,user,state,data,subscription,properties}=setup();
 c.installerAlertesRunner();manage('enable');
 const u={...user,idSession:'autre'};state.sessions.push(u);
 assert.throws(()=>c.runnerPush55_(state,u,{command:'test',endpoint}));
 c.runnerPush55_(state,u,{command:'disable'});assert.equal(manage('status').enabled,true);
 assert.equal(manage('status',{fleet:true}).blocked,undefined);
 assert.throws(()=>manage('enable',{subscription:{...subscription,keys:{...subscription.keys,auth:[subscription.keys.auth]}}}));
 properties.RUNNER_ENV='test';assert.throws(()=>manage('enable'));
});


test('Après déconnexion, uniquement les annonces générales autorisées, une fois par appareil',()=>{
 const {c,state,manage,sent,user,properties}=setup();
 c.installerAlertesRunner();
 const conf=manage('enable',{deviceAlerts:true});
 assert.ok(conf.binding);assert.equal(manage('status').binding,conf.binding);
 state.messages=['all','both','volunteers','referents','mine','resolved','private','draft','vehicle-alert-1'].map(id=>({
   id,priority:id==='both'?'Urgent':id==='draft'?'Info':'Important',
   targets:id==='mine'?{people:['aa']}:id==='both'?{volunteers:true,referents:true}:['volunteers','referents'].includes(id)?{[id]:true}:{all:true},
   audience:id==='private'?'referents':'',resolvedAt:id==='resolved'?'ok':''}));
 state.sessions=[];c.runnerPushPulse55_();c.runnerPushPulse55_();
 assert.equal(sent.length,2);
 const d=JSON.parse(properties[Object.keys(properties).find(k=>k.startsWith('BG55_PHONE_'))]);
 assert.equal(d.session,'');assert.deepEqual(Object.keys(d.seen).sort(),['all','both'].map(id=>c.push55Id_('2027/messages/'+id)).sort());
 state.sessions=[{...user,idSession:'new'}];Object.assign(user,state.sessions[0]);
 assert.notEqual(manage('enable',{deviceAlerts:true}).binding,conf.binding);
 assert.equal(manage('status').enabled,true);
 manage('disable');state.sessions=[];state.messages.push({id:'more',priority:'Important',targets:{all:true}});
 c.runnerPushPulse55_();assert.equal(sent.length,2);
});
test('Aucune annonce après retrait de l’accès, refus des messages ou changement d’édition',()=>{
 for(const mode of ['retiré','refus','édition','expiration']){
  const {c,manage,state,sent,user}=setup();c.installerAlertesRunner();
  manage('enable',{deviceAlerts:true,prefs:{planning:true,messages:mode!=='refus'}});
  state.messages.push({id:'tous',priority:'Urgent',targets:{all:true}});
  user.expires='2026-01-01';
  if(mode==='retiré')state.people[0].active=false;
  if(mode==='édition')state.config.year++;
  c.runnerPushPulse55_();assert.equal(sent.length,mode==='expiration'?1:0,mode);
 }
});
test('Le téléphone bloque un envoi personnel retardé, expiré ou destiné à une autre connexion',async()=>{
 const events={},shown=[];let record={general:true,binding:'one',expires:0};
 const self={registration:{scope:'https://demo.invalid/',showNotification:(title,opt)=>shown.push([title,opt])},addEventListener:(type,fn)=>events[type]=fn};
 const caches={open:async()=>({match:async()=>({json:async()=>record})})};
 vm.runInNewContext(read('sw.js'),{self,URL,caches});
 const notify=async(kind,general,binding='one')=>{let done;events.push({data:{json:()=>({kind,general,binding})},waitUntil:p=>done=p});await done;};
 for(const k of ['shifts','planning','vehicles','messages'])await notify(k,false);
 await notify('shifts',true);await notify('messages',true,'old');assert.equal(shown.length,0);
 await notify('messages',true);assert.equal(shown.length,1);assert.equal(shown[0][1].data.general,true);
 record.general=false;await notify('messages',true);assert.equal(shown.length,1);
 record.expires=Date.now()+3600000;await notify('shifts',false);assert.equal(shown.length,2);
 record=null;await notify('shifts',false);assert.equal(shown.length,2);
});
