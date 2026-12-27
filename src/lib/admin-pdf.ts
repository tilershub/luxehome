/* Branded customer documents. They are built only from customer-safe fields:
   never pass a quotation's costs, commission or margin into this file. */
import type { jsPDF as Pdf } from 'jspdf';
import { words, type Row } from './business-app';

const INK = '#2b322a', SOFT = '#5d675b', SAGE = '#5c6b56', GOLD = '#a5822f', LINE = '#d9dbd2';
const L = 18, R = 192, W = R - L;
const lkr = (v: unknown) => `LKR ${Math.round(Number(v) || 0).toLocaleString('en-US')}`;
const date = (v: unknown) => v ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
const CONTACT = 'luxehome.lk';

/** What the customer reads instead of our cost-list wording. */
const PLAIN: [RegExp, string][] = [
  [/^Tiles$/, 'Wall and floor tiles'], [/^Tiling labour$/, 'Tile laying'], [/^Tile fixing materials$/, 'Tile adhesive and grout'],
  [/^Civil work.*/, 'Civil and masonry work'], [/^Plumbing, exposed fittings$/, 'Plumbing, with shower and taps mounted on the wall'], [/^Plumbing, concealed fittings$/, 'Plumbing, with shower pipes and valves hidden inside the wall'],
  [/^Bathware, exposed fittings$/, 'Bathware set, with wall-mounted shower and tap fittings'], [/^Bathware, concealed fittings$/, 'Bathware set, with hidden shower and tap fittings'],
  [/^Design and planning$/, 'Design and planning'], [/^Transportation$/, 'Transport'], [/^Bathtub allowance$/, 'Bathtub'],
];
export const plain = (text: string) => PLAIN.reduce((t, [from, to]) => t.replace(from, to), text);

class Page {
  y = 0;
  constructor(public d: Pdf, private foot: string) { this.top(true); }
  top(first = false) {
    const d = this.d;
    d.setFillColor(SAGE); d.rect(0, 0, 210, first ? 30 : 14, 'F');
    d.setTextColor('#ffffff'); d.setFont('times', 'normal'); d.setFontSize(first ? 23 : 13); d.text('BathSpace', L, first ? 16 : 9.4);
    if (first) { d.setFont('helvetica', 'normal'); d.setFontSize(9.5); d.text('by LUXEhome (Pvt) Ltd', L, 22.5); d.text(CONTACT, R, 22.5, { align: 'right' }); }
    this.y = first ? 43 : 25;
  }
  room(h: number) { if (this.y + h > 276) { this.d.addPage(); this.top(); } }
  put(text: string, o: { size?: number; bold?: boolean; color?: string; x?: number; w?: number; serif?: boolean; gap?: number } = {}) {
    const d = this.d, size = o.size ?? 10.5, x = o.x ?? L, h = size * 0.46;
    d.setFont(o.serif ? 'times' : 'helvetica', o.bold ? 'bold' : 'normal'); d.setFontSize(size);
    for (const line of d.splitTextToSize(text, o.w ?? W) as string[]) { this.room(h); d.setFont(o.serif ? 'times' : 'helvetica', o.bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(o.color ?? INK); d.text(line, x, this.y); this.y += h; }
    this.y += o.gap ?? 1.5;
  }
  head(text: string) { this.room(22); this.y += 5; this.put(text, { size: 15, serif: true, color: SAGE, gap: 1 }); this.d.setDrawColor(LINE); this.d.line(L, this.y - 3, R, this.y - 3); this.y += 3; }
  dot(text: string) { this.room(7); this.d.setFillColor(GOLD); this.d.circle(L + 1.2, this.y - 1.3, 0.7, 'F'); this.put(text, { x: L + 5, w: W - 5 }); }
  /** Short items in two columns, so a quotation stays on two pages. */
  dots(list: string[]) {
    const d = this.d, w = W / 2 - 9; d.setFont('helvetica', 'normal'); d.setFontSize(10.5);
    for (let i = 0; i < list.length; i += 2) {
      const cells = list.slice(i, i + 2).map((t) => d.splitTextToSize(t, w) as string[]), h = Math.max(...cells.map((c) => c.length)) * 4.9 + 1.6; this.room(h);
      d.setFont('helvetica', 'normal'); d.setFontSize(10.5); d.setTextColor(INK); d.setFillColor(GOLD);
      cells.forEach((c, k) => { const x = L + k * (W / 2 + 2); d.circle(x + 1.2, this.y - 1.3, 0.7, 'F'); c.forEach((t, n) => d.text(t, x + 5, this.y + n * 4.9)); }); this.y += h;
    }
  }
  pair(label: string, value: string, bold = false, note = '') {
    const d = this.d; d.setFont('helvetica', 'normal'); d.setFontSize(10.5);
    const lines = d.splitTextToSize(label, W - 55) as string[]; this.room(lines.length * 5 + 3);
    d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(bold ? 12 : 10.5); d.setTextColor(INK); d.text(lines, L, this.y); d.text(value, R, this.y, { align: 'right' });
    this.y += lines.length * 5 - 1; if (note) { this.y += 1; this.put(note, { color: SOFT, size: 9.5, gap: 0 }); this.y -= 1.5; } d.setDrawColor(LINE); d.line(L, this.y - 1, R, this.y - 1); this.y += 5;
  }
  sign(left: string, right: string) { this.room(32); this.y += 20; const d = this.d; d.setDrawColor(SOFT); d.line(L, this.y, L + 70, this.y); d.line(R - 70, this.y, R, this.y); this.y += 5; d.setFont('helvetica', 'normal'); d.setFontSize(9.5); d.setTextColor(SOFT); d.text(left, L, this.y); d.text(right, R - 70, this.y); this.y += 6; }
  end() { const d = this.d, n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); d.setFont('helvetica', 'normal'); d.setFontSize(8.5); d.setTextColor(SOFT); d.text(this.foot, L, 288); d.text(`Page ${i} of ${n}`, R, 288, { align: 'right' }); } return d; }
}
async function start(foot: string) { const { jsPDF } = await import('jspdf'); return new Page(new jsPDF({ unit: 'mm', format: 'a4', compress: true }), foot); }
const title = (p: Page, name: string, no: string, facts: [string, unknown][]) => {
  p.put(name, { size: 24, serif: true, gap: 2 }); p.put(no, { size: 10.5, color: SOFT, gap: 4 });
  for (const [k, v] of facts) if (v) { p.room(7); const y = p.y; p.put(k, { color: SOFT, w: 38 }); p.y = y; p.put(String(v), { x: L + 40, w: W - 40 }); }
};

