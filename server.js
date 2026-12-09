'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { Pool } = require('pg');
const { normalizeEmail, validateRegistration, sanitizeProgress } = require('./auth-core');

const scrypt = promisify(crypto.scrypt);
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BODY_LIMIT = 16 * 1024;
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
}) : null;
let dbReady = false;
const rateBuckets = new Map();

const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/assets/style.css', ['assets/style.css', 'text/css; charset=utf-8']],
  ['/assets/app.js', ['assets/app.js', 'text/javascript; charset=utf-8']],
  ['/assets/auth.js', ['assets/auth.js', 'text/javascript; charset=utf-8']],
  ['/data/questions.js', ['data/questions.js', 'text/javascript; charset=utf-8']]
]);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '').toLowerCase();
    if (!type.startsWith('application/json')) return reject(Object.assign(new Error('Ожидается JSON.'), { status: 415 }));
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > BODY_LIMIT) {
        reject(Object.assign(new Error('Слишком большой запрос.'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch (_) { reject(Object.assign(new Error('Некорректный JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function getCookie(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return '';
}

function setSessionCookie(res, token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'forge_session=' + encodeURIComponent(token) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + maxAge + secure);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'forge_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secure);
}

function rateLimited(req, key, limit, windowMs) {
  const ip = req.socket.remoteAddress || 'unknown';
  const bucketKey = ip + ':' + key;
  const now = Date.now();
  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || now - bucket.start > windowMs) bucket = { start: now, count: 0 };
  bucket.count += 1;
  rateBuckets.set(bucketKey, bucket);
  if (rateBuckets.size > 5000) {
    for (const [k, value] of rateBuckets) if (now - value.start > windowMs) rateBuckets.delete(k);
  }
  return bucket.count > limit;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return salt.toString('base64url') + '.' + Buffer.from(derived).toString('base64url');
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('.');
  if (parts.length !== 2) return false;
  try {
    const salt = Buffer.from(parts[0], 'base64url');
    const expected = Buffer.from(parts[1], 'base64url');
    const actual = Buffer.from(await scrypt(password, salt, expected.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (_) { return false; }
}

async function createSession(user, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await pool.query('INSERT INTO forge_sessions(token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [tokenHash, user.id, expiresAt]);
  setSessionCookie(res, token, Math.floor(SESSION_TTL_MS / 1000));
}

async function findSessionUser(req) {
  if (!dbReady) return null;
  const token = getCookie(req, 'forge_session');
  if (!token || token.length > 128) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const result = await pool.query(
    'SELECT u.id, u.display_name AS "displayName", u.email FROM forge_sessions s JOIN forge_users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > NOW()',
    [tokenHash]
  );
  return result.rows[0] || null;
}

function requireDatabase(res) {
  if (!pool || !dbReady) {
    sendJson(res, 503, { error: 'auth_unavailable', message: 'База учётных записей пока не подключена.' });
    return false;
  }
  return true;
}

async function handleApi(req, res, pathname) {
  res.setHeader('Cache-Control', 'no-store');
  if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    return sendJson(res, 200, { status: 'ok', authEnabled: Boolean(pool), databaseReady: dbReady });
  }

  if (pathname === '/api/me' && req.method === 'GET') {
    if (!pool) return sendJson(res, 200, { authEnabled: false, databaseReady: false, user: null });
    if (!dbReady) return sendJson(res, 200, { authEnabled: true, databaseReady: false, user: null });
    const user = await findSessionUser(req);
    return sendJson(res, 200, { authEnabled: true, databaseReady: true, user });
  }

  if (pathname === '/api/register' && req.method === 'POST') {
    if (!requireDatabase(res)) return;
    const body = await readJson(req);
    const validation = validateRegistration(body);
    if (!validation.valid) return sendJson(res, 400, { error: 'validation_failed', errors: validation.errors });
    if (rateLimited(req, 'register', 8, 15 * 60 * 1000)) return sendJson(res, 429, { error: 'rate_limited' });
    const user = { id: crypto.randomUUID(), displayName: validation.values.displayName, email: validation.values.email };
    const passwordHash = await hashPassword(validation.values.password);
    try {
      await pool.query(
        'INSERT INTO forge_users(id, display_name, email, password_hash) VALUES ($1, $2, $3, $4)',
        [user.id, user.displayName, user.email, passwordHash]
      );
    } catch (error) {
      if (error && error.code === '23505') return sendJson(res, 409, { error: 'email_exists' });
      throw error;
    }
    await createSession(user, res);
    return sendJson(res, 201, { user });
  }

  if (pathname === '/api/login' && req.method === 'POST') {
    if (!requireDatabase(res)) return;
    const body = await readJson(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email) || !password || password.length > 128) {
      return sendJson(res, 400, { error: 'validation_failed', message: 'Проверь адрес почты и пароль.' });
    }
    if (rateLimited(req, 'login:' + email, 8, 15 * 60 * 1000)) return sendJson(res, 429, { error: 'rate_limited' });
    const result = await pool.query('SELECT id, display_name AS "displayName", email, password_hash FROM forge_users WHERE email = $1', [email]);
    const row = result.rows[0];
    if (!row || !(await verifyPassword(password, row.password_hash))) return sendJson(res, 401, { error: 'invalid_credentials' });
    const user = { id: row.id, displayName: row.displayName, email: row.email };
    await createSession(user, res);
    return sendJson(res, 200, { user });
  }

  if (pathname === '/api/logout' && req.method === 'POST') {
    if (pool && dbReady) {
      const token = getCookie(req, 'forge_session');
      if (token && token.length <= 128) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        await pool.query('DELETE FROM forge_sessions WHERE token_hash = $1', [tokenHash]);
      }
    }
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/progress' && req.method === 'GET') {
    if (!requireDatabase(res)) return;
    const user = await findSessionUser(req);
    if (!user) return sendJson(res, 401, { error: 'unauthorized' });
    const result = await pool.query('SELECT payload FROM forge_progress WHERE user_id = $1', [user.id]);
    return sendJson(res, 200, { progress: result.rows[0] ? result.rows[0].payload : null });
  }

  if (pathname === '/api/progress' && req.method === 'PUT') {
    if (!requireDatabase(res)) return;
    const user = await findSessionUser(req);
    if (!user) return sendJson(res, 401, { error: 'unauthorized' });
    const body = await readJson(req);
    const progress = sanitizeProgress(body);
    await pool.query(
      'INSERT INTO forge_progress(user_id, payload, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (user_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()',
      [user.id, JSON.stringify(progress)]
    );
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not_found' });
  return sendJson(res, 405, { error: 'method_not_allowed' });
}

async function initializeDatabase() {
  await pool.query('SELECT 1');
  await pool.query('CREATE TABLE IF NOT EXISTS forge_users (id TEXT PRIMARY KEY, display_name VARCHAR(40) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
  await pool.query('CREATE TABLE IF NOT EXISTS forge_sessions (token_hash CHAR(64) PRIMARY KEY, user_id TEXT NOT NULL REFERENCES forge_users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
  await pool.query('CREATE INDEX IF NOT EXISTS forge_sessions_user_idx ON forge_sessions(user_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS forge_sessions_expiry_idx ON forge_sessions(expires_at)');
  await pool.query('CREATE TABLE IF NOT EXISTS forge_progress (user_id TEXT PRIMARY KEY REFERENCES forge_users(id) ON DELETE CASCADE, payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
  dbReady = true;
  console.log('Forge Board PostgreSQL connection ready.');
}

if (pool) {
  initializeDatabase().catch(error => {
    dbReady = false;
    console.error('Forge Board database initialization failed:', error.message);
  });
  const cleanup = setInterval(() => {
    if (dbReady) pool.query('DELETE FROM forge_sessions WHERE expires_at < NOW()').catch(error => console.error('Session cleanup failed:', error.message));
  }, 6 * 60 * 60 * 1000);
  if (cleanup.unref) cleanup.unref();
} else {
  console.warn('DATABASE_URL is not configured. The portal will start, but account registration/login is disabled.');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch (_) { res.writeHead(400); return res.end('Bad request'); }

  if (pathname.startsWith('/api/')) {
    try { return await handleApi(req, res, pathname); }
    catch (error) {
      console.error('API error:', error.message);
      if (!res.headersSent) return sendJson(res, error.status || 500, { error: 'request_failed', message: error.status ? error.message : 'Внутренняя ошибка сервера.' });
      return res.end();
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  if (pathname === '/data/questions.js' || pathname === '/assets/app.js') {
    if (!pool || !dbReady) return sendJson(res, 503, { error: 'auth_unavailable' });
    try {
      const user = await findSessionUser(req);
      if (!user) return sendJson(res, 401, { error: 'unauthorized' });
    } catch (error) {
      console.error('Protected asset authorization failed:', error.message);
      return sendJson(res, 503, { error: 'auth_unavailable' });
    }
  }
  const route = routes.get(pathname);
  if (!route) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  try {
    const bytes = await fs.readFile(path.join(__dirname, route[0]));
    res.writeHead(200, {
      'Content-Type': route[1],
      'Content-Length': bytes.length,
      'Cache-Control': 'no-cache'
    });
    return res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    console.error('Static file error:', error.message);
    res.writeHead(500);
    return res.end('Server error');
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log('Forge Board listening on port ' + port));
