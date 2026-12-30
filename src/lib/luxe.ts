/* Projects are read live from Supabase. Designs, shop, team and articles are
   version-controlled static snapshots. */
import { createServerSupabase } from './supabase';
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
  created_at?: string; updated_at?: string;
  dimensions_label?: string | null; before_image_urls?: string[] | null;
  scope_items: string[]; exclusions: string[];
  challenges: { challenge: string; solution: string }[];
  warranty_items: { item: string; period: string; note?: string }[];
  layout: ProjectLayout | null; seo_description?: string | null;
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

/** Zones are drawn on the plan only when their measured position is recorded.
    x, y, w and h are percentages of the room. */
export interface ProjectLayout {
  length?: number; width?: number; unit?: string; note?: string; image_url?: string;
  zones?: { name: string; note?: string; x?: number; y?: number; w?: number; h?: number }[];
}
export interface ProjectGalleryImage {
  id: string; image_url: string; sort_order: number; caption: string | null;
  kind: 'existing' | 'before' | 'progress' | 'finished' | 'layout' | 'evidence';
  stage: string | null; taken_on: string | null; bathroom_label: string | null; alt_text?: string | null;
  width: number | null; height: number | null;
  variants: { large?: string; medium?: string; small?: string };
}
export interface ProjectTest {
  id: string; test_type: string;
  status: 'pending' | 'in_progress' | 'passed' | 'failed' | 'corrective_action_required' | 'not_applicable';
  bathroom_label: string | null; started_on: string | null; completed_on: string | null;
  method: string | null; measured_label: string | null; duration_label: string | null;
  acceptance_criteria: string | null; summary: string | null; sort_order: number;
}
export interface ProjectJourneyStage {
  id: string; entry_date: string | null; bathroom_label: string | null;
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
  tests: ProjectTest[];
  videos: ProjectVideo[];
}

export interface ProjectVideo {
  id: string; kind: 'finished' | 'design' | 'progress' | 'review'; youtube_id: string; is_short: boolean;
  title: string; thumbnail_url: string; cover_ref: string | null; bathroom_label: string | null; sort_order: number;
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
// The database is the only source of project content. There is deliberately no
// JSON fallback: an old snapshot must never override or resurrect a record.
const PROJECT_FIELDS='id,slug,title,location,project_ref,area_label,dimensions_label,design_id,duration_label,completed_label,story,client_requirements,estimate_label,before_image_url,before_image_urls,after_image_url,video_url,episode_1_url,episode_2_url,rating,review_text,review_by,review_screenshot_url,project_status,published,featured,created_at,updated_at,scope_items,exclusions,challenges,warranty_items,layout,seo_description,lx_project_gallery(id,source_ref,image_url,sort_order,caption,alt_text,kind,stage,taken_on,bathroom_label,width,height,variants),lx_project_specifications(id,section,category,item_name,brand,model_code,specification,image_url,catalog_item_id,sort_order),lx_project_journey(id,stage,date_label,entry_date,note,issue,fix,sort_order,image_urls,bathroom_label),lx_project_tests(id,test_type,status,bathroom_label,started_on,completed_on,method,measured_label,duration_label,acceptance_criteria,summary,sort_order),lx_project_crew(name,role,photo_url,tilershub_verified,sort_order),lx_project_videos(id,kind,youtube_id,is_short,title,thumbnail_url,cover_ref,bathroom_label,sort_order)';
const inOrder = <T extends {sort_order:number}>(rows:T[]|null)=>[...(rows ?? [])].sort((a,b)=>a.sort_order-b.sort_order);
export class ProjectsUnavailable extends Error {}

async function readProjects(slug?:string): Promise<ProjectFull[]> {
 let query = createServerSupabase().from('lx_projects').select(PROJECT_FIELDS).eq('published',true).neq('project_status','proposed');
 if(slug) query = query.eq('slug',slug);
 const {data,error} = await query.order('created_at',{ascending:false}).abortSignal(AbortSignal.timeout(8000));
 if(error || !data) { console.error('Project read failed',error?.message); throw new ProjectsUnavailable('Projects are temporarily unavailable'); }
 return (data as any[]).map(({lx_project_gallery,lx_project_specifications,lx_project_journey,lx_project_tests,lx_project_crew,lx_project_videos,...row})=>({
  ...row,story:publicProjectStory(row.story),
  gallery:inOrder(lx_project_gallery),specifications:inOrder(lx_project_specifications),journey:inOrder(lx_project_journey),tests:inOrder(lx_project_tests),crew:inOrder(lx_project_crew),videos:inOrder(lx_project_videos),
 })) as ProjectFull[];
}

/** Always current. Throws ProjectsUnavailable when the database cannot be read. */
/** Sort by documented completion, never publication or edit time.
 * Month-only records keep their actual display precision; the first day is
 * used internally as a conservative sort key. Multi-phase labels use the last
 * recorded completion. Undated projects follow all dated ones.
 */
export function completionSortKey(label: string | null | undefined): number {
 const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
 const values: number[] = [];
 const record = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) values.push(date.getTime());
 };
 const value = label ?? '';
 for (const m of value.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) record(Number(m[1]),Number(m[2]),Number(m[3]));
 for (const m of value.matchAll(/\b(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/gi)) record(Number(m[3]),months.indexOf(m[2].toLowerCase())+1,Number(m[1] ?? 1));
 return values.length ? Math.max(...values) : Number.NEGATIVE_INFINITY;
}
export function compareCompletedProjects(a: LuxeProject, b: LuxeProject): number {
 const left = completionSortKey(a.completed_label), right = completionSortKey(b.completed_label);
 return left === right ? a.slug.localeCompare(b.slug) : left > right ? -1 : 1;
}