export async function quotationPdf(r: Row) {
  const q = r.quotation, no = `${r.numbers?.quotation ?? 'LX'}-${q.id}${q.revision > 1 ? `-R${q.revision}` : ''}`;
  const p = await start(`Quotation ${no}`);
  title(p, 'Quotation', no, [['Prepared for', r.customer?.name], ['Location', r.customer?.location], ['Project', q.title], ['Option', r.options?.length > 1 ? q.option_label : ''], ['Date', date(q.sent_on ?? r.today)], ['Valid until', date(q.valid_until)]]);
  if (r.template?.intro) { p.y += 4; p.put(r.template.intro); }
  if (r.options?.length > 1) { p.head('Your options'); for (const o of r.options) { p.pair(`${o.label}${o.id === q.id ? ' (this quotation)' : ''}`, lkr(o.net_price), false, o.note ?? ''); } }
  else if (q.option_note) { p.y += 2; p.put(q.option_note); }
  p.head('What is included');
  const groups = new Map<string, string[]>();
  for (const i of q.items as Row[]) {
    const m = /^([^:]{1,60}): (.+)$/.exec(i.description), room = m?.[1] ?? '', text = plain(m?.[2] ?? i.description), n = Number(i.quantity);
    const size = i.unit === 'sqft' && !/laying|adhesive|tiles$/i.test(text) ? `, about ${Math.round(n)} sq.ft` : i.unit !== 'sqft' && n !== 1 ? `, ${n}${['bathroom', 'quotation', 'each'].includes(i.unit) || !i.unit ? '' : ` ${i.unit}`}` : '';
    groups.set(room, [...(groups.get(room) ?? []), text + size]);
  }
  for (const [room, list] of [...groups].sort((a, b) => Number(!a[0]) - Number(!b[0]))) { p.room(16); if (room || groups.size > 1) p.put(room || 'For the whole project', { bold: true, size: 11.5, gap: 1.5 }); p.dots(list); p.y += 2; }
  if (q.materials_note) { p.head('Materials chosen'); p.put(q.materials_note); }
  if (q.exclusions?.length) { p.head('Not included'); q.exclusions.forEach((t: string) => p.dot(t)); }
  p.head('Price');
  if (Number(q.discount_lkr) > 0) { p.pair('Price', lkr(q.price_total)); p.pair(`Discount${Number(q.discount_percent) ? ` (${Math.round(q.discount_percent * 10) / 10}%)` : ''}`, `- ${lkr(q.discount_lkr)}`); }
  p.pair('Total to pay', lkr(q.net_price), true);
  p.head('Payments'); for (const x of q.payment_schedule ?? []) p.pair(`${x.stage ?? x.label}${x.percent ? ` (${Math.round(x.percent)}%)` : ''}`, lkr(x.amount));
  if (q.work_type === 'bathroom') { p.head('Warranty'); for (const [k, y] of Object.entries(r.warranties ?? {})) p.dot(`${k === 'service' ? 'Overall project service' : words(k)}: ${y} years from handover`); p.put('Products also carry their manufacturer’s own warranty, where given.', { color: SOFT }); }
  if (r.template?.terms?.length) { p.head('Terms'); r.template.terms.forEach((t: string) => p.dot(t)); }
  p.sign('For LUXEhome (Pvt) Ltd', 'Accepted by customer, and date');
  return { doc: p.end(), name: `BathSpace-Quotation-${no}.pdf` };
}

