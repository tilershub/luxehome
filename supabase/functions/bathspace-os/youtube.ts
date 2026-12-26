// YouTube links only. Nothing is downloaded or re-hosted.
import { UserError } from './core.ts';

/** The 11-character video id from a normal YouTube link, or null. */
export function youtubeId(link: string): string | null {
  let u: URL; try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const id = host === 'youtu.be' ? u.pathname.split('/')[1]
    : host === 'youtube.com' ? (u.pathname === '/watch' ? u.searchParams.get('v') : /^\/(shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[2])
    : null;
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}
const ask = (url: string) => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) });
const exists = async (url: string) => { const r = await ask(url).catch(() => null); await r?.body?.cancel(); return r?.status === 200; };

/** Confirms the video is public and allowed to play on other websites. */
export async function lookUp(link: string) {
  const id = youtubeId(link);
  if (!id) throw new UserError('That is not a YouTube video link. Copy the link from the Share button on the video or Short.');
  const r = await ask(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`).catch(() => null);
  if (r?.status !== 200) {
    await r?.body?.cancel();
    if (r?.status === 401 || r?.status === 403) throw new UserError('This video is private, or YouTube does not allow it to play on other websites. In YouTube Studio set it to Public or Unlisted and turn on "Allow embedding".');
    if (r?.status === 400 || r?.status === 404) throw new UserError('YouTube has no video at that link. Check it and try again.');
    throw new UserError('YouTube could not be reached to check this video. Try again in a minute.');
  }
  const d = await r.json(), img = `https://i.ytimg.com/vi/${id}`;
  // YouTube answers 200 here only for real Shorts and redirects other videos.
  const is_short = await exists(`https://www.youtube.com/shorts/${id}`);
  const best = `${img}/${is_short ? 'oardefault' : 'maxresdefault'}.jpg`;
  return { youtube_id: id, youtube_title: String(d.title ?? 'YouTube video').slice(0, 200), channel: String(d.author_name ?? '').slice(0, 200), is_short, thumbnail_url: await exists(best) ? best : `${img}/hqdefault.jpg` };
}
