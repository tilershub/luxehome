export const prerender = false;
import type { APIRoute } from 'astro';
type Database = { prepare(sql:string): { bind(...values:unknown[]): { run():Promise<{success:boolean}> } } };
const respond=(status:number,ok:boolean)=>new Response(JSON.stringify({ok}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const POST: APIRoute = async ({request,locals})=>{
  // Accept only same-origin JSON from the public form; never expose a read endpoint.
  if(request.headers.get('Origin')!==new URL(request.url).origin) return respond(403,false);
  if(!request.headers.get('Content-Type')?.startsWith('application/json')) return respond(415,false);
  const raw=await request.text();
  if(raw.length>12000)return respond(413,false);
  let body:Record<string,unknown>;
  try { body=JSON.parse(raw); if(!body||typeof body!=='object'||Array.isArray(body))return respond(400,false); } catch { return respond(400,false); }
  const field=(key:string,max:number)=>typeof body[key]==='string'?(body[key] as string).trim().slice(0,max):'';
  const name=field('name',120),phone=field('phone',40),location=field('location',160),id=field('id',36);
  const count=Number(body.bathroom_count);
  if(field('website',100)||body.consent!==true||!name||!location||!/^\+?[\d\s()\-]{7,40}$/.test(phone)||phone.replace(/\D/g,'').length<7||!Number.isInteger(count)||count<1||count>99||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(id))return respond(400,false);
  const source=field('source_project',160);
  const attribution=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid'].map(k=>[k,field(k,250)]));
  const db=(locals.runtime?.env as unknown as {BATHSPACE_DB?:Database})?.BATHSPACE_DB;
  if(!db)return respond(503,false);
  try{
    const result=await db.prepare('INSERT INTO inspection_requests(id,name,phone,location,bathroom_count,source_project,attribution_json) VALUES(?,?,?,?,?,?,?)').bind(id,name,phone,location,count,source,JSON.stringify(attribution)).run();
    return respond(result.success?201:503,result.success);
  } catch { return respond(503,false); }
};
