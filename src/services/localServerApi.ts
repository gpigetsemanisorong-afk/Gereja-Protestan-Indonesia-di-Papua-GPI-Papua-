import {
  CasaOsStorageSummary,
  CleanupLogEntry,
  GalleryAlbumCategory,
  GalleryAlbumView,
  GalleryYouTubeVideo,
  PortalDataState,
  PrayerRequest,
  SermonCategory,
  SermonEntry,
  ServerAdminUser,
  ServiceRequestLog,
  UserRole,
} from '../types/church';
import { SubmitPrayerInput } from './prayerBoxService';

const TOKEN_STORAGE_KEY = 'gpi_getsemani_server_token_v1';

// Primary token in JS memory with sessionStorage backup for mobile/PWA stability
let serverBearerToken: string | null = (() => {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
})();

type UnauthorizedListener = (message: string) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function subscribeServerUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(message?: string): void {
  clearServerBearerToken();
  const text =
    message ||
    'Sesi admin server telah berakhir atau tidak valid (401). Silakan login ulang untuk melanjutkan.';
  unauthorizedListeners.forEach((cb) => cb(text));
}

export interface ServerAuthStatus {
  online: boolean;
  envConfigured: boolean;
  claimed: boolean;
  ready: boolean;
  usersCount?: number;
}

export interface ServerUploadItem {
  fileName: string;
  size: number;
  updatedAt: string;
  url: string;
}

export interface ServerSessionUser {
  username: string;
  role: UserRole;
  displayName: string;
  title: string;
}

export function getServerBearerToken(): string | null {
  if (serverBearerToken) return serverBearerToken;
  try {
    const saved = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (saved) serverBearerToken = saved;
  } catch {
    // ignore storage access issues
  }
  return serverBearerToken;
}

export function setServerBearerToken(token: string): void {
  serverBearerToken = token;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage access issues
  }
}

export function clearServerBearerToken(): void {
  serverBearerToken = null;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage access issues
  }
}

export function getAuthHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getServerBearerToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers['x-media-token'] = token;
  }
  return headers;
}

async function handleApiResponse<T>(
  res: Response,
  fallbackError: string
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    // non-json response
  }
  if (res.status === 401) {
    const errMsg = typeof json.error === 'string' ? json.error : undefined;
    notifyUnauthorized(errMsg);
    return {
      ok: false,
      status: 401,
      error: errMsg || 'Sesi berakhir (401). Silakan login ulang.',
    };
  }
  if (!res.ok || json.ok === false) {
    return {
      ok: false,
      status: res.status,
      error: (typeof json.error === 'string' && json.error) || fallbackError,
    };
  }
  return { ok: true, data: json as T };
}

export async function fetchServerAuthStatus(): Promise<ServerAuthStatus> {
  try {
    const res = await fetch('/api/admin/auth/status', { cache: 'no-store' });
    if (!res.ok) {
      return { online: false, envConfigured: false, claimed: false, ready: false };
    }
    const json = (await res.json()) as {
      envConfigured?: boolean;
      claimed?: boolean;
      ready?: boolean;
      usersCount?: number;
    };
    return {
      online: true,
      envConfigured: Boolean(json.envConfigured),
      claimed: Boolean(json.claimed),
      ready: Boolean(json.ready),
      usersCount: json.usersCount,
    };
  } catch {
    return { online: false, envConfigured: false, claimed: false, ready: false };
  }
}

