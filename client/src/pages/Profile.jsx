import { useEffect, useState } from 'react';
import { useAuthStore } from '../store/useAuthStore.js';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import Input from '../components/common/Input.jsx';

export default function Profile() {
  const user = useAuthStore((state) => state.user);
  const updateProfile = useAuthStore((state) => state.updateProfile);

  const [values, setValues] = useState({
    name: user?.name || '',
    bio: user?.bio || '',
    avatar: user?.avatar || '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewData, setReviewData] = useState(null);
  const [myReports, setMyReports] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [reviewPage, setReviewPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);
  const [reportPages, setReportPages] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get(`/users/${user?._id}/reviews`, { params: { page: reviewPage } }),
      api.get('/reports/mine', { params: { page: reportPage } }),
    ]).then(([reviews, reports]) => {
      if (!cancelled) {
        setReviewData(reviews.data.data);
        setMyReports(reports.data.data.reports);
        setReportPages(reports.data.data.pages);
      }
    }).catch((error) => { if (!cancelled) setLoadError(apiError(error, 'Unable to load profile activity.').message); });
    return () => { cancelled = true; };
  }, [user?._id, reviewPage, reportPage]);

  function handleChange(event) {
    setSaved(false);
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});
    setSaved(false);

    const errors = {};
    if (!values.name.trim()) errors.name = 'Name is required';
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = { name: values.name.trim(), bio: values.bio.trim() };
      payload.avatar = values.avatar.trim();
      await updateProfile(payload);
      setSaved(true);
    } catch (error) {
      const { message, fieldErrors: serverErrors } = apiError(error, 'Unable to save your profile.');
      setFormError(message);
      setFieldErrors(serverErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold text-text">Profile</h1>
      <p className="mt-1 text-sm text-muted">How you appear to other members of BorrowLoop.</p>

      <Card className="mt-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {formError ? (
            <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {formError}
            </p>
          ) : null}
          {saved ? (
            <p role="status" className="rounded-lg border border-secondary/30 bg-secondary/10 px-3 py-2 text-sm text-secondary">
              Profile saved.
            </p>
          ) : null}

          <Input label="Name" name="name" value={values.name} onChange={handleChange} error={fieldErrors.name} required />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium text-text">
              Email
            </label>
            <input
              id="email"
              value={user?.email || ''}
              readOnly
              disabled
              className="w-full cursor-not-allowed rounded-lg border border-border bg-background px-3 py-2 text-sm text-muted"
            />
            <p className="text-xs text-muted">Email cannot be changed here.</p>
          </div>

          <Input
            label="Bio (optional)"
            name="bio"
            value={values.bio}
            onChange={handleChange}
            error={fieldErrors.bio}
            placeholder="A short line about you"
          />

          <Input
            label="Avatar URL (optional)"
            name="avatar"
            value={values.avatar}
            onChange={handleChange}
            error={fieldErrors.avatar}
            placeholder="https://example.com/avatar.png"
          />

          <div>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save profile'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="mt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-text">Account status</p>
            <p className="mt-0.5 text-sm text-muted">
              Role: {user?.role} &middot; Verified: {user?.isVerified ? 'yes' : 'no'}
            </p>
          </div>
        </div>
      </Card>
      <Card className="mt-4">
        <h2 className="font-medium text-text">Reviews</h2>
        <p className="mt-1 text-sm text-muted">{reviewData?.count ? `${reviewData.average.toFixed(1)} / 5 · ${reviewData.count} reviews` : 'No reviews yet.'}</p>
        <ul className="mt-2 space-y-2">{reviewData?.reviews.map((review) => <li key={review._id} className="rounded border border-border p-3 text-sm">
          <strong>{review.rating}/5</strong> — {review.comment}<span className="block text-xs text-muted">By {review.reviewer?.name}</span>
        </li>)}</ul>
        {reviewData?.pages > 1 ? <div className="mt-3 flex items-center gap-2">
          <Button variant="ghost" disabled={reviewPage <= 1} onClick={() => setReviewPage((p) => p - 1)}>Previous reviews</Button>
          <span className="text-xs text-muted">Page {reviewPage} of {reviewData.pages}</span>
          <Button variant="ghost" disabled={reviewPage >= reviewData.pages} onClick={() => setReviewPage((p) => p + 1)}>More reviews</Button>
        </div> : null}
      </Card>
      <Card className="mt-4">
        <h2 className="font-medium text-text">Your reports</h2>
        {loadError ? <p role="alert" className="mt-2 text-sm text-danger">{loadError}</p> : null}
        {myReports.length ? <ul className="mt-2 space-y-2">{myReports.map((report) => <li key={report._id} className="rounded border border-border p-3 text-sm">
          {report.targetType} · {report.reason} <span className="ml-2 text-muted">Status: {report.status}</span>
        </li>)}</ul> : <p className="mt-1 text-sm text-muted">No reports submitted.</p>}
        {reportPages > 1 ? <div className="mt-3 flex items-center gap-2">
          <Button variant="ghost" disabled={reportPage <= 1} onClick={() => setReportPage((p) => p - 1)}>Previous reports</Button>
          <span className="text-xs text-muted">Page {reportPage} of {reportPages}</span>
          <Button variant="ghost" disabled={reportPage >= reportPages} onClick={() => setReportPage((p) => p + 1)}>More reports</Button>
        </div> : null}
      </Card>
    </div>
  );
}
