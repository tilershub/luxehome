// Private originals, metadata-free web copies, publication and removal.
import { ImageMagick, initializeImageMagick, MagickFormat, MagickImageInfo, MagickReadSettings } from 'npm:@imagemagick/magick-wasm@0.0.35';
import { BASE, KEY, media, UserError, hex, sha256 } from './core.ts';

const PRIVATE = 'bos-private', PUBLIC = 'luxehome-media';
const MAX = 25 * 1024 * 1024;
const SITE = 'https://luxehome.lk';
const auth = { authorization: `Bearer ${KEY}`, apikey: KEY };
const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

async function put(bucket: string, path: string, body: Uint8Array, type: string) {
  const r = await fetch(`${BASE}/storage/v1/object/${bucket}/${enc(path)}`, { method: 'POST', headers: { ...auth, 'content-type': type, 'x-upsert': 'true', 'cache-control': 'max-age=300' }, body: body as BodyInit });
  if (!r.ok) throw new Error(`storage put ${r.status} ${(await r.text()).slice(0, 200)}`); else await r.body?.cancel();
}
async function get(bucket: string, path: string) {
  const r = await fetch(`${BASE}/storage/v1/object/${bucket}/${enc(path)}`, { headers: auth });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`storage get ${r.status}`); }
  return new Uint8Array(await r.arrayBuffer());
}
async function remove(bucket: string, paths: string[]) {
  if (!paths.length) return;
  const r = await fetch(`${BASE}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) throw new Error(`storage delete ${r.status}`); await r.body?.cancel();
}
export async function signedLink(path: string) {
  const r = await fetch(`${BASE}/storage/v1/object/sign/${PRIVATE}/${enc(path)}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });
  if (!r.ok) throw new Error(`storage sign ${r.status}`);
  return `${BASE}/storage/v1${(await r.json()).signedURL}`;
}

