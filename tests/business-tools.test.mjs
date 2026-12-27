import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { transform } from 'esbuild';

const load = async (file) => import('data:text/javascript;base64,' + Buffer.from((await transform(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm' })).code).toString('base64'));
const { TOOLS, describe, problem } = await load('supabase/functions/bathspace-os/tools.ts');
const index = readFileSync('supabase/functions/bathspace-os/index.ts', 'utf8');
const sql = readdirSync('supabase/migrations').filter((f) => f >= '20261225').map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
const check = (name, args) => problem(describe(TOOLS.find((t) => t.name === name)).inputSchema, args);

test('every ChatGPT tool has a handler and unique name', () => {
  assert.equal(new Set(TOOLS.map((t) => t.name)).size, TOOLS.length);
  for (const t of TOOLS) assert.ok(index.includes(`case '${t.name}'`) || sql.includes(`business_os.t_${t.name}(`), t.name);
});
test('required fields exist and unknown fields are refused', () => {
  for (const t of TOOLS) { for (const r of t.required ?? []) assert.ok(t.props[r], `${t.name}.${r}`); assert.match(problem(describe(t).inputSchema, { ...Object.fromEntries((t.required ?? []).map((r) => [r, undefined])), nonsense: 1 }) ?? '', /required|Unknown/); }
});
test('bad values never reach the database', () => {
  assert.match(check('update_stage', { project_id: 'P-1', stage: 'waterproofing_test', status: 'done' }), /must be one of/);
  assert.match(check('record_transaction', { kind: 'payment', amount: -5 }), /out of range/);
  assert.match(check('record_transaction', { kind: 'payment', amount: '5' }), /must be number/);
  assert.equal(check('create_quotation', { customer_id: 'C-001', calculation: { bathrooms: [{ length: 8, width: 5, unit: 'ft' }] } }), null);
});
test('approval is asked for wherever something becomes public or breaks a policy', () => {
  for (const n of ['publish_to_website', 'approve_case_study', 'change_allocation', 'import_transactions', 'save_milestones', 'save_bathroom']) assert.ok(TOOLS.find((t) => t.name === n).props.founder_approved, n);
});
