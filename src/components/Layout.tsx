import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  LayoutDashboard, UserPlus, Users, FileText, Files, DatabaseBackup, Settings as SettingsIcon,
  Menu, X, Wifi, WifiOff, Plus, CircleHelp, AlertTriangle, Download, MoreHorizontal, RefreshCw,
} from 'lucide-react';
import { getSettings } from '../db/db';
import { downloadBackup } from '../lib/backup';
import { useInstallPrompt, useOnline } from '../lib/hooks';
import { applyUpdate, useUpdater } from '../lib/updater';
import { cx, daysSince } from '../lib/utils';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/customers/new', label: 'New Customer', icon: UserPlus },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/generate', label: 'Generate Docs', icon: FileText },
  { to: '/templates', label: 'Forms & Templates', icon: Files },
  { to: '/export', label: 'Export & Backup', icon: DatabaseBackup },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
  { to: '/help', label: 'Help & guide', icon: CircleHelp },
];
const BOTTOM = NAV.slice(0, 4);

function NavItems({ onClick }: { onClick?: () => void }) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end onClick={onClick}
          className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium',
            isActive ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ink-100')}>
          <Icon size={18} />{label}
        </NavLink>
      ))}
    </nav>
  );
}

function StatusBadge() {
  const online = useOnline();
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
      online ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800')}>
      {online ? <Wifi size={14} /> : <WifiOff size={14} />}{online ? 'Online' : 'Offline Ready'}
    </span>
  );
}

function UpdateBanner() {
  const { needRefresh } = useUpdater();
  if (!needRefresh) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900" role="status">
      <RefreshCw size={16} className="shrink-0" />
      <span className="flex-1">A new version of the app is ready. Your customers and settings stay safe. Save any form you are filling in first.</span>
      <button className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-bold text-white" onClick={() => void applyUpdate()}>Update now</button>
    </div>
  );
}

function BackupBanner() {
  const settings = useLiveQuery(() => getSettings(), []);
  const [busy, setBusy] = useState(false);
  if (!settings) return null;
  const age = daysSince(settings.lastBackupDate);
  if (age !== null && age <= 14) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
      <AlertTriangle size={16} className="shrink-0" />
      <span className="flex-1">
        {age === null ? 'You have never backed up your data.' : `Last backup was ${age} days ago.`} Data lives only on this device.
      </span>
      <button className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60" disabled={busy}
        onClick={async () => { setBusy(true); try { await downloadBackup(); } finally { setBusy(false); } }}>
        {busy ? 'Saving…' : 'Backup Now'}
      </button>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { canInstall, install } = useInstallPrompt();

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-ink-200 bg-surface p-3 md:flex">
        <Link to="/" className="mb-4 flex items-center gap-2 px-2 py-2">
          <img src="./favicon.svg" alt="" className="h-9 w-9" />
          <div className="leading-tight"><div className="text-sm font-bold">ME Enrolment</div><div className="text-xs text-ink-500">India Post</div></div>
        </Link>
        <NavItems />
        {canInstall && (
          <button className="btn-secondary mt-auto" onClick={install}><Download size={16} />Install app</button>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-ink-200 bg-surface px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
          <button className="rounded-lg p-2 md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <span className="font-bold text-brand-700 md:hidden">ME Enrolment</span>
          <div className="ml-auto flex items-center gap-2">
            <StatusBadge />
            <Link to="/customers/new" className="btn-primary !px-3 md:!px-4"><Plus size={16} /><span className="hidden sm:inline">NEW CUSTOMER</span><span className="sm:hidden">NEW</span></Link>
          </div>
        </header>
        <UpdateBanner />
        <BackupBanner />
        <main className="mx-auto w-full max-w-5xl flex-1 p-3 pb-28 md:p-6 md:pb-8"><Outlet /></main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-ink-200 bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {BOTTOM.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end
            className={({ isActive }) => cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-brand-700' : 'text-ink-500')}>
            <Icon size={20} />{label.replace('Generate Docs', 'Docs').replace('New Customer', 'New')}
          </NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-ink-500">
          <MoreHorizontal size={20} />More
        </button>
      </nav>

      {/* Mobile slide-over */}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 bg-surface p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between"><span className="font-bold text-brand-700">Menu</span>
              <button onClick={() => setOpen(false)} aria-label="Close menu"><X size={22} /></button></div>
            <NavItems onClick={() => setOpen(false)} />
            {canInstall && <button className="btn-secondary mt-4 w-full" onClick={install}><Download size={16} />Install app</button>}
          </div>
        </div>
      )}
    </div>
  );
}