export async function verifyServerSession(): Promise<{
  ok: boolean;
  status: number;
  user?: ServerSessionUser;
  error?: string;
}> {
  const token = getServerBearerToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Tidak ada sesi aktif.' };
  }
  try {
    const res = await fetch('/api/admin/auth', {
      method: 'GET',
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const parsed = await handleApiResponse<{ user: ServerSessionUser }>(
      res,
      'Sesi admin tidak valid.'
    );
    if (!parsed.ok) {
      return { ok: false, status: parsed.status, error: parsed.error };
    }
    return { ok: true, status: 200, user: parsed.data.user };
  } catch {
    // Do not wipe session solely on temporary network blip
    return { ok: false, status: 0, error: 'Server lokal tidak terjangkau sementara.' };
  }
}

export async function claimServerAdminPasscode(
  passcode: string,
  multimediaPasscode?: string
): Promise<{ ok: boolean; user?: ServerSessionUser; error?: string }> {
  try {
    const res = await fetch('/api/admin/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode, multimediaPasscode }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      token?: string;
      user?: ServerSessionUser;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.token) {
      return { ok: false, error: json.error || 'Gagal mengaktivasi penyimpanan server.' };
    }
    setServerBearerToken(json.token);
    return { ok: true, user: json.user };
  } catch {
    return { ok: false, error: 'Server lokal tidak terjangkau.' };
  }
}

export async function loginServerAdmin(
  username: string,
  password: string
): Promise<{ ok: boolean; status?: number; user?: ServerSessionUser; error?: string }> {
  try {
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      cache: 'no-store',
    });
    const json = (await res.json()) as {
      ok?: boolean;
      token?: string;
      user?: ServerSessionUser;
      username?: string;
      role?: UserRole;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.token) {
      return {
        ok: false,
        status: res.status,
        error: json.error || 'Username atau kata sandi tidak sesuai.',
      };
    }
    setServerBearerToken(json.token);
    const user: ServerSessionUser = json.user || {
      username: json.username || username.trim().toLowerCase(),
      role: json.role || 'superuser',
      displayName: json.username || username,
      title: json.role || 'Admin',
    };
    return { ok: true, status: 200, user };
  } catch {
    return { ok: false, status: 0, error: 'Server lokal tidak terjangkau.' };
  }
}

export async function logoutServerAdmin(): Promise<void> {
  try {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      headers: getAuthHeaders(false),
    });
  } catch {
    // ignore
  }
  clearServerBearerToken();
}

export async function fetchServerAdminUsers(): Promise<{
  ok: boolean;
  users: ServerAdminUser[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/users', {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const parsed = await handleApiResponse<{ users: ServerAdminUser[] }>(
      res,
      'Gagal memuat daftar akun admin dari server.'
    );
    if (!parsed.ok) return { ok: false, users: [], error: parsed.error };
    return { ok: true, users: parsed.data.users || [] };
  } catch {
    return { ok: false, users: [], error: 'Server tidak terjangkau.' };
  }
}

export async function resetServerAdminUserPassword(
  username: string,
  newPassword: string
): Promise<{ ok: boolean; user?: ServerAdminUser; message?: string; error?: string }> {
  try {
    const res = await fetch('/api/admin/users/reset-password', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ username, newPassword }),
    });
    const parsed = await handleApiResponse<{ user: ServerAdminUser; message?: string }>(
      res,
      'Gagal memperbarui kata sandi di server.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, user: parsed.data.user, message: parsed.data.message };
  } catch {
    return { ok: false, error: 'Koneksi ke server terputus.' };
  }
}

// ================= PORTAL DATA =================

export async function fetchServerPortalData(): Promise<{
  online: boolean;
  exists: boolean;
  data: Partial<PortalDataState> | null;
}> {
  try {
    const res = await fetch('/api/portal', { cache: 'no-store' });
    if (!res.ok) return { online: false, exists: false, data: null };
    const json = (await res.json()) as {
      exists?: boolean;
      data?: Partial<PortalDataState> | null;
    };
    return {
      online: true,
      exists: Boolean(json.exists),
      data: json.data ?? null,
    };
  } catch {
    return { online: false, exists: false, data: null };
  }
}

export async function saveServerPortalData(
  portalData: PortalDataState
): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!getServerBearerToken()) {
    return { ok: false, status: 401, error: 'Belum terautentikasi ke server.' };
  }
  try {
    const res = await fetch('/api/portal', {
      method: 'PUT',
      headers: getAuthHeaders(true),
      body: JSON.stringify(portalData),
    });
    const parsed = await handleApiResponse<{ ok: true }>(
      res,
      'Gagal menyimpan data ke server.'
    );
    if (!parsed.ok) return { ok: false, status: parsed.status, error: parsed.error };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server lokal tidak terjangkau.' };
  }
}

