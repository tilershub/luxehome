import { publicProjectStory } from './project-presentation.mjs';
import { resolveShopPricing } from './shop-pricing.mjs';
/* ============================================================
   LUXEhome catalogue — typed Supabase data layer
   Build-time fetches; every helper degrades to empty data when
   env vars are missing (local builds) or a query fails.
   ============================================================ */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { LUXE_SUPABASE_KEY, LUXE_SUPABASE_URL } from './luxe-supabase';

// Read from exactly the project the CMS writes to. The Cloudflare Pages
// environment still carries PUBLIC_SUPABASE_* values from an older
// deployment, so those are deliberately not consulted here — otherwise
// content published in the CMS would never reach the public pages.
const SB_URL = LUXE_SUPABASE_URL;
const SB_KEY = LUXE_SUPABASE_KEY;

let _client: SupabaseClient | null = null;
function sb(): SupabaseClient | null {
  if (!SB_URL || !SB_KEY) return null;
  if (!_client) _client = createClient(SB_URL, SB_KEY);
  return _client;
}

/* ── Types ─────────────────────────────────────────────────── */

export type Collection =
  | 'standard'
  | 'premium'
  | 'signature'
  | 'flora'
  | 'island'
  | 'heritage'
  | 'gems';
/** Per-design room photography. The four technical drawings are a shared
    preset (STANDARD_DRAWINGS) and are not stored per design. */
export type DrawingKind = 'vanity' | 'water_closet' | 'shower' | 'shower_cubicle' | 'ceiling';

export interface Space {
  id: string; slug: string; name: string;
  sinhala_name: string | null; sort_order: number;
}

export interface Design {
  id: string; slug: string; name: string;
  space_id: string; collection: Collection;
  tagline: string | null; description: string | null;
  starting_price_lkr: number; min_sqm: number | null;
  new_starting_price_lkr: number | null;
  renovation_starting_price_lkr: number | null;
  cover_image_url: string | null;
  inspiration_image_url: string | null;
  name_heading?: string | null; name_story?: string | null;
  plan_image_url?: string | null;
  room_length_m?: number | null; room_width_m?: number | null;
  video_3d_url: string | null; video_work_url: string | null;
  workflow_text: string | null;
  highlights: string[];
  featured: boolean; sort_order: number;
  created_at?: string;
  space?: Space;
}

export interface DesignDrawing { kind: DrawingKind; image_url: string; caption?: string | null; sort_order?: number; }
export interface DesignFixture {
  category: string; name: string; brand: string | null;
  model_code: string | null; finish: string | null; quantity: number;
  included: boolean; spec: string | null; notes: string | null;
  warranty_period: string | null;
  reference_price_label?: string | null;
  image_url: string | null; image_alt: string | null; sort_order: number;
}
export interface DesignPriceTier {
  label: string; sqm: number;
  new_price_lkr: number; renovation_price_lkr: number;
  sort_order: number;
}
export interface DesignMaterial { category: string; brand: string; item: string | null; sort_order: number; image_url?: string | null; usage_label?: string | null; }
export interface DesignFaq { question: string; answer: string; sort_order: number; }

export interface DesignFull extends Design {
  drawings: DesignDrawing[];
  fixtures: DesignFixture[];
  price_tiers: DesignPriceTier[];
  materials: DesignMaterial[];
  faq: DesignFaq[];
}

export interface LuxeProject {
  id: string; slug: string; title: string; location: string | null;
  project_ref: string | null; area_label: string | null;
  design_id: string | null; duration_label: string | null;
  completed_label: string | null; story: string | null;
  client_requirements?: string | null; estimate_label?: string | null;
  before_image_url: string | null; after_image_url: string | null;
  video_url: string | null;
  episode_1_url: string | null; episode_2_url: string | null;
  rating: number | null; review_text: string | null; review_by: string | null;
  review_screenshot_url?: string | null;
  project_status?: 'completed' | 'in_progress' | 'proposed';
  featured: boolean;
  published: boolean;
  created_at?: string;
  design?: Pick<Design, 'slug' | 'name' | 'collection'> | null;
}

export interface ProjectSpecification {
  id: string;
  section: 'construction' | 'finishes';
  category: string;
  item_name: string;
  brand: string | null;
  model_code: string | null;
  specification: string | null;
  image_url: string | null;
  catalog_item_id: string | null;
  catalog_item?: {
    image_url: string | null;
    slug: string | null;
    for_sale: boolean | null;
    sale_price_lkr: number | null;
    sale_unit: string | null;
    sale_availability: string | null;
  } | null;
  sort_order: number;
}

