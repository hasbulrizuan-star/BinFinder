import React from 'react';
import { Upload, ClipboardPaste, Table2, ShieldCheck, Search, RotateCcw } from 'lucide-react';

interface EmptyStateProps {
  onImportClick: () => void;
  onPasteClick: () => void;
  onLoadSample: () => void;
  onRestoreBaseData?: () => void;
  isLoadingBaseData?: boolean;
  isDragging?: boolean;
}

const SUPPORTED_FORMATS = ['.XLSX', '.CSV', '.TSV', '.TXT'];

export const EmptyState: React.FC<EmptyStateProps> = ({
  onImportClick,
  onPasteClick,
  onLoadSample,
  onRestoreBaseData,
  isLoadingBaseData = false,
  isDragging = false,
}) => {
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-8 sm:py-14 industrial-grid">
      <div
        className={`w-full max-w-2xl rounded-2xl bg-white dark:bg-[#131C2E] border-2 border-dashed p-6 sm:p-10 transition-colors ${
          isDragging
            ? 'border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/20'
            : 'border-slate-300 dark:border-slate-700'
        }`}
      >
        {/* Minimal industrial rack graphic */}
        <div className="w-14 h-14 rounded-2xl bg-[#0F172A] dark:bg-slate-800 flex items-center justify-center mb-6 shadow-sm">
          <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
            <rect x="4" y="4" width="32" height="32" rx="4" fill="none" stroke="#475569" strokeWidth="2.5" />
            <line x1="4" y1="15" x2="36" y2="15" stroke="#475569" strokeWidth="2.2" />
            <line x1="4" y1="25" x2="36" y2="25" stroke="#475569" strokeWidth="2.2" />
            <line x1="20" y1="4" x2="20" y2="36" stroke="#475569" strokeWidth="2.2" />
            <rect x="22" y="17" width="12" height="6" rx="1.5" fill="#F59E0B" />
          </svg>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
          Load your warehouse inventory list
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
          Import an Excel workbook or text spreadsheet into offline browser memory. BinFinder detects headers, maps part numbers and bin locations automatically, and keeps everything searchable with zero signal.
        </p>

        {/* Supported format tags */}
        <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Supported file formats">
          {SUPPORTED_FORMATS.map((fmt) => (
            <span
              key={fmt}
              className="font-mono text-xs font-semibold tracking-wide px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            >
              {fmt}
            </span>
          ))}
          <span className="text-xs text-slate-500 dark:text-slate-400 ml-1">
            Multi-sheet workbooks · Drag &amp; drop on desktop
          </span>
        </div>

        {/* Primary actions */}
        <div className="mt-7 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onImportClick}
            className="min-h-[50px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2.5 px-6 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-semibold text-sm sm:text-base transition-all whitespace-nowrap shadow-sm"
          >
            <Upload className="w-4.5 h-4.5 shrink-0" />
            <span>Import File</span>
          </button>

          <button
            type="button"
            onClick={onPasteClick}
            className="min-h-[50px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2.5 px-6 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm sm:text-base transition-colors whitespace-nowrap"
          >
            <ClipboardPaste className="w-4.5 h-4.5 shrink-0" />
            <span>Paste Table</span>
          </button>
        </div>

        {/* Feature highlights as clean unboxed hairline row */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-start gap-2.5">
            <Table2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>Auto-detects headers, delimiters, and extra columns</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Search className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>Instant ranked lookup across SKU, bin, and zone</span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
            <span>100% local device memory — no server or account</span>
          </div>
        </div>

        {/* Restore built-in base list or optional sample preview */}
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Want to reload the built-in data?
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {onRestoreBaseData && (
              <button
                type="button"
                disabled={isLoadingBaseData}
                onClick={onRestoreBaseData}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-lg text-sm font-semibold text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{isLoadingBaseData ? 'Loading…' : 'Restore default bin list'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLoadSample}
              className="min-h-[44px] inline-flex items-center px-3 rounded-lg text-sm font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors whitespace-nowrap"
            >
              Preview sample list
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
