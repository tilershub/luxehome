// Export only already-public portfolio and journal fields. Never export customer
// enquiries, admin credentials, private project tasks, or unpublished records.
import { createClient } from '@supabase/supabase-js';
import { readFile, mkdir, writeFile, rename, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
const config = await readFile('src/lib/luxe-supabase.ts', 'utf8');
const value = (name) => config.match(new RegExp("export const " + name + " = '([^']+)'"))?.[1];
const url = value('LUXE_SUPABASE_URL'), key = value('LUXE_SUPABASE_KEY');
if (!url || !key) throw new Error('Missing existing public Supabase configuration');
const sb = createClient(url, key, { auth: { persistSession: false } });
const expected = ['nawala-complete-bathroom-renovation','avissawella-bathroom-renovation','kotte-bathroom-renovation','matugama-bathroom-renovation','gampaha-returning-client-two-bathrooms','aluthgama-bathroom-renovation','kegalle-bathroom-renovation'];
const projectFields = 'id,slug,title,location,project_ref,area_label,design_id,duration_label,completed_label,story,client_requirements,estimate_label,before_image_url,after_image_url,video_url,episode_1_url,episode_2_url,rating,review_text,review_by,review_screenshot_url,project_status,featured,published,created_at,design:lx_designs(slug,name,collection)';
const postFields = 'id,title,slug,author,category,reading_time,pub_date,cover_image,excerpt,content,meta_title,meta_description,og_image,include_in_sitemap,updated_at';
async function all(table, fields, filter = q => q, order = 'id') {
  const rows = [];
  for (let offset = 0;;offset += 500) {
    const {data,error} = await filter(sb.from(table).select(fields)).order(order).range(offset,offset+499);
    if (error) throw new Error(table + ': ' + error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}
const projects = (await all('lx_projects', projectFields, q => q.eq('published',true))).filter(p=>p.project_status !== 'proposed');
for (const slug of expected) if (!projects.some(p=>p.slug===slug)) throw new Error('Missing expected public project: '+slug+'; confirm original publication status before changing expected list.');
for (const p of projects) {
  const related = (table,fields)=>all(table,fields,q=>q.eq('project_id',p.id),'sort_order');
  [p.gallery,p.journey,p.crew,p.specifications] = await Promise.all([
    related('lx_project_gallery','image_url,sort_order'),
    related('lx_project_journey','stage,date_label,note,issue,fix,sort_order,image_urls'),
    related('lx_project_crew','name,role,photo_url,tilershub_verified,sort_order'),
    related('lx_project_specifications','id,section,category,item_name,brand,model_code,specification,sort_order,image_url,catalog_item_id,catalog_item:lx_fixture_library(image_url,slug,for_sale,sale_price_lkr,sale_unit,sale_availability)'),
  ]);
}
const posts = await all('blog_posts',postFields,q=>q.eq('status','published'));
const pages = await all('lx_pages','slug,title,eyebrow,lead,seo_title,meta_description,og_image',q=>q.eq('published',true),'slug');
const saved = new Map();
const permittedHosts = new Set([new URL(url).hostname,'luxehome.lk','www.luxehome.lk',...(process.env.PUBLIC_MEDIA_HOSTS??'').split(',').map(s=>s.trim()).filter(Boolean)]);
const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif'};
async function mirror(source) {
  if (typeof source !== 'string' || !source) return source;
  if (source.startsWith('/') && !source.startsWith('//') && !source.startsWith('/cdn-cgi/')) {
    const file = join('public',source.split('?')[0].replace(/^\//,''));
    await access(file); return source;
  }
  const original = new URL(source,'https://luxehome.lk');
  if (original.protocol !== 'https:' || !permittedHosts.has(original.hostname)) throw new Error('Unapproved public image origin: '+original.hostname);
  if (saved.has(original.href)) return saved.get(original.href);
  const response = await fetch(original,{redirect:'error',signal:AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error('Cannot recover original public image: HTTP '+response.status+' '+original.href);
  const ext = extensions[(response.headers.get('content-type')??'').split(';')[0].trim()];
  if (!ext) throw new Error('Unsupported public image content type: '+original.href);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length>25*1024*1024) throw new Error('Image empty or exceeds static asset limit: '+original.href);
  const filename = createHash('sha256').update(bytes).digest('hex')+'.'+ext;
  const local = '/archive/media/'+filename;
  await mkdir('public/archive/media',{recursive:true});
  await writeFile('public'+local,bytes);
  saved.set(original.href,local); return local;
}
async function rewrite(obj) {
  if (Array.isArray(obj)) { for (const v of obj) await rewrite(v); return; }
  if (!obj || typeof obj !== 'object') return;
  for (const [k,v] of Object.entries(obj)) {
    if (/^(?:before_image_url|after_image_url|review_screenshot_url|photo_url|image_url|cover_image|og_image)$/.test(k) && typeof v==='string') obj[k]=await mirror(v);
    else if (k==='image_urls' && Array.isArray(v)) obj[k]=await Promise.all(v.map(mirror));
    else if (k==='content' && typeof v==='string') {
      let content=v;
      for (const match of v.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) content=content.replace(match[1],await mirror(match[1]));
      // Require manual review of embedded HTML images instead of silently losing them.
      if (/<img\b/i.test(content)) throw new Error('Review HTML image references before publishing static archive.');
      obj[k]=content;
    } else if (typeof v==='object') await rewrite(v);
  }
}
await rewrite(projects); await rewrite(posts); await rewrite(pages);
const archive={version:1,complete:true,exportedAt:new Date().toISOString(),projects,posts,pages};
const destination='src/data/public-content.json';
await mkdir(dirname(destination),{recursive:true});
await writeFile(destination+'.tmp',JSON.stringify(archive,null,2)+'\n');
await rename(destination+'.tmp',destination);
console.log('Recovered '+projects.length+' projects, '+posts.length+' existing articles, '+pages.length+' pages and '+saved.size+' original images. Review archive before committing.');
