/* Published project photographs. Only approved web copies live in this bucket;
   originals are private. Unpublishing deletes the file, and copies cached here
   or in a browser expire within five minutes. */
export const prerender = false;
import type { APIRoute } from 'astro';
import { LUXE_SUPABASE_URL } from '../../lib/luxe-supabase';

export const GET: APIRoute = async ({ params, request }) => {
  const path = params.path ?? '';
  if (!/^projects\/[a-z0-9-]+\/[A-Za-z0-9-]+\.webp$/.test(path)) return new Response('Not found', { status: 404 });
  const cache = (globalThis as any).caches?.default, key = new URL(request.url).origin + '/media/' + path;
  const hit = await cache?.match(key); if (hit) return hit;
  const upstream = await fetch(`${LUXE_SUPABASE_URL}/storage/v1/object/public/luxehome-media/${path}`).catch(() => null);
  if (!upstream?.ok) return new Response('Not found', { status: upstream && upstream.status < 500 ? 404 : 502, headers: { 'Cache-Control': 'no-store' } });
  const response = new Response(upstream.body, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
  if (cache) await cache.put(key, response.clone());
  return response;
};
