import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { atomicWriteFileSync, readJsonFileSafe } from './storageUtils.ts';

export type AdminRole = 'superuser' | 'admin1' | 'admin2' | 'multimedia';
export type ProtectedArea = 'portal' | 'uploads' | 'sermons' | 'gallery' | 'storage' | 'users';

export interface StoredAdminUser {
  username: string;
  role: AdminRole;
  displayName: string;
  title: string;
  permissionsSummary: string;
  passwordHash: string;
  updatedAt: string;
}

export interface PublicAdminUser {
  username: string;
  role: AdminRole;
  displayName: string;
  title: string;
  permissionsSummary: string;
  hasPassword: boolean;
  updatedAt: string;
}

export interface AdminUsersFile {
  version: number;
  users: StoredAdminUser[];
}

export interface TokenPayload {
  username: string;
  role: AdminRole;
  displayName: string;
  title: string;
  exp: number;
}

export interface LegacyAuthRecord {
  passcodeHash: string;
  claimedAt: string;
}

const DEFAULT_USERS_META: Omit<StoredAdminUser, 'passwordHash' | 'updatedAt'>[] = [
  {
    username: 'superuser',
    role: 'superuser',
    displayName: 'Ketua Majelis / IT',
    title: 'Super User',
    permissionsSummary:
      'Akses penuh seluruh konten, Laporan Keuangan, Data Statistik, Khotbah & Renungan, Galeri, CasaOS/Cloud, dan Reset Sandi Admin.',
  },
  {
    username: 'admin1',
    role: 'admin1',
    displayName: 'Sekretaris Jemaat',
    title: 'Admin 1 (Sekretaris / Warta)',
    permissionsSummary:
      'Mengelola Warta Jemaat, Jadwal Ibadah, Tata Ibadah, Khotbah & Renungan, dan Galeri.',
  },
  {
    username: 'admin2',
    role: 'admin2',
    displayName: 'Urusan Ibadah & Musik',
    title: 'Admin 2 (Urusan Ibadah)',
    permissionsSummary:
      'Mengelola Tata Ibadah Minggu, Jadwal Ibadah, Warta Jemaat, Khotbah & Renungan, dan Galeri.',
  },
  {
    username: 'multimedia',
    role: 'multimedia',
    displayName: 'Tim Multimedia',
    title: 'Admin Multimedia',
    permissionsSummary:
      'Akses khusus mengelola tab Galeri (kurasi folder kegiatan) dan Khotbah & Renungan (unggah audio).',
  },
];

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

export function isValidAdminRole(value: unknown): value is AdminRole {
  return value === 'superuser' || value === 'admin1' || value === 'admin2' || value === 'multimedia';
}

export function canAccessArea(role: AdminRole, area: ProtectedArea): boolean {
  if (role === 'superuser') return true;
  if (area === 'users') return false;
  if (role === 'multimedia') {
    return area === 'gallery' || area === 'sermons' || area === 'storage';
  }
  // admin1 & admin2
  return true;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const mediaHeader = req.headers['x-media-token'];
  if (typeof mediaHeader === 'string' && mediaHeader.trim()) {
    return mediaHeader.trim();
  }
  if (Array.isArray(mediaHeader) && typeof mediaHeader[0] === 'string' && mediaHeader[0].trim()) {
    return mediaHeader[0].trim();
  }
  return null;
}

function getEnvPasswordForRole(username: string): string {
  const envKeyMap: Record<string, string | undefined> = {
    superuser: process.env.SUPERUSER_PASSWORD,
    admin1: process.env.ADMIN1_PASSWORD,
    admin2: process.env.ADMIN2_PASSWORD,
    multimedia: process.env.MULTIMEDIA_PASSWORD,
  };
  return String(envKeyMap[username.toLowerCase()] || '').trim();
}

export interface AuthManagerOptions {
  dataDir: string;
  sessionSecret: string;
  tokenTtlMs?: number;
  getEnvPasscode?: () => string;
  getRoleEnvPassword?: (username: string) => string;
}

