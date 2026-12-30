import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  BookOpen,
  BookText,
  CalendarDays,
  Church,
  Clapperboard,
  Download,
  FileText,
  HeartHandshake,
  Info,
  Settings,
  Share2,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { PageRoute } from '../types/church';
import { ShareSheetModal } from '../components/ShareSheetModal';
import { KalenderKegiatanWidget } from '../components/KalenderKegiatanWidget';
import heroSanctuaryImg from '../assets/images/hero_getsemani_sanctuary_1794648269013.jpg';
import {
  buildBibleVerseSharePayload,
  SharePayload,
  triggerWebShare,
} from '../utils/shareUtils';
import { getTodayDailyVerse, getFormattedWitDate } from '../utils/dailyVerse';

const MENU_ITEMS: {
  id: PageRoute;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}[] = [
  {
    id: 'tata-ibadah',
    title: 'Tata Ibadah',
    icon: Church,
    accentClass: 'bg-rose-500/12 text-[#7F1D1D] dark:bg-rose-400/15 dark:text-rose-300',
  },
  {
    id: 'alkitab-kidung',
    title: 'Alkitab & Kidung Pujian',
    icon: BookOpen,
    accentClass: 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  },
  {
    id: 'jadwal',
    title: 'Jadwal',
    icon: CalendarDays,
    accentClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  },
  {
    id: 'warta',
    title: 'Warta',
    icon: FileText,
    accentClass: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300',
  },
  {
    id: 'multimedia',
    title: 'Multimedia',
    icon: Clapperboard,
    accentClass: 'bg-red-500/12 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300',
  },
  {
    id: 'kotak-doa',
    title: 'Kotak Doa & Layanan',
    icon: HeartHandshake,
    accentClass: 'bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300',
  },
  {
    id: 'perangkat-pelayan',
    title: 'Perangkat Pelayan',
    icon: Users,
    accentClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
  },
  {
    id: 'keuangan',
    title: 'Keuangan',
    icon: Wallet,
    accentClass: 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  },
  {
    id: 'statistik',
    title: 'Statistik',
    icon: BarChart3,
    accentClass: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  },
  {
    id: 'profil',
    title: 'Profil',
    icon: Info,
    accentClass: 'bg-stone-500/12 text-stone-700 dark:bg-stone-400/15 dark:text-stone-300',
  },
  {
    id: 'tentang',
    title: 'Tentang',
    icon: BookText,
    accentClass: 'bg-slate-500/12 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300',
  },
  {
    id: 'pengaturan',
    title: 'Pengaturan',
    icon: Settings,
    accentClass: 'bg-stone-500/12 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300',
  },
];

