export const BASE = Deno.env.get('SUPABASE_URL')!;
export const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
/** An error whose message is safe and useful to show to the founder. */
export class UserError extends Error {}
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (v: Uint8Array | string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', (typeof v === 'string' ? new TextEncoder().encode(v) : v) as BufferSource)));
export const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const token = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

async function rpc(fn: string, body: unknown) {
  const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (r.ok) return j;
  const code = String(j?.code ?? '');
  // P0001 is our own wording; class 22/23 are bad values and broken rules.
  if (code === 'P0001') throw new UserError(j.message);
  if (/^2[23]/.test(code)) throw new UserError(`Not saved, a value was not accepted: ${j.message}`);
  throw new Error(`rpc ${fn} ${r.status} ${code} ${j?.message ?? ''}`);
}
export const call = (tool: string, args: unknown, actor: string) => rpc('bos_call', { p_tool: tool, p_args: args, p_actor: actor });
export const media = (op: string, a: unknown, actor: string) => rpc('bos_media', { p_op: op, a, p_actor: actor });
export const video = (op: string, a: unknown, actor: string) => rpc('bos_video', { p_op: op, a, p_actor: actor });
export const oauth = (op: string, a: unknown) => rpc('bos_oauth', { p_op: op, a });
