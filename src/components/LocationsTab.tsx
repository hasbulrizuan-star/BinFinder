import React from 'react';
import { ChevronRight, MapPin } from 'lucide-react';
import type { ZoneSummary } from '../types/inventory';

interface LocationsTabProps {
  zones: ZoneSummary[];
  activeZone: string | null;
  totalBins: number;
  totalItems: number;
  onSelectZone: (zone: string) => void;
  onImportClick: () => void;
}

export const LocationsTab: React.FC<LocationsTabProps> = ({
  zones,
  activeZone,
  totalBins,
  totalItems,
  onSelectZone,
  onImportClick,
}) => {
  if (zones.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="text-center max-w-sm">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-4">
            <MapPin className="w-6 h-6 text-slate-400" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">No locations indexed yet</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Import an inventory file and BinFinder will automatically group items by Zone and Aisle.
          </p>
          <button
            type="button"
            onClick={onImportClick}
            className="mt-5 min-h-[48px] px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
          >
            Import File
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Locations by Zone
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{zones.length}</span> zones
              <span aria-hidden="true"> · </span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{totalBins}</span> unique bins
              <span aria-hidden="true"> · </span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{totalItems}</span> items
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {zones.map((z) => {
            const isActive = activeZone === z.zone;
            return (
              <button
                key={z.zone}
                type="button"
                onClick={() => onSelectZone(z.zone)}
                className={`text-left rounded-2xl p-5 border transition-all min-h-[124px] flex flex-col justify-between group ${
                  isActive
                    ? 'bg-[#0F172A] dark:bg-slate-800 border-amber-400 text-white shadow-md'
                    : 'bg-white dark:bg-[#131C2E] border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-400/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-block font-mono text-base font-bold px-2.5 py-1 rounded-md ${
                        isActive
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-amber-400/95 text-slate-950'
                      }`}
                    >
                      {z.zone}
                    </span>
                  </div>
                  <ChevronRight
                    className={`w-5 h-5 mt-1 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      isActive ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                </div>

                <div className="mt-4">
                  <div className={`text-sm font-semibold tabular-nums ${isActive ? 'text-slate-100' : 'text-slate-900 dark:text-slate-100'}`}>
                    {z.itemCount.toLocaleString()} {z.itemCount === 1 ? 'item' : 'items'}
                    <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                    {z.uniqueBins.toLocaleString()} {z.uniqueBins === 1 ? 'bin' : 'bins'}
                  </div>
                  {z.sampleBins.length > 0 && (
                    <div
                      className={`mt-1.5 font-mono text-xs truncate ${
                        isActive ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {z.sampleBins.join(' · ')}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
