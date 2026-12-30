import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Music,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { useBibleDatabase } from '../hooks/useBibleDatabase';
import { useKidungDatabase } from '../hooks/useKidungDatabase';
import { useGoogleSheetsSync } from '../hooks/useGoogleSheetsSync';
import { PWAInstallButton } from '../components/PWAComponents';

export const PengaturanPage: React.FC = () => {
  const {
    data,
    updateData,
    resetDemoData,
    logActivity,
    setRoute,
    currentUserRole,
    currentUsername,
    focusAdminLogin,
    closeMenuSheet,
    loginAdmin,
    logoutAdmin,
    sessionExpiredMessage,
    clearSessionExpired,
    serverStatus,
    claimCasaOsStorage,
    resetServerUserPassword,
    googleUser,
    isGoogleConnected,
    isSyncingWorkspace,
    workspaceNotice,
    clearWorkspaceNotice,
    connectGoogleWorkspace,
    disconnectGoogleWorkspace,
    syncNowToWorkspace,
  } = usePortal();

  const {
    dbStats: bibleDbStats,
    isDownloadingFull: isDownloadingBible,
    downloadProgress: bibleProgress,
    isOnline,
    downloadFullOffline: downloadBibleOffline,
    resetBibleOfflineDb,
  } = useBibleDatabase();

  const {
    stats: kidungStats,
    hymns: kidungHymns,
    isDownloading: isDownloadingKidung,
    downloadFullPack: downloadKidungPack,
  } = useKidungDatabase();

  const {
    isSyncingAll: isSyncingSheets,
    offlineCache: sheetsCache,
    syncAllConfiguredSheets,
    restoreFromOfflineCache,
  } = useGoogleSheetsSync();

  const [showLoginForm, setShowLoginForm] = useState(Boolean(focusAdminLogin));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [claimPasscode, setClaimPasscode] = useState('');
  const [claimMultiPasscode, setClaimMultiPasscode] = useState('');
  const [claimLoading, setClaimLoading] = useState(false);

  const [showAccountPasswords, setShowAccountPasswords] = useState(false);
  const [passAdmin1, setPassAdmin1] = useState('');
  const [passAdmin2, setPassAdmin2] = useState('');
  const [passMultimedia, setPassMultimedia] = useState('');

  const [confirmBibleReset, setConfirmBibleReset] = useState(false);
  const [confirmDemoReset, setConfirmDemoReset] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (focusAdminLogin) {
      setShowLoginForm(true);
    }
  }, [focusAdminLogin]);

  const showToast = (msg: string) => {
    setSettingsFeedback(msg);
    window.setTimeout(() => {
      setSettingsFeedback((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const isAdminLoggedIn = currentUserRole !== null && currentUserRole !== 'jemaat';
  const isSuperUser = currentUserRole === 'superuser';
  const roleLabel =
    currentUserRole === 'superuser'
      ? 'Super User · Majelis'
      : currentUserRole === 'admin1'
      ? 'Admin 1 · Sekretaris'
      : currentUserRole === 'admin2'
      ? 'Admin 2 · Ibadah'
      : currentUserRole === 'multimedia'
      ? 'Tim Multimedia · Galeri & Audio'
      : currentUsername
      ? 'Warga Jemaat'
      : 'Akses Terbuka · Umum';

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await loginAdmin(username, password);
      if (!res.ok) {
        setLoginError(res.message);
        return;
      }
      setUsername('');
      setPassword('');
      setShowLoginForm(false);
      closeMenuSheet();
      clearSessionExpired();
    } finally {
      setLoginLoading(false);
    }
  };

  const handleInitialClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (claimPasscode.trim().length < 6) {
      setLoginError('Sandi aktivasi Super User minimal 6 karakter.');
      return;
    }
    setClaimLoading(true);
    const res = await claimCasaOsStorage(
      claimPasscode.trim(),
      claimMultiPasscode.trim().length >= 6 ? claimMultiPasscode.trim() : undefined
    );
    setClaimLoading(false);
    if (!res.ok) {
      setLoginError(res.error || 'Gagal mengaktivasi akun admin server.');
      return;
    }
    setClaimPasscode('');
    setClaimMultiPasscode('');
    setShowLoginForm(false);
    closeMenuSheet();
  };

  const handleResetAdminPassword = async (
    targetUsername: 'admin1' | 'admin2' | 'multimedia',
    nextPass: string
  ) => {
    const clean = nextPass.trim();
    if (clean.length < 6) {
      showToast('Kata sandi baru server minimal 6 karakter.');
      return;
    }
    const res = await resetServerUserPassword(targetUsername, clean);
    if (!res.ok) {
      showToast(res.error || `Gagal memperbarui sandi ${targetUsername} di server.`);
      return;
    }
    if (targetUsername === 'admin1') setPassAdmin1('');
    if (targetUsername === 'admin2') setPassAdmin2('');
    if (targetUsername === 'multimedia') setPassMultimedia('');
    showToast(`Kata sandi ${targetUsername} berhasil disinkronkan ke server.`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Page Header */}
      <div className="flex items-center gap-3 rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#7F1D1D]/10 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300">
          <Settings className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-stone-900 dark:text-stone-100 sm:text-xl">
            Pengaturan
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Kelola akun admin, data offline, pemasangan aplikasi, dan sinkronisasi server
          </p>
        </div>
      </div>

      {(settingsFeedback || workspaceNotice) && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{settingsFeedback || workspaceNotice}</span>
          </span>
          {workspaceNotice && !settingsFeedback && (
            <button
              type="button"
              onClick={clearWorkspaceNotice}
              className="text-emerald-700 hover:opacity-75 dark:text-emerald-300 cursor-pointer"
              aria-label="Tutup pemberitahuan"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 1. AKUN & AKSES ADMIN */}
      <section className="space-y-2">
        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Akun &amp; Akses Admin
        </p>
        <div className="rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                  isAdminLoggedIn
                    ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
                    : 'bg-[#7F1D1D]/10 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300'
                }`}
              >
                {isAdminLoggedIn ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <User className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                  {currentUsername || 'Mode Jemaat'}
                </p>
                <p className="truncate text-xs text-stone-500 dark:text-stone-400">
                  {roleLabel}
                </p>
              </div>
            </div>

            {currentUsername ? (
              <button
                type="button"
                onClick={logoutAdmin}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 cursor-pointer shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowLoginForm((prev) => !prev);
                  setLoginError(null);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#7F1D1D] px-4 text-xs font-semibold text-white hover:bg-[#68151B] active:scale-[0.98] transition-all cursor-pointer shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{showLoginForm ? 'Tutup' : 'Login Admin'}</span>
              </button>
            )}
          </div>

          {isAdminLoggedIn && (
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
              className="mt-4 flex min-h-[44px] w-full items-center justify-between rounded-full bg-[#7F1D1D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#68151B] active:scale-[0.99] transition-all cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                <span>Buka Dashboard Majelis (Edit Data)</span>
              </span>
              <ChevronRight className="h-4 w-4 opacity-80" />
            </button>
          )}

          {/* Inline Admin Login / Initial Claim Form */}
          {!isAdminLoggedIn && showLoginForm && (
            <div className="mt-4 space-y-3 border-t border-stone-100 pt-4 dark:border-stone-800">
              {sessionExpiredMessage && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <p className="font-medium leading-relaxed">{sessionExpiredMessage}</p>
                </div>
              )}

              {serverStatus.online && !serverStatus.ready ? (
                <form onSubmit={handleInitialClaimSubmit} className="space-y-3">
                  <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <p className="font-bold">Aktivasi Pertama Server CasaOS</p>
                    <p className="mt-0.5 leading-relaxed opacity-90">
                      Buat kata sandi awal untuk <strong>superuser</strong> (dan opsional{' '}
                      <strong>multimedia</strong>) yang akan disimpan terenkripsi di{' '}
                      <code>data/admin-users.json</code>.
                    </p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Sandi Awal Super User (min. 6 karakter) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={claimPasscode}
                      onChange={(e) => setClaimPasscode(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="mt-1 h-11 w-full rounded-2xl bg-[#F4F6F9] px-4 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7F1D1D] dark:bg-[#1E232D] dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Sandi Awal Tim Multimedia (opsional, min. 6 karakter)
                    </label>
                    <input
                      type="password"
                      value={claimMultiPasscode}
                      onChange={(e) => setClaimMultiPasscode(e.target.value)}
                      placeholder="Bisa diatur nanti oleh Super User"
                      className="mt-1 h-11 w-full rounded-2xl bg-[#F4F6F9] px-4 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7F1D1D] dark:bg-[#1E232D] dark:text-stone-100"
                    />
                  </div>
                  {loginError && (
                    <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <p className="font-medium leading-relaxed">{loginError}</p>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={claimLoading}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#7F1D1D] text-xs font-semibold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {claimLoading ? 'Mengaktivasi...' : 'Aktifkan Server & Masuk'}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminLoginSubmit} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      Masuk Pengurus / Tim Multimedia
                    </p>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      Verifikasi Server
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-admin-username"
                      className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300"
                    >
                      Username (superuser / admin1 / admin2 / multimedia)
                    </label>
                    <div className="relative mt-1">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="settings-admin-username"
                        type="text"
                        required
                        autoComplete="username"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          if (loginError) setLoginError(null);
                        }}
                        placeholder="Masukkan username"
                        className="h-11 w-full rounded-2xl bg-[#F4F6F9] pl-10 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7F1D1D] dark:bg-[#1E232D] dark:text-stone-100 dark:focus:ring-amber-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-admin-password"
                      className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="settings-admin-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (loginError) setLoginError(null);
                        }}
                        placeholder="Masukkan kata sandi"
                        className="h-11 w-full rounded-2xl bg-[#F4F6F9] pl-10 pr-11 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7F1D1D] dark:bg-[#1E232D] dark:text-stone-100 dark:focus:ring-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-700 dark:hover:text-stone-200 cursor-pointer"
                        aria-label={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {loginError && (
                    <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <p className="font-medium leading-relaxed">{loginError}</p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#7F1D1D] text-xs font-semibold text-white hover:bg-[#68151B] active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>
                      {loginLoading ? 'Memverifikasi ke Server...' : 'Masuk & Buka Dashboard'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Pengaturan Sandi Admin & Reset Data Lokal (Super User only) */}
          {isSuperUser && (
            <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-4 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setShowAccountPasswords((p) => !p)}
                className="flex w-full items-center justify-between rounded-xl bg-[#F4F6F9] px-3.5 py-2.5 text-left text-xs font-semibold text-stone-800 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#7F1D1D] dark:text-amber-400" />
                  <span>Kelola Kata Sandi Admin &amp; Multimedia (Server)</span>
                </span>
                <ChevronRight
                  className={`h-4 w-4 transition-transform ${
                    showAccountPasswords ? 'rotate-90' : ''
                  }`}
                />
              </button>

              {showAccountPasswords && (
                <div className="space-y-3 rounded-xl bg-[#F4F6F9] p-3.5 dark:bg-[#1E232D]">
                  {(['admin1', 'admin2', 'multimedia'] as const).map((uname) => {
                    const val =
                      uname === 'admin1'
                        ? passAdmin1
                        : uname === 'admin2'
                        ? passAdmin2
                        : passMultimedia;
                    const setVal =
                      uname === 'admin1'
                        ? setPassAdmin1
                        : uname === 'admin2'
                        ? setPassAdmin2
                        : setPassMultimedia;
                    const label =
                      uname === 'admin1'
                        ? 'Admin 1 (Sekretaris)'
                        : uname === 'admin2'
                        ? 'Admin 2 (Ibadah)'
                        : 'Tim Multimedia (Galeri & Khotbah)';
                    return (
                      <div key={uname} className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                          {label}
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            value={val}
                            onChange={(e) => setVal(e.target.value)}
                            placeholder={`Sandi baru ${uname} (min. 6)...`}
                            className="h-9 flex-1 rounded-xl bg-white px-3 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#7F1D1D] dark:bg-[#161A22] dark:text-stone-100"
                          />
                          <button
                            type="button"
                            onClick={() => void handleResetAdminPassword(uname, val)}
                            className="rounded-xl bg-[#7F1D1D] px-3 text-xs font-semibold text-white hover:bg-[#68151B] cursor-pointer"
                          >
                            Simpan
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="border-t border-stone-200/70 pt-3 dark:border-stone-800">
                    {!confirmDemoReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDemoReset(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Pulihkan Data Awal Portal (LocalStorage)</span>
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-2.5 text-xs dark:bg-red-950/40">
                        <span className="font-medium text-red-800 dark:text-red-200">
                          Kembalikan semua data lokal ke awal?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDemoReset(false)}
                            className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              resetDemoData();
                              setConfirmDemoReset(false);
                              showToast('Data awal portal berhasil dipulihkan.');
                            }}
                            className="rounded-full bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Pulihkan
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. PENYIMPANAN OFFLINE & APLIKASI */}
      <section className="space-y-2">
        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Penyimpanan Offline &amp; Aplikasi
        </p>
        <div className="divide-y divide-stone-100 rounded-[24px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:divide-stone-800 dark:bg-[#161A22]">
          {/* Alkitab Offline */}
          <div className="space-y-2.5 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                  <BookOpen className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-stone-900 dark:text-stone-100 sm:text-sm">
                    Alkitab Offline (66 Kitab)
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Tersimpan {bibleDbStats.cachedChaptersCount.toLocaleString('id-ID')} /{' '}
                    {bibleDbStats.totalCanonicalChapters.toLocaleString('id-ID')} pasal
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isDownloadingBible || !isOnline}
                  onClick={async () => {
                    const res = await downloadBibleOffline();
                    if (res) {
                      logActivity({
                        category: 'Sinkronisasi',
                        action: 'Unduh Database Alkitab Offline',
                        detail: `${res.chaptersSaved} pasal disimpan ke IndexedDB melalui Pengaturan.`,
                      });
                      showToast(`Alkitab offline (${res.chaptersSaved} pasal) siap digunakan.`);
                    }
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#7F1D1D] px-3.5 text-[11px] font-semibold text-white hover:bg-[#68151B] disabled:opacity-45 cursor-pointer"
                >
                  <Download
                    className={`h-3.5 w-3.5 ${isDownloadingBible ? 'animate-bounce' : ''}`}
                  />
                  <span>{bibleDbStats.isFullOfflineReady ? 'Perbarui' : 'Unduh'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBibleReset((prev) => !prev)}
                  className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#F4F6F9] text-stone-600 hover:bg-red-50 hover:text-red-700 dark:bg-[#1E232D] dark:text-stone-300 cursor-pointer"
                  title="Reset Cache Alkitab"
                  aria-label="Reset Cache Alkitab"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {bibleProgress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-300">
                  <span>{bibleProgress.detail}</span>
                  <span className="font-tabular font-bold">{bibleProgress.percent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#1E232D]">
                  <div
                    className="h-full rounded-full bg-[#7F1D1D] transition-all dark:bg-amber-400"
                    style={{ width: `${bibleProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {confirmBibleReset && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-2.5 text-xs dark:bg-red-950/40">
                <span className="font-medium text-red-800 dark:text-red-200">
                  Hapus cache unduhan Alkitab?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmBibleReset(false)}
                    className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await resetBibleOfflineDb();
                      setConfirmBibleReset(false);
                      showToast('Cache offline Alkitab telah direset.');
                    }}
                    className="rounded-full bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Kidung Pujian Offline */}
          <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300">
                <Music className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 dark:text-stone-100 sm:text-sm">
                  Kidung Pujian Offline
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Tersimpan{' '}
                  {(kidungStats?.cachedHymnsCount ?? kidungHymns.length).toLocaleString(
                    'id-ID'
                  )}{' '}
                  lagu (KJ, PKJ, NKB, DSL, NR)
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isDownloadingKidung}
              onClick={async () => {
                const count = await downloadKidungPack();
                if (count > 0) {
                  showToast(
                    `${count.toLocaleString('id-ID')} lagu Kidung Pujian disimpan untuk akses offline.`
                  );
                }
              }}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-[#F4F6F9] px-3.5 text-[11px] font-semibold text-stone-800 hover:bg-stone-200 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
            >
              <Download
                className={`h-3.5 w-3.5 ${isDownloadingKidung ? 'animate-bounce' : ''}`}
              />
              <span>
                {isDownloadingKidung
                  ? 'Menyimpan...'
                  : kidungStats?.isOfflineReady
                  ? 'Perbarui'
                  : 'Unduh'}
              </span>
            </button>
          </div>

          {/* Cache Lokal Data Gereja */}
          <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                <Database className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 dark:text-stone-100 sm:text-sm">
                  Cache Lokal Data Gereja
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {sheetsCache.hymns?.data?.length || data.hymns.length} lagu ·{' '}
                  {sheetsCache.statistics?.data?.length || data.statistics.length} unit
                  statistik
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isSyncingSheets}
              onClick={async () => {
                if (isOnline && isGoogleConnected) {
                  const res = await syncAllConfiguredSheets();
                  showToast(
                    `Sinkronisasi selesai (${res.hymnsCount} lagu, ${res.statsCount} unit).`
                  );
                } else {
                  const res = restoreFromOfflineCache();
                  showToast(
                    `Cache lokal dimuat (${res.hymnsCount} lagu, ${res.statsCount} unit).`
                  );
                }
              }}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-[#F4F6F9] px-3.5 text-[11px] font-semibold text-stone-800 hover:bg-stone-200 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncingSheets ? 'animate-spin' : ''}`}
              />
              <span>{isOnline && isGoogleConnected ? 'Sinkronkan' : 'Muat Cache'}</span>
            </button>
          </div>

          {/* Pasang Aplikasi (PWA) */}
          <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 dark:text-stone-100 sm:text-sm">
                  Aplikasi Perangkat (PWA)
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Pasang ke layar utama untuk akses cepat
                </p>
              </div>
            </div>
            <PWAInstallButton compact />
          </div>
        </div>
      </section>

      {/* 3. SINKRONISASI GOOGLE WORKSPACE (KHUSUS SUPER USER) */}
      {isSuperUser && (
        <section className="space-y-2">
          <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Sinkronisasi Google Workspace
          </p>
          <div className="space-y-3 rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                  <Cloud className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-stone-900 dark:text-stone-100 sm:text-sm">
                    {isGoogleConnected
                      ? googleUser?.email || 'Google Terhubung'
                      : 'Google Drive & Sheets'}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    {isGoogleConnected
                      ? 'Siap menyinkronkan cadangan portal'
                      : 'Hubungkan akun Google gereja'}
                  </p>
                </div>
              </div>

              {isGoogleConnected ? (
                <button
                  type="button"
                  onClick={disconnectGoogleWorkspace}
                  className="shrink-0 rounded-full bg-[#F4F6F9] px-3.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-200 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
                >
                  Putuskan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={connectGoogleWorkspace}
                  disabled={isSyncingWorkspace}
                  className="shrink-0 rounded-full bg-[#7F1D1D] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
                >
                  Hubungkan
                </button>
              )}
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#F4F6F9] px-3.5 py-2.5 text-xs font-medium text-stone-800 dark:bg-[#1E232D] dark:text-stone-200">
              <span>Sinkronisasi otomatis saat data diubah</span>
              <input
                type="checkbox"
                checked={data.syncConfig.autoSyncEnabled}
                onChange={(e) =>
                  updateData((prev) => ({
                    ...prev,
                    syncConfig: {
                      ...prev.syncConfig,
                      autoSyncEnabled: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 accent-[#7F1D1D]"
              />
            </label>

            {isGoogleConnected && (
              <button
                type="button"
                disabled={isSyncingWorkspace}
                onClick={syncNowToWorkspace}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full bg-[#F4F6F9] text-xs font-semibold text-stone-800 hover:bg-stone-200 disabled:opacity-50 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncingWorkspace ? 'animate-spin' : ''}`}
                />
                <span>
                  {isSyncingWorkspace
                    ? 'Menyinkronkan...'
                    : 'Sinkronkan Sekarang ke Drive & Sheets'}
                </span>
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