/** File type from the bytes themselves; names and declared types are not trusted. */
export function sniff(b: Uint8Array): { ext: string; mime: string; photo: boolean } | null {
  const t = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg', photo: true };
  if (b[0] === 0x89 && t(1, 3) === 'PNG') return { ext: 'png', mime: 'image/png', photo: true };
  if (t(0, 4) === 'RIFF' && t(8, 4) === 'WEBP') return { ext: 'webp', mime: 'image/webp', photo: true };
  if (t(4, 4) === 'ftyp') {
    const brand = t(8, 4);
    if (/^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return { ext: 'heic', mime: 'image/heic', photo: true };
    if (/^avi[fs]$/.test(brand)) return { ext: 'avif', mime: 'image/avif', photo: true };
    return null; // videos are never hosted
  }
  if (t(0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf', photo: false };
  if (t(0, 4) === 'PK\u0003\u0004') return { ext: 'zip', mime: 'application/zip', photo: false }; // docx, xlsx
  return null;
}

// ChatGPT serves attachments from its own domains and from OpenAI's regional
// Azure accounts, oaisdmntpr<region>. Anyone can register an Azure account with
// a similar name, so the name alone proves nothing: a region is accepted when it
// was confirmed in a real upload, or when OpenAI's DNS lists its counterpart.
const HOSTS = /(^|\.)(oaiusercontent\.com|openai\.com|chatgpt\.com)$/;
const AZURE = /^oaisdmntpr([a-z0-9]{2,14})\.blob\.core\.windows\.net$/;
const CONFIRMED = new Set(['indiasocentral']);
async function openaiRegion(region: string) {
  if (CONFIRMED.has(region)) return true;
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=sdmntpr${region}.oaiusercontent.com&type=A`, { headers: { accept: 'application/dns-json' }, redirect: 'error', signal: AbortSignal.timeout(5_000) }).then((x) => x.ok ? x.json() : null).catch(() => null);
  if (r?.Status !== 0 || !r.Answer?.some((x: { type: number }) => x.type === 1)) return false;
  CONFIRMED.add(region); return true;
}
export async function allowedSource(url: string) {
  let u: URL; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  if (HOSTS.test(u.hostname)) return true;
  const region = AZURE.exec(u.hostname)?.[1], q = u.searchParams;
  // Azure links must be signed, and read-only.
  return !!region && !!q.get('sig') && !!q.get('se') && (q.get('sp') ?? 'r') === 'r' && await openaiRegion(region);
}
async function readCapped(r: Response) {
  const chunks: Uint8Array[] = []; let n = 0;
  for await (const c of r.body!) { n += c.length; if (n > MAX) throw new UserError('The file is larger than 25 MB.'); chunks.push(c); }
  const out = new Uint8Array(n); let i = 0; for (const c of chunks) { out.set(c, i); i += c.length; }
  return out;
}
export async function download(url: string) {
  for (let hop = 0; hop < 4; hop++) {
    if (!await allowedSource(url)) throw new UserError(`This attachment did not come from a known ChatGPT file address (${URL.canParse(url) ? new URL(url).hostname : 'invalid link'}). Use create_upload_link and add it from your phone instead.`);
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (r.status >= 300 && r.status < 400) { await r.body?.cancel(); url = new URL(r.headers.get('location') ?? '', url).href; continue; }
    if (!r.ok) { await r.body?.cancel(); throw new UserError(`ChatGPT's temporary file link could not be opened (${r.status}). Attach the file again, or use create_upload_link.`); }
    if (Number(r.headers.get('content-length') ?? 0) > MAX) { await r.body?.cancel(); throw new UserError('The file is larger than 25 MB.'); }
    return await readCapped(r);
  }
  throw new UserError('The attachment link redirected too many times.');
}

export async function storePhoto(bytes: Uint8Array, name: string | undefined, meta: Record<string, unknown>, actor: string, source: string) {
  if (bytes.length > MAX) throw new UserError('The photo is larger than 25 MB.');
  const type = sniff(bytes);
  if (!type?.photo) throw new UserError('Only JPG, PNG, WebP, HEIC and AVIF photos are accepted. Videos are not hosted here; use a YouTube link.');
  const hash = await sha256(bytes);
  const known = await media('find', { sha256: hash }, actor);
  if (known) return { duplicate: true, message: 'This exact file is already stored; it was not saved twice.', ...known };
  await media('check', meta, actor);
  const path = `originals/${hash.slice(0, 2)}/${hash}.${type.ext}`;
  await put(PRIVATE, path, bytes, type.mime);
  const { sha256: _h, original_path: _p, derivatives: _d, ...photo } = await media('add_photo', { ...meta, sha256: hash, original_path: path, original_name: name?.slice(0, 200), mime_type: type.mime, size_bytes: bytes.length, source }, actor);
  return { duplicate: false, photo };
}
export async function storeDocument(bytes: Uint8Array, name: string | undefined, meta: Record<string, unknown>, actor: string) {
  if (bytes.length > MAX) throw new UserError('The document is larger than 25 MB.');
  const type = sniff(bytes);
  if (!type) throw new UserError('Only PDF, Word, Excel and image files are accepted.');
  const hash = await sha256(bytes);
  const known = await media('find', { sha256: hash }, actor);
  if (known) return { duplicate: true, message: 'This exact file is already stored; it was not saved twice.', ...known };
  await media('check', meta, actor);
  const ext = type.ext === 'zip' ? (/\.(docx|xlsx|pptx|zip)$/i.exec(name ?? '')?.[1] ?? 'zip').toLowerCase() : type.ext;
  const path = `documents/${hash.slice(0, 2)}/${hash}.${ext}`;
  await put(PRIVATE, path, bytes, type.mime);
  return { duplicate: false, document: await media('add_document', { ...meta, sha256: hash, storage_path: path, mime_type: type.mime, size_bytes: bytes.length }, actor) };
}

// ── Web copies ────────────────────────────────────────────────────────────
let ready: Promise<void> | undefined;
const magick = () => ready ??= (async () => {
  const wasm = await Deno.readFile(new URL('magick.wasm', import.meta.resolve('npm:@imagemagick/magick-wasm@0.0.35')));
  await initializeImageMagick(wasm);
})();
/** Used by /health: photos can only be prepared when this loads. */
export const imaging = () => magick().then(() => true, () => false);
function resize(bytes: Uint8Array, widths: number[]): { width: number; height: number; out: Map<number, Uint8Array> } {
  const settings = new MagickReadSettings();
  // Decode JPEGs at a reduced scale to stay inside the 256 MB and CPU limits.
  // The library decodes well above this hint: 1000 gives 1,400-2,400 px.
  settings.setDefine(MagickFormat.Jpeg, 'size', '1000x1000');
  // Other formats cannot be decoded at a reduced scale, so refuse large ones first.
  if (sniff(bytes)?.ext !== 'jpg') {
    const info = MagickImageInfo.create(bytes);
    if (info.width * info.height > 6_000_000) throw new UserError('This picture is too large to prepare for the website in its current format. The original is stored safely. Send it again as a JPEG.');
  }
  const out = new Map<number, Uint8Array>(); let width = 0, height = 0;
  ImageMagick.read(bytes, settings, (img) => {
    img.autoOrient(); img.strip(); img.quality = 80;
    for (const w of widths) {
      const k = Math.min(1, w / Math.max(img.width, img.height));
      if (k < 1) img.resize(Math.round(img.width * k), Math.round(img.height * k));
      if (!width) { width = img.width; height = img.height; }
      img.write(MagickFormat.WebP, (d) => { out.set(w, d.slice()); });
    }
  });
  return { width, height, out };
}
/** One step per request so each stays inside the platform's CPU allowance. */
export async function derive(id: string, step: string, actor: string) {
  const m = await media('get', { id }, actor);
  if (m.processing_status === 'ready') return;
  try {
    await magick();
    if (step === 'large') {
      const r = resize(await get(PRIVATE, m.original_path), [1600]);
      await put(PRIVATE, `web/${id}/large.webp`, r.out.get(1600)!, 'image/webp');
      await media('processed', { id, status: 'stored', width: r.width, height: r.height, derivatives: { large: `web/${id}/large.webp` } }, actor);
    } else {
      const r = resize(await get(PRIVATE, `web/${id}/large.webp`), [960, 480]);
      await put(PRIVATE, `web/${id}/medium.webp`, r.out.get(960)!, 'image/webp');
      await put(PRIVATE, `web/${id}/small.webp`, r.out.get(480)!, 'image/webp');
      await media('processed', { id, status: 'ready', derivatives: { large: `web/${id}/large.webp`, medium: `web/${id}/medium.webp`, small: `web/${id}/small.webp` } }, actor);
    }
  } catch (e) {
    await media('processed', { id, status: 'failed', error: String(e).slice(0, 300) }, actor);
    throw e;
  }
}
export async function process(id: string, actor: string): Promise<boolean> {
  for (const step of ['large', 'small']) {
    const r = await fetch(`${BASE}/functions/v1/bathspace-os/derive`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ id, step, actor }) }).catch(() => null);
    await r?.body?.cancel(); if (!r?.ok) return false;
  }
  return true;
}

