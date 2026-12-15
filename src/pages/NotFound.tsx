import { Link } from 'react-router-dom';
import { PageTitle } from '../components/ui';

export default function NotFound() {
  return (
    <div>
      <PageTitle title="Page not found" />
      <div className="card text-sm text-ink-700">That page does not exist. <Link className="font-semibold text-brand-700 underline" to="/">Go to Dashboard</Link></div>
    </div>
  );
}
