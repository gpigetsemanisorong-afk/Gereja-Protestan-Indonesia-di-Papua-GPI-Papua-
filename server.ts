import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const PORTAL_FILE = path.resolve(DATA_DIR, 'portal-data.json');
const AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

// Signing secret from environment or ephemeral 256-bit runtime secret
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const ALLOWED_UPLOAD_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

type AdminRole = 'superuser' | 'admin1' | 'admin2';

interface TokenPayload {
  username: string;
  role: AdminRole;
  exp: number;
}

interface StoredAuthRecord {
  passcodeHash: string;
  claimedAt: string;
}

interface AuthedRequest extends Request {
  adminUser?: TokenPayload;
}

function ensureStorageDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function atomicWriteFileSync(targetPath: string, content: string | Buffer): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, targetPath);
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function readAuthRecord(): StoredAuthRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (typeof parsed.passcodeHash === 'string' && parsed.passcodeHash.includes(':')) {
      return {
        passcodeHash: parsed.passcodeHash,
        claimedAt: typeof parsed.claimedAt === 'string' ? parsed.claimedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function createSessionToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!constantTimeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (
      typeof parsed.username === 'string' &&
      (parsed.role === 'superuser' || parsed.role === 'admin1' || parsed.role === 'admin2') &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return parsed as TokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Autentikasi server diperlukan (Bearer token).' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: 'Sesi server tidak valid atau telah berakhir.' });
    return;
  }
  req.adminUser = payload;
  next();
}

function readPortalFile(): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(PORTAL_FILE)) return null;
    const raw = fs.readFileSync(PORTAL_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizePortalForPublicRead(portal: Record<string, unknown>): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...portal };
  if (Array.isArray(clone.adminAccounts)) {
    clone.adminAccounts = clone.adminAccounts.map((acc) => {
      if (acc && typeof acc === 'object') {
        const record = { ...(acc as Record<string, unknown>) };
        delete record.password;
        return record;
      }
      return acc;
    });
  }
  return clone;
}

function mergePortalSafely(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | null
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...incoming };
  // Never store plaintext passwords in portal-data.json from client updates
  if (Array.isArray(next.adminAccounts)) {
    next.adminAccounts = next.adminAccounts.map((acc) => {
      if (acc && typeof acc === 'object') {
        const record = { ...(acc as Record<string, unknown>) };
        delete record.password;
        return record;
      }
      return acc;
    });
  } else if (existing && Array.isArray(existing.adminAccounts)) {
    next.adminAccounts = existing.adminAccounts;
  }
  return next;
}

function parseRole(username: string): AdminRole {
  const normalized = username.trim().toLowerCase();
  if (normalized === 'admin1') return 'admin1';
  if (normalized === 'admin2') return 'admin2';
  return 'superuser';
}

