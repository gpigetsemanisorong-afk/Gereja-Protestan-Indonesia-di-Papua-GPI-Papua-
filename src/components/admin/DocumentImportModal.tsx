import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  SektorName,
  ServiceSchedule,
  UnitName,
  UnsurName,
  WartaBirthday,
  WartaItem,
  WartaPastoralNews,
} from '../../types/church';

export type ImportSaveMode = 'append' | 'replace';

interface BaseProps {
  open: boolean;
  fileName: string;
  fileType: 'docx' | 'pdf';
  rawText: string;
  onClose: () => void;
}

interface WartaModalProps extends BaseProps {
  mode: 'warta';
  initialWarta: WartaItem;
  onConfirmWarta: (item: WartaItem, saveMode: ImportSaveMode) => void;
}

interface JadwalModalProps extends BaseProps {
  mode: 'jadwal';
  initialSchedules: ServiceSchedule[];
  onConfirmSchedules: (items: ServiceSchedule[], saveMode: ImportSaveMode) => void;
}

export type DocumentImportModalProps = WartaModalProps | JadwalModalProps;

const UNSUR_OPTIONS: UnsurName[] = ['PAR', 'PP', 'PERWATA', 'PERPRI', 'LANSIA'];
const SEKTOR_OPTIONS: SektorName[] = ['Sektor Filadelfia', 'Sektor Petra'];
const UNIT_OPTIONS: UnitName[] = ['Unit Rehoboth', 'Unit Silo', 'Unit Pniel', 'Unit Siloam'];

