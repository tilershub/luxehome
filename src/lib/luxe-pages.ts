import { PROJECT_INITIATION, SITE_VISIT_PRICE } from './luxe-config';

export interface PublicInfoPage {
  slug: string; eyebrow: string; title: string; lead: string;
  cards: Array<{ title: string; copy: string }>;
}

/** Shared scope answers used in service, pricing and booking pages. */
export const SCOPE_GUIDE_URL = '/blog/what-is-included-in-1-5-million-bathroom-renovation';
export const RENOVATION_SCOPE_FAQ = [
  { title: 'Is LKR 1.5 million a fixed renovation price?', copy: 'No. LKR 1.5 million is our average project price. The final price can be lower or higher based on room size, site conditions, selected materials and approved scope.' },
  { title: 'What does a complete bathroom renovation typically include?', copy: 'The agreed scope typically includes design, demolition and civil work, plumbing, electrical work, waterproofing, wall and floor tiling, bathware, vanity and mirror, shower glass, ceiling, lighting, installation and finishing. Your written quotation confirms the exact inclusions.' },
  { title: 'Are materials and installation labour included?', copy: 'A complete renovation quotation typically includes agreed materials, fixtures and installation labour. Any client-supplied items, allowances or exclusions are clearly identified in the written quotation.' },
  { title: 'Can I choose different fixtures or supply my own tiles?', copy: 'Yes, subject to compatibility and the agreed quotation. Premium or concealed fixtures, custom cabinetry and client-supplied products may change the price or warranty responsibilities.' },
  { title: 'How do you check plumbing and waterproofing quality?', copy: 'The supply system is pressure-tested before concealment and the waterproofing is flood-tested before tiling, following the specified system and agreed inspection procedure.' },
  { title: 'What can change the final quotation?', copy: 'Room dimensions, hidden damage, layout changes, concealed fittings, bathtubs, door or window replacements and premium finishes can affect the price. Additional work requires written approval.' },
];
export const OVERSEAS_RENOVATION_FAQ = [
  { title: 'Can I renovate my Sri Lankan bathroom while living abroad?', copy: 'Yes, subject to the project location and access. Agree a local representative if needed and confirm how layouts, selections and progress updates will be approved.' },
  { title: 'How can I check work from overseas?', copy: 'Agree a schedule for progress photos, key inspections and approvals before work starts. Plumbing pressure testing, flood testing and final handover checks can be documented.' },
];

/** Shared answers for the free enquiry, site visit and confirmed renovation. */
export const PROJECT_INITIATION_FAQ: Array<{ title: string; copy: string }> = [
  { title: `What is free, and what costs ${SITE_VISIT_PRICE}?`, copy: `Your first phone or WhatsApp conversation is free. ${PROJECT_INITIATION.copy} Sending an enquiry does not book a paid visit.` },
  { title: 'When is the 3D design prepared?', copy: `${PROJECT_INITIATION.design} We do not offer it as a standalone service.` },
  { title: 'Can we discuss the budget first?', copy: 'Yes. We discuss your requirements and an initial investment range before you book a site visit. Our average project price is LKR 1.5 million; the actual quotation depends on the site, scope and finishes.' },
  { title: 'What if the project has several bathrooms?', copy: PROJECT_INITIATION.multipleBathrooms },
  { title: 'How are quality and warranties protected?', copy: 'The proposal records materials, brands, scope and applicable warranties. Plumbing pressure testing, waterproofing flood testing and final inspection are checked before handover. BathSpace workmanship is covered for 24 months, with a 30-day snagging review; manufacturer and supplier warranties follow their separate written terms.' },
];

