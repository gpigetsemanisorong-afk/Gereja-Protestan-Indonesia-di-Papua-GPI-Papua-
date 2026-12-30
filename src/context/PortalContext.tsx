import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { INITIAL_PORTAL_DATA } from '../data/initialData';
import { ensureCompleteUnsurLiturgies } from '../data/unsurLiturgiesData';
import {
  ActivityLogCategory,
  ActivityLogEntry,
  CongregationStatRow,
  Hymn,
  PageRoute,
  PortalDataState,
  UserRole,
  WorkspaceSyncConfig,
} from '../types/church';
import {
  createChurchDatabaseSpreadsheet,
  createMasterHymnSpreadsheet,
  fetchDriveImageAsDataUrl,
  fetchMasterHymnSpreadsheetPull,
  getWorkspaceAccessToken,
  initWorkspaceAuth,
  listDriveFolderFiles,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  syncChurchDatabaseToSheets,
  syncDatabaseToDrive,
  syncMasterHymnSpreadsheetPush,
} from '../services/googleWorkspace';
import {
  loadSheetsOfflineCache,
  saveSheetsOfflineCache,
} from '../services/googleSheetsService';
import {
  claimServerAdminPasscode,
  clearServerBearerToken,
  fetchServerAuthStatus,
  fetchServerPortalData,
  getServerBearerToken,
  loginServerAdmin,
  logoutServerAdmin,
  resetServerAdminUserPassword,
  saveServerPortalData,
  ServerAuthStatus,
  subscribeServerUnauthorized,
  verifyServerSession,
} from '../services/localServerApi';

const STORAGE_KEY = 'gpi_getsemani_portal_data_v1';
const THEME_KEY = 'gpi_getsemani_theme_v1';
const FONT_KEY = 'gpi_getsemani_font_scale_v1';
const AUTH_SESSION_KEY = 'gpi_getsemani_admin_session_v1';

export type FontScaleLevel = 0 | 1 | 2 | 3;

export interface LogActivityParams {
  category: ActivityLogCategory;
  action: string;
  detail: string;
  actorOverride?: string;
  roleOverride?: UserRole;
}

