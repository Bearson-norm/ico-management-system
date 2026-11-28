import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { deleteMtcOpnameSession } = require('../../lib/mtc/opnameActions.ts');

const originalConfirm = globalThis.confirm;
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.confirm = originalConfirm;
  globalThis.fetch = originalFetch;
});

describe('deleteMtcOpnameSession', () => {
  it('returns deleted=false without calling fetch when user cancels confirmation', async () => {
    let fetchCalled = false;
    globalThis.confirm = () => false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error('fetch should not run');
    };

    const res = await deleteMtcOpnameSession({
      id: 5,
      judul: 'Audit Periode November',
      totalItems: 338,
      countedItems: 0,
    });

    assert.deepEqual(res, { deleted: false });
    assert.equal(fetchCalled, false);
  });

  it('calls DELETE /api/mtc/opname/[id] and returns message on success', async () => {
    let capturedUrl = '';
    let capturedMethod = '';
    globalThis.confirm = (msg) => {
      assert.match(msg, /#SO-5/);
      assert.match(msg, /338 item/);
      return true;
    };
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedMethod = init?.method || '';
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { msg: 'Sesi Stock Opname #5 berhasil dihapus.' } }),
      };
    };

    const res = await deleteMtcOpnameSession({ id: 5, judul: 'Audit Periode November', totalItems: 338 });

    assert.equal(capturedUrl, '/api/mtc/opname/5');
    assert.equal(capturedMethod, 'DELETE');
    assert.deepEqual(res, {
      deleted: true,
      message: 'Sesi Stock Opname #5 berhasil dihapus.',
    });
  });

  it('returns server error message when deletion is rejected (e.g. POSTED)', async () => {
    globalThis.confirm = () => true;
    globalThis.fetch = async () => ({
      ok: false,
      status: 400,
      json: async () => ({ success: false, error: 'Sesi yang sudah di-posting tidak dapat dihapus' }),
    });

    const res = await deleteMtcOpnameSession({ id: 4, judul: 'Audit Periode Oktober 2026' });

    assert.equal(res.deleted, false);
    assert.equal(res.error, 'Sesi yang sudah di-posting tidak dapat dihapus');
  });

  it('returns network error message when fetch rejects', async () => {
    globalThis.confirm = () => true;
    globalThis.fetch = async () => {
      throw new Error('network down');
    };

    const res = await deleteMtcOpnameSession({ id: 5, judul: 'Audit Periode November' });

    assert.equal(res.deleted, false);
    assert.match(res.error || '', /koneksi jaringan/i);
  });
});
