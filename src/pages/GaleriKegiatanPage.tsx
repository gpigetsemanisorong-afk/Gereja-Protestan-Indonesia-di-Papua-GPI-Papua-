import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  FolderOpen,
  MessageCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Settings,
  X,
  Youtube,
  ZoomIn,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { fetchPublicGalleryAlbums } from '../services/localServerApi';
import { GalleryAlbumView } from '../types/church';

const GALLERY_CATEGORIES = [
  'Semua',
  'Ibadah Minggu',
  'Persekutuan & Sektor',
  'PAR & Pemuda',
  'Diakonia & Sosial',
  'Pembangunan & Lainnya',
];

interface LightboxSlide {
  kind: 'image' | 'video' | 'youtube';
  title: string;
  caption: string;
  date: string;
  url: string;
  youtubeId?: string;
}

export const GaleriKegiatanPage: React.FC = () => {
  const { data, currentUserRole, setRoute } = usePortal();

  const canManageGallery =
    currentUserRole === 'superuser' ||
    currentUserRole === 'admin1' ||
    currentUserRole === 'admin2' ||
    currentUserRole === 'multimedia';

  const [albums, setAlbums] = useState<GalleryAlbumView[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [galleryFilter, setGalleryFilter] = useState<string>('Semua');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);

  const [lightboxSlides, setLightboxSlides] = useState<LightboxSlide[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number>(-1);

  const loadAlbums = async () => {
    setLoading(true);
    const res = await fetchPublicGalleryAlbums();
    if (res.ok) {
      // Only show albums that have published permanent files or YouTube videos
      const published = res.albums.filter(
        (a) => (a.publishedFiles?.length || 0) > 0 || (a.youtubeVideos?.length || 0) > 0
      );
      setAlbums(published);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadAlbums();
  }, []);

  // Keyboard navigation for lightbox carousel
  useEffect(() => {
    if (lightboxIndex < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(-1);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev + 1) % lightboxSlides.length);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) => (prev - 1 + lightboxSlides.length) % lightboxSlides.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, lightboxSlides.length]);

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return albums.filter((album) => {
      const catOk = galleryFilter === 'Semua' || album.category === galleryFilter;
      if (!catOk) return false;
      if (!q) return true;
      return (
        album.title.toLowerCase().includes(q) ||
        album.description.toLowerCase().includes(q) ||
        album.category.toLowerCase().includes(q)
      );
    });
  }, [albums, galleryFilter, searchQuery]);

  const filteredLegacy = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data.gallery || []).filter((item) => {
      const cat = item.category || 'Pembangunan & Lainnya';
      const catOk = galleryFilter === 'Semua' || cat === galleryFilter;
      if (!catOk) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q)
      );
    });
  }, [data.gallery, galleryFilter, searchQuery]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) || null,
    [albums, selectedAlbumId]
  );

  const openAlbumSlides = (album: GalleryAlbumView, startIdx: number) => {
    const slides: LightboxSlide[] = [
      ...album.publishedFiles.map((f) => ({
        kind: (f.mediaType === 'video' ? 'video' : 'image') as 'image' | 'video',
        title: album.title,
        caption: album.description || `${album.title} (${album.date})`,
        date: album.date,
        url: f.url,
      })),
      ...album.youtubeVideos.map((v) => ({
        kind: 'youtube' as const,
        title: v.title || album.title,
        caption: album.description || `Video kegiatan ${album.title}`,
        date: album.date,
        url: v.url,
        youtubeId: v.youtubeId,
      })),
    ];
    setLightboxSlides(slides);
    setLightboxIndex(startIdx);
  };

  const openLegacyLightbox = (startIdx: number) => {
    const slides: LightboxSlide[] = filteredLegacy.map((item) => ({
      kind: 'image',
      title: item.title,
      caption: item.caption,
      date: item.date,
      url: item.imageUrl,
    }));
    setLightboxSlides(slides);
    setLightboxIndex(startIdx);
  };

  const activeSlide =
    lightboxIndex >= 0 && lightboxIndex < lightboxSlides.length
      ? lightboxSlides[lightboxIndex]
      : null;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#7F1D1D] dark:text-amber-400">
            Dokumentasi &amp; Momen Kebersamaan
          </p>
          <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-bold text-stone-900 dark:text-stone-100 sm:text-3xl">
            <Camera className="h-7 w-7 text-[#7F1D1D] dark:text-amber-400" />
            <span>Galeri Kegiatan Jemaat</span>
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600 dark:text-stone-400">
            Album foto dan video kegiatan {data.profile.name} yang telah dikurasi oleh Tim Multimedia.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAlbums()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-200 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          {canManageGallery && (
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#7F1D1D] px-5 text-xs font-bold text-white hover:bg-[#68151B] cursor-pointer shadow-sm"
            >
              <Settings className="h-4 w-4" />
              <span>Kelola di Dashboard</span>
            </button>
          )}
        </div>
      </div>

      {/* Pencarian & Filter Kategori */}
      {!activeAlbum && (
        <div className="space-y-3">
          <div className="relative max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama kegiatan atau album..."
              className="h-11 w-full rounded-2xl border border-stone-200 bg-white pl-11 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {GALLERY_CATEGORIES.map((cat) => {
              const active = galleryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGalleryFilter(cat)}
                  className={`min-h-[38px] rounded-full px-4 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
                      : 'bg-white text-stone-700 hover:bg-stone-100 dark:bg-[#161A22] dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tampilan Isi Album yang Dipilih */}
      {activeAlbum ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-stone-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#161A22]">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedAlbumId(null)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#7F1D1D] hover:underline dark:text-amber-400 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Kembali ke Semua Album</span>
              </button>
              <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                {activeAlbum.title}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {activeAlbum.category} · {activeAlbum.date} ·{' '}
                {activeAlbum.publishedFiles.length} media, {activeAlbum.youtubeVideos.length} video YouTube
              </p>
              {activeAlbum.description && (
                <p className="pt-1 text-sm text-stone-600 dark:text-stone-300">
                  {activeAlbum.description}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeAlbum.publishedFiles.map((file, idx) => (
              <div
                key={file.fileName}
                onClick={() => openAlbumSlides(activeAlbum, idx)}
                className="group relative overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-sm cursor-pointer dark:border-stone-800 dark:bg-[#161A22]"
              >
                <div className="relative aspect-[16/10] w-full bg-stone-900">
                  {file.mediaType === 'video' ? (
                    <>
                      <video
                        src={file.url}
                        preload="metadata"
                        muted
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                        <PlayCircle className="h-12 w-12 text-white drop-shadow" />
                      </div>
                    </>
                  ) : (
                    <img
                      src={file.url}
                      alt={activeAlbum.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white">
                    {file.mediaType === 'video' ? (
                      <>
                        <Film className="h-3 w-3" /> Video
                      </>
                    ) : (
                      <>
                        <ZoomIn className="h-3 w-3" /> Lihat
                      </>
                    )}
                  </span>
                </div>
              </div>
            ))}

            {activeAlbum.youtubeVideos.map((video, ytIdx) => {
              const slideIdx = activeAlbum.publishedFiles.length + ytIdx;
              return (
                <div
                  key={video.id}
                  onClick={() => openAlbumSlides(activeAlbum, slideIdx)}
                  className="group overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-sm cursor-pointer dark:border-stone-800 dark:bg-[#161A22]"
                >
                  <div className="relative aspect-[16/10] w-full bg-stone-900">
                    <img
                      src={`https://img.youtube.com/vi/${video.youtubeId}/hqdefault.jpg`}
                      alt={video.title}
                      loading="lazy"
                      className="h-full w-full object-cover opacity-90 transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <PlayCircle className="h-12 w-12 text-white drop-shadow" />
                    </div>
                    <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      <Youtube className="h-3 w-3" /> YouTube
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                      {video.title}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="space-y-8">
          {/* Daftar Album Kegiatan CasaOS */}
          <section className="space-y-4">
            {filteredAlbums.length > 0 && (
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                <FolderOpen className="h-4 w-4 text-[#7F1D1D] dark:text-amber-400" />
                <span>Album Kegiatan ({filteredAlbums.length})</span>
              </div>
            )}

            {loading ? (
              <div className="rounded-3xl bg-white p-10 text-center text-sm text-stone-500 dark:bg-[#161A22] dark:text-stone-400">
                Memuat album galeri dari server...
              </div>
            ) : filteredAlbums.length > 0 ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredAlbums.map((album) => {
                  const totalMedia = album.publishedFiles.length + album.youtubeVideos.length;
                  return (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => setSelectedAlbumId(album.id)}
                      className="group overflow-hidden rounded-[24px] bg-white text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:-translate-y-1 hover:shadow-xl dark:bg-[#161A22] cursor-pointer flex flex-col border border-stone-200/70 dark:border-stone-800"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-900">
                        {album.coverUrl ? (
                          <img
                            src={album.coverUrl}
                            alt={album.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-stone-500">
                            <Camera className="h-10 w-10" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                        <span className="absolute top-3 left-3 rounded-full bg-black/60 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                          {album.category}
                        </span>
                        <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-stone-900">
                          {totalMedia} item
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-5">
                        <div>
                          <p className="text-[11px] font-semibold text-[#7F1D1D] dark:text-amber-400">
                            {album.date}
                          </p>
                          <h2 className="mt-1 text-base font-bold text-stone-900 group-hover:text-[#7F1D1D] dark:text-stone-100 dark:group-hover:text-amber-400">
                            {album.title}
                          </h2>
                          {album.description && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                              {album.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : filteredLegacy.length === 0 ? (
              <div className="rounded-[24px] bg-white p-12 text-center text-sm text-stone-500 border border-stone-200/70 dark:bg-[#161A22] dark:border-stone-800 dark:text-stone-400">
                Belum ada dokumentasi foto atau video yang diterbitkan pada kategori ini.
              </div>
            ) : null}
          </section>

          {/* Dokumentasi Foto Arsip Portal (kompatibel dengan data lama) */}
          {filteredLegacy.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                <Camera className="h-4 w-4" />
                <span>Dokumentasi Pilihan ({filteredLegacy.length})</span>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredLegacy.map((item, idx) => (
                  <div
                    key={item.id}
                    onClick={() => openLegacyLightbox(idx)}
                    className="group relative overflow-hidden rounded-[24px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:-translate-y-1 hover:shadow-xl dark:bg-[#161A22] cursor-pointer flex flex-col border border-stone-200/60 dark:border-stone-800"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-100 dark:bg-stone-800">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-stone-950/70 via-transparent to-transparent opacity-60" />
                      {item.category && (
                        <span className="absolute top-3 left-3 rounded-full bg-black/60 backdrop-blur-md px-3 py-1 text-[11px] font-bold text-white">
                          {item.category}
                        </span>
                      )}
                    </div>
                    <div className="p-5">
                      <p className="text-[11px] font-semibold text-[#7F1D1D] dark:text-amber-400">
                        {item.date}
                      </p>
                      <h2 className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
                        {item.title}
                      </h2>
                      <p className="mt-1.5 text-xs line-clamp-2 text-stone-600 dark:text-stone-300 leading-relaxed">
                        {item.caption}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Lightbox Carousel Modal */}
      {activeSlide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md md:p-6"
          onClick={() => setLightboxIndex(-1)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl dark:bg-[#161A22]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5 dark:border-stone-800">
              <div className="min-w-0 pr-3">
                <span className="text-xs font-bold text-[#7F1D1D] dark:text-amber-400">
                  {lightboxIndex + 1} / {lightboxSlides.length} · {activeSlide.date}
                </span>
                <h3 className="truncate text-base font-bold text-stone-900 dark:text-stone-100">
                  {activeSlide.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(-1)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                aria-label="Tutup lightbox"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative flex max-h-[62vh] min-h-[260px] items-center justify-center bg-stone-950">
              {activeSlide.kind === 'youtube' && activeSlide.youtubeId ? (
                <div className="aspect-video w-full max-h-[62vh]">
                  <iframe
                    title={activeSlide.title}
                    src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                      activeSlide.youtubeId
                    )}?rel=0`}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
              ) : activeSlide.kind === 'video' ? (
                <video
                  key={activeSlide.url}
                  src={activeSlide.url}
                  controls
                  playsInline
                  className="max-h-[62vh] w-full"
                />
              ) : (
                <img
                  src={activeSlide.url}
                  alt={activeSlide.title}
                  className="max-h-[62vh] w-auto object-contain"
                />
              )}

              {lightboxSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex(
                        (prev) => (prev - 1 + lightboxSlides.length) % lightboxSlides.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                    aria-label="Sebelumnya"
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((prev) => (prev + 1) % lightboxSlides.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                    aria-label="Berikutnya"
                  >
                    <ChevronRight className="h-6 w-6" />
                  </button>
                </>
              )}
            </div>

            <div className="space-y-3 bg-white p-5 dark:bg-[#161A22]">
              <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                {activeSlide.caption}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3 dark:border-stone-800">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {data.profile.name} — Dokumentasi Jemaat
                </span>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Dokumentasi ${activeSlide.title} - ${activeSlide.caption} (${activeSlide.date})`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Bagikan ke WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
