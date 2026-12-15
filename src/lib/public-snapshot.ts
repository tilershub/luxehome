import raw from '../data/public-content.json';
import type { ProjectFull } from './luxe';
import type { JournalPost } from './luxe-blog';

export const publicSnapshot = raw as unknown as {
  version: number; complete: boolean; exportedAt: string | null;
  projects: ProjectFull[]; posts: JournalPost[];
  pages: Array<{ slug: string; title: string; eyebrow: string; lead: string; seo_title: string; meta_description: string; og_image: string }>;
};
export function requirePublicSnapshot() {
  if (!publicSnapshot.complete) throw new Error('Public content migration is incomplete; recover the original project archive before deploying.');
  return publicSnapshot;
}
