import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  canAccessArea,
  createAuthManager,
  extractTokenFromRequest,
  type ProtectedArea,
  type TokenPayload,
} from './server/authService.ts';
import { createMediaManager } from './server/mediaService.ts';
import {
  runAssistantRequest,
  validateAssistantRequest,
} from './server/assistantService.ts';
import {
  atomicWriteFileSync,
  AUDIO_MIME_BY_EXT,
  buildSafeStoredFileName,
  GALLERY_MEDIA_MIME_BY_EXT,
  isRealPathInsideBase,
  MAX_AUDIO_BYTES,
  MAX_GALLERY_MEDIA_BYTES,
  readJsonFileSafe,
  resolveInsideBase,
} from './server/storageUtils.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const PORTAL_FILE = path.resolve(DATA_DIR, 'portal-data.json');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

// Signing secret from environment or ephemeral 256-bit runtime secret
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const CLEANUP_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours

const ALLOWED_UPLOAD_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

interface AuthedRequest extends Request {
  adminUser?: TokenPayload;
}

function ensureStorageDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function readPortalFile(): Record<string, unknown> | null {
  const parsed = readJsonFileSafe<unknown>(PORTAL_FILE, null);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return parsed as Record<string, unknown>;
  }
  return null;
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

function safeDecodeHeader(value: unknown): string {
  const raw = typeof value === 'string' ? value : Array.isArray(value) ? String(value[0] || '') : '';
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Streams a raw binary request body directly to disk while enforcing a strict byte limit.
 * Cleans up partial temp files on abort, error, or oversized payload.
 */
function streamBodyToFile(
  req: Request,
  targetPath: string,
  maxBytes: number
): Promise<{ sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const dir = path.dirname(targetPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(2).toString('hex')}.part`;
    const ws = fs.createWriteStream(tmpPath);

    let received = 0;
    let settled = false;

    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    };

    const fail = (err: Error & { status?: number }) => {
      if (settled) return;
      settled = true;
      ws.destroy();
      cleanupTmp();
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      received += chunk.length;
      if (received > maxBytes) {
        const err = new Error(
          `Ukuran berkas melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`
        ) as Error & { status?: number };
        err.status = 413;
        fail(err);
        req.resume();
        return;
      }
      if (!ws.write(chunk)) {
        req.pause();
        ws.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (settled) return;
      if (received === 0) {
        const err = new Error('Berkas kosong atau gagal diterima server.') as Error & {
          status?: number;
        };
        err.status = 400;
        fail(err);
        return;
      }
      ws.end(() => {
        if (settled) return;
        try {
          fs.renameSync(tmpPath, targetPath);
          settled = true;
          resolve({ sizeBytes: received });
        } catch (renameErr) {
          fail(renameErr as Error);
        }
      });
    });

    req.on('aborted', () => {
      const err = new Error('Unggahan dibatalkan sebelum selesai.') as Error & { status?: number };
      err.status = 499;
      fail(err);
    });

    req.on('error', (err) => fail(err as Error));
    ws.on('error', (err) => fail(err as Error));
  });
}

function sendSafeMediaFile(req: Request, res: Response, filePath: string, mimeType: string): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ ok: false, error: 'Berkas media tidak ditemukan.' });
    return;
  }
  const stat = fs.statSync(filePath);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', mimeType);

  const rangeHeader = req.headers.range;
  if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    const startStr = match[1];
    const endStr = match[2];
    let start = startStr ? Number.parseInt(startStr, 10) : 0;
    let end = endStr ? Number.parseInt(endStr, 10) : stat.size - 1;
    if (!startStr && endStr) {
      const suffixLength = Number.parseInt(endStr, 10);
      start = Math.max(0, stat.size - suffixLength);
      end = stat.size - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= stat.size || end < start) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    end = Math.min(end, stat.size - 1);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(filePath).pipe(res);
}

async function startServer() {
  ensureStorageDirs();

  const auth = createAuthManager({
    dataDir: DATA_DIR,
    sessionSecret: SESSION_SECRET,
    tokenTtlMs: TOKEN_TTL_MS,
  });

  const media = createMediaManager(DATA_DIR);
  media.ensureMediaDirs();

  // Run automatic 180-day cleanup on startup (ONLY scans `semua foto`, never `upload`)
  try {
    const startupCleanup = media.runGalleryRetentionCleanup({ trigger: 'auto' });
    if (startupCleanup.deletedCount > 0) {
      console.log(
        `[GPI Getsemani] Pembersihan otomatis awal: ${startupCleanup.deletedCount} berkas sementara (>180 hari) dihapus.`
      );
    }
  } catch (err) {
    console.warn('[GPI Getsemani] Peringatan pembersihan awal galeri:', err);
  }

  const cleanupTimer = setInterval(() => {
    try {
      media.runGalleryRetentionCleanup({ trigger: 'auto' });
    } catch (err) {
      console.warn('[GPI Getsemani] Gagal menjalankan pembersihan berkala galeri:', err);
    }
  }, CLEANUP_INTERVAL_MS);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  function requireAuthArea(area: ProtectedArea) {
    return (req: AuthedRequest, res: Response, next: NextFunction): void => {
      const token = extractTokenFromRequest(req);
      if (!token) {
        res.status(401).json({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Sesi admin tidak ditemukan. Silakan login ulang.',
        });
        return;
      }
      const payload = auth.verifyToken(token);
      if (!payload) {
        res.status(401).json({
          ok: false,
          code: 'SESSION_EXPIRED',
          error: 'Sesi admin tidak valid atau telah berakhir. Silakan login ulang.',
        });
        return;
      }
      if (!canAccessArea(payload.role, area)) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN',
          error: 'Akun Anda tidak memiliki hak akses ke fitur ini.',
        });
        return;
      }
      req.adminUser = payload;
      next();
    };
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  // Prevent browser/proxy caching for admin API routes
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'casaos-local',
      storageInitialized: fs.existsSync(PORTAL_FILE),
      authReady: auth.getStatus().ready,
    });
  });

  // ================= ASISTEN JEMAAT AI (READ-ONLY) =================
  const assistantRateLimits = new Map<string, { count: number; resetAt: number }>();
  const ASSISTANT_WINDOW_MS = 60_000;
  const ASSISTANT_MAX_PER_WINDOW = 20;

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const entry = assistantRateLimits.get(clientIp);
    if (!entry || now >= entry.resetAt) {
      assistantRateLimits.set(clientIp, { count: 1, resetAt: now + ASSISTANT_WINDOW_MS });
      if (assistantRateLimits.size > 500) {
        for (const [k, v] of assistantRateLimits) {
          if (now >= v.resetAt) assistantRateLimits.delete(k);
        }
      }
    } else if (entry.count >= ASSISTANT_MAX_PER_WINDOW) {
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak pertanyaan dalam 1 menit. Silakan tunggu sebentar lalu coba lagi.',
      });
      return;
    } else {
      entry.count += 1;
    }

    const validated = validateAssistantRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const result = await runAssistantRequest(validated.data);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json(result);
  });

  // ================= AUTHENTICATION & ADMIN USERS =================

  const handleAuthStatus = (_req: Request, res: Response) => {
    const status = auth.getStatus();
    res.json({
      ok: true,
      ...status,
    });
  };
  app.get('/api/admin/auth/status', handleAuthStatus);
  app.get('/api/auth/status', handleAuthStatus);

  const handleAuthClaim = (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const multimediaPasscode =
      typeof req.body?.multimediaPasscode === 'string' ? req.body.multimediaPasscode : undefined;
    const result = auth.claimInitialPasscode(passcode, multimediaPasscode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      username: result.user.username,
      role: result.user.role,
      user: result.user,
    });
  };
  app.post('/api/admin/auth/claim', handleAuthClaim);
  app.post('/api/auth/claim', handleAuthClaim);

  const handleAuthLogin = (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = auth.authenticate(username, password);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      username: result.user.username,
      role: result.user.role,
      user: result.user,
    });
  };
  app.post('/api/admin/auth', handleAuthLogin);
  app.post('/api/auth/login', handleAuthLogin);

  app.get('/api/admin/auth', (req: Request, res: Response) => {
    const token = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Token sesi belum tersedia. Silakan login ulang.',
      });
      return;
    }
    const payload = auth.verifyToken(token);
    if (!payload) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_EXPIRED',
        error: 'Sesi admin telah berakhir atau tidak valid. Silakan login ulang.',
      });
      return;
    }
    res.json({
      ok: true,
      user: {
        username: payload.username,
        role: payload.role,
        displayName: payload.displayName,
        title: payload.title,
      },
      exp: payload.exp,
    });
  });

  app.post('/api/admin/auth/logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/admin/users', requireAuthArea('users'), (_req: AuthedRequest, res: Response) => {
    res.json({
      ok: true,
      users: auth.listPublicUsers(),
    });
  });

  app.post(
    '/api/admin/users/reset-password',
    requireAuthArea('users'),
    (req: AuthedRequest, res: Response) => {
      const username = typeof req.body?.username === 'string' ? req.body.username : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const result = auth.resetUserPassword(username, newPassword);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({
        ok: true,
        user: result.user,
        message: `Kata sandi akun "${result.user.username}" berhasil diperbarui di server CasaOS.`,
      });
    }
  );

  // ================= PORTAL DATA & LEGACY UPLOADS =================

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

  app.put('/api/portal', requireAuthArea('portal'), (req: AuthedRequest, res: Response) => {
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
      res
        .status(400)
        .json({ ok: false, error: 'Data pengajuan layanan tidak lengkap atau tidak valid.' });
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

  app.post('/api/upload', requireAuthArea('uploads'), (req: AuthedRequest, res: Response) => {
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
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
    const targetPath = resolveInsideBase(UPLOADS_DIR, safeName);
    if (!targetPath) {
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

  app.get('/api/uploads', requireAuthArea('uploads'), (_req: AuthedRequest, res: Response) => {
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
    const targetPath = resolveInsideBase(UPLOADS_DIR, rawName);
    if (!targetPath) {
      res.status(403).send('Forbidden');
      return;
    }
    if (!fs.existsSync(targetPath) || !isRealPathInsideBase(UPLOADS_DIR, targetPath)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(targetPath);
  });

  // ================= KHOTBAH & RENUNGAN (AUDIO CASAOS) =================

  app.get('/api/media/sermons', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, sermons: media.readSermons() });
  });

  app.get('/api/media/audio/:filename', (req, res) => {
    const rawFileName = safeDecodeHeader(req.params.filename);
    const resolved = media.resolveAudioFilePath(rawFileName);
    if (!resolved) {
      res.status(400).json({ ok: false, error: 'Nama berkas audio tidak valid.' });
      return;
    }
    const ext = path.extname(rawFileName).toLowerCase();
    const mimeType = AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg';
    sendSafeMediaFile(req, res, resolved, mimeType);
  });

  app.get('/api/admin/sermons', requireAuthArea('sermons'), (_req: AuthedRequest, res: Response) => {
    res.json({ ok: true, sermons: media.readSermons() });
  });

  app.post(
    '/api/admin/audio/upload',
    requireAuthArea('sermons'),
    async (req: AuthedRequest, res: Response) => {
      const originalName = safeDecodeHeader(req.headers['x-file-name']) || 'audio.mp3';
      const safe = buildSafeStoredFileName(originalName, AUDIO_MIME_BY_EXT, 'audio');
      if (!safe) {
        res.status(400).json({
          ok: false,
          error: 'Format audio tidak didukung. Gunakan .mp3, .m4a, .aac, .ogg, atau .wav.',
        });
        req.resume();
        return;
      }

      const targetPath = resolveInsideBase(media.audioDir, safe.fileName);
      if (!targetPath) {
        res.status(400).json({ ok: false, error: 'Lokasi penyimpanan berkas tidak valid.' });
        req.resume();
        return;
      }

      try {
        const { sizeBytes } = await streamBodyToFile(req, targetPath, MAX_AUDIO_BYTES);
        res.status(201).json({
          ok: true,
          fileName: safe.fileName,
          originalName: originalName.slice(0, 180),
          mimeType: safe.mimeType,
          sizeBytes,
          audioUrl: `/api/media/audio/${encodeURIComponent(safe.fileName)}`,
        });
      } catch (err) {
        const typed = err as Error & { status?: number };
        res.status(typed.status || 500).json({
          ok: false,
          error: typed.message || 'Gagal mengunggah berkas audio ke server.',
        });
      }
    }
  );

  app.post('/api/admin/sermons', requireAuthArea('sermons'), (req: AuthedRequest, res: Response) => {
    const result = media.createSermon({
      title: req.body?.title,
      category: req.body?.category,
      preacher: req.body?.preacher,
      scripture: req.body?.scripture,
      date: req.body?.date,
      summary: req.body?.summary,
      keyPoints: req.body?.keyPoints,
      fileName: req.body?.fileName,
      originalName: req.body?.originalName,
      uploadedBy: req.adminUser?.username || 'multimedia',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, sermon: result.sermon });
  });

  app.delete(
    '/api/admin/sermons/:id',
    requireAuthArea('sermons'),
    (req: AuthedRequest, res: Response) => {
      const result = media.deleteSermon(String(req.params.id || ''));
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // ================= GALERI (KURASI FOLDER CASAOS) =================

  app.get('/api/media/gallery', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    // Public gallery strictly exposes `upload/` (permanent) and YouTube videos only.
    const albums = media.listAlbums({ includeTemp: false });
    res.json({ ok: true, albums });
  });

  app.get('/api/media/gallery/:album/:bucket/:filename', (req, res) => {
    const albumFolder = safeDecodeHeader(req.params.album);
    const bucket = safeDecodeHeader(req.params.bucket);
    const fileName = safeDecodeHeader(req.params.filename);

    const resolved = media.resolveGalleryFilePath(albumFolder, bucket, fileName);
    if (!resolved) {
      res.status(400).json({ ok: false, error: 'Parameter berkas galeri tidak valid.' });
      return;
    }

    // Protect `semua foto` (temp) archive behind valid admin/multimedia token
    if (resolved.isTemp) {
      const token = extractTokenFromRequest(req);
      const payload = token ? auth.verifyToken(token) : null;
      if (!payload) {
        res.status(401).json({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Arsip sementara hanya dapat diakses oleh Admin/Tim Multimedia.',
        });
        return;
      }
      if (!canAccessArea(payload.role, 'gallery')) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN',
          error: 'Akses ke arsip sementara ditolak.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
    }

    sendSafeMediaFile(req, res, resolved.filePath, resolved.mimeType);
  });

  app.get('/api/admin/gallery', requireAuthArea('gallery'), (_req: AuthedRequest, res: Response) => {
    res.json({ ok: true, albums: media.listAlbums({ includeTemp: true }) });
  });

  app.post(
    '/api/admin/gallery/albums',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const result = media.createAlbum({
        title: req.body?.title,
        category: req.body?.category,
        date: req.body?.date,
        description: req.body?.description,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.status(201).json({ ok: true, album: result.album });
    }
  );

  app.delete(
    '/api/admin/gallery/albums/:id',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const result = media.deleteAlbum(String(req.params.id || ''));
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/gallery/albums/:id/upload',
    requireAuthArea('gallery'),
    async (req: AuthedRequest, res: Response) => {
      const album = media.findAlbumById(String(req.params.id || ''));
      if (!album) {
        res.status(404).json({ ok: false, error: 'Album kegiatan tidak ditemukan.' });
        req.resume();
        return;
      }
      const dirs = media.ensureAlbumDirs(album.folderName);
      if (!dirs) {
        res.status(400).json({ ok: false, error: 'Folder album tidak valid.' });
        req.resume();
        return;
      }

      const originalName = safeDecodeHeader(req.headers['x-file-name']) || 'foto.jpg';
      const safe = buildSafeStoredFileName(originalName, GALLERY_MEDIA_MIME_BY_EXT, 'media');
      if (!safe) {
        res.status(400).json({
          ok: false,
          error: 'Format media tidak didukung. Gunakan JPG, PNG, WebP, GIF, MP4, WebM, atau MOV.',
        });
        req.resume();
        return;
      }

      const targetPath = resolveInsideBase(dirs.tempDir, safe.fileName);
      if (!targetPath) {
        res.status(400).json({ ok: false, error: 'Lokasi penyimpanan berkas tidak valid.' });
        req.resume();
        return;
      }

      try {
        const { sizeBytes } = await streamBodyToFile(req, targetPath, MAX_GALLERY_MEDIA_BYTES);
        res.status(201).json({
          ok: true,
          fileName: safe.fileName,
          mimeType: safe.mimeType,
          sizeBytes,
          bucket: 'temp',
          url: `/api/media/gallery/${encodeURIComponent(album.folderName)}/temp/${encodeURIComponent(safe.fileName)}`,
        });
      } catch (err) {
        const typed = err as Error & { status?: number };
        res.status(typed.status || 500).json({
          ok: false,
          error: typed.message || 'Gagal mengunggah berkas ke arsip sementara.',
        });
      }
    }
  );

  app.post(
    '/api/admin/gallery/albums/:id/promote',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const fileNames = Array.isArray(req.body?.fileNames)
        ? req.body.fileNames.map((f: unknown) => String(f || ''))
        : [];
      if (fileNames.length === 0) {
        res.status(400).json({ ok: false, error: 'Pilih minimal satu berkas untuk dipindahkan.' });
        return;
      }
      const result = media.moveFilesBetweenBuckets(String(req.params.id || ''), fileNames, 'promote');
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, moved: result.moved, skipped: result.skipped });
    }
  );

  app.post(
    '/api/admin/gallery/albums/:id/demote',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const fileNames = Array.isArray(req.body?.fileNames)
        ? req.body.fileNames.map((f: unknown) => String(f || ''))
        : [];
      if (fileNames.length === 0) {
        res.status(400).json({ ok: false, error: 'Pilih minimal satu berkas untuk diturunkan.' });
        return;
      }
      const result = media.moveFilesBetweenBuckets(String(req.params.id || ''), fileNames, 'demote');
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, moved: result.moved, skipped: result.skipped });
    }
  );

  app.post(
    '/api/admin/gallery/albums/:id/delete-files',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const bucket = req.body?.bucket === 'published' ? 'published' : 'temp';
      const fileNames = Array.isArray(req.body?.fileNames)
        ? req.body.fileNames.map((f: unknown) => String(f || ''))
        : [];
      if (fileNames.length === 0) {
        res.status(400).json({ ok: false, error: 'Pilih minimal satu berkas untuk dihapus.' });
        return;
      }
      const result = media.deleteAlbumFiles(String(req.params.id || ''), bucket, fileNames);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, deleted: result.deleted, skipped: result.skipped });
    }
  );

  app.post(
    '/api/admin/gallery/albums/:id/youtube',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const result = media.addYouTubeVideo(String(req.params.id || ''), {
        url: String(req.body?.url || ''),
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.status(201).json({ ok: true, video: result.video });
    }
  );

  app.delete(
    '/api/admin/gallery/albums/:id/youtube/:videoId',
    requireAuthArea('gallery'),
    (req: AuthedRequest, res: Response) => {
      const result = media.removeYouTubeVideo(
        String(req.params.id || ''),
        String(req.params.videoId || '')
      );
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // ================= STORAGE MONITOR & 6-MONTH CLEANUP =================

  app.get('/api/admin/storage', requireAuthArea('storage'), (_req: AuthedRequest, res: Response) => {
    res.json({ ok: true, storage: media.getStorageSummary() });
  });

  app.post(
    '/api/admin/gallery/cleanup',
    requireAuthArea('storage'),
    (_req: AuthedRequest, res: Response) => {
      const logEntry = media.runGalleryRetentionCleanup({ trigger: 'manual' });
      res.json({
        ok: true,
        result: logEntry,
        storage: media.getStorageSummary(),
      });
    }
  );

  // Explicit 404 JSON for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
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
    app.use(
      express.static(DIST_DIR, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalizedPath = filePath.replace(/\\/g, '/');
          const fileName = path.basename(normalizedPath);
          if (
            fileName.endsWith('.html') ||
            fileName === 'sw.js' ||
            fileName === 'registerSW.js' ||
            fileName === 'manifest.webmanifest' ||
            /^workbox-.*\.js$/.test(fileName)
          ) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate'
            );
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (normalizedPath.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate'
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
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