async function startServer() {
  ensureStorageDirs();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'casaos-local',
      storageInitialized: fs.existsSync(PORTAL_FILE),
    });
  });

  app.get('/api/auth/status', (_req, res) => {
    const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
    const record = readAuthRecord();
    res.json({
      ok: true,
      envConfigured: envPasscode.length > 0,
      claimed: Boolean(record),
      ready: envPasscode.length > 0 || Boolean(record),
    });
  });

  app.post('/api/auth/claim', (req, res) => {
    const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      res.status(409).json({
        ok: false,
        error: 'Sandi server sudah dikonfigurasi melalui environment variable ADMIN_PASSCODE.',
      });
      return;
    }
    if (readAuthRecord()) {
      res.status(409).json({
        ok: false,
        error: 'Sandi server CasaOS sudah pernah diaktivasi sebelumnya.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Sandi aktivasi server minimal 6 karakter dan maksimal 128 karakter.',
      });
      return;
    }

    const record: StoredAuthRecord = {
      passcodeHash: hashPasscode(passcode),
      claimedAt: new Date().toISOString(),
    };
    atomicWriteFileSync(AUTH_FILE, JSON.stringify(record, null, 2));

    const token = createSessionToken({ username: 'superuser', role: 'superuser' });
    res.json({
      ok: true,
      token,
      username: 'superuser',
      role: 'superuser',
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : 'superuser';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!password) {
      res.status(400).json({ ok: false, error: 'Kata sandi wajib diisi.' });
      return;
    }

    const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
    const record = readAuthRecord();

    let authenticated = false;
    if (envPasscode.length > 0) {
      authenticated = constantTimeStringEqual(password, envPasscode);
    } else if (record) {
      authenticated = verifyPasscodeHash(password, record.passcodeHash);
    } else {
      res.status(403).json({
        ok: false,
        error: 'Penyimpanan server CasaOS belum diaktivasi. Silakan buat sandi aktivasi terlebih dahulu.',
      });
      return;
    }

    if (!authenticated) {
      res.status(401).json({ ok: false, error: 'Sandi server tidak sesuai.' });
      return;
    }

    const role = parseRole(usernameRaw);
    const username = role;
    const token = createSessionToken({ username, role });
    res.json({ ok: true, token, username, role });
  });

  app.get('/api/portal', (_req, res) => {
    const existing = readPortalFile();
    if (!existing) {
      res.json({ exists: false, data: null });
      return;
    }
    res.json({
      exists: true,
      data: sanitizePortalForPublicRead(existing),
    });
  });

  app.put('/api/portal', requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ ok: false, error: 'Format payload data portal tidak valid.' });
      return;
    }
    const existing = readPortalFile();
    const merged = mergePortalSafely(body as Record<string, unknown>, existing);
    atomicWriteFileSync(PORTAL_FILE, JSON.stringify(merged, null, 2));
    res.json({
      ok: true,
      savedAt: new Date().toISOString(),
    });
  });

  app.post('/api/prayers', (req, res) => {
    const requesterName =
      typeof req.body?.requesterName === 'string'
        ? req.body.requesterName.trim().slice(0, 100)
        : 'Warga Jemaat';
    const isAnonymous = Boolean(req.body?.isAnonymous);
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
    const category =
      typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 60) : 'Lainnya';
    const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim().slice(0, 80) : 'Umum';
    const prayerText =
      typeof req.body?.prayerText === 'string' ? req.body.prayerText.trim().slice(0, 1500) : '';

    if (prayerText.length < 5) {
      res.status(400).json({ ok: false, error: 'Isi permohonan doa minimal 5 karakter.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const entry = {
      id:
        typeof req.body?.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(req.body.id)
          ? req.body.id
          : `doa-casaos-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      requesterName: isAnonymous ? 'Anonim' : requesterName || 'Warga Jemaat',
      isAnonymous,
      phone,
      category,
      unit,
      prayerText,
      status: 'Menunggu',
      adminNote: '',
      handledBy: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'local',
    };

    const existing = readPortalFile() || {};
    const prevList = Array.isArray(existing.prayerRequests) ? existing.prayerRequests : [];
    const deduped = [
      entry,
      ...prevList.filter((item) => {
        if (!item || typeof item !== 'object') return false;
        return (item as { id?: unknown }).id !== entry.id;
      }),
    ];
    atomicWriteFileSync(
      PORTAL_FILE,
      JSON.stringify({ ...existing, prayerRequests: deduped }, null, 2)
    );

    res.status(201).json({ ok: true, prayer: entry });
  });

  app.post('/api/service-requests', (req, res) => {
    const allowedTypes = new Set(['Lapor Sakit', 'Baptis/Sidi/Nikah', 'Kunjungan Pastoral']);
    const type = typeof req.body?.type === 'string' ? req.body.type.trim() : '';
    const requesterName =
      typeof req.body?.requesterName === 'string' ? req.body.requesterName.trim().slice(0, 100) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '-';
    const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim().slice(0, 80) : 'Umum';
    const detail =
      typeof req.body?.detail === 'string' ? req.body.detail.trim().slice(0, 1500) : '';

    if (!allowedTypes.has(type) || !requesterName || detail.length < 5) {
      res.status(400).json({ ok: false, error: 'Data pengajuan layanan tidak lengkap atau tidak valid.' });
      return;
    }

    const entry = {
      id: `req-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      type,
      requesterName,
      phone: phone || '-',
      unit,
      detail,
      createdAt: new Date().toISOString(),
    };

    const existing = readPortalFile() || {};
    const prevList = Array.isArray(existing.serviceRequests) ? existing.serviceRequests : [];
    atomicWriteFileSync(
      PORTAL_FILE,
      JSON.stringify({ ...existing, serviceRequests: [entry, ...prevList] }, null, 2)
    );

    res.status(201).json({ ok: true, request: entry });
  });

  app.post('/api/upload', requireAdmin, (req: AuthedRequest, res: Response) => {
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const base64Raw = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

    const ext = ALLOWED_UPLOAD_MIME[mimeType];
    if (!ext) {
      res.status(400).json({
        ok: false,
        error: 'Tipe berkas tidak didukung. Gunakan JPG, PNG, WebP, GIF, atau PDF.',
      });
      return;
    }

    const cleanedBase64 = base64Raw.includes(',') ? base64Raw.split(',')[1] || '' : base64Raw;
    if (!cleanedBase64) {
      res.status(400).json({ ok: false, error: 'Data berkas kosong.' });
      return;
    }

    const fileBuf = Buffer.from(cleanedBase64, 'base64');
    if (fileBuf.length === 0 || fileBuf.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({
        ok: false,
        error: 'Ukuran berkas melebihi batas maksimal 8 MB.',
      });
      return;
    }

    const safeName = `media-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ ok: false, error: 'Nama berkas tidak valid.' });
      return;
    }

    atomicWriteFileSync(targetPath, fileBuf);
    res.status(201).json({
      ok: true,
      fileName: safeName,
      size: fileBuf.length,
      url: `/uploads/${safeName}`,
    });
  });

  app.get('/api/uploads', requireAdmin, (_req: AuthedRequest, res: Response) => {
    ensureStorageDirs();
    const files = fs
      .readdirSync(UPLOADS_DIR, { withFileTypes: true })
      .filter((d) => d.isFile() && /^[a-zA-Z0-9._-]+$/.test(d.name))
      .map((d) => {
        const fullPath = path.resolve(UPLOADS_DIR, d.name);
        const stat = fs.statSync(fullPath);
        return {
          fileName: d.name,
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
          url: `/uploads/${d.name}`,
        };
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    res.json({ ok: true, files });
  });

  app.get('/uploads/:filename', (req, res) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).send('Invalid filename');
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, rawName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).send('Forbidden');
      return;
    }
    if (!fs.existsSync(targetPath)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(targetPath);
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', async () => {
  await self.registration.unregister();
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
});`
      );
    });
    app.use((req, res, next) => {
      if (req.path === '/' || req.path.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR, { maxAge: '1d' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[GPI Getsemani] Server berjalan di http://0.0.0.0:${PORT} (Penyimpanan lokal: ${DATA_DIR})`
    );
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
