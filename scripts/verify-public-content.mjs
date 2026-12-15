import {readFileSync,existsSync} from 'node:fs';
const archive=JSON.parse(readFileSync('src/data/public-content.json','utf8'));
const expected=['nawala-complete-bathroom-renovation','avissawella-bathroom-renovation','kotte-bathroom-renovation','matugama-bathroom-renovation','gampaha-returning-client-two-bathrooms','aluthgama-bathroom-renovation','kegalle-bathroom-renovation'];
if (!archive.complete || !archive.exportedAt || !Array.isArray(archive.projects)) throw new Error('DEPLOY BLOCKED: original public project archive has not been recovered.');
for(const slug of expected) {
 const p=archive.projects.find(p=>p.slug===slug);
 if(!p || !p.published || p.project_status==='proposed' || !['gallery','journey','crew','specifications'].every(k=>Array.isArray(p[k]))) throw new Error('Incomplete public project '+slug);
}
function verify(obj) {
 if(Array.isArray(obj)){obj.forEach(verify);return}
 if(!obj||typeof obj!=='object')return;
 for(const [k,v] of Object.entries(obj)){
 if(/^(?:before_image_url|after_image_url|review_screenshot_url|photo_url|image_url|cover_image|og_image)$/.test(k)&&v && (typeof v!=='string'||!v.startsWith('/')||!existsSync('public'+v.split('?')[0])))throw new Error('Unmirrored public media: '+v);
 if(k==='image_urls'&&Array.isArray(v))v.forEach(img=>{if(!img.startsWith('/')||!existsSync('public'+img.split('?')[0]))throw new Error('Missing journey photo: '+img)});
 if(typeof v==='object')verify(v);
 }
}
verify(archive);
console.log('Verified original public project archive: '+archive.projects.length+' projects.');
