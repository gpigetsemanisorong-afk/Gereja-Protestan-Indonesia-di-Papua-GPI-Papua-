import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Headphones,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { fetchPublicSermons } from '../services/localServerApi';
import { SermonCategory, SermonEntry } from '../types/church';
import { formatBytes } from '../utils/imageCompression';

const CATEGORIES: ('Semua' | SermonCategory)[] = [
  'Semua',
  'Khotbah Minggu',
  'Khotbah Unsur',
  'Renungan Suara',
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const KhotbahRenunganPage: React.FC = () => {
  const { fontScale, increaseFont, decreaseFont, readingTextClass } = usePortal();
  const [sermons, setSermons] = useState<SermonEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | SermonCategory>('Semua');
  const [activeId, setActiveId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const loadSermons = async () => {
    setLoading(true);
    const res = await fetchPublicSermons();
    if (res.ok) {
      setSermons(res.sermons);
      if (res.sermons.length > 0) {
        setActiveId((prev) =>
          prev && res.sermons.some((s) => s.id === prev) ? prev : res.sermons[0].id
        );
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadSermons();
  }, []);

  const filteredSermons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sermons.filter((s) => {
      const catOk = selectedCategory === 'Semua' || s.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.preacher.toLowerCase().includes(q) ||
        s.scripture.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q)
      );
    });
  }, [sermons, searchQuery, selectedCategory]);

  const activeSermon = useMemo(
    () => sermons.find((s) => s.id === activeId) || filteredSermons[0] || null,
    [sermons, activeId, filteredSermons]
  );

  const handleSelectSermon = (sermon: SermonEntry, autoPlay = true) => {
    setAudioError(null);
    if (activeSermon?.id === sermon.id) {
      togglePlayPause();
      return;
    }
    setActiveId(sermon.id);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    if (autoPlay) {
      window.setTimeout(() => {
        const el = audioRef.current;
        if (el) {
          el.load();
          el.play().catch(() => {
            setAudioError('Ketuk tombol Putar di atas untuk mulai mendengarkan rekaman.');
          });
        }
      }, 60);
    }
  };

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el || !activeSermon) return;
    setAudioError(null);
    if (el.paused) {
      el.play().catch(() => {
        setAudioError('Tidak dapat memutar rekaman audio ini. Periksa koneksi server.');
      });
    } else {
      el.pause();
    }
  };

  const skipBy = (seconds: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxTime = Number.isFinite(el.duration) ? el.duration : duration;
    el.currentTime = Math.max(0, Math.min(maxTime || 0, el.currentTime + seconds));
    setCurrentTime(el.currentTime);
  };

  const handleSeek = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = value;
    setCurrentTime(value);
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header ramah lansia dengan kontrol ukuran teks */}
      <div className="rounded-3xl bg-white p-5 shadow-sm border border-stone-200/70 dark:bg-[#161A22] dark:border-stone-800 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#7F1D1D]/10 text-[#7F1D1D] dark:bg-amber-400/15 dark:text-amber-300">
              <Headphones className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                Khotbah &amp; Renungan
              </h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Dengarkan kembali rekaman Firman Tuhan dan renungan suara dari server jemaat.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Ukuran Teks:
            </span>
            <button
              type="button"
              onClick={decreaseFont}
              disabled={fontScale === 0}
              className="flex h-11 min-w-[44px] items-center justify-center rounded-xl bg-stone-100 px-3 text-sm font-bold text-stone-800 hover:bg-stone-200 disabled:opacity-40 dark:bg-stone-800 dark:text-stone-100 cursor-pointer"
              aria-label="Perkecil ukuran teks"
            >
              A-
            </button>
            <button
              type="button"
              onClick={increaseFont}
              disabled={fontScale === 3}
              className="flex h-11 min-w-[44px] items-center justify-center rounded-xl bg-stone-100 px-3 text-sm font-bold text-stone-800 hover:bg-stone-200 disabled:opacity-40 dark:bg-stone-800 dark:text-stone-100 cursor-pointer"
              aria-label="Perbesar ukuran teks"
            >
              A+
            </button>
            <button
              type="button"
              onClick={() => void loadSermons()}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
              aria-label="Muat ulang daftar rekaman"
              title="Muat ulang daftar rekaman"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Pemutar Audio Utama (Ramah Lansia) */}
      {activeSermon ? (
        <section className="rounded-3xl bg-gradient-to-br from-[#7F1D1D] to-[#561116] p-5 text-white shadow-lg md:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-200">
            <span className="rounded-full bg-white/15 px-3 py-1">{activeSermon.category}</span>
            {activeSermon.date && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-white/90">
                <Calendar className="h-3.5 w-3.5" />
                {activeSermon.date}
              </span>
            )}
          </div>

          <h2 className="mt-3 font-display text-2xl font-bold leading-snug md:text-3xl">
            {activeSermon.title}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-white/90">
            <span className="inline-flex items-center gap-1.5">
              <User className="h-4 w-4 text-amber-300" />
              <span>{activeSermon.preacher}</span>
            </span>
            {activeSermon.scripture && (
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-amber-300" />
                <span>{activeSermon.scripture}</span>
              </span>
            )}
          </div>

          <audio
            ref={audioRef}
            src={activeSermon.audioUrl}
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onError={() => {
              setIsPlaying(false);
              setAudioError('Berkas audio sedang tidak dapat dimuat dari server.');
            }}
          />

          {/* Progress Scrubber */}
          <div className="mt-6 space-y-2">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={1}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Posisi pemutaran audio"
              className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-white/25 accent-amber-400"
            />
            <div className="flex items-center justify-between text-sm font-semibold tabular-nums text-white/90">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Kontrol Besar Ramah Lansia */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 md:gap-5">
            <button
              type="button"
              onClick={() => skipBy(-15)}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl bg-white/15 px-4 text-sm font-bold text-white hover:bg-white/25 active:scale-95 transition cursor-pointer"
              aria-label="Mundur 15 detik"
            >
              <RotateCcw className="h-5 w-5" />
              <span>-15 dtk</span>
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              className="inline-flex h-16 min-w-[164px] items-center justify-center gap-2.5 rounded-full bg-amber-400 px-7 text-base font-extrabold text-stone-950 shadow-md hover:bg-amber-300 active:scale-95 transition cursor-pointer"
              aria-label={isPlaying ? 'Jeda rekaman' : 'Putar rekaman'}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-6 w-6 fill-current" />
                  <span>Jeda</span>
                </>
              ) : (
                <>
                  <Play className="h-6 w-6 fill-current" />
                  <span>Putar Audio</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(15)}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl bg-white/15 px-4 text-sm font-bold text-white hover:bg-white/25 active:scale-95 transition cursor-pointer"
              aria-label="Maju 15 detik"
            >
              <span>+15 dtk</span>
              <RotateCw className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-white/15 text-white hover:bg-white/25 transition cursor-pointer"
              aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
              title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            >
              {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          {audioError && (
            <p className="mt-4 rounded-xl bg-black/25 px-4 py-2.5 text-center text-sm font-medium text-amber-200">
              {audioError}
            </p>
          )}

          {/* Ringkasan & Pokok-pokok Khotbah */}
          {(activeSermon.summary || activeSermon.keyPoints.length > 0) && (
            <div className="mt-6 rounded-2xl bg-black/20 p-4 md:p-5 space-y-4">
              {activeSermon.summary && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Ringkasan Firman
                  </h3>
                  <p className={`mt-1.5 text-white/95 ${readingTextClass}`}>
                    {activeSermon.summary}
                  </p>
                </div>
              )}
              {activeSermon.keyPoints.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Pokok-Pokok Khotbah
                  </h3>
                  <ul className={`mt-2 space-y-2 list-disc pl-5 text-white/95 ${readingTextClass}`}>
                    {activeSermon.keyPoints.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        !loading && (
          <div className="rounded-3xl bg-white p-10 text-center border border-stone-200/70 dark:bg-[#161A22] dark:border-stone-800">
            <Headphones className="mx-auto h-12 w-12 text-stone-300 dark:text-stone-600" />
            <h2 className="mt-3 text-lg font-bold text-stone-800 dark:text-stone-100">
              Belum Ada Rekaman Audio
            </h2>
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
              Tim Multimedia dapat mengunggah khotbah dan renungan melalui Dashboard Admin.
            </p>
          </div>
        )
      )}

      {/* Pencarian & Filter Kategori */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul khotbah, pelayan firman, atau nats Alkitab..."
              className="h-12 w-full rounded-2xl border border-stone-200 bg-white pl-11 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#7F1D1D] focus:outline-none focus:ring-2 focus:ring-[#7F1D1D]/20 dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[42px] rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#7F1D1D] text-white shadow-sm dark:bg-amber-400 dark:text-stone-950'
                      : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50 dark:bg-[#161A22] dark:border-stone-700 dark:text-stone-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Daftar Rekaman */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <ListMusic className="h-4 w-4" />
            <span>Daftar Rekaman ({filteredSermons.length})</span>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white p-8 text-center text-sm text-stone-500 dark:bg-[#161A22] dark:text-stone-400">
              Memuat rekaman dari server...
            </div>
          ) : filteredSermons.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 text-center text-sm text-stone-500 border border-stone-200/70 dark:bg-[#161A22] dark:border-stone-800 dark:text-stone-400">
              Tidak ada rekaman yang cocok dengan pencarian Anda.
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredSermons.map((sermon) => {
                const isSelected = activeSermon?.id === sermon.id;
                return (
                  <button
                    key={sermon.id}
                    type="button"
                    onClick={() => handleSelectSermon(sermon, true)}
                    className={`flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[#7F1D1D] bg-[#7F1D1D]/5 shadow-sm dark:border-amber-400 dark:bg-amber-400/10'
                        : 'border-stone-200/80 bg-white hover:border-[#7F1D1D]/40 dark:border-stone-800 dark:bg-[#161A22] dark:hover:border-stone-600'
                    }`}
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                        isSelected && isPlaying
                          ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
                          : 'bg-stone-100 text-[#7F1D1D] dark:bg-stone-800 dark:text-amber-300'
                      }`}
                    >
                      {isSelected && isPlaying ? (
                        <Pause className="h-5 w-5 fill-current" />
                      ) : (
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-[#7F1D1D] dark:text-amber-300">
                          {sermon.category}
                        </span>
                        <span className="text-stone-400">·</span>
                        <span className="text-stone-500 dark:text-stone-400">{sermon.date}</span>
                        <span className="text-stone-400">·</span>
                        <span className="text-stone-500 dark:text-stone-400">
                          {formatBytes(sermon.sizeBytes)}
                        </span>
                      </div>
                      <h3 className={`font-bold text-stone-900 dark:text-stone-100 ${readingTextClass}`}>
                        {sermon.title}
                      </h3>
                      <p className="text-sm text-stone-600 dark:text-stone-400">
                        {sermon.preacher}
                        {sermon.scripture ? ` · ${sermon.scripture}` : ''}
                      </p>
                      {sermon.summary && (
                        <p className="line-clamp-2 text-sm text-stone-500 dark:text-stone-400">
                          {sermon.summary}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
