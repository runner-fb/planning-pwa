const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');

function server(){
  const api=vm.createContext({
    role_(u,roles){assert.ok(roles.includes(u.role));},
    BG:{formIssues:()=>[]},
    now_:()=>new Date().toISOString(),
    statistiquesReponsesSheet_:()=>({receivedIds:[]})
  });
  const code=process.env.RUNNER_APPS_SCRIPT_CODE||path.join(root,'backend/Code.gs');
  for(const file of [code,path.join(root,'backend/RunnerWorkflow.gs')])vm.runInContext(fs.readFileSync(file,'utf8'),api);
  api.statistiquesReponsesSheet_=()=>({receivedIds:[]});
  api.upsert_=(s,key,row)=>{s[key]=s[key].filter(x=>x.id!==row.id).concat(row);return row;};
  return api;
}
test('Une réponse envoyée reste en lecture seule après une seconde demande et un nouveau démarrage',()=>{
  const api=server(),user={role:'benevole',id:'essai'};
  const s={config:{year:2027,formOpen:true,closeAt:'2099-01-01'},people:[user],forms:[]};
  const form={personId:user.id,note:'Premier mot',choices:[],partners:[],concerts:[]};
  api.mutate_(s,user,'formSubmit',form,'premier');
  assert.throws(()=>api.mutate_(s,user,'formSubmit',{...form,note:'Changement'},'second'),/déjà été transmis/);
  api.mutate_(s,user,'formStart',{},'rouvrir');
  assert.equal(s.forms.length,1);assert.equal(s.forms[0].note,'Premier mot');assert.equal(s.forms[0].status,'Reçu');
});
test('Une réponse historique protège uniquement son bénévole et son édition',()=>{
  const api=server(),s={config:{year:2027},forms:[]};
  api.statistiquesReponsesSheet_=()=>({receivedIds:['essai']});
  api.simulationDepuisReponsesSheet_=()=>({forms:[{personId:'essai',edition:2026,status:'Reçu',note:'Ancien'},{personId:'essai',edition:2027,status:'Reçu',note:'Actuel'}]});
  assert.equal(api.runnerOwnSubmittedForm_(s,'essai').note,'Actuel');
  assert.equal(api.runnerOwnSubmittedForm_(s,'autre'),null);
});