interface PortalContextValue {
  data: PortalDataState;
  updateData: (updater: (prev: PortalDataState) => PortalDataState) => void;
  resetDemoData: () => void;
  logActivity: (params: LogActivityParams) => void;
  clearActivityLogs: () => void;
  route: PageRoute;
  setRoute: (route: PageRoute) => void;
  isDark: boolean;
  toggleDark: () => void;
  fontScale: FontScaleLevel;
  increaseFont: () => void;
  decreaseFont: () => void;
  readingTextClass: string;
  currentUserRole: UserRole | null;
  currentUsername: string | null;
  loginAdmin: (username: string, password: string) => Promise<{ ok: boolean; message: string }>;
  loginDemo: (username: 'jemaat') => void;
  logoutAdmin: () => void;
  sessionExpiredMessage: string | null;
  clearSessionExpired: () => void;
  isVerifyingSession: boolean;
  menuOpen: boolean;
  focusAdminLogin: boolean;
  openMenuSheet: (focusLogin?: boolean) => void;
  closeMenuSheet: () => void;
  // Google Workspace
  googleUser: User | null;
  isGoogleConnected: boolean;
  isSyncingWorkspace: boolean;
  workspaceNotice: string | null;
  clearWorkspaceNotice: () => void;
  connectGoogleWorkspace: () => Promise<void>;
  disconnectGoogleWorkspace: () => Promise<void>;
  syncNowToWorkspace: () => Promise<void>;
  provisionChurchSpreadsheet: () => Promise<void>;
  provisionMasterHymnSpreadsheet: () => Promise<void>;
  pullFromMasterHymnSpreadsheet: () => Promise<number>;
  pushToMasterHymnSpreadsheet: () => Promise<void>;
  applyCachedSheetsData: (payload: {
    hymns?: Hymn[];
    statistics?: CongregationStatRow[];
    syncPatch?: Partial<WorkspaceSyncConfig>;
  }) => void;
  refreshLogoFromDrive: () => Promise<void>;
  // CasaOS / Local Server Storage
  serverStatus: ServerAuthStatus;
  isServerAuthenticated: boolean;
  serverSaveState: 'idle' | 'saving' | 'saved' | 'local-only' | 'error';
  serverSaveError: string | null;
  lastSavedAt: string | null;
  claimCasaOsStorage: (
    passcode: string,
    multimediaPasscode?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  unlockCasaOsStorage: (password: string) => Promise<{ ok: boolean; error?: string }>;
  resetServerUserPassword: (
    username: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  saveNowToCasaOs: () => Promise<{ ok: boolean; error?: string }>;
  refreshFromServer: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

function loadStoredData(): PortalDataState {
  const sheetsCache = loadSheetsOfflineCache();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...INITIAL_PORTAL_DATA,
        hymns: sheetsCache.hymns?.data?.length
          ? sheetsCache.hymns.data
          : INITIAL_PORTAL_DATA.hymns,
        statistics: sheetsCache.statistics?.data?.length
          ? sheetsCache.statistics.data
          : INITIAL_PORTAL_DATA.statistics,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PortalDataState>;
    return {
      ...INITIAL_PORTAL_DATA,
      ...parsed,
      profile: {
        ...INITIAL_PORTAL_DATA.profile,
        ...(parsed.profile || {}),
        logoUrl:
          !parsed.profile?.logoUrl || parsed.profile?.logoUrl === '/icon.svg'
            ? INITIAL_PORTAL_DATA.profile.logoUrl
            : parsed.profile.logoUrl,
        weeklyVerse: {
          ...INITIAL_PORTAL_DATA.profile.weeklyVerse,
          ...(parsed.profile?.weeklyVerse || {}),
          imageUrl:
            parsed.profile?.weeklyVerse?.imageUrl ||
            INITIAL_PORTAL_DATA.profile.weeklyVerse.imageUrl,
        },
      },
      syncConfig: {
        ...INITIAL_PORTAL_DATA.syncConfig,
        ...(parsed.syncConfig || {}),
      },
      liturgy: {
        ...INITIAL_PORTAL_DATA.liturgy,
        ...(parsed.liturgy || {}),
      },
      unsurLiturgies: ensureCompleteUnsurLiturgies(
        parsed.unsurLiturgies,
        INITIAL_PORTAL_DATA.unsurLiturgies
      ),
      hymns:
        parsed.hymns && parsed.hymns.length > 0
          ? parsed.hymns
          : sheetsCache.hymns?.data?.length
          ? sheetsCache.hymns.data
          : INITIAL_PORTAL_DATA.hymns,
      statistics:
        parsed.statistics && parsed.statistics.length > 0
          ? parsed.statistics
          : sheetsCache.statistics?.data?.length
          ? sheetsCache.statistics.data
          : INITIAL_PORTAL_DATA.statistics,
      adminAccounts: (() => {
        const base = INITIAL_PORTAL_DATA.adminAccounts;
        if (!parsed.adminAccounts || parsed.adminAccounts.length === 0) return base;
        const merged = [...parsed.adminAccounts];
        base.forEach((b) => {
          if (!merged.some((m) => m.username.toLowerCase() === b.username.toLowerCase())) {
            merged.push(b);
          }
        });
        return merged;
      })(),
      prayerRequests: Array.isArray(parsed.prayerRequests)
        ? parsed.prayerRequests
        : INITIAL_PORTAL_DATA.prayerRequests,
      pastoralWorkPlans:
        parsed.pastoralWorkPlans && parsed.pastoralWorkPlans.length > 0
          ? parsed.pastoralWorkPlans
          : INITIAL_PORTAL_DATA.pastoralWorkPlans,
      pastoralVisitations:
        parsed.pastoralVisitations && parsed.pastoralVisitations.length > 0
          ? parsed.pastoralVisitations
          : INITIAL_PORTAL_DATA.pastoralVisitations,
      ministryLeaders:
        parsed.ministryLeaders && parsed.ministryLeaders.length > 0
          ? parsed.ministryLeaders
          : INITIAL_PORTAL_DATA.ministryLeaders,
      activityLogs: Array.isArray(parsed.activityLogs)
        ? parsed.activityLogs
        : INITIAL_PORTAL_DATA.activityLogs,
    };
  } catch {
    return INITIAL_PORTAL_DATA;
  }
}

const MAX_ACTIVITY_LOGS = 300;

function makeActivityEntry(
  params: LogActivityParams,
  fallbackActor: string | null,
  fallbackRole: UserRole | null
): ActivityLogEntry {
  const role = params.roleOverride || fallbackRole || 'jemaat';
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor: params.actorOverride || fallbackActor || (role === 'jemaat' ? 'Jemaat' : role),
    role,
    category: params.category,
    action: params.action,
    detail: params.detail,
  };
}

export const PortalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<PortalDataState>(() => loadStoredData());
  const [route, setRouteState] = useState<PageRoute>('beranda');

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [fontScale, setFontScale] = useState<FontScaleLevel>(() => {
    try {
      const saved = Number(localStorage.getItem(FONT_KEY));
      if (saved === 0 || saved === 1 || saved === 2 || saved === 3) return saved;
      return 1;
    } catch {
      return 1;
    }
  });

