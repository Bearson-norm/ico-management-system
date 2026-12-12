import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sync = require('../../lib/mtc/bulk-history-sync.ts');

function createMockTx(initialPotongans = [], sparepartState = { aktif: true }) {
  let nextId = 100;
  const potongans = initialPotongans.map((p) => ({ ...p }));
  const spState = { ...sparepartState };

  const tx = {
    potonganFisik: {
      async findMany({ where }) {
        return potongans
          .filter((p) => p.sparepartId === where.sparepartId && (!where.status || p.status === where.status))
          .sort((a, b) => a.tanggalMasuk - b.tanggalMasuk || a.id - b.id)
          .map((p) => ({ ...p }));
      },
      async update({ where, data }) {
        const idx = potongans.findIndex((p) => p.id === where.id);
        if (idx < 0) throw new Error(`Potongan #${where.id} not found`);
        potongans[idx] = { ...potongans[idx], ...data };
        return { ...potongans[idx] };
      },
      async create({ data }) {
        const row = { id: nextId++, ...data };
        potongans.push(row);
        return { ...row };
      },
      async delete({ where }) {
        const idx = potongans.findIndex((p) => p.id === where.id);
        if (idx >= 0) potongans.splice(idx, 1);
      },
      async count({ where }) {
        return potongans.filter(
          (p) => p.sparepartId === where.sparepartId && (!where.status || p.status === where.status)
        ).length;
      },
    },
    sparepart: {
      async update({ data }) {
        Object.assign(spState, data);
        return { ...spState };
      },
    },
  };

  return { tx, potongans, spState };
}

