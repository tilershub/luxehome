import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Prerendered routes must exist as files in dist/.
const staticRoutes = [
  '/', '/blog', '/shop', '/team', '/bathroom-designs', '/how-we-build', '/bathroom-renovation-gampaha', '/overseas-bathroom-renovation', '/contact', '/book-site-inspection', '/pricing-guide', '/faq', '/how-it-works', '/bathroom-renovation', '/materials-brands', '/warranty-aftercare', '/terms', '/warranty-terms', '/payment-cancellation', '/about', '/thank-you', '/cart',
  '/admin', '/admin/cms', '/admin/cms/projects',
  '/admin/operations', '/admin/operations/tasks',
  '/admin/cms/blog', '/admin/cms/pages', '/admin/cms/products', '/admin/cms/categories',
  '/admin/cms/inspections', '/admin/cms/team', '/admin/cms/media', '/admin/cms/settings',
  '/admin/luxehome', '/admin/blog', '/admin/shop', '/admin/projects', '/admin/crm',
  '/admin/catalogue', '/admin/catalogue/designs', '/admin/catalogue/designs/new',
  '/admin/catalogue/projects', '/admin/catalogue/projects/new',
  '/admin/catalogue/team', '/admin/catalogue/team/new',
];

// Rendered on demand so CMS content goes live without a deploy. These never
// appear in dist/ — they are served by the worker, so verify it was built and
// that each page module made it into the bundle.
const ssrRoutes = [
  '/projects', '/projects/[slug]',
  '/designs', '/designs/[slug]',
  '/kitchen-designs', '/staircase-designs', '/floor-designs',

  '/start', '/design-recommendation', '/whole-home-planner',
  '/api/meta-capi',
];

const projectArchive=JSON.parse(readFileSync('src/data/public-projects.json','utf8'));
const catalogue=JSON.parse(readFileSync('src/data/public-catalogue.json','utf8'));
const media=JSON.parse(readFileSync('src/data/public-media-manifest.json','utf8'));
const expected=['nawala-complete-bathroom-renovation','avissawella-bathroom-renovation','kotte-bathroom-renovation','matugama-bathroom-renovation','kegalle-bathroom-renovation','aluthgama-bathroom-renovation','gampaha-returning-client-two-bathrooms','union-place-apartment-two-bathrooms','naiwala-five-bathroom-construction'];
for(const slug of expected)if(!projectArchive.projects.some(p=>p.slug===slug&&p.published))throw Error('Missing recovered project '+slug);
staticRoutes.push(...catalogue.posts.map(p=>'/blog/'+p.slug),...catalogue.shop.filter(p=>p.slug).map(p=>'/shop/'+p.slug),...['bathroom-renovation-guide-sri-lanka','bathroom-renovation-cost-sri-lanka','bathroom-renovation-process','bathroom-waterproofing','bathroom-plumbing','bathroom-design-sri-lanka','what-is-included-in-1-5-million-bathroom-renovation'].map(s=>'/blog/'+s));
for(const url of media.assets)if(!existsSync('dist'+url))throw Error('Missing static recovered media '+url);
if(!existsSync('dist/content-sitemap.xml'))throw Error('Static content sitemap missing');
for(const p of projectArchive.projects) {
 const file=join('dist','projects',p.slug,'index.html');
 if(existsSync(file)&&readFileSync(file,'utf8').includes('ctxugrhuanygycjgijcf.supabase.co/storage/'))throw Error('External storage reference remains on '+p.slug);
}
const missing = staticRoutes.filter((route) =>
  !existsSync(join('dist', route.slice(1), 'index.html'))
);
if (missing.length) {
  console.error(`Missing ${missing.length} prerendered route(s):\n${missing.join('\n')}`);
  process.exit(1);
}

for (const p of projectArchive.projects) {
 if (existsSync(join('dist','projects',p.slug,'index.html'))) throw Error('Static project shadows dynamic route: '+p.slug);
}
const worker = join('dist', '_worker.js');
if (!existsSync(worker)) {
  console.error('The SSR worker was not built — dynamic routes would 404.');
  process.exit(1);
}

// The Cloudflare adapter emits a routes manifest; SSR pages must not be
// excluded from it or the worker never sees the request.
const routesManifest = join('dist', '_routes.json');
if (existsSync(routesManifest)) {
  const { exclude = [] } = JSON.parse(readFileSync(routesManifest, 'utf8'));
  const shadowed = ssrRoutes.filter((route) =>
    exclude.some((pattern) => pattern === route || (pattern.endsWith('/*') && route.startsWith(pattern.slice(0, -2))))
  );
  if (shadowed.length) {
    console.error(`These SSR routes are shadowed by static assets:\n${shadowed.join('\n')}`);
    process.exit(1);
  }
}

if (existsSync(join('dist', 'admin', 'cms', 'designs', 'index.html'))) {
  console.error('Retired /admin/cms/designs editor was unexpectedly generated.');
  process.exit(1);
}

if (existsSync(join('dist', 'services'))) {
  console.error('Legacy /services routes were generated unexpectedly.');
  process.exit(1);
}

console.log(`Verified ${staticRoutes.length} prerendered routes and ${ssrRoutes.length} server-rendered routes.`);

const homepage=readFileSync('dist/index.html','utf8');
for(const marker of ['Without the renovation headaches','LKR 1.5 million','id="investment"','Nawala bathroom before renovation','Same Nawala bathroom after renovation','Returning homeowner','How long will it take?','Pay against agreed milestones','lx-quick-contact','pricing_section_view','whatsapp_contact_click','site_visit_interest']){
 if(!homepage.includes(marker))throw Error('Homepage funnel content missing: '+marker);
}
for(const route of ['bathroom-renovation-gampaha','overseas-bathroom-renovation','book-site-inspection']){
 const html=readFileSync(join('dist',route,'index.html'),'utf8');
 if(!html.includes('wa.me/')||!html.includes('lx-quick-contact'))throw Error('Contact route unavailable: '+route);
}
console.log('Verified homepage confidence funnel, pricing, project proof and persistent contact.');
