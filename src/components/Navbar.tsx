import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Church,
  Home,
  LogOut,
  Moon,
  Music,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { PageRoute } from '../types/church';
import { ChurchLogo } from './ChurchLogo';

const ROUTE_TITLES: Record<PageRoute, string> = {
  beranda: 'GPI Jemaat Getsemani',
  'tata-ibadah': 'Tata Ibadah',
  'liturgi-unsur': 'Tata Ibadah',
  jadwal: 'Jadwal Ibadah',
  warta: 'Warta Jemaat',
  khotbah: 'Multimedia',
  multimedia: 'Multimedia',
  'alkitab-kidung': 'Alkitab & Kidung Pujian',
  nyanyian: 'Alkitab & Kidung Pujian',
  alkitab: 'Alkitab & Kidung Pujian',
  layanan: 'Kotak Doa & Layanan Jemaat',
  'kotak-doa': 'Kotak Doa & Layanan Jemaat',
  'perangkat-pelayan': 'Perangkat Pelayan Jemaat',
  galeri: 'Multimedia',
  keuangan: 'Laporan Keuangan',
  statistik: 'Data & Statistik',
  profil: 'Profil & Kontak',
  tentang: 'Tentang Aplikasi',
  pengaturan: 'Pengaturan',
  dashboard: 'Dashboard Majelis',
};

const MOBILE_TABS: {
  id: PageRoute | 'menu-sheet';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'tata-ibadah', label: 'Ibadah', icon: Church },
  { id: 'nyanyian', label: 'Kidung', icon: Music },
  { id: 'alkitab', label: 'Alkitab', icon: BookOpen },
  { id: 'menu-sheet', label: 'Pengaturan', icon: Settings },
];

export const AppMenuSheet: React.FC<{
  open: boolean;
  onClose: () => void;
}> = () => null;

