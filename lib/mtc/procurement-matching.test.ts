import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterTrueSplitSiblings,
  matchItemsToLines,
  matchOdooPrLinesToLocal,
  shouldAutoMergeUnreceive,
  shouldRecalculateLeadTimeOnSync,
} from './procurement-matching';

test('matchItemsToLines does NOT attach second unreceived PR line to first PO line when only 1 PO line exists', () => {
  const localItems = [
    {
      id: 101,
      originalName: 'Bearing 6204',
      sparepartId: 'MTC-SP-001',
      qty: 5,
      tanggalTerima: null,
      statusPo: null,
      nomorPo: null,
    },
    {
      id: 102,
      originalName: 'Bearing 6204',
      sparepartId: 'MTC-SP-001',
      qty: 10,
      tanggalTerima: null,
      statusPo: null,
      nomorPo: null,
    },
  ];
  const odooLines = [
    {
      id: 9001,
      name: 'Bearing 6204',
      product_id: [10, 'Bearing 6204'],
      product_qty: 5,
      parentPoName: 'P14900',
    },
  ];

  const matched = matchItemsToLines(localItems, odooLines);
  assert.equal(matched.get(101)?.id, 9001);
  assert.equal(matched.get(102), undefined);
});

test('matchItemsToLines pairs split siblings to the matching PO line without cross-assigning to another same-item PO line', () => {
  const localItems = [
    {
      id: 101,
      originalName: 'Bearing 6204',
      sparepartId: 'MTC-SP-001',
      qty: 3,
      tanggalTerima: '2026-10-02T00:00:00.000Z',
      statusPo: 'PO',
      nomorPo: 'P14900',
    },
    {
      id: 102,
      originalName: 'Bearing 6204',
      sparepartId: 'MTC-SP-001',
      qty: 7,
      tanggalTerima: null,
      statusPo: 'PO',
      nomorPo: 'P14900',
    },
    {
      id: 103,
      originalName: 'Bearing 6204',
      sparepartId: 'MTC-SP-001',
      qty: 5,
      tanggalTerima: null,
      statusPo: 'PO',
      nomorPo: 'P14900',
    },
  ];
  const odooLines = [
    {
      id: 9001,
      name: 'Bearing 6204',
      product_id: [10, 'Bearing 6204'],
      product_qty: 10,
      parentPoName: 'P14900',
    },
    {
      id: 9002,
      name: 'Bearing 6204',
      product_id: [10, 'Bearing 6204'],
      product_qty: 5,
      parentPoName: 'P14900',
    },
  ];

  const matched = matchItemsToLines(localItems, odooLines);
  assert.equal(matched.get(103)?.id, 9002);
  assert.equal(matched.get(101)?.id, 9001);
  assert.equal(matched.get(102)?.id, 9001);

  // Order-independent: even when the standalone line appears first in the array
  const reversedMatched = matchItemsToLines([localItems[2], localItems[1], localItems[0]], odooLines);
  assert.equal(reversedMatched.get(103)?.id, 9002);
  assert.equal(reversedMatched.get(101)?.id, 9001);
  assert.equal(reversedMatched.get(102)?.id, 9001);
});

test('filterTrueSplitSiblings excludes unreceived independent lines and items from other PO lines', () => {
  const line1 = { id: 9001, product_qty: 5, parentPoName: 'P14900' };
  const line2 = { id: 9002, product_qty: 10, parentPoName: 'P14901' };

  const item1 = { id: 101, qty: 5, tanggalTerima: null, statusPo: 'PO', nomorPo: 'P14900' };
  const item2OtherPo = { id: 102, qty: 10, tanggalTerima: null, statusPo: 'PO', nomorPo: 'P14901' };
  const item3UnmatchedUnreceived = { id: 103, qty: 8, tanggalTerima: null, statusPo: null, nomorPo: null };

  const matchedMap = new Map<number, any>([
    [101, line1],
    [102, line2],
  ]);

  const filtered = filterTrueSplitSiblings(
    item1,
    line1,
    [item1, item2OtherPo, item3UnmatchedUnreceived],
    matchedMap
  );
  assert.deepEqual(
    filtered.map((x) => x.id),
    [101]
  );
});

test('shouldAutoMergeUnreceive only merges when evidence of a partial split exists', () => {
  const normalLine1 = { id: 101, originalName: 'Bearing 6204', linkedPartsJson: null };
  const normalLine2 = { id: 102, originalName: 'Bearing 6204', odooNotes: 'PR note biasa', linkedPartsJson: null };
  assert.equal(
    shouldAutoMergeUnreceive(normalLine1, normalLine2, ['[Penerimaan Pengadaan #101 PR: PR05055 / PO: P14900]']),
    false
  );

  const partialSiblingByNotes = {
    id: 103,
    originalName: 'Bearing 6204',
    odooNotes: '[Penerimaan Parsial: 3 diterima tgl 2026-10-02, sisa 7 Pcs menunggu]',
    linkedPartsJson: null,
  };
  assert.equal(
    shouldAutoMergeUnreceive(normalLine1, partialSiblingByNotes, [
      '[Penerimaan Pengadaan #101 (Parsial: 3/10 Pcs) PR: PR05055 / PO: P14900]',
    ]),
    true
  );

  const partialSiblingBySplitId = {
    id: 104,
    originalName: 'Bearing 6204',
    odooNotes: null,
    linkedPartsJson: JSON.stringify({ splitFromId: 101 }),
  };
  assert.equal(shouldAutoMergeUnreceive(normalLine1, partialSiblingBySplitId, []), true);
});

