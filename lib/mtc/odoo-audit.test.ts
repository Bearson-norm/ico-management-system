import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOdooAuditDiscrepancies } from './odoo-audit';

test('computeOdooAuditDiscrepancies flags missing PR and confirmed PO missing in web (like PR05398 -> P16145)', () => {
  const result = computeOdooAuditDiscrepancies({
    odooPrs: [
      { id: 5434, name: 'PR05398', state: 'approved', create_date: '2026-11-05 04:37:02', line_ids: [12982, 12983] },
      { id: 5500, name: 'PR05500', state: 'approved', create_date: '2026-11-20 04:00:00', line_ids: [13001], description: 'Bearing baru' },
      { id: 5501, name: 'PR05501', state: 'approved', create_date: '2026-11-21 04:00:00', line_ids: [13002] },
    ],
    odooPosByPr: {
      PR05398: [{ id: 16596, name: 'P16145', state: 'done', origin: 'PR05398', partner_id: [1513, 'PT HUTAMA SINERGI KARYA'] }],
      PR05500: [{ id: 16600, name: 'P16200', state: 'purchase', origin: 'PR05500', partner_id: [2, 'VENDOR A'] }],
      PR05501: [{ id: 16601, name: 'P16201', state: 'draft', origin: 'PR05501', partner_id: [3, 'VENDOR B'] }],
    },
    localTrackings: [
      // PR05398 exists in DB, stuck at APPROVED with no PO
      { id: 2217, nomorPr: 'PR05398', nomorPo: null, statusPr: 'APPROVED', statusPo: null, odooPrLineId: 12982, odooPoLineId: null },
      // PR05501 exists in DB, PO in Odoo is still draft RFQ -> should NOT be flagged as missingPoInWeb
      { id: 2250, nomorPr: 'PR05501', nomorPo: null, statusPr: 'RFQ', statusPo: 'RFQ', odooPrLineId: 13002, odooPoLineId: null },
    ],
  });

  assert.equal(result.summary.missingPrCount, 1);
  assert.equal(result.missingPrInWeb[0].prNo, 'PR05500');
  assert.deepEqual(result.missingPrInWeb[0].poNumbers, ['P16200']);

  assert.equal(result.summary.missingPoCount, 1);
  assert.equal(result.missingPoInWeb[0].prNo, 'PR05398');
  assert.deepEqual(result.missingPoInWeb[0].poNumbers, ['P16145']);
  assert.equal(result.missingPoInWeb[0].vendor, 'PT HUTAMA SINERGI KARYA');
  assert.equal(result.summary.totalIssues, 2);
});

test('computeOdooAuditDiscrepancies ignores manually archived PRs, cancelled PRs, and PRs before minDateStr', () => {
  const result = computeOdooAuditDiscrepancies({
    odooPrs: [
      { id: 100, name: 'PR01000', state: 'approved', create_date: '2026-01-01 00:00:00', line_ids: [1] },
      { id: 101, name: 'PR02000', state: 'cancel', create_date: '2026-11-10 00:00:00', line_ids: [2] },
      { id: 102, name: 'PR03000', state: 'approved', create_date: '2026-11-10 00:00:00', line_ids: [3] },
      { id: 103, name: 'PR04000', state: 'approved', create_date: '2026-11-12 00:00:00', line_ids: [4] },
    ],
    odooPosByPr: {
      PR03000: [{ id: 900, name: 'P15000', state: 'done', origin: 'PR03000' }],
      PR04000: [{ id: 901, name: 'P15001', state: 'done', origin: 'PR04000' }],
    },
    localTrackings: [
      {
        id: 1,
        nomorPr: 'PR03000',
        nomorPo: null,
        statusPr: 'CANCELLED',
        statusPo: 'CANCELLED',
        linkedPartsJson: JSON.stringify({ manuallyArchived: true }),
      },
      {
        id: 2,
        nomorPr: 'PR04000',
        nomorPo: 'P15001',
        statusPr: 'PO',
        statusPo: 'PO',
        odooPrLineId: 4,
        odooPoLineId: 50,
      },
    ],
    minDateStr: '2026-06-01',
  });

  assert.equal(result.summary.missingPrCount, 0);
  assert.equal(result.summary.missingPoCount, 0);
  assert.equal(result.summary.totalIssues, 0);
  assert.equal(result.summary.unlinkedIdsCount, 0);
});

test('computeOdooAuditDiscrepancies does not false-alarm when all local rows for a PR already have POs or are DONE', () => {
  const result = computeOdooAuditDiscrepancies({
    odooPrs: [
      { id: 3103, name: 'PR03103', state: 'approved', create_date: '2026-10-01 00:00:00', line_ids: [10] },
      { id: 3990, name: 'PR03990', state: 'approved', create_date: '2026-10-02 00:00:00', line_ids: [11] },
    ],
    odooPosByPr: {
      PR03103: [
        { id: 1001, name: 'P11969', state: 'done', origin: 'PR03103' },
        { id: 1002, name: 'P16249', state: 'done', origin: 'PR03103' },
      ],
      PR03990: [
        { id: 1003, name: 'P14770', state: 'purchase', origin: 'PR03990' },
        { id: 1004, name: 'P13789', state: 'done', origin: 'PR03990' },
      ],
    },
    localTrackings: [
      { id: 909, nomorPr: 'PR03103', nomorPo: 'P11969', statusPr: 'RECEIVED', statusPo: 'DONE', odooPrLineId: 10, odooPoLineId: 101 },
      { id: 796, nomorPr: 'PR03990', nomorPo: 'P14770', statusPr: 'PO', statusPo: 'PO', odooPrLineId: 11, odooPoLineId: 102 },
    ],
  });

  assert.equal(result.summary.missingPoCount, 0);
  assert.equal(result.summary.totalIssues, 0);
});
