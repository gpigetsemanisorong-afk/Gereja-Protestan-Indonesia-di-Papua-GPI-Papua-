import React, { useEffect, useState } from 'react';
import { Camera, Headphones } from 'lucide-react';
import { KhotbahRenunganPage } from './KhotbahRenunganPage';
import { GaleriKegiatanPage } from './GaleriKegiatanPage';

export type MultimediaTab = 'khotbah' | 'galeri';

export const MultimediaPage: React.FC<{ initialTab?: MultimediaTab }> = ({
  initialTab = 'khotbah',
}) => {
  const [activeTab, setActiveTab] = useState<MultimediaTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Multimedia"
        className="mx-auto grid max-w-4xl grid-cols-1 gap-2 rounded-[22px] bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#161A22] sm:grid-cols-2 print:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'khotbah'}
          onClick={() => setActiveTab('khotbah')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'khotbah'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <Headphones className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Khotbah &amp; Renungan</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'khotbah'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              Rekaman audio ibadah &amp; renungan suara
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'galeri'}
          onClick={() => setActiveTab('galeri')}
          className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
            activeTab === 'galeri'
              ? 'bg-[#7F1D1D] text-white dark:bg-amber-400 dark:text-stone-950'
              : 'bg-[#F4F6F9] text-stone-700 hover:bg-stone-200/70 dark:bg-[#1E232D] dark:text-stone-200 dark:hover:bg-stone-700'
          }`}
        >
          <Camera className="h-4.5 w-4.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Galeri Kegiatan</p>
            <p
              className={`truncate text-[11px] ${
                activeTab === 'galeri'
                  ? 'text-amber-100 dark:text-stone-900/80'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              Album foto, video &amp; dokumentasi jemaat
            </p>
          </div>
        </button>
      </div>

      {activeTab === 'khotbah' ? <KhotbahRenunganPage /> : <GaleriKegiatanPage />}
    </div>
  );
};
