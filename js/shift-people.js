/* Le tableau et la vue du parc relisent les mêmes présences et le même journal. */
(function(root){
  'use strict';
  const H=root.RunnerHandover;
  const vehicle=x=>x?.v.letter||x?.v.plate||x?.v.id||'';
  const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-’']/g,' ').trim();
  const keyName=p=>[p?.firstName,p?.lastName].filter(Boolean).join(' ');
  function build(d,pair,now,cars=H.vehicleReliefs(d,pair,now),parked=H.suspendedDrivers(d,pair,cars)){
    const {from,to}=pair,rows=[],byId=new Map(d.people.map(p=>[p.id,p]));
    const begin=H.period(to)[0],events=H.effective(d.terrain);
    const scheduled=new Set(H.members(d,to.id)),inbound=new Set(scheduled),outbound=new Set(from?H.members(d,from.id):[]);
    for(const x of cars)if(x.inc)inbound.add(x.inc);
    function make(id,incoming){
      const sh=incoming?to:from,st=H.state(d,id,sh.id,incoming?begin:begin-1);
      const car=cars.find(c=>incoming?c.inc===id:c.out===id&&c.source?.id===from?.id);
      const prior=incoming&&!car&&cars.find(c=>(c.done?.coverFor||c.plannedChange?.coverFor)===id&&c.done?.suggestion?.personId!==id);
      const history=events.findLast(t=>t.personId===id&&t.shiftId===sh.id&&t.kind==='relief'&&
        ['handover','startDuty','changePost'].includes(t.action)&&t.presence==='Présent'&&!t.replacedBy);
      const link=parked.get(id),suspended=link?.shiftId===sh.id;
      const info=H.incidentInfo(d,sh,id,now),present=st.presence==='Présent';
      const absent=['absent','unavailable'].includes(info?.type),departed=st.presence==='Parti';
      const ready=present&&!absent&&!departed;
      const driving=ready&&!st.checkIn&&st.role==='Conducteur'&&!st.replacedBy;
      const live=driving&&!suspended?cars.find(x=>x.v.id===st.vehicleId&&!x.blocked&&
        (incoming?x.done?.personId===id:!x.done&&!x.stopped)):null;
      const active=!!live||(ready&&!['Disponible','Conducteur'].includes(st.role)&&!!history&&!st.replacedBy);
      const late=info?.type==='late'||(incoming&&!ready&&!departed&&!absent&&H.colour(st,begin,now).kind==='red');
      const p=byId.get(id);
      const group=departed?'left':absent?'absent':suspended?'parked':incoming?(ready?'arrived':'expected'):
        !ready?'unknown':live||st.role==='Chargeur'?'out':'rest';
      const current=suspended?link.car:live||car;
      const ref=vehicle(current);
      const post=st.role==='Disponible'?'Sans véhicule':live?'Véhicule '+ref:suspended?'Sans véhicule · '+ref+' à l’arrêt':
        departed?st.vehicleId?'Dernier véhicule · '+vehicle(cars.find(c=>c.v.id===st.vehicleId)):st.role:
        car&&incoming&&!active?(car.blocked?ref+' à l’arrêt':ref+' prévu'):
        st.role==='Conducteur'?(prior?'Relève couverte':'Sans véhicule'):st.role;
      const status=departed?'Parti':absent?info.label:suspended?'Sans véhicule':active?'En poste':ready?'Sur place':
        late?(info?.label||'Arrivée non confirmée'):incoming?'Attendu':'Présence à confirmer';
      return {id,sh,st,info,group,incoming,active,ready,late,live,car:current,prior,history,post,status,
        name:keyName(p)||id,first:p?.firstName||keyName(p)||id,auto:p?.gearbox==='Automatique',
        pending:!!(st.pending||current?.pending),member:scheduled.has(id)};
    }
    for(const id of new Set([...outbound,...inbound])){
      const a=outbound.has(id)&&make(id,false),b=inbound.has(id)&&make(id,true);
      // Pour un double créneau, conserver le poste réel tant qu’il n’est pas quitté.
      const r=a&&a.ready&&(!b||!b.active)?a:b||a;
      if(a&&b)r.also=a===r?b:a;
      rows.push(r);
    }
    for(const p of d.people)if(!inbound.has(p.id)&&!outbound.has(p.id)&&p.active!==false&&!p.deleted&&!['Inactif','Désisté'].includes(p.status)){
      rows.push({id:p.id,name:keyName(p),first:p.firstName,group:'off',status:'Hors créneau',post:'Aucune affectation sur cette relève'});
    }
    const index=new Map(rows.map(r=>[r.id,r]));
    for(const r of rows){
      const x=r.car;
      const next=!r.incoming&&x?.inc&&index.get(x.inc);
      if(next){
        r.next=next.id;
        r.help=next.first+(next.ready?' sur place':next.late?' en retard':next.group==='absent'?' · '+next.status.toLowerCase():' à venir');
        r.priority=next.group==='absent'||next.late?0:next.ready?1:2;
      }else r.priority=r.late?0:r.active?3:2;
      if(r.group==='out'&&!next)r.help=r.live?'À pourvoir':'Chargement';
    }
    return rows.sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name,'fr'));
  }
  function select(rows,query,filter){
    const q=normalize(query).replace(/^(vehicule|voiture)\s+/,'');
    if(q){
      const byVehicle=rows.some(r=>normalize(vehicle(r.car))===q);
      return rows.filter(r=>byVehicle?normalize(vehicle(r.car))===q:
        q.split(/\s+/).every(w=>normalize(r.name).includes(w))||normalize(r.car?.v.plate)===q).sort((a,b)=>Number(!!b.live)-Number(!!a.live));
    }
    return rows.filter(r=>r.group!=='off'&&(!filter||r.group===filter||
      filter==='arrived'&&r.incoming&&r.group==='parked'));
  }
  function markup(time,e,mode){
    const people=mode!=='vehicles';
    const icon=(path)=>'<svg aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.85" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
    return '<div class="rp-head"><h2>Relève <span>'+e(time)+'</span></h2><div class="rp-toggle" role="group" aria-label="Afficher les relèves par">'+
      '<button data-mode="people" type="button" aria-pressed="'+people+'">'+icon('<circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a7 6 0 0 1 14 0v2m0-16a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6"/>')+'Personnes</button>'+
      '<button data-mode="vehicles" type="button" aria-pressed="'+!people+'">'+icon('<path d="m3 11 2.6-6h12.8l2.6 6M2 12q0-2 2-2h16q2 0 2 2v6H2zM5 18v2m14-2v2M5 14h2m10 0h2"/>')+'Véhicules</button></div></div>'+
      '<div class="rp-people"'+(!people?' hidden':'')+'><div class="rp-search">'+icon('<circle cx="10" cy="10" r="7"/><path d="m15.3 15.3 6 6"/>')+
      '<input id="findRunner" type="search" enterkeyhint="search" autocomplete="off" placeholder="Chercher un nom ou un véhicule" aria-label="Chercher un nom ou un véhicule">'+
      '<button type="button" aria-label="Effacer la recherche" data-clear hidden>×</button></div><div class="rp-filters" role="group" aria-label="Filtrer par situation"></div>'+
      '<div class="rp-results"></div></div>';
  }
  // Les groupes métier restent utilisables pour les règles d'éligibilité.
  // Une seule rubrique d'affichage par personne, quel que soit le point d'entrée.
  function field(rows,cars,failed=false){
    const groups={issues:[],out:[],arrived:[],expected:[],done:[],left:[]};
    const present=rows.filter(r=>r.group!=='off');
    for(const r of present){
      const group=r.group==='left'?'left':
        r.late||['absent','unknown'].includes(r.group)?'issues':
        !r.incoming&&(r.group==='out'||r.ready&&r.st.role==='Référent'&&r.group!=='parked')?'out':
        r.active?'done':r.ready?'arrived':'expected';
      groups[group].push(r);
    }
    const incidents=cars.filter(c=>c.blocked||!c.onHold&&(c.stopped||!c.done&&(!c.inc||c.issue&&!c.entrantIncident&&!c.late)));
    const held=cars.filter(c=>!c.blocked&&c.onHold);
    const parked=cars.filter(c=>c.blocked||c.onHold);
    const driving=cars.filter(c=>!c.blocked&&present.some(r=>r.live?.v.id===c.v.id)).length;
    const standby=r=>r.car?.onHold||r.car?.blocked||r.prior?.done;
    const needsPerson=r=>r.group==='unknown'||r.late&&!standby(r)||
      r.group==='expected'&&!r.late&&!standby(r)||r.incoming&&r.ready&&!r.active&&!standby(r)&&r.st.role!=='Disponible';
    const pending=!!failed||cars.some(c=>c.pending)||present.some(r=>r.pending);
    const complete=!!present.length&&!pending&&!groups.out.length&&
      !cars.some(c=>!c.blocked&&!c.onHold&&!c.done)&&!present.some(needsPerson);
    const counted=role=>present.filter(r=>r.ready&&!r.st.checkIn&&r.active&&r.st.role===role).length;
    const stats=[
      ['Véhicules en circulation',driving],
      ['En panne',parked.filter(c=>c.blocked==='Panne signalée').length],
      ['Autres véhicules indisponibles',parked.filter(c=>c.blocked&&c.blocked!=='Panne signalée').length],
      ['Sans conducteur',cars.filter(c=>!c.blocked).length-driving],
      ['Conducteurs en poste',present.filter(r=>r.live).length],
      ['Chargeurs en poste',counted('Chargeur')],
      ['Chargeurs arrivés sans poste',groups.arrived.filter(r=>r.st.role==='Chargeur').length],
      ['Référents en poste',counted('Référent')],
      ['Absences et indisponibilités',present.filter(r=>r.group==='absent').length],
      ['Retards en cours',present.filter(r=>r.late).length]
    ];
    return {groups,incidents,held,stats,complete,pending};
  }
  function mount(host,rows,cars,ui,e,onPerson,onCar,settings={}){
    const panel=host.querySelector('.rp-people'),fleet=host.querySelector('.rv-board'),results=host.querySelector('.rp-results');
    const input=host.querySelector('#findRunner'),clear=host.querySelector('[data-clear]'),filters=host.querySelector('.rp-filters');
    const board=field(rows,cars,settings.failed||settings.sending);
    const {groups,incidents}=board;
    const sections=['issues','out','arrived','expected','done'];
    const names={issues:'À gérer',out:'À relever',arrived:'Arrivés sans poste',expected:'Pas encore arrivés',done:'Relèves effectuées',left:'Départs enregistrés'};
    const counts={issues:'À gérer',out:'À relever',arrived:'Arrivés',expected:'Attendus',done:'Faites'};
    const count=k=>groups[k].length+(k==='issues'?incidents.length:0);
    const person=id=>rows.find(m=>m.id===id);
    const showName=r=>r?.first||r?.name||'';
    input.value=ui.query||'';
    const tile=(r,full,group)=>{
      const symbol=r.group==='absent'||r.late||r.priority===0||r.group==='unknown'?'!':r.incoming&&r.active&&!r.pending?'✓':'';
      const theme=r.group==='parked'||symbol==='!'?'alert':group==='out'?r.priority===1?'ready':'wait':
        group==='done'?'duty':group==='arrived'?'here':'plain';
      const badge=r.live?'<b class="rp-letter" aria-label="Véhicule '+e(vehicle(r.live))+'">'+e(vehicle(r.live))+'</b>':'';
      const former=r.history?.replaces&&person(r.history.replaces);
      const detail=full?[r.status,r.post,r.group==='out'&&r.help].filter(Boolean).join(' · '):
        group==='out'?(r.help||r.post):group==='done'?[r.live?'En poste':r.post,former?'Relève de '+showName(former):''].filter(Boolean).join(' · '):
        group==='left'?r.st.replacedBy?'Relève par '+showName(person(r.st.replacedBy)):'Départ enregistré':
        [r.group==='parked'?null:(r.late||r.group==='absent'||r.group==='unknown')?r.status:group==='arrived'?'Sur place':'',r.post].filter(Boolean).join(' · ');
      return '<button type="button" class="rp-tile rp-'+theme+'" data-who="'+e(r.id)+'">'+
        (!full?badge:'')+'<span><strong>'+e(r.name)+'</strong><small>'+(symbol?symbol+' ':'')+e(detail)+'</small>'+
        (r.pending?'<small>À synchroniser</small>':'')+'</span></button>';
    };
    function summary(){
      const label=board.complete?'✓ Relève de '+e(settings.time)+' terminée':'Bilan de la relève';
      const flag=board.pending?settings.failed?' · Envoi à vérifier':' · À synchroniser':'';
      return '<details class="rp-report'+(board.complete?' rp-complete':'')+'" data-fold="report"'+
        ((board.complete?ui.report!==false:ui.previewReport===true)?' open':'')+'><summary>'+label+flag+'</summary><dl>'+
        board.stats.map(([key,n])=>'<div><dt>'+e(key)+'</dt><dd>'+n+'</dd></div>').join('')+'</dl></details>';
    }
    function draw(){
      const searching=!!input.value.trim();
      clear.hidden=!input.value;
      filters.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(!searching&&ui.filter===b.dataset.filter)));
      const html=[];
      if(searching){
        const shown=select(rows,input.value);
        html.push('<h3>Résultats · '+shown.length+'</h3><div class="rp-grid">'+shown.map(r=>tile(r,true)).join('')+'</div>');
        if(!shown.length)html.push('<p>Aucun résultat. Essaie un autre nom ou une lettre de véhicule.</p>');
      }else{
        if(!ui.filter&&board.complete)html.push(summary());
        if(!ui.filter&&board.held.length)html.push('<div class="rp-problems rp-held">'+board.held.map(x=>
          '<button type="button" data-issue="'+e(x.v.id)+'"><b>'+e(vehicle(x))+'</b> Maintenu à l’arrêt'+(x.pending?' · À synchroniser':'')+'</button>').join('')+'</div>');
        for(const group of [...sections,'left']){
          if(ui.filter&&ui.filter!==group)continue;
          const list=groups[group],n=count(group);
          if(!n)continue;
          const title=names[group]+' · '+n;
          let content='';
          if(group==='issues'&&incidents.length)content+='<div class="rp-problems">'+incidents.map(x=>{
            const why=x.blocked||(x.onHold?'Maintenu à l’arrêt':x.stopped?'À l’arrêt':x.issue||'À vérifier');
            return '<button type="button" data-issue="'+e(x.v.id)+'"><b>'+e(vehicle(x))+'</b> '+e(why)+(x.pending?' · À synchroniser':'')+'</button>';
          }).join('')+'</div>';
          if(list.length)content+='<div class="rp-grid">'+list.map(r=>tile(r,false,group)).join('')+'</div>';
          if(!ui.filter&&['done','left'].includes(group))
            html.push('<details data-fold="'+group+'" class="rp-left"'+(ui[group]?' open':'')+'><summary>'+title+'</summary>'+content+'</details>');
          else html.push('<section class="rp-set rp-set-'+group+'"><h3>'+title+'</h3>'+content+'</section>');
        }
        if(!html.length)html.push('<p class="rp-empty">'+({issues:'Aucune alerte.',out:'Plus personne à relever.',arrived:'Personne en attente de poste.',expected:'Plus personne à attendre.',done:'Aucune relève effectuée.'}[ui.filter]||'Aucune personne sur cette relève.')+'</p>');
        if(!ui.filter&&!board.complete)html.push(summary());
      }
      if(ui.filter||searching)html.unshift('<button type="button" class="rp-reset" data-all>Voir toute l’équipe</button>');
      results.innerHTML=html.join('');
      results.querySelectorAll('[data-fold]').forEach(el=>el.ontoggle=()=>{
        if(el.isConnected&&(el.dataset.fold!=='report'||board.complete))ui[el.dataset.fold]=el.open;
        if(el.isConnected&&el.dataset.fold==='report'&&!board.complete)ui.previewReport=el.open;
      });
    }
    const reset=()=>{ui.filter='';ui.query='';input.value='';draw();};
    filters.innerHTML=sections.map(k=>'<button type="button" data-filter="'+k+'" data-count="'+count(k)+'" aria-label="'+e(names[k]+' · '+count(k))+'"><b>'+count(k)+'</b>'+counts[k]+'</button>').join('');
    filters.onclick=ev=>{const b=ev.target.closest('button[data-filter]');if(!b)return;
      ui.filter=!input.value&&ui.filter===b.dataset.filter?'':b.dataset.filter;ui.query='';input.value='';draw();};
    input.oninput=()=>{ui.filter='';ui.query=input.value;draw();};
    input.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();input.blur();}if(ev.key==='Escape')reset();};
    clear.onclick=reset;
    results.onclick=ev=>{
      const b=ev.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-all'))return reset();
      if(b.dataset.issue)return onCar(cars.find(x=>x.v.id===b.dataset.issue));
      if(b.dataset.who)onPerson(person(b.dataset.who));
    };
    host.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
      ui.view=b.dataset.mode;
      panel.hidden=ui.view==='vehicles';fleet.hidden=!panel.hidden;
      host.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    });
    draw();
  }
  root.ShiftRoster={build,select,field,markup,mount};
})(window);
