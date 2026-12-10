/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор комплекта для развёртывания бесплатной базы в Cloudflare (Workers + D1 SQLite):
 * - SQL-схема для D1 (licenses, admin_licenses, change_requests, app_settings, admin_config)
 * - Готовый автономный Cloudflare Worker (Web Crypto PBKDF2 + HMAC-SHA256 Bearer + CORS)
 * - Шаблон wrangler.toml
 */

export const CLOUDFLARE_D1_SCHEMA_SQL = `-- Схема базы данных Cloudflare D1 для Единого Центра Лицензий
CREATE TABLE IF NOT EXISTS licenses (
  key_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'cipher',
  subject TEXT NOT NULL DEFAULT 'teplofiz',
  pair_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  activated INTEGER NOT NULL DEFAULT 0,
  activated_at TEXT,
  locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  raw_cipher_preview TEXT NOT NULL DEFAULT '',
  cipher_snapshot TEXT,
  basement_overrides TEXT,
  is_master INTEGER NOT NULL DEFAULT 0,
  master_apps TEXT NOT NULL DEFAULT '[]',
  enabled_calculations TEXT NOT NULL DEFAULT '{}',
  allowed_modules TEXT NOT NULL DEFAULT '{}',
  admin_revision INTEGER NOT NULL DEFAULT 0,
  auto_approve_change_requests INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_licenses (
  key_hash TEXT PRIMARY KEY,
  key_code TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  telegram TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT 'cipher',
  subject TEXT NOT NULL DEFAULT 'teplofiz',
  pair_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  is_built_in INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  is_master INTEGER NOT NULL DEFAULT 0,
  master_apps TEXT NOT NULL DEFAULT '[]',
  enabled_calculations TEXT NOT NULL DEFAULT '{}',
  allowed_modules TEXT NOT NULL DEFAULT '{}',
  auto_approve_change_requests INTEGER NOT NULL DEFAULT 0,
  audit_log TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS change_requests (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL DEFAULT 'thermophysics',
  scope TEXT NOT NULL DEFAULT 'cipher',
  pair_id TEXT,
  requester_name TEXT NOT NULL,
  telegram TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  key_hash TEXT,
  key_preview TEXT,
  message TEXT NOT NULL DEFAULT '',
  requested_calculations TEXT NOT NULL DEFAULT '[]',
  requested_changes TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  reviewed_by TEXT,
  auto_approved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_config (
  config_key TEXT PRIMARY KEY,
  config_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_change_requests_key_hash ON change_requests(key_hash);
CREATE INDEX IF NOT EXISTS idx_change_requests_created_at ON change_requests(created_at DESC);
`;

export function buildWranglerToml(databaseName = 'license_core_db', databaseId = 'PASTE_YOUR_D1_DATABASE_ID_HERE'): string {
  return `name = "license-core-api"
main = "worker.js"
compatibility_date = "2026-01-01"

[[d1_databases]]
binding = "DB"
database_name = "${databaseName}"
database_id = "${databaseId}"
`;
}

