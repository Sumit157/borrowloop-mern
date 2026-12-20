import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ItemCard from '../components/items/ItemCard.jsx';

const STATUS_TABS = [
  ['', 'All'],
  ['available', 'Available'],
  ['unavailable', 'Unavailable'],
  ['archived', 'Archived'],
];

export default function MyListings() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const params = { page, limit: 12 };
    if (status) params.status = status;

    api
      .get('/items/my-listings', { params })
      .then(({ data }) => {
        if (!cancelled) setResult(data.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, page, refreshKey]);

  async function handleArchive(item) {
    if (!window.confirm(`Archive "${item.title}"? It will no longer appear in discovery.`)) return;
    setBusyId(item._id);
    setError('');
    try {
      await api.delete(`/items/${item._id}`);
      setRefreshKey((current) => current + 1);
    } catch (err) {
      setError(apiError(err, 'Unable to archive this listing.').message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">My Listings</h1>
          <p className="mt-1 text-sm text-muted">Items you have created, in every status.</p>
        </div>
        <Button onClick={() => navigate('/items/new')}>Create listing</Button>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {STATUS_TABS.map(([value, label]) => (
          <button
            key={value || 'all'}
            type="button"
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              status === value ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-muted hover:text-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {loading ? (
          <LoadingSpinner label="Loading your listings..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setRefreshKey((current) => current + 1)} />
        ) : !result || result.items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              {status === 'archived'
                ? 'No archived listings.'
                : 'You have not created any listings yet. Create one to start lending.'}
            </p>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((item) => (
                <ItemCard
                  key={item._id}
                  item={item}
                  actions={
                    item.status === 'archived' ? (
                      <span className="text-xs text-muted">Archived</span>
                    ) : (
                      <>
                        <Button variant="secondary" onClick={() => navigate(`/items/${item._id}/edit`)}>
                          Edit
                        </Button>
                        <Button variant="ghost" disabled={busyId === item._id} onClick={() => handleArchive(item)}>
                          {busyId === item._id ? 'Archiving...' : 'Archive'}
                        </Button>
                      </>
                    )
                  }
                />
              ))}
            </div>

            {result.pages > 1 ? (
              <div className="mt-6 flex items-center justify-between">
                <Button variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span className="text-sm text-muted">
                  Page {result.page} of {result.pages}
                </span>
                <Button variant="ghost" disabled={page >= result.pages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <p className="mt-6 text-sm text-muted">
        Need something? <Link to="/explore" className="text-primary hover:underline">Explore items</Link>
      </p>
    </div>
  );
}
