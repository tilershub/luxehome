// BathSpace OS: the authenticated bridge between ChatGPT and the private
// business records. Reached through https://luxehome.lk/api/*. See README.md.
import { b64url, call, KEY, media, oauth, sha256, token, UserError, BASE, video } from './core.ts';
import { lookUp } from './youtube.ts';
import { describe, problem, SCOPE, TOOLS } from './tools.ts';
import { derive, download, imaging, process, publishPhoto, removePublic, signedLink, storeDocument, storePhoto } from './media.ts';

const SITE = 'https://luxehome.lk', RESOURCE = `${SITE}/api/mcp`;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const bearer = (req: Request) => /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';

// ── OAuth ─────────────────────────────────────────────────────────────────
async function checkClient(clientId: string, redirect: string) {
  if (!/^https:\/\/chatgpt\.com\/oauth\/([A-Za-z0-9_-]+\/)?client\.json$/.test(clientId)) throw new UserError('Only ChatGPT can connect to LUXEhome.');
  const doc = await fetch(clientId, { redirect: 'error', signal: AbortSignal.timeout(10_000) }).then((r) => r.ok ? r.json() : null).catch(() => null);
  if (doc?.client_id !== clientId || !doc.redirect_uris?.includes(redirect) || !redirect.startsWith('https://chatgpt.com/')) throw new UserError('ChatGPT’s connection details could not be verified. Start the connection again from ChatGPT.');
}
async function approve(req: Request) {
  const a = await req.json().catch(() => ({}));
  await checkClient(String(a.client_id), String(a.redirect_uri));
  const back = new URL(a.redirect_uri);
  back.searchParams.set('iss', SITE); if (a.state) back.searchParams.set('state', String(a.state).slice(0, 2000));
  if (a.decision !== 'allow') { back.searchParams.set('error', 'access_denied'); return json({ redirect: back.href }); }
  if (a.response_type !== 'code' || a.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(a.code_challenge ?? '') || (a.resource && a.resource !== RESOURCE)) throw new UserError('This connection request is incomplete. Start again from ChatGPT.');
  const r = await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: KEY, authorization: `Bearer ${bearer(req)}` } });
  const user = r.ok ? await r.json() : null;
  if (!user?.email || !user.email_confirmed_at) return json({ error: 'Sign in first.' }, 401);
  if (!(await oauth('is_owner', { email: user.email })).owner) return json({ error: 'Only the LUXEhome owner account can connect ChatGPT.' }, 403);
  const code = token();
  await oauth('issue_code', { client_id: a.client_id, actor: user.email, resource: RESOURCE, scope: SCOPE, redirect_uri: a.redirect_uri, code_hash: await sha256(code), code_challenge: a.code_challenge });
  back.searchParams.set('code', code);
  return json({ redirect: back.href });
}
async function tokens(req: Request) {
  const f = new URLSearchParams(await req.text()), g = (k: string) => f.get(k) ?? '';
  if (g('resource') && g('resource') !== RESOURCE) return json({ error: 'invalid_target' }, 400);
  const access = token(), refresh = token(), next = { access_hash: await sha256(access), refresh_hash: await sha256(refresh), client_id: g('client_id') };
  let ok = null;
  if (g('grant_type') === 'authorization_code') {
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(g('code_verifier')))));
    ok = await oauth('exchange_code', { ...next, code_hash: await sha256(g('code')), redirect_uri: g('redirect_uri'), challenge });
  } else if (g('grant_type') === 'refresh_token') ok = await oauth('refresh', { ...next, old_hash: await sha256(g('refresh_token')) });
  else return json({ error: 'unsupported_grant_type' }, 400);
  if (!ok) return json({ error: 'invalid_grant' }, 400);
  return json({ access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope: ok.scope });
}

// ── Tools ─────────────────────────────────────────────────────────────────
type Args = Record<string, any>;
const later = (p: Promise<unknown>) => { const r = (globalThis as any).EdgeRuntime; if (r?.waitUntil) r.waitUntil(p.catch(() => {})); else p.catch(() => {}); return p; };
const within = (p: Promise<unknown>, ms: number) => { let t: ReturnType<typeof setTimeout>; return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t)); };

