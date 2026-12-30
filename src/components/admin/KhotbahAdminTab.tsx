import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Headphones,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createSermonEntry,
  deleteSermonEntry,
  fetchAdminSermons,
  uploadSermonAudioFile,
} from '../../services/localServerApi';
import { SermonCategory, SermonEntry } from '../../types/church';
import { formatBytes } from '../../utils/imageCompression';

export const KhotbahAdminTab: React.FC = () => {
  const [sermons, setSermons] = useState<SermonEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SermonCategory>('Khotbah Minggu');
  const [preacher, setPreacher] = useState('');
  const [scripture, setScripture] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showMessage = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    if (type === 'ok') {
      window.setTimeout(() => {
        setFeedback((prev) => (prev?.text === text ? null : prev));
      }, 5000);
    }
  };

  const loadSermons = async () => {
    setLoading(true);
    const res = await fetchAdminSermons();
    if (res.ok) {
      setSermons(res.sermons);
    } else if (res.error) {
      showMessage('err', res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadSermons();
  }, []);

  const resetFileInput = () => {
    setAudioFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!title.trim() || !preacher.trim()) {
      showMessage('err', 'Judul dan Pelayan Firman wajib diisi.');
      return;
    }
    if (!audioFile) {
      showMessage('err', 'Silakan pilih file audio rekaman (.mp3, .m4a, .aac, .ogg, .wav).');
      return;
    }
    if (audioFile.size > 120 * 1024 * 1024) {
      showMessage('err', 'Ukuran berkas audio melebihi batas maksimal 120 MB.');
      return;
    }

    setUploading(true);
    setUploadPercent(0);
    try {
      const uploadRes = await uploadSermonAudioFile(audioFile, (pct) => {
        setUploadPercent(pct);
      });
      if (!uploadRes.ok || !uploadRes.fileName) {
        showMessage('err', uploadRes.error || 'Gagal mengunggah berkas audio ke server.');
        return;
      }

      const metaRes = await createSermonEntry({
        title: title.trim(),
        category,
        preacher: preacher.trim(),
        scripture: scripture.trim(),
        date: date.trim(),
        summary: summary.trim(),
        keyPoints: keyPoints.trim(),
        fileName: uploadRes.fileName,
        originalName: uploadRes.originalName || audioFile.name,
      });

      if (!metaRes.ok || !metaRes.sermon) {
        showMessage('err', metaRes.error || 'Gagal menyimpan data rekaman khotbah.');
        return;
      }

      setSermons((prev) => [metaRes.sermon!, ...prev]);
      setTitle('');
      setPreacher('');
      setScripture('');
      setSummary('');
      setKeyPoints('');
      resetFileInput();
      setUploadPercent(0);
      showMessage('ok', `Rekaman "${metaRes.sermon.title}" berhasil diunggah ke server CasaOS.`);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (sermon: SermonEntry) => {
    setDeletingId(sermon.id);
    const res = await deleteSermonEntry(sermon.id);
    setDeletingId(null);
    if (!res.ok) {
      showMessage('err', res.error || 'Gagal menghapus rekaman.');
      return;
    }
    setSermons((prev) => prev.filter((s) => s.id !== sermon.id));
    showMessage('ok', `Rekaman "${sermon.title}" dan berkas audionya telah dihapus dari server.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900 dark:text-stone-100">
            <Headphones className="h-5 w-5 text-[#7F1D1D] dark:text-amber-400" />
            <span>Khotbah &amp; Renungan (Audio CasaOS)</span>
          </h2>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
            Berkas audio (.mp3, .m4a, .aac, .ogg, .wav maks. 120 MB) disimpan permanen di folder{' '}
            <code className="rounded bg-stone-100 px-1 py-0.5 dark:bg-stone-800">data/audio/</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSermons()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-200 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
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

      {/* Form Unggah Rekaman */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-stone-200/80 bg-[#F4F6F9] p-5 dark:border-stone-800 dark:bg-[#161A22]"
      >
        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
          Unggah Rekaman Khotbah / Renungan Baru
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Judul Khotbah / Renungan *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Hidup yang Berbuah di Dalam Kristus"
              className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Kategori *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SermonCategory)}
              className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
            >
              <option value="Khotbah Minggu">Khotbah Minggu</option>
              <option value="Khotbah Unsur">Khotbah Unsur</option>
              <option value="Renungan Suara">Renungan Suara</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Pelayan Firman *
            </label>
            <input
              type="text"
              required
              value={preacher}
              onChange={(e) => setPreacher(e.target.value)}
              placeholder="Contoh: Pdt. Hendra Siahaya, S.Th"
              className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Nats Alkitab
            </label>
            <input
              type="text"
              value={scripture}
              onChange={(e) => setScripture(e.target.value)}
              placeholder="Contoh: Yohanes 15:1-8"
              className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Tanggal Ibadah / Renungan *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              File Audio (.mp3, .m4a, .aac, .ogg, .wav — maks. 120 MB) *
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.m4a,.aac,.ogg,.wav,audio/*"
              disabled={uploading}
              onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#7F1D1D] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-200"
            />
            {audioFile && (
              <p className="mt-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Terpilih: {audioFile.name} ({formatBytes(audioFile.size)})
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
            Ringkasan
          </label>
          <textarea
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Tuliskan ringkasan singkat pesan firman..."
            className="mt-1 w-full rounded-xl border border-stone-200 bg-white p-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
            Pokok-pokok Khotbah (satu poin per baris)
          </label>
          <textarea
            rows={3}
            value={keyPoints}
            onChange={(e) => setKeyPoints(e.target.value)}
            placeholder={`Tetap tinggal di dalam Kristus\nMenghasilkan buah kasih dalam keluarga\nSetia melayani di tengah tantangan`}
            className="mt-1 w-full rounded-xl border border-stone-200 bg-white p-3.5 text-sm text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100"
          />
        </div>

        {uploading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#7F1D1D] dark:text-amber-300">
              <span>Mengunggah rekaman ke CasaOS...</span>
              <span>{uploadPercent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
              <div
                className="h-full rounded-full bg-[#7F1D1D] transition-all dark:bg-amber-400"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#7F1D1D] px-6 text-xs font-bold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? `Mengunggah (${uploadPercent}%)...` : 'Unggah & Terbitkan Audio'}</span>
          </button>
        </div>
      </form>

      {/* Daftar Rekaman Tersimpan */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
          Daftar Rekaman di Server ({sermons.length})
        </h3>
        {loading ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">Memuat daftar rekaman...</p>
        ) : sermons.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-xs text-stone-500 dark:border-stone-700 dark:text-stone-400">
            Belum ada rekaman audio di folder <code className="font-mono">data/audio/</code>.
          </div>
        ) : (
          <div className="space-y-3">
            {sermons.map((sermon) => (
              <div
                key={sermon.id}
                className="flex flex-col gap-3 rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-[#1E232D] md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <span className="text-[#7F1D1D] dark:text-amber-300">{sermon.category}</span>
                    <span className="text-stone-400">·</span>
                    <span className="text-stone-500 dark:text-stone-400">{sermon.date}</span>
                    <span className="text-stone-400">·</span>
                    <span className="text-stone-500 dark:text-stone-400">
                      {formatBytes(sermon.sizeBytes)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    {sermon.title}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    {sermon.preacher}
                    {sermon.scripture ? ` · ${sermon.scripture}` : ''}
                  </p>
                  <audio
                    controls
                    preload="none"
                    src={sermon.audioUrl}
                    className="mt-2 h-9 w-full max-w-md"
                  />
                </div>

                <button
                  type="button"
                  disabled={deletingId === sermon.id}
                  onClick={() => void handleDelete(sermon)}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-red-50 px-4 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingId === sermon.id ? 'Menghapus...' : 'Hapus'}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