export const DocumentImportModal: React.FC<DocumentImportModalProps> = (props) => {
  const { open, fileName, fileType, rawText, onClose } = props;
  const [saveMode, setSaveMode] = useState<ImportSaveMode>('append');
  const [showRawText, setShowRawText] = useState(false);

  // Warta draft state
  const [wTitle, setWTitle] = useState('');
  const [wEdition, setWEdition] = useState('');
  const [wDate, setWDate] = useState('');
  const [wSummary, setWSummary] = useState('');
  const [wAnnouncementsText, setWAnnouncementsText] = useState('');
  const [wBirthdays, setWBirthdays] = useState<WartaBirthday[]>([]);
  const [wPastoral, setWPastoral] = useState<WartaPastoralNews[]>([]);
  const [wAllowPdf, setWAllowPdf] = useState(true);

  // Jadwal draft state
  const [schedules, setSchedules] = useState<ServiceSchedule[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSaveMode('append');
    setShowRawText(false);
    setValidationError(null);

    if (props.mode === 'warta') {
      const w = props.initialWarta;
      setWTitle(w.title || '');
      setWEdition(w.edition || '');
      setWDate(w.date || '');
      setWSummary(w.summary || '');
      setWAnnouncementsText((w.announcements || []).join('\n'));
      setWBirthdays((w.birthdays || []).map((b) => ({ ...b })));
      setWPastoral((w.pastoralNews || []).map((p) => ({ ...p })));
      setWAllowPdf(w.allowPdfDownload);
    } else {
      setSchedules((props.initialSchedules || []).map((s) => ({ ...s })));
      if (props.initialSchedules.length === 0) {
        setShowRawText(true);
      }
    }
  }, [open, props.mode, fileName, rawText]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const fileLabel = fileType === 'docx' ? 'Word (.docx)' : 'PDF (.pdf)';

  const handleSave = () => {
    setValidationError(null);

    if (props.mode === 'warta') {
      const trimmedTitle = wTitle.trim();
      if (!trimmedTitle) {
        setValidationError('Judul Warta wajib diisi.');
        return;
      }
      const announcements = wAnnouncementsText
        .split(/\r\n|\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const birthdays = wBirthdays
        .map((b) => ({
          name: b.name.trim(),
          date: b.date.trim() || '-',
          unit: b.unit.trim() || '-',
        }))
        .filter((b) => b.name.length > 0);
      const pastoralNews = wPastoral
        .map((p) => ({
          type: p.type,
          name: p.name.trim(),
          detail: p.detail.trim() || '-',
        }))
        .filter((p) => p.name.length > 0);

      props.onConfirmWarta(
        {
          id: props.initialWarta.id || `warta-${Date.now()}`,
          edition: wEdition.trim() || 'Edisi Terbaru',
          title: trimmedTitle,
          date: wDate.trim() || 'Minggu Ini',
          summary: wSummary.trim(),
          announcements,
          birthdays,
          pastoralNews,
          allowPdfDownload: wAllowPdf,
          pdfUrl: props.initialWarta.pdfUrl || '',
        },
        saveMode
      );
      return;
    }

    const cleaned = schedules
      .map((s) => ({
        ...s,
        title: s.title.trim(),
        date: s.date.trim() || '-',
        time: s.time.trim() || '09.00 WIT',
        location: s.location.trim() || 'Gedung Gereja GPI Getsemani, Malanu',
        mapsQuery: s.location.trim() || 'Gedung Gereja GPI Getsemani, Malanu',
        leader: s.leader.trim() || 'Majelis Jemaat',
        liturgos: s.liturgos?.trim() || undefined,
        notes: s.notes?.trim() || undefined,
        unsur: s.category === 'Unsur' ? s.unsur || 'PAR' : undefined,
        sektor: s.category === 'Sektor/Unit' ? s.sektor : undefined,
        unit: s.category === 'Sektor/Unit' ? s.unit : undefined,
      }))
      .filter((s) => s.title.length > 0);

    if (cleaned.length === 0) {
      setValidationError('Tambahkan minimal 1 baris jadwal ibadah dengan judul terisi.');
      return;
    }

    props.onConfirmSchedules(cleaned, saveMode);
  };

  const addScheduleRow = () => {
    setSchedules((prev) => [
      ...prev,
      {
        id: `sch-import-${Date.now()}-${prev.length + 1}`,
        category: 'Ibadah Minggu',
        title: '',
        date: '',
        time: '09.00 WIT',
        location: 'Gedung Gereja GPI Getsemani, Malanu',
        mapsQuery: 'Gedung Gereja GPI Getsemani, Malanu',
        leader: '',
      },
    ]);
  };

  const updateScheduleRow = (idx: number, patch: Partial<ServiceSchedule>) => {
    setSchedules((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.category === 'Unsur' && !next.unsur) next.unsur = 'PAR';
        if (patch.category === 'Sektor/Unit' && !next.sektor) next.sektor = 'Sektor Filadelfia';
        if (patch.category === 'Sektor/Unit' && !next.unit) next.unit = 'Unit Rehoboth';
        return next;
      })
    );
  };

  const removeScheduleRow = (idx: number) => {
    setSchedules((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Import Dokumen"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 bg-stone-50 px-5 py-4 dark:border-stone-800 dark:bg-stone-950/60">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7F1D1D]/10 text-[#7F1D1D] dark:bg-[#7F1D1D]/30 dark:text-amber-300">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Pratinjau Import {props.mode === 'warta' ? 'Warta Jemaat' : 'Jadwal Ibadah'}
              </h2>
              <p className="truncate text-xs text-stone-600 dark:text-stone-400">
                Sumber: <span className="font-semibold text-stone-800 dark:text-stone-200">{fileName}</span> ({fileLabel})
                {props.mode === 'jadwal' ? ` · ${schedules.length} baris terbaca` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
            aria-label="Tutup pratinjau"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Save Mode Selector */}
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <p className="mb-2 text-xs font-bold text-stone-800 dark:text-stone-200">
              Pilih Cara Menyimpan Data
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="radio"
                  name="import-save-mode"
                  checked={saveMode === 'append'}
                  onChange={() => setSaveMode('append')}
                  className="h-4 w-4 accent-[#7F1D1D]"
                />
                <span>Tambahkan ke data yang ada (disarankan)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="radio"
                  name="import-save-mode"
                  checked={saveMode === 'replace'}
                  onChange={() => setSaveMode('replace')}
                  className="h-4 w-4 accent-[#7F1D1D]"
                />
                <span>Ganti seluruh data saat ini</span>
              </label>
            </div>
            {saveMode === 'replace' && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Seluruh {props.mode === 'warta' ? 'warta' : 'jadwal ibadah'} lama akan digantikan dengan hasil impor ini.
                </span>
              </p>
            )}
          </div>

          {validationError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* WARTA EDITOR */}
          {props.mode === 'warta' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Periksa kembali hasil pembacaan dokumen di bawah ini sebelum disimpan. Anda bebas memperbaiki teks jika ada bagian yang kurang tepat.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                    Judul Warta *
                  </label>
                  <input
                    type="text"
                    value={wTitle}
                    onChange={(e) => setWTitle(e.target.value)}
                    placeholder="Contoh: Warta Jemaat GPI Getsemani"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                    Edisi
                  </label>
                  <input
                    type="text"
                    value={wEdition}
                    onChange={(e) => setWEdition(e.target.value)}
                    placeholder="Edisi 48 / Thn. 2026"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                    Tanggal Terbit
                  </label>
                  <input
                    type="text"
                    value={wDate}
                    onChange={(e) => setWDate(e.target.value)}
                    placeholder="Minggu, 22 November 2026"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                    Ringkasan / Tema
                  </label>
                  <input
                    type="text"
                    value={wSummary}
                    onChange={(e) => setWSummary(e.target.value)}
                    placeholder="Ringkasan singkat isi warta..."
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                  Daftar Pengumuman (1 poin per baris)
                </label>
                <textarea
                  rows={5}
                  value={wAnnouncementsText}
                  onChange={(e) => setWAnnouncementsText(e.target.value)}
                  placeholder="Tulis tiap pengumuman pada baris terpisah..."
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs leading-relaxed text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>

              {/* Birthdays */}
              <div className="rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Daftar HUT / Ulang Tahun ({wBirthdays.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setWBirthdays((prev) => [...prev, { name: '', date: '', unit: '' }])}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>
                {wBirthdays.length === 0 ? (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Belum ada daftar HUT yang terdeteksi otomatis. Anda dapat menambahkannya secara manual jika diperlukan.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {wBirthdays.map((b, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_140px_auto]">
                        <input
                          type="text"
                          value={b.name}
                          onChange={(e) =>
                            setWBirthdays((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                            )
                          }
                          placeholder="Nama warga"
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={b.date}
                          onChange={(e) =>
                            setWBirthdays((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, date: e.target.value } : row))
                            )
                          }
                          placeholder="Tanggal"
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={b.unit}
                          onChange={(e) =>
                            setWBirthdays((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                            )
                          }
                          placeholder="Unit / Sektor"
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <button
                          type="button"
                          onClick={() => setWBirthdays((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          title="Hapus baris"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pastoral News */}
              <div className="rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Berita Pastoral ({wPastoral.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setWPastoral((prev) => [...prev, { type: 'Sakit', name: '', detail: '' }])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>
                {wPastoral.length === 0 ? (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Belum ada berita pastoral yang terdeteksi otomatis.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {wPastoral.map((p, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_1fr_auto]">
                        <select
                          value={p.type}
                          onChange={(e) =>
                            setWPastoral((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, type: e.target.value as WartaPastoralNews['type'] }
                                  : row
                              )
                            )
                          }
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="Sakit">Sakit</option>
                          <option value="Duka">Duka</option>
                          <option value="Sukacita">Sukacita</option>
                        </select>
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) =>
                            setWPastoral((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                            )
                          }
                          placeholder="Nama warga / keluarga"
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={p.detail}
                          onChange={(e) =>
                            setWPastoral((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, detail: e.target.value } : row))
                            )
                          }
                          placeholder="Keterangan"
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <button
                          type="button"
                          onClick={() => setWPastoral((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          title="Hapus baris"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wAllowPdf}
                  onChange={(e) => setWAllowPdf(e.target.checked)}
                  className="h-4 w-4 accent-[#7F1D1D]"
                />
                <span>Izinkan Jemaat Download PDF (bila tautan PDF diisi nanti)</span>
              </label>
            </div>
          )}

          {/* JADWAL EDITOR */}
          {props.mode === 'jadwal' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Periksa dan perbaiki setiap baris jadwal ibadah sebelum disimpan ke portal.
                </p>
                <button
                  type="button"
                  onClick={addScheduleRow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>

              {schedules.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  Tidak ada baris jadwal yang terdeteksi otomatis dari format dokumen ini. Anda dapat melihat teks asli di bagian bawah dan menekan <strong>Tambah Baris</strong> untuk memasukkannya dengan cepat.
                </div>
              ) : (
                <div className="space-y-3">
                  {schedules.map((row, idx) => (
                    <div
                      key={row.id || idx}
                      className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 dark:border-stone-800 dark:bg-stone-950/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                          Jadwal #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeScheduleRow(idx)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select
                          value={row.category}
                          onChange={(e) =>
                            updateScheduleRow(idx, {
                              category: e.target.value as ServiceSchedule['category'],
                            })
                          }
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="Ibadah Minggu">Ibadah Minggu</option>
                          <option value="Unsur">Unsur</option>
                          <option value="Sektor/Unit">Sektor/Unit</option>
                        </select>

                        {row.category === 'Unsur' && (
                          <select
                            value={row.unsur || 'PAR'}
                            onChange={(e) =>
                              updateScheduleRow(idx, { unsur: e.target.value as UnsurName })
                            }
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                          >
                            {UNSUR_OPTIONS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        )}

                        {row.category === 'Sektor/Unit' && (
                          <>
                            <select
                              value={row.sektor || 'Sektor Filadelfia'}
                              onChange={(e) =>
                                updateScheduleRow(idx, { sektor: e.target.value as SektorName })
                              }
                              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                            >
                              {SEKTOR_OPTIONS.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            <select
                              value={row.unit || 'Unit Rehoboth'}
                              onChange={(e) =>
                                updateScheduleRow(idx, { unit: e.target.value as UnitName })
                              }
                              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                            >
                              {UNIT_OPTIONS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={row.title}
                          onChange={(e) => updateScheduleRow(idx, { title: e.target.value })}
                          placeholder="Judul Ibadah *"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800 sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={row.time}
                          onChange={(e) => updateScheduleRow(idx, { time: e.target.value })}
                          placeholder="09.00 WIT"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={row.date}
                          onChange={(e) => updateScheduleRow(idx, { date: e.target.value })}
                          placeholder="Hari, Tanggal"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={row.location}
                          onChange={(e) => updateScheduleRow(idx, { location: e.target.value })}
                          placeholder="Lokasi / Rumah Keluarga"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={row.leader}
                          onChange={(e) => updateScheduleRow(idx, { leader: e.target.value })}
                          placeholder="Pelayan Firman / Pemimpin"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={row.liturgos || ''}
                          onChange={(e) => updateScheduleRow(idx, { liturgos: e.target.value })}
                          placeholder="Liturgos (opsional)"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                        <input
                          type="text"
                          value={row.notes || ''}
                          onChange={(e) => updateScheduleRow(idx, { notes: e.target.value })}
                          placeholder="Catatan (opsional)"
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Raw Extracted Text Reference */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800">
            <button
              type="button"
              onClick={() => setShowRawText((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-stone-800/50 cursor-pointer"
            >
              <span>Lihat Teks Asli Dokumen (untuk mencocokkan isi)</span>
              {showRawText ? (
                <ChevronUp className="h-4 w-4 text-stone-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-500" />
              )}
            </button>
            {showRawText && (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap border-t border-stone-200 bg-stone-50 p-3.5 font-mono text-[11px] leading-relaxed text-stone-700 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
                {rawText}
              </pre>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950/60">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7F1D1D] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#68151B] cursor-pointer shadow-xs"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {saveMode === 'append' ? 'Simpan & Tambahkan' : 'Simpan & Ganti Data'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
