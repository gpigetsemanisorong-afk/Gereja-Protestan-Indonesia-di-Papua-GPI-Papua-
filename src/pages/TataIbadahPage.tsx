import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Church,
  Layers,
  Lock,
  Music,
  Pencil,
  Printer,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { Hymn, LiturgyStep, UnsurLiturgyModel, UnsurName } from '../types/church';
import { sortUnsurModels } from '../data/unsurLiturgiesData';
import { ReadingToolbar } from '../components/Navbar';
import { UnsurLiturgyEditorModal } from '../components/UnsurLiturgyEditorModal';

export type TataIbadahTab = 'gereja' | 'wadah';

const UNSUR_META: { id: UnsurName; label: string; fullName: string }[] = [
  { id: 'PERPRI', label: 'PERPRI', fullName: 'Persekutuan Kaum Pria' },
  { id: 'PERWATA', label: 'PERWATA', fullName: 'Persekutuan Kaum Wanita' },
  { id: 'PP', label: 'PP', fullName: 'Persekutuan Pemuda' },
  { id: 'PAR', label: 'PAR', fullName: 'Pelayanan Anak & Remaja' },
  { id: 'LANSIA', label: 'LANSIA', fullName: 'Persekutuan Lanjut Usia' },
];

interface LiturgyStepsListProps {
  steps: LiturgyStep[];
  hymns: Hymn[];
  readingTextClass: string;
  leaderLabel: string;
  congregationLabel: string;
}

