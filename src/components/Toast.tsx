import React from 'react';
import { Check, AlertCircle, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'error' | 'info';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;

  const tone = toast.tone ?? 'success';
  const Icon = tone === 'error' ? AlertCircle : tone === 'info' ? Info : Check;
  const accent =
    tone === 'error'
      ? 'text-red-400'
      : tone === 'info'
        ? 'text-sky-400'
        : 'text-amber-400';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 z-[70] pointer-events-none px-4 w-full max-w-sm flex justify-center"
    >
      <div className="animate-scale-in flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl border border-slate-700/80 text-sm font-medium">
        <Icon className={`w-4 h-4 shrink-0 ${accent}`} />
        <span className="leading-snug">{toast.text}</span>
      </div>
    </div>
  );
};
