import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { emitVisiEvent } from '../components/visi/VisiEventHandler.js';
import { useAuthStore } from '../store/useAuthStore.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ReportForm from '../components/common/ReportForm.jsx';
import {
  ACTION_LABELS,
  STATUS_META,
  agreedLabel,
  availableActions,
  roleOf,
  statusHint,
  timelineSteps,
} from '../components/borrowing/statusMeta.js';

const CONFIRM_MESSAGES = {
  reject: 'Reject this request? The borrower will be notified.',
  cancel: 'Cancel this request? The lender will be notified.',
  dispute: 'Raise a dispute for this borrowing? The other party will be notified.',
};

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function BorrowRequestDetail() {
  const { id } = useParams();
  const userId = useAuthStore((state) => state.user?._id);
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [reviewed, setReviewed] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api
      .get(`/borrow-requests/${id}`)
      .then(({ data }) => setRequest(data.data.request))
      .catch((err) => setError(apiError(err, 'Unable to load this request.').message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(action) {
    const message = CONFIRM_MESSAGES[action];
    if (message && !window.confirm(message)) return;
    setBusy(action);
    setActionError('');
    try {
      await api.patch(`/borrow-requests/${id}/${action}`);
      // Only a successful approval reads as delight (Phase 5 event mapping).
      if (action === 'approve') emitVisiEvent('request-approved');
      load();
    } catch (err) {
      setActionError(apiError(err, 'Unable to update this request.').message);
    } finally {
      setBusy('');
    }
  }

  async function submitReview(event) {
    event.preventDefault();
    try {
      await api.post('/reviews', { borrowRequest: id, rating: Number(reviewRating), comment: reviewComment });
      setReviewed(true); setReviewMessage('Review submitted.');
    } catch (err) { setReviewMessage(apiError(err, 'Unable to submit review.').message); }
  }

  if (loading) return <LoadingSpinner label="Loading request..." />;
  if (error) {
    const notFound = error === 'Borrow request not found';
    return (
      <ErrorState
        title={notFound ? 'Request not found' : 'Something went wrong'}
        message={notFound ? 'This request does not exist or is not visible to you.' : error}
        onRetry={notFound ? undefined : load}
      />
    );
  }
  if (!request) return null;

  const role = roleOf(request, userId);
  const meta = STATUS_META[request.status] ?? STATUS_META.pending;
  const hint = statusHint(request, userId);
  const steps = timelineSteps(request);
  const actions = availableActions(request, userId);
  const isPaid = request.agreedAmount > 0;

  return (
    <div>
      <Link to="/borrowing" className="text-sm text-muted hover:text-primary">
        ← Back to borrowing
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-text">
            Borrow {request.item?.title ?? 'item'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {role === 'borrower' ? 'You are the borrower' : 'You are the lender'} ·{' '}
            {role === 'borrower' ? 'Lender' : 'Borrower'}: {role === 'borrower' ? request.lender?.name : request.borrower?.name}
          </p>
        </div>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      {hint ? <p className="mt-3 text-sm text-muted">{hint}</p> : null}

      {actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {actionError}
        </p>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <Card>
            <h2 className="font-medium text-text">Progress</h2>
            <ol className="mt-4 flex flex-col gap-3">
              {steps.map((step) => (
                <li key={step.label} className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                      step.state === 'done'
                        ? 'border-success/50 bg-success/10 text-success'
                        : step.state === 'current'
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted'
                    }`}
                  >
                    {step.state === 'done' ? '✓' : ''}
                  </span>
                  <span
                    className={`text-sm ${
                      step.state === 'current' ? 'font-medium text-text' : step.state === 'done' ? 'text-text' : 'text-muted'
                    }`}
                  >
                    {step.label}
                  </span>
                  {step.state === 'current' ? <span className="text-xs text-muted">— current</span> : null}
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <h2 className="font-medium text-text">Details</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Borrower</dt>
              <dd className="min-w-0 truncate text-text">{request.borrower?.name}</dd>
              <dt className="text-muted">Lender</dt>
              <dd className="min-w-0 truncate text-text">{request.lender?.name}</dd>
              <dt className="text-muted">Start</dt>
              <dd className="text-text">{formatDate(request.requestedStartDate)}</dd>
              <dt className="text-muted">End</dt>
              <dd className="text-text">{formatDate(request.requestedEndDate)}</dd>
              <dt className="text-muted">Agreed amount</dt>
              <dd className="text-text">{agreedLabel(request.agreedAmount)}</dd>
            </dl>
            {isPaid ? (
              <p className="mt-3 text-xs text-muted">
                User-to-user agreement. BorrowLoop does not process payments.
              </p>
            ) : null}
            {request.item?._id ? (
              <Link to={`/items/${request.item._id}`} className="mt-3 inline-block text-sm text-primary hover:underline">
                View listing
              </Link>
            ) : null}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card>
            <h2 className="font-medium text-text">Actions</h2>
            {actions.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No actions are available right now.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {actions.map((action) => (
                  <Button
                    key={action}
                    variant={action === 'approve' ? 'primary' : 'secondary'}
                    disabled={busy !== ''}
                    onClick={() => runAction(action)}
                  >
                    {busy === action ? 'Working...' : ACTION_LABELS[action]}
                  </Button>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-muted">
              Buttons reflect what the server would accept for your role and the current status; the server
              validates every change.
            </p>
          </Card>

          {request.status === 'completed' ? <Card>
            <h2 className="font-medium text-text">Review your transaction partner</h2>
            {reviewed ? <p role="status" className="mt-2 text-sm text-success">{reviewMessage}</p> : <form onSubmit={submitReview} className="mt-3 space-y-3">
              <label className="block text-sm text-text">Rating
                <select value={reviewRating} onChange={(e) => setReviewRating(e.target.value)} className="ml-2 rounded border border-border bg-background p-2">
                  {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}
                </select>
              </label>
              <label className="block text-sm text-text">Comment (1–500 characters)
                <textarea required minLength={1} maxLength={500} value={reviewComment} onChange={(e) => setReviewComment(e.target.value)}
                  className="mt-1 w-full rounded border border-border bg-background p-2" />
              </label>
              <Button type="submit">Submit review</Button>
              {reviewMessage ? <p role="status" className="text-sm text-muted">{reviewMessage}</p> : null}
            </form>}
          </Card> : null}

          <Card>
            <h2 className="font-medium text-text">Notifications</h2>
            <p className="mt-2 text-sm text-muted">
              Both parties are notified on every change.{' '}
              <Link to="/notifications" className="text-primary hover:underline">
                Open notifications
              </Link>
            </p>
            {role === 'borrower' ? <ReportForm targetType="user" targetId={request.lender?._id} /> : <ReportForm targetType="user" targetId={request.borrower?._id} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
