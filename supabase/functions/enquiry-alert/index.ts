// Sends phone alerts for new website enquiries to signed-in admins' devices.
// The push has no content: the admin app shows a fixed sentence, so no
// customer detail passes through Google, Apple or a lock screen.
const BASE = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const HOSTS = /^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;
const cors = { 'access-control-allow-origin': 'https://luxehome.lk', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (s: string) => b64(new TextEncoder().encode(s));

async function push(op: string, a: Record<string, unknown> = {}) {
  const r = await fetch(`${BASE}/rest/v1/rpc/bos_push`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_op: op, a }) });
  if (!r.ok) throw new Error(`bos_push ${op} ${r.status}`);
  return await r.json();
}
/** The signing key is made here once and never leaves the private schema. */
async function keys() {
  const known = await push('key');
  if (known) return known;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return await push('key', { private_jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), public_key: b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))) });
}
async function send(endpoints: string[]) {
  const k = await keys(), signer = await crypto.subtle.importKey('jwk', k.private_jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const results = await Promise.all(endpoints.filter((e) => HOSTS.test(e)).map(async (endpoint) => {
    try {
      const head = `${text('{"typ":"JWT","alg":"ES256"}')}.${text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://luxehome.lk' }))}`;
      const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, new TextEncoder().encode(head)));
      const r = await fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { authorization: `vapid t=${head}.${b64(sig)}, k=${k.public_key}`, ttl: '86400', urgency: 'high' } });
      await r.body?.cancel();
      if (r.status === 404 || r.status === 410) await push('remove', { endpoint }); // The phone removed the app.
      else if (r.ok) await push('sent', { endpoint });
      else console.error('push refused', new URL(endpoint).host, r.status);
      return r.ok;
    } catch (e) { console.error('push failed', (e as Error).message); return false; }
  }));
  return results.filter(Boolean).length;
}
/** The caller's own session decides; only LUXEhome admins pass. */
async function admin(req: Request): Promise<string | null> {
  const authorization = req.headers.get('authorization') ?? '', headers = { authorization, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? KEY, 'content-type': 'application/json' };
  if (!/^Bearer ey/.test(authorization)) return null;
  const [user, allowed] = await Promise.all([
    fetch(`${BASE}/auth/v1/user`, { headers }).then((r) => r.ok ? r.json() : null),
    fetch(`${BASE}/rest/v1/rpc/lx_admin_access`, { method: 'POST', headers, body: '{}' }).then((r) => r.ok ? r.json() : false),
  ]);
  return allowed === true && user?.id ? user.id : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  try {
    const a = await req.json().catch(() => ({}));
    // Called by the database. Safe for anyone to call: it only sends alerts
    // for enquiries that are waiting, and each one is claimed once.
    if (a.op === 'alert') { const c = await push('claim'); if (c.devices?.length) await send(c.devices); return json({ ok: true }); }
    const user = await admin(req);
    if (!user) return json({ error: 'Sign in with an admin account.' }, 401);
    if (a.op === 'key') return json({ key: (await keys()).public_key });
    if (typeof a.endpoint !== 'string' || a.endpoint.length > 999 || !HOSTS.test(a.endpoint)) return json({ error: 'This browser’s alert service is not supported.' }, 400);
    if (a.op === 'register') { await push('register', { endpoint: a.endpoint, user_id: user, label: String(a.label ?? '') }); return json({ ok: true }); }
    if (a.op === 'remove') { await push('remove', { endpoint: a.endpoint }); return json({ ok: true }); }
    if (a.op === 'test') return json({ sent: await send([a.endpoint]) });
    return json({ error: 'Not found' }, 404);
  } catch (e) { console.error((e as Error).message); return json({ error: 'The alert service is not available just now.' }, 500); }
});
