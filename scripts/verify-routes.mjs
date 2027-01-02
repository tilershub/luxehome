import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Prerendered routes must exist as files in dist/.
const staticRoutes = [
  '/', '/blog', '/shop', '/team', '/how-we-build', '/overseas-bathroom-renovation', '/contact', '/book-site-inspection', '/pricing-guide', '/faq', '/how-it-works', '/bathroom-renovation', '/materials-brands', '/warranty-aftercare', '/terms', '/warranty-terms', '/payment-cancellation', '/about', '/thank-you', '/cart',
  '/admin', '/admin/cms', '/admin/cms/projects',
  '/admin/operations', '/admin/operations/tasks', '/admin/sites', '/admin/finance', '/admin/quote',
  ...['sales', 'visits', 'quotes', 'diary', 'materials', 'people', 'tasks', 'marketing', 'documents', 'activity', 'setup'].map((m) => `/admin/desk/${m}`),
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
  '/bathroom-designs', '/bathroom-renovation-gampaha',
  '/projects', '/projects/[slug]', '/content-sitemap.xml',
  '/api/mcp', '/api/upload', '/api/files', '/api/oauth/token', '/api/oauth/revoke', '/api/oauth/approve',
  '/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/api/mcp',
  '/connect/authorize', '/upload', '/media/[...path]',
  '/designs', '/designs/[slug]',
  '/kitchen-designs', '/staircase-designs', '/floor-designs',

  '/start', '/design-recommendation', '/whole-home-planner',
  '/api/meta-capi',
];

const catalogue=JSON.parse(readFileSync('src/data/public-catalogue.json','utf8'));
const media=JSON.parse(readFileSync('src/data/public-media-manifest.json','utf8'));
staticRoutes.push(...catalogue.posts.map(p=>'/blog/'+p.slug),...catalogue.shop.filter(p=>p.slug).map(p=>'/shop/'+p.slug),...['bathroom-renovation-guide-sri-lanka','bathroom-renovation-cost-sri-lanka','bathroom-renovation-process','bathroom-waterproofing','bathroom-plumbing','bathroom-design-sri-lanka','what-is-included-in-1-5-million-bathroom-renovation'].map(s=>'/blog/'+s));
for(const url of media.assets)if(!existsSync('dist'+url))throw Error('Missing static recovered media '+url);
// A generated file would be served instead of the live page or sitemap.
for(const file of ['content-sitemap.xml','projects','connect','upload'])if(existsSync(join('dist',file)))throw Error('A static file shadows a live route: '+file);
if(readFileSync('src/lib/luxe.ts','utf8').includes('public-projects.json'))throw Error('Projects must be read from the database, not from a snapshot');
const missing = staticRoutes.filter((route) =>
  !existsSync(join('dist', route.slice(1), 'index.html'))
);
if (missing.length) {
  console.error(`Missing ${missing.length} prerendered route(s):\n${missing.join('\n')}`);
  process.exit(1);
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

// Live pages are not files, so check what was compiled into the worker.
const bundle=readdirSync(worker,{recursive:true}).filter(f=>/\.m?js$/.test(f)).map(f=>readFileSync(join(worker,f),'utf8')).join('\n');
for(const route of ssrRoutes)if(!bundle.includes('"route":"'+route+'"'))throw Error('Server route missing from the worker: '+route);
// Check the actual static entry point, not strings shared by unrelated worker pages.
const home = readFileSync(join('dist','index.html'),'utf8');
const main = home.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
if (home.includes('fonts.googleapis.com') || home.includes('fonts.gstatic.com')) {
  throw Error('Homepage should use system fonts');
}
if (!main || /<(?:img|picture|video|iframe)\b/i.test(main) || /<link\b[^>]*\bas=["']image["']/i.test(home)) {
  throw Error('Homepage must render without photos, embeds or image preloads');
}
for(const marker of ['See your bathroom in 3D','LKR 1.5 million','id="investment"','href="/projects#pj-completed-title"','Completed Projects','href="/projects#pj-ongoing-title"','How long will it take?','Pay against agreed milestones','lx-quick-contact','pricing_section_view','whatsapp_contact_click','site_visit_interest']){
 if(!home.includes(marker))throw Error('Homepage funnel content missing: '+marker);
}
// Keep the service benefits before the first visible price, including on mobile.
const beforePrice = main.split('LKR')[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g,' ');
for (const benefit of ['10 years Plumbing','10 years Waterproofing','3 years Overall workmanship','pressure-test','flood-test','construction grout','fibre mesh','two-component waterproofing','1 metre','7 feet','Free 3D design and video walkthrough','specialist tradespeople']) {
  if (!beforePrice.includes(benefit)) throw Error('Missing benefit before pricing: '+benefit);
}
for (const route of ['','how-we-build','faq','warranty-aftercare','warranty-terms']) {
  const html = readFileSync(join('dist',route,'index.html'),'utf8');
  const visible = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '';
  if (/24[- ]months?/i.test(html) || !visible.includes('10 years') || !visible.includes('3 years')) {
    throw Error('Check the public warranty periods on /'+route);
  }
}
for(const route of ['overseas-bathroom-renovation','book-site-inspection']){
 const html=readFileSync(join('dist',route,'index.html'),'utf8');
 if(!html.includes('wa.me/')||!html.includes('lx-quick-contact'))throw Error('Contact route unavailable: '+route);
}
console.log('Verified homepage confidence funnel, pricing, project links and persistent contact.');
