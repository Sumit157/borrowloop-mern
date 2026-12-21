import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

const labels = [
  ['activeListings', 'Active listings', '/my-listings'],
  ['pendingReceived', 'Requests to review', '/borrowing'],
  ['activeBorrowing', 'Active borrowings', '/borrowing'],
  ['awaitingConfirmation', 'Awaiting your confirmation', '/borrowing'],
  ['completedTransactions', 'Completed transactions', '/borrowing'],
];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api.get('/dashboard/summary').then(({ data: response }) => {
      if (!cancelled) setData(response.data);
    }).catch((err) => {
      if (!cancelled) setError(apiError(err, 'Unable to load your dashboard.').message);
    });
    return () => { cancelled = true; };
  }, [retry]);

  return <div>
    <h1 className="text-2xl font-semibold text-text">Dashboard</h1>
    <p className="mt-1 text-sm text-muted">Your lending and borrowing activity at a glance.</p>
    {error ? <ErrorState message={error} onRetry={() => { setError(''); setRetry((v) => v + 1); }} /> : null}
    {!data && !error ? <LoadingSpinner label="Loading dashboard" /> : null}
    {data ? <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {labels.map(([key, label, to]) => <Link key={key} to={to}><Card className="h-full hover:border-primary/50">
          <p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-semibold text-text">{data.stats[key]}</p>
        </Card></Link>)}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card><h2 className="font-semibold text-text">Recent borrowing activity</h2>
          {data.recentActivity.length ? <ul className="mt-3 divide-y divide-border">{data.recentActivity.map((item) =>
            <li key={item.id} className="py-3 text-sm text-text">{item.item} · {item.status}
              <span className="block text-xs text-muted">{item.counterparty ? `With ${item.counterparty}` : ''}</span>
            </li>)}</ul> : <p className="mt-3 text-sm text-muted">No borrowing activity yet.</p>}
        </Card>
        <Card><h2 className="font-semibold text-text">Notifications</h2>
          {data.notifications.length ? <ul className="mt-3 divide-y divide-border">{data.notifications.map((n) =>
            <li key={n._id} className="py-3 text-sm text-text">{n.title}<span className="block text-xs text-muted">{n.message}</span></li>)}</ul>
            : <p className="mt-3 text-sm text-muted">You’re all caught up.</p>}
          <Link to="/notifications" className="mt-2 inline-block text-sm text-primary hover:underline">View notifications</Link>
        </Card>
      </div>
      <div className="mt-4 flex flex-wrap gap-2"><Link to="/explore" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">Find an item</Link>
        <Link to="/items/new" className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text">List an item</Link></div>
    </> : null}
  </div>;
}
