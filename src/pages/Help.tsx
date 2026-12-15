import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PageTitle } from '../components/ui';
import { FEATURES, GUIDE } from '../content/guide';
import { cx } from '../lib/utils';

export default function Help() {
  const [tab, setTab] = useState<'guide' | 'features'>('guide');
  const [open, setOpen] = useState<string | null>('start');
  return (
    <div>
      <PageTitle title="Help & guide" sub="How to use the app, and everything it can do. Works offline." />
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-ink-300 bg-surface p-1" role="tablist">
        {([['guide', 'How to use it'], ['features', 'What it can do']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cx('min-h-[44px] rounded-md px-3 text-sm font-semibold', tab === id ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ink-100')}>{label}</button>
        ))}
      </div>

      {tab === 'guide' && (
        <div className="space-y-2">
          {GUIDE.map((s) => {
            const on = open === s.id;
            return (
              <section key={s.id} className="card !p-0">
                <button className="flex min-h-[52px] w-full items-center gap-2 px-4 py-3 text-left font-semibold" aria-expanded={on} onClick={() => setOpen(on ? null : s.id)}>
                  {on ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}{s.title}
                </button>
                {on && (
                  <ol className="list-decimal space-y-2 px-4 pb-4 pl-9 text-sm text-ink-700">
                    {s.steps.map((t) => <li key={t}>{t}</li>)}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      )}

      {tab === 'features' && (
        <div className="space-y-3">
          {FEATURES.map((g) => (
            <section key={g.title} className="card">
              <h2 className="mb-2 font-semibold">{g.title}</h2>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-700">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
