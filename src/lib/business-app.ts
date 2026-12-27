/* Shared by the owner's admin screens. Every read and write goes through
   lx_business(), which refuses anyone but the owner account. */
import { createClient } from '@supabase/supabase-js';
import { LUXE_SUPABASE_KEY, LUXE_SUPABASE_URL } from './luxe-supabase';

export const sb = createClient(LUXE_SUPABASE_URL, LUXE_SUPABASE_KEY);
export type Row = Record<string, any>;
export async function business(op: string, args: Row = {}): Promise<Row> {
  const { data, error } = await sb.rpc('lx_business', { p_op: op, p_args: args });
  if (!error) return data;
  // P0001 is a rule from our own records, written for people to read.
  throw new Error(error.code === 'P0001' || error.code === '42501' ? error.message : 'This did not work. Check your connection and try again.');
}
export const isOwner = async () => {
  const { data: { session } } = await sb.auth.getSession();
  return session ? business('me').then((r) => r.owner === true, () => false) : false;
};
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const money = (v: unknown) => `LKR ${Math.round(Number(v) || 0).toLocaleString('en-US')}`.replace('LKR -', '−LKR ');
export const day = (v: unknown) => v ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
export const words = (v: unknown) => { const t = String(v ?? '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

export type Field = { name: string; label: string; type?: 'text' | 'number' | 'date' | 'textarea' | 'select'; options?: [string, string][]; value?: string; required?: boolean; max?: string };
/** One pop-up form for everything. The request id makes a double tap harmless. */
export function openForm(o: { title: string; note?: string; fields: Field[]; button?: string; op: string; args?: Row; map?: (values: Row) => Row; done: (r: Row) => void }) {
  const box = document.createElement('dialog'), request = crypto.randomUUID();
  box.className = 'bz-dialog';
  box.innerHTML = `<form><h2>${esc(o.title)}</h2>${o.note ? `<p>${esc(o.note)}</p>` : ''}${o.fields.map((f) => {
    const attrs = `name="${f.name}"${f.required ? ' required' : ''}`;
    const input = f.type === 'textarea' ? `<textarea ${attrs} rows="4" maxlength="1500">${esc(f.value)}</textarea>`
      : f.type === 'select' ? `<select ${attrs}>${f.options!.map(([v, l]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : `<input ${attrs} type="${f.type === 'number' ? 'number' : f.type ?? 'text'}"${f.type === 'number' ? ' inputmode="decimal" min="0.01" step="0.01"' : ''}${f.max ? ` max="${esc(f.max)}"` : ''} value="${esc(f.value)}" maxlength="300" />`;
    return `<label>${esc(f.label)}${input}</label>`;
  }).join('')}<p class="bz-error" role="alert"></p><div class="bz-row"><button type="submit">${esc(o.button ?? 'Save')}</button><button type="button" class="quiet">Cancel</button></div></form>`;
  document.body.append(box); box.showModal();
  const form = box.querySelector('form')!, error = box.querySelector<HTMLElement>('.bz-error')!, save = box.querySelector<HTMLButtonElement>('[type=submit]')!;
  let again = false;
  box.querySelector('.quiet')!.addEventListener('click', () => box.close());
  box.addEventListener('close', () => box.remove());
  form.addEventListener('input', () => { again = false; save.textContent = o.button ?? 'Save'; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); if (save.disabled) return;
    save.disabled = true; error.textContent = 'Saving…';
    try {
      const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v !== ''));
      const r = await business(o.op, { ...o.args, ...(o.map ? o.map(values) : values), request_id: request, ...(again ? { confirm_not_duplicate: true } : {}) });
      if (r.ok === false) {
        again = true; save.textContent = 'Save anyway';
        error.textContent = 'The same amount, date and name is already recorded. Save it only if this is a separate payment.';
      } else { box.close(); o.done(r); }
    } catch (e) { error.textContent = (e as Error).message; }
    finally { save.disabled = false; }
  });
}
const OUT: [string, string][] = [['payment', 'Payment or purchase'], ['wage', 'Daily wage'], ['salary', 'Monthly salary'], ['advance', 'Advance'], ['loan_repayment', 'Loan repayment'], ['refund_paid', 'Refund to a client'], ['owner_withdrawal', 'Taken out by the owner']];
const IN: [string, string][] = [['client_receipt', 'Client payment for a project'], ['site_visit_receipt', 'Site visit fee'], ['refund_received', 'Refund to us'], ['loan_received', 'Loan'], ['other_receipt', 'Other money in']];
/** Money that has really moved. `owed` settles an existing balance. */
export function moneyForm(direction: 'in' | 'out', data: { today: string; projects: Row[] }, done: (r: Row) => void, owed?: Row) {
  openForm({
    title: owed ? `${direction === 'in' ? 'Received from' : 'Paid'} ${owed.counterparty}` : direction === 'in' ? 'Money in' : 'Money out',
    note: owed ? `${money(owed.outstanding)} is outstanding. Enter what really moved; part payments are fine.` : 'Record it only once the money has really moved.',
    op: 'record_transaction', args: owed ? { obligation_id: owed.id, counterparty: owed.counterparty, ...(owed.project_id ? { project_id: owed.project_id } : {}) } : {},
    fields: [
      { name: 'amount', label: 'Amount (LKR)', type: 'number', required: true },
      { name: 'kind', label: 'Type', type: 'select', options: owed && direction === 'in' && !owed.project_id ? IN.slice(1) : direction === 'in' ? IN : OUT, value: owed && direction === 'in' && !owed.project_id ? 'other_receipt' : undefined },
      ...(owed ? [] : [{ name: 'counterparty', label: direction === 'in' ? 'Received from' : 'Paid to', required: true }, { name: 'project_id', label: 'Project', type: 'select' as const, options: [['', 'Not for one project'], ...data.projects.map((p) => [p.id, p.name])] as [string, string][] }]),
      ...(direction === 'out' ? [{ name: 'category', label: 'What for (for example Tiles, Transport)' }] : []),
      { name: 'occurred_on', label: 'Date', type: 'date', value: data.today, max: data.today, required: true },
      { name: 'notes', label: 'Note (optional)' },
    ], done,
  });
}
export const updateForm = (project: Row, today: string, bathrooms: Row[], done: (r: Row) => void) => openForm({
  title: `Site update: ${project.name}`, note: 'Private. Nothing goes on the website until you approve it.', op: 'record_daily_update', args: { project_id: project.id },
  fields: [
    { name: 'visit_date', label: 'Date', type: 'date', value: today, max: today, required: true },
    ...(bathrooms.length > 1 ? [{ name: 'bathroom', label: 'Bathroom', type: 'select' as const, options: [['', 'Whole site'], ...bathrooms.map((b) => [b.label, b.label])] as [string, string][] }] : []),
    { name: 'stage', label: 'Work stage (for example Tiling)', required: true },
    { name: 'private_note', label: 'What was done today', type: 'textarea', required: true },
    { name: 'personnel', label: 'Who was on site' }, { name: 'challenge', label: 'Any problem' }, { name: 'next_step', label: 'Next step' },
  ], done,
});
export const taskForm = (projects: Row[], projectId: string, done: (r: Row) => void) => openForm({
  title: 'New task', op: 'save_task', fields: [
    { name: 'title', label: 'What needs doing', required: true },
    { name: 'project_id', label: 'Project', type: 'select', value: projectId, options: [['', 'General'], ...projects.map((p) => [p.id, p.name])] as [string, string][] },
    { name: 'owner', label: 'Who will do it' }, { name: 'due_date', label: 'Due', type: 'date' },
    { name: 'priority', label: 'Priority', type: 'select', options: [['normal', 'Normal'], ['high', 'High']] },
  ], done,
});
export const taskList = (tasks: Row[]) => tasks.length ? tasks.map((t) => `<li><div><strong>${esc(t.title ?? t.details?.action)}</strong><span>${esc([t.owner, t.due_date && `Due ${day(t.due_date)}`, t.priority === 'high' && 'High priority'].filter(Boolean).join(' · ') || words(t.department))}</span></div><button type="button" class="quiet" data-done="${esc(t.id)}">Done</button></li>`).join('') : '<li><span>Nothing waiting.</span></li>';
/** Marks a task done from any list drawn by taskList(). */
export function watchDone(root: HTMLElement, after: () => void) {
  root.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-done]');
    if (!button) return;
    button.disabled = true; button.textContent = 'Saving…';
    try { await business('save_task', { id: button.dataset.done, status: 'done' }); after(); }
    catch { button.disabled = false; button.textContent = 'Try again'; }
  });
}
