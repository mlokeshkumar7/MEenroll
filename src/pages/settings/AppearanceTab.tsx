import { useState } from 'react';
import { Check, Moon, Smartphone, Sun } from 'lucide-react';
import { ACCENTS, MODES, useTheme, type AccentId, type Mode } from '../../lib/theme';
import { cx } from '../../lib/utils';

const MODE_ICON = { light: Sun, dark: Moon, system: Smartphone } as const;

export default function AppearanceTab({ onToast }: { onToast: (m: string) => void }) {
  const { theme, setTheme } = useTheme();
  const [warn, setWarn] = useState(false);
  const change = (next: { mode?: Mode; accent?: AccentId }) => {
    const ok = setTheme({ ...theme, ...next });
    setWarn(!ok);
    onToast(ok ? 'Look changed' : 'Look changed, but this device would not remember it');
  };
  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="font-semibold">Light or dark</h2>
        <p className="mb-3 text-sm text-ink-500">Changes only this device. Your customers and forms are not affected.</p>
        <div role="radiogroup" aria-label="Light or dark" className="grid gap-2 sm:grid-cols-3">
          {MODES.map((m) => {
            const Icon = MODE_ICON[m.id], on = theme.mode === m.id;
            return (
              <button key={m.id} role="radio" aria-checked={on} onClick={() => change({ mode: m.id })}
                className={cx('flex min-h-[56px] items-center gap-3 rounded-lg border p-3 text-left', on ? 'border-brand-700 bg-brand-50' : 'border-ink-300 hover:bg-ink-100')}>
                <Icon size={20} className="shrink-0 text-brand-700" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{m.label}</span><span className="block text-xs text-ink-500">{m.hint}</span></span>
                {on && <Check size={18} className="shrink-0 text-brand-700" />}
              </button>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Colour theme</h2>
        <div role="radiogroup" aria-label="Colour theme" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ACCENTS.map((a) => {
            const on = theme.accent === a.id;
            return (
              <button key={a.id} role="radio" aria-checked={on} onClick={() => change({ accent: a.id })}
                className={cx('flex min-h-[56px] items-center gap-3 rounded-lg border p-3 text-left', on ? 'border-brand-700 bg-brand-50' : 'border-ink-300 hover:bg-ink-100')}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ backgroundColor: a.swatch }}>{on && <Check size={16} className="text-white" />}</span>
                <span className="min-w-0 text-sm font-semibold">{a.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Preview</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" type="button">Save draft</button>
          <button className="btn-secondary" type="button">Cancel</button>
          <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">Completed</span>
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Draft</span>
        </div>
        <p className="mt-2 text-sm text-ink-700">Printed and downloaded forms are always black on white, whatever theme you choose.</p>
      </section>
      {warn && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This device would not save your choice (private browsing?), so it will reset when you close the app.</p>}
    </div>
  );
}
