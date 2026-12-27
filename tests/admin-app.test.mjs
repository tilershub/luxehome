import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { readSignIn } from '../src/lib/admin-sign-in.mjs';

const P = 'https://abc.supabase.co';
test('a pasted sign-in link or code is understood', () => {
  assert.deepEqual(readSignIn(` ${P}/auth/v1/verify?token=h4sh&type=magiclink&redirect_to=x `, '', P), { token_hash: 'h4sh', type: 'magiclink' });
  assert.deepEqual(readSignIn('123456', 'A@b.lk ', P), { email: 'a@b.lk', token: '123456', type: 'email' });
});
test('other links and text are refused', () => {
  for (const value of ['', 'hello', '123456', 'https://evil.example/auth/v1/verify?token=x&type=magiclink', `${P}/auth/v1/verify?token=x&type=recovery`]) assert.equal(readSignIn(value, '', P), null);
});
test('the admin app only covers /admin and its icons exist', () => {
  const app = JSON.parse(readFileSync('public/admin.webmanifest', 'utf8'));
  assert.equal(app.scope, '/admin');
  for (const icon of app.icons) assert.ok(existsSync('public' + icon.src));
});
test('the admin app never stores pages or records on the phone', () => assert.doesNotMatch(readFileSync('public/admin-sw.js', 'utf8'), /caches\.|indexedDB/));
test('home-screen shortcuts open real quick actions', () => {
  const tools = readFileSync('src/components/admin/AdminTools.astro', 'utf8');
  const { shortcuts } = JSON.parse(readFileSync('public/admin.webmanifest', 'utf8'));
  assert.ok(shortcuts.length >= 8);
  for (const s of shortcuts) assert.ok(tools.includes(`['${s.url.split('do=')[1]}',`), s.name);
});
test('customer documents never receive costs, commission or margin', () => {
  assert.doesNotMatch(readFileSync('src/lib/admin-pdf.ts', 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), /cost_total|unit_cost|unit_price|commission_lkr|net_margin|\.notes\b/);
  assert.doesNotMatch(readFileSync('src/pages/admin/quote.astro', 'utf8').match(/const safe = .*/)[0], /cost_total|unit_cost|unit_price|commission|margin|'notes'/);
});
