import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {extname} from 'node:path';
const sources=['public-projects','public-catalogue','public-design-details'];
const host='ctxugrhuanygycjgijcf.supabase.co';
const cache=new Map();
const allowed={'image/webp':'webp','image/jpeg':'jpg','image/png':'png','image/avif':'avif','image/gif':'gif','video/mp4':'mp4','application/pdf':'pdf'};
await mkdir('public/archive/media',{recursive:true});
async function copy(url){
 if(cache.has(url))return cache.get(url);
 const parsed=new URL(url);
 if(parsed.protocol!=='https:'||parsed.hostname!==host||!parsed.pathname.startsWith('/storage/v1/object/public/'))throw Error('Not a public storage URL: '+url);
 const result=await fetch(parsed,{redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!result.ok)throw Error('Media recovery HTTP '+result.status+' '+url);
 const bytes=Buffer.from(await result.arrayBuffer());
 const type=(result.headers.get('content-type')||'').split(';')[0];
 const ext=allowed[type];
 if(!ext||!bytes.length||bytes.length>25*1024*1024)throw Error('Unsupported media or asset size: '+url+' '+type);
 const local='/archive/media/'+createHash('sha256').update(bytes).digest('hex')+'.'+ext;
 await writeFile('public'+local,bytes);cache.set(url,local);return local;
}
async function rewrite(v){
 if(typeof v==='string'){
  const urls=[...new Set(v.match(/https:\/\/ctxugrhuanygycjgijcf\.supabase\.co\/storage\/v1\/object\/public\/[^\s"'<>()[\]]+/g)||[])];
  for(const u of urls)v=v.split(u).join(await copy(u));
  if(v.includes(host))throw Error('Remaining Supabase dependency: '+v.slice(0,160));
  return v;
 }
 if(Array.isArray(v))return Promise.all(v.map(rewrite));
 if(v&&typeof v==='object'){const entries=[];for(const [k,x] of Object.entries(v))entries.push([k,await rewrite(x)]);return Object.fromEntries(entries);}
 return v;
}
for(const source of sources){
 const raw=JSON.parse(await readFile('src/data/'+source+'-source.json','utf8'));
 const local=await rewrite(raw);
 await writeFile('src/data/'+source+'.json',JSON.stringify(local,null,2)+'\n');
}
await writeFile('src/data/public-media-manifest.json',JSON.stringify({uniqueSourceUrls:cache.size,assets:[...new Set(cache.values())]},null,2)+'\n');
console.log('Recovered '+cache.size+' unique original public media URLs.');
