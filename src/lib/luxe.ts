/* Public catalogue: version-controlled static snapshots, no Supabase client. */
import { createServerSupabase } from './supabase';
import projectArchive from '../data/public-projects.json';
import catalogue from '../data/public-catalogue.json';
import designDetails from '../data/public-design-details.json';
import { publicProjectStory } from './project-presentation.mjs';
import { resolveShopPricing } from './shop-pricing.mjs';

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
  published: boolean;
  featured: boolean;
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


const projects = projectArchive.projects as unknown as ProjectFull[];
const designs = catalogue.designs as unknown as Design[];
const allVariants = catalogue.variants as unknown as (ShopVariant & {sort_order:number})[];
const shop = catalogue.shop as unknown as ShopFixture[];
const byDesign = <T extends {design_id:string}>(rows:T[],id:string)=>rows.filter(r=>r.design_id===id);

export async function getSpaces(): Promise<Space[]> { return catalogue.spaces as Space[]; }
export async function getDesigns(opts: {spaceSlug?:string;featured?:boolean}={}):Promise<Design[]>{
 return designs.filter(d=>(!opts.featured||d.featured)&&(!opts.spaceSlug||d.space?.slug===opts.spaceSlug));
}
export async function getDesignBySlug(slug:string):Promise<DesignFull|null>{
 const d=designs.find(x=>x.slug===slug);if(!d)return null;
 return {...d,drawings:byDesign(designDetails.drawings,d.id),fixtures:byDesign(designDetails.fixtures,d.id),price_tiers:byDesign(designDetails.price_tiers,d.id),materials:byDesign(designDetails.materials,d.id),faq:byDesign(designDetails.faq,d.id)} as unknown as DesignFull;
}
// CMS is authoritative for published projects. Keep the one legacy-only
// Naiwala archive until it is migrated; do not resurrect unpublished CMS rows.
async function currentProjects(): Promise<ProjectFull[]> {
 const legacy = projects.filter(p=>p.slug==='naiwala-five-bathroom-construction');
 try {
  const db = createServerSupabase();
  const {data,error} = await db.from('lx_projects').select('id,slug,title,location,project_ref,area_label,design_id,duration_label,completed_label,story,client_requirements,estimate_label,before_image_url,after_image_url,video_url,episode_1_url,episode_2_url,rating,review_text,review_by,project_status,published,featured,created_at,lx_project_gallery(image_url,sort_order),lx_project_specifications(id,section,category,item_name,brand,model_code,specification,image_url,catalog_item_id,sort_order),lx_project_journey(stage,date_label,note,issue,fix,sort_order,image_urls)').eq('published',true);
  if(error || !data) throw new ProjectArchiveUnavailable('Public portfolio unavailable');
  const sorted = <T extends {sort_order:number}>(rows:T[])=>[...rows].sort((a,b)=>a.sort_order-b.sort_order);
  const live = data.filter(p=>p.project_status!=='proposed').map(row=>{
   const old=projects.find(p=>p.slug===row.slug);
   const {lx_project_gallery:gallery,lx_project_specifications:specifications,lx_project_journey:journey,...fields}=row;
   return {...fields,after_image_url:fields.after_image_url || old?.after_image_url || null,
    before_image_url:fields.before_image_url || old?.before_image_url || null,
    gallery:sorted(gallery ?? []),specifications:sorted(specifications ?? []),journey:sorted(journey ?? []),crew:old?.crew ?? [],design:old?.design ?? null} as ProjectFull;
  });
  return [...live,...legacy.filter(p=>!live.some(q=>q.slug===p.slug))];
 } catch (error) {
  console.error('Public portfolio read failed',error);
  return legacy;
 }
}
export async function getProjects(opts:{featured?:boolean;designId?:string}={}):Promise<LuxeProject[]>{
 return (await currentProjects()).filter(p=>p.published&&p.project_status!=='proposed'&&(!opts.featured||p.featured)&&(!opts.designId||p.design_id===opts.designId));
}
export async function getProjectGalleryImages():Promise<Map<string,string[]>>{
 return new Map((await currentProjects()).map(p=>[p.id,p.gallery.map(g=>g.image_url).filter(Boolean)]));
}
export class ProjectArchiveUnavailable extends Error {}
export async function getProjectBySlug(slug:string):Promise<ProjectFull|null>{
 const p=(await currentProjects()).find(p=>p.slug===slug&&p.published&&p.project_status!=='proposed');
 if(!p)return null;
 return {...p,story:publicProjectStory(p.story),duration_label:p.duration_label==='Complete bathroom renovation'?null:p.duration_label};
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


export async function getShopFixtures():Promise<ShopFixture[]>{
 return shop.map(p=>resolveShopPricing(p,allVariants.filter(v=>v.product_id===p.id&&v.active))) as ShopFixture[];
}
export async function getShopFixtureBySlug(slug:string):Promise<{product:ShopFixture;variants:ShopVariant[];usedInProjects:ShopProjectProof[]}|null>{
 const product=shop.find(p=>p.slug===slug);if(!product)return null;
 const variants=allVariants.filter(v=>v.product_id===product.id&&v.active);
 const usedInProjects=projects.filter(p=>p.published&&p.project_status==='completed'&&p.after_image_url&&p.specifications.some(s=>s.catalog_item_id===product.id)).slice(0,6).map(({slug,title,location,after_image_url})=>({slug,title,location,after_image_url}));
 return {product:resolveShopPricing(product,variants) as ShopFixture,variants,usedInProjects};
}
export async function getTeam(opts:{permanentOnly?:boolean}={}):Promise<TeamMember[]>{
 return (catalogue.team as TeamMember[]).filter(m=>!opts.permanentOnly||m.permanent);
}
export async function getProducts(opts:{featured?:boolean}={}):Promise<LuxeProduct[]>{
 return (catalogue.products as unknown as LuxeProduct[]).filter(p=>!opts.featured||p.featured);
}
export async function getProductBySlug(slug:string):Promise<LuxeProduct|null>{
 return (await getProducts()).find(p=>p.slug===slug)??null;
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
