// Internal-only data stored in the admin-protected notes field. The marker is
// kept out of customer-facing notes and the CRM notes editor; existing prose
// survives unchanged. No payment is inferred from a status or tag.
const keys = ['qualified', 'paidVisit', 'confirmedJob'];
const prefix = '[bathspace-funnel:v1]';

export function parseFunnelDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

export function readFunnel(raw) {
  const text = String(raw || '');
  const lines = text.split('\n');
  const last = lines.at(-1) || '';
  const empty = { qualified: '', paidVisit: '', confirmedJob: '' };
  if (!last.startsWith(prefix)) return { notes: text, milestones: empty };
  try {
    const data = JSON.parse(last.slice(prefix.length));
    if (typeof data !== 'object' || data === null || Array.isArray(data)
      || !keys.every(key => data[key] === '' || Boolean(parseFunnelDate(data[key])))) {
      return { notes: text, milestones: empty };
    }
    return {
      notes: lines.slice(0, -1).join('\n').replace(/\n$/, ''),
      milestones: Object.fromEntries(keys.map(key => [key, data[key]]))
    };
  } catch {
    return { notes: text, milestones: empty };
  }
}

export function writeFunnel(notes, milestones) {
  const text = String(notes || '').trim();
  const clean = Object.fromEntries(keys.map(key => [key, parseFunnelDate(milestones[key])]));
  if (!Object.values(clean).some(Boolean)) return text || null;
  return [text, prefix + JSON.stringify(clean)].filter(Boolean).join('\n\n');
}

function campaignToken(value) {
  // UTM data is visitor supplied. Do not show links, addresses, or raw click IDs.
  const token = String(value || '').trim();
  return /^[\p{L}\p{N} _.-]{1,80}$/u.test(token) ? token : '';
}

export function enquirySource(item) {
  let url;
  try {
    url = new URL(item.source_url || '');
  } catch {
    // Older records may not have a source URL.
  }
  const tag = key => campaignToken(item[key]) || campaignToken(url?.searchParams.get(key));
  const source = tag('utm_source').toLowerCase();
  const medium = tag('utm_medium');
  const campaign = tag('utm_campaign');
  const aliases = { fb: 'Facebook', facebook: 'Facebook', ig: 'Instagram', instagram: 'Instagram', meta: 'Meta', google: 'Google', tiktok: 'TikTok', whatsapp: 'WhatsApp' };
  const channel = source === 'website' || source === 'blog' || medium.toLowerCase() === 'internal'
    ? 'Website (internal tag)'
    : Object.hasOwn(aliases, source) ? aliases[source] : source || 'Unattributed';
  return { channel, medium, campaign };
}

const colomboFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Colombo', day: '2-digit', month: '2-digit', year: 'numeric'
});

export function sriLankaDate(value = new Date()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = colomboFormatter.formatToParts(date);
  const part = type => parts.find(p => p.type === type)?.value || '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

export function enquiryFunnel(items, month, sourceFilter = '') {
  const rows = new Map();
  const inMonth = day => day.startsWith(month + '-');
  for (const item of items) {
    const { milestones } = readFunnel(item.internal_notes);
    const values = [
      inMonth(sriLankaDate(item.created_at)),
      inMonth(milestones.qualified),
      inMonth(milestones.paidVisit),
      inMonth(milestones.confirmedJob)
    ];
    if (!values.some(Boolean)) continue;
    const { channel, campaign } = enquirySource(item);
    if (sourceFilter && channel !== sourceFilter) continue;
    const group = JSON.stringify([channel, campaign]);
    const row = rows.get(group) || { channel, campaign, enquiries: 0, qualified: 0, paidVisit: 0, confirmedJob: 0 };
    ['enquiries', ...keys].forEach((key, index) => { if (values[index]) row[key]++; });
    rows.set(group, row);
  }
  return [...rows.values()].sort((a, b) =>
    b.paidVisit - a.paidVisit || b.enquiries - a.enquiries || a.channel.localeCompare(b.channel) || a.campaign.localeCompare(b.campaign));
}

export function normalizeEnquiryPhone(value) {
  const number = String(value || '').trim();
  if (!/^[+0-9 ()-]+$/.test(number)) return '';
  const digits = number.replace(/\D/g, '');
  if (number.startsWith('+') || number.startsWith('00')) {
    const international = number.startsWith('00') ? digits.slice(2) : digits;
    return /^[1-9]\d{7,14}$/.test(international) ? international : '';
  }
  if (digits.startsWith('94') && digits.length === 11) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '94' + digits.slice(1);
  if (/^[1-9]\d{8}$/.test(digits)) return '94' + digits;
  return '';
}
