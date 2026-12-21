import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { useAuthStore } from '../store/useAuthStore.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import { STATUS_META, agreedLabel, roleOf } from '../components/borrowing/statusMeta.js';

const TABS = [
  ['sent', 'Sent'],
  ['received', 'Received'],
];

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function RequestCard({ request, userId, navigate }) {
  const role = roleOf(request, userId);
  const counterParty = role === 'borrower' ? request.lender : request.borrower;
  const counterLabel = role === 'borrower' ? 'Lender' : 'Borrower';
  const meta = STATUS_META[request.status] ?? STATUS_META.pending;

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">
            {counterLabel}: {counterParty?.name ?? 'Unknown'}
          </p>
          <Link to={`/items/${request.item?._id}`} className="mt-0.5 block truncate font-medium text-text hover:text-primary">
            {request.item?.title ?? 'Item'}
          </Link>
        </div>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Dates</dt>
        <dd className="text-text">
          {formatDate(request.requestedStartDate)} – {formatDate(request.requestedEndDate)}
        </dd>
        <dt className="text-muted">Agreed</dt>
        <dd className="text-text">{agreedLabel(request.agreedAmount)}</dd>
      </dl>

      <div className="mt-auto flex justify-end">
        <Button variant="secondary" onClick={() => navigate(`/borrowing/${request._id}`)}>
          View details
        </Button>
      </div>
    </Card>
  );
}

export default function Borrowing() {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.user?._id);
  const [side, setSide] = useState('sent');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .get(`/borrow-requests/${side}`, { params: { page, limit: 12 } })
      .then(({ data }) => {
        if (!cancelled) setResult(data.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err, 'Unable to load borrow requests.').message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [side, page, refreshKey]);

  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold text-text">Borrowing</h1>
        <p className="mt-1 text-sm text-muted">
          Requests you have sent and received, through handover and return.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setSide(value);
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              side === value ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-muted hover:text-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {loading ? (
          <LoadingSpinner label="Loading requests..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setRefreshKey((current) => current + 1)} />
        ) : !result || result.requests.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              {side === 'sent'
                ? 'You have not sent any borrow requests yet.'
                : 'No one has requested your items yet.'}
            </p>
            {side === 'sent' ? (
              <Link to="/explore" className="mt-2 inline-block text-sm text-primary hover:underline">
                Explore items to borrow
              </Link>
            ) : null}
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {result.requests.map((request) => (
                <RequestCard key={request._id} request={request} userId={userId} navigate={navigate} />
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
    </div>
  );
}
