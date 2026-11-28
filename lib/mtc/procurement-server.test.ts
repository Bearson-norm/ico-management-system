import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PENDING_ARRIVAL_WHERE,
  archiveOrReopenProcurementItems,
  buildActiveTrackingSyncWhere,
  buildOpenLocalPrsWhere,
  matchesActiveTrackingSyncFilter,
  syncSparepartProcurement,
} from './procurement-server';

function makeFakeDb(pendingRows: any[], sparepartRow = { avgLeadTime: 10, maxLeadTime: 12 }) {
  const calls: { findManyWhere?: any; updateArgs?: any } = {};
  const db = {
    procurementTracking: {
      findMany: async (args: any) => {
        calls.findManyWhere = args.where;
        return pendingRows;
      },
    },
    sparepart: {
      findUnique: async () => sparepartRow,
      update: async (args: any) => {
        calls.updateArgs = args;
        return args;
      },
    },
  };
  return { db, calls };
}

test('syncSparepartProcurement queries active pending arrivals (including null statusPo) and aggregates multi-PO summary', async () => {
  const { db, calls } = makeFakeDb([
    {
      qty: 15,
      nomorPr: 'PR05100',
      nomorPo: null,
      statusPr: 'TO_APPROVE',
      statusPo: null,
      tanggalTerima: null,
      linkedPartsJson: JSON.stringify({ type: 'pack', isPackMode: true, qtyPerPack: 10, isConvertedToUnits: true }),
    },
    {
      qty: 4,
      nomorPr: 'PR05101',
      nomorPo: 'P14905',
      statusPr: 'PO',
      statusPo: 'PO',
      tanggalTerima: null,
      linkedPartsJson: null,
    },
  ]);

  await syncSparepartProcurement(db, 'MTC-SP-001', {
    candidateHarga: 25000,
    allowHargaUpdate: true,
    odooNotes: '[]',
  });

  assert.deepEqual(calls.findManyWhere, {
    sparepartId: 'MTC-SP-001',
    ...PENDING_ARRIVAL_WHERE,
  });
  assert.deepEqual(calls.updateArgs, {
    where: { id: 'MTC-SP-001' },
    data: {
      purchasingStatus: 'PO',
      purchasingQty: 19,
      purchasingNoPr: 'PR05100',
      purchasingNoPo: 'P14905',
      odooNotes: '[]',
      harga: 25000,
    },
  });
});

test('syncSparepartProcurement clears dates and status to NONE when no pending items remain and updates lead time when flagged', async () => {
  const { db, calls } = makeFakeDb([], { avgLeadTime: 10, maxLeadTime: 12 });

  await syncSparepartProcurement(db, 'MTC-SP-002', {
    updateLeadTime: true,
    leadTimeStartDate: new Date('2026-10-01T00:00:00Z'),
    leadTimeReceiptDate: new Date('2026-10-21T00:00:00Z'),
  });

  assert.deepEqual(calls.updateArgs, {
    where: { id: 'MTC-SP-002' },
    data: {
      purchasingStatus: 'NONE',
      purchasingQty: 0,
      purchasingNoPr: null,
      purchasingNoPo: null,
      prDate: null,
      poDate: null,
      avgLeadTime: 12,
      maxLeadTime: 20,
    },
  });
});

test('archiveOrReopenProcurementItems archives eligible stale items, skips already received, and syncs sparepart badges', async () => {
  const updatedTrackings: any[] = [];
  const syncedSparepartUpdates: any[] = [];
  const rows = [
    {
      id: 10,
      sparepartId: 'MTC-SP-001',
      statusPr: 'PO',
      statusPo: 'PO',
      nomorPr: 'PR010',
      nomorPo: 'PO010',
      tanggalTerima: null,
      qty: 5,
      linkedPartsJson: null,
    },
    {
      id: 11,
      sparepartId: 'MTC-SP-001',
      statusPr: 'RECEIVED',
      statusPo: 'DONE',
      nomorPr: 'PR011',
      nomorPo: 'PO011',
      tanggalTerima: new Date('2026-10-01T00:00:00Z'),
      qty: 2,
      linkedPartsJson: null,
    },
  ];

  const db = {
    procurementTracking: {
      findMany: async (args: any) => {
        if (args.where?.id?.in) return rows;
        return [];
      },
      update: async (args: any) => {
        updatedTrackings.push(args);
        return args;
      },
    },
    sparepart: {
      update: async (args: any) => {
        syncedSparepartUpdates.push(args);
        return args;
      },
    },
  };

  const result = await archiveOrReopenProcurementItems(db, {
    action: 'archive',
    ids: [10, 11],
    reason: 'PO lama tidak ada kabar',
  });

  assert.equal(result.processedIds.length, 1);
  assert.deepEqual(result.processedIds, [10]);
  assert.deepEqual(result.skippedIds, [11]);
  assert.equal(updatedTrackings[0].where.id, 10);
  assert.equal(updatedTrackings[0].data.statusPr, 'CANCELLED');
  assert.equal(updatedTrackings[0].data.statusPo, 'CANCELLED');
  const meta = JSON.parse(updatedTrackings[0].data.linkedPartsJson);
  assert.equal(meta.manuallyArchived, true);
  assert.equal(meta.prevStatusPr, 'PO');
  assert.equal(meta.prevStatusPo, 'PO');
  assert.equal(syncedSparepartUpdates.length, 1);
  assert.equal(syncedSparepartUpdates[0].data.purchasingStatus, 'NONE');
});