export function buildCloudflareWorkerScript(): string {
  return `// Cloudflare Worker API для Единого Центра Управления Лицензиями (Workers + D1)
// Скопируйте этот код в Cloudflare Dashboard -> Workers & Pages -> Edit code (или worker.js для wrangler)
// Обязательно привяжите базу D1 с именем переменной (Binding): DB

const SCHEMA_STATEMENTS = [
  \`CREATE TABLE IF NOT EXISTS licenses (
    key_hash TEXT PRIMARY KEY,
    scope TEXT NOT NULL DEFAULT 'cipher',
    subject TEXT NOT NULL DEFAULT 'teplofiz',
    pair_id TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    activated INTEGER NOT NULL DEFAULT 0,
    activated_at TEXT,
    locked INTEGER NOT NULL DEFAULT 0,
    locked_at TEXT,
    raw_cipher_preview TEXT NOT NULL DEFAULT '',
    cipher_snapshot TEXT,
    basement_overrides TEXT,
    is_master INTEGER NOT NULL DEFAULT 0,
    master_apps TEXT NOT NULL DEFAULT '[]',
    enabled_calculations TEXT NOT NULL DEFAULT '{}',
    allowed_modules TEXT NOT NULL DEFAULT '{}',
    admin_revision INTEGER NOT NULL DEFAULT 0,
    auto_approve_change_requests INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )\`,
  \`CREATE TABLE IF NOT EXISTS admin_licenses (
    key_hash TEXT PRIMARY KEY,
    key_code TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    telegram TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    scope TEXT NOT NULL DEFAULT 'cipher',
    subject TEXT NOT NULL DEFAULT 'teplofiz',
    pair_id TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    is_built_in INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    is_master INTEGER NOT NULL DEFAULT 0,
    master_apps TEXT NOT NULL DEFAULT '[]',
    enabled_calculations TEXT NOT NULL DEFAULT '{}',
    allowed_modules TEXT NOT NULL DEFAULT '{}',
    auto_approve_change_requests INTEGER NOT NULL DEFAULT 0,
    audit_log TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )\`,
  \`CREATE TABLE IF NOT EXISTS change_requests (
    id TEXT PRIMARY KEY,
    app_id TEXT NOT NULL DEFAULT 'thermophysics',
    scope TEXT NOT NULL DEFAULT 'cipher',
    pair_id TEXT,
    requester_name TEXT NOT NULL,
    telegram TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    key_hash TEXT,
    key_preview TEXT,
    message TEXT NOT NULL DEFAULT '',
    requested_calculations TEXT NOT NULL DEFAULT '[]',
    requested_changes TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    admin_note TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT,
    reviewed_by TEXT,
    auto_approved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )\`,
  \`CREATE TABLE IF NOT EXISTS app_settings (
    setting_key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )\`,
  \`CREATE TABLE IF NOT EXISTS admin_config (
    config_key TEXT PRIMARY KEY,
    config_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )\`,
  \`CREATE INDEX IF NOT EXISTS idx_change_requests_key_hash ON change_requests(key_hash)\`,
  \`CREATE INDEX IF NOT EXISTS idx_change_requests_created_at ON change_requests(created_at DESC)\`
];

let schemaBootstrapped = false;

async function ensureSchema(db) {
  if (schemaBootstrapped) return;
  for (const sql of SCHEMA_STATEMENTS) {
    await db.prepare(sql).run();
  }
  schemaBootstrapped = true;
}

function isAllowedOrigin(origin, env, isPublicRoute) {
  if (!origin) return isPublicRoute ? '' : null;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const extraRaw = typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : '';
  const extraList = extraRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (extraList.includes(origin.toLowerCase()) || extraList.includes(host)) {
    return origin;
  }

  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.github.io') ||
    host.endsWith('.run.app') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.workers.dev') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com')
  ) {
    return origin;
  }

  return isPublicRoute && parsed.protocol === 'https:' ? origin : null;
}

function buildCorsHeaders(request, env, isPublicRoute) {
  const origin = request.headers.get('Origin') || '';
  const allowed = isAllowedOrigin(origin, env, isPublicRoute);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = allowed;
  }
  return headers;
}

function jsonResponse(request, env, data, status = 200, isPublicRoute = true) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request, env, isPublicRoute),
    },
  });
}

function safeJsonParse(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPasswordPbkdf2(password, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toBase64Url(new Uint8Array(derived));
}

async function getTokenSecret(env) {
  if (typeof env.TOKEN_SECRET === 'string' && env.TOKEN_SECRET.trim().length >= 16) {
    return env.TOKEN_SECRET.trim();
  }
  const existing = await env.DB.prepare('SELECT config_value FROM admin_config WHERE config_key = ?')
    .bind('token_secret')
    .first();
  if (existing && existing.config_value) {
    return String(existing.config_value);
  }
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const generated = toBase64Url(randomBytes);
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT OR IGNORE INTO admin_config (config_key, config_value, updated_at) VALUES (?, ?, ?)'
  )
    .bind('token_secret', generated, now)
    .run();
  const confirmed = await env.DB.prepare('SELECT config_value FROM admin_config WHERE config_key = ?')
    .bind('token_secret')
    .first();
  return String(confirmed?.config_value || generated);
}

async function signAdminToken(env, ttlMs = 24 * 60 * 60 * 1000) {
  const secret = await getTokenSecret(env);
  const payload = {
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + ttlMs,
    jti: toBase64Url(crypto.getRandomValues(new Uint8Array(12))),
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return { token: \`\${payloadB64}.\${sigB64}\`, expiresAt: new Date(payload.exp).toISOString() };
}

async function verifyAdminBearer(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\\s+([^\\s]+)$/i);
  if (!match) return null;
  const parts = match[1].split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const secret = await getTokenSecret(env);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64))
  );
  let givenSig;
  try {
    givenSig = fromBase64Url(sigB64);
  } catch {
    return null;
  }
  if (!timingSafeEqualBytes(expectedSig, givenSig)) return null;
  const payload = safeJsonParse(new TextDecoder().decode(fromBase64Url(payloadB64)), null);
  if (!payload || payload.role !== 'admin' || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
    return null;
  }
  return payload;
}

async function hasConfiguredPassword(env) {
  if (typeof env.ADMIN_PASSWORD_HASH === 'string' && env.ADMIN_PASSWORD_HASH.trim()) return true;
  if (typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.trim()) return true;
  const row = await env.DB.prepare('SELECT config_value FROM admin_config WHERE config_key = ?')
    .bind('admin_password')
    .first();
  return Boolean(row && row.config_value);
}

async function verifyAdminPassword(env, candidatePassword) {
  if (typeof candidatePassword !== 'string' || !candidatePassword) return false;

  if (typeof env.ADMIN_PASSWORD_HASH === 'string' && env.ADMIN_PASSWORD_HASH.includes('$')) {
    const [algo, saltB64, hashB64] = env.ADMIN_PASSWORD_HASH.trim().split('$');
    if (algo === 'pbkdf2' && saltB64 && hashB64) {
      const computed = await hashPasswordPbkdf2(candidatePassword, fromBase64Url(saltB64));
      return timingSafeEqualBytes(fromBase64Url(computed), fromBase64Url(hashB64));
    }
  }

  if (typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.trim()) {
    const enc = new TextEncoder();
    const a = await crypto.subtle.digest('SHA-256', enc.encode(candidatePassword));
    const b = await crypto.subtle.digest('SHA-256', enc.encode(env.ADMIN_PASSWORD.trim()));
    return timingSafeEqualBytes(new Uint8Array(a), new Uint8Array(b));
  }

  const row = await env.DB.prepare('SELECT config_value FROM admin_config WHERE config_key = ?')
    .bind('admin_password')
    .first();
  if (!row || !row.config_value) return false;
  const stored = safeJsonParse(row.config_value, null);
  if (!stored || !stored.salt || !stored.hash) return false;
  const computed = await hashPasswordPbkdf2(candidatePassword, fromBase64Url(stored.salt));
  return timingSafeEqualBytes(fromBase64Url(computed), fromBase64Url(stored.hash));
}

function mapPublicLicenseRow(row) {
  return {
    keyHash: row.key_hash,
    scope: row.scope,
    subject: row.subject,
    pairId: row.pair_id,
    active: row.active !== 0,
    activated: row.activated === 1,
    activatedAt: row.activated_at || null,
    locked: row.locked === 1,
    lockedAt: row.locked_at || null,
    rawCipherPreview: row.raw_cipher_preview || '',
    cipherSnapshot: safeJsonParse(row.cipher_snapshot, null),
    basementOverrides: safeJsonParse(row.basement_overrides, null),
    isMaster: row.is_master === 1,
    masterApps: safeJsonParse(row.master_apps, []),
    enabledCalculations: safeJsonParse(row.enabled_calculations, {}),
    allowedModules: safeJsonParse(row.allowed_modules, {}),
    adminRevision: typeof row.admin_revision === 'number' ? row.admin_revision : 0,
    autoApproveChangeRequests: row.auto_approve_change_requests === 1,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function mapAdminLicenseRow(stateRow, metaRow) {
  const masterApps = safeJsonParse(stateRow?.master_apps ?? metaRow?.master_apps, []);
  const enabledCalculations = safeJsonParse(
    stateRow?.enabled_calculations ?? metaRow?.enabled_calculations,
    {}
  );
  return {
    keyHash: stateRow?.key_hash || metaRow?.key_hash,
    keyCode: metaRow?.key_code || \`\${String(stateRow?.key_hash || '').slice(0, 12).toUpperCase()}...\`,
    ownerName: metaRow?.owner_name || 'Пользователь',
    telegram: metaRow?.telegram || '',
    phone: metaRow?.phone || '',
    scope: metaRow?.scope || stateRow?.scope || 'cipher',
    subject: metaRow?.subject || stateRow?.subject || 'teplofiz',
    pairId: metaRow?.pair_id || stateRow?.pair_id || '',
    active: stateRow ? stateRow.active !== 0 : metaRow?.active !== 0,
    activated: stateRow?.activated === 1,
    activatedAt: stateRow?.activated_at || null,
    locked: stateRow?.locked === 1,
    lockedAt: stateRow?.locked_at || null,
    rawCipherPreview: stateRow?.raw_cipher_preview || '',
    cipherSnapshot: safeJsonParse(stateRow?.cipher_snapshot, null),
    basementOverrides: safeJsonParse(stateRow?.basement_overrides, null),
    notes: metaRow?.notes || '',
    isBuiltIn: metaRow?.is_built_in === 1,
    archived: metaRow?.archived === 1,
    isMaster: Array.isArray(masterApps) ? masterApps.length > 0 : stateRow?.is_master === 1,
    masterApps: Array.isArray(masterApps) ? masterApps : [],
    enabledCalculations,
    adminRevision: typeof stateRow?.admin_revision === 'number' ? stateRow.admin_revision : 0,
    autoApproveChangeRequests:
      (stateRow?.auto_approve_change_requests ?? metaRow?.auto_approve_change_requests) === 1,
    auditLog: safeJsonParse(metaRow?.audit_log, []),
    createdAt: metaRow?.created_at || stateRow?.created_at || null,
    updatedAt: stateRow?.updated_at || metaRow?.updated_at || null,
    source: 'cloud',
  };
}

function mapChangeRequestRow(row, includePrivateContacts = true) {
  const out = {
    id: row.id,
    appId: row.app_id || 'thermophysics',
    scope: row.scope || 'cipher',
    pairId: row.pair_id || null,
    requesterName: row.requester_name || 'Пользователь',
    keyHash: row.key_hash || null,
    keyPreview: row.key_preview || null,
    message: row.message || '',
    requestedCalculations: safeJsonParse(row.requested_calculations, []),
    requestedChanges: safeJsonParse(row.requested_changes, []),
    status: row.status || 'pending',
    adminNote: row.admin_note || '',
    reviewedAt: row.reviewed_at || null,
    reviewedBy: row.reviewed_by || null,
    autoApproved: row.auto_approved === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: 'cloud',
  };
  if (includePrivateContacts) {
    out.telegram = row.telegram || '';
    out.phone = row.phone || '';
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\\/+$/, '') || '/';
    const isAdminRoute = path.startsWith('/api/admin') || path.startsWith('/api/auth');

    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('Origin') || '';
      const allowed = isAllowedOrigin(origin, env, !isAdminRoute);
      if (origin && !allowed && isAdminRoute) {
        return new Response('Forbidden origin', { status: 403 });
      }
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env, !isAdminRoute) });
    }

    if (!env.DB) {
      return jsonResponse(request, env, { ok: false, error: 'База D1 (binding DB) не подключена к Worker.' }, 500, !isAdminRoute);
    }

    try {
      await ensureSchema(env.DB);

      // 1. Health & setup status
      if (path === '/api/health' && request.method === 'GET') {
        const hasPassword = await hasConfiguredPassword(env);
        return jsonResponse(request, env, {
          ok: true,
          provider: 'cloudflare-d1',
          schemaReady: true,
          needsSetup: !hasPassword,
          version: '1.0.0',
        }, 200, true);
      }

      // 2. First-run admin password setup (only allowed when no password configured yet)
      if (path === '/api/auth/setup' && request.method === 'POST') {
        const origin = request.headers.get('Origin') || '';
        if (origin && !isAllowedOrigin(origin, env, false)) {
          return jsonResponse(request, env, { error: 'Origin не разрешён' }, 403, false);
        }
        const already = await hasConfiguredPassword(env);
        if (already) {
          return jsonResponse(request, env, { error: 'Пароль администратора уже настроен.' }, 403, false);
        }
        const body = await request.json().catch(() => ({}));
        const password = typeof body.password === 'string' ? body.password.trim() : '';
        if (password.length < 6 || password.length > 128) {
          return jsonResponse(request, env, { error: 'Пароль должен содержать от 6 до 128 символов.' }, 400, false);
        }
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const hashB64 = await hashPasswordPbkdf2(password, saltBytes);
        const now = new Date().toISOString();
        const inserted = await env.DB.prepare(
          'INSERT OR IGNORE INTO admin_config (config_key, config_value, updated_at) VALUES (?, ?, ?)'
        )
          .bind('admin_password', JSON.stringify({ salt: toBase64Url(saltBytes), hash: hashB64 }), now)
          .run();
        if (!inserted.meta || inserted.meta.changes === 0) {
          return jsonResponse(request, env, { error: 'Пароль уже был задан.' }, 409, false);
        }
        const session = await signAdminToken(env);
        return jsonResponse(request, env, { ok: true, ...session }, 201, false);
      }

      // 3. Admin password login
      if (path === '/api/auth/login' && request.method === 'POST') {
        const origin = request.headers.get('Origin') || '';
        if (origin && !isAllowedOrigin(origin, env, false)) {
          return jsonResponse(request, env, { error: 'Origin не разрешён' }, 403, false);
        }
        const hasPassword = await hasConfiguredPassword(env);
        if (!hasPassword) {
          return jsonResponse(request, env, { error: 'Сначала задайте пароль администратора (первый запуск).', needsSetup: true }, 400, false);
        }
        const body = await request.json().catch(() => ({}));
        const ok = await verifyAdminPassword(env, body.password);
        if (!ok) {
          return jsonResponse(request, env, { error: 'Неверный пароль администратора.' }, 401, false);
        }
        const session = await signAdminToken(env);
        return jsonResponse(request, env, { ok: true, ...session }, 200, false);
      }

      if (path === '/api/auth/me' && request.method === 'GET') {
        const payload = await verifyAdminBearer(request, env);
        if (!payload) {
          return jsonResponse(request, env, { error: 'Требуется авторизация.' }, 401, false);
        }
        return jsonResponse(request, env, { ok: true, role: 'admin', expiresAt: new Date(payload.exp).toISOString() }, 200, false);
      }

      if (path === '/api/auth/change-password' && request.method === 'POST') {
        const payload = await verifyAdminBearer(request, env);
        if (!payload) {
          return jsonResponse(request, env, { error: 'Требуется авторизация.' }, 401, false);
        }
        if (env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD) {
          return jsonResponse(request, env, { error: 'Пароль задан через секрет окружения Cloudflare Worker.' }, 400, false);
        }
        const body = await request.json().catch(() => ({}));
        const currentOk = await verifyAdminPassword(env, body.currentPassword);
        if (!currentOk) {
          return jsonResponse(request, env, { error: 'Текущий пароль неверен.' }, 401, false);
        }
        const nextPass = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';
        if (nextPass.length < 6 || nextPass.length > 128) {
          return jsonResponse(request, env, { error: 'Новый пароль должен содержать от 6 до 128 символов.' }, 400, false);
        }
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const hashB64 = await hashPasswordPbkdf2(nextPass, saltBytes);
        await env.DB.prepare(
          'INSERT OR REPLACE INTO admin_config (config_key, config_value, updated_at) VALUES (?, ?, ?)'
        )
          .bind('admin_password', JSON.stringify({ salt: toBase64Url(saltBytes), hash: hashB64 }), new Date().toISOString())
          .run();
        return jsonResponse(request, env, { ok: true }, 200, false);
      }

      // 4. Public Settings
      if (path === '/api/settings/public' && request.method === 'GET') {
        const rows = await env.DB.prepare('SELECT setting_key, value_json FROM app_settings').all();
        const out = { creatorContact: null, apps: null };
        for (const r of rows.results || []) {
          if (r.setting_key === 'creator_contact') out.creatorContact = safeJsonParse(r.value_json, null);
          if (r.setting_key === 'github_apps') out.apps = safeJsonParse(r.value_json, null);
        }
        return jsonResponse(request, env, out, 200, true);
      }

      // 5. Public Client License Lookup
      const licMatch = path.match(/^\\/api\\/licenses\\/([a-zA-Z0-9_-]{8,128})$/);
      if (licMatch && request.method === 'GET') {
        const keyHash = licMatch[1];
        const row = await env.DB.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first();
        if (!row) {
          return jsonResponse(request, env, { exists: false }, 404, true);
        }
        return jsonResponse(request, env, { exists: true, license: mapPublicLicenseRow(row) }, 200, true);
      }

      // 6. Public Client Scoped State Update (first activation / lock / cipher snapshot ONLY)
      const clientUpdMatch = path.match(/^\\/api\\/licenses\\/([a-zA-Z0-9_-]{8,128})\\/client-update$/);
      if (clientUpdMatch && request.method === 'POST') {
        const keyHash = clientUpdMatch[1];
        const existing = await env.DB.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first();
        if (!existing) {
          return jsonResponse(request, env, { error: 'Ключ не найден в базе D1.' }, 404, true);
        }
        if (existing.active === 0) {
          return jsonResponse(request, env, { error: 'Лицензия отключена администратором.' }, 403, true);
        }
        const body = await request.json().catch(() => ({}));
        const now = new Date().toISOString();

        // Запрещаем клиенту снимать уже выставленную фиксацию и перезаписывать уже зафиксированный снимок.
        // При этом для единого ключа (UNI-...) допускаем первую запись второго раздела (например, подвала),
        // если его снимок в D1 ещё пустой (null).
        const nextLocked = existing.locked === 1 ? 1 : body.locked === true ? 1 : 0;
        const nextActivated = existing.activated === 1 || body.activated === true ? 1 : existing.activated;
        const nextActivatedAt = existing.activated_at || (nextActivated === 1 ? now : null);
        const nextLockedAt = existing.locked_at || (nextLocked === 1 ? now : null);
        const hasSavedCipherSnap = Boolean(existing.cipher_snapshot && String(existing.cipher_snapshot).trim() && String(existing.cipher_snapshot) !== 'null');
        const hasSavedBasementOv = Boolean(existing.basement_overrides && String(existing.basement_overrides).trim() && String(existing.basement_overrides) !== 'null');
        const hasSavedPreview = Boolean(existing.raw_cipher_preview && String(existing.raw_cipher_preview).trim());
        const nextPreview =
          existing.locked === 1 && hasSavedPreview
            ? existing.raw_cipher_preview
            : typeof body.rawCipherPreview === 'string' && body.rawCipherPreview.trim()
            ? body.rawCipherPreview.trim().slice(0, 200)
            : existing.raw_cipher_preview;
        const nextCipherSnap =
          existing.locked === 1 && hasSavedCipherSnap
            ? existing.cipher_snapshot
            : body.cipherSnapshot !== undefined
            ? body.cipherSnapshot === null
              ? null
              : JSON.stringify(body.cipherSnapshot)
            : existing.cipher_snapshot;
        const nextBasementOv =
          existing.locked === 1 && hasSavedBasementOv
            ? existing.basement_overrides
            : body.basementOverrides !== undefined
            ? body.basementOverrides === null
              ? null
              : JSON.stringify(body.basementOverrides)
            : existing.basement_overrides;

        await env.DB.prepare(
          \`UPDATE licenses SET
            activated = ?, activated_at = ?, locked = ?, locked_at = ?,
            raw_cipher_preview = ?, cipher_snapshot = ?, basement_overrides = ?, updated_at = ?
          WHERE key_hash = ?\`
        )
          .bind(
            nextActivated,
            nextActivatedAt,
            nextLocked,
            nextLockedAt,
            nextPreview,
            nextCipherSnap,
            nextBasementOv,
            now,
            keyHash
          )
          .run();

        const updated = await env.DB.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first();
        return jsonResponse(request, env, { ok: true, license: mapPublicLicenseRow(updated) }, 200, true);
      }

      // 7. Public Change Requests (Submit + Poll own keyHash statuses)
      if (path === '/api/change-requests' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const requesterName = String(body.requesterName || '').trim().slice(0, 120);
        if (!requesterName) {
          return jsonResponse(request, env, { error: 'Укажите ваше имя или ФИО.' }, 400, true);
        }
        const id =
          typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.id)
            ? body.id
            : \`req_\${Date.now().toString(36)}_\${toBase64Url(crypto.getRandomValues(new Uint8Array(4)))}\`;
        const appId = String(body.appId || 'thermophysics').trim().slice(0, 80);
        const scope = String(body.scope || 'cipher').trim().slice(0, 32);
        const keyHash = typeof body.keyHash === 'string' && body.keyHash.trim() ? body.keyHash.trim().slice(0, 128) : null;
        const keyPreview =
          typeof body.keyPreview === 'string' && body.keyPreview.trim()
            ? body.keyPreview.trim().slice(0, 64)
            : keyHash
            ? \`Ключ \${keyHash.slice(0, 8).toUpperCase()}…\`
            : null;
        const telegram = String(body.telegram || '').trim().slice(0, 80);
        const phone = String(body.phone || '').trim().slice(0, 40);
        const message = String(body.message || '').trim().slice(0, 1000);
        const requestedCalculations = Array.isArray(body.requestedCalculations) ? body.requestedCalculations : [];
        const requestedChanges = Array.isArray(body.requestedChanges) ? body.requestedChanges : [];
        const now = new Date().toISOString();

        let status = 'pending';
        let autoApproved = 0;
        let adminNote = '';
        let reviewedBy = null;
        let reviewedAt = null;
        let pairId = body.pairId ? String(body.pairId).slice(0, 80) : null;

        if (keyHash) {
          const lic = await env.DB.prepare('SELECT active, auto_approve_change_requests, pair_id, locked FROM licenses WHERE key_hash = ?')
            .bind(keyHash)
            .first();
          if (lic) {
            pairId = pairId || lic.pair_id;
            if (lic.active !== 0 && lic.auto_approve_change_requests === 1) {
              status = 'approved';
              autoApproved = 1;
              adminNote = 'Автоматический ответ: заявка одобрена автоматически.';
              reviewedBy = 'auto_approve';
              reviewedAt = now;

              const wantsUnlock =
                requestedChanges.length === 0 ||
                requestedChanges.some((ch) => ch && ch.fieldKey !== 'permissions');
              if (lic.locked === 1 && wantsUnlock) {
                await env.DB.prepare(
                  'UPDATE licenses SET locked = 0, locked_at = NULL, admin_revision = admin_revision + 1, updated_at = ? WHERE key_hash = ?'
                )
                  .bind(now, keyHash)
                  .run();
              }
            }
          }
        }

        await env.DB.prepare(
          \`INSERT OR REPLACE INTO change_requests (
            id, app_id, scope, pair_id, requester_name, telegram, phone,
            key_hash, key_preview, message, requested_calculations, requested_changes,
            status, admin_note, reviewed_at, reviewed_by, auto_approved, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
        )
          .bind(
            id,
            appId,
            scope,
            pairId,
            requesterName,
            telegram,
            phone,
            keyHash,
            keyPreview,
            message,
            JSON.stringify(requestedCalculations),
            JSON.stringify(requestedChanges),
            status,
            adminNote,
            reviewedAt,
            reviewedBy,
            autoApproved,
            now,
            now
          )
          .run();

        const created = await env.DB.prepare('SELECT * FROM change_requests WHERE id = ?').bind(id).first();
        return jsonResponse(request, env, {
          ok: true,
          id,
          status,
          autoApproved: autoApproved === 1,
          adminNote,
          record: mapChangeRequestRow(created, false),
        }, 201, true);
      }

      if (path === '/api/change-requests' && request.method === 'GET') {
        const keyHash = (url.searchParams.get('keyHash') || '').trim();
        if (!keyHash || keyHash.length < 8) {
          return jsonResponse(request, env, { requests: [] }, 200, true);
        }
        const rows = await env.DB.prepare(
          'SELECT * FROM change_requests WHERE key_hash = ? ORDER BY created_at DESC LIMIT 50'
        )
          .bind(keyHash)
          .all();
        return jsonResponse(
          request,
          env,
          { requests: (rows.results || []).map((r) => mapChangeRequestRow(r, false)) },
          200,
          true
        );
      }

      // ==================== ADMIN ROUTES (AUTH REQUIRED) ====================
      if (isAdminRoute) {
        const origin = request.headers.get('Origin') || '';
        if (origin && !isAllowedOrigin(origin, env, false)) {
          return jsonResponse(request, env, { error: 'Origin не разрешён для админ-запросов.' }, 403, false);
        }
        const admin = await verifyAdminBearer(request, env);
        if (!admin) {
          return jsonResponse(request, env, { error: 'Требуется авторизация администратора.' }, 401, false);
        }

        // GET /api/admin/licenses
        if (path === '/api/admin/licenses' && request.method === 'GET') {
          const [statesRes, metasRes] = await Promise.all([
            env.DB.prepare('SELECT * FROM licenses').all(),
            env.DB.prepare('SELECT * FROM admin_licenses').all(),
          ]);
          const stateMap = new Map((statesRes.results || []).map((r) => [r.key_hash, r]));
          const metaMap = new Map((metasRes.results || []).map((r) => [r.key_hash, r]));
          const allHashes = new Set([...stateMap.keys(), ...metaMap.keys()]);
          const records = Array.from(allHashes)
            .map((h) => mapAdminLicenseRow(stateMap.get(h), metaMap.get(h)))
            .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
          return jsonResponse(request, env, { licenses: records }, 200, false);
        }

        // POST /api/admin/licenses (create)
        if (path === '/api/admin/licenses' && request.method === 'POST') {
          const r = await request.json();
          const now = new Date().toISOString();
          const keyHash = String(r.keyHash || '').trim();
          const keyCode = String(r.keyCode || '').trim();
          if (!keyHash || !keyCode) {
            return jsonResponse(request, env, { error: 'keyHash и keyCode обязательны.' }, 400, false);
          }
          const masterApps = Array.isArray(r.masterApps) ? r.masterApps : [];
          const isMaster = masterApps.length > 0 ? 1 : 0;
          const enabledCalculations = JSON.stringify(r.enabledCalculations || {});
          const allowedModules = JSON.stringify(r.allowedModules || {});
          const autoApprove = r.autoApproveChangeRequests ? 1 : 0;

          await env.DB.batch([
            env.DB.prepare(
              \`INSERT INTO admin_licenses (
                key_hash, key_code, owner_name, telegram, phone, scope, subject, pair_id,
                active, notes, is_built_in, archived, is_master, master_apps, enabled_calculations,
                allowed_modules, auto_approve_change_requests, audit_log, created_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
            ).bind(
              keyHash,
              keyCode,
              String(r.ownerName || 'Пользователь').slice(0, 120),
              String(r.telegram || '').slice(0, 80),
              String(r.phone || '').slice(0, 40),
              String(r.scope || 'cipher'),
              String(r.subject || 'teplofiz'),
              String(r.pairId || keyHash.slice(0, 12)),
              r.active === false ? 0 : 1,
              String(r.notes || '').slice(0, 300),
              r.isBuiltIn ? 1 : 0,
              r.archived ? 1 : 0,
              isMaster,
              JSON.stringify(masterApps),
              enabledCalculations,
              allowedModules,
              autoApprove,
              JSON.stringify(Array.isArray(r.auditLog) ? r.auditLog.slice(0, 50) : []),
              'admin',
              now,
              now
            ),
            env.DB.prepare(
              \`INSERT INTO licenses (
                key_hash, scope, subject, pair_id, active, activated, activated_at, locked, locked_at,
                raw_cipher_preview, cipher_snapshot, basement_overrides, is_master, master_apps,
                enabled_calculations, allowed_modules, admin_revision, auto_approve_change_requests,
                created_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
            ).bind(
              keyHash,
              String(r.scope || 'cipher'),
              String(r.subject || 'teplofiz'),
              String(r.pairId || keyHash.slice(0, 12)),
              r.active === false ? 0 : 1,
              r.activated ? 1 : 0,
              r.activatedAt || null,
              r.locked ? 1 : 0,
              r.lockedAt || null,
              String(r.rawCipherPreview || '').slice(0, 200),
              r.cipherSnapshot ? JSON.stringify(r.cipherSnapshot) : null,
              r.basementOverrides ? JSON.stringify(r.basementOverrides) : null,
              isMaster,
              JSON.stringify(masterApps),
              enabledCalculations,
              allowedModules,
              typeof r.adminRevision === 'number' ? r.adminRevision : 0,
              autoApprove,
              'admin',
              now,
              now
            ),
          ]);
          return jsonResponse(request, env, { ok: true, keyHash }, 201, false);
        }

        // POST /api/admin/licenses/import (migration from Firebase/JSON/built-in keys)
        if (path === '/api/admin/licenses/import' && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const licenses = Array.isArray(body.licenses) ? body.licenses : [];
          const changeRequests = Array.isArray(body.changeRequests) ? body.changeRequests : [];
          const now = new Date().toISOString();
          const stmts = [];
          let importedLicenses = 0;
          let importedRequests = 0;

          for (const r of licenses) {
            if (!r || !r.keyHash || !r.keyCode) continue;
            const keyHash = String(r.keyHash).trim();
            const masterApps = Array.isArray(r.masterApps) ? r.masterApps : [];
            const isMaster = masterApps.length > 0 ? 1 : 0;
            const enabledCalculations = JSON.stringify(r.enabledCalculations || {});
            const allowedModules = JSON.stringify(r.allowedModules || {});
            const autoApprove = r.autoApproveChangeRequests ? 1 : 0;
            const createdAt = r.createdAt || now;
            const updatedAt = r.updatedAt || now;

            stmts.push(
              env.DB.prepare(
                \`INSERT OR REPLACE INTO admin_licenses (
                  key_hash, key_code, owner_name, telegram, phone, scope, subject, pair_id,
                  active, notes, is_built_in, archived, is_master, master_apps, enabled_calculations,
                  allowed_modules, auto_approve_change_requests, audit_log, created_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
              ).bind(
                keyHash,
                String(r.keyCode).slice(0, 120),
                String(r.ownerName || 'Импортированный ключ').slice(0, 120),
                String(r.telegram || '').slice(0, 80),
                String(r.phone || '').slice(0, 40),
                String(r.scope || 'cipher'),
                String(r.subject || 'teplofiz'),
                String(r.pairId || keyHash.slice(0, 12)),
                r.active === false ? 0 : 1,
                String(r.notes || '').slice(0, 300),
                r.isBuiltIn ? 1 : 0,
                r.archived ? 1 : 0,
                isMaster,
                JSON.stringify(masterApps),
                enabledCalculations,
                allowedModules,
                autoApprove,
                JSON.stringify(Array.isArray(r.auditLog) ? r.auditLog.slice(0, 50) : []),
                'admin',
                createdAt,
                updatedAt
              ),
              env.DB.prepare(
                \`INSERT OR REPLACE INTO licenses (
                  key_hash, scope, subject, pair_id, active, activated, activated_at, locked, locked_at,
                  raw_cipher_preview, cipher_snapshot, basement_overrides, is_master, master_apps,
                  enabled_calculations, allowed_modules, admin_revision, auto_approve_change_requests,
                  created_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
              ).bind(
                keyHash,
                String(r.scope || 'cipher'),
                String(r.subject || 'teplofiz'),
                String(r.pairId || keyHash.slice(0, 12)),
                r.active === false ? 0 : 1,
                r.activated ? 1 : 0,
                r.activatedAt || null,
                r.locked ? 1 : 0,
                r.lockedAt || null,
                String(r.rawCipherPreview || '').slice(0, 200),
                r.cipherSnapshot ? JSON.stringify(r.cipherSnapshot) : null,
                r.basementOverrides ? JSON.stringify(r.basementOverrides) : null,
                isMaster,
                JSON.stringify(masterApps),
                enabledCalculations,
                allowedModules,
                typeof r.adminRevision === 'number' ? r.adminRevision : 0,
                autoApprove,
                'admin',
                createdAt,
                updatedAt
              )
            );
            importedLicenses++;
          }

          for (const req of changeRequests) {
            if (!req || !req.id) continue;
            const safeId = String(req.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
            stmts.push(
              env.DB.prepare(
                \`INSERT OR REPLACE INTO change_requests (
                  id, app_id, scope, pair_id, requester_name, telegram, phone,
                  key_hash, key_preview, message, requested_calculations, requested_changes,
                  status, admin_note, reviewed_at, reviewed_by, auto_approved, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`
              ).bind(
                safeId,
                String(req.appId || 'thermophysics').slice(0, 80),
                String(req.scope || 'cipher').slice(0, 32),
                req.pairId ? String(req.pairId).slice(0, 80) : null,
                String(req.requesterName || 'Пользователь').slice(0, 120),
                String(req.telegram || '').slice(0, 80),
                String(req.phone || '').slice(0, 40),
                req.keyHash ? String(req.keyHash).slice(0, 128) : null,
                req.keyPreview ? String(req.keyPreview).slice(0, 64) : null,
                String(req.message || '').slice(0, 1000),
                JSON.stringify(Array.isArray(req.requestedCalculations) ? req.requestedCalculations : []),
                JSON.stringify(Array.isArray(req.requestedChanges) ? req.requestedChanges : []),
                req.status === 'approved' || req.status === 'resolved'
                  ? 'approved'
                  : req.status === 'rejected'
                  ? 'rejected'
                  : 'pending',
                String(req.adminNote || '').slice(0, 500),
                req.reviewedAt || null,
                req.reviewedBy || null,
                req.autoApproved ? 1 : 0,
                req.createdAt || now,
                req.updatedAt || now
              )
            );
            importedRequests++;
          }

          for (let i = 0; i < stmts.length; i += 40) {
            await env.DB.batch(stmts.slice(i, i + 40));
          }
          return jsonResponse(request, env, { ok: true, importedLicenses, importedRequests }, 200, false);
        }

        // PATCH /api/admin/licenses/:keyHash
        const adminLicMatch = path.match(/^\\/api\\/admin\\/licenses\\/([a-zA-Z0-9_-]{8,128})$/);
        if (adminLicMatch && request.method === 'PATCH') {
          const keyHash = adminLicMatch[1];
          const [existingState, existingMeta] = await Promise.all([
            env.DB.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first(),
            env.DB.prepare('SELECT * FROM admin_licenses WHERE key_hash = ?').bind(keyHash).first(),
          ]);
          if (!existingState && !existingMeta) {
            return jsonResponse(request, env, { error: 'Лицензия не найдена.' }, 404, false);
          }

          const body = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          const stmts = [];

          const metaOwner = body.ownerName !== undefined ? String(body.ownerName).trim().slice(0, 120) : existingMeta?.owner_name || 'Пользователь';
          const metaTelegram = body.telegram !== undefined ? String(body.telegram).trim().slice(0, 80) : existingMeta?.telegram || '';
          const metaPhone = body.phone !== undefined ? String(body.phone).trim().slice(0, 40) : existingMeta?.phone || '';
          const metaNotes = body.notes !== undefined ? String(body.notes).trim().slice(0, 300) : existingMeta?.notes || '';
          const nextCalcsJson =
            body.enabledCalculations !== undefined
              ? JSON.stringify(body.enabledCalculations)
              : existingState?.enabled_calculations || existingMeta?.enabled_calculations || '{}';
          const nextModsJson =
            body.allowedModules !== undefined
              ? JSON.stringify(body.allowedModules)
              : existingState?.allowed_modules || existingMeta?.allowed_modules || '{}';
          const nextAutoApprove =
            typeof body.autoApproveChangeRequests === 'boolean'
              ? body.autoApproveChangeRequests
                ? 1
                : 0
              : existingState?.auto_approve_change_requests ?? existingMeta?.auto_approve_change_requests ?? 0;
          const nextActive =
            typeof body.active === 'boolean'
              ? body.active
                ? 1
                : 0
              : existingState?.active ?? existingMeta?.active ?? 1;
          const nextArchived =
            typeof body.archived === 'boolean'
              ? body.archived
                ? 1
                : 0
              : existingMeta?.archived ?? 0;
          const nextLocked =
            typeof body.locked === 'boolean'
              ? body.locked
                ? 1
                : 0
              : existingState?.locked ?? 0;
          const nextLockedAt =
            typeof body.locked === 'boolean'
              ? body.locked
                ? now
                : null
              : existingState?.locked_at ?? null;
          const nextPreview =
            body.rawCipherPreview !== undefined
              ? String(body.rawCipherPreview || '').trim().slice(0, 200)
              : existingState?.raw_cipher_preview || '';
          const nextCipherSnap =
            body.cipherSnapshot !== undefined
              ? body.cipherSnapshot === null
                ? null
                : JSON.stringify(body.cipherSnapshot)
              : existingState?.cipher_snapshot ?? null;
          const nextBasementOv =
            body.basementOverrides !== undefined
              ? body.basementOverrides === null
                ? null
                : JSON.stringify(body.basementOverrides)
              : existingState?.basement_overrides ?? null;
          const nextAuditJson =
            body.auditLog !== undefined
              ? JSON.stringify(Array.isArray(body.auditLog) ? body.auditLog.slice(0, 50) : [])
              : existingMeta?.audit_log || '[]';
          const nextMasterAppsJson =
            Array.isArray(body.masterApps)
              ? JSON.stringify(Array.from(new Set(body.masterApps.filter((a) => typeof a === 'string' && a.trim()))))
              : existingState?.master_apps || existingMeta?.master_apps || '[]';
          const nextIsMaster =
            Array.isArray(body.masterApps)
              ? body.masterApps.length > 0
                ? 1
                : 0
              : typeof body.isMaster === 'boolean'
              ? body.isMaster
                ? 1
                : 0
              : existingState?.is_master ?? existingMeta?.is_master ?? 0;
          const nextRevision = (existingState?.admin_revision ?? 0) + 1;

          stmts.push(
            env.DB.prepare(
              \`UPDATE admin_licenses SET
                owner_name = ?, telegram = ?, phone = ?, notes = ?,
                active = ?, archived = ?, enabled_calculations = ?, allowed_modules = ?,
                master_apps = ?, is_master = ?,
                auto_approve_change_requests = ?, audit_log = ?, updated_at = ?
              WHERE key_hash = ?\`
            ).bind(
              metaOwner,
              metaTelegram,
              metaPhone,
              metaNotes,
              nextActive,
              nextArchived,
              nextCalcsJson,
              nextModsJson,
              nextMasterAppsJson,
              nextIsMaster,
              nextAutoApprove,
              nextAuditJson,
              now,
              keyHash
            ),
            env.DB.prepare(
              \`UPDATE licenses SET
                active = ?, locked = ?, locked_at = ?, raw_cipher_preview = ?,
                cipher_snapshot = ?, basement_overrides = ?,
                enabled_calculations = ?, allowed_modules = ?,
                master_apps = ?, is_master = ?,
                auto_approve_change_requests = ?, admin_revision = ?, updated_at = ?
              WHERE key_hash = ?\`
            ).bind(
              nextActive,
              nextLocked,
              nextLockedAt,
              nextPreview,
              nextCipherSnap,
              nextBasementOv,
              nextCalcsJson,
              nextModsJson,
              nextMasterAppsJson,
              nextIsMaster,
              nextAutoApprove,
              nextRevision,
              now,
              keyHash
            )
          );

          await env.DB.batch(stmts);
          return jsonResponse(request, env, { ok: true, adminRevision: nextRevision }, 200, false);
        }

        // POST /api/admin/licenses/bulk-active | bulk-archive | bulk-delete
        if (path === '/api/admin/licenses/bulk-active' && request.method === 'POST') {
          const { keyHashes = [], active = true } = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          const flag = active ? 1 : 0;
          const stmts = [];
          for (const h of keyHashes) {
            stmts.push(
              env.DB.prepare('UPDATE admin_licenses SET active = ?, updated_at = ? WHERE key_hash = ?').bind(flag, now, h),
              env.DB.prepare('UPDATE licenses SET active = ?, admin_revision = admin_revision + 1, updated_at = ? WHERE key_hash = ?').bind(flag, now, h)
            );
          }
          if (stmts.length > 0) await env.DB.batch(stmts);
          return jsonResponse(request, env, { ok: true }, 200, false);
        }

        if (path === '/api/admin/licenses/bulk-archive' && request.method === 'POST') {
          const { keyHashes = [], archived = true } = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          const flag = archived ? 1 : 0;
          const stmts = keyHashes.map((h) =>
            env.DB.prepare('UPDATE admin_licenses SET archived = ?, updated_at = ? WHERE key_hash = ?').bind(flag, now, h)
          );
          if (stmts.length > 0) await env.DB.batch(stmts);
          return jsonResponse(request, env, { ok: true }, 200, false);
        }

        if (path === '/api/admin/licenses/bulk-delete' && request.method === 'POST') {
          const { keyHashes = [] } = await request.json().catch(() => ({}));
          const stmts = [];
          for (const h of keyHashes) {
            stmts.push(
              env.DB.prepare('DELETE FROM admin_licenses WHERE key_hash = ?').bind(h),
              env.DB.prepare('DELETE FROM licenses WHERE key_hash = ?').bind(h)
            );
          }
          if (stmts.length > 0) await env.DB.batch(stmts);
          return jsonResponse(request, env, { ok: true }, 200, false);
        }

        // POST /api/admin/masters
        if (path === '/api/admin/masters' && request.method === 'POST') {
          const { updates = [] } = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          const stmts = [];
          for (const u of updates) {
            if (!u || !u.keyHash || !Array.isArray(u.masterApps)) continue;
            const isMaster = u.masterApps.length > 0 ? 1 : 0;
            const jsonApps = JSON.stringify(u.masterApps);
            stmts.push(
              env.DB.prepare('UPDATE admin_licenses SET master_apps = ?, is_master = ?, updated_at = ? WHERE key_hash = ?').bind(
                jsonApps,
                isMaster,
                now,
                u.keyHash
              ),
              env.DB.prepare(
                'UPDATE licenses SET master_apps = ?, is_master = ?, admin_revision = admin_revision + 1, updated_at = ? WHERE key_hash = ?'
              ).bind(jsonApps, isMaster, now, u.keyHash)
            );
          }
          if (stmts.length > 0) await env.DB.batch(stmts);
          return jsonResponse(request, env, { ok: true }, 200, false);
        }

        // GET /api/admin/change-requests
        if (path === '/api/admin/change-requests' && request.method === 'GET') {
          const rows = await env.DB.prepare('SELECT * FROM change_requests ORDER BY created_at DESC LIMIT 500').all();
          return jsonResponse(
            request,
            env,
            { requests: (rows.results || []).map((r) => mapChangeRequestRow(r, true)) },
            200,
            false
          );
        }

        // PATCH / DELETE /api/admin/change-requests/:id
        const reqMatch = path.match(/^\\/api\\/admin\\/change-requests\\/([a-zA-Z0-9_-]{2,128})$/);
        if (reqMatch && request.method === 'PATCH') {
          const id = reqMatch[1];
          const body = await request.json().catch(() => ({}));
          const status = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : 'pending';
          const adminNote = String(body.adminNote || '').trim().slice(0, 500);
          const reviewedBy = String(body.reviewedBy || 'admin').slice(0, 120);
          const autoApproved = body.autoApproved ? 1 : 0;
          const now = new Date().toISOString();
          await env.DB.prepare(
            \`UPDATE change_requests SET
              status = ?, admin_note = ?, reviewed_at = ?, reviewed_by = ?, auto_approved = ?, updated_at = ?
            WHERE id = ?\`
          )
            .bind(status, adminNote, now, reviewedBy, autoApproved, now, id)
            .run();
          return jsonResponse(request, env, { ok: true }, 200, false);
        }
        if (reqMatch && request.method === 'DELETE') {
          const id = reqMatch[1];
          await env.DB.prepare('DELETE FROM change_requests WHERE id = ?').bind(id).run();
          return jsonResponse(request, env, { ok: true }, 200, false);
        }

        // PUT /api/admin/settings/:key
        const setMatch = path.match(/^\\/api\\/admin\\/settings\\/(creator_contact|github_apps)$/);
        if (setMatch && request.method === 'PUT') {
          const key = setMatch[1];
          const body = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          await env.DB.prepare(
            'INSERT OR REPLACE INTO app_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)'
          )
            .bind(key, JSON.stringify(body), now)
            .run();
          return jsonResponse(request, env, { ok: true }, 200, false);
        }
      }

      return jsonResponse(request, env, { error: \`Маршрут не найден: \${path}\` }, 404, !isAdminRoute);
    } catch (err) {
      return jsonResponse(
        request,
        env,
        { error: err && err.message ? err.message : 'Внутренняя ошибка Cloudflare Worker' },
        500,
        !isAdminRoute
      );
    }
  },
};
`;
}
