// Service facultatif à placer derrière HTTPS. Aucun abonnement ni message n'est conservé.
import http from 'node:http';
import {timingSafeEqual,createHash} from 'node:crypto';
import webpush from 'web-push';
const {RELAY_SECRET,VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY,PORT}=process.env;
if(!RELAY_SECRET||RELAY_SECRET.length<43||!VAPID_SUBJECT||!VAPID_PUBLIC_KEY||!VAPID_PRIVATE_KEY)throw Error('Configuration Web Push manquante');
webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
const digest=s=>createHash('sha256').update(s).digest();
http.createServer(async(req,res)=>{
  const finish=status=>{res.writeHead(status);res.end();};
  if(req.method!=='POST'||req.url!=='/notify')return finish(404);
  if(!timingSafeEqual(digest(req.headers.authorization||''),digest('Bearer '+RELAY_SECRET)))return finish(403);
  try{
    let size=0;const chunks=[];
    for await(const part of req){size+=part.length;if(size>8192)return finish(413);chunks.push(part);}
    const {subscription,event}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const url=new URL(subscription.endpoint);
    if(url.protocol!=='https:'||url.port||url.username||url.password||!(/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/i.test(url.hostname)))return finish(400);
    if(!['validation','messages'].includes(event.destination))return finish(400);
    await webpush.sendNotification(subscription,JSON.stringify(event),{TTL:86400,urgency:event.urgent?'high':'normal',timeout:8000});
    finish(201);
  }catch(error){finish([404,410].includes(error.statusCode)?410:error.statusCode===429?429:502);}
}).listen(Number(PORT||8080));
