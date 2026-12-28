// Intégration Web Push (RFC 8291, 8292, 8188). Les primitives viennent de noble.
import {p256} from '@noble/curves/nist.js';
import {gcm} from '@noble/ciphers/aes.js';
import {hkdf} from '@noble/hashes/hkdf.js';
import {sha256} from '@noble/hashes/sha2.js';
import {concatBytes} from '@noble/hashes/utils.js';

const bytes=s=>new Uint8Array(Utilities.newBlob(s).getBytes());
const signed=b=>Array.from(b,v=>v>127?v-256:v);
const b64=b=>Utilities.base64EncodeWebSafe(signed(b)).replace(/=+$/,'');
const decode=s=>new Uint8Array(Utilities.base64DecodeWebSafe(s+'='.repeat((4-s.length%4)%4)));
const random=()=>sha256(bytes(Array.from({length:4},()=>Utilities.getUuid()).join(' ')));
const expand=(key,salt,label,length)=>hkdf(sha256,key,salt,bytes(label+'\0'),length);
const publicKey=k=>p256.getPublicKey(k,false);
export function create(){
  const raw=random();
  return {secret:b64(raw),publicKey:b64(publicKey(raw))};
}
export function check(client){p256.ProjectivePoint.fromHex(decode(client)).assertValidity()}
export function sign(k,audience,sec){
  const head=b64(bytes('{"typ":"JWT","alg":"ES256"}'));
  const claims=b64(bytes(JSON.stringify({aud:audience,exp:sec+6*3600,sub:'https://runner-fb.github.io/planning-pwa/'})));
  const input=head+'.'+claims;
  const signature=p256.sign(sha256(bytes(input)),decode(k.secret),{lowS:true}).toCompactRawBytes();
  return 'vapid t='+input+'.'+b64(signature)+', k='+k.publicKey;
}
export function seal(keys,message){
  const ephemeral=random(),server=publicKey(ephemeral),client=decode(keys.p256dh),salt=random().slice(0,16);
  const shared=p256.getSharedSecret(ephemeral,client,true).slice(1);
  const ikm=hkdf(sha256,shared,decode(keys.auth),concatBytes(bytes('WebPush: info\0'),client,server),32);
  const cek=expand(ikm,salt,'Content-Encoding: aes128gcm',16);
  const nonce=expand(ikm,salt,'Content-Encoding: nonce',12);
  const record=concatBytes(bytes(JSON.stringify(message)),Uint8Array.of(2));
  if(record.length>3900)throw Error('Notification trop longue');
  const ciphertext=gcm(cek,nonce).encrypt(record);
  return signed(concatBytes(salt,Uint8Array.of(0,0,16,0,65),server,ciphertext));
}

