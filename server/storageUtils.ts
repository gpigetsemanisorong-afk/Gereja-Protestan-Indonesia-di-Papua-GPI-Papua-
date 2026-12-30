import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_AUDIO_BYTES = 120 * 1024 * 1024; // 120 MB
export const MAX_GALLERY_MEDIA_BYTES = 120 * 1024 * 1024; // 120 MB
export const RETENTION_DAYS = 180;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const EXPIRING_SOON_DAYS = 30;
export const TEMP_SUBFOLDER = 'semua foto';
export const PERM_SUBFOLDER = 'upload';

export const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

export const GALLERY_IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export const GALLERY_VIDEO_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
};

export const GALLERY_MEDIA_MIME_BY_EXT: Record<string, string> = {
  ...GALLERY_IMAGE_MIME_BY_EXT,
  ...GALLERY_VIDEO_MIME_BY_EXT,
};

export function atomicWriteFileSync(targetPath: string, content: string | Buffer): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(2).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, targetPath);
}

/**
 * Validates a single path segment (album folder name or filename) to prevent
 * directory traversal, hidden files, null bytes, and path separators.
 */
export function isValidSegment(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  if (raw.includes('\0')) return false;
  if (raw === '.' || raw === '..') return false;
  if (raw.includes('/') || raw.includes('\\')) return false;
  if (raw.includes('..')) return false;
  if (raw.startsWith('.')) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 140) return false;
  return true;
}

/**
 * Sanitizes a user-supplied folder/activity name into a safe single directory name.
 */
export function sanitizeAlbumFolderName(input: string): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .normalize('NFC')
    .replace(/[\0-\x1f\x7f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!isValidSegment(cleaned)) return null;
  return cleaned;
}

/**
 * Builds a collision-resistant safe filename preserving only a validated extension.
 */
export function buildSafeStoredFileName(
  originalName: string,
  allowedExtensions: Record<string, string>,
  prefix: string
): { fileName: string; ext: string; mimeType: string } | null {
  if (typeof originalName !== 'string') return null;
  const base = path.basename(originalName.replace(/\\/g, '/'));
  const ext = path.extname(base).toLowerCase();
  const mimeType = allowedExtensions[ext];
  if (!mimeType) return null;

  const rawStem = base.slice(0, Math.max(0, base.length - ext.length));
  const safeStem = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'file';

  const unique = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const fileName = `${prefix}-${unique}-${safeStem}${ext}`;
  if (!isValidSegment(fileName)) return null;
  return { fileName, ext, mimeType };
}

/**
 * Resolves segments inside `baseDir` and strictly checks boundary with trailing `path.sep`.
 * Returns null if any segment is unsafe or escapes `baseDir`.
 */
export function resolveInsideBase(baseDir: string, ...segments: string[]): string | null {
  const normalizedBase = path.resolve(baseDir);
  for (const seg of segments) {
    if (!isValidSegment(seg)) return null;
  }
  const resolved = path.resolve(normalizedBase, ...segments);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Confirms an existing file/directory's real path (after symlink resolution) stays inside `baseDir`.
 */
export function isRealPathInsideBase(baseDir: string, targetPath: string): boolean {
  try {
    const realBase = fs.realpathSync(path.resolve(baseDir));
    const realTarget = fs.realpathSync(targetPath);
    return realTarget === realBase || realTarget.startsWith(realBase + path.sep);
  } catch {
    return false;
  }
}

export function getDirectorySizeAndCount(dirPath: string): { bytes: number; count: number } {
  if (!fs.existsSync(dirPath)) return { bytes: 0, count: 0 };
  let bytes = 0;
  let count = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = getDirectorySizeAndCount(full);
      bytes += sub.bytes;
      count += sub.count;
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(full);
        bytes += stat.size;
        count += 1;
      } catch {
        // ignore transiently removed files
      }
    }
  }
  return { bytes, count };
}

export interface DiskSpaceInfo {
  available: boolean;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
}

export function getDiskSpaceInfo(targetPath: string): DiskSpaceInfo {
  try {
    fs.mkdirSync(targetPath, { recursive: true });
    if (typeof fs.statfsSync !== 'function') {
      return { available: false, totalBytes: 0, freeBytes: 0, usedBytes: 0 };
    }
    const stats = fs.statfsSync(targetPath);
    const totalBytes = Number(stats.blocks) * Number(stats.bsize);
    const freeBytes = Number(stats.bavail) * Number(stats.bsize);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    return { available: true, totalBytes, freeBytes, usedBytes };
  } catch {
    return { available: false, totalBytes: 0, freeBytes: 0, usedBytes: 0 };
  }
}

/**
 * Extracts a validated 11-character YouTube video ID from common YouTube URL formats.
 */
export function extractYouTubeId(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let candidate = '';

  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      candidate = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      candidate = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/live/')) {
      candidate = parsed.pathname.split('/')[2] || '';
    }
  } else {
    return null;
  }

  return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

export function readJsonFileSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function slugifyId(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || `item-${Date.now()}`
  );
}
