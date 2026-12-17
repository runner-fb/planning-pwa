function runnerOperational_(s,u,p,op,rows) {
  const pub=RunnerOperational.apply(s,u,p,op,rows,now_());
  if(!pub)return;
  pub.affectedIds.forEach(pid=>runnerQueueReview_(s,pub,pid,'publication'));
  if(pub.affectedIds.length)upsert_(s,'messages',{id:'publication-'+pub.id,title:'Ton affectation a changé',body:'Consulte la modification et confirme que tu en as pris connaissance.',active:true,priority:'Urgent',urgent:true,targets:{people:pub.affectedIds},publicationId:pub.id});
}