async function run(name: string, a: Args, actor: string): Promise<Args> {
  switch (name) {
    case 'upload_photos': {
      const { files, ...meta } = a; const results: Args[] = [];
      for (const f of files) {
        try { results.push({ file_name: f.file_name, ok: true, ...await storePhoto(await download(f.download_url), f.file_name, meta, actor, 'chatgpt') }); }
        catch (e) { await report('upload_photos', e, actor); results.push({ file_name: f.file_name, ok: false, error: e instanceof UserError ? e.message : 'This photo could not be stored. Try again.' }); }
      }
      const ids = results.filter((r) => r.ok && !r.duplicate).map((r) => r.photo.id);
      // One at a time: parallel decoding would exceed the memory limit.
      await within(later((async () => { for (const id of ids) await process(id, actor); })()), 25_000);
      return { ok: results.every((r) => r.ok), stored: ids.length, results, website: 'Not published. Show the founder each photo and caption, then use publish_to_website.' };
    }
    case 'upload_document': {
      const { file, ...meta } = a;
      try { return { ok: true, ...await storeDocument(await download(file.download_url), file.file_name, meta, actor) }; }
      catch (e) { if (e instanceof UserError) await report(name, e, actor); throw e; }
    }
    case 'link_drive_document': await media('check', a, actor); return { ok: true, document: await media('add_document', a, actor) };
    case 'create_upload_link': {
      const { purpose = 'photo', document_kind, ...d } = a;
      if (purpose === 'document') { if (!document_kind || !d.title) throw new UserError('A document link needs document_kind and title.'); d.kind = document_kind; }
      await media('check', d, actor);
      const t = token(); await media('new_ticket', { token_hash: await sha256(t), defaults: d, purpose }, actor);
      return { ok: true, url: `${SITE}/upload#${t}`, expires_in_minutes: 60, note: 'Private link. Anyone who has it can add files for 60 minutes, so do not share it.' };
    }
    case 'update_photo': return { ok: true, photo: await media('update', a, actor) };
    case 'get_file': {
      if (a.id.startsWith('PH-')) { const m = await media('get', { id: a.id }, actor); return { ok: true, id: m.id, caption: m.caption, link: await signedLink(m.derivatives.large ?? m.original_path), original: await signedLink(m.original_path), expires_in_minutes: 10 }; }
      const d = await media('get_document', { id: a.id }, actor);
      return { ok: true, id: d.id, title: d.title, version: d.version, status: d.status, link: d.drive_url ?? await signedLink(d.storage_path), ...(d.drive_url ? {} : { expires_in_minutes: 10 }) };
    }
    case 'save_video': {
      const { youtube_url, ...d } = a;
      if (!youtube_url && !d.id) throw new UserError('Give the YouTube link.');
      const r = await video('save', { ...d, ...(youtube_url ? await lookUp(youtube_url) : {}) }, actor);
      return { ok: true, ...r, website: r.video.publication_status === 'published' ? 'Live. The change is already on the page.' : 'Not published. Show the founder the video title, channel and type, then use publish_to_website with item video.' };
    }
    case 'get_project': return { ...await call(name, a, actor), videos: await video('list', a, actor) };
    case 'publish_to_website':
      if (a.item === 'video') {
        const v = await video('get', { id: a.id }, actor);
        // Check again: it may have been made private, removed or retitled since.
        await video('save', { id: a.id, founder_approved: a.founder_approved, ...await lookUp(`https://youtu.be/${v.youtube_id}`) }, actor);
        return { ok: true, ...await video('publish', a, actor) };
      }
      if (a.item === 'photo') return { ok: true, ...await publishPhoto(a, actor) }; return await call(name, a, actor);
    case 'unpublish_from_website': {
      if (a.item === 'video') return { ok: true, ...await video('unpublish', a, actor) };
      const { delete_public_files, ...r } = await call(name, a, actor);
      try { await removePublic(delete_public_files); } catch (e) { await report(name, e, actor); return { ...r, warning: 'Removed from the page, but a public image file could not be deleted. Tell the developer.' }; }
      return { ...r, public_files_deleted: delete_public_files.length };
    }
    case 'verify_publication': {
      const [w, vids] = await Promise.all([media('public_check', { project_id: a.project_id }, actor), video('list', { project_id: a.project_id }, actor)]);
      w.entries.videos = vids.map((v: Args) => v.public_id).filter(Boolean);
      const url = `${SITE}/projects/${w.slug}`;
      const r = await fetch(`${url}?verify=${Date.now()}`, { redirect: 'manual', signal: AbortSignal.timeout(20_000) }), html = await r.text();
      if (!w.published) return { ok: r.status === 404, url, expected: 'hidden', http_status: r.status, checked_at: new Date().toISOString() };
      const missing: Args = {}; for (const [k, v] of Object.entries(w.entries as Record<string, string[]>)) { const m = v.filter((x) => !html.includes(x)); if (m.length) missing[k] = m; }
      return { ok: r.status === 200 && !Object.keys(missing).length, url, expected: 'live', http_status: r.status, found: Object.fromEntries(Object.entries(w.entries as Record<string, string[]>).map(([k, v]) => [k, v.length - (missing[k]?.length ?? 0)])), missing, checked_at: new Date().toISOString() };
    }
    default: return await call(name, a, actor);
  }
}
async function report(tool: string, e: unknown, actor: string) {
  const ref = crypto.randomUUID().slice(0, 8);
  console.error(JSON.stringify({ ref, tool, error: String(e) }));
  await media('log_error', { tool, ref, error: String(e).slice(0, 500) }, actor).catch(() => {});
  return ref;
}

