import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireMtcAuth, requireMtcEditor } from '@/lib/auth';
import { ok, err } from '@/lib/utils';
import { computeMovementStockTotals, NOT_HISTORI_SHEETS_WHERE } from '@/lib/mtc/stock-utils';
import {
  applyBulkPotonganDelta,
  BulkStockError,
  computeMovementBulkDelta,
  parsePreferredPotonganAsal,
  syncPotonganTagInKeterangan,
} from '@/lib/mtc/bulk-history-sync';

type RouteCtx = { params: Promise<{ id: string }> | { id: string } };

async function calculateCurrentStock(
  db: any,
  sparepartId: string,
  excludeMovementId?: number
): Promise<number> {
  const movements = await db.stockMovement.findMany({
    where: {
      sparepartId,
      tipe: { in: ['IN', 'OUT'] },
      ...NOT_HISTORI_SHEETS_WHERE,
      ...(excludeMovementId ? { id: { not: excludeMovementId } } : {}),
    },
    select: { tipe: true, qty: true },
  });

  return computeMovementStockTotals(movements, { excludeHistoriSheets: false }).netStock;
}

// ─── PUT /api/mtc/history/[id] - Edit Riwayat Transaksi ──────────────────────
export async function PUT(req: NextRequest, ctx: RouteCtx) {
  const session = (await requireMtcEditor()) || (await requireMtcAuth());
  if (!session) return err('Akses ditolak / Unauthorized', 401);

  const resolvedParams = await ctx.params;
  const id = parseInt(resolvedParams.id, 10);
  if (isNaN(id)) return err('ID transaksi tidak valid', 400);

  const body = await req.json();
  const {
    qty,
    picId,
    tanggal,
    keterangan,
    noReport,
    vendor,
    purchaseType,
    harga,
    kategoriOut,
    sparepartId,
    namaItem,
  } = body;

  try {
    const updatedMovement = await prisma.$transaction(async (tx) => {
      const movement = await tx.stockMovement.findUnique({
        where: { id },
        include: { sparepart: true },
      });

      if (!movement) {
        throw new BulkStockError('Transaksi tidak ditemukan', 404);
      }

      const newQty = qty !== undefined ? parseInt(String(qty), 10) : movement.qty;
      if (isNaN(newQty) || newQty <= 0) {
        throw new BulkStockError('Qty harus angka bulat positif (> 0)', 400);
      }

      const isStockAffectingMovement =
        (movement.tipe === 'IN' || movement.tipe === 'OUT') &&
        movement.purchaseType !== 'histori-sheets';

      let targetSparepart = movement.sparepart;
      let newSparepartId: string | null = movement.sparepartId;
      const sparepartChanged =
        sparepartId !== undefined &&
        ((sparepartId ? String(sparepartId).trim() : '') || null) !== movement.sparepartId;

      if (sparepartId !== undefined) {
        const rawTarget = sparepartId ? String(sparepartId).trim() : '';
        newSparepartId = rawTarget || null;

        if (newSparepartId !== movement.sparepartId) {
          if (newSparepartId) {
            const found = await tx.sparepart.findUnique({ where: { id: newSparepartId } });
            if (!found) throw new BulkStockError(`Sparepart ${newSparepartId} tidak ditemukan`, 404);
            targetSparepart = found;
          } else {
            targetSparepart = null;
          }
        }
      }

      let syncedPrimaryPotonganSisa: number | null = null;
      const preferredAsal = parsePreferredPotonganAsal(movement.keterangan);

      if (isStockAffectingMovement) {
        if (sparepartChanged) {
          if (movement.sparepartId && movement.sparepart) {
            if (movement.sparepart.tipeUkur === 'bulk') {
              const revertDelta = computeMovementBulkDelta(movement.tipe, movement.qty, 0);
              await applyBulkPotonganDelta(tx, {
                sparepart: movement.sparepart,
                stockDelta: revertDelta,
                preferredAsal,
                fallbackTanggal: movement.tanggal,
                fallbackPanjangAwal: Math.abs(movement.qty),
              });
            } else if (movement.tipe === 'IN') {
              const oldStockWithoutThis = await calculateCurrentStock(
                tx,
                movement.sparepartId,
                movement.id
              );
              if (oldStockWithoutThis < 0) {
                throw new BulkStockError(
                  `Gagal memindahkan sparepart: Melepas stok dari ${movement.sparepart.nama} menyebabkan stoknya menjadi minus (${oldStockWithoutThis}).`,
                  400
                );
              }
            }
          }

          if (newSparepartId && targetSparepart) {
            if (targetSparepart.tipeUkur === 'bulk') {
              const applyDelta = computeMovementBulkDelta(movement.tipe, 0, newQty);
              const res = await applyBulkPotonganDelta(tx, {
                sparepart: targetSparepart,
                stockDelta: applyDelta,
                preferredAsal: null,
                fallbackTanggal: tanggal ? new Date(tanggal + 'T00:00:00') : movement.tanggal,
                fallbackPanjangAwal: newQty,
              });
              syncedPrimaryPotonganSisa = res.primaryPotonganSisa;
            } else if (movement.tipe === 'OUT') {
              const newStockWithoutThis = await calculateCurrentStock(
                tx,
                newSparepartId,
                movement.id
              );
              const projected = newStockWithoutThis - newQty;
              if (projected < 0) {
                throw new BulkStockError(
                  `Gagal mengubah transaksi: Stok ${targetSparepart.nama} tidak mencukupi untuk pengeluaran ${newQty} ${targetSparepart.uom} (Stok saat ini: ${newStockWithoutThis} ${targetSparepart.uom}).`,
                  400
                );
              }
            }
          }
        } else if (newSparepartId && targetSparepart) {
          if (targetSparepart.tipeUkur === 'bulk') {
            const stockDelta = computeMovementBulkDelta(movement.tipe, movement.qty, newQty);
            if (stockDelta !== 0) {
              const res = await applyBulkPotonganDelta(tx, {
                sparepart: targetSparepart,
                stockDelta,
                preferredAsal,
                fallbackTanggal: movement.tanggal,
                fallbackPanjangAwal: Math.max(Math.abs(movement.qty), newQty),
              });
              syncedPrimaryPotonganSisa = res.primaryPotonganSisa;
            }
          } else {
            const stockWithoutThis = await calculateCurrentStock(tx, newSparepartId, movement.id);

            let projectedStock = stockWithoutThis;
            if (movement.tipe === 'IN') {
              projectedStock += newQty;
            } else if (movement.tipe === 'OUT') {
              projectedStock -= newQty;
            }

            if (projectedStock < 0) {
              throw new BulkStockError(
                `Gagal mengubah transaksi: Qty baru (${newQty}) menyebabkan stok barang (${targetSparepart.nama}) menjadi minus (${projectedStock}).`,
                400
              );
            }
          }
        }
      }

      let finalKeterangan = keterangan !== undefined ? (keterangan || '') : (movement.keterangan || '');
      let keteranganSynced = false;

      if (
        movement.tipe === 'OUT' &&
        targetSparepart?.tipeUkur === 'bulk' &&
        syncedPrimaryPotonganSisa !== null
      ) {
        const syncedKet = syncPotonganTagInKeterangan(
          finalKeterangan,
          newQty,
          syncedPrimaryPotonganSisa
        );
        if (syncedKet !== finalKeterangan) {
          finalKeterangan = syncedKet;
          keteranganSynced = true;
        }
      }

      const updateData: any = {
        qty: newQty,
        ...(sparepartId !== undefined
          ? {
              sparepartId: newSparepartId,
              ...(targetSparepart
                ? {
                    namaItem: targetSparepart.nama,
                    ...(targetSparepart.lokasi ? { lokasi: targetSparepart.lokasi } : {}),
                  }
                : {}),
            }
          : {}),
        ...(namaItem ? { namaItem: String(namaItem).trim() } : {}),
        ...(picId !== undefined ? { picId: picId ? parseInt(String(picId), 10) : null } : {}),
        ...(tanggal ? { tanggal: new Date(tanggal + 'T00:00:00') } : {}),
        ...(keterangan !== undefined || keteranganSynced ? { keterangan: finalKeterangan || null } : {}),
        ...(noReport !== undefined ? { noReport: noReport || null } : {}),
        ...(vendor !== undefined ? { vendor: vendor || null } : {}),
        ...(purchaseType !== undefined ? { purchaseType: purchaseType || null } : {}),
        ...(harga !== undefined ? { harga: parseFloat(String(harga)) || 0 } : {}),
        ...(kategoriOut !== undefined
          ? { kategoriOut: kategoriOut ? String(kategoriOut).trim() : null }
          : {}),
      };

      return tx.stockMovement.update({
        where: { id },
        data: updateData,
        include: { sparepart: true, pic: true },
      });
    });

    return ok(updatedMovement);
  } catch (e: any) {
    if (e instanceof BulkStockError) {
      return err(e.message, e.statusCode);
    }
    console.error('[PUT /api/mtc/history/[id]]', e);
    return err(e.message || 'Gagal memperbarui transaksi', 500);
  }
}

