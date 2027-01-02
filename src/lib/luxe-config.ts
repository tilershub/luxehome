/* ============================================================
   LUXEhome catalogue — shared configuration
   ============================================================ */

/** The one place the WhatsApp number lives. */
export const YOUTUBE_URL = 'https://www.youtube.com/@BathSpace';
export const WHATSAPP_NUMBER = '94774503744';

/** GA4 properties tagged on every public page through LuxeLayout. Each entry
    gets its own gtag config call, so add an ID here to tag a second property. */
export const GA_MEASUREMENT_IDS = ['G-XKXFPFS3VN'];

export function waLink(message: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/** "LKR 2.06M" — the bare amount, without the "From" prefix. */
export function lkrM(rupees: number): string {
  const millions = rupees / 1_000_000;
  const label = millions >= 10 ? millions.toFixed(0) : (Math.round(millions * 1000) / 1000).toString();
  return `LKR ${label}M`;
}

/** "From LKR X M" — store rupees in DB, format in UI. */
export function formatLKRM(rupees: number): string {
  const millions = rupees / 1_000_000;
  // Preserve exact catalogue prices down to LKR 1,000 (for example 2.175M)
  // without adding trailing zeroes to round figures such as 1M or 1.6M.
  const label = millions >= 10 ? millions.toFixed(0) : (Math.round(millions * 1000) / 1000).toString();
  return `From LKR ${label}M`;
}

export const SITE_URL = 'https://luxehome.lk';

/** Social crawlers cannot resolve a relative path — "/images/x.jpg" is simply
    dropped, and the share falls back to no image at all. Every og:image must
    be absolute. */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Areas are numeric in Postgres and come back as strings ("3.50"), so render
    them without trailing zeros: 3.5 m², 5 m², 5.3 m². */
export function formatArea(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : String(value);
}

/* Image delivery through Cloudflare's transformation endpoint.

   CMS images are stored once, at up to 2200px, so every page used to download
   the full original however small it rendered — the previous helper only
   rewrote Cloudinary URLs and silently passed Supabase Storage through
   untouched, which is every image the CMS produces. Asking for a width here
   is what actually makes that width apply.

   The URL stays relative so it resolves on any host the site is served from.
   `height` is for slots that crop to a fixed box: without it the source keeps
   its own aspect ratio and CSS does the cropping, which can hand `object-fit`
   too few pixels to fill a taller frame. */
export function imageUrl(
  url: string | null | undefined,
  width?: number,
  height?: number,
): string {
  if (!url) return '';
  // No width means the caller wants the original untouched.
  if (!width) return url;
  // The live zone currently rejects image transforms. Do not make visitors
  // wait for a failed request before the browser falls back to the source.
  // Enable only after Cloudflare image resizing and allowed origins are ready.
  if (import.meta.env.PUBLIC_CF_IMAGE_TRANSFORMS !== 'true') return url;
  // Already transformed, or a source Cloudflare cannot fetch (data:/blob:
  // previews in the admin, bare filenames).
  if (url.includes('/cdn-cgi/image/') || !/^(https?:\/\/|\/)/i.test(url)) return url;
  const fit = height ? `,height=${height},fit=cover` : ',fit=scale-down';
  const options = `width=${width},quality=80,format=auto${fit}`;
  // A leading slash would produce a double slash after the options segment.
  return `/cdn-cgi/image/${options}/${url.replace(/^\//, '')}`;
}

/** Fixture category presets per space (admin dropdown suggestions;
    free text is always allowed). Keys = lx_spaces.slug. */
export const FIXTURE_CATEGORIES: Record<string, string[]> = {
  // Ordered the way clients actually look through a bathroom. This order also
  // sequences the fixture schedule on the design page when sort_order is unset.
  bathrooms: [
    'Water Closet', 'Bidet Spray', 'Paper Holder',
    'Wash Basin', 'Basin Mixer / Tap',
    'Shower', 'Angle Valve', 'Accessories',
    'Gully Cover', 'Magic Hose', 'Flexible Hose', 'Magic Bend',
    'Mirror', 'Vanity Cupboard', 'Shower Cubicle',
    'Water Heater', 'Exhaust Fan', 'Light Fixtures',
    'Door', 'Window', 'Other',
  ],

  kitchens: [
    'Tile', 'Pantry Cupboards', 'Countertop', 'Sink & Tap', 'Hob & Hood',
    'Backsplash', 'Ceiling', 'Light Fixtures', 'Accessories', 'Door', 'Window', 'Other',
  ],
  staircases: [
    'Steps & Treads', 'Railing & Balustrade', 'Handrail', 'Cladding / Tile',
    'Light Fixtures', 'Landing', 'Other',
  ],
  floors: [
    'Tile / Material', 'Skirting', 'Waterproofing', 'Floor Preparation',
    'Transitions & Trims', 'Other',
  ],
};

/** Material and surface presets used by the admin checklist. These are
    intentionally category-only: the exact brand, item and finish must be
    confirmed for each design before the row appears on the public page. */
export const MATERIAL_CATEGORIES: Record<string, string[]> = {
  bathrooms: [
    'Wall Tiles', 'Floor Tiles', 'Tile Adhesive', 'Grout',
    'Waterproofing System', 'Plumbing Pipes & Fittings',
    'Electrical Wiring & Cables', 'Ceiling System / Finish',
    'Paint / Coating', 'Vanity Material / Finish', 'Niche Finish',
    'Shower Glass & Hardware Finish', 'Silicone & Sealants',
    'Door & Window Finish', 'Other',
  ],
  kitchens: [
    'Floor Tiles', 'Wall Tiles / Backsplash', 'Pantry Material & Finish',
    'Countertop', 'Tile Adhesive', 'Grout', 'Waterproofing System',
    'Plumbing Pipes & Fittings', 'Electrical Wiring & Cables',
    'Ceiling System / Finish', 'Paint / Coating', 'Silicone & Sealants',
    'Other',
  ],
  staircases: [
    'Step / Tread Material', 'Riser Finish', 'Skirting',
    'Railing & Handrail Finish', 'Adhesive', 'Grout',
    'Lighting Finish', 'Paint / Coating', 'Sealants', 'Other',
  ],
  floors: [
    'Floor Tile / Material', 'Skirting', 'Tile Adhesive', 'Grout',
    'Floor Preparation', 'Waterproofing System',
    'Transitions & Trims', 'Sealants', 'Other',
  ],
};

/** Default construction materials inserted when admin creates a design. */
export const DEFAULT_MATERIALS: Array<{ category: string; brand: string; item: string }> = [
  { category: 'Tile Adhesive',  brand: 'Swisstek',       item: 'Tile Adhesive' },
  { category: 'Grout',          brand: 'Swisstek',       item: 'Grout' },
  { category: 'Pipes',          brand: 'S-lon',          item: 'Pipes & Accessories' },
  { category: 'Waterproofing',  brand: 'Tokyo Super 2K', item: 'Waterproofing' },
  { category: 'Wiring',         brand: 'ACL',            item: 'Wiring & Cables' },
];

/** Journey stages pre-seeded into every new project in admin. */
export const DEFAULT_JOURNEY_STAGES = [
  'Project initiation', 'Site consultation', 'Proposal & approval',
  'Work begins', 'Construction', 'Clean & handover',
];

/** The four technical drawings are one shared set, sampled for a 2.5 m × 2 m
    room. They are not uploaded per design — every design file is drawn to the
    same conventions, so the samples on every design page are identical. */
export const STANDARD_DRAWINGS = [
  { kind: 'civil',          label: 'Civil Drawing',           tag: 'Plan & levels',      image: '/images/drawings/civil.webp' },
  { kind: 'supply_water',   label: 'Water Supply Layout',     tag: 'Plumbing',           image: '/images/drawings/supply-water.webp' },
  { kind: 'waste_drainage', label: 'Waste & Drainage Layout', tag: 'Plumbing',           image: '/images/drawings/waste-drainage.webp' },
  { kind: 'electrical',     label: 'Electrical Layout',       tag: 'Points & lighting',  image: '/images/drawings/electrical.webp' },
] as const;

/** Current enquiry and site-visit terms, shared by public pages. */
const SITE_VISIT_AMOUNT = 10_000;
export const SITE_VISIT_PRICE = `LKR ${SITE_VISIT_AMOUNT.toLocaleString('en-LK')}`;

export const PROJECT_CONSULTATION = {
  title: 'Free initial conversation',
  copy: 'Talk with us by phone or WhatsApp about your location, requirements, timing and budget.',
  price: 'No fee',
  qualification: 'We confirm your location, visit scope and appointment with you before payment.',
  includes: ['Your requirements and preferred style', 'Project location and timing', 'An initial investment range', 'The next steps and site-visit scope'],
} as const;

export const PROJECT_INITIATION = {
  amount: SITE_VISIT_AMOUNT,
  title: 'Site visit, layout & quotation',
  copy: `The ${SITE_VISIT_PRICE} site visit includes measurements, a layout plan and a renovation quotation.`,
  design: 'After you confirm your renovation, BathSpace includes a 3D design and a video walkthrough at no extra charge.',
  includes: ['Site visit and measurements', 'Layout plan', 'Renovation quotation'],
  multipleBathrooms: 'Tell us about all the bathrooms when you enquire so we can confirm the visit scope with you.',
} as const;

/** The BathSpace construction system every bathroom follows.
    The dedicated page renders these in full; the BuildProcess highlight on the
    home and design pages renders just the titles, so the two cannot drift. */
export const BUILD_STAGES: Array<{
  n: string; title: string; lead: string; points?: string[]; close?: string;
}> = [
  {
    n: '01', title: 'Site Consultation & Measurements',
    lead: 'We inspect your home, understand your requirements, take precise measurements, and identify technical requirements before any design work begins.',
  },
  {
    n: '02', title: 'Design & Planning',
    lead: 'After confirmation, we include a free 3D design and video walkthrough. We also prepare the following technical drawings and schedules.',
    points: ['Plumbing layout', 'Electrical layout', 'Tile layout', 'Ceiling layout', 'Material schedule'],
    close: 'Everything is finalised before construction starts.',
  },
  {
    n: '03', title: 'Material Procurement',
    lead: 'Premium materials are sourced and quality checked.',
    close: 'We carefully schedule deliveries so every stage has the correct materials at the right time.',
  },
  {
    n: '04', title: 'Site Protection & Preparation',
    lead: 'Your home is protected before work begins.',
    points: ['Floor protection', 'Dust control', 'Material storage', 'Safety setup'],
  },
  {
    n: '05', title: 'Demolition & Civil Works',
    lead: 'Existing finishes are removed safely. This stage includes:',
    points: ['Demolition', 'Debris removal', 'Floor correction', 'Wall plastering', 'Dummy walls', 'Structural modifications'],
  },
  {
    n: '06', title: 'Plumbing & Electrical',
    lead: 'Hidden systems are installed before surfaces are closed. Including:',
    points: ['Water supply', 'Drainage', 'Hot water lines', 'Electrical wiring', 'Lighting preparation', 'Exhaust preparation'],
    close: 'We pressure-test the water supply lines before concealing them.',
  },
  {
    n: '07', title: 'Premium Waterproofing',
    lead: 'We prepare the floor, walls and junctions before applying the two-component waterproofing system.',
    points: ['Inspect edges and form a smooth curve with construction grout where walls meet the floor', 'Reinforce areas prone to cracking with fibre mesh', 'Seal around pipe penetrations', 'Apply two-component waterproofing to the floor and up the walls to 1 metre in dry areas and 7 feet in wet areas', 'Carry out a 24–48 hour flood test'],
    close: 'Only after passing the flood test does tiling begin.',
  },
  {
    n: '08', title: 'Precision Tiling',
    lead: 'Large-format tile installation using professional techniques.',
    points: ['Laser alignment', 'Tile levelling system', 'Premium adhesive', 'Precision cutting', 'Premium grout', 'Silicone finishing'],
    close: 'Every tile is installed for perfect alignment and long-term durability.',
  },
  {
    n: '09', title: 'Ceiling & Lighting',
    lead: 'We complete the architectural finishes. Including:',
    points: ['Ceiling installation', 'Painting', 'LED lighting', 'Ambient lighting', 'Ventilation', 'Switches & sockets'],
  },
  {
    n: '10', title: 'Fixture Installation',
    lead: 'Premium bathroom fixtures are installed. Including:',
    points: ['Vanity', 'Basin', 'Water closet', 'Shower system', 'Shower cubicle', 'Mirror', 'Accessories'],
    close: 'Everything is levelled, sealed, and tested.',
  },
  {
    n: '11', title: 'Final Quality Inspection',
    lead: 'Before handover, every bathroom goes through our internal quality checklist. We inspect:',
    points: ['Waterproofing', 'Tile alignment', 'Grouting', 'Silicone', 'Plumbing', 'Electrical', 'Water pressure', 'Drainage', 'Cleaning', 'Finish quality'],
  },
  {
    n: '12', title: 'Handover & Warranty',
    lead: 'Your bathroom is professionally cleaned and handed over. You’ll receive:',
    points: ['Project walkthrough', 'Maintenance guidance', 'Warranty information', 'Care instructions'],
  },
];

/** Why homeowners choose LUXEhome — shown under the construction system. */
export const WHY_LUXEHOME = [
  'Professional planning before construction',
  'Technical drawings for every project',
  'Premium waterproofing system',
  'Precision workmanship',
  'High-quality materials',
  'Dedicated project management',
  'Strict quality inspections',
  'Clean, organised worksites',
  'Transparent communication',
  'Workmanship warranty',
];

/** LUXEhome's workmanship promise is kept separate from third-party product
    and supplier warranties. These labels are the public single source of truth. */
export const COVER = { plumbing: '10 years', waterproofing: '10 years', workmanship: '3 years' } as const;
export const WARRANTY_SUMMARY = `BathSpace covers plumbing work for ${COVER.plumbing}, waterproofing for ${COVER.waterproofing} and overall workmanship for ${COVER.workmanship} from documented handover.`;
export const WARRANTY_SCHEDULE: Array<{ item: string; period: string }> = [
  { item: 'Overall BathSpace workmanship', period: COVER.workmanship },
  { item: 'Plumbing work', period: COVER.plumbing },
  { item: 'Waterproofing', period: COVER.waterproofing },
  { item: 'Handover snag review',    period: '30 days' },
  { item: 'Product warranties',      period: 'Manufacturer terms' },
  { item: 'Supplier-backed systems', period: 'Written per project' },
];

/** Brands strip for home / landing pages. */
export const BRAND_STRIP = [
  'Swiss Bathware', 'Rocell', 'Swisstek', 'S-lon', 'Tokyo Super 2K',
  'ACL', 'iPanel', '10mm Malaysian Tempered Glass', 'Eco Board', '5mm Mirrors',
];

/** Whole-house planner multipliers (editable in one place). */
export const PLANNER = {
  collections: {
    flora:    { label: 'Level 1 · Flora',        basePrice: 1_000_000 },
    island:   { label: 'Level 2 · Island',       basePrice: 1_394_000 },
    heritage: { label: 'Level 3 · Heritage',     basePrice: 1_767_000 },
    gems:     { label: 'Level 4 · Ceylon Gems',  basePrice: null },
  },
  /** Size multipliers applied to a collection's base price. */
  sizeMultipliers: {
    compact:  { label: 'Compact (under 4 m²)', factor: 1.0 },
    standard: { label: 'Standard (4–6 m²)',    factor: 1.15 },
    large:    { label: 'Large (6 m²+)',        factor: 1.35 },
  },
} as const;

/** File completeness checks for the legacy admin designs list (7 checks). */
export const COMPLETENESS_CHECKS = [
  { key: 'drawings',  label: '5 room images' },
  { key: 'video',     label: '3D video' },
  { key: 'pricing',   label: '3 size prices' },
  { key: 'fixtures',  label: '≥5 fixtures' },
  { key: 'materials', label: '≥4 materials' },
  { key: 'workflow',  label: 'workflow note' },
  { key: 'faq',       label: '≥1 FAQ' },
] as const;
