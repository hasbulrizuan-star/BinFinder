import React from 'react';
import { Copy, Share2, Pencil, Trash2, X, FileSpreadsheet } from 'lucide-react';
import { parseLocationSignage } from '../lib/locationParser';
import type { InventoryItem } from '../types/inventory';

interface ItemDetailViewProps {
  item: InventoryItem;
  sourceFileName?: string;
  isModal?: boolean;
  onClose?: () => void;
  onCopy: (text: string, label: string) => void;
  onShare: (item: InventoryItem) => void;
  onEdit: (item: InventoryItem) => void;
  onDelete: (item: InventoryItem) => void;
}

export const ItemDetailView: React.FC<ItemDetailViewProps> = ({
  item,
  sourceFileName,
  isModal = false,
  onClose,
  onCopy,
  onShare,
  onEdit,
  onDelete,
}) => {
  const signage = parseLocationSignage(item.location);
  const extraEntries = Object.entries(item.extra);

  return (
    <div className={`flex flex-col h-full ${isModal ? '' : 'bg-white dark:bg-[#131C2E]'}`}>
      {/* Mobile sheet grab bar & header */}
      {isModal && (
        <div className="shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto mt-2.5 mb-1 sm:hidden" />
          <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Location Signage
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail view"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
        {/* Large High-Contrast Warehouse Signage Block */}
        <div className="rounded-2xl bg-[#0F172A] dark:bg-[#080D18] text-white p-5 sm:p-6 border border-slate-800 dark:border-slate-700/80">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold tracking-wider uppercase text-amber-400">
              Bin Location
            </span>
            <span className="text-xs font-medium text-slate-400">
              {item.zone}
            </span>
          </div>

          <div className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-amber-400 break-words leading-tight">
            {item.location}
          </div>

          {/* Segmented signage breakdown */}
          {signage.segments.length > 1 && (
            <div className="mt-5 pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {signage.segments.map((seg, idx) => (
                <div
                  key={`${seg.label}-${idx}`}
                  className="rounded-xl bg-slate-900 dark:bg-slate-900/90 border border-slate-700/80 px-3 py-2.5"
                >
                  <div className="text-[11px] font-medium text-slate-400 leading-none mb-1.5">
                    {seg.label}
                  </div>
                  <div className="font-mono text-lg sm:text-xl font-bold text-white leading-none">
                    {seg.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quick signage actions */}
          <div className="mt-5 flex gap-2.5">
            <button
              type="button"
              onClick={() => onCopy(item.location, 'Location copied')}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-bold text-sm transition-all whitespace-nowrap"
            >
              <Copy className="w-4 h-4" />
              <span>Copy Location</span>
            </button>
            <button
              type="button"
              onClick={() => onShare(item)}
              className="min-h-[48px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {/* Part Number & Description */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Part Number / SKU
              </div>
              <div className="font-mono text-xl font-bold text-slate-900 dark:text-white break-all">
                {item.partNumber}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCopy(item.partNumber, 'Part number copied')}
              className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Description
            </div>
            <p className="text-base text-slate-900 dark:text-slate-100 leading-relaxed font-medium">
              {item.description}
            </p>
          </div>

          {/* Core details grid */}
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                Quantity
              </div>
              <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                {item.quantity ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                Category
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.category ?? '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Preserved extra columns */}
        {extraEntries.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
              Additional Fields
            </h3>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {extraEntries.map(([key, value]) => (
                <div key={key} className="py-2.5 flex items-baseline justify-between gap-4">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                    {key}
                  </dt>
                  <dd className="text-sm font-medium text-slate-900 dark:text-slate-100 text-right break-words">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* Source file info */}
        {sourceFileName && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Source: {sourceFileName}</span>
          </div>
        )}
      </div>

      {/* Bottom edit/delete bar */}
      <div className="shrink-0 px-5 sm:px-6 py-3.5 pb-safe border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-[#0E1626]">
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
        >
          <Pencil className="w-4 h-4" />
          <span>Edit</span>
        </button>
        <button
          type="button"
          onClick={() => onDelete(item)}
          className="min-h-[48px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-800/80 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};