export function createAuthManager(options: AuthManagerOptions) {
  const usersFile = path.resolve(options.dataDir, 'admin-users.json');
  const legacyAuthFile = path.resolve(options.dataDir, 'admin-auth.json');
  const tokenTtlMs = options.tokenTtlMs ?? 12 * 60 * 60 * 1000;
  const getEnvPasscode =
    options.getEnvPasscode ?? (() => String(process.env.ADMIN_PASSCODE || '').trim());
  const getRoleEnvPassword = options.getRoleEnvPassword ?? getEnvPasswordForRole;

  function readLegacyRecord(): LegacyAuthRecord | null {
    const parsed = readJsonFileSafe<Partial<LegacyAuthRecord> | null>(legacyAuthFile, null);
    if (parsed && typeof parsed.passcodeHash === 'string' && parsed.passcodeHash.includes(':')) {
      return {
        passcodeHash: parsed.passcodeHash,
        claimedAt:
          typeof parsed.claimedAt === 'string' ? parsed.claimedAt : new Date().toISOString(),
      };
    }
    return null;
  }

  function normalizeUsersList(rawUsers: StoredAdminUser[]): StoredAdminUser[] {
    const byUsername = new Map<string, StoredAdminUser>();
    for (const u of rawUsers) {
      if (u && typeof u.username === 'string' && isValidAdminRole(u.role)) {
        byUsername.set(u.username.toLowerCase(), {
          ...u,
          username: u.username.toLowerCase(),
        });
      }
    }
    const nowIso = new Date().toISOString();
    const merged: StoredAdminUser[] = DEFAULT_USERS_META.map((def) => {
      const existing = byUsername.get(def.username);
      if (existing) {
        return {
          ...def,
          passwordHash: typeof existing.passwordHash === 'string' ? existing.passwordHash : '',
          updatedAt: typeof existing.updatedAt === 'string' ? existing.updatedAt : nowIso,
        };
      }
      return {
        ...def,
        passwordHash: '',
        updatedAt: nowIso,
      };
    });
    // Retain any custom users added later
    for (const [key, val] of byUsername.entries()) {
      if (!DEFAULT_USERS_META.some((d) => d.username === key)) {
        merged.push(val);
      }
    }
    return merged;
  }

  function readUsersStore(): AdminUsersFile {
    const parsed = readJsonFileSafe<Partial<AdminUsersFile> | null>(usersFile, null);
    if (parsed && Array.isArray(parsed.users)) {
      return {
        version: 1,
        users: normalizeUsersList(parsed.users),
      };
    }
    const legacy = readLegacyRecord();
    const users = normalizeUsersList([]);
    if (legacy) {
      const superUser = users.find((u) => u.username === 'superuser');
      if (superUser) {
        superUser.passwordHash = legacy.passcodeHash;
        superUser.updatedAt = legacy.claimedAt;
      }
    }
    return { version: 1, users };
  }

  function writeUsersStore(store: AdminUsersFile): void {
    atomicWriteFileSync(usersFile, JSON.stringify(store, null, 2));
  }

  function ensureStoreSeededFromLegacyIfNeeded(): void {
    if (fs.existsSync(usersFile)) return;
    const legacy = readLegacyRecord();
    if (legacy) {
      const store = readUsersStore();
      writeUsersStore(store);
    }
  }

  function hasAnyConfiguredPassword(): boolean {
    if (getEnvPasscode().length > 0) return true;
    const store = readUsersStore();
    if (store.users.some((u) => u.passwordHash.includes(':'))) return true;
    if (DEFAULT_USERS_META.some((u) => getRoleEnvPassword(u.username).length > 0)) return true;
    return false;
  }

  function getStatus() {
    ensureStoreSeededFromLegacyIfNeeded();
    const envConfigured = getEnvPasscode().length > 0;
    const store = readUsersStore();
    const hasFileHashes = store.users.some((u) => u.passwordHash.includes(':'));
    const hasRoleEnv = DEFAULT_USERS_META.some((u) => getRoleEnvPassword(u.username).length > 0);
    return {
      envConfigured,
      claimed: hasFileHashes,
      ready: envConfigured || hasFileHashes || hasRoleEnv,
      usersCount: store.users.length,
    };
  }

  function createToken(user: Omit<TokenPayload, 'exp'>, nowMs = Date.now()): string {
    const payload: TokenPayload = {
      ...user,
      exp: nowMs + tokenTtlMs,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', options.sessionSecret)
      .update(body)
      .digest('base64url');
    return `${body}.${sig}`;
  }

  function verifyToken(token: string, nowMs = Date.now()): TokenPayload | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    if (!body || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', options.sessionSecret)
      .update(body)
      .digest('base64url');
    if (!constantTimeStringEqual(sig, expectedSig)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(body, 'base64url').toString('utf8')
      ) as Partial<TokenPayload>;
      if (
        typeof parsed.username === 'string' &&
        parsed.username.length > 0 &&
        isValidAdminRole(parsed.role) &&
        typeof parsed.exp === 'number' &&
        parsed.exp > nowMs
      ) {
        return {
          username: parsed.username.toLowerCase(),
          role: parsed.role,
          displayName: typeof parsed.displayName === 'string' ? parsed.displayName : parsed.username,
          title: typeof parsed.title === 'string' ? parsed.title : parsed.role,
          exp: parsed.exp,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  function claimInitialPasscode(
    passcode: string,
    multimediaPasscode?: string
  ): { ok: true; token: string; user: PublicAdminUser } | { ok: false; status: number; error: string } {
    if (getEnvPasscode().length > 0) {
      return {
        ok: false,
        status: 409,
        error: 'Sandi server sudah dikonfigurasi melalui environment variable ADMIN_PASSCODE.',
      };
    }
    const existingStore = readUsersStore();
    if (existingStore.users.some((u) => u.passwordHash.includes(':'))) {
      return {
        ok: false,
        status: 409,
        error: 'Akun admin server sudah pernah diaktivasi sebelumnya.',
      };
    }

    const clean = passcode.trim();
    if (clean.length < 6 || clean.length > 128) {
      return {
        ok: false,
        status: 400,
        error: 'Sandi aktivasi server minimal 6 karakter dan maksimal 128 karakter.',
      };
    }

    const nowIso = new Date().toISOString();
    const nextUsers = existingStore.users.map((u) => {
      if (u.username === 'superuser') {
        return { ...u, passwordHash: hashPassword(clean), updatedAt: nowIso };
      }
      if (u.username === 'multimedia' && multimediaPasscode && multimediaPasscode.trim().length >= 6) {
        return { ...u, passwordHash: hashPassword(multimediaPasscode.trim()), updatedAt: nowIso };
      }
      return u;
    });
    const nextStore: AdminUsersFile = { version: 1, users: nextUsers };
    writeUsersStore(nextStore);

    // Keep legacy admin-auth.json synced for backward compatibility
    atomicWriteFileSync(
      legacyAuthFile,
      JSON.stringify({ passcodeHash: hashPassword(clean), claimedAt: nowIso }, null, 2)
    );

    const su = nextUsers.find((u) => u.username === 'superuser')!;
    const token = createToken({
      username: su.username,
      role: su.role,
      displayName: su.displayName,
      title: su.title,
    });
    return {
      ok: true,
      token,
      user: {
        username: su.username,
        role: su.role,
        displayName: su.displayName,
        title: su.title,
        permissionsSummary: su.permissionsSummary,
        hasPassword: true,
        updatedAt: su.updatedAt,
      },
    };
  }

  function authenticate(
    rawUsername: string,
    rawPassword: string
  ):
    | { ok: true; token: string; user: PublicAdminUser }
    | { ok: false; status: number; error: string } {
    const username = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
    const password = typeof rawPassword === 'string' ? rawPassword.trim() : '';

    if (!username || !password) {
      return { ok: false, status: 400, error: 'Username dan kata sandi wajib diisi.' };
    }

    if (!hasAnyConfiguredPassword()) {
      return {
        ok: false,
        status: 403,
        error:
          'Akun server belum diaktivasi. Silakan buat sandi awal Super User terlebih dahulu.',
      };
    }

    const store = readUsersStore();
    const user = store.users.find((u) => u.username.toLowerCase() === username);
    if (!user) {
      return { ok: false, status: 401, error: 'Username atau kata sandi tidak sesuai.' };
    }

    const envPasscode = getEnvPasscode();
    const roleEnvPassword = getRoleEnvPassword(user.username);

    let matched = false;
    if (user.passwordHash && verifyPasswordHash(password, user.passwordHash)) {
      matched = true;
    } else if (roleEnvPassword && constantTimeStringEqual(password, roleEnvPassword)) {
      matched = true;
    } else if (envPasscode && user.role !== 'multimedia' && constantTimeStringEqual(password, envPasscode)) {
      matched = true;
    } else if (envPasscode && user.role === 'multimedia' && !user.passwordHash && !roleEnvPassword && constantTimeStringEqual(password, envPasscode)) {
      // Allow master ADMIN_PASSCODE to bootstrap multimedia only when no dedicated password is set
      matched = true;
    }

    if (!matched) {
      return { ok: false, status: 401, error: 'Username atau kata sandi tidak sesuai.' };
    }

    const token = createToken({
      username: user.username,
      role: user.role,
      displayName: user.displayName,
      title: user.title,
    });

    return {
      ok: true,
      token,
      user: {
        username: user.username,
        role: user.role,
        displayName: user.displayName,
        title: user.title,
        permissionsSummary: user.permissionsSummary,
        hasPassword: true,
        updatedAt: user.updatedAt,
      },
    };
  }

  function listPublicUsers(): PublicAdminUser[] {
    const store = readUsersStore();
    const envPasscode = getEnvPasscode();
    return store.users.map((u) => ({
      username: u.username,
      role: u.role,
      displayName: u.displayName,
      title: u.title,
      permissionsSummary: u.permissionsSummary,
      hasPassword:
        Boolean(u.passwordHash && u.passwordHash.includes(':')) ||
        Boolean(getRoleEnvPassword(u.username)) ||
        Boolean(envPasscode),
      updatedAt: u.updatedAt,
    }));
  }

  function resetUserPassword(
    rawUsername: string,
    rawNewPassword: string
  ): { ok: true; user: PublicAdminUser } | { ok: false; status: number; error: string } {
    const username = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
    const newPassword = typeof rawNewPassword === 'string' ? rawNewPassword.trim() : '';

    if (!username) {
      return { ok: false, status: 400, error: 'Username tujuan wajib diisi.' };
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return {
        ok: false,
        status: 400,
        error: 'Kata sandi baru minimal 6 karakter dan maksimal 128 karakter.',
      };
    }

    const store = readUsersStore();
    const idx = store.users.findIndex((u) => u.username.toLowerCase() === username);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Akun "${username}" tidak ditemukan.` };
    }

    const nowIso = new Date().toISOString();
    const updated: StoredAdminUser = {
      ...store.users[idx],
      passwordHash: hashPassword(newPassword),
      updatedAt: nowIso,
    };
    const nextUsers = store.users.slice();
    nextUsers[idx] = updated;
    writeUsersStore({ version: 1, users: nextUsers });

    return {
      ok: true,
      user: {
        username: updated.username,
        role: updated.role,
        displayName: updated.displayName,
        title: updated.title,
        permissionsSummary: updated.permissionsSummary,
        hasPassword: true,
        updatedAt: updated.updatedAt,
      },
    };
  }

  return {
    usersFile,
    getStatus,
    claimInitialPasscode,
    authenticate,
    createToken,
    verifyToken,
    listPublicUsers,
    resetUserPassword,
  };
}