test('archiveOrReopenProcurementItems restores manually archived items back to previous PR/PO status', async () => {
  const updatedTrackings: any[] = [];
  const syncedSparepartUpdates: any[] = [];
  const rows = [
    {
      id: 20,
      sparepartId: 'MTC-SP-005',
      statusPr: 'CANCELLED',
      statusPo: 'CANCELLED',
      nomorPr: 'PR020',
      nomorPo: 'PO020',
      tanggalTerima: null,
      qty: 4,
      linkedPartsJson: JSON.stringify({
        manuallyArchived: true,
        manuallyArchivedAt: '2026-11-18T00:00:00.000Z',
        prevStatusPr: 'PO',
        prevStatusPo: null,
      }),
    },
  ];

  const db = {
    procurementTracking: {
      findMany: async (args: any) => {
        if (args.where?.id?.in) return rows;
        return [
          {
            qty: 4,
            nomorPr: 'PR020',
            nomorPo: 'PO020',
            statusPr: 'PO',
            statusPo: null,
            tanggalTerima: null,
            linkedPartsJson: null,
          },
        ];
      },
      update: async (args: any) => {
        updatedTrackings.push(args);
        return args;
      },
    },
    sparepart: {
      update: async (args: any) => {
        syncedSparepartUpdates.push(args);
        return args;
      },
    },
  };

  const result = await archiveOrReopenProcurementItems(db, {
    action: 'reopen',
    ids: [20],
  });

  assert.deepEqual(result.processedIds, [20]);
  assert.equal(updatedTrackings[0].data.statusPr, 'PO');
  assert.equal(updatedTrackings[0].data.statusPo, null);
  assert.equal(updatedTrackings[0].data.linkedPartsJson, null);
  assert.equal(syncedSparepartUpdates[0].data.purchasingStatus, 'PO');
  assert.equal(syncedSparepartUpdates[0].data.purchasingNoPo, 'PO020');
});

test('buildActiveTrackingSyncWhere includes statusPo: null and excludes statusPr: null (non-nullable column)', () => {
  const cutoff = new Date('2026-08-29T00:00:00Z');
  const where = buildActiveTrackingSyncWhere(cutoff);
  const serialized = JSON.stringify(where);

  assert.equal(serialized.includes('"statusPo":null'), true);
  assert.equal(serialized.includes('"statusPr":null'), false);
  assert.equal(serialized.includes('manuallyArchived'), true);

  // Verify the DONE and CANCELLED guards both explicitly allow statusPo: null
  const doneGuard = where.AND[1];
  const cancelGuard = where.AND[3];
  assert.deepEqual(doneGuard.OR?.[0], { statusPo: null });
  assert.deepEqual(cancelGuard.OR?.[0], { statusPo: null });
});

test('buildOpenLocalPrsWhere includes statusPo: null and excludes manuallyArchived items', () => {
  const where = buildOpenLocalPrsWhere();
  const serialized = JSON.stringify(where);

  assert.equal(serialized.includes('"statusPo":null'), true);
  assert.equal(serialized.includes('"statusPr":null'), false);
  assert.equal(serialized.includes('manuallyArchived'), true);
});

test('matchesActiveTrackingSyncFilter includes PR05398-style APPROVED rows with null statusPo and excludes DONE/CANCELLED/archived', () => {
  const checkDaysAgo = new Date('2026-08-29T00:00:00Z');

  // PR05398 before sync: APPROVED PR, statusPo null, nomorPo null -> MUST be included!
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR05398',
        nomorPo: null,
        statusPr: 'APPROVED',
        statusPo: null,
        tanggalTerima: null,
        linkGr: null,
        linkedPartsJson: null,
      },
      checkDaysAgo
    ),
    true
  );

  // Active PO
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR05398',
        nomorPo: 'P16145',
        statusPr: 'PO',
        statusPo: 'PO',
        tanggalTerima: null,
        linkGr: null,
        linkedPartsJson: null,
      },
      checkDaysAgo
    ),
    true
  );

  // Completed DONE + RECEIVED older than 90 days with good.received link -> excluded
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR04000',
        nomorPo: 'P13000',
        statusPr: 'RECEIVED',
        statusPo: 'DONE',
        tanggalTerima: new Date('2026-07-01T00:00:00Z'),
        linkGr: 'https://foomx.odoo.com/web#id=10&model=good.received&view_type=form',
        linkedPartsJson: null,
      },
      checkDaysAgo
    ),
    false
  );

  // Completed DONE + stock.picking fallback link -> still included for good.received upgrade
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR04001',
        nomorPo: 'P13001',
        statusPr: 'RECEIVED',
        statusPo: 'DONE',
        tanggalTerima: new Date('2026-07-01T00:00:00Z'),
        linkGr: 'https://foomx.odoo.com/web#id=11&model=stock.picking&view_type=form',
        linkedPartsJson: null,
      },
      checkDaysAgo
    ),
    true
  );

  // Manually archived -> excluded even if nomorPr present
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR03999',
        nomorPo: null,
        statusPr: 'APPROVED',
        statusPo: null,
        tanggalTerima: null,
        linkGr: null,
        linkedPartsJson: JSON.stringify({ manuallyArchived: true }),
      },
      checkDaysAgo
    ),
    false
  );

  // Cancelled -> excluded
  assert.equal(
    matchesActiveTrackingSyncFilter(
      {
        nomorPr: 'PR03998',
        nomorPo: null,
        statusPr: 'CANCELLED',
        statusPo: 'CANCELLED',
        tanggalTerima: null,
        linkGr: null,
        linkedPartsJson: null,
      },
      checkDaysAgo
    ),
    false
  );
});