const INSTRUCTIONS = `You run LUXEhome (Pvt) Ltd and its BathSpace brand for the founder through these tools. All money is LKR.
- Search before creating; reuse stable ids. Record only what the founder actually said. Ask one short question when an amount, date, project or person is unclear.
- One message can need several records: a site update may include a diary entry (keep the founder's words in original_text), update_stage for each bathroom, a purchase, a wage and a test.
- Only what these tools return is a verified record. What was said earlier in a chat, or remembered, is not: look it up before giving a balance, status or date, and say when something is only from the conversation.
- After every save, tell the founder it was saved only if ok is true, with its id, new balance and any warnings. If ok is false or the call failed, say plainly that it was NOT saved.
- Ask which account money moved through. A null balance means not known: never say zero.
- Bathrooms: save_bathroom, then create_quotation. Offer Option 01 and Option 02 and explain the difference in plain words. Money owed is save_obligation; money moved is record_transaction with obligation_id when it settles a debt.
- A test planned for tomorrow is a planned stage or a task, never completed or passed.
- Nothing becomes public by itself. Before publish_to_website, show the exact text or photo and get the founder's yes; then call verify_publication and report its result.
- Never publish client names, contact details, addresses, costs or margins. Never say a test passed because it started.
- Planned allocations are not transfers. Report ids of saved records, and report failures plainly.`;

async function mcp(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405, { allow: 'POST' });
  const t = bearer(req), who = t ? await oauth('verify', { access_hash: await sha256(t), resource: RESOURCE }) : null;
  if (!who) return json({ error: 'Sign in required.' }, 401, { 'www-authenticate': `Bearer ${t ? 'error="invalid_token", ' : ''}resource_metadata="${SITE}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"` });
  const m = await req.json().catch(() => null);
  if (!m || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  if (m.id === undefined) return new Response(null, { status: 202 });
  const ok = (result: unknown) => json({ jsonrpc: '2.0', id: m.id, result }), bad = (code: number, message: string) => json({ jsonrpc: '2.0', id: m.id, error: { code, message } });
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26'].includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'bathspace-os', title: 'LUXEhome Business OS', version: '2.0.0' }, instructions: INSTRUCTIONS });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS.map(describe) });
    case 'tools/call': {
      const tool = TOOLS.find((x) => x.name === m.params?.name); if (!tool) return bad(-32602, 'Unknown tool');
      const args = m.params.arguments ?? {};
      const reply = (r: Args, isError = false) => ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r, isError });
      const wrong = problem(describe(tool).inputSchema, args); if (wrong) return reply({ ok: false, error: wrong }, true);
      try { return reply(await run(tool.name, args, who.actor)); }
      catch (e) {
        if (e instanceof UserError) return reply({ ok: false, error: e.message }, true);
        return reply({ ok: false, error: `Something went wrong and the result is not confirmed. Check the record before trying again. Reference ${await report(tool.name, e, who.actor)}.` }, true);
      }
    }
    default: return bad(-32601, 'Method not found');
  }
}

