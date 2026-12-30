import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Youtube,
} from 'lucide-react';
import {
  addGalleryYouTubeVideo,
  createGalleryAlbum,
  deleteGalleryAlbum,
  deleteGalleryFiles,
  demoteGalleryFiles,
  fetchAdminGalleryAlbums,
  fetchCasaOsStorageSummary,
  fetchProtectedMediaBlobUrl,
  promoteGalleryFiles,
  removeGalleryYouTubeVideo,
  runManualGalleryCleanup,
  uploadGalleryTempFile,
} from '../../services/localServerApi';
import {
  CasaOsStorageSummary,
  GalleryAlbumCategory,
  GalleryAlbumView,
  GalleryMediaFileItem,
} from '../../types/church';
import { compressImageIfNeeded, formatBytes } from '../../utils/imageCompression';

/**
 * Displays a protected temporary archive file (`semua foto`) fetched with Authorization + x-media-token headers.
 */
const ProtectedTempPreview: React.FC<{ item: GalleryMediaFileItem }> = ({ item }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    fetchProtectedMediaBlobUrl(item.url).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      created = url;
      setObjectUrl(url);
    });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [item.url]);

  if (!objectUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-stone-200 text-xs text-stone-500 dark:bg-stone-800 dark:text-stone-400">
        Memuat...
      </div>
    );
  }

  if (item.mediaType === 'video') {
    return <video src={objectUrl} muted preload="metadata" className="h-full w-full object-cover" />;
  }
  return <img src={objectUrl} alt={item.fileName} className="h-full w-full object-cover" />;
};

