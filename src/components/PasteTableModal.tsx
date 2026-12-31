import React, { useState } from 'react';
import { X, ClipboardPaste, ArrowRight } from 'lucide-react';
import { FileParseError, parseTextContent } from '../lib/fileParser';
import type { ParsedWorkbook } from '../types/inventory';

interface PasteTableModalProps {
  open: boolean;
  onClose: () => void;
  onParsed: (workbook: ParsedWorkbook) => void;
}

export const PasteTableModal: React.FC<PasteTableModalProps> = ({ open, onClose, onParsed }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleAnalyze = () => {
    setError(null);
    if (!text.trim()) {
      setError('Paste rows from Excel, Google Sheets, or a text list first.');
      return;
    }
    try {
      const workbook = parseTextContent(text, 'Pasted Table', 'PASTE');
      onParsed(workbook);
      setText('');
      setError(null);
    } catch (err) {
      setError(err instanceof FileParseError ? err.message : 'Could not detect a table in the pasted text.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-white dark:bg-[#131C2E] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[90vh] animate-sheet-up sm:animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardPaste className="w-5 h-5 text-amber-500 shrink-0" />
            <h2 id="paste-modal-title" className="text-lg font-bold text-slate-900 dark:text-white truncate">
              Paste Table Rows
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Copy cells directly from Excel, Google Sheets, or notes. Supports tab-separated, comma-separated, semicolon, pipe, multi-space, and plain-text lines.
          </p>

          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            rows={10}
            autoFocus
            placeholder={'Part Number\tLocation\tDescription\tQty\nBRG-6205\tA-02-S4\tDeep Groove Bearing\t24\nHYD-SEAL-12\tB-01-S2\tCylinder Seal Kit\t8'}
            className="mt-4 w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] p-3.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-amber-500 focus:outline-none resize-y"
          />

          {error && (
            <p className="mt-3 text-sm font-medium text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 pb-safe border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAnalyze}
            className="min-h-[48px] px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>Detect &amp; Review</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
