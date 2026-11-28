import React from 'react';

type HeaderSectionProps = {
  actionLoading: string | null;
  handleOneClickSync: () => void;
  openSettingsModal: () => void;
  auditLoading?: boolean;
  onRunAudit?: () => void;
};

export const HeaderSection: React.FC<HeaderSectionProps> = ({
  actionLoading,
  handleOneClickSync,
  openSettingsModal,
  auditLoading = false,
  onRunAudit,
}) => {
  return (
    <div
      className="page-header"
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 20,
      }}
    >
      <div>
        <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span>📦</span> Pelacakan Pengadaan & Penerimaan Barang MTC (Odoo Hub)
        </div>
        <div className="page-sub">
          Pantau status dokumen PR/TE, PO, riwayat pesan Chatter Odoo, dan kelola penerimaan barang fisik ke stok gudang.
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn-grn"
          disabled={actionLoading === 'sync-main'}
          onClick={handleOneClickSync}
          style={{
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 40,
            padding: '0 18px',
            fontSize: 13,
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)',
          }}
        >
          {actionLoading === 'sync-main' ? (
            <>
              <span
                className="spinner"
                style={{
                  display: 'inline-block',
                  width: 14,
                  height: 14,
                  border: '2px solid rgba(255,255,255,0.3)',
                  borderTopColor: '#fff',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                  marginRight: 4,
                }}
              />
              Menyinkronkan Odoo...
            </>
          ) : (
            '⚡ Sinkronkan Odoo Cloud'
          )}
        </button>

        {onRunAudit && (
          <button
            type="button"
            className="btn"
            disabled={auditLoading || actionLoading === 'sync-main'}
            onClick={onRunAudit}
            style={{
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              height: 40,
              padding: '0 14px',
              fontSize: 13,
              border: '1px solid var(--br)',
              background: 'var(--sf2)',
              color: 'var(--tx)',
              borderRadius: 8,
              cursor: auditLoading ? 'wait' : 'pointer',
            }}
            title="Cek selisih PR & PO antara Odoo Cloud dan Web"
          >
            {auditLoading ? '⏳ Mengaudit...' : '🔍 Audit Odoo'}
          </button>
        )}

        <a
          href="/api/mtc/procurement/export?format=xlsx"
          download
          className="btn"
          style={{
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 40,
            padding: '0 16px',
            fontSize: 13,
            border: '1px solid var(--br)',
            background: 'var(--sf2)',
            color: 'var(--tx)',
            borderRadius: 8,
            cursor: 'pointer',
            textDecoration: 'none',
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--sf3)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'var(--sf2)')}
          title="Download Rekap Excel PO, PR, dan TE untuk Follow Up ke Atasan"
        >
          <span>📥</span> Rekap PO-PR-TE (.xlsx)
        </a>

        <button
          type="button"
          onClick={openSettingsModal}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 40,
            height: 40,
            border: '1px solid var(--br)',
            background: 'var(--sf2)',
            cursor: 'pointer',
            fontSize: 18,
            transition: 'all 0.15s',
            borderRadius: 8,
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--sf3)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'var(--sf2)')}
          title="Pengaturan Kredensial Odoo (Session ID)"
        >
          ⚙️
        </button>
      </div>
    </div>
  );
};
