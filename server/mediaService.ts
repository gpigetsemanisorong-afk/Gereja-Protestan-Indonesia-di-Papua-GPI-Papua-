import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  atomicWriteFileSync,
  AUDIO_MIME_BY_EXT,
  EXPIRING_SOON_DAYS,
  extractYouTubeId,
  GALLERY_IMAGE_MIME_BY_EXT,
  GALLERY_MEDIA_MIME_BY_EXT,
  getDirectorySizeAndCount,
  getDiskSpaceInfo,
  isRealPathInsideBase,
  isValidSegment,
  PERM_SUBFOLDER,
  readJsonFileSafe,
  resolveInsideBase,
  RETENTION_DAYS,
  RETENTION_MS,
  sanitizeAlbumFolderName,
  slugifyId,
  TEMP_SUBFOLDER,
} from './storageUtils.ts';

export type SermonCategory = 'Khotbah Minggu' | 'Khotbah Unsur' | 'Renungan Suara';

export interface SermonEntry {
  id: string;
  title: string;
  category: SermonCategory;
  preacher: string;
  scripture: string;
  date: string;
  summary: string;
  keyPoints: string[];
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  audioUrl: string;
  uploadedBy: string;
  createdAt: string;
}

export type GalleryAlbumCategory =
  | 'Ibadah Minggu'
  | 'Persekutuan & Sektor'
  | 'PAR & Pemuda'
  | 'Diakonia & Sosial'
  | 'Pembangunan & Lainnya';

export interface GalleryYouTubeVideo {
  id: string;
  youtubeId: string;
  url: string;
  title: string;
  addedAt: string;
}

export interface GalleryAlbumRecord {
  id: string;
  folderName: string;
  title: string;
  category: GalleryAlbumCategory;
  date: string;
  description: string;
  youtubeVideos: GalleryYouTubeVideo[];
  createdAt: string;
  updatedAt: string;
}

export interface GalleryMediaFileItem {
  fileName: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  mtimeIso: string;
  ageDays: number;
  daysRemaining: number | null;
  expiringSoon: boolean;
  permanent: boolean;
  url: string;
}

export interface GalleryAlbumView extends GalleryAlbumRecord {
  publishedFiles: GalleryMediaFileItem[];
  tempFiles?: GalleryMediaFileItem[];
  publishedCount: number;
  tempCount?: number;
  coverUrl: string | null;
}

export interface CleanupLogEntry {
  id: string;
  checkedAt: string;
  trigger: 'auto' | 'manual';
  retentionDays: number;
  deletedCount: number;
  freedBytes: number;
  deletedFiles: { album: string; fileName: string; ageDays: number; sizeBytes: number }[];
}

const VALID_SERMON_CATEGORIES = new Set<SermonCategory>([
  'Khotbah Minggu',
  'Khotbah Unsur',
  'Renungan Suara',
]);

const VALID_ALBUM_CATEGORIES = new Set<GalleryAlbumCategory>([
  'Ibadah Minggu',
  'Persekutuan & Sektor',
  'PAR & Pemuda',
  'Diakonia & Sosial',
  'Pembangunan & Lainnya',
]);