export async function receiptPdf(r: Row) {
  const t = r.transaction, no = `${r.numbers?.receipt ?? 'LX'}-${t.id}`, p = await start(`Receipt ${no}`);
  title(p, 'Payment receipt', no, [['Received from', r.customer ?? t.counterparty], ['Date', date(t.occurred_on)], ['For', t.kind === 'site_visit_receipt' ? 'BathSpace site visit' : [r.project, t.payment_stage && words(t.payment_stage)].filter(Boolean).join(', ')], ['Paid by', t.payment_method && words(t.payment_method)]]);
  p.y += 6; p.pair('Amount received', lkr(t.amount), true);
  if (r.money?.revised_contract) { p.head('Project account today'); p.pair('Contract value', lkr(r.money.revised_contract)); p.pair('Total received', lkr(r.money.received)); p.pair('Still to pay', lkr(Math.max(0, r.money.still_to_receive))); }
  p.y += 6; p.put('Thank you for your payment.'); p.sign('For LUXEhome (Pvt) Ltd', 'Received by');
  return { doc: p.end(), name: `BathSpace-Receipt-${no}.pdf` };
}

export async function warrantyPdf(r: Row) {
  const x = r.project, no = `${r.numbers?.warranty ?? 'LX'}-W-${x.id}`, p = await start(`Handover and warranty ${no}`);
  const ours = r.warranties.filter((w: Row) => w.provider !== 'manufacturer'), maker = r.warranties.filter((w: Row) => w.provider === 'manufacturer');
  title(p, 'Handover and warranty certificate', no, [['Customer', r.customer], ['Project', x.name], ['Location', x.location], ['Bathrooms', (r.bathrooms ?? []).join(', ')], ['Handed over', date(x.handover_date)]]);
  p.head('BathSpace warranty');
  for (const w of ours) { p.pair(`${words(w.cover)}${w.period_label ? `, ${w.period_label}` : ''}`, `${date(w.starts_on)} to ${date(w.ends_on)}`, false, w.terms ?? ''); }
  if (maker.length) { p.head('Manufacturer warranties'); p.put('Given by the manufacturer, on the manufacturer’s own terms.', { color: SOFT, gap: 4 }); for (const w of maker) p.pair([w.cover, w.manufacturer, w.period_label].filter(Boolean).join(', '), w.ends_on ? `until ${date(w.ends_on)}` : ''); }
  if (r.tests?.length) { p.head('Tests passed'); for (const t of r.tests) p.pair(words(t.type), date(t.completed_on)); }
  p.head('If something goes wrong'); p.put(`Contact us through ${CONTACT} with your certificate number and a photo of the problem. We will arrange a visit.`);
  p.sign('For LUXEhome (Pvt) Ltd', 'Received by customer, and date');
  return { doc: p.end(), name: `BathSpace-Warranty-${no}.pdf` };
}

/** On a phone this opens the share sheet (WhatsApp, email); elsewhere it downloads. */
export async function deliver({ doc, name }: { doc: Pdf; name: string }) {
  const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  doc.save(name);
}