describe('bulk-history-sync', () => {
  const nymhy = {
    id: 'MTC-SP-423',
    nama: 'Kabel NYMHY 3x2.5',
    uom: 'Meter',
    aktif: true,
    dapatDibeliUlang: true,
  };

  it('parses and updates [Potongan Asal] tag in keterangan while preserving [Mesin] and notes', () => {
    const raw =
      '[Mesin: Line 1] [Potongan Asal: "Roll PO 001", Pakai: 13 Meter, Sisa: 6 Meter] Tarik kabel panel';
    const parsed = sync.parsePotonganTag(raw);
    assert.deepEqual(parsed, {
      asal: 'Roll PO 001',
      pakai: 13,
      sisa: 6,
      uom: 'Meter',
    });

    const updated = sync.syncPotonganTagInKeterangan(raw, 11, 8);
    assert.equal(
      updated,
      '[Mesin: Line 1] [Potongan Asal: "Roll PO 001", Pakai: 11 Meter, Sisa: 8 Meter] Tarik kabel panel'
    );
  });

  it('reproduces & fixes NYMHY 3x2.5 case: initial 19, out 13 (sisa 6), adjust 13 -> 11 => total becomes 8', async () => {
    const { tx, potongans } = createMockTx([
      {
        id: 1,
        sparepartId: nymhy.id,
        panjangAwal: 19,
        panjangSisa: 6,
        asal: 'Roll NYMHY 19m',
        tanggalMasuk: new Date('2026-12-01T00:00:00Z'),
        status: 'aktif',
      },
    ]);

    const delta = sync.computeMovementBulkDelta('OUT', 13, 11);
    assert.equal(delta, 2);

    const res = await sync.applyBulkPotonganDelta(tx, {
      sparepart: nymhy,
      stockDelta: delta,
      preferredAsal: 'Roll NYMHY 19m',
      fallbackTanggal: new Date('2026-12-12T12:00:00Z'),
      fallbackPanjangAwal: 13,
    });

    assert.equal(res.primaryPotonganSisa, 8);
    assert.equal(res.totalRemaining, 8);
    assert.equal(potongans.length, 1);
    assert.equal(potongans[0].panjangSisa, 8);
    assert.equal(potongans[0].panjangAwal, 19);
  });

  it('deducts extra length when OUT qty is increased (13 -> 15 => sisa 6 -> 4)', async () => {
    const { tx, potongans } = createMockTx([
      {
        id: 1,
        sparepartId: nymhy.id,
        panjangAwal: 19,
        panjangSisa: 6,
        asal: 'Roll NYMHY 19m',
        tanggalMasuk: new Date('2026-12-01T00:00:00Z'),
        status: 'aktif',
      },
    ]);

    const delta = sync.computeMovementBulkDelta('OUT', 13, 15);
    assert.equal(delta, -2);

    const res = await sync.applyBulkPotonganDelta(tx, {
      sparepart: nymhy,
      stockDelta: delta,
      preferredAsal: 'Roll NYMHY 19m',
    });

    assert.equal(res.primaryPotonganSisa, 4);
    assert.equal(res.totalRemaining, 4);
    assert.equal(potongans[0].panjangSisa, 4);
  });

  it('rejects OUT increase exceeding available potonganFisik stock without mutating state', async () => {
    const { tx, potongans } = createMockTx([
      {
        id: 1,
        sparepartId: nymhy.id,
        panjangAwal: 19,
        panjangSisa: 6,
        asal: 'Roll NYMHY 19m',
        tanggalMasuk: new Date('2026-12-01T00:00:00Z'),
        status: 'aktif',
      },
    ]);

    const delta = sync.computeMovementBulkDelta('OUT', 13, 20);
    assert.equal(delta, -7);

    await assert.rejects(
      () =>
        sync.applyBulkPotonganDelta(tx, {
          sparepart: nymhy,
          stockDelta: delta,
          preferredAsal: 'Roll NYMHY 19m',
        }),
      (err) => err instanceof sync.BulkStockError && err.statusCode === 400
    );

    assert.equal(potongans[0].panjangSisa, 6);
  });

  it('re-creates deleted potongan and reactivates sparepart when a depleted OUT is adjusted down', async () => {
    const nonRebuyable = { ...nymhy, aktif: false, dapatDibeliUlang: false };
    const { tx, potongans, spState } = createMockTx([], { aktif: false });

    const delta = sync.computeMovementBulkDelta('OUT', 13, 11); // +2 returned
    const res = await sync.applyBulkPotonganDelta(tx, {
      sparepart: nonRebuyable,
      stockDelta: delta,
      preferredAsal: 'Sisa Project A',
      fallbackTanggal: new Date('2026-12-12T12:00:00Z'),
      fallbackPanjangAwal: 13,
    });

    assert.equal(res.primaryPotonganSisa, 2);
    assert.equal(res.totalRemaining, 2);
    assert.equal(potongans.length, 1);
    assert.equal(potongans[0].asal, 'Sisa Project A');
    assert.equal(potongans[0].panjangSisa, 2);
    assert.equal(potongans[0].panjangAwal, 13);
    assert.equal(spState.aktif, true);
  });

  it('restores full qty when deleting a bulk OUT movement (sisa 6 + deleted out 13 => 19)', async () => {
    const { tx, potongans } = createMockTx([
      {
        id: 1,
        sparepartId: nymhy.id,
        panjangAwal: 19,
        panjangSisa: 6,
        asal: 'Roll NYMHY 19m',
        tanggalMasuk: new Date('2026-12-01T00:00:00Z'),
        status: 'aktif',
      },
    ]);

    const delta = sync.computeMovementBulkDelta('OUT', 13, 0);
    assert.equal(delta, 13);

    const res = await sync.applyBulkPotonganDelta(tx, {
      sparepart: nymhy,
      stockDelta: delta,
      preferredAsal: 'Roll NYMHY 19m',
    });

    assert.equal(res.primaryPotonganSisa, 19);
    assert.equal(res.totalRemaining, 19);
    assert.equal(potongans[0].panjangSisa, 19);
  });

  it('deletes potongan and deactivates non-rebuyable sparepart when depleted to 0', async () => {
    const nonRebuyable = { ...nymhy, aktif: true, dapatDibeliUlang: false };
    const { tx, potongans, spState } = createMockTx(
      [
        {
          id: 1,
          sparepartId: nymhy.id,
          panjangAwal: 19,
          panjangSisa: 6,
          asal: 'Sisa Project B',
          tanggalMasuk: new Date('2026-12-01T00:00:00Z'),
          status: 'aktif',
        },
      ],
      { aktif: true }
    );

    const delta = sync.computeMovementBulkDelta('OUT', 13, 19); // -6
    const res = await sync.applyBulkPotonganDelta(tx, {
      sparepart: nonRebuyable,
      stockDelta: delta,
      preferredAsal: 'Sisa Project B',
    });

    assert.equal(res.primaryPotonganSisa, 0);
    assert.equal(res.totalRemaining, 0);
    assert.equal(potongans.length, 0);
    assert.equal(spState.aktif, false);
  });
});