export async function submitPrayerToServer(
  input: SubmitPrayerInput & { id?: string }
): Promise<{ ok: boolean; prayer?: PrayerRequest }> {
  try {
    const res = await fetch('/api/prayers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as { ok?: boolean; prayer?: PrayerRequest };
    return { ok: Boolean(json.ok), prayer: json.prayer };
  } catch {
    return { ok: false };
  }
}

export async function submitServiceRequestToServer(input: {
  type: ServiceRequestLog['type'];
  requesterName: string;
  phone: string;
  unit: string;
  detail: string;
}): Promise<{ ok: boolean }> {
  try {
    const res = await fetch('/api/service-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadFileToServer(
  file: File
): Promise<{ ok: boolean; url?: string; fileName?: string; error?: string }> {
  if (!getServerBearerToken()) {
    return { ok: false, error: 'Silakan login admin server terlebih dahulu.' };
  }
  try {
    const base64Data = await readFileAsDataUrl(file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      }),
    });
    const parsed = await handleApiResponse<{ url: string; fileName: string }>(
      res,
      'Gagal mengunggah berkas ke CasaOS.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, url: parsed.data.url, fileName: parsed.data.fileName };
  } catch {
    return { ok: false, error: 'Koneksi ke server CasaOS terputus saat mengunggah.' };
  }
}

export async function listServerUploads(): Promise<ServerUploadItem[]> {
  if (!getServerBearerToken()) return [];
  try {
    const res = await fetch('/api/uploads', { headers: getAuthHeaders(false) });
    const parsed = await handleApiResponse<{ files?: ServerUploadItem[] }>(
      res,
      'Gagal memuat daftar berkas.'
    );
    if (!parsed.ok) return [];
    return Array.isArray(parsed.data.files) ? parsed.data.files : [];
  } catch {
    return [];
  }
}

// ================= STREAMING BINARY UPLOAD HELPER (XHR PROGRESS) =================

function streamUploadWithProgress<T>(
  url: string,
  file: File | Blob,
  fileName: string,
  onProgress?: (percent: number) => void
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  return new Promise((resolve) => {
    const token = getServerBearerToken();
    if (!token) {
      notifyUnauthorized('Sesi login tidak ditemukan. Silakan login ulang.');
      resolve({ ok: false, status: 401, error: 'Sesi login tidak ditemukan.' });
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('x-media-token', token);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(fileName));
    if (file.type) {
      xhr.setRequestHeader('Content-Type', file.type);
    } else {
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (xhr.status === 401) {
        const msg = typeof json.error === 'string' ? json.error : undefined;
        notifyUnauthorized(msg);
        resolve({
          ok: false,
          status: 401,
          error: msg || 'Sesi berakhir (401). Silakan login ulang.',
        });
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300 || json.ok === false) {
        resolve({
          ok: false,
          status: xhr.status,
          error: (typeof json.error === 'string' && json.error) || 'Unggahan ke server gagal.',
        });
        return;
      }
      resolve({ ok: true, data: json as T });
    };

    xhr.onerror = () => {
      resolve({ ok: false, status: 0, error: 'Koneksi ke server CasaOS terputus saat mengunggah.' });
    };

    xhr.onabort = () => {
      resolve({ ok: false, status: 0, error: 'Unggahan dibatalkan.' });
    };

    xhr.send(file);
  });
}

// ================= KHOTBAH & RENUNGAN (AUDIO CASAOS) =================

export async function fetchPublicSermons(): Promise<{ ok: boolean; sermons: SermonEntry[] }> {
  try {
    const res = await fetch('/api/media/sermons', { cache: 'no-store' });
    if (!res.ok) return { ok: false, sermons: [] };
    const json = (await res.json()) as { ok?: boolean; sermons?: SermonEntry[] };
    return { ok: Boolean(json.ok), sermons: Array.isArray(json.sermons) ? json.sermons : [] };
  } catch {
    return { ok: false, sermons: [] };
  }
}

export async function fetchAdminSermons(): Promise<{
  ok: boolean;
  sermons: SermonEntry[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/sermons', {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const parsed = await handleApiResponse<{ sermons: SermonEntry[] }>(
      res,
      'Gagal memuat daftar khotbah dari server.'
    );
    if (!parsed.ok) return { ok: false, sermons: [], error: parsed.error };
    return { ok: true, sermons: parsed.data.sermons || [] };
  } catch {
    return { ok: false, sermons: [], error: 'Server lokal tidak terjangkau.' };
  }
}

