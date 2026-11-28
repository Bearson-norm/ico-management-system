import { isBeforeSyncCutoff, isManuallyArchived } from './procurement-utils';

export type OdooAuditPrInput = {
  id: number;
  name: string;
  state: string;
  create_date?: string | null;
  description?: string | null;
  line_ids?: number[];
};

export type OdooAuditPoInput = {
  id: number;
  name: string;
  state: string;
  origin?: string | null;
  partner_id?: [number, string] | false | null;
  date_order?: string | null;
};

export type LocalAuditTrackingInput = {
  id?: number;
  nomorPr?: string | null;
  nomorPo?: string | null;
  statusPr?: string | null;
  statusPo?: string | null;
  linkedPartsJson?: string | null;
  odooPrLineId?: number | null;
  odooPoLineId?: number | null;
};

export type OdooAuditMissingPr = {
  prNo: string;
  state: string;
  createDate: string | null;
  poNumbers: string[];
  description: string | null;
};

export type OdooAuditMissingPo = {
  prNo: string;
  poNumbers: string[];
  vendor: string | null;
  localStatuses: string[];
};

export type OdooAuditResult = {
  missingPrInWeb: OdooAuditMissingPr[];
  missingPoInWeb: OdooAuditMissingPo[];
  summary: {
    missingPrCount: number;
    missingPoCount: number;
    totalIssues: number;
    unlinkedIdsCount: number;
  };
};

/** Compare live Odoo PR/PO documents against local procurement rows to spot missing PRs, unsynced confirmed POs, and rows lacking Odoo line IDs. */
export function computeOdooAuditDiscrepancies(params: {
  odooPrs: OdooAuditPrInput[];
  odooPosByPr: Record<string, OdooAuditPoInput[]>;
  localTrackings: LocalAuditTrackingInput[];
  minDateStr?: string | null;
  activeUnlinkedIdsCount?: number;
}): OdooAuditResult {
  const { odooPrs, odooPosByPr, localTrackings, minDateStr, activeUnlinkedIdsCount } = params;

  const localByPr = new Map<string, LocalAuditTrackingInput[]>();
  for (const row of localTrackings) {
    const pr = (row.nomorPr || '').trim();
    if (!pr) continue;
    const list = localByPr.get(pr) || [];
    list.push(row);
    localByPr.set(pr, list);
  }

  const missingPrInWeb: OdooAuditMissingPr[] = [];
  const missingPoInWeb: OdooAuditMissingPo[] = [];

  for (const pr of odooPrs) {
    const prName = (pr.name || '').trim();
    if (!prName) continue;
    const prState = (pr.state || '').toLowerCase();
    if (prState === 'cancel' || prState === 'rejected') continue;
    if (Array.isArray(pr.line_ids) && pr.line_ids.length === 0) continue;

    const localRows = localByPr.get(prName) || [];
    const linkedPos = odooPosByPr[prName] || [];
    const confirmedPos = linkedPos.filter((p) => p.state === 'purchase' || p.state === 'done');

    if (localRows.length === 0) {
      if (isBeforeSyncCutoff(pr.create_date, minDateStr)) continue;
      missingPrInWeb.push({
        prNo: prName,
        state: pr.state,
        createDate: pr.create_date || null,
        poNumbers: confirmedPos.map((p) => p.name),
        description: pr.description ? String(pr.description).slice(0, 120) : null,
      });
      continue;
    }

    const nonArchivedRows = localRows.filter((r) => !isManuallyArchived(r));
    if (nonArchivedRows.length === 0) continue;

    const activeRows = nonArchivedRows.filter((r) => {
      const spPr = (r.statusPr || '').toUpperCase();
      const spPo = (r.statusPo || '').toUpperCase();
      return spPr !== 'CANCELLED' && spPr !== 'REJECTED' && spPo !== 'CANCELLED';
    });
    if (activeRows.length === 0) continue;

    if (confirmedPos.length > 0) {
      const hasPendingRowWithoutPo = activeRows.some((r) => {
        const spPr = (r.statusPr || '').toUpperCase();
        const spPo = (r.statusPo || '').toUpperCase();
        const isDone = spPo === 'DONE' || spPr === 'RECEIVED';
        return !isDone && !(r.nomorPo || '').trim();
      });
      if (!hasPendingRowWithoutPo) continue;

      const localPoSet = new Set(activeRows.map((r) => (r.nomorPo || '').trim()).filter(Boolean));
      const missingPos = confirmedPos.filter((p) => !localPoSet.has((p.name || '').trim()));
      if (missingPos.length > 0) {
        const firstVendor =
          missingPos.find((p) => Array.isArray(p.partner_id) && p.partner_id[1])?.partner_id;
        missingPoInWeb.push({
          prNo: prName,
          poNumbers: missingPos.map((p) => p.name),
          vendor: Array.isArray(firstVendor) ? firstVendor[1] : null,
          localStatuses: Array.from(
            new Set(activeRows.map((r) => `${r.statusPr || '-'}/${r.statusPo || 'NULL'}`))
          ),
        });
      }
    }
  }

  let unlinkedIdsCount = activeUnlinkedIdsCount;
  if (unlinkedIdsCount === undefined) {
    unlinkedIdsCount = 0;
    for (const r of localTrackings) {
      if (isManuallyArchived(r)) continue;
      const spPr = (r.statusPr || '').toUpperCase();
      const spPo = (r.statusPo || '').toUpperCase();
      if (spPr === 'CANCELLED' || spPr === 'REJECTED' || spPr === 'RECEIVED' || spPo === 'DONE' || spPo === 'CANCELLED') {
        continue;
      }
      const needsPrId = Boolean((r.nomorPr || '').trim()) && !(Number(r.odooPrLineId) > 0);
      const needsPoId = Boolean((r.nomorPo || '').trim()) && !(Number(r.odooPoLineId) > 0);
      if (needsPrId || needsPoId) unlinkedIdsCount++;
    }
  }

  const missingPrCount = missingPrInWeb.length;
  const missingPoCount = missingPoInWeb.length;

  return {
    missingPrInWeb,
    missingPoInWeb,
    summary: {
      missingPrCount,
      missingPoCount,
      totalIssues: missingPrCount + missingPoCount,
      unlinkedIdsCount,
    },
  };
}
