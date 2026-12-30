import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Music,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { HymnBook, LiturgyStep, UnsurLiturgyModel } from '../types/church';
import { STANDARD_MODEL_CODES } from '../data/unsurLiturgiesData';

interface UnsurLiturgyEditorModalProps {
  model: UnsurLiturgyModel | null;
  onClose: () => void;
  onSave: (updated: UnsurLiturgyModel) => void;
}

const HYMN_BOOKS: HymnBook[] = ['KJ', 'PKJ', 'NKB', 'DSL', 'NR'];

export const UnsurLiturgyEditorModal: React.FC<UnsurLiturgyEditorModalProps> = ({
  model,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<UnsurLiturgyModel | null>(null);

  useEffect(() => {
    if (model) {
      setDraft({
        ...model,
        steps: model.steps
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            ...s,
            hymnRef: s.hymnRef ? { ...s.hymnRef } : undefined,
          })),
      });
    } else {
      setDraft(null);
    }
  }, [model]);

  useEffect(() => {
    if (!model) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [model, onClose]);

  if (!model || !draft) return null;

  const updateStep = (stepId: string, patch: Partial<LiturgyStep>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            steps: prev.steps.map((s) =>
              s.id === stepId ? { ...s, ...patch } : s
            ),
          }
        : prev
    );
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.steps.length) return;
    const next = [...draft.steps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDraft({
      ...draft,
      steps: next.map((s, idx) => ({ ...s, order: idx + 1 })),
    });
  };

  const toggleHymnRef = (step: LiturgyStep) => {
    if (step.hymnRef) {
      updateStep(step.id, { hymnRef: undefined });
    } else {
      updateStep(step.id, {
        hymnRef: {
          book: 'KJ',
          number: 1,
          title: '',
          versesToSing: 'Bait 1 & 2',
        },
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized: UnsurLiturgyModel = {
      ...draft,
      modelCode: draft.modelCode.trim() || model.modelCode,
      title: draft.title.trim() || model.title,
      subtitle: draft.subtitle.trim(),
      theme: draft.theme.trim(),
      occasionHint: draft.occasionHint.trim(),
      steps: draft.steps.map((s, idx) => ({
        ...s,
        order: idx + 1,
        section: s.section.trim() || `Bagian ${idx + 1}`,
        instruction: s.instruction?.trim() || undefined,
        leaderText: s.leaderText,
        congregationText: s.congregationText?.trim() || undefined,
        hymnRef:
          s.hymnRef && s.hymnRef.number > 0
            ? {
                ...s.hymnRef,
                title: s.hymnRef.title.trim() || `${s.hymnRef.book} No. ${s.hymnRef.number}`,
                versesToSing: s.hymnRef.versesToSing.trim() || 'Bait 1',
              }
            : undefined,
      })),
    };
    onSave(normalized);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-unsur-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl dark:bg-[#161A22]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7F1D1D] dark:text-amber-400">
              {draft.unsur} · {draft.modelCode}
            </p>
            <h2
              id="edit-unsur-modal-title"
              className="text-base font-bold text-stone-900 dark:text-stone-100 sm:text-lg"
            >
              Edit Liturgi Wadah Kategorial
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700 cursor-pointer"
            aria-label="Tutup editor"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Model Liturgi
                </label>
                <select
                  value={draft.modelCode}
                  onChange={(e) => setDraft({ ...draft, modelCode: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  {STANDARD_MODEL_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                  {!STANDARD_MODEL_CODES.includes(
                    draft.modelCode as (typeof STANDARD_MODEL_CODES)[number]
                  ) && <option value={draft.modelCode}>{draft.modelCode}</option>}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Judul Liturgi
                </label>
                <input
                  type="text"
                  required
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Subjudul / Jenis Ibadah
                </label>
                <input
                  type="text"
                  value={draft.subtitle}
                  onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                  Tema Pelayanan
                </label>
                <input
                  type="text"
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Catatan Penggunaan (opsional)
              </label>
              <input
                type="text"
                value={draft.occasionHint}
                onChange={(e) => setDraft({ ...draft, occasionHint: e.target.value })}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            {/* Steps */}
            <div className="flex items-center justify-between border-t border-stone-100 pt-4 dark:border-stone-800">
              <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                Urutan Bagian Liturgi ({draft.steps.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    steps: [
                      ...draft.steps,
                      {
                        id: `ustep-${Date.now()}`,
                        order: draft.steps.length + 1,
                        section: 'Bagian Baru',
                        instruction: '',
                        leaderText: '',
                        congregationText: '',
                      },
                    ],
                  })
                }
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Bagian</span>
              </button>
            </div>

            <div className="space-y-3">
              {draft.steps.map((step, sIdx) => (
                <div
                  key={step.id}
                  className="space-y-2.5 rounded-2xl border border-stone-200 bg-stone-50/75 p-3.5 dark:border-stone-800 dark:bg-stone-800/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-tabular text-xs font-bold text-[#7F1D1D] dark:text-amber-400">
                      Bagian {String(sIdx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveStep(sIdx, -1)}
                        disabled={sIdx === 0}
                        className="rounded-lg p-1 text-stone-500 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-700 cursor-pointer"
                        title="Geser ke atas"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStep(sIdx, 1)}
                        disabled={sIdx === draft.steps.length - 1}
                        className="rounded-lg p-1 text-stone-500 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-700 cursor-pointer"
                        title="Geser ke bawah"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleHymnRef(step)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                          step.hymnRef
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'text-stone-500 hover:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-700'
                        }`}
                        title="Tambah / hapus referensi nyanyian"
                      >
                        <Music className="h-3.5 w-3.5" />
                        <span>{step.hymnRef ? 'Hapus Kidung' : '+ Kidung'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            steps: draft.steps.filter((s) => s.id !== step.id),
                          })
                        }
                        className="rounded-lg p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        title="Hapus Bagian"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={step.section}
                      onChange={(e) => updateStep(step.id, { section: e.target.value })}
                      placeholder="Nama Bagian"
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                    <input
                      type="text"
                      value={step.instruction || ''}
                      onChange={(e) => updateStep(step.id, { instruction: e.target.value })}
                      placeholder="Petunjuk (opsional)"
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={step.leaderText}
                    onChange={(e) => updateStep(step.id, { leaderText: e.target.value })}
                    placeholder="Teks Pemimpin / Pelayan..."
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                  <textarea
                    rows={2}
                    value={step.congregationText || ''}
                    onChange={(e) => updateStep(step.id, { congregationText: e.target.value })}
                    placeholder="Respon Peserta / Jemaat (opsional)..."
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />

                  {step.hymnRef && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-amber-50/80 p-2.5 dark:bg-amber-950/25 sm:grid-cols-4">
                      <select
                        value={step.hymnRef.book}
                        onChange={(e) =>
                          updateStep(step.id, {
                            hymnRef: {
                              ...step.hymnRef!,
                              book: e.target.value as HymnBook,
                            },
                          })
                        }
                        className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs font-semibold text-stone-900 dark:border-amber-900/50 dark:bg-stone-900 dark:text-stone-100"
                      >
                        {HYMN_BOOKS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={step.hymnRef.number}
                        onChange={(e) =>
                          updateStep(step.id, {
                            hymnRef: {
                              ...step.hymnRef!,
                              number: Math.max(1, Number(e.target.value) || 1),
                            },
                          })
                        }
                        placeholder="No."
                        className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs text-stone-900 dark:border-amber-900/50 dark:bg-stone-900 dark:text-stone-100"
                      />
                      <input
                        type="text"
                        value={step.hymnRef.title}
                        onChange={(e) =>
                          updateStep(step.id, {
                            hymnRef: {
                              ...step.hymnRef!,
                              title: e.target.value,
                            },
                          })
                        }
                        placeholder="Judul Nyanyian"
                        className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs text-stone-900 dark:border-amber-900/50 dark:bg-stone-900 dark:text-stone-100"
                      />
                      <input
                        type="text"
                        value={step.hymnRef.versesToSing}
                        onChange={(e) =>
                          updateStep(step.id, {
                            hymnRef: {
                              ...step.hymnRef!,
                              versesToSing: e.target.value,
                            },
                          })
                        }
                        placeholder="Bait (mis. 1 & 2)"
                        className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs text-stone-900 dark:border-amber-900/50 dark:bg-stone-900 dark:text-stone-100"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5 dark:border-stone-800 dark:bg-[#12161E]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7F1D1D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#68151B] dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Perubahan {draft.modelCode}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