export function createMediaManager(dataDir: string) {
  const audioDir = path.resolve(dataDir, 'audio');
  const galleryRootDir = path.resolve(dataDir, 'Galeri');
  const sermonsCatalogFile = path.resolve(dataDir, 'khotbah-catalog.json');
  const galleryCatalogFile = path.resolve(dataDir, 'galeri-catalog.json');
  const cleanupLogFile = path.resolve(dataDir, 'galeri-cleanup-log.json');

  function ensureMediaDirs(): void {
    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(galleryRootDir, { recursive: true });
  }

  // ================= KHOTBAH & RENUNGAN (AUDIO) =================

  function readSermons(): SermonEntry[] {
    const raw = readJsonFileSafe<SermonEntry[]>(sermonsCatalogFile, []);
    if (!Array.isArray(raw)) return [];
    return raw.sort(
      (a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime()
    );
  }

  function writeSermons(list: SermonEntry[]): void {
    atomicWriteFileSync(sermonsCatalogFile, JSON.stringify(list, null, 2));
  }

  function resolveAudioFilePath(fileName: string): string | null {
    const resolved = resolveInsideBase(audioDir, fileName);
    if (!resolved) return null;
    const ext = path.extname(fileName).toLowerCase();
    if (!AUDIO_MIME_BY_EXT[ext]) return null;
    if (fs.existsSync(resolved) && !isRealPathInsideBase(audioDir, resolved)) return null;
    return resolved;
  }

  function createSermon(input: {
    title: string;
    category: string;
    preacher: string;
    scripture: string;
    date: string;
    summary: string;
    keyPoints: string[] | string;
    fileName: string;
    originalName?: string;
    uploadedBy: string;
  }): { ok: true; sermon: SermonEntry } | { ok: false; status: number; error: string } {
    ensureMediaDirs();
    const title = String(input.title || '').trim().slice(0, 180);
    const preacher = String(input.preacher || '').trim().slice(0, 140);
    const scripture = String(input.scripture || '').trim().slice(0, 140);
    const date = String(input.date || '').trim().slice(0, 40) || new Date().toISOString().slice(0, 10);
    const summary = String(input.summary || '').trim().slice(0, 2000);
    const categoryRaw = String(input.category || '').trim() as SermonCategory;
    const category: SermonCategory = VALID_SERMON_CATEGORIES.has(categoryRaw)
      ? categoryRaw
      : 'Khotbah Minggu';
    const keyPoints = Array.isArray(input.keyPoints)
      ? input.keyPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 30)
      : String(input.keyPoints || '')
          .split(/\r?\n/)
          .map((p) => p.replace(/^[-•*\d.)]+\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 30);

    if (!title || !preacher) {
      return { ok: false, status: 400, error: 'Judul dan Pelayan Firman wajib diisi.' };
    }

    const fileName = String(input.fileName || '').trim();
    const resolvedPath = resolveAudioFilePath(fileName);
    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return { ok: false, status: 400, error: 'Berkas audio tidak ditemukan di server.' };
    }
    const stat = fs.statSync(resolvedPath);
    const ext = path.extname(fileName).toLowerCase();
    const mimeType = AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg';

    const entry: SermonEntry = {
      id: `khotbah-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      title,
      category,
      preacher,
      scripture,
      date,
      summary,
      keyPoints,
      fileName,
      originalName: String(input.originalName || fileName).slice(0, 180),
      mimeType,
      sizeBytes: stat.size,
      audioUrl: `/api/media/audio/${encodeURIComponent(fileName)}`,
      uploadedBy: input.uploadedBy,
      createdAt: new Date().toISOString(),
    };

    const next = [entry, ...readSermons()];
    writeSermons(next);
    return { ok: true, sermon: entry };
  }

  function deleteSermon(id: string): { ok: true } | { ok: false; status: number; error: string } {
    const list = readSermons();
    const target = list.find((s) => s.id === id);
    if (!target) {
      return { ok: false, status: 404, error: 'Rekaman tidak ditemukan.' };
    }
    const resolved = resolveAudioFilePath(target.fileName);
    if (resolved && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // continue removing catalog entry
      }
    }
    writeSermons(list.filter((s) => s.id !== id));
    return { ok: true };
  }

  // ================= GALERI (KURASI FOLDER) =================

  function readAlbumsCatalog(): GalleryAlbumRecord[] {
    const raw = readJsonFileSafe<GalleryAlbumRecord[]>(galleryCatalogFile, []);
    return Array.isArray(raw) ? raw : [];
  }

  function writeAlbumsCatalog(albums: GalleryAlbumRecord[]): void {
    atomicWriteFileSync(galleryCatalogFile, JSON.stringify(albums, null, 2));
  }

  function ensureAlbumDirs(folderName: string): {
    albumDir: string;
    tempDir: string;
    permDir: string;
  } | null {
    ensureMediaDirs();
    const albumDir = resolveInsideBase(galleryRootDir, folderName);
    if (!albumDir) return null;
    const tempDir = resolveInsideBase(albumDir, TEMP_SUBFOLDER);
    const permDir = resolveInsideBase(albumDir, PERM_SUBFOLDER);
    if (!tempDir || !permDir) return null;
    fs.mkdirSync(tempDir, { recursive: true });
    fs.mkdirSync(permDir, { recursive: true });
    return { albumDir, tempDir, permDir };
  }

  function syncDiskFoldersIntoCatalog(): GalleryAlbumRecord[] {
    ensureMediaDirs();
    const catalog = readAlbumsCatalog();
    const byFolder = new Map<string, GalleryAlbumRecord>();
    for (const a of catalog) {
      if (isValidSegment(a.folderName)) {
        byFolder.set(a.folderName, a);
      }
    }

    let mutated = false;
    const entries = fs.readdirSync(galleryRootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (!isValidSegment(entry.name)) continue;
      ensureAlbumDirs(entry.name);
      if (!byFolder.has(entry.name)) {
        const nowIso = new Date().toISOString();
        const discovered: GalleryAlbumRecord = {
          id: `${slugifyId(entry.name)}-${crypto.randomBytes(2).toString('hex')}`,
          folderName: entry.name,
          title: entry.name,
          category: 'Ibadah Minggu',
          date: nowIso.slice(0, 10),
          description: '',
          youtubeVideos: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        byFolder.set(entry.name, discovered);
        mutated = true;
      }
    }

    const merged = Array.from(byFolder.values()).sort(
      (a, b) => new Date(b.updatedAt || b.date).getTime() - new Date(a.updatedAt || a.date).getTime()
    );
    if (mutated) {
      writeAlbumsCatalog(merged);
    }
    return merged;
  }

  function readBucketFiles(
    folderName: string,
    bucket: 'temp' | 'published',
    nowMs = Date.now()
  ): GalleryMediaFileItem[] {
    const subFolder = bucket === 'temp' ? TEMP_SUBFOLDER : PERM_SUBFOLDER;
    const dir = resolveInsideBase(galleryRootDir, folderName, subFolder);
    if (!dir || !fs.existsSync(dir)) return [];

    const isTemp = bucket === 'temp';
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.isSymbolicLink() && isValidSegment(d.name))
      .map((d): GalleryMediaFileItem | null => {
        const ext = path.extname(d.name).toLowerCase();
        const mimeType = GALLERY_MEDIA_MIME_BY_EXT[ext];
        if (!mimeType) return null;
        const full = path.join(dir, d.name);
        if (!isRealPathInsideBase(dir, full)) return null;
        const stat = fs.statSync(full);
        const ageMs = Math.max(0, nowMs - stat.mtimeMs);
        const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
        const daysRemaining = isTemp ? Math.max(0, RETENTION_DAYS - ageDays) : null;
        const expiringSoon = isTemp && daysRemaining !== null && daysRemaining <= EXPIRING_SOON_DAYS;
        const mediaType: 'image' | 'video' = GALLERY_IMAGE_MIME_BY_EXT[ext] ? 'image' : 'video';
        const bucketSegment = isTemp ? 'temp' : 'upload';
        return {
          fileName: d.name,
          mediaType,
          mimeType,
          sizeBytes: stat.size,
          mtimeIso: stat.mtime.toISOString(),
          ageDays,
          daysRemaining,
          expiringSoon,
          permanent: !isTemp,
          url: `/api/media/gallery/${encodeURIComponent(folderName)}/${bucketSegment}/${encodeURIComponent(d.name)}`,
        };
      })
      .filter((item): item is GalleryMediaFileItem => item !== null)
      .sort((a, b) => new Date(b.mtimeIso).getTime() - new Date(a.mtimeIso).getTime());
  }

  function listAlbums(options?: { includeTemp?: boolean; nowMs?: number }): GalleryAlbumView[] {
    const includeTemp = Boolean(options?.includeTemp);
    const nowMs = options?.nowMs ?? Date.now();
    const albums = syncDiskFoldersIntoCatalog();

    return albums.map((album) => {
      const publishedFiles = readBucketFiles(album.folderName, 'published', nowMs);
      const tempFiles = includeTemp
        ? readBucketFiles(album.folderName, 'temp', nowMs)
        : undefined;
      const firstImage = publishedFiles.find((f) => f.mediaType === 'image');
      const firstYt = album.youtubeVideos[0];
      const coverUrl = firstImage
        ? firstImage.url
        : firstYt
        ? `https://img.youtube.com/vi/${firstYt.youtubeId}/hqdefault.jpg`
        : null;

      return {
        ...album,
        publishedFiles,
        publishedCount: publishedFiles.length,
        ...(includeTemp ? { tempFiles, tempCount: tempFiles?.length || 0 } : {}),
        coverUrl,
      };
    });
  }

  function createAlbum(input: {
    title: string;
    category?: string;
    date?: string;
    description?: string;
  }): { ok: true; album: GalleryAlbumView } | { ok: false; status: number; error: string } {
    const rawTitle = String(input.title || '').trim();
    const folderName = sanitizeAlbumFolderName(rawTitle);
    if (!folderName) {
      return { ok: false, status: 400, error: 'Nama folder kegiatan tidak valid.' };
    }

    const dirs = ensureAlbumDirs(folderName);
    if (!dirs) {
      return { ok: false, status: 400, error: 'Gagal membuat folder album kegiatan.' };
    }

    const categoryRaw = String(input.category || '').trim() as GalleryAlbumCategory;
    const category: GalleryAlbumCategory = VALID_ALBUM_CATEGORIES.has(categoryRaw)
      ? categoryRaw
      : 'Ibadah Minggu';
    const nowIso = new Date().toISOString();
    const date = String(input.date || '').trim().slice(0, 40) || nowIso.slice(0, 10);
    const description = String(input.description || '').trim().slice(0, 1000);

    const catalog = syncDiskFoldersIntoCatalog();
    const existingIdx = catalog.findIndex((a) => a.folderName.toLowerCase() === folderName.toLowerCase());
    let record: GalleryAlbumRecord;
    if (existingIdx >= 0) {
      record = {
        ...catalog[existingIdx],
        title: rawTitle.slice(0, 120),
        category,
        date,
        description,
        updatedAt: nowIso,
      };
      catalog[existingIdx] = record;
    } else {
      record = {
        id: `${slugifyId(folderName)}-${crypto.randomBytes(2).toString('hex')}`,
        folderName,
        title: rawTitle.slice(0, 120),
        category,
        date,
        description,
        youtubeVideos: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      catalog.unshift(record);
    }
    writeAlbumsCatalog(catalog);

    const publishedFiles = readBucketFiles(record.folderName, 'published');
    const tempFiles = readBucketFiles(record.folderName, 'temp');
    return {
      ok: true,
      album: {
        ...record,
        publishedFiles,
        tempFiles,
        publishedCount: publishedFiles.length,
        tempCount: tempFiles.length,
        coverUrl: publishedFiles[0]?.url || null,
      },
    };
  }

  function deleteAlbum(albumId: string): { ok: true } | { ok: false; status: number; error: string } {
    const catalog = syncDiskFoldersIntoCatalog();
    const target = catalog.find((a) => a.id === albumId);
    if (!target) {
      return { ok: false, status: 404, error: 'Album kegiatan tidak ditemukan.' };
    }
    const albumDir = resolveInsideBase(galleryRootDir, target.folderName);
    if (albumDir && fs.existsSync(albumDir) && isRealPathInsideBase(galleryRootDir, albumDir)) {
      fs.rmSync(albumDir, { recursive: true, force: true });
    }
    writeAlbumsCatalog(catalog.filter((a) => a.id !== albumId));
    return { ok: true };
  }

  function findAlbumById(albumId: string): GalleryAlbumRecord | null {
    return syncDiskFoldersIntoCatalog().find((a) => a.id === albumId) || null;
  }

  function resolveGalleryFilePath(
    folderName: string,
    bucketParam: string,
    fileName: string
  ): { filePath: string; mimeType: string; isTemp: boolean } | null {
    const isTemp = bucketParam === 'temp' || bucketParam === TEMP_SUBFOLDER;
    const isPerm = bucketParam === 'upload' || bucketParam === PERM_SUBFOLDER;
    if (!isTemp && !isPerm) return null;

    const subFolder = isTemp ? TEMP_SUBFOLDER : PERM_SUBFOLDER;
    const ext = path.extname(fileName).toLowerCase();
    const mimeType = GALLERY_MEDIA_MIME_BY_EXT[ext];
    if (!mimeType) return null;

    const targetPath = resolveInsideBase(galleryRootDir, folderName, subFolder, fileName);
    if (!targetPath) return null;
    if (fs.existsSync(targetPath) && !isRealPathInsideBase(galleryRootDir, targetPath)) return null;
    return { filePath: targetPath, mimeType, isTemp };
  }

  function moveFilesBetweenBuckets(
    albumId: string,
    fileNames: string[],
    direction: 'promote' | 'demote'
  ): { ok: true; moved: string[]; skipped: string[] } | { ok: false; status: number; error: string } {
    const album = findAlbumById(albumId);
    if (!album) {
      return { ok: false, status: 404, error: 'Album kegiatan tidak ditemukan.' };
    }
    const dirs = ensureAlbumDirs(album.folderName);
    if (!dirs) {
      return { ok: false, status: 400, error: 'Path folder album tidak valid.' };
    }

    const fromDir = direction === 'promote' ? dirs.tempDir : dirs.permDir;
    const toDir = direction === 'promote' ? dirs.permDir : dirs.tempDir;

    const moved: string[] = [];
    const skipped: string[] = [];

    for (const rawName of fileNames) {
      if (!isValidSegment(rawName)) {
        skipped.push(String(rawName));
        continue;
      }
      const srcPath = resolveInsideBase(fromDir, rawName);
      const destPath = resolveInsideBase(toDir, rawName);
      if (!srcPath || !destPath || !fs.existsSync(srcPath) || !isRealPathInsideBase(fromDir, srcPath)) {
        skipped.push(rawName);
        continue;
      }

      let finalDest = destPath;
      if (fs.existsSync(finalDest)) {
        const ext = path.extname(rawName);
        const stem = rawName.slice(0, rawName.length - ext.length);
        finalDest = path.join(toDir, `${stem}-${crypto.randomBytes(2).toString('hex')}${ext}`);
      }

      try {
        fs.renameSync(srcPath, finalDest);
      } catch {
        fs.copyFileSync(srcPath, finalDest);
        fs.unlinkSync(srcPath);
      }
      if (direction === 'demote') {
        const now = new Date();
        try {
          fs.utimesSync(finalDest, now, now);
        } catch {
          // ignore
        }
      }
      moved.push(path.basename(finalDest));
    }

    // Touch album updatedAt
    const catalog = syncDiskFoldersIntoCatalog();
    const idx = catalog.findIndex((a) => a.id === album.id);
    if (idx >= 0) {
      catalog[idx] = { ...catalog[idx], updatedAt: new Date().toISOString() };
      writeAlbumsCatalog(catalog);
    }

    return { ok: true, moved, skipped };
  }

  function deleteAlbumFiles(
    albumId: string,
    bucket: 'temp' | 'published',
    fileNames: string[]
  ): { ok: true; deleted: string[]; skipped: string[] } | { ok: false; status: number; error: string } {
    const album = findAlbumById(albumId);
    if (!album) {
      return { ok: false, status: 404, error: 'Album kegiatan tidak ditemukan.' };
    }
    const subFolder = bucket === 'temp' ? TEMP_SUBFOLDER : PERM_SUBFOLDER;
    const baseDir = resolveInsideBase(galleryRootDir, album.folderName, subFolder);
    if (!baseDir) {
      return { ok: false, status: 400, error: 'Path folder tidak valid.' };
    }

    const deleted: string[] = [];
    const skipped: string[] = [];
    for (const rawName of fileNames) {
      const target = resolveInsideBase(baseDir, rawName);
      if (!target || !fs.existsSync(target) || !isRealPathInsideBase(baseDir, target)) {
        skipped.push(String(rawName));
        continue;
      }
      try {
        fs.unlinkSync(target);
        deleted.push(rawName);
      } catch {
        skipped.push(rawName);
      }
    }
    return { ok: true, deleted, skipped };
  }

  function addYouTubeVideo(
    albumId: string,
    input: { url: string; title?: string }
  ): { ok: true; video: GalleryYouTubeVideo } | { ok: false; status: number; error: string } {
    const youtubeId = extractYouTubeId(input.url);
    if (!youtubeId) {
      return {
        ok: false,
        status: 400,
        error: 'Tautan YouTube tidak valid. Gunakan URL youtube.com atau youtu.be.',
      };
    }
    const catalog = syncDiskFoldersIntoCatalog();
    const idx = catalog.findIndex((a) => a.id === albumId);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Album kegiatan tidak ditemukan.' };
    }
    const video: GalleryYouTubeVideo = {
      id: `yt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      youtubeId,
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      title: String(input.title || '').trim().slice(0, 140) || `Video Kegiatan (${youtubeId})`,
      addedAt: new Date().toISOString(),
    };
    catalog[idx] = {
      ...catalog[idx],
      youtubeVideos: [video, ...catalog[idx].youtubeVideos],
      updatedAt: new Date().toISOString(),
    };
    writeAlbumsCatalog(catalog);
    return { ok: true, video };
  }

  function removeYouTubeVideo(
    albumId: string,
    videoId: string
  ): { ok: true } | { ok: false; status: number; error: string } {
    const catalog = syncDiskFoldersIntoCatalog();
    const idx = catalog.findIndex((a) => a.id === albumId);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Album kegiatan tidak ditemukan.' };
    }
    catalog[idx] = {
      ...catalog[idx],
      youtubeVideos: catalog[idx].youtubeVideos.filter((v) => v.id !== videoId),
      updatedAt: new Date().toISOString(),
    };
    writeAlbumsCatalog(catalog);
    return { ok: true };
  }

  // ================= 180-DAY CLEANUP (ONLY `semua foto`) =================

  function readCleanupLogs(): CleanupLogEntry[] {
    const raw = readJsonFileSafe<CleanupLogEntry[]>(cleanupLogFile, []);
    return Array.isArray(raw) ? raw : [];
  }

  function runGalleryRetentionCleanup(options?: {
    trigger?: 'auto' | 'manual';
    nowMs?: number;
  }): CleanupLogEntry {
    ensureMediaDirs();
    const trigger = options?.trigger ?? 'auto';
    const nowMs = options?.nowMs ?? Date.now();
    const deletedFiles: CleanupLogEntry['deletedFiles'] = [];
    let freedBytes = 0;

    const albumEntries = fs.readdirSync(galleryRootDir, { withFileTypes: true });
    for (const albumEntry of albumEntries) {
      if (!albumEntry.isDirectory() || albumEntry.isSymbolicLink()) continue;
      if (!isValidSegment(albumEntry.name)) continue;

      // STRICT ISOLATION: ONLY scan `semua foto`. NEVER touch `upload`.
      const tempDir = resolveInsideBase(galleryRootDir, albumEntry.name, TEMP_SUBFOLDER);
      if (!tempDir || !fs.existsSync(tempDir) || !isRealPathInsideBase(galleryRootDir, tempDir)) {
        continue;
      }

      const files = fs.readdirSync(tempDir, { withFileTypes: true });
      for (const fileEntry of files) {
        if (!fileEntry.isFile() || fileEntry.isSymbolicLink()) continue;
        const fullPath = resolveInsideBase(tempDir, fileEntry.name);
        if (!fullPath || !isRealPathInsideBase(tempDir, fullPath)) continue;

        try {
          const stat = fs.statSync(fullPath);
          const ageMs = nowMs - stat.mtimeMs;
          if (ageMs >= RETENTION_MS) {
            const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
            const sizeBytes = stat.size;
            fs.unlinkSync(fullPath);
            freedBytes += sizeBytes;
            deletedFiles.push({
              album: albumEntry.name,
              fileName: fileEntry.name,
              ageDays,
              sizeBytes,
            });
          }
        } catch {
          // ignore transient fs errors
        }
      }
    }

    const logEntry: CleanupLogEntry = {
      id: `cleanup-${nowMs}-${crypto.randomBytes(2).toString('hex')}`,
      checkedAt: new Date(nowMs).toISOString(),
      trigger,
      retentionDays: RETENTION_DAYS,
      deletedCount: deletedFiles.length,
      freedBytes,
      deletedFiles,
    };

    const nextLogs = [logEntry, ...readCleanupLogs()].slice(0, 50);
    atomicWriteFileSync(cleanupLogFile, JSON.stringify(nextLogs, null, 2));
    return logEntry;
  }

  // ================= STORAGE MONITOR =================

  function getStorageSummary(nowMs = Date.now()) {
    ensureMediaDirs();
    const audio = getDirectorySizeAndCount(audioDir);
    const disk = getDiskSpaceInfo(dataDir);

    let uploadBytes = 0;
    let uploadCount = 0;
    let tempBytes = 0;
    let tempCount = 0;
    let expiringSoonCount = 0;
    let expiredPendingCount = 0;

    const albumEntries = fs.readdirSync(galleryRootDir, { withFileTypes: true });
    for (const entry of albumEntries) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || !isValidSegment(entry.name)) continue;

      const permDir = resolveInsideBase(galleryRootDir, entry.name, PERM_SUBFOLDER);
      if (permDir && fs.existsSync(permDir)) {
        const permStats = getDirectorySizeAndCount(permDir);
        uploadBytes += permStats.bytes;
        uploadCount += permStats.count;
      }

      const tempDir = resolveInsideBase(galleryRootDir, entry.name, TEMP_SUBFOLDER);
      if (tempDir && fs.existsSync(tempDir)) {
        const tempEntries = fs.readdirSync(tempDir, { withFileTypes: true });
        for (const f of tempEntries) {
          if (!f.isFile() || f.isSymbolicLink()) continue;
          const full = path.join(tempDir, f.name);
          try {
            const st = fs.statSync(full);
            tempBytes += st.size;
            tempCount += 1;
            const ageDays = Math.floor(Math.max(0, nowMs - st.mtimeMs) / (24 * 60 * 60 * 1000));
            if (ageDays >= RETENTION_DAYS) {
              expiredPendingCount += 1;
            } else if (RETENTION_DAYS - ageDays <= EXPIRING_SOON_DAYS) {
              expiringSoonCount += 1;
            }
          } catch {
            // ignore
          }
        }
      }
    }

    const cleanupLogs = readCleanupLogs();
    return {
      checkedAt: new Date(nowMs).toISOString(),
      retentionDays: RETENTION_DAYS,
      expiringSoonWindowDays: EXPIRING_SOON_DAYS,
      disk,
      audio,
      galleryUpload: { bytes: uploadBytes, count: uploadCount },
      galleryTemp: { bytes: tempBytes, count: tempCount },
      expiringSoonCount,
      expiredPendingCount,
      lastCleanup: cleanupLogs[0] || null,
      cleanupHistory: cleanupLogs.slice(0, 10),
    };
  }

  return {
    audioDir,
    galleryRootDir,
    ensureMediaDirs,
    // Sermons
    readSermons,
    createSermon,
    deleteSermon,
    resolveAudioFilePath,
    // Gallery
    listAlbums,
    findAlbumById,
    createAlbum,
    deleteAlbum,
    ensureAlbumDirs,
    resolveGalleryFilePath,
    moveFilesBetweenBuckets,
    deleteAlbumFiles,
    addYouTubeVideo,
    removeYouTubeVideo,
    // Cleanup & Storage
    runGalleryRetentionCleanup,
    getStorageSummary,
  };
}