export async function uploadSermonAudioFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{
  ok: boolean;
  fileName?: string;
  originalName?: string;
  sizeBytes?: number;
  audioUrl?: string;
  error?: string;
}> {
  const res = await streamUploadWithProgress<{
    fileName: string;
    originalName: string;
    sizeBytes: number;
    audioUrl: string;
  }>('/api/admin/audio/upload', file, file.name, onProgress);

  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    fileName: res.data.fileName,
    originalName: res.data.originalName,
    sizeBytes: res.data.sizeBytes,
    audioUrl: res.data.audioUrl,
  };
}

export async function createSermonEntry(payload: {
  title: string;
  category: SermonCategory;
  preacher: string;
  scripture: string;
  date: string;
  summary: string;
  keyPoints: string;
  fileName: string;
  originalName: string;
}): Promise<{ ok: boolean; sermon?: SermonEntry; error?: string }> {
  try {
    const res = await fetch('/api/admin/sermons', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const parsed = await handleApiResponse<{ sermon: SermonEntry }>(
      res,
      'Gagal menyimpan metadata rekaman ke server.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, sermon: parsed.data.sermon };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function deleteSermonEntry(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/sermons/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(false),
    });
    const parsed = await handleApiResponse<{ ok: true }>(
      res,
      'Gagal menghapus rekaman dari server.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

// ================= GALERI (KURASI FOLDER CASAOS) =================

export async function fetchPublicGalleryAlbums(): Promise<{
  ok: boolean;
  albums: GalleryAlbumView[];
}> {
  try {
    const res = await fetch('/api/media/gallery', { cache: 'no-store' });
    if (!res.ok) return { ok: false, albums: [] };
    const json = (await res.json()) as { ok?: boolean; albums?: GalleryAlbumView[] };
    return { ok: Boolean(json.ok), albums: Array.isArray(json.albums) ? json.albums : [] };
  } catch {
    return { ok: false, albums: [] };
  }
}

export async function fetchAdminGalleryAlbums(): Promise<{
  ok: boolean;
  albums: GalleryAlbumView[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/gallery', {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const parsed = await handleApiResponse<{ albums: GalleryAlbumView[] }>(
      res,
      'Gagal memuat album galeri dari server.'
    );
    if (!parsed.ok) return { ok: false, albums: [], error: parsed.error };
    return { ok: true, albums: parsed.data.albums || [] };
  } catch {
    return { ok: false, albums: [], error: 'Server tidak terjangkau.' };
  }
}

export async function createGalleryAlbum(payload: {
  title: string;
  category: GalleryAlbumCategory;
  date: string;
  description: string;
}): Promise<{ ok: boolean; album?: GalleryAlbumView; error?: string }> {
  try {
    const res = await fetch('/api/admin/gallery/albums', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const parsed = await handleApiResponse<{ album: GalleryAlbumView }>(
      res,
      'Gagal membuat folder kegiatan.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, album: parsed.data.album };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function deleteGalleryAlbum(
  albumId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/gallery/albums/${encodeURIComponent(albumId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(false),
    });
    const parsed = await handleApiResponse<{ ok: true }>(res, 'Gagal menghapus album kegiatan.');
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function uploadGalleryTempFile(
  albumId: string,
  file: File | Blob,
  fileName: string,
  onProgress?: (percent: number) => void
): Promise<{ ok: boolean; fileName?: string; error?: string }> {
  const res = await streamUploadWithProgress<{ fileName: string }>(
    `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/upload`,
    file,
    fileName,
    onProgress
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, fileName: res.data.fileName };
}

export async function promoteGalleryFiles(
  albumId: string,
  fileNames: string[]
): Promise<{ ok: boolean; moved?: string[]; error?: string }> {
  try {
    const res = await fetch(
      `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/promote`,
      {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ fileNames }),
      }
    );
    const parsed = await handleApiResponse<{ moved: string[] }>(
      res,
      'Gagal memindahkan file ke folder upload permanen.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, moved: parsed.data.moved };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function demoteGalleryFiles(
  albumId: string,
  fileNames: string[]
): Promise<{ ok: boolean; moved?: string[]; error?: string }> {
  try {
    const res = await fetch(
      `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/demote`,
      {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ fileNames }),
      }
    );
    const parsed = await handleApiResponse<{ moved: string[] }>(
      res,
      'Gagal menurunkan file ke arsip sementara.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, moved: parsed.data.moved };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function deleteGalleryFiles(
  albumId: string,
  bucket: 'temp' | 'published',
  fileNames: string[]
): Promise<{ ok: boolean; deleted?: string[]; error?: string }> {
  try {
    const res = await fetch(
      `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/delete-files`,
      {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ bucket, fileNames }),
      }
    );
    const parsed = await handleApiResponse<{ deleted: string[] }>(
      res,
      'Gagal menghapus berkas galeri.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, deleted: parsed.data.deleted };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function addGalleryYouTubeVideo(
  albumId: string,
  payload: { url: string; title: string }
): Promise<{ ok: boolean; video?: GalleryYouTubeVideo; error?: string }> {
  try {
    const res = await fetch(
      `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/youtube`,
      {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      }
    );
    const parsed = await handleApiResponse<{ video: GalleryYouTubeVideo }>(
      res,
      'Gagal menambahkan tautan YouTube.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, video: parsed.data.video };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function removeGalleryYouTubeVideo(
  albumId: string,
  videoId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `/api/admin/gallery/albums/${encodeURIComponent(albumId)}/youtube/${encodeURIComponent(videoId)}`,
      {
        method: 'DELETE',
        headers: getAuthHeaders(false),
      }
    );
    const parsed = await handleApiResponse<{ ok: true }>(
      res,
      'Gagal menghapus tautan YouTube.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

// ================= STORAGE MONITOR & CLEANUP =================

export async function fetchCasaOsStorageSummary(): Promise<{
  ok: boolean;
  storage?: CasaOsStorageSummary;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/storage', {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const parsed = await handleApiResponse<{ storage: CasaOsStorageSummary }>(
      res,
      'Gagal membaca informasi penyimpanan CasaOS.'
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, storage: parsed.data.storage };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

export async function runManualGalleryCleanup(): Promise<{
  ok: boolean;
  result?: CleanupLogEntry;
  storage?: CasaOsStorageSummary;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/gallery/cleanup', {
      method: 'POST',
      headers: getAuthHeaders(false),
    });
    const parsed = await handleApiResponse<{
      result: CleanupLogEntry;
      storage: CasaOsStorageSummary;
    }>(res, 'Gagal menjalankan pembersihan 6 bulan.');
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, result: parsed.data.result, storage: parsed.data.storage };
  } catch {
    return { ok: false, error: 'Server tidak terjangkau.' };
  }
}

/**
 * Fetches protected temporary media files (`semua foto`) with Authorization and x-media-token headers
 * and returns a local object URL (remember to revoke on unmount).
 */
export async function fetchProtectedMediaBlobUrl(url: string): Promise<string | null> {
  const token = getServerBearerToken();
  if (!token) return null;
  try {
    const res = await fetch(url, {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    if (res.status === 401) {
      notifyUnauthorized();
      return null;
    }
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