export interface ProjectGalleryImage { image_url: string; sort_order: number; }
export interface ProjectJourneyStage {
  stage: string; date_label: string | null; note: string | null;
  issue: string | null; fix: string | null; sort_order: number;
  image_urls?: string[] | null;
}
export interface ProjectCrewMember {
  name: string; role: string | null; photo_url: string | null;
  tilershub_verified: boolean; sort_order: number;
}

export interface ProjectFull extends LuxeProject {
  specifications: ProjectSpecification[];
  gallery: ProjectGalleryImage[];
  journey: ProjectJourneyStage[];
  crew: ProjectCrewMember[];
}

export interface TeamMember {
  name: string; role: string | null; bio: string | null;
  photo_url: string | null; permanent: boolean;
  tilershub_verified: boolean; sort_order: number;
}

export interface LuxeProduct {
  id: string; slug: string; name: string; category: string | null;
  short_description: string | null; description: string | null;
  price_lkr: number; compare_at_price_lkr: number | null;
  cover_image_url: string | null; gallery_image_urls: string[];
  features: string[]; preorder: boolean;
  stock_status: 'in_stock' | 'made_to_order' | 'out_of_stock';
  featured: boolean; sort_order: number;
  meta_title: string | null; meta_description: string | null;
}

/* ── Queries ───────────────────────────────────────────────── */

export async function getSpaces(): Promise<Space[]> {
  const c = sb();
  if (!c) return [];
  const { data } = await c.from('lx_spaces')
    .select('id,slug,name,sinhala_name,sort_order')
    .order('sort_order');
  return data ?? [];
}

export async function getDesigns(opts: { spaceSlug?: string; featured?: boolean } = {}): Promise<Design[]> {
  const c = sb();
  if (!c) return [];
  let q = c.from('lx_designs')
    .select('*, space:lx_spaces(id,slug,name,sinhala_name,sort_order)')
    .order('sort_order');
  if (opts.featured) q = q.eq('featured', true);
  const { data } = await q;
  let rows = (data ?? []) as Design[];
  if (opts.spaceSlug) rows = rows.filter((d) => d.space?.slug === opts.spaceSlug);
  return rows;
}

export async function getDesignBySlug(slug: string): Promise<DesignFull | null> {
  const c = sb();
  if (!c) return null;
  const { data: design } = await c.from('lx_designs')
    .select('*, space:lx_spaces(id,slug,name,sinhala_name,sort_order)')
    .eq('slug', slug)
    .maybeSingle();
  if (!design) return null;

  const [drawings, fixtures, priceTiers, materials, faq] = await Promise.all([
    c.from('lx_design_drawings').select('*').eq('design_id', design.id).order('sort_order'),
    // Select all fields so deployments remain compatible while the additive
    // warranty column migration is being rolled out.
    c.from('lx_design_fixtures').select('*').eq('design_id', design.id).order('sort_order'),
    c.from('lx_design_price_tiers').select('label,sqm,new_price_lkr,renovation_price_lkr,sort_order').eq('design_id', design.id).order('sort_order'),
    c.from('lx_design_materials').select('*').eq('design_id', design.id).order('sort_order'),
    c.from('lx_design_faq').select('question,answer,sort_order').eq('design_id', design.id).order('sort_order'),
  ]);

  return {
    ...(design as Design),
    drawings: drawings.data ?? [],
    fixtures: fixtures.data ?? [],
    price_tiers: priceTiers.data ?? [],
    materials: materials.data ?? [],
    faq: faq.data ?? [],
  };
}

/** A failed CMS read must not be mistaken for an unpublished or deleted project. */
export class ProjectDataUnavailable extends Error {
  constructor() { super('Project records temporarily unavailable'); this.name = 'ProjectDataUnavailable'; }
}
export function projectUnavailableResponse(): Response {
  return new Response('BathSpace project records are temporarily unavailable. Please try again shortly. Your completed project stories have not been removed by this page.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '3600' },
  });
}

export async function getProjects(opts: { featured?: boolean; designId?: string; strict?: boolean } = {}): Promise<LuxeProject[]> {
  const c = sb();
  if (!c) { if (opts.strict) throw new ProjectDataUnavailable(); return []; }
  let q = c.from('lx_projects')
    .select('*, design:lx_designs(slug,name,collection)')
    .order('created_at', { ascending: false });
  if (opts.featured) q = q.eq('featured', true);
  if (opts.designId) q = q.eq('design_id', opts.designId);
  const { data, error } = await q;
  if (error) { console.error('Project list read failed:', error.message); if (opts.strict) throw new ProjectDataUnavailable(); return []; }
  return (data ?? []) as LuxeProject[];
}

