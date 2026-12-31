import React, { useEffect, useMemo, useState } from 'react';
import { X, Check, AlertCircle, Layers, ChevronLeft, ChevronRight } from 'lucide-react';
import { autoMapColumns } from '../lib/fileParser';
import type { ColumnMapping, FieldRole, ImportMode, ParsedWorkbook } from '../types/inventory';

interface ReviewTableModalProps {
  workbook: ParsedWorkbook | null;
  hasExistingData: boolean;
  onCancel: () => void;
  onConfirm: (payload: {
    sheetIndex: number;
    hasHeader: boolean;
    headerRowIdx: number;
    mappings: ColumnMapping[];
    mode: ImportMode;
  }) => void;
}

const ROLE_OPTIONS: { value: FieldRole; label: string }[] = [
  { value: 'partNumber', label: 'Part # / SKU' },
  { value: 'location', label: 'Location / Bin' },
  { value: 'description', label: 'Description' },
  { value: 'quantity', label: 'Quantity' },
  { value: 'category', label: 'Category' },
  { value: 'extra', label: 'Extra Field' },
  { value: 'ignore', label: 'Ignore' },
];

const ROLE_STYLES: Record<FieldRole, { badge: string; label: string; colTint: string }> = {
  partNumber: {
    badge: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950',
    label: 'Part #',
    colTint: 'bg-slate-100/70 dark:bg-slate-800/40',
  },
  location: {
    badge: 'bg-amber-400 text-slate-950',
    label: 'Location',
    colTint: 'bg-amber-50/70 dark:bg-amber-950/20',
  },
  description: {
    badge: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
    label: 'Description',
    colTint: 'bg-sky-50/60 dark:bg-sky-950/20',
  },
  quantity: {
    badge: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
    label: 'Qty',
    colTint: 'bg-emerald-50/50 dark:bg-emerald-950/15',
  },
  category: {
    badge: 'bg-indigo-600 text-white dark:bg-indigo-400 dark:text-slate-950',
    label: 'Category',
    colTint: 'bg-indigo-50/50 dark:bg-indigo-950/15',
  },
  extra: {
    badge: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    label: 'Extra',
    colTint: '',
  },
  ignore: {
    badge: 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 line-through',
    label: 'Skip',
    colTint: 'opacity-45',
  },
};

