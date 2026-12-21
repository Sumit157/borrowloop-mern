import { useEffect, useState } from 'react';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

export default function Admin() {
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get('/admin/reports', { params: { status, page } }).then(({ data }) => {
      if (!cancelled) { setReports(data.data.reports); setPages(data.data.pages); }
    }).catch((err) => {
      if (!cancelled) setError(apiError(err, 'Unable to load reports.').message);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status, page, retry]);

  async function update(report, next) {
    try {
      await api.patch(`/admin/reports/${report._id}`, { status: next, note: next === 'reviewed' ? 'Reviewed by administrator.' : '' });
      setReports((current) => current.filter((r) => r._id !== report._id));
    } catch (err) { setError(apiError(err, 'Unable to update this report.').message); }
  }
  async function archive(report) {
    if (report.targetType !== 'item' || !report.target) return;
    try {
      await api.patch(`/admin/items/${report.targetId}/archive`, { note: 'Archived after report review.' });
    } catch (err) { setError(apiError(err, 'Unable to archive item.').message); }
  }
  return <div>
    <h1 className="text-2xl font-semibold text-text">Admin reports</h1>
    <p className="mt-1 text-sm text-muted">Review community reports and take limited moderation actions.</p>
    <label className="mt-5 block text-sm text-text">Status
      <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="ml-2 rounded border border-border bg-surface p-2">
        {['pending', 'reviewed', 'resolved', 'dismissed'].map((s) => <option key={s}>{s}</option>)}
      </select>
    </label>
    {error ? <ErrorState message={error} onRetry={() => { setError(''); setRetry((v) => v + 1); }} /> : null}
    {loading ? <LoadingSpinner label="Loading reports" /> : null}
    {!loading && !reports.length && !error ? <Card className="mt-4"><p className="text-sm text-muted">No reports in this status.</p></Card> : null}
    <ul className="mt-4 space-y-3">{reports.map((r) => <li key={r._id}><Card>
      <p className="font-medium text-text">{r.targetType}: {r.target?.title || r.target?.name || 'Target unavailable'}</p>
      <p className="mt-1 text-sm text-muted">Reason: {r.reason} · Reported by {r.reporter?.name}</p>
      {r.description ? <p className="mt-2 text-sm text-text">{r.description}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {['pending', 'reviewed'].includes(r.status) ? <>
          {r.status === 'pending' ? <Button onClick={() => update(r, 'reviewed')}>Mark reviewed</Button> : null}
          <Button variant="secondary" onClick={() => update(r, 'resolved')}>Resolve</Button>
          <Button variant="ghost" onClick={() => update(r, 'dismissed')}>Dismiss</Button>
          {r.targetType === 'item' && r.target?.status !== 'archived' ? <Button variant="ghost" onClick={() => archive(r)}>Archive item</Button> : null}
        </> : null}
      </div>
    </Card></li>)}</ul>
    {pages > 1 ? <div className="mt-4 flex items-center gap-3">
      <Button variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
      <span className="text-sm text-muted">Page {page} of {pages}</span>
      <Button variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
    </div> : null}
  </div>;
}