export const GaleriAdminTab: React.FC = () => {
  const [albums, setAlbums] = useState<GalleryAlbumView[]>([]);
  const [storage, setStorage] = useState<CasaOsStorageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create album form
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<GalleryAlbumCategory>('Ibadah Minggu');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newDescription, setNewDescription] = useState('');
  const [creatingAlbum, setCreatingAlbum] = useState(false);

  // Multi-upload state
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);

  // Selection for curation in `semua foto`
  const [selectedTempFiles, setSelectedTempFiles] = useState<string[]>([]);
  const [actionBusy, setActionBusy] = useState(false);

  // YouTube link state
  const [ytUrl, setYtUrl] = useState('');
  const [ytTitle, setYtTitle] = useState('');

  // Cleanup state
  const [cleaningUp, setCleaningUp] = useState(false);

  const showMessage = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    if (type === 'ok') {
      window.setTimeout(() => {
        setFeedback((prev) => (prev?.text === text ? null : prev));
      }, 6000);
    }
  };

  const refreshAll = async () => {
    setLoading(true);
    const [albRes, stRes] = await Promise.all([
      fetchAdminGalleryAlbums(),
      fetchCasaOsStorageSummary(),
    ]);
    if (albRes.ok) {
      setAlbums(albRes.albums);
      setSelectedAlbumId((prev) =>
        prev && albRes.albums.some((a) => a.id === prev)
          ? prev
          : albRes.albums[0]?.id || null
      );
    } else if (albRes.error) {
      showMessage('err', albRes.error);
    }
    if (stRes.ok && stRes.storage) {
      setStorage(stRes.storage);
    }
    setLoading(false);
  };

  useEffect(() => {
    void refreshAll();
  }, []);

  useEffect(() => {
    setSelectedTempFiles([]);
  }, [selectedAlbumId]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) || null,
    [albums, selectedAlbumId]
  );

  const tempFiles = activeAlbum?.tempFiles || [];
  const publishedFiles = activeAlbum?.publishedFiles || [];

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreatingAlbum(true);
    const res = await createGalleryAlbum({
      title: newTitle.trim(),
      category: newCategory,
      date: newDate,
      description: newDescription.trim(),
    });
    setCreatingAlbum(false);
    if (!res.ok || !res.album) {
      showMessage('err', res.error || 'Gagal membuat folder kegiatan.');
      return;
    }
    setNewTitle('');
    setNewDescription('');
    showMessage(
      'ok',
      `Folder "${res.album.folderName}" berhasil dibuat lengkap dengan sub-folder "semua foto" & "upload".`
    );
    await refreshAll();
    setSelectedAlbumId(res.album.id);
  };

  const handleDeleteAlbum = async (album: GalleryAlbumView) => {
    setActionBusy(true);
    const res = await deleteGalleryAlbum(album.id);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menghapus album.');
      return;
    }
    showMessage('ok', `Album "${album.title}" berhasil dihapus dari server.`);
    await refreshAll();
  };

  const handleMultiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!activeAlbum || !fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    setIsUploading(true);
    let successCount = 0;
    let totalSavedBytes = 0;
    const errors: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setUploadStatusText(`Memproses & mengompres ${i + 1}/${files.length}: ${file.name}...`);
      const compressed = await compressImageIfNeeded(file);
      if (compressed.compressed) {
        totalSavedBytes += Math.max(0, compressed.originalBytes - compressed.finalBytes);
      }

      const upRes = await uploadGalleryTempFile(
        activeAlbum.id,
        compressed.blob,
        compressed.fileName,
        (pct) => {
          setUploadStatusText(`Mengunggah ${i + 1}/${files.length}: ${file.name} (${pct}%)`);
        }
      );
      if (upRes.ok) {
        successCount += 1;
      } else {
        errors.push(`${file.name}: ${upRes.error || 'gagal'}`);
      }
    }

    if (uploadInputRef.current) uploadInputRef.current.value = '';
    setIsUploading(false);
    setUploadStatusText(null);

    if (successCount > 0) {
      const savedNote =
        totalSavedBytes > 0 ? ` Hemat ${formatBytes(totalSavedBytes)} berkat kompresi foto.` : '';
      showMessage(
        errors.length > 0 ? 'err' : 'ok',
        `${successCount}/${files.length} berkas berhasil masuk ke folder "semua foto".${savedNote}${
          errors.length > 0 ? ` Gagal: ${errors.join('; ')}` : ''
        }`
      );
    } else if (errors.length > 0) {
      showMessage('err', `Unggahan gagal: ${errors.join('; ')}`);
    }
    await refreshAll();
  };

  const toggleSelectTemp = (fileName: string) => {
    setSelectedTempFiles((prev) =>
      prev.includes(fileName) ? prev.filter((f) => f !== fileName) : [...prev, fileName]
    );
  };

  const handleSelectAllTemp = () => {
    setSelectedTempFiles(tempFiles.map((f) => f.fileName));
  };

  const handleClearSelection = () => {
    setSelectedTempFiles([]);
  };

  const handlePromoteSelected = async () => {
    if (!activeAlbum || selectedTempFiles.length === 0) return;
    setActionBusy(true);
    const res = await promoteGalleryFiles(activeAlbum.id, selectedTempFiles);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal memindahkan file ke folder upload permanen.');
      return;
    }
    setSelectedTempFiles([]);
    showMessage(
      'ok',
      `${res.moved?.length || 0} berkas dipindahkan ke folder "upload" (permanen & tampil di Galeri publik).`
    );
    await refreshAll();
  };

  const handleDeleteSelectedTemp = async () => {
    if (!activeAlbum || selectedTempFiles.length === 0) return;
    setActionBusy(true);
    const res = await deleteGalleryFiles(activeAlbum.id, 'temp', selectedTempFiles);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menghapus berkas dari arsip sementara.');
      return;
    }
    setSelectedTempFiles([]);
    showMessage('ok', `${res.deleted?.length || 0} berkas dihapus dari "semua foto".`);
    await refreshAll();
  };

  const handleDemotePublished = async (fileName: string) => {
    if (!activeAlbum) return;
    setActionBusy(true);
    const res = await demoteGalleryFiles(activeAlbum.id, [fileName]);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menurunkan berkas.');
      return;
    }
    showMessage('ok', `Berkas "${fileName}" dipindahkan kembali ke arsip sementara "semua foto".`);
    await refreshAll();
  };

  const handleDeletePublished = async (fileName: string) => {
    if (!activeAlbum) return;
    setActionBusy(true);
    const res = await deleteGalleryFiles(activeAlbum.id, 'published', [fileName]);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menghapus berkas permanen.');
      return;
    }
    showMessage('ok', `Berkas permanen "${fileName}" telah dihapus.`);
    await refreshAll();
  };

  const handleAddYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlbum || !ytUrl.trim()) return;
    setActionBusy(true);
    const res = await addGalleryYouTubeVideo(activeAlbum.id, {
      url: ytUrl.trim(),
      title: ytTitle.trim(),
    });
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Tautan YouTube tidak valid.');
      return;
    }
    setYtUrl('');
    setYtTitle('');
    showMessage('ok', 'Tautan video YouTube berhasil ditambahkan ke album publik.');
    await refreshAll();
  };

  const handleRemoveYouTube = async (videoId: string) => {
    if (!activeAlbum) return;
    setActionBusy(true);
    const res = await removeGalleryYouTubeVideo(activeAlbum.id, videoId);
    setActionBusy(false);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menghapus tautan YouTube.');
      return;
    }
    showMessage('ok', 'Tautan video YouTube dihapus dari album.');
    await refreshAll();
  };

  const handleManualCleanup = async () => {
    setCleaningUp(true);
    const res = await runManualGalleryCleanup();
    setCleaningUp(false);
    if (!res.ok || !res.result) {
      showMessage('err', res.error || 'Gagal menjalankan pengecekan pembersihan 6 bulan.');
      return;
    }
    if (res.storage) setStorage(res.storage);
    showMessage(
      'ok',
      res.result.deletedCount > 0
        ? `Pembersihan 6 bulan selesai: ${res.result.deletedCount} berkas sementara dihapus (menghemat ${formatBytes(
            res.result.freedBytes
          )}). Folder "upload" tetap aman.`
        : 'Pengecekan selesai: tidak ada berkas di "semua foto" yang berusia 180 hari atau lebih. Folder "upload" tetap aman.'
    );
    await refreshAll();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900 dark:text-stone-100">
            <ImageIcon className="h-5 w-5 text-[#7F1D1D] dark:text-amber-400" />
            <span>Kurasi Galeri Kegiatan (CasaOS)</span>
          </h2>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
            Struktur folder: <code className="rounded bg-stone-100 px-1 py-0.5 dark:bg-stone-800">data/Galeri/&lt;Nama Kegiatan&gt;/</code>{' '}
            dengan sub-folder <strong>semua foto</strong> (arsip 180 hari) dan <strong>upload</strong> (permanen &amp; publik).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshAll()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Monitor Penyimpanan CasaOS & Pembersihan 6 Bulan */}
      <section className="rounded-2xl border border-stone-200/80 bg-[#F4F6F9] p-4 dark:border-stone-800 dark:bg-[#161A22] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
            <HardDrive className="h-4 w-4 text-[#7F1D1D] dark:text-amber-400" />
            <span>Monitor Penyimpanan CasaOS</span>
          </div>
          <button
            type="button"
            disabled={cleaningUp}
            onClick={() => void handleManualCleanup()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#7F1D1D] px-4 text-xs font-bold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
          >
            <Clock className={`h-3.5 w-3.5 ${cleaningUp ? 'animate-spin' : ''}`} />
            <span>{cleaningUp ? 'Memeriksa...' : 'Cek Pembersihan 6 Bulan'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl bg-white p-3 dark:bg-[#1E232D]">
            <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
              Sisa Disk Server
            </p>
            <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {storage?.disk.available ? formatBytes(storage.disk.freeBytes) : '—'}
            </p>
            <p className="text-[10px] text-stone-400">
              {storage?.disk.available
                ? `dari ${formatBytes(storage.disk.totalBytes)}`
                : 'Tidak tersedia'}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 dark:bg-[#1E232D]">
            <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
              Folder audio
            </p>
            <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {storage ? formatBytes(storage.audio.bytes) : '—'}
            </p>
            <p className="text-[10px] text-stone-400">{storage?.audio.count ?? 0} rekaman</p>
          </div>
          <div className="rounded-xl bg-white p-3 dark:bg-[#1E232D]">
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Galeri upload (Permanen)
            </p>
            <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {storage ? formatBytes(storage.galleryUpload.bytes) : '—'}
            </p>
            <p className="text-[10px] text-stone-400">
              {storage?.galleryUpload.count ?? 0} file publik
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 dark:bg-[#1E232D]">
            <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              semua foto (Sementara)
            </p>
            <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {storage ? formatBytes(storage.galleryTemp.bytes) : '—'}
            </p>
            <p className="text-[10px] text-stone-400">
              {storage?.galleryTemp.count ?? 0} file arsip
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 dark:bg-[#1E232D]">
            <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
              Segera Kedaluwarsa
            </p>
            <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {(storage?.expiringSoonCount ?? 0) + (storage?.expiredPendingCount ?? 0)}
            </p>
            <p className="text-[10px] text-stone-400">
              ≤30 hari sebelum hapus 180 hari
            </p>
          </div>
        </div>

        {storage?.lastCleanup && (
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Riwayat pembersihan terakhir:{' '}
            <strong>{new Date(storage.lastCleanup.checkedAt).toLocaleString('id-ID')}</strong> (
            {storage.lastCleanup.trigger === 'manual' ? 'Manual' : 'Otomatis'}) —{' '}
            {storage.lastCleanup.deletedCount} berkas dihapus (
            {formatBytes(storage.lastCleanup.freedBytes)}).
          </p>
        )}
      </section>

      {/* Buat Folder Kegiatan Baru */}
      <form
        onSubmit={handleCreateAlbum}
        className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1E232D]"
      >
        <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
          <FolderPlus className="h-4 w-4 text-[#7F1D1D] dark:text-amber-400" />
          <span>Buat Folder Kegiatan Baru</span>
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Nama Kegiatan (mis: Paskah 2027)"
            className="h-10 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100 md:col-span-2"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as GalleryAlbumCategory)}
            className="h-10 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
          >
            <option value="Ibadah Minggu">Ibadah Minggu</option>
            <option value="Persekutuan & Sektor">Persekutuan &amp; Sektor</option>
            <option value="PAR & Pemuda">PAR &amp; Pemuda</option>
            <option value="Diakonia & Sosial">Diakonia &amp; Sosial</option>
            <option value="Pembangunan & Lainnya">Pembangunan &amp; Lainnya</option>
          </select>
          <input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="h-10 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
          />
        </div>
        <div className="flex flex-col gap-3 md:flex-row">
          <input
            type="text"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Keterangan singkat kegiatan (opsional)..."
            className="h-10 flex-1 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
          />
          <button
            type="submit"
            disabled={creatingAlbum}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#7F1D1D] px-5 text-xs font-bold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" />
            <span>{creatingAlbum ? 'Membuat...' : 'Buat Folder'}</span>
          </button>
        </div>
      </form>

      {/* Daftar Album & Area Kurasi */}
      {albums.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-xs text-stone-500 dark:border-stone-700 dark:text-stone-400">
          Belum ada folder kegiatan di <code className="font-mono">data/Galeri/</code>. Silakan buat folder kegiatan di atas.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Sidebar daftar album */}
          <div className="space-y-2 lg:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Folder Kegiatan ({albums.length})
            </p>
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {albums.map((album) => {
                const isSelected = album.id === activeAlbum?.id;
                return (
                  <div
                    key={album.id}
                    onClick={() => setSelectedAlbumId(album.id)}
                    className={`rounded-2xl border p-3.5 transition cursor-pointer ${
                      isSelected
                        ? 'border-[#7F1D1D] bg-[#7F1D1D]/5 dark:border-amber-400 dark:bg-amber-400/10'
                        : 'border-stone-200/80 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-[#1E232D]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                          {album.title}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          {album.category} · {album.date}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteAlbum(album);
                        }}
                        className="rounded-full p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-300 cursor-pointer"
                        title="Hapus folder album"
                        aria-label={`Hapus folder ${album.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold">
                      <span className="text-amber-700 dark:text-amber-300">
                        Arsip: {album.tempCount ?? 0}
                      </span>
                      <span className="text-stone-300">·</span>
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Publik: {album.publishedCount}
                      </span>
                      <span className="text-stone-300">·</span>
                      <span className="text-red-600 dark:text-red-400">
                        YouTube: {album.youtubeVideos.length}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detail kurasi album terpilih */}
          {activeAlbum && (
            <div className="space-y-5 lg:col-span-8">
              {/* Unggah banyak foto/video ke `semua foto` */}
              <div className="rounded-2xl border border-dashed border-[#7F1D1D]/40 bg-[#7F1D1D]/5 p-4 dark:border-amber-400/40 dark:bg-amber-400/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                      {activeAlbum.title}
                    </p>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300">
                      Unggah banyak foto/video pendek ke <strong>semua foto</strong>. Foto besar dikompres otomatis di perangkat sebelum dikirim.
                    </p>
                  </div>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full bg-[#7F1D1D] px-4 text-xs font-bold text-white hover:bg-[#68151B]">
                    <Upload className="h-4 w-4" />
                    <span>{isUploading ? 'Mengunggah...' : 'Pilih Foto / Video'}</span>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/mp4,video/webm,video/quicktime"
                      disabled={isUploading}
                      onChange={handleMultiUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                {uploadStatusText && (
                  <p className="text-xs font-semibold text-[#7F1D1D] dark:text-amber-300">
                    {uploadStatusText}
                  </p>
                )}
              </div>

              {/* Sub-folder: `semua foto` (Arsip Sementara 180 hari) */}
              <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1E232D]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-amber-800 dark:text-amber-300">
                      Arsip Sementara: &quot;semua foto&quot; ({tempFiles.length})
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Tidak tampil ke publik. Berkas yang tidak dipindah akan otomatis terhapus setelah 180 hari.
                    </p>
                  </div>

                  {tempFiles.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectAllTemp}
                        className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        Pilih Semua
                      </button>
                      {selectedTempFiles.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={handleClearSelection}
                            className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                          >
                            <Square className="h-3.5 w-3.5" />
                            Bersihkan ({selectedTempFiles.length})
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handlePromoteSelected()}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            Pindah ke &quot;upload&quot;
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleDeleteSelectedTemp()}
                            className="inline-flex items-center gap-1 rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {tempFiles.length === 0 ? (
                  <p className="py-4 text-center text-xs text-stone-400">
                    Folder &quot;semua foto&quot; kosong.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {tempFiles.map((file) => {
                      const checked = selectedTempFiles.includes(file.fileName);
                      return (
                        <div
                          key={file.fileName}
                          onClick={() => toggleSelectTemp(file.fileName)}
                          className={`group relative overflow-hidden rounded-xl border-2 transition cursor-pointer ${
                            checked
                              ? 'border-[#7F1D1D] ring-2 ring-[#7F1D1D]/20 dark:border-amber-400'
                              : 'border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          <div className="aspect-square w-full overflow-hidden bg-stone-100 dark:bg-stone-900">
                            <ProtectedTempPreview item={file} />
                          </div>
                          <div className="absolute left-2 top-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectTemp(file.fileName)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 accent-[#7F1D1D]"
                              aria-label={`Pilih ${file.fileName}`}
                            />
                          </div>
                          <div className="p-2 text-[10px]">
                            <p className="truncate font-semibold text-stone-800 dark:text-stone-100">
                              {file.fileName}
                            </p>
                            <p
                              className={
                                file.expiringSoon
                                  ? 'font-bold text-rose-600 dark:text-rose-400'
                                  : 'text-stone-500 dark:text-stone-400'
                              }
                            >
                              {formatBytes(file.sizeBytes)} · sisa {file.daysRemaining ?? 180} hr
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Sub-folder: `upload` (Permanen & Publik) */}
              <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1E232D]">
                <div>
                  <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    Folder Permanen &amp; Publik: &quot;upload&quot; ({publishedFiles.length})
                  </h4>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Tampil di halaman publik Galeri dan tidak pernah dihapus otomatis.
                  </p>
                </div>

                {publishedFiles.length === 0 ? (
                  <p className="py-4 text-center text-xs text-stone-400">
                    Belum ada foto/video yang dipindahkan ke &quot;upload&quot;.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {publishedFiles.map((file) => (
                      <div
                        key={file.fileName}
                        className="overflow-hidden rounded-xl border border-emerald-200/80 bg-stone-50 dark:border-emerald-900/50 dark:bg-[#161A22]"
                      >
                        <div className="aspect-square w-full overflow-hidden bg-stone-900">
                          {file.mediaType === 'video' ? (
                            <video
                              src={file.url}
                              muted
                              preload="metadata"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <img
                              src={file.url}
                              alt={file.fileName}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="space-y-1.5 p-2 text-[10px]">
                          <p className="truncate font-semibold text-stone-800 dark:text-stone-100">
                            {file.fileName}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleDemotePublished(file.fileName)}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-amber-100 py-1 font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-950/50 dark:text-amber-200 cursor-pointer"
                              title="Turunkan ke semua foto"
                            >
                              <ArrowDownToLine className="h-3 w-3" />
                              Arsip
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleDeletePublished(file.fileName)}
                              className="inline-flex items-center justify-center rounded-lg bg-red-100 p-1 text-red-700 hover:bg-red-200 dark:bg-red-950/50 dark:text-red-300 cursor-pointer"
                              title="Hapus permanen"
                              aria-label={`Hapus ${file.fileName}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tautan Video YouTube */}
              <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1E232D]">
                <h4 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                  <Youtube className="h-4 w-4 text-red-600" />
                  <span>Video YouTube di Album Ini ({activeAlbum.youtubeVideos.length})</span>
                </h4>
                <form onSubmit={handleAddYouTube} className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  <input
                    type="url"
                    required
                    value={ytUrl}
                    onChange={(e) => setYtUrl(e.target.value)}
                    placeholder="https://youtu.be/... atau youtube.com/watch?v=..."
                    className="h-10 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
                  />
                  <input
                    type="text"
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    placeholder="Judul video (opsional)"
                    className="h-10 rounded-xl border border-stone-200 bg-[#F4F6F9] px-3 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#161A22] dark:text-stone-100"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="h-10 rounded-full bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    + Tambah Tautan YouTube
                  </button>
                </form>

                {activeAlbum.youtubeVideos.length > 0 && (
                  <div className="space-y-2">
                    {activeAlbum.youtubeVideos.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F6F9] p-2.5 text-xs dark:bg-[#161A22]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={`https://img.youtube.com/vi/${v.youtubeId}/default.jpg`}
                            alt={v.title}
                            className="h-10 w-14 shrink-0 rounded object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-stone-800 dark:text-stone-100">
                              {v.title}
                            </p>
                            <p className="truncate text-[11px] text-stone-500">{v.url}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleRemoveYouTube(v.id)}
                          className="rounded-full p-2 text-red-600 hover:bg-red-50 dark:text-red-400 cursor-pointer"
                          aria-label={`Hapus video ${v.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
