/**
 * Helpers for keeping `PotonganFisik` in sync when `bulk` sparepart `StockMovement`
 * rows are edited or deleted via History In/Out.
 */

export interface ParsedPotonganTag {
  asal: string;
  pakai: number;
  sisa: number;
  uom: string;
}

export interface PotonganRecord {
  id: number;
  sparepartId: string;
  panjangAwal: number;
  panjangSisa: number;
  asal: string;
  tanggalMasuk: Date;
  status: string;
}

export interface BulkPotonganSyncResult {
  /** Remaining length of the matched/primary potongan after adjustment (0 if deleted), or null if no delta applied. */
  primaryPotonganSisa: number | null;
  /** Matched or fallback `asal` label used for the adjustment. */
  resolvedAsal: string | null;
  /** Total active bulk stock remaining for this sparepart after the adjustment. */
  totalRemaining: number;
}

const POTONGAN_TAG_REGEX =
  /\[Potongan Asal:\s*"([^"]+)",\s*Pakai:\s*([0-9]+(?:\.[0-9]+)?)\s*([^,\]]+?),\s*Sisa:\s*([0-9]+(?:\.[0-9]+)?)\s*([^\]]+?)\]/;

const NON_PO_ASAL_REGEX = /\[Non-PO\]\s*Dari:\s*(.+?)(?:\s*\[|$)/;

export function roundBulk(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parsePotonganTag(keterangan: string | null | undefined): ParsedPotonganTag | null {
  if (!keterangan) return null;
  const match = keterangan.match(POTONGAN_TAG_REGEX);
  if (!match) return null;

  const asal = match[1].trim();
  const pakai = parseFloat(match[2]);
  const uom = match[3].trim();
  const sisa = parseFloat(match[4]);

  if (!asal || !Number.isFinite(pakai) || !Number.isFinite(sisa)) return null;
  return { asal, pakai, sisa, uom };
}

export function parsePreferredPotonganAsal(keterangan: string | null | undefined): string | null {
  const tag = parsePotonganTag(keterangan);
  if (tag) return tag.asal;

  if (!keterangan) return null;
  const nonPo = keterangan.match(NON_PO_ASAL_REGEX);
  if (nonPo && nonPo[1]?.trim()) {
    return nonPo[1].trim();
  }
  return null;
}

export function formatPotonganTag(asal: string, pakai: number, sisa: number, uom: string): string {
  return `[Potongan Asal: "${asal}", Pakai: ${roundBulk(pakai)} ${uom}, Sisa: ${roundBulk(Math.max(0, sisa))} ${uom}]`;
}

export function syncPotonganTagInKeterangan(
  keterangan: string | null | undefined,
  nextPakai: number,
  nextSisa: number
): string {
  const raw = keterangan || '';
  const parsed = parsePotonganTag(raw);
  if (!parsed) return raw;

  const replacement = formatPotonganTag(parsed.asal, nextPakai, nextSisa, parsed.uom);
  return raw.replace(POTONGAN_TAG_REGEX, replacement);
}

/**
 * Computes the net stock delta to apply to `PotonganFisik` when a movement's quantity changes.
 * Positive delta means returning/adding stock to `PotonganFisik`; negative means deducting stock.
 */
export function computeMovementBulkDelta(
  tipe: string,
  oldQty: number,
  newQty: number
): number {
  const prev = Math.abs(Number(oldQty) || 0);
  const next = Math.abs(Number(newQty) || 0);

  if (tipe === 'OUT') {
    return roundBulk(prev - next);
  }
  if (tipe === 'IN') {
    return roundBulk(next - prev);
  }
  return 0;
}

export class BulkStockError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'BulkStockError';
    this.statusCode = statusCode;
  }
}

/**
 * Applies `stockDelta` to a `bulk` sparepart's `PotonganFisik` rows inside a Prisma transaction.
 */