  const [currentUserRole, setCurrentUserRole] = useState<UserRole | null>(() => {
    try {
      const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.role || null;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [currentUsername, setCurrentUsername] = useState<string | null>(() => {
    try {
      const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.username || null;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isGoogleConnected, setIsGoogleConnected] = useState(false);
  const [isSyncingWorkspace, setIsSyncingWorkspace] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [focusAdminLogin, setFocusAdminLogin] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerAuthStatus>({
    online: false,
    envConfigured: false,
    claimed: false,
    ready: false,
  });
  const [isServerAuthenticated, setIsServerAuthenticated] = useState(false);
  const [isVerifyingSession, setIsVerifyingSession] = useState<boolean>(() =>
    Boolean(getServerBearerToken())
  );
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const [serverSaveState, setServerSaveState] = useState<
    'idle' | 'saving' | 'saved' | 'local-only' | 'error'
  >('idle');
  const [serverSaveError, setServerSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const clearSessionExpired = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const dataRef = useRef<PortalDataState>(data);
  dataRef.current = data;
  const hasLocalUnsavedEditsRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const serverSaveTimerRef = useRef<number | null>(null);

  const openMenuSheet = useCallback((focusLogin = false) => {
    setFocusAdminLogin(focusLogin);
    setMenuOpen(false);
    setRouteState('pengaturan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeMenuSheet = useCallback(() => {
    setMenuOpen(false);
    setFocusAdminLogin(false);
  }, []);

  // Apply Dark Mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Persist fontScale & apply global root font-size scaling across the entire app
  useEffect(() => {
    const rootFontSizes: Record<FontScaleLevel, string> = {
      0: '14.5px',
      1: '16px',
      2: '17.5px',
      3: '19px',
    };
    document.documentElement.style.fontSize = rootFontSizes[fontScale];
    try {
      localStorage.setItem(FONT_KEY, String(fontScale));
    } catch {
      // ignore
    }
  }, [fontScale]);

  // Cross-tab real-time localStorage sync
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        setData(loadStoredData());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Firebase Auth listener for Google Workspace OAuth token
  useEffect(() => {
    const unsub = initWorkspaceAuth(
      (user) => {
        setGoogleUser(user);
        setIsGoogleConnected(true);
      },
      (user) => {
        setGoogleUser(user);
        setIsGoogleConnected(false);
      }
    );
    return () => unsub();
  }, []);

  const persistData = useCallback((nextData: PortalDataState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextData));
    } catch {
      try {
        const trimmed: PortalDataState = {
          ...nextData,
          activityLogs: (nextData.activityLogs || []).slice(0, 25),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // ignore quota issues when browser storage is full
      }
    }
  }, []);

  const mergeServerDataIntoState = useCallback(
    (serverData: Partial<PortalDataState>) => {
      setData((prev) => {
        const merged: PortalDataState = {
          ...prev,
          ...serverData,
          profile: {
            ...prev.profile,
            ...(serverData.profile || {}),
            weeklyVerse: {
              ...prev.profile.weeklyVerse,
              ...(serverData.profile?.weeklyVerse || {}),
            },
          },
          syncConfig: {
            ...prev.syncConfig,
            ...(serverData.syncConfig || {}),
          },
          liturgy: {
            ...prev.liturgy,
            ...(serverData.liturgy || {}),
          },
          unsurLiturgies: ensureCompleteUnsurLiturgies(
            serverData.unsurLiturgies ?? prev.unsurLiturgies,
            INITIAL_PORTAL_DATA.unsurLiturgies
          ),
          adminAccounts: prev.adminAccounts,
        };
        dataRef.current = merged;
        persistData(merged);
        return merged;
      });
    },
    [persistData]
  );

  const refreshFromServer = useCallback(async () => {
    const [status, portalRes] = await Promise.all([
      fetchServerAuthStatus(),
      fetchServerPortalData(),
    ]);
    setServerStatus(status);
    if (portalRes.exists && portalRes.data && !hasLocalUnsavedEditsRef.current) {
      mergeServerDataIntoState(portalRes.data);
    }
  }, [mergeServerDataIntoState]);

  // Global 401 listener: force re-login when server rejects/expires session token
  useEffect(() => {
    return subscribeServerUnauthorized((message) => {
      setIsServerAuthenticated(false);
      setSessionExpiredMessage(message);
      setCurrentUserRole(null);
      setCurrentUsername(null);
      try {
        sessionStorage.removeItem(AUTH_SESSION_KEY);
      } catch {
        // ignore
      }
      setServerSaveError(message);
      setServerSaveState('error');
    });
  }, []);

  // Hydrate portal data, auth status & verify active admin token against CasaOS server on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const [status, portalRes] = await Promise.all([
        fetchServerAuthStatus(),
        fetchServerPortalData(),
      ]);
      if (!active) return;
      setServerStatus(status);
      if (portalRes.exists && portalRes.data) {
        mergeServerDataIntoState(portalRes.data);
      }

      const token = getServerBearerToken();
      let savedRole: UserRole | null = null;
      try {
        const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
        if (raw) {
          savedRole = (JSON.parse(raw) as { role?: UserRole }).role || null;
        }
      } catch {
        // ignore
      }

      if (token) {
        setIsVerifyingSession(true);
        const verified = await verifyServerSession();
        if (!active) return;
        setIsVerifyingSession(false);
        if (verified.ok && verified.user) {
          setIsServerAuthenticated(true);
          setSessionExpiredMessage(null);
          setCurrentUserRole(verified.user.role);
          setCurrentUsername(verified.user.username);
          try {
            sessionStorage.setItem(
              AUTH_SESSION_KEY,
              JSON.stringify({ role: verified.user.role, username: verified.user.username })
            );
          } catch {
            // ignore
          }
        } else if (verified.status === 401) {
          setIsServerAuthenticated(false);
          setCurrentUserRole(null);
          setCurrentUsername(null);
          try {
            sessionStorage.removeItem(AUTH_SESSION_KEY);
          } catch {
            // ignore
          }
          setSessionExpiredMessage(
            verified.error || 'Sesi admin berakhir. Silakan login ulang.'
          );
        }
      } else if (savedRole && savedRole !== 'jemaat') {
        // Never allow stale sessionStorage admin state without a valid server token
        setIsVerifyingSession(false);
        setIsServerAuthenticated(false);
        setCurrentUserRole(null);
        setCurrentUsername(null);
        try {
          sessionStorage.removeItem(AUTH_SESSION_KEY);
        } catch {
          // ignore
        }
        setSessionExpiredMessage(
          'Sesi admin sebelumnya tidak lagi aktif. Silakan login ulang melalui server.'
        );
      } else {
        setIsVerifyingSession(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mergeServerDataIntoState]);

  // Keep congregation view fresh when switching back to browser tab or leaving dashboard
  useEffect(() => {
    if (route !== 'dashboard' && !hasLocalUnsavedEditsRef.current) {
      void refreshFromServer();
    }
  }, [route, refreshFromServer]);

  const setRoute = useCallback((nextRoute: PageRoute) => {
    setRouteState(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const performBackgroundSync = useCallback(
    async (latestData: PortalDataState) => {
      const token = getWorkspaceAccessToken();
      if (!token || !latestData.syncConfig.autoSyncEnabled) return;
      try {
        setIsSyncingWorkspace(true);
        const driveRes = await syncDatabaseToDrive(
          latestData,
          latestData.syncConfig.driveBackupFileId || undefined,
          token
        );
        if (latestData.syncConfig.spreadsheetId) {
          await syncChurchDatabaseToSheets(latestData.syncConfig.spreadsheetId, latestData, token);
        }
        if (latestData.syncConfig.masterHymnsSheetId) {
          await syncMasterHymnSpreadsheetPush(
            latestData.syncConfig.masterHymnsSheetId,
            latestData.hymns,
            token
          );
        }
        const curr = dataRef.current;
        const updated: PortalDataState = {
          ...curr,
          syncConfig: {
            ...curr.syncConfig,
            driveBackupFileId: driveRes.fileId,
            lastSyncedAt: new Date().toISOString(),
          },
        };
        dataRef.current = updated;
        persistData(updated);
        setData(updated);
      } catch (err) {
        console.error('Auto-sync error:', err);
      } finally {
        setIsSyncingWorkspace(false);
      }
    },
    [persistData]
  );

  const flushServerSave = useCallback(async (snapshot: PortalDataState) => {
    if (!getServerBearerToken()) {
      hasLocalUnsavedEditsRef.current = true;
      setServerSaveState((prev) => (prev === 'error' ? prev : 'local-only'));
      return;
    }
    setServerSaveState('saving');
    setServerSaveError(null);
    const res = await saveServerPortalData(snapshot);
    if (res.ok) {
      hasLocalUnsavedEditsRef.current = false;
      setServerSaveState('saved');
      setServerSaveError(null);
      setLastSavedAt(new Date().toISOString());
    } else {
      hasLocalUnsavedEditsRef.current = true;
      if (!getServerBearerToken()) {
        setIsServerAuthenticated(false);
      }
      setServerSaveState('error');
      setServerSaveError(res.error || 'Gagal menyimpan perubahan ke server.');
    }
  }, []);

  const updateData = useCallback(
    (updater: (prev: PortalDataState) => PortalDataState) => {
      const next = updater(dataRef.current);
      dataRef.current = next;
      setData(next);
      persistData(next);
      setLastSavedAt(new Date().toISOString());

      if (getServerBearerToken()) {
        setServerSaveState('saving');
        if (serverSaveTimerRef.current) window.clearTimeout(serverSaveTimerRef.current);
        serverSaveTimerRef.current = window.setTimeout(() => {
          void flushServerSave(dataRef.current);
        }, 250);
      } else {
        hasLocalUnsavedEditsRef.current = true;
        setServerSaveState(serverStatus.online ? 'local-only' : 'saved');
      }

      if (getWorkspaceAccessToken() && next.syncConfig.autoSyncEnabled) {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          void performBackgroundSync(dataRef.current);
        }, 1800);
      }
    },
    [flushServerSave, performBackgroundSync, persistData, serverStatus.online]
  );

  const logActivity = useCallback(
    (params: LogActivityParams) => {
      const entry = makeActivityEntry(params, currentUsername, currentUserRole);
      updateData((prev) => ({
        ...prev,
        activityLogs: [entry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
      }));
    },
    [currentUserRole, currentUsername, updateData]
  );

  const clearActivityLogs = useCallback(() => {
    const entry = makeActivityEntry(
      {
        category: 'Sinkronisasi',
        action: 'Bersihkan Riwayat Log Aktivitas',
        detail: 'Riwayat log sebelumnya telah dibersihkan oleh Super User.',
      },
      currentUsername,
      currentUserRole
    );
    updateData((prev) => ({
      ...prev,
      activityLogs: [entry],
    }));
  }, [currentUserRole, currentUsername, updateData]);

  const resetDemoData = useCallback(() => {
    const entry = makeActivityEntry(
      {
        category: 'Akun',
        action: 'Pulihkan Data Awal Portal',
        detail: 'Data LocalStorage dikembalikan ke data awal GPI Getsemani Sorong.',
      },
      currentUsername,
      currentUserRole
    );
    const restored: PortalDataState = {
      ...INITIAL_PORTAL_DATA,
      activityLogs: [entry, ...INITIAL_PORTAL_DATA.activityLogs].slice(0, MAX_ACTIVITY_LOGS),
    };
    persistData(restored);
    setData(restored);
    setWorkspaceNotice('Data contoh jemaat berhasil dipulihkan.');
  }, [currentUserRole, currentUsername, persistData]);

  const toggleDark = useCallback(() => setIsDark((d) => !d), []);

  const increaseFont = useCallback(() => {
    setFontScale((prev) => (prev < 3 ? ((prev + 1) as FontScaleLevel) : prev));
  }, []);

  const decreaseFont = useCallback(() => {
    setFontScale((prev) => (prev > 0 ? ((prev - 1) as FontScaleLevel) : prev));
  }, []);

  const readingTextClass =
    fontScale === 0
      ? 'text-[15px] leading-[1.65]'
      : fontScale === 1
      ? 'text-[17px] leading-[1.75]'
      : fontScale === 2
      ? 'text-[20px] leading-[1.8]'
      : 'text-[23px] leading-[1.85]';

  const loginAdmin = useCallback(
    async (username: string, password: string): Promise<{ ok: boolean; message: string }> => {
      const normalized = username.trim().toLowerCase();
      const trimmedPass = password.trim();
      if (!normalized || !trimmedPass) {
        return { ok: false, message: 'Harap masukkan username dan kata sandi.' };
      }

      // Allow non-admin congregation view if someone explicitly types username "jemaat"
      if (normalized === 'jemaat') {
        setCurrentUserRole('jemaat');
        setCurrentUsername('jemaat');
        setSessionExpiredMessage(null);
        sessionStorage.setItem(
          AUTH_SESSION_KEY,
          JSON.stringify({ role: 'jemaat', username: 'jemaat' })
        );
        setRoute('beranda');
        return { ok: true, message: 'Selamat datang, Warga Jemaat.' };
      }

      // Strictly verify admin/multimedia credentials against backend /api/admin/auth
      const res = await loginServerAdmin(normalized, trimmedPass);
      if (!res.ok || !res.user) {
        return {
          ok: false,
          message: res.error || 'Username atau kata sandi server tidak sesuai.',
        };
      }

      setSessionExpiredMessage(null);
      setIsServerAuthenticated(true);
      setServerSaveError(null);
      setCurrentUserRole(res.user.role);
      setCurrentUsername(res.user.username);
      sessionStorage.setItem(
        AUTH_SESSION_KEY,
        JSON.stringify({ role: res.user.role, username: res.user.username })
      );

      if (res.user.role !== 'multimedia') {
        if (hasLocalUnsavedEditsRef.current) {
          await flushServerSave(dataRef.current);
        } else {
          setServerSaveState('saved');
        }
        logActivity({
          category: 'Autentikasi',
          action: 'Login Server Berhasil',
          detail: `${res.user.displayName} (${res.user.username}) masuk melalui autentikasi server.`,
          actorOverride: res.user.username,
          roleOverride: res.user.role,
        });
      }

      setRoute('dashboard');
      return { ok: true, message: `Selamat datang, ${res.user.displayName}.` };
    },
    [flushServerSave, logActivity, setRoute]
  );

  const loginDemo = useCallback(
    (username: 'jemaat') => {
      if (username !== 'jemaat') return;
      setCurrentUserRole('jemaat');
      setCurrentUsername('jemaat');
      setSessionExpiredMessage(null);
      sessionStorage.setItem(
        AUTH_SESSION_KEY,
        JSON.stringify({ role: 'jemaat', username: 'jemaat' })
      );
      setRoute('beranda');
    },
    [setRoute]
  );

  const logoutAdmin = useCallback(() => {
    const prevUser = currentUsername || 'Pengguna';
    const prevRole = currentUserRole;
    if (prevRole && prevRole !== 'jemaat' && prevRole !== 'multimedia') {
      logActivity({
        category: 'Autentikasi',
        action: 'Logout',
        detail: `Pengguna ${prevUser} keluar dari sesi admin.`,
        actorOverride: prevUser,
        roleOverride: prevRole,
      });
    }
    void logoutServerAdmin();
    clearServerBearerToken();
    setIsServerAuthenticated(false);
    setSessionExpiredMessage(null);
    setCurrentUserRole(null);
    setCurrentUsername(null);
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    setRoute('beranda');
  }, [currentUserRole, currentUsername, logActivity, setRoute]);

  const refreshLogoFromDriveInternal = useCallback(
    async (folderId: string, token: string) => {
      const files = await listDriveFolderFiles(folderId, token);
      const imageFile = files.find((f) => f.mimeType.startsWith('image/'));
      if (imageFile) {
        const dataUrl = await fetchDriveImageAsDataUrl(imageFile.id, token);
        setData((prev) => {
          const next: PortalDataState = {
            ...prev,
            profile: { ...prev.profile, logoUrl: dataUrl },
          };
          persistData(next);
          return next;
        });
        return imageFile.name;
      }
      return null;
    },
    [persistData]
  );

  const connectGoogleWorkspace = useCallback(async () => {
    setIsSyncingWorkspace(true);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setGoogleUser(user);
      setIsGoogleConnected(true);
      let logoMsg = '';
      try {
        const foundLogo = await refreshLogoFromDriveInternal(
          data.profile.logoDriveFolderId,
          accessToken
        );
        if (foundLogo) logoMsg = ` Logo "${foundLogo}" dimuat dari Drive.`;
      } catch {
        // Folder might not be shared with the currently logged-in Google user; keep fallback emblem
      }
      logActivity({
        category: 'Sinkronisasi',
        action: 'Hubungkan Akun Google Workspace',
        detail: `Terhubung dengan akun ${user.email || 'Google'}.${logoMsg}`,
      });
      setWorkspaceNotice(`Terhubung dengan Google (${user.email}).${logoMsg}`);
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error ? err.message : 'Gagal menghubungkan Google Workspace.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [data.profile.logoDriveFolderId, logActivity, refreshLogoFromDriveInternal]);

  const disconnectGoogleWorkspace = useCallback(async () => {
    const email = googleUser?.email || 'Google';
    await signOutGoogleWorkspace();
    setGoogleUser(null);
    setIsGoogleConnected(false);
    logActivity({
      category: 'Sinkronisasi',
      action: 'Putuskan Koneksi Google Workspace',
      detail: `Koneksi akun ${email} diputuskan dari sesi portal.`,
    });
    setWorkspaceNotice('Koneksi Google Drive & Sheets telah diputus.');
  }, [googleUser?.email, logActivity]);

  const syncNowToWorkspace = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Silakan hubungkan akun Google terlebih dahulu.');
      return;
    }
    setIsSyncingWorkspace(true);
    try {
      const syncEntry = makeActivityEntry(
        {
          category: 'Sinkronisasi',
          action: 'Sinkronisasi Manual ke Drive & Sheets',
          detail: `Sinkronisasi database portal (${data.hymns.length} lagu, ${data.statistics.length} unit, ${(data.activityLogs?.length || 0) + 1} log aktivitas).`,
        },
        currentUsername,
        currentUserRole
      );
      const nextLogs = [syncEntry, ...(data.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS);
      const dataWithLog: PortalDataState = { ...data, activityLogs: nextLogs };

      const driveRes = await syncDatabaseToDrive(
        dataWithLog,
        dataWithLog.syncConfig.driveBackupFileId || undefined,
        token
      );
      if (dataWithLog.syncConfig.spreadsheetId) {
        await syncChurchDatabaseToSheets(dataWithLog.syncConfig.spreadsheetId, dataWithLog, token);
      }
      if (dataWithLog.syncConfig.masterHymnsSheetId) {
        await syncMasterHymnSpreadsheetPush(
          dataWithLog.syncConfig.masterHymnsSheetId,
          dataWithLog.hymns,
          token
        );
      }
      const syncedTime = new Date().toISOString();
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          activityLogs: [syncEntry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
          syncConfig: {
            ...prev.syncConfig,
            driveBackupFileId: driveRes.fileId,
            lastSyncedAt: syncedTime,
          },
        };
        persistData(updated);
        return updated;
      });
      setWorkspaceNotice('Data portal & Log Aktivitas berhasil disinkronkan ke Google Drive dan Google Sheets.');
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error ? err.message : 'Sinkronisasi ke Google Workspace gagal.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [currentUserRole, currentUsername, data, persistData]);

  const provisionChurchSpreadsheet = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    setIsSyncingWorkspace(true);
    try {
      const provisionEntry = makeActivityEntry(
        {
          category: 'Sinkronisasi',
          action: 'Buat Spreadsheet Database Portal',
          detail: 'Membuat Google Spreadsheet Database Portal (Statistik, Jadwal, Warta, Keuangan, Nyanyian, Log Aktivitas).',
        },
        currentUsername,
        currentUserRole
      );
      const nextLogs = [provisionEntry, ...(data.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS);
      const dataWithLog: PortalDataState = { ...data, activityLogs: nextLogs };
      const created = await createChurchDatabaseSpreadsheet(dataWithLog, token);
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          activityLogs: [provisionEntry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
          syncConfig: {
            ...prev.syncConfig,
            spreadsheetId: created.spreadsheetId,
            spreadsheetUrl: created.spreadsheetUrl,
            lastSyncedAt: new Date().toISOString(),
          },
        };
        persistData(updated);
        return updated;
      });
      setWorkspaceNotice('Spreadsheet Database Gereja (termasuk tab Log Aktivitas) berhasil dibuat dan disinkronkan.');
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error ? err.message : 'Gagal membuat Spreadsheet Google Sheets.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [currentUserRole, currentUsername, data, persistData]);

  const provisionMasterHymnSpreadsheet = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    setIsSyncingWorkspace(true);
    try {
      const created = await createMasterHymnSpreadsheet(data.hymns, token);
      const entry = makeActivityEntry(
        {
          category: 'Nyanyian',
          action: 'Buat Master Spreadsheet Lagu Rohani',
          detail: `Spreadsheet 5 tab (KJ, NKB, PKJ, DSL, NR) dibuat (${created.spreadsheetId}).`,
        },
        currentUsername,
        currentUserRole
      );
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          activityLogs: [entry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
          syncConfig: {
            ...prev.syncConfig,
            masterHymnsSheetId: created.spreadsheetId,
            masterHymnsSheetUrl: created.spreadsheetUrl,
            lastSyncedAt: new Date().toISOString(),
          },
        };
        persistData(updated);
        return updated;
      });
      setWorkspaceNotice(
        'Master Spreadsheet Lagu Rohani (5 Tab: KJ, NKB, PKJ, DSL, NR) berhasil dibuat dan disinkronkan.'
      );
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error
          ? err.message
          : 'Gagal membuat Master Spreadsheet Lagu Rohani.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [currentUserRole, currentUsername, data.hymns, persistData]);

  const pullFromMasterHymnSpreadsheet = useCallback(async (): Promise<number> => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Silakan masuk dengan Google terlebih dahulu.');
      return 0;
    }
    if (!data.syncConfig.masterHymnsSheetId) {
      setWorkspaceNotice('Belum ada Master Spreadsheet Lagu Rohani yang terhubung.');
      return 0;
    }
    setIsSyncingWorkspace(true);
    try {
      const pulledHymns = await fetchMasterHymnSpreadsheetPull(
        data.syncConfig.masterHymnsSheetId,
        token
      );
      if (pulledHymns.length === 0) {
        setWorkspaceNotice(
          'Tidak ada baris lagu yang ditemukan pada ke-5 tab Master Spreadsheet.'
        );
        return 0;
      }
      const syncedTime = new Date().toISOString();
      saveSheetsOfflineCache({
        hymns: {
          data: pulledHymns,
          spreadsheetId: data.syncConfig.masterHymnsSheetId,
          cachedAt: syncedTime,
        },
      });
      const entry = makeActivityEntry(
        {
          category: 'Nyanyian',
          action: 'Tarik Lagu dari Master Spreadsheet',
          detail: `${pulledHymns.length} lagu disinkronkan dari ke-5 tab Master Spreadsheet ke portal & cache offline.`,
        },
        currentUsername,
        currentUserRole
      );
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          hymns: pulledHymns,
          activityLogs: [entry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: syncedTime,
          },
        };
        persistData(updated);
        return updated;
      });
      setWorkspaceNotice(
        `${pulledHymns.length} lagu berhasil ditarik dari Master Spreadsheet (5 Tab) dan disimpan ke cache offline.`
      );
      return pulledHymns.length;
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error
          ? err.message
          : 'Gagal menarik lagu dari Master Spreadsheet.'
      );
      return 0;
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [currentUserRole, currentUsername, data.syncConfig.masterHymnsSheetId, persistData]);

  const pushToMasterHymnSpreadsheet = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    if (!data.syncConfig.masterHymnsSheetId) {
      setWorkspaceNotice('Belum ada Master Spreadsheet Lagu Rohani yang terhubung.');
      return;
    }
    setIsSyncingWorkspace(true);
    try {
      await syncMasterHymnSpreadsheetPush(
        data.syncConfig.masterHymnsSheetId,
        data.hymns,
        token
      );
      const entry = makeActivityEntry(
        {
          category: 'Nyanyian',
          action: 'Kirim Lagu ke Master Spreadsheet',
          detail: `${data.hymns.length} lagu dikirim ke 5 tab Master Spreadsheet (KJ, NKB, PKJ, DSL, NR).`,
        },
        currentUsername,
        currentUserRole
      );
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          activityLogs: [entry, ...(prev.activityLogs || [])].slice(0, MAX_ACTIVITY_LOGS),
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: new Date().toISOString(),
          },
        };
        persistData(updated);
        return updated;
      });
      setWorkspaceNotice(
        `${data.hymns.length} lagu berhasil disinkronkan ke Master Spreadsheet Lagu Rohani (5 Tab).`
      );
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim lagu ke Master Spreadsheet.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [currentUserRole, currentUsername, data.hymns, data.syncConfig.masterHymnsSheetId, persistData]);

  const refreshLogoFromDrive = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setWorkspaceNotice('Hubungkan akun Google untuk mengambil logo dari folder Drive.');
      return;
    }
    setIsSyncingWorkspace(true);
    try {
      const name = await refreshLogoFromDriveInternal(data.profile.logoDriveFolderId, token);
      if (name) {
        logActivity({
          category: 'Sinkronisasi',
          action: 'Perbarui Logo Gereja dari Drive',
          detail: `Logo "${name}" dimuat ulang dari folder Google Drive.`,
        });
        setWorkspaceNotice(`Logo "${name}" berhasil diperbarui dari Google Drive.`);
      } else {
        setWorkspaceNotice('Tidak ditemukan berkas gambar di folder Drive tersebut.');
      }
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error ? err.message : 'Gagal membaca folder Google Drive.'
      );
    } finally {
      setIsSyncingWorkspace(false);
    }
  }, [data.profile.logoDriveFolderId, logActivity, refreshLogoFromDriveInternal]);

  const applyCachedSheetsData = useCallback(
    (payload: {
      hymns?: Hymn[];
      statistics?: CongregationStatRow[];
      syncPatch?: Partial<WorkspaceSyncConfig>;
    }) => {
      setData((prev) => {
        const updated: PortalDataState = {
          ...prev,
          hymns: payload.hymns ?? prev.hymns,
          statistics: payload.statistics ?? prev.statistics,
          syncConfig: payload.syncPatch
            ? { ...prev.syncConfig, ...payload.syncPatch }
            : prev.syncConfig,
        };
        persistData(updated);
        return updated;
      });
    },
    [persistData]
  );

  const claimCasaOsStorage = useCallback(
    async (passcode: string, multimediaPasscode?: string) => {
      const res = await claimServerAdminPasscode(passcode, multimediaPasscode);
      if (res.ok && res.user) {
        setIsServerAuthenticated(true);
        setSessionExpiredMessage(null);
        setCurrentUserRole(res.user.role);
        setCurrentUsername(res.user.username);
        sessionStorage.setItem(
          AUTH_SESSION_KEY,
          JSON.stringify({ role: res.user.role, username: res.user.username })
        );
        const status = await fetchServerAuthStatus();
        setServerStatus(status);
        await flushServerSave(dataRef.current);
        setWorkspaceNotice(
          'Akun server CasaOS berhasil diaktivasi dan database disimpan.'
        );
        setRoute('dashboard');
      }
      return { ok: res.ok, error: res.error };
    },
    [flushServerSave, setRoute]
  );

  const unlockCasaOsStorage = useCallback(
    async (password: string) => {
      const res = await loginServerAdmin(currentUsername || 'superuser', password);
      if (res.ok) {
        setIsServerAuthenticated(true);
        setSessionExpiredMessage(null);
        if (hasLocalUnsavedEditsRef.current && res.user?.role !== 'multimedia') {
          await flushServerSave(dataRef.current);
        } else {
          const portalRes = await fetchServerPortalData();
          if (!portalRes.exists && res.user?.role !== 'multimedia') {
            await flushServerSave(dataRef.current);
          } else {
            setServerSaveState('saved');
          }
        }
        setWorkspaceNotice('Sesi penyimpanan server CasaOS berhasil dibuka & terverifikasi.');
      }
      return { ok: res.ok, error: res.error };
    },
    [currentUsername, flushServerSave]
  );

  const resetServerUserPassword = useCallback(
    async (username: string, newPassword: string) => {
      const res = await resetServerAdminUserPassword(username, newPassword);
      if (res.ok) {
        logActivity({
          category: 'Akun',
          action: 'Reset Sandi Akun Server',
          detail: `Kata sandi akun "${username}" diperbarui di data/admin-users.json.`,
        });
      }
      return res;
    },
    [logActivity]
  );

  const saveNowToCasaOs = useCallback(async () => {
    setServerSaveState('saving');
    const res = await saveServerPortalData(dataRef.current);
    if (res.ok) {
      hasLocalUnsavedEditsRef.current = false;
      setServerSaveState('saved');
      setServerSaveError(null);
      setLastSavedAt(new Date().toISOString());
      setWorkspaceNotice('Seluruh database portal berhasil disimpan ke penyimpanan server.');
    } else {
      if (!getServerBearerToken()) {
        setIsServerAuthenticated(false);
      }
      setServerSaveState('error');
      setServerSaveError(res.error || 'Gagal menyimpan data ke server.');
    }
    return res;
  }, []);

  return (
    <PortalContext.Provider
      value={{
        data,
        updateData,
        resetDemoData,
        logActivity,
        clearActivityLogs,
        route,
        setRoute,
        isDark,
        toggleDark,
        fontScale,
        increaseFont,
        decreaseFont,
        readingTextClass,
        currentUserRole,
        currentUsername,
        loginAdmin,
        loginDemo,
        logoutAdmin,
        sessionExpiredMessage,
        clearSessionExpired,
        isVerifyingSession,
        menuOpen,
        focusAdminLogin,
        openMenuSheet,
        closeMenuSheet,
        googleUser,
        isGoogleConnected,
        isSyncingWorkspace,
        workspaceNotice,
        clearWorkspaceNotice: () => setWorkspaceNotice(null),
        connectGoogleWorkspace,
        disconnectGoogleWorkspace,
        syncNowToWorkspace,
        provisionChurchSpreadsheet,
        provisionMasterHymnSpreadsheet,
        pullFromMasterHymnSpreadsheet,
        pushToMasterHymnSpreadsheet,
        applyCachedSheetsData,
        refreshLogoFromDrive,
        serverStatus,
        isServerAuthenticated,
        serverSaveState,
        serverSaveError,
        lastSavedAt,
        claimCasaOsStorage,
        unlockCasaOsStorage,
        resetServerUserPassword,
        saveNowToCasaOs,
        refreshFromServer,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
};

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used inside PortalProvider');
  return ctx;
}
