import type { ProjectFull } from './luxe';
// Original handover photograph from the Nawala completed-photo archive (IMG_4384.HEIC).
const nawalaPhoto = '/images/projects/nawala/vanity-and-shower';

// Recovered from the previously published website source (commit 8faed0a).
// Missing photographs and details must be supplied from the owner's original
// archive; this is a partial reconstruction, not a database backup.
export const recoveredProjects: ProjectFull[] = [{
  id:'recovered-nawala',slug:'nawala-complete-bathroom-renovation',title:'Nawala Airbnb Bathroom Renovation',
  location:'Nawala',project_ref:null,area_label:null,design_id:null,duration_label:null,
  completed_label:'September 2026',project_status:'completed',featured:true,published:true,
  story:'A completed Airbnb bathroom renovation in Nawala. The previously published project record identifies Rocell tiles, Swiss Bathware and concealed plumbing, with a recorded two-day waterproofing flood test and final handover.',
  client_requirements:null,estimate_label:'LKR 1,881,000',
  before_image_url:null,
  after_image_url:`${nawalaPhoto}-1040.webp`,
  after_image_srcset:`${nawalaPhoto}-640.webp 640w, ${nawalaPhoto}-1040.webp 1040w`,
  after_image_alt:'Backlit mirror and timber vanity beside the glass shower partition in the finished Nawala bathroom.',
  video_url:null,episode_1_url:null,episode_2_url:null,
  rating:null,review_text:null,review_by:null,review_screenshot_url:null,
  specifications:[],gallery:[],journey:[],crew:[],
}];
