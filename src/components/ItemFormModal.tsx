import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2, Check } from 'lucide-react';
import type { InventoryItem } from '../types/inventory';

interface ItemFormModalProps {
  open: boolean;
  editingItem: InventoryItem | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    partNumber: string;
    location: string;
    description: string;
    quantity?: string;
    category?: string;
    extra: Record<string, string>;
  }) => void;
}

export const ItemFormModal: React.FC<ItemFormModalProps> = ({
  open,
  editingItem,
  onClose,
  onSave,
}) => {
  const [partNumber, setPartNumber] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState('');
  const [extraRows, setExtraRows] = useState<{ key: string; value: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setPartNumber(editingItem.partNumber === '—' ? '' : editingItem.partNumber);
      setLocation(editingItem.location === '—' ? '' : editingItem.location);
      setDescription(editingItem.description === 'No description provided' ? '' : editingItem.description);
      setQuantity(editingItem.quantity ?? '');
      setCategory(editingItem.category ?? '');
      setExtraRows(
        Object.entries(editingItem.extra).map(([key, value]) => ({ key, value })),
      );
    } else {
      setPartNumber('');
      setLocation('');
      setDescription('');
      setQuantity('');
      setCategory('');
      setExtraRows([]);
    }
    setError(null);
  }, [open, editingItem]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partNumber.trim() && !location.trim()) {
      setError('Enter at least a Part Number or a Bin Location.');
      return;
    }
    const extra: Record<string, string> = {};
    for (const row of extraRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) extra[k] = v;
    }

    onSave({
      id: editingItem?.id,
      partNumber: partNumber.trim() || '—',
      location: location.trim() || '—',
      description: description.trim() || 'No description provided',
      quantity: quantity.trim() || undefined,
      category: category.trim() || undefined,
      extra,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-form-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg bg-white dark:bg-[#131C2E] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[92vh] animate-sheet-up sm:animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="item-form-title" className="text-lg font-bold text-slate-900 dark:text-white">
            {editingItem ? 'Edit Item' : 'Add Item Manually'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close form"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="item-part" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Part Number / SKU
              </label>
              <input
                id="item-part"
                type="text"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                placeholder="BRG-6205-2RS"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3.5 text-sm font-mono font-semibold text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>

            <div>
              <label htmlFor="item-location" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Bin Location
              </label>
              <input
                id="item-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="A-02-S4-B11"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3.5 text-sm font-mono font-semibold text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="item-desc" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <input
              id="item-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deep Groove Ball Bearing 25x52x15mm"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="item-qty" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Quantity (optional)
              </label>
              <input
                id="item-qty"
                type="text"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="24"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
            <div>
              <label htmlFor="item-cat" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Category (optional)
              </label>
              <input
                id="item-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Bearings"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Extra fields */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Extra Fields
              </span>
              <button
                type="button"
                onClick={() => setExtraRows((prev) => [...prev, { key: '', value: '' }])}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add field</span>
              </button>
            </div>

            {extraRows.length > 0 && (
              <div className="space-y-2">
                {extraRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        setExtraRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)),
                        )
                      }
                      placeholder="Field name"
                      className="w-2/5 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3 text-xs font-medium text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) =>
                        setExtraRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                        )
                      }
                      placeholder="Value"
                      className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B1120] px-3 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      aria-label="Remove field"
                      onClick={() => setExtraRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="text-sm font-medium text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 pb-safe border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[48px] px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>{editingItem ? 'Save Changes' : 'Add Item'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
