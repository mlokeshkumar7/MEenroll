import type { ReactNode } from 'react';
import { cx } from '../lib/utils';

export function Field({ label, error, hint, children, className, required, hidden }: {
  label: string; error?: string; hint?: string; children: ReactNode; className?: string; required?: boolean; hidden?: boolean;
}) {
  if (hidden) return null;
  return (
    <div className={className}>
      <label className="label">{label}{required && <span className="text-brand-700"> *</span>}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-brand-700" role="alert">{error}</p>}
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    gray: 'bg-ink-100 text-ink-700', green: 'bg-green-100 text-green-800', amber: 'bg-amber-100 text-amber-800',
    red: 'bg-brand-100 text-brand-800', blue: 'bg-blue-100 text-blue-800',
  };
  return <span className={cx('inline-block rounded-full px-2 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>;
}

export function PageTitle({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div><h1 className="text-xl font-bold md:text-2xl">{title}</h1>{sub && <p className="text-sm text-ink-500">{sub}</p>}</div>
      {actions}
    </div>
  );
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  if (!message) return null;
  return (
    <div className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-lg bg-ink-900 px-4 py-3 text-sm text-white shadow-lg md:bottom-6" role="status">
      <div className="flex items-center justify-between gap-3"><span>{message}</span>
        <button onClick={onClose} className="font-bold text-ink-300" aria-label="Dismiss">✕</button></div>
    </div>
  );
}
