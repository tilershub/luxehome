/* Business OS gateway. The Worker gives ChatGPT one address on luxehome.lk and
   holds no secrets: authentication and every permission check happen in the
   `bathspace-os` Supabase Edge Function. */
import type { APIRoute } from 'astro';
import { LUXE_SUPABASE_URL } from './luxe-supabase';
import { SITE_URL } from './luxe-config';

const BASE = `${LUXE_SUPABASE_URL}/functions/v1/bathspace-os`;
const PASS_IN = ['authorization', 'content-type', 'content-length', 'accept', 'x-upload-token', 'mcp-protocol-version'];
const PASS_OUT = ['content-type', 'www-authenticate', 'allow'];
const MAX_BYTES = 26 * 1024 * 1024;
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

export const proxy = (path: string): APIRoute => async ({ request }) => {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'The file is larger than 25 MB.' }, 413);
  const headers = new Headers();
  for (const name of PASS_IN) { const value = request.headers.get(name); if (value) headers.set(name, value); }
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body;
  try {
    const upstream = await fetch(BASE + path, { method: request.method, headers, body, redirect: 'manual', ...(body ? { duplex: 'half' } : {}) } as RequestInit);
    const out = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    for (const name of PASS_OUT) { const value = upstream.headers.get(name); if (value) out.set(name, value); }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch (error) {
    console.error('Business OS unreachable', path, String(error));
    return json({ error: 'The business system could not be reached. Check whether the change was saved before trying again.' }, 502);
  }
};

const open = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' };
export const protectedResource: APIRoute = () => json({
  resource: `${SITE_URL}/api/mcp`,
  resource_name: 'LUXEhome Business OS',
  authorization_servers: [SITE_URL],
  scopes_supported: ['business'],
  bearer_methods_supported: ['header'],
}, 200, open);
export const authorizationServer: APIRoute = () => json({
  issuer: SITE_URL,
  authorization_endpoint: `${SITE_URL}/connect/authorize`,
  token_endpoint: `${SITE_URL}/api/oauth/token`,
  revocation_endpoint: `${SITE_URL}/api/oauth/revoke`,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  scopes_supported: ['business'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
}, 200, open);