export const PUBLIC_INFO_PAGES: PublicInfoPage[] = [
  {
    slug: 'how-it-works',
    eyebrow: 'From first request to final clean',
    title: 'Six stages. One responsible team.',
    lead: 'Every stage is documented, approved and communicated before the next begins.',
    cards: [
      { title: '01 · Tell us about your project', copy: 'Share your name, WhatsApp number, property town and bathroom count. Photos and timing can follow on WhatsApp.' },
      { title: '02 · Discuss your requirements', copy: 'We discuss your requirements and budget by phone or WhatsApp, with no charge for the first conversation.' },
      { title: `03 · Book the ${SITE_VISIT_PRICE} site visit`, copy: PROJECT_INITIATION.copy },
      { title: '04 · Confirm the renovation and plan the finishes', copy: PROJECT_INITIATION.design },
      { title: '05 · Construction', copy: 'Our team coordinates the agreed work and shares progress and quality checks through WhatsApp.' },
      { title: '06 · Clean & handover', copy: 'We test, inspect, clean and hand over the completed space with its warranty record.' },
    ],
  },
  { slug:'bathroom-renovation', eyebrow:'BathSpace', title:'Complete bathroom renovation.', lead:'One complete wet-area project—planned, coordinated and delivered from the existing room to final handover.', cards:[{title:'Start with the real room',copy:'We assess the existing bathroom, access, services, drainage, layout, timing and realistic investment before resolving the project.'},{title:'Designed for the actual site',copy:'Layouts, drawings, finishes and fixtures are developed around the measured room and approved requirements.'},{title:'One accountable team',copy:'Civil, plumbing, electrical, waterproofing, tiling, ceiling, joinery, glass and finishing are coordinated together.'}] },
  { slug:'materials-brands', eyebrow:'Materials & brands', title:'Known products. Written specifications.', lead:'We specify brands and construction systems openly so clients know what is going into their home.', cards:[{title:'Waterproofing',copy:'Tokyo Super 2K waterproofing with the preparation, application and testing method documented.'},{title:'Tile installation',copy:'Swisstek adhesive and grout selected for the tile, substrate and room condition.'},{title:'Plumbing',copy:'S-lon pipes and accessories with supply, waste and drainage routes documented.'},{title:'Electrical',copy:'ACL wiring and cables with points, circuits and switching resolved before finishes.'},{title:'Finishes',copy:'Swiss Bathware, Rocell, iPanel, tempered glass, Eco Board and 5mm mirrors—with alternatives approved before purchase.'}] },
  { slug:'pricing-guide', eyebrow:'Investment clarity', title:'Know your investment before construction.', lead:'Our average complete bathroom renovation price is LKR 1.5 million per bathroom. Your quotation may be lower or higher depending on size, site work, finishes and fixtures. We prepare a quotation after the site visit.', cards:[{title:'Average project price · LKR 1.5M',copy:'A complete renovation typically includes coordinated construction, plumbing, electrical work, waterproofing, tiling, fixtures and finishing, subject to the actual room and approved scope.'},{title:'What changes the investment',copy:'Bathroom size, existing damage, plumbing relocation, concealed systems, tile and fixture selection, vanity, mirror, shower glass, access and structural work can materially change the final price.'},{title:'Why bathroom renovation quotations vary',copy:'Compare the scope before comparing prices. A cosmetic refresh may retain existing plumbing and layout, while a complete renovation may include demolition, new plumbing, electrical work, waterproofing, tiling, bathware, glass and ceiling finishes. Check named materials and fixtures, labour, quality inspections, exclusions and written warranty terms before choosing a contractor.'},{title:'From site visit to confirmed renovation',copy:`Start with a free conversation. ${PROJECT_INITIATION.copy} ${PROJECT_INITIATION.design}`}] },
  {
    slug: 'warranty-aftercare',
    eyebrow: 'Warranty & aftercare',
    title: 'Our responsibility continues after handover.',
    lead: 'Our standard workmanship baseline is 24 months from documented handover. Longer plumbing or waterproofing cover applies only when specified in your accepted project proposal or handover warranty schedule. Product and supplier warranties follow their own written terms.',
    cards: [
      { title: '24-month workmanship warranty', copy: 'Covers eligible defects in BathSpace by LUXEhome waterproofing, internal plumbing, bathroom electrical connections, tiling, ceiling and fixture-installation workmanship within the agreed written scope.' },
      { title: '30-day handover review', copy: 'Report completion or snagging items during the first 30 days so they can be assessed and corrected where covered. This review does not shorten the 24-month workmanship period.' },
      { title: 'Product warranties', copy: 'Bathware, tapware, lights, accessories and other supplied products follow the selected manufacturer’s written warranty, supported by the available invoice or warranty card.' },
      { title: 'Supplier-backed systems', copy: 'A longer or category-specific warranty applies when it is expressly recorded in the accepted BathSpace project proposal or handover warranty schedule. Where the longer cover is supplier-backed, the supplier’s registration and written terms also apply.' },
      { title: 'If something goes wrong', copy: 'Send the project reference, photos or video and a clear description through WhatsApp, and provide reasonable access for assessment.' },
      { title: 'Our response', copy: 'We assess whether the concern is covered, arrange an inspection when necessary and document the agreed resolution.' },
    ],
  },
  { slug:'team', eyebrow:'The people responsible', title:'A permanent core. Verified specialists.', lead:'Every project has clear ownership from client communication through procurement, site quality and handover.', cards:[{title:'Design & Client Experience',copy:'Guides the brief, design selection and approvals.'},{title:'Project Manager',copy:'Coordinates procurement, programme and specialist teams.'},{title:'Quality Supervisor',copy:'Checks critical construction stages before work proceeds.'},{title:'Specialist trade teams',copy:'Specialists selected for the work, experience and project location; verification status is recorded where applicable.'}] },
  { slug:'faq', eyebrow:'Questions, answered honestly', title:'Before design. Before construction.', lead:'Clear answers help clients make better decisions and help projects start correctly.', cards:[...PROJECT_INITIATION_FAQ,...RENOVATION_SCOPE_FAQ,{title:'Do I need to know my bathroom size?',copy:'No. You do not need measurements to enquire. You can share approximate dimensions or photographs later on WhatsApp, and we measure the room during the paid site visit.'},{title:'Can I change fixtures and colours?',copy:'Yes, while protecting technical performance, design consistency and budget clarity.'},{title:'Do you work outside Colombo?',copy:'Yes, subject to location, complete-project scope and application review.'},{title:'How long does a renovation take?',copy:'A typical bathroom programme is around six weeks; the actual programme depends on site condition, scope and procurement.'}] },
  { slug:'terms', eyebrow:'Legal', title:'Terms & conditions.', lead:'The terms governing quotations, approvals, variations, construction and handover.', cards:[{title:'Quotations',copy:'Validity, scope, assumptions, exclusions and changes must be documented.'},{title:'Client responsibilities',copy:'Access, approvals, utilities, timely decisions and agreed payments.'},{title:'Variations',copy:'Additional or changed work requires written approval and may affect cost and time.'},{title:'Handover',copy:'Completion, defects review, care instructions and warranty commencement.'}] },
  {
    slug: 'warranty-terms',
    eyebrow: 'Legal',
    title: 'Warranty terms.',
    lead: 'The general BathSpace workmanship baseline is 24 months from documented handover, except where a signed project-specific warranty schedule provides longer cover. Manufacturer and supplier warranties are separate and follow their written terms.',
    cards: [
      { title: 'Workmanship cover · 24 months', copy: 'Covers eligible defects caused by BathSpace by LUXEhome workmanship within the agreed written construction scope. The period begins on the documented handover date.' },
      { title: 'Handover review · 30 days', copy: 'Completion and snagging items should be reported during the first 30 days. This review is additional aftercare and does not reduce the 24-month workmanship period.' },
      { title: 'Manufacturer product cover', copy: 'Manufacturing defects in bathware, tapware, lighting, accessories and other products are handled under the selected manufacturer’s terms, exclusions and proof-of-purchase requirements.' },
      { title: 'Supplier-backed system cover', copy: 'Longer or category-specific cover applies when expressly recorded in the accepted project agreement or issued handover warranty schedule. If that cover is provided by a supplier, it is subject to the supplier’s written registration and terms.' },
      { title: 'Client-supplied products', copy: 'BathSpace by LUXEhome covers only its eligible installation workmanship. The client or original supplier remains responsible for defects in client-supplied products.' },
      { title: 'Not covered', copy: 'Misuse, accidental damage, normal wear, routine maintenance or cosmetic discolouration, blockages arising after handover, abnormal water pressure or water quality, building movement, third-party alteration and matters outside the written scope are not covered.' },
      { title: 'Reporting and assessment', copy: 'Provide the project reference, clear evidence and reasonable site access. BathSpace by LUXEhome will assess the cause and confirm whether repair is covered before work is arranged.' },
      { title: 'Effective policy', copy: 'This page describes the general workmanship baseline for proposals issued on or after 8 August 2026. Any specific, longer warranty expressly agreed in a client’s accepted proposal or issued handover certificate remains valid for that project. Earlier accepted agreements retain their own written warranty schedules.' },
    ],
  },
  {
    slug: 'payment-cancellation',
    eyebrow: 'Payment terms',
    title: 'Clear payments, tied to visible progress.',
    lead: 'Your initial phone or WhatsApp conversation is free. The site visit includes a layout plan and quotation. If you confirm the renovation, construction payments follow the milestones in your written agreement.',
    cards: [
      {
        title: `After consultation · ${SITE_VISIT_PRICE} site visit`,
        copy: `${PROJECT_INITIATION.copy} ${PROJECT_INITIATION.design}`,
      },
      {
        title: '01 · Construction commencement · 50%',
        copy: 'The first construction payment is 50% of the final agreed contract value. Once the agreement is signed and the cleared balance of this payment is received, procurement and mobilisation begin. On-site work starts within seven working days, subject to approved selections, site access and the agreed commencement date.',
      },
      {
        title: '02 · Waterproofing milestone · 20%',
        copy: 'This payment is due when the waterproofing application is complete and the bathroom is ready for flood testing. The 20% is collected before the flood test begins. If testing identifies an issue, BathSpace corrects and retests the waterproofing without an additional charge. Tiling begins only after the flood test passes.',
      },
      {
        title: '03 · Tiling milestone · 10%',
        copy: 'This payment is due after the contracted bathroom tiling and grouting work is completed.',
      },
      {
        title: '04 · Fixtures milestone · 10%',
        copy: 'This payment is due after the ceiling, lighting, bathware, tapware, vanity, mirror and bathroom accessories included in the contract are installed.',
      },
      {
        title: '05 · Final completion · 10%',
        copy: 'The final payment is due after the shower cubicle, final testing, agreed snag corrections and cleaning are completed and the bathroom is ready for handover.',
      },
      {
        title: 'Example · LKR 1,500,000 bathroom',
        copy: 'The 50% commencement amount is LKR 750,000. The remaining payments are LKR 300,000 at waterproofing, followed by LKR 150,000 at tiling, LKR 150,000 at fixtures and LKR 150,000 at final completion. The total remains LKR 1,500,000.',
      },
      {
        title: 'Several bathrooms',
        copy: 'Tell us about all the bathrooms when you enquire. Your written agreement sets out how the construction milestones apply to each agreed phase.',
      },
      {
        title: 'Changes, cancellation or delay',
        copy: 'Changes to the approved scope require written agreement and may affect the price and programme. Cancellation, delayed selections, unavailable site access or overdue payments are assessed against completed work, ordered materials, supplier commitments and documented costs, and may move the project dates or pause work.',
      },
    ],
  },
];
