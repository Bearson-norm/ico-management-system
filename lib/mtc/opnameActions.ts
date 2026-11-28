export type DeleteMtcOpnameResult = {
  deleted: boolean;
  message?: string;
  error?: string;
};

/**
 * Prompts the user to confirm and deletes a non-posted MTC Stock Opname session.
 * Server rejects POSTED sessions, so callers should hide the action once posted.
 */
export async function deleteMtcOpnameSession(params: {
  id: number | string;
  judul: string;
  totalItems?: number;
  countedItems?: number;
}): Promise<DeleteMtcOpnameResult> {
  const { id, judul, totalItems, countedItems } = params;
  const countDetail =
    typeof totalItems === 'number'
      ? `\n\nData pada sesi ini (${totalItems} item${typeof countedItems === 'number' ? `, ${countedItems} sudah dihitung` : ''}) akan dihapus permanen.`
      : '\n\nSemua data item dalam sesi ini akan dihapus permanen.';

  const confirmed = confirm(
    `Apakah Anda yakin ingin menghapus sesi Stock Opname "${judul}" (#SO-${id})?${countDetail}`
  );
  if (!confirmed) {
    return { deleted: false };
  }

  try {
    const res = await fetch(`/api/mtc/opname/${id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        deleted: false,
        error: json?.error || `Gagal menghapus sesi (HTTP ${res.status})`,
      };
    }

    return {
      deleted: true,
      message: json.data?.msg || `Sesi Stock Opname #${id} berhasil dihapus.`,
    };
  } catch {
    return {
      deleted: false,
      error: 'Terjadi kesalahan koneksi jaringan saat menghapus sesi.',
    };
  }
}