export async function applyBulkPotonganDelta(
  tx: any,
  params: {
    sparepart: {
      id: string;
      nama: string;
      uom: string;
      aktif: boolean;
      dapatDibeliUlang: boolean;
    };
    stockDelta: number;
    preferredAsal?: string | null;
    fallbackTanggal?: Date;
    fallbackPanjangAwal?: number;
  }
): Promise<BulkPotonganSyncResult> {
  const { sparepart, preferredAsal, fallbackTanggal, fallbackPanjangAwal } = params;
  const delta = roundBulk(params.stockDelta);

  const activePotongans: PotonganRecord[] = await tx.potonganFisik.findMany({
    where: { sparepartId: sparepart.id, status: 'aktif' },
    orderBy: [{ tanggalMasuk: 'asc' }, { id: 'asc' }],
  });

  const currentTotal = roundBulk(
    activePotongans.reduce((sum, p) => sum + (Number(p.panjangSisa) || 0), 0)
  );

  if (delta === 0) {
    const matched = preferredAsal
      ? activePotongans.find((p) => p.asal === preferredAsal)
      : activePotongans[0];
    return {
      primaryPotonganSisa: matched ? roundBulk(matched.panjangSisa) : null,
      resolvedAsal: matched?.asal ?? preferredAsal ?? null,
      totalRemaining: currentTotal,
    };
  }

  const matchedIndex = preferredAsal
    ? activePotongans.findIndex((p) => p.asal === preferredAsal)
    : -1;
  const matched = matchedIndex >= 0 ? activePotongans[matchedIndex] : null;

  if (delta > 0) {
    let primarySisa: number;
    let resolvedAsal: string;

    if (matched) {
      primarySisa = roundBulk(matched.panjangSisa + delta);
      resolvedAsal = matched.asal;
      const nextAwal = Math.max(matched.panjangAwal, primarySisa);
      await tx.potonganFisik.update({
        where: { id: matched.id },
        data: {
          panjangSisa: primarySisa,
          ...(nextAwal > matched.panjangAwal ? { panjangAwal: nextAwal } : {}),
        },
      });
    } else if (preferredAsal) {
      primarySisa = delta;
      resolvedAsal = preferredAsal;
      await tx.potonganFisik.create({
        data: {
          sparepartId: sparepart.id,
          panjangAwal: Math.max(delta, Number(fallbackPanjangAwal) || delta),
          panjangSisa: primarySisa,
          asal: preferredAsal,
          tanggalMasuk: fallbackTanggal || new Date(),
          status: 'aktif',
        },
      });
    } else if (activePotongans.length > 0) {
      const target = activePotongans[activePotongans.length - 1];
      primarySisa = roundBulk(target.panjangSisa + delta);
      resolvedAsal = target.asal;
      const nextAwal = Math.max(target.panjangAwal, primarySisa);
      await tx.potonganFisik.update({
        where: { id: target.id },
        data: {
          panjangSisa: primarySisa,
          ...(nextAwal > target.panjangAwal ? { panjangAwal: nextAwal } : {}),
        },
      });
    } else {
      primarySisa = delta;
      resolvedAsal = 'Penyesuaian Riwayat';
      await tx.potonganFisik.create({
        data: {
          sparepartId: sparepart.id,
          panjangAwal: Math.max(delta, Number(fallbackPanjangAwal) || delta),
          panjangSisa: primarySisa,
          asal: resolvedAsal,
          tanggalMasuk: fallbackTanggal || new Date(),
          status: 'aktif',
        },
      });
    }

    if (!sparepart.aktif) {
      await tx.sparepart.update({
        where: { id: sparepart.id },
        data: { aktif: true },
      });
    }

    return {
      primaryPotonganSisa: primarySisa,
      resolvedAsal,
      totalRemaining: roundBulk(currentTotal + delta),
    };
  }

  const need = roundBulk(Math.abs(delta));
  if (currentTotal < need) {
    throw new BulkStockError(
      `Gagal mengubah transaksi: Sisa potongan fisik ${sparepart.nama} tidak mencukupi (tersedia: ${currentTotal} ${sparepart.uom}, butuh pengurangan tambahan: ${need} ${sparepart.uom}).`,
      400
    );
  }

  const ordered: PotonganRecord[] = matched
    ? [matched, ...activePotongans.filter((_, idx) => idx !== matchedIndex)]
    : activePotongans;

  let remainingToDeduct = need;
  let primaryPotonganSisa: number | null = null;
  const primaryId = ordered[0]?.id ?? null;
  const resolvedAsal = ordered[0]?.asal ?? preferredAsal ?? null;

  for (const pot of ordered) {
    if (remainingToDeduct <= 0) break;
    const take = Math.min(pot.panjangSisa, remainingToDeduct);
    const nextSisa = roundBulk(pot.panjangSisa - take);

    if (nextSisa <= 0) {
      await tx.potonganFisik.delete({ where: { id: pot.id } });
    } else {
      await tx.potonganFisik.update({
        where: { id: pot.id },
        data: { panjangSisa: nextSisa },
      });
    }

    if (pot.id === primaryId) {
      primaryPotonganSisa = Math.max(0, nextSisa);
    }
    remainingToDeduct = roundBulk(remainingToDeduct - take);
  }

  const totalRemaining = roundBulk(currentTotal - need);

  if (!sparepart.dapatDibeliUlang && totalRemaining <= 0) {
    const activeCount = await tx.potonganFisik.count({
      where: { sparepartId: sparepart.id, status: 'aktif' },
    });
    if (activeCount === 0) {
      await tx.sparepart.update({
        where: { id: sparepart.id },
        data: { aktif: false },
      });
    }
  }

  return {
    primaryPotonganSisa,
    resolvedAsal,
    totalRemaining,
  };
}
