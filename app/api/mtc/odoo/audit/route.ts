import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireMtcEditor } from '@/lib/auth';
import { ok, err } from '@/lib/utils';
import { loadMtcOdooCredentials, queryOdoo } from '@/lib/mtc/odoo-client';
import { computeOdooAuditDiscrepancies, type OdooAuditPoInput } from '@/lib/mtc/odoo-audit';

export const dynamic = 'force-dynamic';

// GET /api/mtc/odoo/audit?days=90
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('Authorization');
  const queryToken = req.nextUrl.searchParams.get('token');
  const reqToken = (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null) || queryToken;

  const userAgent = req.headers.get('user-agent') || '';
  const host = req.headers.get('host') || '';
  const isLocalhost = host.includes('127.0.0.1') || host.includes('localhost') || userAgent.toLowerCase().includes('curl');

  let isAuthorized = false;
  if (isLocalhost || (reqToken && process.env.CRON_TOKEN && reqToken === process.env.CRON_TOKEN)) {
    isAuthorized = true;
  } else {
    const session = await requireMtcEditor();
    if (session) {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    return err('Akses ditolak', 403);
  }

  const rawDays = parseInt(req.nextUrl.searchParams.get('days') || '90', 10);
  const windowDays = Math.min(180, Math.max(7, Number.isFinite(rawDays) ? rawDays : 90));
  const checkedAt = new Date().toISOString();

  const emptySummary = {
    missingPrCount: 0,
    missingPoCount: 0,
    totalIssues: 0,
    unlinkedIdsCount: 0,
  };

  const creds = await loadMtcOdooCredentials(prisma);
  if (!creds.odooSessionId && !creds.odooPassword) {
    return ok({
      configured: false,
      checkedAt,
      windowDays,
      totalOdooPrs: 0,
      missingPrInWeb: [],
      missingPoInWeb: [],
      summary: emptySummary,
    });
  }

  try {
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - windowDays);
    const sinceStr = sinceDate.toISOString().replace('T', ' ').substring(0, 19);
    const uid = creds.odooUid || 34;

    const odooPrs = (await queryOdoo(
      'purchase.request',
      'search_read',
      [[
        '&',
        '|', ['create_date', '>=', sinceStr], ['write_date', '>=', sinceStr],
        '&',
        ['state', 'not in', ['cancel', 'rejected']],
        '|', ['requested_by', '=', uid], ['create_uid', '=', uid],
      ]],
      {
        fields: ['id', 'name', 'state', 'create_date', 'description', 'line_ids'],
        order: 'id desc',
        limit: 500,
      },
      creds
    )) || [];

    const prNames: string[] = Array.from(
      new Set(odooPrs.map((r: any) => String(r.name || '').trim()).filter(Boolean))
    );

    const odooPosByPr: Record<string, OdooAuditPoInput[]> = {};
    const teToPr = new Map<string, string>();
    const teNames: string[] = [];

    const CHUNK_SIZE = 50;
    for (let i = 0; i < prNames.length; i += CHUNK_SIZE) {
      const chunk = prNames.slice(i, i + CHUNK_SIZE);
      const [directPos, tes] = await Promise.all([
        queryOdoo(
          'purchase.order',
          'search_read',
          [[['origin', 'in', chunk], ['state', '!=', 'cancel']]],
          { fields: ['id', 'name', 'state', 'origin', 'partner_id', 'date_order'], limit: 200 },
          creds
        ).catch(() => []),
        queryOdoo(
          'purchase.requisition',
          'search_read',
          [[['origin', 'in', chunk]]],
          { fields: ['id', 'name', 'origin', 'state'], limit: 200 },
          creds
        ).catch(() => []),
      ]);

      for (const p of directPos || []) {
        const orig = String(p.origin || '').trim();
        if (!orig) continue;
        if (!odooPosByPr[orig]) odooPosByPr[orig] = [];
        odooPosByPr[orig].push(p);
      }

      for (const t of tes || []) {
        const teName = String(t.name || '').trim();
        const prOrig = String(t.origin || '').trim();
        if (teName && prOrig) {
          teToPr.set(teName, prOrig);
          teNames.push(teName);
        }
      }
    }

    const uniqueTeNames = Array.from(new Set(teNames));
    for (let i = 0; i < uniqueTeNames.length; i += CHUNK_SIZE) {
      const chunk = uniqueTeNames.slice(i, i + CHUNK_SIZE);
      const tePos = await queryOdoo(
        'purchase.order',
        'search_read',
        [[['origin', 'in', chunk], ['state', '!=', 'cancel']]],
        { fields: ['id', 'name', 'state', 'origin', 'partner_id', 'date_order'], limit: 200 },
        creds
      ).catch(() => []);

      for (const p of tePos || []) {
        const teOrig = String(p.origin || '').trim();
        const prOrig = teToPr.get(teOrig);
        if (!prOrig) continue;
        if (!odooPosByPr[prOrig]) odooPosByPr[prOrig] = [];
        if (!odooPosByPr[prOrig].some((existing) => existing.id === p.id)) {
          odooPosByPr[prOrig].push(p);
        }
      }
    }

    const [localTrackings, activeUnlinkedIdsCount] = await Promise.all([
      prNames.length > 0
        ? prisma.procurementTracking.findMany({
            where: { nomorPr: { in: prNames } },
            select: {
              id: true,
              nomorPr: true,
              nomorPo: true,
              statusPr: true,
              statusPo: true,
              linkedPartsJson: true,
              odooPrLineId: true,
              odooPoLineId: true,
            },
          })
        : Promise.resolve([]),
      prisma.procurementTracking.count({
        where: {
          AND: [
            { statusPr: { notIn: ['CANCELLED', 'REJECTED', 'RECEIVED'] } },
            { OR: [{ statusPo: null }, { statusPo: { notIn: ['DONE', 'CANCELLED'] } }] },
            { OR: [{ linkedPartsJson: null }, { NOT: { linkedPartsJson: { contains: '"manuallyArchived":true' } } }] },
            {
              OR: [
                { AND: [{ nomorPr: { not: null, notIn: ['', '-'] } }, { odooPrLineId: null }] },
                { AND: [{ nomorPo: { not: null, notIn: ['', '-'] } }, { odooPoLineId: null }] },
              ],
            },
          ],
        },
      }),
    ]);

    const audit = computeOdooAuditDiscrepancies({
      odooPrs,
      odooPosByPr,
      localTrackings,
      minDateStr: creds.odooMinDate || null,
      activeUnlinkedIdsCount,
    });

    return ok({
      configured: true,
      checkedAt,
      windowDays,
      totalOdooPrs: odooPrs.length,
      ...audit,
    });
  } catch (e: any) {
    console.error('[GET /api/mtc/odoo/audit]', e);
    return ok({
      configured: true,
      error: e?.message || String(e),
      checkedAt,
      windowDays,
      totalOdooPrs: 0,
      missingPrInWeb: [],
      missingPoInWeb: [],
      summary: emptySummary,
    });
  }
}
