import React, { useEffect, useState } from 'react';
import { BookOpen, Music } from 'lucide-react';
import { AlkitabPage } from './AlkitabPage';
import { NyanyianRohaniPage } from './NyanyianRohaniPage';

export type AlkitabKidungTab = 'alkitab' | 'kidung';

export const AlkitabKidungPage: React.FC<{ initialTab?: AlkitabKidungTab }> = ({
  initialTab = 'alkitab',
}) => {
  const [activeTab, setActiveTab] = useState<AlkitabKidungTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Alkitab & Kidung Pujian"
        className="mx-auto grid max-w-4xl grid-cols-1 gap-2 rounded-[22px] bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:grid-cols-2 print:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'alkitab'}
          onClick={() => setActiveTab('alkitab')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'alkitab'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <BookOpen className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Alkitab</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'alkitab'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              66 Kitab Terjemahan Baru &amp; Pencarian
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'kidung'}
          onClick={() => setActiveTab('kidung')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'kidung'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <Music className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Kidung Pujian</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'kidung'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              KJ, PKJ, NKB, DSL &amp; NR
            </p>
          </div>
        </button>
      </div>

      {activeTab === 'alkitab' ? <AlkitabPage /> : <NyanyianRohaniPage />}
    </div>
  );
};