export const ReviewTableModal: React.FC<ReviewTableModalProps> = ({
  workbook,
  hasExistingData,
  onCancel,
  onConfirm,
}) => {
  const [sheetIndex, setSheetIndex] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [headerRowIdx, setHeaderRowIdx] = useState(0);
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [mode, setMode] = useState<ImportMode>('append');

  const activeSheet = workbook?.sheets[sheetIndex] ?? null;

  useEffect(() => {
    if (!workbook) return;
    setSheetIndex(0);
    setMode(hasExistingData ? 'append' : 'replace');
  }, [workbook, hasExistingData]);

  useEffect(() => {
    if (!activeSheet) return;
    const nextHasHeader = activeSheet.hasHeader;
    const nextHeaderRow = nextHasHeader ? Math.max(0, activeSheet.detectedHeaderRow) : 0;
    setHasHeader(nextHasHeader);
    setHeaderRowIdx(nextHeaderRow);
    setMappings(autoMapColumns(activeSheet, nextHeaderRow, nextHasHeader));
  }, [activeSheet]);

  const handleToggleHeader = (checked: boolean) => {
    setHasHeader(checked);
    if (activeSheet) {
      const nextRow = checked ? headerRowIdx : 0;
      setMappings(autoMapColumns(activeSheet, nextRow, checked));
    }
  };

  const handleHeaderRowChange = (nextIdx: number) => {
    if (!activeSheet) return;
    const maxScan = Math.min(14, Math.max(0, activeSheet.rows.length - 1));
    const clamped = Math.max(0, Math.min(maxScan, nextIdx));
    setHeaderRowIdx(clamped);
    setHasHeader(true);
    setMappings(autoMapColumns(activeSheet, clamped, true));
  };

  const handleRoleChange = (colIndex: number, newRole: FieldRole) => {
    setMappings((prev) =>
      prev.map((m) => {
        if (m.colIndex === colIndex) {
          return { ...m, role: newRole };
        }
        // Keep unique primary roles (Part #, Location, Description, Quantity, Category)
        if (
          newRole !== 'extra' &&
          newRole !== 'ignore' &&
          m.role === newRole
        ) {
          return { ...m, role: 'extra' };
        }
        return m;
      }),
    );
  };

  const previewRows = useMemo(() => {
    if (!activeSheet) return [];
    const start = hasHeader ? headerRowIdx + 1 : 0;
    return activeSheet.rows.slice(start, start + 5);
  }, [activeSheet, hasHeader, headerRowIdx]);

  const dataRowCount = useMemo(() => {
    if (!activeSheet) return 0;
    const start = hasHeader ? headerRowIdx + 1 : 0;
    return Math.max(0, activeSheet.rows.length - start);
  }, [activeSheet, hasHeader, headerRowIdx]);

  const hasPartOrLoc = mappings.some((m) => m.role === 'partNumber' || m.role === 'location');
  const maxHeaderRow = activeSheet ? Math.min(14, Math.max(0, activeSheet.rows.length - 1)) : 0;

  if (!workbook || !activeSheet) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-4xl bg-white dark:bg-[#131C2E] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[92vh] animate-sheet-up sm:animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="review-modal-title" className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
              Review Detected Table
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
              {workbook.fileName}
              <span aria-hidden="true"> · </span>
              {activeSheet.delimiterLabel ?? workbook.fileType}
              <span aria-hidden="true"> · </span>
              <span className="font-mono">{dataRowCount.toLocaleString()}</span> rows
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close review modal"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 sm:px-6 py-5 space-y-5">
          {/* Sheet Switcher for multi-sheet .xlsx */}
          {workbook.sheets.length > 1 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                <Layers className="w-3.5 h-3.5" />
                <span>Workbook Sheets ({workbook.sheets.length})</span>
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {workbook.sheets.map((s, idx) => (
                  <button
                    key={`${s.name}-${idx}`}
                    type="button"
                    onClick={() => setSheetIndex(idx)}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                      idx === sheetIndex
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400'
                        : 'bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {s.name}
                    <span className="ml-1.5 opacity-70 font-mono text-[11px]">{s.totalRows}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Header controls + Append/Replace */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={hasHeader}
                  onChange={(e) => handleToggleHeader(e.target.checked)}
                  className="w-4.5 h-4.5 rounded border-slate-300 text-amber-500 focus:ring-amber-500 accent-amber-500"
                />
                <span>First row is header</span>
              </label>

              {hasHeader && activeSheet.rows.length > 1 && (
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Row</span>
                  <button
                    type="button"
                    onClick={() => handleHeaderRowChange(headerRowIdx - 1)}
                    disabled={headerRowIdx <= 0}
                    aria-label="Previous header row"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center font-mono text-sm font-semibold text-slate-900 dark:text-white">
                    {headerRowIdx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleHeaderRowChange(headerRowIdx + 1)}
                    disabled={headerRowIdx >= maxHeaderRow}
                    aria-label="Next header row"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {hasExistingData && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMode('append')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'append'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm border border-slate-200 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Append to Memory
                </button>
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'replace'
                      ? 'bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 shadow-sm border border-red-200 dark:border-red-900/60'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Replace All
                </button>
              </div>
            )}
          </div>

          {/* 5-row Preview Table with Column Mapping Dropdowns */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Column Mapping &amp; 5-Row Preview
              </span>
              {!hasPartOrLoc && (
                <span className="flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Map at least Part # or Location
                </span>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto bg-white dark:bg-[#0B1120]">
              <table className="w-full text-left border-collapse text-xs sm:text-sm min-w-[540px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                    {mappings.map((m) => {
                      const style = ROLE_STYLES[m.role];
                      return (
                        <th
                          key={m.colIndex}
                          className={`p-3 align-top min-w-[148px] border-r last:border-r-0 border-slate-200 dark:border-slate-800 ${style.colTint}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase ${style.badge}`}>
                              {style.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              Col {m.colIndex + 1}
                            </span>
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate mb-2" title={m.header}>
                            {m.header}
                          </div>
                          <select
                            aria-label={`Map column ${m.header}`}
                            value={m.role}
                            onChange={(e) => handleRoleChange(m.colIndex, e.target.value as FieldRole)}
                            className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#131C2E] px-2 text-xs font-medium text-slate-800 dark:text-slate-100"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(1, mappings.length)}
                        className="p-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        No data rows found below the selected header row.
                      </td>
                    </tr>
                  ) : (
                    previewRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
                      >
                        {mappings.map((m) => {
                          const style = ROLE_STYLES[m.role];
                          const val = row[m.colIndex] ?? '';
                          return (
                            <td
                              key={m.colIndex}
                              className={`px-3 py-2.5 border-r last:border-r-0 border-slate-100 dark:border-slate-800/70 max-w-[240px] truncate ${style.colTint} ${
                                m.role === 'partNumber' || m.role === 'location'
                                  ? 'font-mono font-semibold text-slate-900 dark:text-slate-100'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                              title={val}
                            >
                              {val || <span className="text-slate-300 dark:text-slate-600">—</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Any column mapped as <strong>Extra Field</strong> stays saved inside each item’s details and CSV backups.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 pb-safe border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="text-xs text-slate-500 dark:text-slate-400 text-center sm:text-left">
            {mode === 'replace' && hasExistingData
              ? 'Existing items in memory will be replaced.'
              : `Saves ${dataRowCount.toLocaleString()} rows offline on this device.`}
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!hasPartOrLoc || dataRowCount === 0}
              onClick={() =>
                onConfirm({
                  sheetIndex,
                  hasHeader,
                  headerRowIdx,
                  mappings,
                  mode,
                })
              }
              className="min-h-[48px] px-6 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:hover:bg-amber-500 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Check className="w-4.5 h-4.5" />
              <span>Save {dataRowCount.toLocaleString()} Items</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