const LiturgyStepsList: React.FC<LiturgyStepsListProps> = ({
  steps,
  hymns,
  readingTextClass,
  leaderLabel,
  congregationLabel,
}) => {
  const findHymn = (book: string, num: number) =>
    hymns.find((h) => h.book === book && h.number === num);

  return (
    <ol className="mt-6 space-y-7">
      {steps
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((step) => {
          const linkedHymn = step.hymnRef
            ? findHymn(step.hymnRef.book, step.hymnRef.number)
            : undefined;

          return (
            <li
              key={step.id}
              className="border-b border-stone-100 pb-7 last:border-b-0 last:pb-0 dark:border-stone-800/80"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-tabular text-xs font-bold text-[#7F1D1D] dark:text-amber-400">
                  {String(step.order).padStart(2, '0')}.
                </span>
                <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                  {step.section}
                </h2>
              </div>

              {step.instruction && (
                <p className="mt-1.5 text-xs italic text-stone-500 dark:text-stone-400">
                  Petunjuk: {step.instruction}
                </p>
              )}

              <div className={`mt-3 space-y-3 font-reading ${readingTextClass}`}>
                {step.leaderText && (
                  <p className="text-stone-800 dark:text-stone-200">
                    <span className="mr-2 font-sans text-xs font-bold uppercase tracking-wide text-[#7F1D1D] dark:text-amber-400">
                      {leaderLabel}:
                    </span>
                    {step.leaderText}
                  </p>
                )}

                {step.congregationText && (
                  <p className="rounded-2xl bg-[#F4F6F9] p-4 text-stone-900 dark:bg-[#1E232D] dark:text-stone-100">
                    <span className="mr-2 font-sans text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {congregationLabel}:
                    </span>
                    {step.congregationText}
                  </p>
                )}
              </div>

              {step.hymnRef && (
                <div className="mt-4 rounded-2xl bg-amber-50/75 p-4 dark:bg-amber-950/25">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#7F1D1D] dark:text-amber-300">
                      <Music className="h-4 w-4" />
                      <span>
                        {step.hymnRef.book} No. {step.hymnRef.number} — {step.hymnRef.title}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
                      Dinyanyikan: {step.hymnRef.versesToSing}
                    </span>
                  </div>

                  {linkedHymn ? (
                    <div
                      className={`mt-3 space-y-3 font-reading text-stone-800 dark:text-stone-200 ${readingTextClass}`}
                    >
                      {linkedHymn.verses.map((v) => (
                        <div key={v.number} className="flex gap-2.5">
                          <span className="font-tabular pt-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                            {v.number}.
                          </span>
                          <p className="whitespace-pre-line">{v.text}</p>
                        </div>
                      ))}
                      {linkedHymn.chorus && (
                        <div className="rounded-xl bg-white/80 p-3 dark:bg-[#161A22]/80">
                          <p className="font-sans text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            Refrein
                          </p>
                          <p className="mt-1 whitespace-pre-line italic">
                            {linkedHymn.chorus}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                      Lirik nyanyian tersedia di menu Kidung Pujian.
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
    </ol>
  );
};

export const TataIbadahPage: React.FC<{ initialTab?: TataIbadahTab }> = ({
  initialTab = 'gereja',
}) => {
  const {
    data,
    readingTextClass,
    currentUserRole,
    updateData,
    logActivity,
    openMenuSheet,
  } = usePortal();
  const { liturgy, hymns, unsurLiturgies } = data;

  const canEditLiturgy =
    currentUserRole === 'superuser' ||
    currentUserRole === 'admin1' ||
    currentUserRole === 'admin2';

  const [activeTab, setActiveTab] = useState<TataIbadahTab>(initialTab);
  const [selectedUnsur, setSelectedUnsur] = useState<UnsurName>('PERPRI');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [editingModel, setEditingModel] = useState<UnsurLiturgyModel | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const modelsByUnsur = useMemo(() => {
    const map = new Map<UnsurName, UnsurLiturgyModel[]>();
    UNSUR_META.forEach((u) => map.set(u.id, []));
    sortUnsurModels(unsurLiturgies).forEach((m) => {
      const list = map.get(m.unsur) || [];
      list.push(m);
      map.set(m.unsur, list);
    });
    return map;
  }, [unsurLiturgies]);

  const currentModels = useMemo(
    () => modelsByUnsur.get(selectedUnsur) || [],
    [modelsByUnsur, selectedUnsur]
  );

  const activeModel =
    currentModels.find((m) => m.id === selectedModelId) || currentModels[0] || null;

  const activeUnsurInfo = UNSUR_META.find((u) => u.id === selectedUnsur)!;

  const handleSaveModel = (updated: UnsurLiturgyModel) => {
    updateData((prev) => ({
      ...prev,
      unsurLiturgies: prev.unsurLiturgies.map((m) =>
        m.id === updated.id ? updated : m
      ),
    }));
    logActivity({
      category: 'Liturgi',
      action: 'Edit Liturgi Wadah Kategorial',
      detail: `${updated.unsur} (${updated.modelCode}) — ${updated.title}`,
    });
    setSelectedModelId(updated.id);
    setSaveNotice(`Perubahan ${updated.unsur} (${updated.modelCode}) berhasil disimpan.`);
    window.setTimeout(() => setSaveNotice(null), 4000);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <ReadingToolbar
        title="Tata Ibadah"
        subtitle={
          activeTab === 'gereja'
            ? `Liturgi Ibadah Gereja · ${liturgy.sundayName} · ${liturgy.date}`
            : 'Liturgi Wadah Kategorial · Model A, B, C & D untuk semua wadah'
        }
      />

      {saveNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 print:hidden"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Pilihan Jenis Liturgi: Ibadah Gereja & Wadah Kategorial */}
      <div
        role="tablist"
        aria-label="Jenis Tata Ibadah"
        className="grid grid-cols-1 gap-2 rounded-[22px] bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:grid-cols-2 print:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'gereja'}
          onClick={() => setActiveTab('gereja')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'gereja'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <Church className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Liturgi Ibadah Gereja</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'gereja'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              Tata ibadah minggu &amp; lirik terintegrasi
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'wadah'}
          onClick={() => setActiveTab('wadah')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'wadah'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <Layers className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Liturgi Wadah Kategorial</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'wadah'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              Model A–D · PAR, PP, PERWATA, PERPRI, LANSIA
            </p>
          </div>
        </button>
      </div>

      {activeTab === 'gereja' ? (
        <article className="rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-6 dark:border-stone-800/80">
            <div>
              <p className="text-xs font-semibold text-[#7F1D1D] dark:text-amber-400">
                {liturgy.sundayName} · {liturgy.date}
              </p>
              <h1 className="mt-1.5 text-2xl font-bold text-stone-900 dark:text-stone-100 sm:text-3xl">
                {liturgy.title}
              </h1>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                Tema: <strong>{liturgy.theme}</strong>
              </p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-stone-500 dark:text-stone-400">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Bacaan: {liturgy.scriptureReading}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-[#7F1D1D] dark:text-amber-400" />
                  Pelayan Firman: {liturgy.preacher}
                </span>
                <span>Liturgos: {liturgy.liturgos}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#F4F6F9] px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700 print:hidden cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak Liturgi</span>
            </button>
          </div>

          <LiturgyStepsList
            steps={liturgy.steps}
            hymns={hymns}
            readingTextClass={readingTextClass}
            leaderLabel="Pelayan"
            congregationLabel="Jemaat"
          />
        </article>
      ) : (
        <div className="space-y-5">
          {/* Wadah Kategorial Filter & Model Dropdown */}
          <div className="space-y-4 rounded-[24px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:p-5 print:hidden">
            <div>
              <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                1. Pilih Wadah Kategorial
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {UNSUR_META.map((u) => {
                  const count = modelsByUnsur.get(u.id)?.length || 0;
                  const active = selectedUnsur === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setSelectedUnsur(u.id);
                        const first = modelsByUnsur.get(u.id)?.[0];
                        setSelectedModelId(first?.id || '');
                      }}
                      className={`flex min-h-[58px] flex-col justify-between rounded-2xl p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
                          : 'bg-[#F4F6F9] text-stone-800 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{u.label}</span>
                        <span
                          className={`font-tabular text-[11px] font-semibold ${
                            active
                              ? 'text-amber-200 dark:text-stone-900'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {count} Model
                        </span>
                      </div>
                      <span
                        className={`mt-1 truncate text-[11px] ${
                          active
                            ? 'text-stone-100 dark:text-stone-900/90'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {u.fullName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dropdown Model A, B, C, D */}
            <div className="border-t border-stone-100 pt-4 dark:border-stone-800/80">
              <label
                htmlFor="unsur-model-select"
                className="block px-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400"
              >
                2. Pilih Model Liturgi {activeUnsurInfo.label} (Model A–D)
              </label>
              <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <select
                    id="unsur-model-select"
                    value={activeModel?.id || ''}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    disabled={currentModels.length === 0}
                    className="w-full min-h-[46px] appearance-none rounded-2xl border border-stone-200 bg-[#F4F6F9] pl-4 pr-10 text-sm font-semibold text-stone-900 outline-none transition-colors focus:border-[#7F1D1D] focus:ring-2 focus:ring-[#7F1D1D]/15 dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-100 dark:focus:border-amber-400 cursor-pointer"
                  >
                    {currentModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.modelCode} — {model.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-stone-500 dark:text-stone-400" />
                </div>

                {activeModel && canEditLiturgy ? (
                  <button
                    type="button"
                    onClick={() => setEditingModel(activeModel)}
                    className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#7F1D1D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#68151B] dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>Edit {activeModel.modelCode}</span>
                  </button>
                ) : activeModel ? (
                  <button
                    type="button"
                    onClick={() => openMenuSheet(true)}
                    className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5 text-[#7F1D1D] dark:text-amber-400" />
                    <span>Masuk Admin untuk Edit</span>
                  </button>
                ) : null}
              </div>
              <p className="mt-1.5 px-1 text-xs text-stone-500 dark:text-stone-400">
                {activeUnsurInfo.fullName} · Tersedia {currentModels.length} model liturgi.
              </p>
            </div>
          </div>

          {/* Selected Model Full Liturgy Content */}
          <article className="rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:p-8">
            {activeModel ? (
              <div>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-6 dark:border-stone-800/80">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#7F1D1D] dark:text-amber-400">
                      {activeUnsurInfo.label} · {activeModel.modelCode}
                    </p>
                    <h1 className="mt-1.5 text-2xl font-bold text-stone-900 dark:text-stone-100 sm:text-3xl">
                      {activeModel.title}
                    </h1>
                    <p className="mt-1 text-sm font-medium text-stone-600 dark:text-stone-400">
                      {activeModel.subtitle}
                    </p>
                    <div className="mt-3 space-y-1 text-xs text-stone-600 dark:text-stone-300">
                      <p className="flex items-start gap-1.5">
                        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>
                          Tema Pelayanan: <strong>{activeModel.theme}</strong>
                        </span>
                      </p>
                      {activeModel.occasionHint && (
                        <p className="flex items-start gap-1.5 text-stone-500 dark:text-stone-400">
                          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7F1D1D] dark:text-amber-400" />
                          <span>{activeModel.occasionHint}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#F4F6F9] px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700 print:hidden cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Cetak Liturgi</span>
                  </button>
                </div>

                <LiturgyStepsList
                  steps={activeModel.steps}
                  hymns={hymns}
                  readingTextClass={readingTextClass}
                  leaderLabel="Pemimpin"
                  congregationLabel="Peserta / Jemaat"
                />
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
                Pilih wadah kategorial dan model liturgi di atas untuk membaca tata ibadah.
              </div>
            )}
          </article>
        </div>
      )}

      <UnsurLiturgyEditorModal
        model={editingModel}
        onClose={() => setEditingModel(null)}
        onSave={handleSaveModel}
      />
    </div>
  );
};
