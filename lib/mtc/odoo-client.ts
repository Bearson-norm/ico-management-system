export type OdooCredentials = {
  odooPassword?: string;
  odooDb?: string;
  odooUid?: number;
  odooSessionId?: string;
  odooMinDate?: string;
};

/** Extract raw hex session_id from a cookie string or quoted input. */
export function sanitizeSessionId(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  const match = trimmed.match(/session_id=([a-f0-9]+)/i) || trimmed.match(/([a-f0-9]{32,40})/i);
  return match ? match[1] : trimmed;
}

/** Load MTC Odoo credentials from mtcSetting table with optional body and env fallbacks. */
export async function loadMtcOdooCredentials(
  prismaClient: any,
  overrides: {
    odooPassword?: string;
    odooDb?: string;
    odooUid?: number | string | null;
    odooSessionId?: string;
    odooMinDate?: string;
  } = {}
): Promise<OdooCredentials & { dbSettings: Record<string, string> }> {
  let dbSettings: Record<string, string> = {};
  try {
    const settingsList = await prismaClient.mtcSetting.findMany();
    dbSettings = settingsList.reduce((acc: Record<string, string>, curr: any) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
  } catch (err) {
    console.error('Failed to load MTC settings from database:', err);
  }

  const odooPassword = overrides.odooPassword || dbSettings['mtc_odoo_password'] || process.env.ODOO_PASSWORD || '';
  const odooSessionId = sanitizeSessionId(
    overrides.odooSessionId || dbSettings['mtc_odoo_session_id'] || process.env.ODOO_SESSION_ID || ''
  );
  const odooDb = overrides.odooDb || dbSettings['mtc_odoo_db'] || process.env.ODOO_DB || 'foom-production-5808833';

  let odooUid = 34;
  if (overrides.odooUid != null && String(overrides.odooUid).trim() !== '') {
    odooUid = parseInt(String(overrides.odooUid), 10) || 34;
  } else if (dbSettings['mtc_odoo_uid']) {
    odooUid = parseInt(dbSettings['mtc_odoo_uid'], 10) || 34;
  } else if (process.env.ODOO_UID) {
    odooUid = parseInt(process.env.ODOO_UID, 10) || 34;
  }

  const odooMinDate = String(overrides.odooMinDate ?? dbSettings['mtc_odoo_min_date'] ?? '').trim();

  return {
    odooPassword,
    odooSessionId,
    odooDb,
    odooUid,
    odooMinDate,
    dbSettings,
  };
}

/** Execute an Odoo JSON-RPC query using either browser session cookie or standard execute_kw credentials. */
export async function queryOdoo(
  model: string,
  method: string,
  args: any[],
  kwargs: any = {},
  options: OdooCredentials = {},
  onDebug?: (msg: string) => void
) {
  const odooSessionId = options.odooSessionId || process.env.ODOO_SESSION_ID || '';

  onDebug?.(
    `RPC Request -> Model: ${model}, Method: ${method}, Args: ${JSON.stringify(args)}, Kwargs: ${JSON.stringify(kwargs)}`
  );

  if (odooSessionId) {
    const payload = {
      jsonrpc: '2.0',
      method: 'call',
      params: {
        model,
        method,
        args,
        kwargs,
      },
      id: Math.floor(Math.random() * 10000),
    };

    const res = await fetch('https://foomx.odoo.com/web/dataset/call_kw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `session_id=${odooSessionId}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      onDebug?.(`RPC HTTP Error: status ${res.status}`);
      throw new Error(`HTTP error! status: ${res.status}`);
    }

    const json = await res.json();
    if (json.error) {
      onDebug?.(`RPC Error Response: ${JSON.stringify(json.error)}`);
      throw new Error(json.error.message || JSON.stringify(json.error));
    }

    onDebug?.(`RPC Success Response (Length: ${Array.isArray(json.result) ? json.result.length : 'Object'})`);
    return json.result;
  }

  const odooPassword = options.odooPassword || process.env.ODOO_PASSWORD || '';
  if (!odooPassword) {
    throw new Error('Kredensial Odoo tidak lengkap (Password/API Key atau Cookie Session ID diperlukan)');
  }
  const odooDb = options.odooDb || 'foom-production-5808833';
  const parsedUid = typeof options.odooUid === 'number' ? options.odooUid : parseInt(String(options.odooUid || ''), 10);
  const odooUid = !isNaN(parsedUid) && parsedUid > 0 ? parsedUid : 34;

  const payload = {
    jsonrpc: '2.0',
    method: 'call',
    params: {
      service: 'object',
      method: 'execute_kw',
      args: [odooDb, odooUid, odooPassword, model, method, args, kwargs],
    },
    id: Math.floor(Math.random() * 10000),
  };

  const res = await fetch('https://foomx.odoo.com/jsonrpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`HTTP error! status: ${res.status}`);
  }

  const json = await res.json();
  if (json.error) {
    throw new Error(json.error.message || JSON.stringify(json.error));
  }

  return json.result;
}