export const TopNavbar: React.FC<{ onOpenMenu?: () => void }> = () => {
  const {
    route,
    setRoute,
    isDark,
    toggleDark,
    fontScale,
    increaseFont,
    decreaseFont,
    currentUserRole,
    currentUsername,
    logoutAdmin,
  } = usePortal();

  const isSubPage = route !== 'beranda';
  const currentTitle = ROUTE_TITLES[route] || 'GPI Jemaat Getsemani';
  const isAdminLoggedIn = currentUserRole !== 'jemaat' && currentUserRole !== null;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200/70 bg-[#F4F6F9]/90 backdrop-blur-md dark:border-stone-800/80 dark:bg-[#0D1015]/90 print:hidden">
        {/* Mobile Top App Bar */}
        <div className="flex h-[56px] items-center justify-between gap-2 px-3 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            {isSubPage ? (
              <button
                type="button"
                onClick={() => setRoute('beranda')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-800 active:bg-stone-200/70 dark:text-stone-100 dark:active:bg-stone-800 cursor-pointer"
                aria-label="Kembali ke halaman awal"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="pl-1 shrink-0">
                <ChurchLogo size="sm" />
              </div>
            )}
            <span className="truncate font-display text-sm font-bold tracking-tight text-[#7F1D1D] dark:text-amber-400">
              {currentTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div
              className="flex items-center overflow-hidden rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[#161A22]"
              role="group"
              aria-label="Ukuran Huruf"
            >
              <button
                type="button"
                onClick={decreaseFont}
                disabled={fontScale === 0}
                className="flex h-9 min-w-[34px] items-center justify-center px-2 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Perkecil huruf"
                title="Perkecil huruf"
              >
                A-
              </button>
              <span className="h-4 w-px bg-stone-200 dark:bg-stone-700" />
              <button
                type="button"
                onClick={increaseFont}
                disabled={fontScale === 3}
                className="flex h-9 min-w-[34px] items-center justify-center px-2 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Perbesar huruf"
                title="Perbesar huruf"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={toggleDark}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-stone-700 shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:bg-stone-100 dark:bg-[#161A22] dark:text-amber-400 dark:hover:bg-stone-800 cursor-pointer"
              aria-label={isDark ? 'Aktifkan Tema Terang' : 'Aktifkan Tema Gelap'}
              title={isDark ? 'Tema Terang' : 'Tema Gelap'}
            >
              {isDark ? <Sun className="h-[17px] w-[17px]" /> : <Moon className="h-[17px] w-[17px]" />}
            </button>

            {isAdminLoggedIn && (
              <button
                type="button"
                onClick={() => setRoute('dashboard')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7F1D1D] text-white active:bg-[#68151B] cursor-pointer"
                aria-label="Dashboard Admin"
                title="Dashboard Admin"
              >
                <ShieldCheck className="h-[17px] w-[17px]" />
              </button>
            )}
          </div>
        </div>

        {/* Desktop Minimal Brand + Display Controls Header */}
        <div className="mx-auto hidden h-15 max-w-[1200px] items-center justify-between gap-6 px-6 md:flex">
          {/* Brand Only: Logo + GPI Jemaat Getsemani */}
          <button
            type="button"
            onClick={() => setRoute('beranda')}
            className="flex items-center gap-3 whitespace-nowrap shrink-0 rounded-xl py-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7F1D1D]"
          >
            <ChurchLogo size="sm" />
            <span className="font-display text-lg font-bold tracking-tight text-[#7F1D1D] dark:text-amber-400 whitespace-nowrap shrink-0">
              GPI Jemaat Getsemani
            </span>
          </button>

          {/* Direct Controls: Font Size + Dark/Light Theme (+ Dashboard when logged in) */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex h-9 items-center overflow-hidden rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[#161A22]"
              role="group"
              aria-label="Ukuran Huruf Aplikasi"
            >
              <button
                type="button"
                onClick={decreaseFont}
                disabled={fontScale === 0}
                className="inline-flex h-9 items-center justify-center px-3 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Perkecil huruf aplikasi"
                title="Perkecil huruf"
              >
                A-
              </button>
              <span className="h-4 w-px bg-stone-200 dark:bg-stone-700" />
              <button
                type="button"
                onClick={increaseFont}
                disabled={fontScale === 3}
                className="inline-flex h-9 items-center justify-center px-3 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Perbesar huruf aplikasi"
                title="Perbesar huruf"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={toggleDark}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-stone-800 shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:bg-stone-100 dark:bg-[#161A22] dark:text-stone-100 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={isDark ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Terang</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#7F1D1D]" />
                  <span>Gelap</span>
                </>
              )}
            </button>

            {isAdminLoggedIn ? (
              <button
                type="button"
                onClick={() => setRoute('dashboard')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#7F1D1D] px-3.5 text-xs font-semibold text-white hover:bg-[#68151B] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </button>
            ) : (
              currentUsername && (
                <button
                  type="button"
                  onClick={logoutAdmin}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-stone-700 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-red-50 hover:text-red-700 dark:bg-[#161A22] dark:text-stone-200 dark:hover:bg-red-950/40 dark:hover:text-red-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar</span>
                </button>
              )
            )}
          </div>
        </div>
      </header>
    </>
  );
};

export const MobileBottomNav: React.FC<{
  menuOpen?: boolean;
  onOpenMenu?: () => void;
}> = ({ menuOpen = false, onOpenMenu }) => {
  const { route, setRoute } = usePortal();
  const [internalOpen, setInternalOpen] = useState(false);

  const isDrawerOpen = onOpenMenu ? menuOpen : internalOpen;
  const triggerMenu = onOpenMenu || (() => setInternalOpen(true));

  const isSecondaryRoute =
    route !== 'beranda' &&
    route !== 'tata-ibadah' &&
    route !== 'liturgi-unsur' &&
    route !== 'nyanyian' &&
    route !== 'alkitab';

  return (
    <>
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-stone-200/70 bg-white/95 backdrop-blur-md pb-safe dark:border-stone-800/80 dark:bg-[#161A22]/95"
        aria-label="Navigasi Bawah"
      >
        <div className="grid h-[62px] grid-cols-5 items-center px-1">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active =
              item.id === 'menu-sheet'
                ? isDrawerOpen || isSecondaryRoute
                : !isDrawerOpen && route === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'menu-sheet') {
                    triggerMenu();
                  } else {
                    setRoute(item.id);
                  }
                }}
                className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
              >
                <span
                  className={`flex h-7 w-13 items-center justify-center rounded-full transition-colors ${
                    active
                      ? 'bg-[#7F1D1D]/12 text-[#7F1D1D] dark:bg-amber-400/18 dark:text-amber-300'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  <Icon className={`h-[19px] w-[19px] ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
                </span>
                <span
                  className={`text-[11px] leading-none tracking-tight ${
                    active
                      ? 'font-bold text-[#7F1D1D] dark:text-amber-300'
                      : 'font-medium text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {!onOpenMenu && (
        <AppMenuSheet
          open={internalOpen}
          onClose={() => setInternalOpen(false)}
        />
      )}
    </>
  );
};

export const ReadingToolbar: React.FC<{ title: string; subtitle?: string }> = ({
  title,
  subtitle,
}) => {
  const { isDark, toggleDark, fontScale, increaseFont, decreaseFont } = usePortal();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] print:hidden">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7F1D1D]/10 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300">
          <BookOpen className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
            {title}
          </p>
          {subtitle && (
            <p className="truncate text-xs text-stone-500 dark:text-stone-400">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <div
          className="inline-flex h-9 items-center overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#1E232D]"
          role="group"
          aria-label="Ukuran Huruf"
        >
          <button
            type="button"
            onClick={decreaseFont}
            disabled={fontScale === 0}
            className="inline-flex h-9 items-center justify-center px-2.5 text-xs font-bold text-stone-700 hover:bg-stone-200/70 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-700 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Perkecil huruf"
          >
            A-
          </button>
          <span className="h-4 w-px bg-stone-300/70 dark:bg-stone-700" />
          <button
            type="button"
            onClick={increaseFont}
            disabled={fontScale === 3}
            className="inline-flex h-9 items-center justify-center px-2.5 text-xs font-bold text-stone-700 hover:bg-stone-200/70 disabled:opacity-35 dark:text-stone-200 dark:hover:bg-stone-700 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Perbesar huruf"
          >
            A+
          </button>
        </div>

        <button
          type="button"
          onClick={toggleDark}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#F4F6F9] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700 shrink-0 cursor-pointer"
          aria-label={isDark ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
        >
          {isDark ? (
            <>
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span>Terang</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-[#7F1D1D]" />
              <span>Gelap</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