// ─── DELETE /api/mtc/history/[id] - Hapus / Batalkan Transaksi ──────────────
export async function DELETE(req: NextRequest, ctx: RouteCtx) {
  const session = (await requireMtcEditor()) || (await requireMtcAuth());
  if (!session) return err('Akses ditolak / Unauthorized', 401);

  const resolvedParams = await ctx.params;
  const id = parseInt(resolvedParams.id, 10);
  if (isNaN(id)) return err('ID transaksi tidak valid', 400);

  try {
    await prisma.$transaction(async (tx) => {
      const movement = await tx.stockMovement.findUnique({
        where: { id },
        include: { sparepart: true },
      });

      if (!movement) {
        throw new BulkStockError('Transaksi tidak ditemukan', 404);
      }

      const isStockAffectingMovement =
        (movement.tipe === 'IN' || movement.tipe === 'OUT') &&
        movement.purchaseType !== 'histori-sheets';

      if (isStockAffectingMovement && movement.sparepartId && movement.sparepart) {
        if (movement.sparepart.tipeUkur === 'bulk') {
          const revertDelta = computeMovementBulkDelta(movement.tipe, movement.qty, 0);
          await applyBulkPotonganDelta(tx, {
            sparepart: movement.sparepart,
            stockDelta: revertDelta,
            preferredAsal: parsePreferredPotonganAsal(movement.keterangan),
            fallbackTanggal: movement.tanggal,
            fallbackPanjangAwal: Math.abs(movement.qty),
          });
        } else if (movement.tipe === 'IN') {
          const stockWithoutThis = await calculateCurrentStock(tx, movement.sparepartId, movement.id);
          if (stockWithoutThis < 0) {
            throw new BulkStockError(
              `Gagal menghapus transaksi IN: menghapus transaksi ini akan menyebabkan sisa stok barang (${movement.sparepart.nama}) menjadi minus (${stockWithoutThis}).`,
              400
            );
          }
        }
      }

      await tx.stockMovement.delete({
        where: { id },
      });
    });

    return ok({ message: 'Transaksi berhasil dihapus dan stok telah disesuaikan', deletedId: id });
  } catch (e: any) {
    if (e instanceof BulkStockError) {
      return err(e.message, e.statusCode);
    }
    console.error('[DELETE /api/mtc/history/[id]]', e);
    return err(e.message || 'Gagal menghapus transaksi', 500);
  }
}