/** Gallery image URLs per project id, for the image sitemap. */
export async function getProjectGalleryImages(): Promise<Map<string, string[]>> {
  const c = sb();
  const out = new Map<string, string[]>();
  if (!c) return out;
  const { data } = await c.from('lx_project_gallery').select('project_id,image_url,sort_order').order('sort_order');
  for (const row of (data ?? []) as Array<{ project_id: string; image_url: string | null }>) {
    if (!row.image_url) continue;
    out.set(row.project_id, [...(out.get(row.project_id) ?? []), row.image_url]);
  }
  return out;
}

export async function getProjectBySlug(slug: string): Promise<ProjectFull | null> {
  const c = sb();
  if (!c) throw new ProjectDataUnavailable();
  const { data: project, error: projectError } = await c.from('lx_projects')
    .select('*, design:lx_designs(slug,name,collection)')
    .eq('slug', slug)
    .maybeSingle();
  if (projectError) { console.error('Project detail read failed:', projectError.message); throw new ProjectDataUnavailable(); }
  if (!project || !project.published || project.project_status === 'proposed') return null;

  const [gallery, journey, crew, specifications] = await Promise.all([
    c.from('lx_project_gallery').select('image_url,sort_order').eq('project_id', project.id).order('sort_order'),
    // Select all fields so deployments remain compatible while the additive
    // diary-photo column migration is being rolled out.
    c.from('lx_project_journey').select('*').eq('project_id', project.id).order('sort_order'),
    c.from('lx_project_crew').select('name,role,photo_url,tilershub_verified,sort_order').eq('project_id', project.id).order('sort_order'),
    c.from('lx_project_specifications')
      .select('id,section,category,item_name,brand,model_code,specification,sort_order,image_url,catalog_item_id,catalog_item:lx_fixture_library(image_url,slug,for_sale,sale_price_lkr,sale_unit,sale_availability)')
      .eq('project_id', project.id).order('sort_order'),
  ]);

  const failed = [gallery, journey, crew, specifications].find(result => result.error);
  if (failed?.error) { console.error('Project story child records failed:', failed.error.message); throw new ProjectDataUnavailable(); }
  return {
    ...(project as LuxeProject),
    story: publicProjectStory(project.story),
    duration_label: project.duration_label === "Complete bathroom renovation" ? null : project.duration_label,
    specifications: (specifications.data ?? []) as ProjectSpecification[],
    gallery: gallery.data ?? [],
    journey: journey.data ?? [],
    crew: crew.data ?? [],
  };
}

export interface ShopFixture {
  id: string;
  slug: string | null;
  sku: string | null;
  section: 'construction' | 'finishes';
  category: string;
  item_name: string;
  brand: string | null;
  model_code: string | null;
  specification: string | null;
  description: string | null;
  image_url: string;
  gallery_urls: string[];
  width_mm: number | null;
  height_mm: number | null;
  depth_mm: number | null;
  tile_length_mm: number | null;
  tile_width_mm: number | null;
  coverage_sqm_per_box: number | null;
  pieces_per_box: number | null;
  product_type: string;
  delivery_class: string;
  warranty_terms: string | null;
  sale_price_lkr: number;
  sale_unit: string;
  sale_availability: 'in_stock' | 'made_to_order' | 'out_of_stock';
  sale_notes: string | null;
}

/** One catalogue for bathroom specifications and retail products.
    Public shop results require a real photo, fixed positive price and editor opt-in. */
export async function getShopFixtures(): Promise<ShopFixture[]> {
  const c = sb();
  if (!c) return [];
  const { data, error } = await c.from('lx_fixture_library')
    .select('id,slug,sku,section,category,item_name,brand,model_code,specification,description,image_url,gallery_urls,width_mm,height_mm,depth_mm,tile_length_mm,tile_width_mm,coverage_sqm_per_box,pieces_per_box,product_type,delivery_class,warranty_terms,sale_price_lkr,sale_unit,sale_availability,sale_notes')
    .eq('active', true)
    .eq('for_sale', true)
    .gt('sale_price_lkr', 0)
    .not('image_url', 'is', null)
    .order('category')
    .order('item_name');
  if (error) {
    console.error('Unable to retrieve BathSpace sellable fixtures:', error.message);
    return [];
  }
  const products = (data ?? []).filter(item => Boolean(item.image_url));
  if (!products.length) return [];
  const {data: variants, error: variantError} = await c.from('lx_shop_variants')
    .select('product_id,price_lkr,stock_quantity,availability,active').in('product_id', products.map(p => p.id)).eq('active', true);
  if (variantError) { console.error('Unable to confirm variant pricing:', variantError.message); return []; }
  return products.map(product => resolveShopPricing(product, (variants ?? []).filter(v => v.product_id === product.id))) as ShopFixture[];
}

