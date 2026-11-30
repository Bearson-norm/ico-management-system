'use client';

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { compareLocations } from '@/lib/utils';

const SIGNATURE_ROLES = [
  { role: 'Admin Maintenance', width: '18%' },
  { role: 'Production Team', width: '18%' },
  { role: 'Supervisor Production', width: '20%' },
  { role: 'Assistant Manager Production', width: '22%' },
  { role: 'Senior Supply Chain Manager', width: '22%' },
] as const;

const SIGNATURE_HEADERS = [
  { label: 'Dibuat oleh,', colSpan: 1 },
  { label: 'Dihitung oleh,', colSpan: 1 },
  { label: 'Diperiksa oleh,', colSpan: 1 },
  { label: 'Mengetahui,', colSpan: 2 },
] as const;

/** Shared 5-column approval signature table for both form and report print modes. */
function MtcOpnameSignatureTable() {
  const cellBorder = '1px solid #000';
  return (
    <table
      style={{
        width: '100%',
        borderCollapse: 'collapse',
        tableLayout: 'fixed',
        marginTop: 18,
        fontSize: 9.5,
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }}
    >
      <colgroup>
        {SIGNATURE_ROLES.map((item) => (
          <col key={item.role} style={{ width: item.width }} />
        ))}
      </colgroup>
      <tbody>
        <tr>
          {SIGNATURE_HEADERS.map((header) => (
            <td
              key={header.label}
              colSpan={header.colSpan}
              style={{
                border: cellBorder,
                padding: '4px 4px',
                textAlign: 'center',
              }}
            >
              {header.label}
            </td>
          ))}
        </tr>
        <tr>
          {SIGNATURE_ROLES.map((item) => (
            <td
              key={item.role}
              style={{
                border: cellBorder,
                padding: '4px 3px',
                textAlign: 'center',
                fontSize: 9,
              }}
            >
              {item.role}
            </td>
          ))}
        </tr>
        <tr>
          {SIGNATURE_ROLES.map((item) => (
            <td
              key={item.role}
              style={{
                border: cellBorder,
                height: 76,
                verticalAlign: 'bottom',
                padding: '4px 8px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: '100%',
                }}
              >
                <span>(</span>
                <span>)</span>
              </div>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

type PrintRowEntry =
  | { kind: 'item'; item: any; rowNumber: number }
  | { kind: 'blank'; blankIdx: number; rowNumber: number };

type PageChunk = {
  rows: PrintRowEntry[];
  showIntro: boolean;
  showSignature: boolean;
};

function OfficialKopHeader({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) {
  return (
    <table
      className="kop-header-table"
      style={{
        width: '100%',
        borderCollapse: 'collapse',
        border: '1px solid #000',
        marginBottom: 10,
        fontSize: 9.5,
        tableLayout: 'fixed',
      }}
    >
      <colgroup>
        <col style={{ width: '17%' }} />
        <col style={{ width: '46%' }} />
        <col style={{ width: '15%' }} />
        <col style={{ width: '22%' }} />
      </colgroup>
      <tbody>
        <tr>
          {/* Logo FOOM (Rowspan 4) */}
          <td
            rowSpan={4}
            style={{
              border: '1px solid #000',
              padding: '6px 8px',
              textAlign: 'center',
              verticalAlign: 'middle',
              background: '#fff',
            }}
          >
            <img
              src="/logo.png"
              alt="FOOM"
              style={{ maxHeight: 48, maxWidth: '100%', objectFit: 'contain', display: 'block', margin: '0 auto' }}
            />
          </td>

          {/* Row 1 Center: PT. FOOM Lab Global */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 8px',
              textAlign: 'center',
              verticalAlign: 'middle',
              fontWeight: 'bold',
              fontSize: 11.5,
              lineHeight: 1.25,
            }}
          >
            PT. FOOM Lab Global
          </td>

          {/* Row 1 Right: No. Dokumen */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            No. Dokumen
          </td>
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            FLG/FORM/MTC/013-02
          </td>
        </tr>

        <tr>
          {/* Row 2 Center: Cikupa Factory */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 8px',
              textAlign: 'center',
              verticalAlign: 'middle',
              fontWeight: 'bold',
              fontSize: 11,
              lineHeight: 1.25,
            }}
          >
            Cikupa Factory
          </td>

          {/* Row 2 Right: Revisi */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            Revisi
          </td>
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            02
          </td>
        </tr>

        <tr>
          {/* Row 3-4 Center: LAPORAN STOCK OPNAME (Rowspan 2) */}
          <td
            rowSpan={2}
            style={{
              border: '1px solid #000',
              padding: '4px 8px',
              textAlign: 'center',
              verticalAlign: 'middle',
              fontWeight: 'bold',
              fontSize: 11.5,
              letterSpacing: '0.02em',
              textTransform: 'uppercase',
            }}
          >
            LAPORAN STOCK OPNAME
          </td>

          {/* Row 3 Right: Tanggal Efektif */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            Tanggal Efektif
          </td>
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            30 November 2026
          </td>
        </tr>

        <tr>
          {/* Row 4 Right: Page */}
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            Page
          </td>
          <td
            style={{
              border: '1px solid #000',
              padding: '3px 6px',
              verticalAlign: 'middle',
              whiteSpace: 'nowrap',
              fontSize: 9.5,
            }}
          >
            {pageNumber}/{totalPages}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export default function MtcOpnamePrintPage({ params }: { params: { id: string } }) {
  const sessionId = params.id;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Print View Modes: 'form' (Blanko Lembar Kerja Fisik Lapangan) vs 'report' (Laporan Hasil Rekapitulasi)
  const [printMode, setPrintMode] = useState<'form' | 'report'>('form');
  const [showSystemQtyInForm, setShowSystemQtyInForm] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string>('ALL');
  const [pages, setPages] = useState<PageChunk[]>([]);

  // Refs for measuring exact rendered A4 heights
  const pageHeightProbeRef = useRef<HTMLDivElement | null>(null);
  const kopMeasureRef = useRef<HTMLDivElement | null>(null);
  const introMeasureRef = useRef<HTMLDivElement | null>(null);
  const theadMeasureRef = useRef<HTMLTableSectionElement | null>(null);
  const tbodyMeasureRef = useRef<HTMLTableSectionElement | null>(null);
  const signatureMeasureRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const modeParam = urlParams.get('mode');
      if (modeParam === 'report') {
        setPrintMode('report');
      } else if (modeParam === 'form') {
        setPrintMode('form');
      }
    }

    async function fetchPrintData() {
      try {
        const res = await fetch(`/api/mtc/opname/${sessionId}`);
        const json = await res.json();
        if (json.success) {
          setData(json.data);
        } else {
          alert('Gagal memuat data cetak: ' + json.error);
        }
      } catch (e) {
        console.error('Error loading print data:', e);
      } finally {
        setLoading(false);
      }
    }
    fetchPrintData();
  }, [sessionId]);

  const fmtCurrency = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  const session = data?.session;
  const stats = data?.stats || {};
  const items = useMemo(() => data?.items || [], [data]);
  const locations = useMemo(() => data?.locations || [], [data]);

  // Filter items by selected location if specified, and naturally sort by SLOC
  const filteredItems = useMemo(() => {
    return items
      .filter((item: any) => {
        if (selectedLocation !== 'ALL') {
          return (item.lokasi || '') === selectedLocation;
        }
        return true;
      })
      .sort((a: any, b: any) => {
        const locDiff = compareLocations(a.lokasi, b.lokasi);
        if (locDiff !== 0) return locDiff;
        return (a.namaItem || '').trim().localeCompare((b.namaItem || '').trim(), undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [items, selectedLocation]);

  // Flat list of rows to paginate (in form mode, include 5 extra blank rows for unlisted items)
  const allRows = useMemo<PrintRowEntry[]>(() => {
    const base: PrintRowEntry[] = filteredItems.map((item: any, idx: number) => ({
      kind: 'item',
      item,
      rowNumber: idx + 1,
    }));
    if (printMode === 'form') {
      for (let blankIdx = 1; blankIdx <= 5; blankIdx++) {
        base.push({
          kind: 'blank',
          blankIdx,
          rowNumber: filteredItems.length + blankIdx,
        });
      }
    }
    return base;
  }, [filteredItems, printMode]);

  // Dynamically measure rendered DOM heights at exact A4 printable width (190mm)
  // and pack rows into A4 pages so Page 1/N .. N/N matches printed sheets 1-to-1.
  useLayoutEffect(() => {
    if (loading || !session) return;

    const computePagination = () => {
      // A4 printable area with 10mm margins = 190mm x 277mm.
      // Leave a 24px (~6.3mm) safety buffer for browser print font-metric rounding.
      const measuredPageHeight = pageHeightProbeRef.current?.getBoundingClientRect().height || 1046;
      const maxPageHeight = Math.max(400, measuredPageHeight - 24);

      const kopHeight = kopMeasureRef.current?.getBoundingClientRect().height || 86;
      const introHeight = introMeasureRef.current?.getBoundingClientRect().height || 0;
      const theadHeight = theadMeasureRef.current?.getBoundingClientRect().height || 30;
      const signatureHeight = signatureMeasureRef.current?.getBoundingClientRect().height || 110;
      const tableBottomGap = 8;

      const trElements = tbodyMeasureRef.current
        ? Array.from(tbodyMeasureRef.current.querySelectorAll('tr'))
        : [];
      const rowHeights = allRows.map((_, i) => trElements[i]?.getBoundingClientRect().height || 26);

      const computedPages: PageChunk[] = [];
      let currentRows: PrintRowEntry[] = [];
      let isFirstPage = true;
      let usedHeight = kopHeight + introHeight + theadHeight + tableBottomGap;

      for (let i = 0; i < allRows.length; i++) {
        const rh = rowHeights[i];
        if (usedHeight + rh > maxPageHeight && currentRows.length > 0) {
          computedPages.push({
            rows: currentRows,
            showIntro: isFirstPage,
            showSignature: false,
          });
          isFirstPage = false;
          currentRows = [allRows[i]];
          usedHeight = kopHeight + theadHeight + tableBottomGap + rh;
        } else {
          currentRows.push(allRows[i]);
          usedHeight += rh;
        }
      }

      // Push the final page with remaining rows (or empty page 1 if no rows at all)
      if (currentRows.length > 0 || computedPages.length === 0) {
        const signatureFits = usedHeight + signatureHeight <= maxPageHeight;
        computedPages.push({
          rows: currentRows,
          showIntro: isFirstPage,
          showSignature: signatureFits,
        });
        if (!signatureFits) {
          computedPages.push({
            rows: [],
            showIntro: false,
            showSignature: true,
          });
        }
      } else {
        // Unlikely fallback: attach signature to a new page
        computedPages.push({
          rows: [],
          showIntro: false,
          showSignature: true,
        });
      }

      setPages(computedPages);
    };

    computePagination();

    let cancelled = false;
    if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
      (document as any).fonts.ready.then(() => {
        if (!cancelled) computePagination();
      });
    }

    return () => {
      cancelled = true;
    };
  }, [loading, session, allRows, printMode, showSystemQtyInForm, selectedLocation]);

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center', fontFamily: 'Arial, sans-serif' }}>
        <div style={{ fontSize: 24, marginBottom: 10 }}>⏳</div>
        <strong>Memuat dokumen cetak Stock Opname...</strong>
      </div>
    );
  }

  if (!data || !session) {
    return (
      <div style={{ padding: 40, textAlign: 'center', fontFamily: 'Arial, sans-serif' }}>
        <h2>Dokumen Stock Opname tidak ditemukan atau Anda tidak memiliki akses.</h2>
        <Link href="/mtc/opname" style={{ color: '#2563eb', textDecoration: 'underline' }}>
          ← Kembali ke Daftar Opname
        </Link>
      </div>
    );
  }

  const renderIntroSection = () => (
    <div>
      {/* Sesi & Lokasi Metadata */}
      <table className="meta-info-table" style={{ width: '100%', marginBottom: 8, fontSize: 10, borderCollapse: 'collapse' }}>
        <tbody>
          <tr>
            <td style={{ width: '14%', fontWeight: 'bold', padding: '2px 0' }}>Judul Sesi SO</td>
            <td style={{ width: '36%', padding: '2px 0' }}>: <strong>{session.judul}</strong></td>
            <td style={{ width: '14%', fontWeight: 'bold', padding: '2px 0' }}>No. Sesi</td>
            <td style={{ width: '36%', padding: '2px 0' }}>: <span style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>SO-MTC-{session.id}</span> ({session.status})</td>
          </tr>
          <tr>
            <td style={{ fontWeight: 'bold', padding: '2px 0' }}>Cakupan Lokasi</td>
            <td style={{ padding: '2px 0' }}>: {selectedLocation !== 'ALL' ? `Rak: ${selectedLocation}` : (session.lokasi || 'Semua Rak Gudang MTC')}</td>
            <td style={{ fontWeight: 'bold', padding: '2px 0' }}>Tanggal Cetak</td>
            <td style={{ padding: '2px 0' }}>: {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</td>
          </tr>
        </tbody>
      </table>

      {printMode === 'form' ? (
        <div style={{
          border: '1px dashed #475569',
          borderRadius: 4,
          padding: '4px 8px',
          marginBottom: 8,
          background: '#f8fafc',
          fontSize: 9.5,
          lineHeight: 1.3
        }}>
          <strong>📌 Petunjuk Pengisian:</strong> Hitung fisik aktual di rak &amp; tulis pada kolom <strong>Qty Fisik</strong>. Centang kondisi (B = Baik, R = Rusak). Tulis barang temuan baru pada baris kosong di bawah.
        </div>
      ) : (
        <div style={{ border: '1px solid #000', borderRadius: 4, padding: '8px 10px', marginBottom: 10, background: '#f9fafb' }}>
          <div style={{ fontWeight: 'bold', fontSize: 10, marginBottom: 4, borderBottom: '1px solid #d1d5db', paddingBottom: 3 }}>
            📊 RINGKASAN REKAPITULASI HASIL OPNAME
          </div>
          {(() => {
            const counted = stats.countedItems || 0;
            const matchCount = stats.totalMatchingCount || 0;
            const plusCount = stats.totalPlusCount ?? (items || []).filter((i: any) => i.isCounted && i.selisih > 0).length;
            const minusCount = stats.totalMinusCount ?? (items || []).filter((i: any) => i.isCounted && i.selisih < 0).length;
            const matchPct = counted > 0 ? (stats.matchingPct ?? Number(((matchCount / counted) * 100).toFixed(1))) : 0;
            const plusPct = counted > 0 ? (stats.plusPct ?? Number(((plusCount / counted) * 100).toFixed(1))) : 0;
            const minusPct = counted > 0 ? (stats.minusPct ?? Number(((minusCount / counted) * 100).toFixed(1))) : 0;

            return (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, textAlign: 'center', fontSize: 9.5 }}>
                  <div>
                    <div style={{ color: '#555' }}>Total Item Audit</div>
                    <div style={{ fontWeight: 'bold', fontSize: 12.5 }}>{stats.totalItems} Item</div>
                    <div style={{ fontSize: 8, color: '#555' }}>({counted} Dihitung)</div>
                  </div>
                  <div>
                    <div>🎯 Akurasi Data</div>
                    <div style={{ fontWeight: 'bold', fontSize: 12.5, color: '#0284c7' }}>
                      {matchPct}%
                    </div>
                    <div style={{ fontSize: 8 }}>({matchCount} Sesuai)</div>
                  </div>
                  <div>
                    <div>🟢 Sesuai ({matchPct}%)</div>
                    <div style={{ fontWeight: 'bold', fontSize: 12.5, color: '#16a34a' }}>{matchCount} Item</div>
                    <div style={{ fontSize: 8, color: '#16a34a' }}>0 Selisih</div>
                  </div>
                  <div>
                    <div>🔴 Minus ({minusPct}%)</div>
                    <div style={{ fontWeight: 'bold', fontSize: 12.5, color: '#dc2626' }}>{minusCount} Item</div>
                    <div style={{ fontSize: 8 }}>-{stats.totalMinusQty} Pcs ({fmtCurrency(stats.totalMinusValue)})</div>
                  </div>
                  <div>
                    <div>🔵 Plus ({plusPct}%)</div>
                    <div style={{ fontWeight: 'bold', fontSize: 12.5, color: '#2563eb' }}>{plusCount} Item</div>
                    <div style={{ fontSize: 8 }}>+{stats.totalPlusQty} Pcs ({fmtCurrency(stats.totalPlusValue)})</div>
                  </div>
                  <div>
                    <div>Net Varian Rp</div>
                    <div style={{ fontWeight: 'bold', fontSize: 11.5 }}>
                      {fmtCurrency(stats.netVarianceValue)}
                    </div>
                    <div style={{ fontSize: 8, color: '#555' }}>
                      Net: {((stats.totalPlusQty || 0) - (stats.totalMinusQty || 0)) > 0 ? '+' : ''}{(stats.totalPlusQty || 0) - (stats.totalMinusQty || 0)} Pcs
                    </div>
                  </div>
                </div>
                {counted > 0 && (
                  <div style={{ marginTop: 6, paddingTop: 5, borderTop: '1px dashed #d1d5db', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 8.5 }}>
                    <span><strong>Bedah Komposisi Akurasi:</strong></span>
                    <span style={{ color: '#16a34a', fontWeight: 'bold' }}>🟢 Sesuai: {matchPct}% ({matchCount} Item)</span>
                    <span style={{ color: '#dc2626', fontWeight: 'bold' }}>🔴 Minus: {minusPct}% ({minusCount} Item)</span>
                    <span style={{ color: '#2563eb', fontWeight: 'bold' }}>🔵 Plus: {plusPct}% ({plusCount} Item)</span>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );

  const renderTableHeaderRow = () => {
    if (printMode === 'form') {
      return (
        <tr className="table-header" style={{ background: '#f1f5f9', textAlign: 'left' }}>
          <th style={{ border: '1px solid #000', padding: '5px 4px', width: 26, textAlign: 'center' }}>No</th>
          <th style={{ border: '1px solid #000', padding: '5px 6px', width: 82 }}>Kode Barang</th>
          <th style={{ border: '1px solid #000', padding: '5px 6px' }}>Nama Sparepart / Barang</th>
          <th style={{ border: '1px solid #000', padding: '5px 6px', width: 72, textAlign: 'center' }}>Lokasi / Rak</th>
          <th style={{ border: '1px solid #000', padding: '5px 4px', width: 46, textAlign: 'center' }}>Satuan</th>
          {showSystemQtyInForm && (
            <th style={{ border: '1px solid #000', padding: '5px 4px', width: 52, textAlign: 'right' }}>Stok Sistem</th>
          )}
          <th style={{ border: '2px solid #000', padding: '5px 4px', width: 64, textAlign: 'center', background: '#fff' }}>
            QTY FISIK
          </th>
          <th style={{ border: '1px solid #000', padding: '5px 4px', width: 64, textAlign: 'center' }}>Kondisi</th>
          <th style={{ border: '1px solid #000', padding: '5px 6px', width: 96 }}>Catatan</th>
        </tr>
      );
    }

    return (
      <tr className="table-header" style={{ background: '#e5e7eb', textAlign: 'left' }}>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 4px', width: 26, textAlign: 'center' }}>No</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 6px', width: 82 }}>Kode</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 6px' }}>Nama Sparepart / Barang</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 6px', width: 72 }}>Lokasi</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 4px', textAlign: 'right', width: 50 }}>Qty Sis</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 4px', textAlign: 'right', width: 50 }}>Qty Fis</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 4px', textAlign: 'right', width: 55 }}>Selisih</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 4px', textAlign: 'center', width: 62 }}>Petugas</th>
        <th style={{ border: '1px solid #9ca3af', padding: '5px 6px', width: 80 }}>Catatan</th>
      </tr>
    );
  };

  const renderDataRow = (entry: PrintRowEntry, rowIdxInList: number) => {
    if (printMode === 'form') {
      if (entry.kind === 'blank') {
        return (
          <tr key={`blank-${entry.blankIdx}`} style={{ height: 27, background: '#fff' }}>
            <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center', color: '#888' }}>{entry.rowNumber}</td>
            <td style={{ border: '1px solid #000', padding: '3px 6px', color: '#888', fontStyle: 'italic', fontSize: 8.5 }}>[Item Baru]</td>
            <td style={{ border: '1px solid #000', padding: '3px 6px' }}></td>
            <td style={{ border: '1px solid #000', padding: '3px 4px' }}></td>
            <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center' }}>Pcs</td>
            {showSystemQtyInForm && (
              <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'right', color: '#888' }}>0</td>
            )}
            <td style={{ border: '2px solid #000', padding: '3px 4px', textAlign: 'center' }}></td>
            <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center', fontSize: 8.5, whiteSpace: 'nowrap' }}>
              [ ] B &nbsp; [ ] R
            </td>
            <td style={{ border: '1px solid #000', padding: '3px 6px' }}></td>
          </tr>
        );
      }

      const item = entry.item;
      return (
        <tr key={item.id} style={{ height: 25, background: rowIdxInList % 2 === 0 ? '#fff' : '#fafafa' }}>
          <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center' }}>{entry.rowNumber}</td>
          <td style={{ border: '1px solid #000', padding: '3px 6px', fontFamily: 'monospace', fontSize: 8.5, wordBreak: 'break-all' }}>{item.sparepartId || '—'}</td>
          <td style={{ border: '1px solid #000', padding: '3px 6px', wordBreak: 'break-word' }}>
            <strong>{item.namaItem}</strong>
            {item.isNewItem && <span style={{ fontSize: 8, marginLeft: 3 }}>(Baru)</span>}
          </td>
          <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center', wordBreak: 'break-word' }}>{item.lokasi || 'Gudang MTC'}</td>
          <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center' }}>{item.uom || 'Pcs'}</td>
          {showSystemQtyInForm && (
            <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'right', fontWeight: 'bold' }}>{item.qtySistem}</td>
          )}
          <td style={{ border: '2px solid #000', padding: '3px 4px', textAlign: 'center', background: '#fff' }}></td>
          <td style={{ border: '1px solid #000', padding: '3px 4px', textAlign: 'center', fontSize: 8.5, whiteSpace: 'nowrap' }}>
            [ ] B &nbsp; [ ] R
          </td>
          <td style={{ border: '1px solid #000', padding: '3px 6px' }}></td>
        </tr>
      );
    }

    // Report mode
    const item = (entry as { kind: 'item'; item: any; rowNumber: number }).item;
    const selisih = item.selisih || 0;
    let selisihText = '0';

    if (item.isCounted) {
      if (selisih < 0) selisihText = `${selisih} ${item.uom}`;
      else if (selisih > 0) selisihText = `+${selisih} ${item.uom}`;
      else selisihText = '0';
    } else {
      selisihText = 'Belum Hitung';
    }

    return (
      <tr key={item.id} style={{ height: 24, background: rowIdxInList % 2 === 0 ? '#fff' : '#f9fafb' }}>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 4px', textAlign: 'center' }}>{entry.rowNumber}</td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 6px', fontFamily: 'monospace', fontSize: 8.5, wordBreak: 'break-all' }}>{item.sparepartId || '—'}</td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 6px', wordBreak: 'break-word' }}>
          <strong>{item.namaItem}</strong>
          {item.isNewItem && <span style={{ fontSize: 8, marginLeft: 3 }}>(Baru)</span>}
        </td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 6px', wordBreak: 'break-word' }}>{item.lokasi || 'Gudang'}</td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 4px', textAlign: 'right' }}>{item.qtySistem} {item.uom}</td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 4px', textAlign: 'right', fontWeight: 'bold' }}>
          {item.qtyFisik !== null && item.qtyFisik !== undefined ? `${item.qtyFisik} ${item.uom}` : '—'}
        </td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 4px', textAlign: 'right', fontWeight: selisih !== 0 ? 'bold' : 'normal' }}>
          {selisihText}
        </td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 4px', textAlign: 'center', fontSize: 8.5, wordBreak: 'break-word' }}>{item.auditedBy || '—'}</td>
        <td style={{ border: '1px solid #d1d5db', padding: '3px 6px', fontSize: 8.5, wordBreak: 'break-word' }}>{item.catatan || '—'}</td>
      </tr>
    );
  };

  const renderSignatureBlock = () => <MtcOpnameSignatureTable />;

  const renderedPages: PageChunk[] =
    pages.length > 0
      ? pages
      : [{ rows: allRows, showIntro: true, showSignature: true }];
  const totalPages = renderedPages.length;

  return (
    <div className="mtc-print-wrapper">
      {/* Global CSS Overrides for Crisp A4 Paginated Printing */}
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 10mm;
        }

        body {
          background: #e2e8f0 !important;
          color: #000 !important;
          font-family: Arial, Helvetica, sans-serif !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          margin: 0 !important;
          padding: 0 !important;
        }

        .mtc-print-wrapper {
          min-height: 100vh;
          padding: 16px 20px 40px;
          font-family: Arial, Helvetica, sans-serif !important;
          box-sizing: border-box;
        }

        .mtc-print-toolbar {
          max-width: 210mm;
          margin: 0 auto 16px;
        }

        .print-sheet {
          width: 210mm;
          min-height: 297mm;
          padding: 10mm;
          margin: 0 auto 18px;
          background: #fff !important;
          color: #000 !important;
          font-size: 9.5px;
          box-sizing: border-box;
          box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14);
          border: 1px solid #cbd5e1;
        }

        .print-sheet *,
        .print-measure-layer * {
          color: #000 !important;
          box-sizing: border-box;
        }

        .print-sheet table,
        .print-measure-layer table {
          width: 100%;
          border-collapse: collapse;
        }

        .print-sheet td,
        .print-sheet th,
        .print-measure-layer td,
        .print-measure-layer th {
          background-color: #fff !important;
          color: #000 !important;
        }

        .print-sheet tbody td,
        .print-measure-layer tbody td {
          font-size: 9.5px;
          line-height: 1.3;
          padding: 3px 5px;
        }

        .print-sheet .meta-info-table td,
        .print-measure-layer .meta-info-table td {
          border-bottom: none !important;
        }

        .print-sheet thead th,
        .print-measure-layer thead th {
          font-size: 9px;
          font-weight: 700;
          text-transform: none;
          letter-spacing: 0;
          white-space: normal;
          word-break: break-word;
          line-height: 1.25;
          padding: 5px 4px;
        }

        .print-sheet tr.table-header th,
        .print-measure-layer tr.table-header th {
          background-color: #f1f5f9 !important;
          font-weight: bold;
          color: #000 !important;
        }

        .print-measure-layer {
          position: fixed;
          left: -99999px;
          top: 0;
          width: 190mm;
          visibility: hidden;
          pointer-events: none;
          font-family: Arial, Helvetica, sans-serif !important;
          font-size: 9.5px;
          box-sizing: border-box;
        }

        @media print {
          .no-print,
          .print-measure-layer {
            display: none !important;
          }
          html, body {
            background: #fff !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }
          .mtc-print-wrapper {
            padding: 0 !important;
            margin: 0 !important;
            background: #fff !important;
          }
          .print-sheet {
            width: 190mm !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            break-after: page;
            page-break-after: always;
          }
          .print-sheet:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `}</style>

      {/* Hidden A4 Measurement Layer (exact 190mm printable width & 277mm height probe) */}
      <div className="print-measure-layer" aria-hidden="true">
        <div ref={pageHeightProbeRef} style={{ height: '277mm', width: 1, position: 'absolute', top: 0, left: 0 }} />
        <div ref={kopMeasureRef} style={{ display: 'flow-root' }}>
          <OfficialKopHeader pageNumber={1} totalPages={1} />
        </div>
        <div ref={introMeasureRef} style={{ display: 'flow-root' }}>{renderIntroSection()}</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9.5, tableLayout: 'fixed' }}>
          <thead ref={theadMeasureRef}>{renderTableHeaderRow()}</thead>
          <tbody ref={tbodyMeasureRef}>
            {allRows.map((entry, i) => renderDataRow(entry, i))}
          </tbody>
        </table>
        <div ref={signatureMeasureRef} style={{ display: 'flow-root' }}>{renderSignatureBlock()}</div>
      </div>

      {/* Floating Toolbar (NO PRINT) */}
      <div className="no-print mtc-print-toolbar" style={{
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        borderRadius: 12,
        padding: '12px 16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        boxShadow: '0 4px 12px rgba(0,0,0,0.06)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Link
            href={`/mtc/opname/${sessionId}`}
            style={{
              padding: '7px 12px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#fff',
              color: '#334155',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: 12
            }}
          >
            ← Kembali
          </Link>

          {/* Mode Selector */}
          <div style={{ display: 'flex', background: '#e2e8f0', borderRadius: 8, padding: 3 }}>
            <button
              onClick={() => setPrintMode('form')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                fontWeight: 800,
                fontSize: 12,
                background: printMode === 'form' ? '#2563eb' : 'transparent',
                color: printMode === 'form' ? '#fff' : '#475569'
              }}
            >
              📋 Form Lembar Kerja Fisik (Blanko)
            </button>
            <button
              onClick={() => setPrintMode('report')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                fontWeight: 800,
                fontSize: 12,
                background: printMode === 'report' ? '#2563eb' : 'transparent',
                color: printMode === 'report' ? '#fff' : '#475569'
              }}
            >
              📊 Laporan Rekapitulasi Hasil
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {printMode === 'form' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showSystemQtyInForm}
                onChange={e => setShowSystemQtyInForm(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              <span>Tampilkan Kolom Stok Sistem</span>
            </label>
          )}

          {locations.length > 0 && (
            <select
              value={selectedLocation}
              onChange={e => setSelectedLocation(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <option value="ALL">Semua Rak / Lokasi ({items.length} Item)</option>
              {locations.map((loc: string) => (
                <option key={loc} value={loc}>{loc === '-' || !loc ? 'Tanpa Rak / Sloc (-)' : `Rak: ${loc}`}</option>
              ))}
            </select>
          )}

          <span style={{
            padding: '5px 10px',
            borderRadius: 6,
            background: '#e0f2fe',
            color: '#0369a1',
            fontWeight: 700,
            fontSize: 12
          }}>
            📄 {totalPages} Halaman A4
          </span>

          <button
            onClick={() => window.print()}
            style={{
              padding: '8px 18px',
              borderRadius: 6,
              background: '#2563eb',
              color: '#fff',
              fontWeight: 800,
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            🖨️ Cetak / Save to PDF
          </button>
        </div>
      </div>

      {/* Rendered A4 Pages — Each Page Has Its Own Official Kop Header with Dynamic Page X/N */}
      {renderedPages.map((page, pageIdx) => (
        <div key={pageIdx} className="print-sheet">
          <OfficialKopHeader pageNumber={pageIdx + 1} totalPages={totalPages} />

          {page.showIntro && renderIntroSection()}

          {page.rows.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9.5, tableLayout: 'fixed', marginBottom: 8 }}>
              <thead>{renderTableHeaderRow()}</thead>
              <tbody>
                {page.rows.map((entry, idx) => renderDataRow(entry, idx))}
              </tbody>
            </table>
          )}

          {page.showSignature && renderSignatureBlock()}
        </div>
      ))}
    </div>
  );
}