test('shouldRecalculateLeadTimeOnSync only triggers on initial receipt/GR transition', () => {
  assert.equal(shouldRecalculateLeadTimeOnSync(null, 'PO', '2026-10-05', 'PO'), true);
  assert.equal(shouldRecalculateLeadTimeOnSync(null, 'PO', '2026-10-05', 'DONE'), true);
  assert.equal(shouldRecalculateLeadTimeOnSync('2026-10-05', 'PO', '2026-10-05', 'PO'), false);
  assert.equal(shouldRecalculateLeadTimeOnSync('2026-10-05', 'PO', '2026-10-06', 'DONE'), false);
  assert.equal(shouldRecalculateLeadTimeOnSync(null, 'PO', null, 'PO'), false);
});

test('matchOdooPrLinesToLocal matches deterministically via odooPrLineId even when product name changes and protects split siblings', () => {
  const validReqLines = [
    {
      line: { id: 12985, name: 'Air Duster Gun Renamed in Odoo' },
      prodName: 'Air Duster Gun Renamed in Odoo',
      cleanProdName: 'air duster gun renamed in odoo',
      qty: 10,
      price: 80000,
    },
  ];
  const localItems = [
    {
      id: 2217,
      originalName: 'Tembakan Angin TEKIRO',
      qty: 4,
      harga: 80000,
      odooPrLineId: 12985,
      tanggalTerima: '2026-11-10T00:00:00.000Z',
      statusPo: 'DONE',
    },
    {
      id: 2218,
      originalName: 'Tembakan Angin TEKIRO',
      qty: 6,
      harga: 80000,
      odooPrLineId: 12985,
      tanggalTerima: null,
      statusPo: 'PO',
    },
  ];

  const { assignedLocalByLineIdx, usedLocalItemIds } = matchOdooPrLinesToLocal(validReqLines, localItems);
  assert.equal(assignedLocalByLineIdx.get(0)?.id, 2218);
  assert.equal(usedLocalItemIds.has(2217), true);
  assert.equal(usedLocalItemIds.has(2218), true);
});

test('matchItemsToLines binds via odooPoLineId even when PO line uses generic/renamed description and shares line across split siblings', () => {
  const localItems = [
    {
      id: 301,
      originalName: 'Acrylic Putih Kapur 5mm',
      qty: 1,
      odooPoLineId: 51897,
      nomorPo: 'P16145',
    },
    {
      id: 302,
      originalName: 'Acrylic Bening 5mm',
      qty: 1,
      odooPoLineId: 51898,
      nomorPo: 'P16145',
    },
    {
      id: 303,
      originalName: 'Acrylic Bening 5mm',
      qty: 2,
      odooPoLineId: 51898,
      nomorPo: 'P16145',
      tanggalTerima: '2026-11-20T00:00:00.000Z',
    },
  ];
  const poLines = [
    { id: 51897, name: 'EQUIPMENT', product_id: [9743, 'EQUIPMENT'], product_qty: 1, parentPoName: 'P16145' },
    { id: 51898, name: 'EQUIPMENT', product_id: [9743, 'EQUIPMENT'], product_qty: 3, parentPoName: 'P16145' },
  ];

  const matched = matchItemsToLines(localItems, poLines);
  assert.equal(matched.get(301)?.id, 51897);
  assert.equal(matched.get(302)?.id, 51898);
  assert.equal(matched.get(303)?.id, 51898);
});

test('filterTrueSplitSiblings uses odooPoLineId deterministically when present on both rows', () => {
  const line1 = { id: 51897, product_qty: 1, parentPoName: 'P16145' };
  const itemA = { id: 1, qty: 1, odooPoLineId: 51897, nomorPo: 'P16145' };
  const itemSameSplit = { id: 2, qty: 2, odooPoLineId: 51897, nomorPo: 'P16145', tanggalTerima: '2026-11-20' };
  const itemDifferentPoLine = { id: 3, qty: 1, odooPoLineId: 51898, nomorPo: 'P16145', tanggalTerima: '2026-11-20' };

  const matchedMap = new Map<number, any>([[1, line1]]);
  const siblings = filterTrueSplitSiblings(itemA, line1, [itemA, itemSameSplit, itemDifferentPoLine], matchedMap);
  assert.deepEqual(
    siblings.map((s) => s.id),
    [1, 2]
  );
});