export interface ShopVariant {
  id: string;
  product_id: string;
  label: string;
  sku: string | null;
  size_label: string | null;
  finish_label: string | null;
  price_lkr: number;
  stock_quantity: number | null;
  availability: 'in_stock' | 'made_to_order' | 'out_of_stock';
  active: boolean;
}
export interface ShopProjectProof {
  slug: string;
  title: string;
  location: string | null;
  after_image_url: string | null;
}

/** Look up one public product directly and connect its catalogue reference back to
 *  genuine published, completed renovation stories. Never show unpublished or
 *  in-progress construction as a completed product case study.
 */
export async function getShopFixtureBySlug(slug: string): Promise<{
  product: ShopFixture;
  variants: ShopVariant[];
  usedInProjects: ShopProjectProof[];
} | null> {
  const c = sb();
  if (!c) return null;
  const { data: product, error: productError } = await c.from('lx_fixture_library')
    .select('id,slug,sku,section,category,item_name,brand,model_code,specification,description,image_url,gallery_urls,width_mm,height_mm,depth_mm,tile_length_mm,tile_width_mm,coverage_sqm_per_box,pieces_per_box,product_type,delivery_class,warranty_terms,sale_price_lkr,sale_unit,sale_availability,sale_notes')
    .eq('slug', slug)
    .eq('active', true)
    .eq('for_sale', true)
    .gt('sale_price_lkr', 0)
    .not('image_url', 'is', null)
    .maybeSingle();
  if (productError || !product) return null;

  const [variantResult, projectRefsResult] = await Promise.all([
    c.from('lx_shop_variants')
      .select('id,product_id,label,sku,size_label,finish_label,price_lkr,stock_quantity,availability,active')
      .eq('product_id', product.id).eq('active', true).order('sort_order'),
    c.from('lx_project_specifications')
      .select('project_id').eq('catalog_item_id', product.id),
  ]);
  if (variantResult.error) {
    console.error('Could not load shop product variants:', variantResult.error.message);
    return null;
  }
  if (projectRefsResult.error) {
    console.error('Could not load linked bathroom projects:', projectRefsResult.error.message);
  }

  const ids = [...new Set((projectRefsResult.data ?? []).map((x) => x.project_id))];
  let usedInProjects: ShopProjectProof[] = [];
  if (ids.length > 0) {
    const {data, error} = await c.from('lx_projects')
      .select('slug,title,location,after_image_url')
      .in('id', ids).eq('published', true).eq('project_status', 'completed')
      .not('after_image_url', 'is', null)
      .limit(6);
    if (error) console.error('Could not load published project cross-links:', error.message);
    else usedInProjects = (data ?? []) as ShopProjectProof[];
  }
  return {
    product: resolveShopPricing(product, variantResult.data ?? []) as ShopFixture,
    variants: (variantResult.data ?? []) as ShopVariant[],
    usedInProjects,
  };
}

export async function getTeam(opts: { permanentOnly?: boolean } = {}): Promise<TeamMember[]> {
  const c = sb();
  if (!c) return [];
  let q = c.from('lx_team_members')
    .select('name,role,bio,photo_url,permanent,tilershub_verified,sort_order')
    .eq('published',true)
    .order('sort_order');
  if (opts.permanentOnly) q = q.eq('permanent', true);
  const { data } = await q;
  return data ?? [];
}

export async function getProducts(opts: { featured?: boolean } = {}): Promise<LuxeProduct[]> {
  const c = sb();
  if (!c) return [];
  let q = c.from('lx_products').select('*').order('sort_order');
  if (opts.featured) q = q.eq('featured', true);
  const { data } = await q;
  return (data ?? []) as LuxeProduct[];
}

export async function getProductBySlug(slug: string): Promise<LuxeProduct | null> {
  const c = sb();
  if (!c) return null;
  const { data } = await c.from('lx_products').select('*').eq('slug', slug).maybeSingle();
  return data as LuxeProduct | null;
}

/** True when the URL is a YouTube Short, i.e. shot vertically. The embed
    player is always 16:9, so a Short has to be cropped to fill a portrait
    frame rather than sat inside one. */
export function isYouTubeShort(url: string | null | undefined): boolean {
  return Boolean(url && url.includes('/shorts/'));
}

/** youtube-nocookie embed URL from any YouTube URL/ID, or null. */
export function youtubeEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/) || url.match(/^([a-zA-Z0-9_-]{11})$/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}
