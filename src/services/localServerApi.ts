import { PortalDataState, PrayerRequest, ServiceRequestLog } from '../types/church';
import { SubmitPrayerInput } from './prayerBoxService';

// Stored strictly in JS memory — never persisted in localStorage/sessionStorage
let serverBearerToken: string | null = null;

export interface ServerAuthStatus {
  online: boolean;
  envConfigured: boolean;
  claimed: boolean;
  ready: boolean;
}

export interface ServerUploadItem {
  fileName: string;
  size: number;
  updatedAt: string;
  url: string;
}

export function getServerBearerToken(): string | null {
  return serverBearerToken;
}

export function clearServerBearerToken(): void {
  serverBearerToken = null;
}

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (serverBearerToken) {
    headers.Authorization = `Bearer ${serverBearerToken}`;
  }
  return headers;
}

export async function fetchServerAuthStatus(): Promise<ServerAuthStatus> {
  try {
    const res = await fetch('/api/auth/status', { cache: 'no-store' });
    if (!res.ok) {
      return { online: false, envConfigured: false, claimed: false, ready: false };
    }
    const json = (await res.json()) as {
      envConfigured?: boolean;
      claimed?: boolean;
      ready?: boolean;
    };
    return {
      online: true,
      envConfigured: Boolean(json.envConfigured),
      claimed: Boolean(json.claimed),
      ready: Boolean(json.ready),
    };
  } catch {
    return { online: false, envConfigured: false, claimed: false, ready: false };
  }
}

export async function claimServerAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
    if (!res.ok || !json.ok || !json.token) {
      return { ok: false, error: json.error || 'Gagal mengaktivasi penyimpanan server.' };
    }
    serverBearerToken = json.token;
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server lokal tidak terjangkau.' };
  }
}

export async function loginServerAdmin(
  username: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
    if (!res.ok || !json.ok || !json.token) {
      return { ok: false, error: json.error || 'Sandi server tidak sesuai.' };
    }
    serverBearerToken = json.token;
    return { ok: true };
  } catch {
    return { ok: false, error: 'Server lokal tidak terjangkau.' };
  }
}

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
): Promise<{ ok: boolean; error?: string }> {
  if (!serverBearerToken) {
    return { ok: false, error: 'Belum terautentikasi ke server.' };
  }
  try {
    const res = await fetch('/api/portal', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(portalData),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      if (res.status === 401) {
        serverBearerToken = null;
      }
      return { ok: false, error: json.error || 'Gagal menyimpan data ke server.' };
    }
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
  if (!serverBearerToken) {
    return { ok: false, error: 'Silakan masuk/aktivasi server terlebih dahulu.' };
  }
  try {
    const base64Data = await readFileAsDataUrl(file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      url?: string;
      fileName?: string;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.url) {
      return { ok: false, error: json.error || 'Gagal mengunggah berkas ke CasaOS.' };
    }
    return { ok: true, url: json.url, fileName: json.fileName };
  } catch {
    return { ok: false, error: 'Koneksi ke server CasaOS terputus saat mengunggah.' };
  }
}

export async function listServerUploads(): Promise<ServerUploadItem[]> {
  if (!serverBearerToken) return [];
  try {
    const res = await fetch('/api/uploads', { headers: authHeaders() });
    if (!res.ok) return [];
    const json = (await res.json()) as { ok?: boolean; files?: ServerUploadItem[] };
    return Array.isArray(json.files) ? json.files : [];
  } catch {
    return [];
  }
}