export const BerandaPage: React.FC = () => {
  const { data, setRoute } = usePortal();
  const [heroImgError, setHeroImgError] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    });
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      setShareNotice(
        isInstalled
          ? 'Aplikasi sudah terpasang di perangkat Anda.'
          : 'Cara pasang: Ketuk menu (⋮) di browser Chrome, lalu pilih "Tambahkan ke Layar Utama" atau "Instal Aplikasi".'
      );
      window.setTimeout(() => setShareNotice(null), 6000);
    }
  };

  const handleQuickShare = async (payload: SharePayload, successLabel: string) => {
    const res = await triggerWebShare(payload);
    if (res.status === 'shared') {
      setShareNotice(successLabel);
      window.setTimeout(() => setShareNotice(null), 3000);
    } else if (res.status === 'fallback') {
      setSharePayload(payload);
    }
  };

  const calendarSchedules = React.useMemo(() => {
    const pastoralAsSchedules = (data.pastoralVisitations || []).map((v) => ({
      id: `vis-${v.id}`,
      category: 'Sektor/Unit' as const,
      title: `Kunjungan Pastoral: ${v.familyName}`,
      date: v.scheduledDate,
      time: v.time,
      location: v.address,
      mapsQuery: v.address,
      leader: v.assignedMajelis,
      notes: `Status: ${v.status} | Kebutuhan: ${v.prayerNeed}`,
    }));
    return [...data.schedules, ...pastoralAsSchedules];
  }, [data.schedules, data.pastoralVisitations]);

  return (
    <div className="space-y-6 md:space-y-7">
      {shareNotice && (
        <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {shareNotice}
        </div>
      )}

      {/* Desktop 2-column layout (Left: Hero & 9 Fitur / Right: Kalender Kegiatan) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.45fr_1fr] lg:items-start lg:gap-7">
        {/* LEFT COLUMN */}
        <div className="space-y-6">
          {/* Featured Sanctuary Card (Android Material You Banner) */}
          <section className="relative overflow-hidden rounded-[28px] bg-[#5C1215] text-white shadow-sm">
            {!heroImgError ? (
              <img
                src={heroSanctuaryImg}
                alt="Ruang Ibadah GPI Getsemani Sorong"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="absolute inset-0 h-full w-full object-cover opacity-30"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-br from-[#68151B]/95 via-[#7F1D1D]/85 to-[#330A0C]/95" />

            <div className="relative z-10 p-5 sm:p-7">
              <p className="text-xs font-medium text-amber-300/95">
                {data.profile.synod} · {data.profile.klasis}
              </p>

              <h1 className="mt-2 max-w-xl font-display text-xl font-bold leading-snug text-white text-balance sm:text-2xl lg:text-3xl">
                {data.profile.ministryTheme}
              </h1>

              <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/20 bg-black/25 p-4 sm:p-5 backdrop-blur-xs">
                {data.profile.weeklyVerse.imageUrl && (
                  <img
                    src={data.profile.weeklyVerse.imageUrl}
                    alt="Latar Ayat Minggu Ini"
                    className="absolute inset-0 h-full w-full object-cover opacity-20 pointer-events-none"
                  />
                )}
                <div className="relative z-10">
                  {(() => {
                    const hasWeeklyVerse = Boolean(
                      data.profile.weeklyVerse?.ref?.trim() &&
                        data.profile.weeklyVerse?.text?.trim()
                    );
                    const activeVerse = hasWeeklyVerse
                      ? data.profile.weeklyVerse
                      : getTodayDailyVerse();
                    return (
                      <>
                        <p className="text-xs font-semibold text-amber-300">
                          {hasWeeklyVerse ? 'Ayat Minggu Ini' : 'Ayat Harian'} ·{' '}
                          {getFormattedWitDate()} · {activeVerse.ref}
                        </p>
                        <p className="mt-1 font-reading text-sm leading-relaxed text-stone-100 sm:text-[15px]">
                          {activeVerse.text}
                        </p>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Ringkasan Ibadah Minggu Terkini */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-xs">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    {data.liturgy.sundayName} · {data.liturgy.date}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-white">
                    Tema: {data.liturgy.theme}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-200/90">
                    Bacaan: {data.liturgy.scriptureReading} · Pelayan Firman:{' '}
                    {data.liturgy.preacher}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('tata-ibadah')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer shrink-0"
                >
                  <Church className="h-3.5 w-3.5 text-amber-300" />
                  <span>Buka Tata Ibadah</span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const hasWeeklyVerse = Boolean(
                      data.profile.weeklyVerse?.ref?.trim() &&
                        data.profile.weeklyVerse?.text?.trim()
                    );
                    const activeVerse = hasWeeklyVerse
                      ? data.profile.weeklyVerse
                      : getTodayDailyVerse();
                    void handleQuickShare(
                      buildBibleVerseSharePayload(
                        activeVerse.ref,
                        activeVerse.text,
                        data.profile.name,
                        data.profile.weeklyVerse.imageUrl
                      ),
                      `Ayat ${activeVerse.ref} siap dibagikan.`
                    );
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 text-xs font-bold text-stone-950 transition-all hover:bg-amber-300 active:scale-[0.98] sm:text-sm cursor-pointer shadow-sm"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Bagikan Ayat Minggu Ini</span>
                </button>

                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/20 px-5 py-2.5 text-xs font-bold text-white transition-all hover:bg-white/30 active:scale-[0.98] sm:text-sm cursor-pointer border border-white/30 backdrop-blur-xs"
                >
                  <Smartphone className="h-4 w-4 text-amber-300" />
                  <span>{isInstalled ? 'Aplikasi Terpasang' : 'Install ke HP Android'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Android Launcher Grid: Menu Pelayanan */}
          <section
            aria-labelledby="menu-utama-heading"
            className="rounded-[24px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2
                id="menu-utama-heading"
                className="text-base font-bold text-stone-900 dark:text-stone-100 sm:text-lg"
              >
                Layanan Jemaat
              </h2>
              <span className="text-xs text-stone-400 dark:text-stone-500">
                {MENU_ITEMS.length} Fitur
              </span>
            </div>

            <div className="grid grid-cols-3 gap-x-2 gap-y-4 sm:gap-x-4">
              {MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRoute(item.id)}
                    className="group flex flex-col items-center justify-start gap-2 rounded-2xl p-1 text-center transition-transform active:scale-95 cursor-pointer"
                  >
                    <div
                      className={`flex h-13 w-13 items-center justify-center rounded-[18px] transition-transform group-hover:scale-105 ${item.accentClass}`}
                    >
                      <Icon className="h-[22px] w-[22px]" />
                    </div>
                    <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-stone-800 dark:text-stone-200 sm:text-xs">
                      {item.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <aside>
          <KalenderKegiatanWidget schedules={calendarSchedules} />
        </aside>
      </div>

      <ShareSheetModal
        open={Boolean(sharePayload)}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
        onSharedOrCopied={(msg) => {
          setShareNotice(msg);
          window.setTimeout(() => setShareNotice(null), 3000);
        }}
      />
    </div>
  );
};
