import React from 'react';
import {
  Upload,
  ClipboardPaste,
  Plus,
  Download,
  Trash2,
  FileSpreadsheet,
  Filter,
  HardDrive,
  RotateCcw,
} from 'lucide-react';
import type { DatasetRecord } from '../types/inventory';
import { BASE_DATASET_ID } from '../lib/baseData';
import { PWAInstallButton } from './PWAInstallButton';

interface MemoryFilesTabProps {
  datasets: DatasetRecord[];
  totalItems: number;
  uniqueLocations: number;
  storageEngine: 'indexeddb' | 'localstorage';
  activeDatasetFilter: string | null;
  hasBaseDataset: boolean;
  isLoadingBaseData?: boolean;
  onImportClick: () => void;
  onPasteClick: () => void;
  onAddItemClick: () => void;
  onExportCSV: () => void;
  onFilterByDataset: (datasetId: string) => void;
  onRestoreBaseData: () => void;
  onRequestDeleteDataset: (dataset: DatasetRecord) => void;
  onRequestClearAll: () => void;
}

function formatDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const MemoryFilesTab: React.FC<MemoryFilesTabProps> = ({
  datasets,
  totalItems,
  uniqueLocations,
  storageEngine,
  activeDatasetFilter,
  hasBaseDataset,
  isLoadingBaseData = false,
  onImportClick,
  onPasteClick,
  onAddItemClick,
  onExportCSV,
  onFilterByDataset,
  onRestoreBaseData,
  onRequestDeleteDataset,
  onRequestClearAll,
}) => {
  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Heading */}
        <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Memory &amp; Files
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Stored locally via {storageEngine === 'indexeddb' ? 'IndexedDB' : 'localStorage'} for offline access.
            </p>
          </div>
          <div className="sm:w-auto w-full">
            <PWAInstallButton variant="card" />
          </div>
        </div>

        {/* Metrics row */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#131C2E] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Stored Items</div>
            <div className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              {totalItems.toLocaleString()}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#131C2E] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Unique Bins</div>
            <div className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {uniqueLocations.toLocaleString()}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#131C2E] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Loaded Files</div>
            <div className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              {datasets.length}
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onImportClick}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Import File</span>
          </button>
          <button
            type="button"
            onClick={onPasteClick}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#131C2E] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>Paste Table</span>
          </button>
          <button
            type="button"
            onClick={onAddItemClick}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#131C2E] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Item</span>
          </button>
          <button
            type="button"
            disabled={totalItems === 0}
            onClick={onExportCSV}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#131C2E] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Export CSV</span>
          </button>
        </div>

        {/* Loaded Datasets List */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Imported Datasets
            </h2>
            {datasets.length > 0 && (
              <button
                type="button"
                onClick={onRequestClearAll}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All Memory</span>
              </button>
            )}
          </div>

          {!hasBaseDataset && (
            <div className="mb-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C2E] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-slate-700 dark:text-slate-300">
                Built-in default bin location list is not currently loaded.
              </div>
              <button
                type="button"
                disabled={isLoadingBaseData}
                onClick={onRestoreBaseData}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-amber-400/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{isLoadingBaseData ? 'Loading…' : 'Restore Default Data'}</span>
              </button>
            </div>
          )}

          {datasets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C2E] p-8 text-center">
              <HardDrive className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No files stored in memory yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Import an .xlsx, .csv, .tsv, or .txt inventory file, or restore the default bin location data above.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {datasets.map((ds) => {
                const isFiltered = activeDatasetFilter === ds.id;
                const isBase = Boolean(ds.isBaseData) || ds.id === BASE_DATASET_ID;
                const mappedPairs: string[] = [];
                if (ds.mappingSummary.partNumber) mappedPairs.push(`Part # → ${ds.mappingSummary.partNumber}`);
                if (ds.mappingSummary.location) mappedPairs.push(`Location → ${ds.mappingSummary.location}`);
                if (ds.mappingSummary.description) mappedPairs.push(`Desc → ${ds.mappingSummary.description}`);
                if (ds.mappingSummary.quantity) mappedPairs.push(`Qty → ${ds.mappingSummary.quantity}`);
                if (ds.mappingSummary.category) mappedPairs.push(`Cat → ${ds.mappingSummary.category}`);

                return (
                  <div
                    key={ds.id}
                    className={`rounded-2xl bg-white dark:bg-[#131C2E] border p-4 sm:p-5 transition-colors ${
                      isFiltered
                        ? 'border-amber-500 dark:border-amber-400'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                          <FileSpreadsheet className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white break-all">
                              {ds.fileName}
                            </h3>
                            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {ds.fileType}
                              {ds.sheetName ? ` · ${ds.sheetName}` : ''}
                              {isBase ? ' · Base data' : ''}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {ds.itemCount.toLocaleString()} {ds.itemCount === 1 ? 'item' : 'items'}
                            <span aria-hidden="true"> · </span>
                            {ds.uniqueLocations.toLocaleString()} unique bins
                            <span aria-hidden="true"> · </span>
                            {formatDate(ds.importedAt)}
                          </div>
                          {mappedPairs.length > 0 && (
                            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              {mappedPairs.join(' · ')}
                              {ds.mappingSummary.extraColumns.length > 0 &&
                                ` · +${ds.mappingSummary.extraColumns.length} extra (${ds.mappingSummary.extraColumns.slice(0, 3).join(', ')}${ds.mappingSummary.extraColumns.length > 3 ? '…' : ''})`}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => onFilterByDataset(ds.id)}
                          className={`flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                            isFiltered
                              ? 'bg-amber-400 border-amber-400 text-slate-950'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Filter className="w-3.5 h-3.5" />
                          <span>{isFiltered ? 'Filtered' : 'Filter Items'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteDataset(ds)}
                          aria-label={isBase ? `Discard ${ds.fileName}` : `Delete ${ds.fileName}`}
                          className={
                            isBase
                              ? 'min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap'
                              : 'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors'
                          }
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          {isBase && <span>Discard</span>}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
