/* Sitemap for public CMS-driven content. Retired design-collection routes
   redirect to real projects and must not be advertised to search engines. */
// Rendered on request so published and unpublished projects are correct without a deploy.
export const prerender = false;

import type { APIRoute } from 'astro';
import { getPublishedPosts } from '../lib/luxe-blog';
import { getProjects, getShopFixtures, type ProjectFull } from '../lib/luxe';

const SITE = 'https://luxehome.lk';

const xml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const absolute = (url: string) => (/^https?:\/\//i.test(url) ? url : `${SITE}/${url.replace(/^\//, '')}`);

/* Google Images is a large share of "bathroom" searches, so each page also
   lists the photos it shows (image sitemap extension, max 1,000 per URL). */
const entry = (path: string, lastmod?: string | null, images: Array<string | null | undefined> = []) => {
  const unique = [...new Set(images.filter((u): u is string => Boolean(u)).map(absolute))].slice(0, 1000);
  const imageTags = unique.map((u) => `<image:image><image:loc>${xml(u)}</image:loc></image:image>`).join('');
  return `<url><loc>${SITE}${path}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : ''}${imageTags}</url>`;
};

const markdownImages = (markdown: string | null | undefined) =>
  [...(markdown ?? '').matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]);

export const GET: APIRoute = async () => {
  let projects: ProjectFull[];
  // Never publish a sitemap that silently drops every project.
  try { projects = await getProjects(); } catch { return new Response('Temporarily unavailable', { status: 503, headers: { 'Retry-After': '120', 'Cache-Control': 'no-store' } }); }
  const [posts, products] = await Promise.all([getPublishedPosts(), getShopFixtures()]);


  // The regular Astro sitemap already owns fixed routes. This sitemap lists
  // only genuinely published project case studies, published articles and shop pages.
  const dynamicEntries: Array<{ path: string; lastmod?: string | null; images?: Array<string | null | undefined> }> = [
    ...projects
      .filter((project) => project.published && (project.project_status === 'completed' || project.project_status === 'in_progress'))
      .map((project) => ({
        path: `/projects/${project.slug}`,
        lastmod: project.updated_at,
        images: [
          project.after_image_url,
          project.before_image_url,
          ...(project.before_image_urls ?? []),
          ...project.gallery.map((photo) => photo.image_url),
        ],
      })),
    ...posts
      .filter((post) => post.include_in_sitemap)
      .map((post) => ({ path: `/blog/${post.slug}`, lastmod: post.updated_at, images: [post.cover_image, ...markdownImages(post.content)] })),
    ...products
      .filter((product) => Boolean(product.slug))
      .map((product) => ({ path: `/shop/${product.slug}` })),
  ];

  const seen = new Set<string>();
  const urls = dynamicEntries
    .filter(({ path }) => {
      if (seen.has(path)) return false;
      seen.add(path);
      return true;
    })
    .map(({ path, lastmod, images }) => entry(path, lastmod, images))
    .join('');

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls}</urlset>`,
    {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=300',
      },
    }
  );
};
