const fs=require('node:fs'),esbuild=require('esbuild');
const data=esbuild.buildSync({entryPoints:['protocol.mjs'],bundle:true,format:'iife',globalName:'NobleWebPush',minify:true,write:false,platform:'browser',target:'es2019',logLevel:'error',legalComments:'none'}).outputFiles[0].text;
let licenses=['curves','ciphers','hashes'].map(x=>{let base='node_modules/@noble/'+x+'/';return '@noble/'+x+' '+JSON.parse(fs.readFileSync(base+'package.json','utf8')).version+'\n'+fs.readFileSync(base+'LICENSE','utf8')}).join('\n');
const main=fs.readFileSync('../RunnerPush.gs','utf8').split('/* @noble/curves ')[0];
if(!main.includes('runnerPushPulse55_'))throw Error('Source manquante');
fs.writeFileSync('../RunnerPush.gs',main+'/* '+licenses+' */\nfunction runnerNoble55_(){\n'+data+'return NobleWebPush;\n}\n');
console.log(data.length);
