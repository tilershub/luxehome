import test from 'node:test';
import assert from 'node:assert/strict';
import { enquiryFunnel, enquirySource, normalizeEnquiryPhone, parseFunnelDate, readFunnel, sriLankaDate, writeFunnel } from '../src/lib/enquiry-funnel.mjs';

const empty = { qualified: '', paidVisit: '', confirmedJob: '' };

test('round trips verified milestones separately from internal notes', () => {
  const notes = 'Client requested evening call.\nUse main entrance.';
  const milestones = { qualified: '2026-12-01', paidVisit: '2026-12-04', confirmedJob: '' };
  assert.deepEqual(readFunnel(writeFunnel(notes, milestones)), { notes, milestones });
  assert.deepEqual(readFunnel(writeFunnel(notes, empty)), { notes, milestones: empty });
  assert.deepEqual(readFunnel(writeFunnel('', milestones)), { notes: '', milestones });
  assert.equal(writeFunnel('', empty), null);
});

test('keeps old and malformed notes without inferring payments', () => {
  for (const notes of ['Visit scheduled; discuss payment.', 'Old record\n[bathspace-funnel:v1]not json', 'Example\n[bathspace-funnel:v1]{}']) {
    assert.deepEqual(readFunnel(notes), { notes, milestones: empty });
  }
  assert.equal(parseFunnelDate('2026-02-30'), '');
  assert.equal(parseFunnelDate('2024-02-29'), '2024-02-29');
});

test('attributes by tags without exposing raw URLs, raw click IDs or unsafe values', () => {
  assert.deepEqual(enquirySource({
    source_url: 'https://luxehome.lk/book-site-inspection?utm_source=fb&utm_campaign=gampaha_visits&fbclid=private',
    utm_medium: 'paid_social'
  }), { channel: 'Facebook', medium: 'paid_social', campaign: 'gampaha_visits' });
  assert.deepEqual(enquirySource({ utm_source: 'website', utm_medium: 'internal' }),
    { channel: 'Website (internal tag)', medium: 'internal', campaign: '' });
  assert.deepEqual(enquirySource({ utm_source: 'private@customer.example', utm_campaign: '<img>' }),
    { channel: 'Unattributed', medium: '', campaign: '' });
});

test('counts independently by local dates, source and campaign; scheduled is not paid', () => {
  assert.equal(sriLankaDate('2026-11-30T18:31:00Z'), '2026-12-01');
  const data = [
    { created_at: '2026-11-30T18:31:00Z', utm_source: 'fb', utm_campaign: 'local', status: 'scheduled' },
    { created_at: '2026-11-20T12:10:00Z', utm_source: 'facebook', utm_campaign: 'local', status: 'completed',
      internal_notes: writeFunnel('', { qualified: '2026-11-21', paidVisit: '2026-12-02', confirmedJob: '2026-12-03' }) },
    { created_at: '2026-12-01T12:10:00Z', utm_source: 'fb', utm_campaign: 'separate', status: 'scheduled' },
    { created_at: '2026-12-01T12:10:00Z', utm_source: 'google',
      internal_notes: writeFunnel('', { qualified: '2026-12-02', paidVisit: '', confirmedJob: '' }) }
  ];
  assert.deepEqual(enquiryFunnel(data, '2026-12', 'Facebook'), [
    { channel: 'Facebook', campaign: 'local', enquiries: 1, qualified: 0, paidVisit: 1, confirmedJob: 1 },
    { channel: 'Facebook', campaign: 'separate', enquiries: 1, qualified: 0, paidVisit: 0, confirmedJob: 0 }
  ]);
  assert.equal(enquiryFunnel(data, '2026-12').length, 3);
  assert.equal(enquiryFunnel(data, '2026-11')[0].qualified, 1);
});

test('keeps contact buttons for international as well as local WhatsApp numbers', () => {
  assert.equal(normalizeEnquiryPhone('077 123 4567'), '94771234567');
  assert.equal(normalizeEnquiryPhone('+61 400 123 456'), '61400123456');
  assert.equal(normalizeEnquiryPhone('0044 7700 900000'), '447700900000');
  assert.equal(normalizeEnquiryPhone('not a number'), '');
});
