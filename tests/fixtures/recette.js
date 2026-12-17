/* Adaptateur de recette exclusivement local. Aucun destinataire ou service externe. */
const fixturePrefix='borgar-recette-v3/', peopleNames=['Sacha','Lou','Alex','Nora','Sam','Alix','Malo','Lise','Noé','Lila','Camille','Charlie'];
const selectedFixture=()=>localStorage.getItem(fixturePrefix+'scenario')||'parcours';
const fixtureKey=()=>fixturePrefix+selectedFixture();
const terrainClock=()=>Date.parse('2027-07-02T16:02:00Z');
const now_=()=>new Date().toISOString();
const BG={active:x=>x&&!x.deleted&&x.active!==false,overlap:(a,b)=>{const x=RunnerHandover.period(a),y=RunnerHandover.period(b);return Math.max(0,Math.min(x[1],y[1])-Math.max(x[0],y[0]));}};
const runnerEnabled_=p=>BG.active(p)&&!['Désisté','Inactif'].includes(p.status);
const runnerPushKey_=()=>'';
const Utilities={getUuid:()=>crypto.randomUUID()};
const role_=(u,roles)=>{if(!roles.includes(u.role))throw Error('Accès refusé');};
const touch_=(s,row)=>Object.assign(row,{version:s.version+1,updatedAt:now_()});
function upsert_(s,k,row){touch_(s,row);const i=s[k].findIndex(x=>x.id===row.id);if(i<0)s[k].push(row);else s[k][i]=row;return row;}
const hash_=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return String(h>>>0);}; // Révision du brouillon uniquement.
const invalidatePlanning_=s=>{s.config.validated=false};
const controlesPlanningV2_=s=>s.rotations.filter(r=>!s.people.some(p=>p.id===r.personId)).map(()=>({level:'red'}));
const statistiquesReponsesSheet_=s=>({receivedIds:s.forms.filter(f=>f.submittedAt).map(f=>f.personId)});
async function digest(s){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');}
const cols='people access shifts missions concerts forms simulations assignments rotations arbitrations terrain vehicles receptions incidents messages reads publications conflicts amendments deliveries'.split(' ');
async function initial(){
  const s=Object.fromEntries(cols.map(k=>[k,[]]));Object.assign(s,{version:1,sessions:[],ops:{},codes:{},requests:{},failed:[],mail:[],config:{year:2027,validated:true,formOpen:true,closeAt:'2027-07-30T21:59:00Z',appUrl:location.origin+location.pathname,vehiclesPlanned:3}});
  s.people=peopleNames.map((name,i)=>({id:'p'+i,firstName:name,lastName:'Test',email:(i===1?'lou':'test'+i)+'@example.invalid',role:i===0?'referent':'benevole',active:true,wednesday:true,status:'Actif'}));
  s.vehicles=['A','B','C'].map(letter=>({id:'v'+letter,letter,plate:'TEST '+letter,make:'Navette',gearbox:'Automatique',active:true}));
  for(const [date,day] of [['2027-07-02','vendredi'],['2027-07-03','samedi']])for(const [i,start,end,ids] of [[1,'12:00','18:00',[2,3,4,8]],[2,'18:00','23:00',[1,5,6,7,0]]]){
    const id=day+i;s.shifts.push({id,date,day,start,end,name:day+' '+start+'–'+end,active:true});
    ids.forEach((pid,j)=>{s.assignments.push({id:id+'a'+pid,personId:'p'+pid,shiftId:id});
      s.rotations.push({id:id+'r'+pid,shiftId:id,personId:'p'+pid,start,end,role:j<3?'Conducteur':pid===0?'Référent':'Chargeur',vehicleId:j<3?s.vehicles[j].id:''});});
  }
  s.concerts=[{id:'concert-test',artist:'Groupe de test',date:'2027-07-02',day:'vendredi',start:'20:00',end:'20:45',active:true}];
  s.codes.p0=await digest('REFERENT-TEST');s.codes.p1=await digest('BENEVOLE-TEST');
  if(selectedFixture()==='terrain'){RunnerPlanning.publish(s,{id:'p0'},{mode:'final',baseId:''},'initial',now_());s.forms.push({id:'f',personId:'p1',edition:2027,submittedAt:now_(),status:'Reçu'});}
  return s;
}
function view(s,u){
  const v=Object.fromEntries(cols.map(k=>[k,structuredClone(s[k])]));v.config={...s.config};v.user={id:u.id,role:u.role,name:u.name};v.forms=v.forms.filter(x=>u.role==='referent'||x.personId===u.id);
  if(u.role==='benevole'){v.deliveries=[];v.messages=v.messages.filter(x=>x.targets?.all||x.targets?.people?.includes(u.id));v.terrain=v.terrain.filter(x=>x.personId===u.id);v.reads=v.reads.filter(x=>x.personId===u.id);}
  return {...runnerMemberView_(s,u,v),version:s.version,full:true};
}
