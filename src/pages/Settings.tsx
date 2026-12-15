import { useState } from 'react';
import { Building2, FileCheck2, Info, Layers, ListChecks, Palette } from 'lucide-react';
import { PageTitle, Toast } from '../components/ui';
import { cx } from '../lib/utils';
import ProfileTab from './settings/ProfileTab';
import CategoriesTab from './settings/CategoriesTab';
import RulesTab from './settings/RulesTab';
import FormFieldsTab from './settings/FormFieldsTab';
import AboutTab from './settings/AboutTab';
import AppearanceTab from './settings/AppearanceTab';

const TABS = [
  { id: 'profile', label: 'ME & Office', icon: Building2 },
  { id: 'form', label: 'Form Fields', icon: ListChecks },
  { id: 'categories', label: 'Categories & Fields', icon: Layers },
  { id: 'rules', label: 'Document Rules', icon: FileCheck2 },
  { id: 'look', label: 'Appearance', icon: Palette },
  { id: 'about', label: 'About & Updates', icon: Info },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Settings() {
  const [tab, setTab] = useState<TabId>('profile');
  const [toast, setToast] = useState('');

  return (
    <div>
      <PageTitle title="Settings" sub="Your profile, form fields, categories, documents, appearance and app updates" />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg border border-ink-300 bg-surface p-1" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cx('flex min-h-[40px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-semibold',
              tab === id ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ink-100')}>
            <Icon size={16} />{label}
          </button>
        ))}
      </div>
      {tab === 'profile' && <ProfileTab onToast={setToast} />}
      {tab === 'form' && <FormFieldsTab onToast={setToast} />}
      {tab === 'categories' && <CategoriesTab onToast={setToast} />}
      {tab === 'rules' && <RulesTab onToast={setToast} />}
      {tab === 'look' && <AppearanceTab onToast={setToast} />}
      {tab === 'about' && <AboutTab />}
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