// ── Publication ───────────────────────────────────────────────────────────
const toPath = (url: string) => url.startsWith(`${SITE}/media/`) ? url.slice(`${SITE}/media/`.length) : null;
export async function publishPhoto(a: Record<string, unknown>, actor: string) {
  const row = await media('get', { id: a.id }, actor);
  if (row.publication_status === 'published') return { published: true, already_published: true, id: row.id, image_url: row.public_paths.large };
  if (row.processing_status !== 'ready') await process(String(a.id), actor);
  if (a.public_summary) await media('update', { id: a.id, public_caption: a.public_summary }, actor);
  const m = await media('prepare_publish', a, actor);
  const tag = hex(crypto.getRandomValues(new Uint8Array(6))), paths: Record<string, string> = {}, done: string[] = [];
  try {
    for (const size of ['large', 'medium', 'small']) {
      const p = `projects/${m.slug}/${m.id}-${tag}-${size}.webp`;
      await put(PUBLIC, p, await get(PRIVATE, m.derivatives[size]), 'image/webp');
      done.push(p); paths[size] = `${SITE}/media/${p}`;
    }
    return await media('commit_publish', { id: m.id, paths }, actor);
  } catch (e) { await remove(PUBLIC, done).catch(() => {}); throw e; }
}
export async function removePublic(urls: string[]) { await remove(PUBLIC, urls.map(toPath).filter((p): p is string => !!p)); }
