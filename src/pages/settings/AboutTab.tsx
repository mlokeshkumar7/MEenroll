import { CheckCircle2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { APP_VERSION, BUILD_TIME, applyUpdate, checkForUpdate, useUpdater } from '../../lib/updater';
import { useOnline } from '../../lib/hooks';
import { formatDMY } from '../../lib/utils';

export default function AboutTab() {
  const u = useUpdater();
  const online = useOnline();
  const [msg, setMsg] = useState('');
  const check = async () => {
    setMsg('');
    const found = await checkForUpdate();
    setMsg(found ? 'A new version is ready – tap “Update now”.' : online ? 'You are on the latest version.' : 'You are offline – connect to the internet to check.');
  };
  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-2 font-semibold">About this app</h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div><dt className="label">Version</dt><dd className="font-mono font-bold">{APP_VERSION}</dd></div>
          <div><dt className="label">Built on</dt><dd>{formatDMY(BUILD_TIME)}</dd></div>
          <div><dt className="label">Offline use</dt><dd>{u.offlineReady ? 'Ready' : 'Works offline after the first online visit'}</dd></div>
        </dl>
      </section>
      <section className="card">
        <h2 className="mb-1 font-semibold">Updates</h2>
        <p className="mb-3 text-sm text-ink-700">
          When a new version is published, this app notices by itself (when you open it and every hour while it is open) and shows an <b>Update now</b> bar.
          Your customers, forms and settings are kept on this device and are not touched by updates.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {u.needRefresh
            ? <button className="btn-primary" onClick={() => void applyUpdate()}><RefreshCw size={16} />Update now</button>
            : <button className="btn-secondary" disabled={u.checking} onClick={check}><RefreshCw size={16} className={u.checking ? 'animate-spin' : ''} />{u.checking ? 'Checking…' : 'Check for updates'}</button>}
          {msg && <span className="flex items-center gap-1 text-sm text-green-800"><CheckCircle2 size={15} />{msg}</span>}
        </div>
      </section>
    </div>
  );
}
