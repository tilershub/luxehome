/* Phone-size copies of project photographs. Published photos are stored as
   -small (480), -medium (960) and -large (1600); archive photos have the
   copies made by scripts/make-photo-sizes.py. Any other URL is left alone. */
const LIVE = /^((?:https:\/\/luxehome\.lk)?\/media\/projects\/.+)-large\.webp$/;
const ARCHIVE = /^(?:https:\/\/luxehome\.lk)?\/archive\/media\/([0-9a-f]{64})\.webp$/;

/** @param {string | null | undefined} url */
export function photoSizes(url) {
  if (!url) return null;
  const live = LIVE.exec(url), archive = ARCHIVE.exec(url);
  const [small, medium, share] = live
    ? [`${live[1]}-small.webp`, `${live[1]}-medium.webp`, `${live[1]}-medium.webp`]
    : archive
      ? [`/archive/media/${archive[1]}-480.webp`, `/archive/media/${archive[1]}-960.webp`, `/archive/media/share/${archive[1]}.jpg`]
      : [null, null, null];
  if (!small) return { small: url, medium: url, share: url, srcset: undefined };
  return { small, medium, share, srcset: `${small} 480w, ${medium} 960w, ${url} 1600w` };
}

/** Picture for WhatsApp and Facebook previews: small enough to be shown.
    @param {string | null | undefined} url */
export const shareImage = (url) => photoSizes(url)?.share ?? undefined;

/** Card cover: the finished photo, else the original condition, else the
    newest published site photo.
    @param {any} project
    @returns {string | null} */
export function projectCover(project) {
  if (project.after_image_url || project.before_image_url) return project.after_image_url || project.before_image_url;
  const photos = (project.gallery ?? []).filter((/** @type {any} */ p) => p.kind !== 'layout' && p.image_url);
  photos.sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.taken_on ?? '').localeCompare(String(a.taken_on ?? '')) || a.sort_order - b.sort_order);
  return photos[0]?.image_url ?? null;
}
