import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { useAuthStore } from '../store/useAuthStore.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import AuthImage from '../components/items/AuthImage.jsx';
import { priceLabel } from '../components/items/ItemCard.jsx';
import BorrowRequestForm from '../components/borrowing/BorrowRequestForm.jsx';
import ReportForm from '../components/common/ReportForm.jsx';
import { STATUS_META } from '../components/borrowing/statusMeta.js';

// States where the borrower already has a live request: the form is replaced
// by an indicator (the server would reject a duplicate pending request anyway).
const ACTIVE_REQUEST_STATES = new Set([
  'pending',
  'approved',
  'handover_confirmed',
  'borrowed',
  'return_requested',
  'overdue',
  'disputed',
]);

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ItemDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.user);
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(0);
  const [actionError, setActionError] = useState('');
  const [myRequest, setMyRequest] = useState(null);
  const [requestCheckDone, setRequestCheckDone] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api
      .get(`/items/${id}`)
      .then(({ data }) => setItem(data.data.item))
      .catch((err) => setError(apiError(err, 'Unable to load this listing.').message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwner = item?.owner?._id === currentUser?._id;

  // Non-owners: find out whether they already have a request for this item so
  // the page can show it instead of the form. Best-effort — on failure the
  // form still shows and the server validates any submission.
  useEffect(() => {
    if (!item || isOwner) return undefined;
    let cancelled = false;
    api
      .get('/borrow-requests/sent', { params: { item: id, limit: 1 } })
      .then(({ data }) => {
        if (!cancelled) setMyRequest(data.data.requests[0] ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRequestCheckDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [item, isOwner, id]);

  async function handleArchive() {
    if (!window.confirm('Archive this listing? It will no longer appear in discovery.')) return;
    setActionError('');
    try {
      await api.delete(`/items/${id}`);
      load();
    } catch (err) {
      setActionError(apiError(err, 'Unable to archive this listing.').message);
    }
  }

  if (loading) return <LoadingSpinner label="Loading listing..." />;
  if (error) {
    const notFound = error === 'Item not found';
    return (
      <ErrorState
        title={notFound ? 'Listing not available' : 'Something went wrong'}
        message={notFound ? 'This listing does not exist or is not visible to you.' : error}
        onRetry={notFound ? undefined : load}
      />
    );
  }
  if (!item) return null;

  const cover = item.images[selected];

  return (
    <div>
      <Link to="/explore" className="text-sm text-muted hover:text-primary">
        ← Back to explore
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">{item.title}</h1>
          <p className="mt-1 text-sm text-muted">
            Listed by <Link to={`/users/${item.owner?._id}`} className="text-primary hover:underline">{item.owner?.name}</Link> · {item.community?.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={item.pricing.type === 'free' ? 'primary' : 'secondary'}>{priceLabel(item.pricing)}</Badge>
          <Badge variant={item.visibility === 'wider' ? 'secondary' : 'primary'}>
            {item.visibility === 'wider' ? 'Wider' : 'Community only'}
          </Badge>
          {item.status !== 'available' ? <Badge>{item.status}</Badge> : null}
        </div>
      </div>

      {actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {actionError}
        </p>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="p-0">
          {cover ? (
            <AuthImage itemId={item._id} imageId={cover.id} alt={item.title} className="max-h-96 w-full rounded-t-xl object-cover" />
          ) : (
            <div className="flex h-64 w-full items-center justify-center rounded-t-xl bg-background text-sm text-muted">
              No photo yet
            </div>
          )}
          {item.images.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto p-3">
              {item.images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => setSelected(index)}
                  className={`shrink-0 rounded-lg border-2 ${index === selected ? 'border-primary' : 'border-transparent'}`}
                  aria-label={`Show photo ${index + 1}`}
                >
                  <AuthImage itemId={item._id} imageId={image.id} alt="" className="h-16 w-16 rounded-md object-cover" />
                </button>
              ))}
            </div>
          ) : null}
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="font-medium text-text">Details</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Category</dt>
              <dd className="text-text">{item.category}</dd>
              <dt className="text-muted">Condition</dt>
              <dd className="text-text">{item.condition}</dd>
              <dt className="text-muted">Location</dt>
              <dd className="text-text">
                {item.area}, {item.city}
              </dd>
              <dt className="text-muted">Available</dt>
              <dd className="text-text">
                {formatDate(item.availability.startDate)} – {formatDate(item.availability.endDate)}
              </dd>
            </dl>
            {item.description ? <p className="mt-3 text-sm text-muted">{item.description}</p> : null}
          </Card>

          {item.borrowingRules ? (
            <Card>
              <h2 className="font-medium text-text">Borrowing rules</h2>
              <p className="mt-2 text-sm text-muted">{item.borrowingRules}</p>
            </Card>
          ) : null}

          {item.pricing.type === 'paid' ? (
            <Card>
              <p className="text-sm text-muted">
                Payment is arranged directly between members. BorrowLoop does not process payments.
              </p>
            </Card>
          ) : null}

          {!isOwner ? <Card><ReportForm targetType="item" targetId={item._id} /></Card> : null}

          {isOwner ? (
            <Card>
              <h2 className="font-medium text-text">Owner actions</h2>
              <div className="mt-3 flex gap-2">
                {item.status !== 'archived' ? (
                  <>
                    <Button variant="secondary" onClick={() => navigate(`/items/${item._id}/edit`)}>
                      Edit listing
                    </Button>
                    <Button variant="ghost" onClick={handleArchive}>
                      Archive
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-muted">This listing is archived.</p>
                )}
              </div>
            </Card>
          ) : myRequest && ACTIVE_REQUEST_STATES.has(myRequest.status) ? (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium text-text">Your request</h2>
                <Badge variant={(STATUS_META[myRequest.status] ?? STATUS_META.pending).variant}>
                  {(STATUS_META[myRequest.status] ?? STATUS_META.pending).label}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-muted">
                You already have a request for this listing. Track handover and return from its page.
              </p>
              <Link to={`/borrowing/${myRequest._id}`} className="mt-3 inline-block text-sm text-primary hover:underline">
                View request →
              </Link>
            </Card>
          ) : item.status === 'available' && requestCheckDone ? (
            <BorrowRequestForm item={item} />
          ) : requestCheckDone ? (
            <Card>
              <p className="text-sm text-muted">This listing cannot accept new requests right now.</p>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
