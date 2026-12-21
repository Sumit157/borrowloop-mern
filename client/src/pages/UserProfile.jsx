import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { useAuthStore } from '../store/useAuthStore.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ReportForm from '../components/common/ReportForm.jsx';

export default function UserProfile() {
  const { id } = useParams();
  const currentUserId = useAuthStore((state) => state.user?._id);
  const [user, setUser] = useState(null);
  const [reviews, setReviews] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get(`/users/${id}`),
      api.get(`/users/${id}/reviews`, { params: { page } }),
    ]).then(([profile, ratings]) => {
      if (!cancelled) { setUser(profile.data.data.user); setReviews(ratings.data.data); }
    }).catch((err) => { if (!cancelled) setError(apiError(err, 'Unable to load this profile.').message); });
    return () => { cancelled = true; };
  }, [id, page, retry]);
  if (error) return <ErrorState title="Profile unavailable" message={error} onRetry={() => { setError(''); setRetry((v) => v + 1); }} />;
  if (!user || !reviews) return <LoadingSpinner label="Loading public profile" />;
  return <div className="max-w-2xl">
    <Link to="/explore" className="text-sm text-muted hover:text-primary">← Back to Explore</Link>
    <Card className="mt-4">
      <h1 className="text-2xl font-semibold text-text">{user.name}</h1>
      {user.bio ? <p className="mt-2 text-sm text-muted">{user.bio}</p> : null}
      <p className="mt-3 text-sm text-primary">{reviews.count ? `${reviews.average.toFixed(1)} / 5 · ${reviews.count} reviews` : 'No reviews yet.'}</p>
    </Card>
    {currentUserId !== id ? <Card className="mt-4"><ReportForm targetType="user" targetId={id} /></Card> : null}
    <Card className="mt-4">
      <h2 className="font-medium text-text">Review history</h2>
      {reviews.reviews.length ? <ul className="mt-3 space-y-2">{reviews.reviews.map((review) => <li key={review._id} className="rounded border border-border p-3 text-sm">
        <strong>{review.rating}/5</strong> — {review.comment}
        <span className="block text-xs text-muted">By {review.reviewer?.name}</span>
      </li>)}</ul> : <p className="mt-2 text-sm text-muted">No reviews yet.</p>}
      {reviews.pages > 1 ? <div className="mt-3 flex items-center gap-2">
        <Button variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
        <span className="text-xs text-muted">Page {page} of {reviews.pages}</span>
        <Button variant="ghost" disabled={page >= reviews.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
      </div> : null}
    </Card>
  </div>;
}