export const getProjects = async ():Promise<ProjectFull[]> => listed(await readProjects());
// Acceptance-test records are reachable by direct link only, never listed.
const listed = (rows:ProjectFull[]) => rows.filter(p=>!p.slug.startsWith('test-'));
export async function getProjectBySlug(slug:string):Promise<ProjectFull|null>{
 const p=(await readProjects(slug))[0];
 return p ? {...p,duration_label:p.duration_label==='Complete bathroom renovation'?null:p.duration_label} : null;
}
/** Up to 60 seconds old, so a visitor does not wait for the database on every
    page. Never stores a missing record. `fresh` skips the copy: publishing
    checks ask for it (?verify=) and must see the live record. */
async function shortCache<T>(name:string,read:()=>Promise<T>,fresh=false):Promise<T>{
 const cache=(globalThis as any).caches?.default, key='https://luxehome.lk/__cache/'+name;
 if(!fresh) { const hit=await cache?.match(key).catch(()=>null); if(hit) return await hit.json(); }
 const value=await read();
 if(value) await cache?.put(key,new Response(JSON.stringify(value),{headers:{'cache-control':'max-age=60','content-type':'application/json'}})).catch(()=>{});
 return value;
}
export const getProjectsFast=(fresh=false):Promise<ProjectFull[]>=>shortCache('projects-v2',getProjects,fresh);
export const getProjectFast=(slug:string,fresh=false):Promise<ProjectFull|null>=>shortCache('project-v2/'+encodeURIComponent(slug),()=>getProjectBySlug(slug),fresh);
/** For marketing pages: empty rather than an error when the database is
    unavailable, so the page itself still loads. */
export async function getProjectsForMarketing():Promise<ProjectFull[]>{
 try { return await getProjectsFast(); } catch { return []; }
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


export async function getShopFixtures():Promise<ShopFixture[]>{
 return shop.map(p=>resolveShopPricing(p,allVariants.filter(v=>v.product_id===p.id&&v.active))) as ShopFixture[];
}
export async function getShopFixtureBySlug(slug:string):Promise<{product:ShopFixture;variants:ShopVariant[]}|null>{
 const product=shop.find(p=>p.slug===slug);if(!product)return null;
 const variants=allVariants.filter(v=>v.product_id===product.id&&v.active);
 return {product:resolveShopPricing(product,variants) as ShopFixture,variants};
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