// ── Private files for the admin app ──────────────────────────────────────
// The database decides, as the signed-in person, which files they may open.
async function files(req: Request) {
  const jwt = bearer(req), a = await req.json().catch(() => ({})), ids = Array.isArray(a.ids) ? a.ids.filter((x: unknown) => typeof x === 'string' && /^(PH|DOC)-[A-Za-z0-9]{1,20}$/.test(x)).slice(0, 60) : [];
  if (!jwt || jwt === KEY || !ids.length) return json({ error: 'Not found' }, 404);
  const r = await fetch(`${BASE}/rest/v1/rpc/lx_business`, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${jwt}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_op: 'files', p_args: { ids, small: !!a.small } }) });
  if (!r.ok) { await r.body?.cancel(); return json({ error: 'Your account cannot open this file.' }, 403); }
  const links: Record<string, string> = {};
  await Promise.all(((await r.json()).files as Args[]).map(async (f) => { const l = f.url ?? (f.path ? await signedLink(f.path).catch(() => null) : null); if (l) links[f.id] = l; }));
  return json({ links });
}

// ── Phone upload page ─────────────────────────────────────────────────────
async function upload(req: Request) {
  const token_hash = await sha256(req.headers.get('x-upload-token') ?? '');
  if (req.method === 'GET') { const t = await media('use_ticket', { token_hash, peek: true }, 'upload-link'); return json({ purpose: t.purpose, project: t.project, stage: t.defaults.stage, bathroom: t.defaults.bathroom }); }
  if (Number(req.headers.get('content-length') ?? 0) > 26 * 1024 * 1024) throw new UserError('The file is larger than 25 MB.');
  const t = await media('use_ticket', { token_hash }, 'upload-link');
  const form = await req.formData(), f = form.get('file'); if (!(f instanceof File)) throw new UserError('Choose a file first.');
  const caption = String(form.get('caption') ?? '').trim().slice(0, 500), bytes = new Uint8Array(await f.arrayBuffer());
  if (t.purpose === 'document') { const r = await storeDocument(bytes, f.name, t.defaults, t.actor); return json({ ok: true, duplicate: r.duplicate }); }
  const r: Args = await storePhoto(bytes, f.name, { ...t.defaults, ...(caption ? { caption } : {}) }, t.actor, 'upload_link');
  if (!r.duplicate) await within(later(process(r.photo.id, t.actor)), 20_000);
  return json({ ok: true, duplicate: r.duplicate, id: r.photo?.id });
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/^.*\/bathspace-os/, '') || '/';
  try {
    if (path === '/mcp') return await mcp(req);
    if (path === '/upload' && (req.method === 'GET' || req.method === 'POST')) return await upload(req);
    if (path === '/health' && req.method === 'GET') return json({ ok: true, tools: TOOLS.length, photos: await imaging() });
    if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
    if (path === '/files') return await files(req);
    if (path === '/oauth/approve') return await approve(req);
    if (path === '/oauth/token') return await tokens(req);
    if (path === '/oauth/revoke') { const v = new URLSearchParams(await req.text()).get('token'); if (v) await oauth('revoke', { hash: await sha256(v) }); return json({}); }
    if (path === '/derive') {
      if (await sha256(bearer(req)) !== await sha256(KEY)) return json({ error: 'Not found' }, 404);
      const a = await req.json(); await derive(a.id, a.step, a.actor); return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(path, String(e)); return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
