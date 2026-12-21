import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import { useNotificationsStore } from '../store/useNotificationsStore.js';

function timeLabel(value) {
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Notifications() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busy, setBusy] = useState('');
  const setUnread = useNotificationsStore((state) => state.setUnread);

  // Keep the Topbar bell in sync with whatever the page last fetched.
  useEffect(() => {
    if (result) setUnread(result.unreadCount);
  }, [result, setUnread]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .get('/notifications', { params: { page, limit: 20 } })
      .then(({ data }) => {
        if (!cancelled) {
          setResult(data.data);
          setUnread(data.data.unreadCount);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err, 'Unable to load notifications.').message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, refreshKey, setUnread]);

  async function markRead(notification) {
    if (notification.isRead) return;
    try {
      await api.patch(`/notifications/${notification._id}/read`);
      setResult((current) =>
        current
          ? {
              ...current,
              unreadCount: Math.max(0, current.unreadCount - 1),
              notifications: current.notifications.map((row) =>
                row._id === notification._id ? { ...row, isRead: true } : row
              ),
            }
          : current
      );
    } catch (err) {
      setError(apiError(err, 'Unable to mark this notification as read.').message);
    }
  }

  async function markAllRead() {
    setBusy('all');
    setError('');
    try {
      await api.patch('/notifications/read-all');
      setResult((current) =>
        current ? { ...current, unreadCount: 0, notifications: current.notifications.map((row) => ({ ...row, isRead: true })) } : current
      );
    } catch (err) {
      setError(apiError(err, 'Unable to mark all as read.').message);
    } finally {
      setBusy('');
    }
  }

  const unread = result?.unreadCount ?? 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">Notifications</h1>
          <p className="mt-1 text-sm text-muted">
            {unread > 0 ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up.'}
          </p>
        </div>
        <Button variant="secondary" disabled={busy === 'all' || unread === 0} onClick={markAllRead}>
          {busy === 'all' ? 'Marking...' : 'Mark all as read'}
        </Button>
      </div>

      <div className="mt-5">
        {loading ? (
          <LoadingSpinner label="Loading notifications..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setRefreshKey((current) => current + 1)} />
        ) : !result || result.notifications.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">No notifications yet. Updates about your borrow requests will appear here.</p>
          </Card>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {result.notifications.map((notification) => (
                <li key={notification._id}>
                  <Card
                    className={`cursor-pointer transition-colors ${
                      notification.isRead ? '' : 'border-primary/40 bg-primary/5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => markRead(notification)}
                      className="w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      aria-label={`Mark "${notification.title}" as read`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className={`min-w-0 text-sm ${notification.isRead ? 'text-muted' : 'font-medium text-text'}`}>
                          {notification.title}
                        </p>
                        {!notification.isRead ? (
                          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">New</span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-muted">{notification.message}</p>
                      <p className="mt-2 text-xs text-muted">{timeLabel(notification.createdAt)}</p>
                    </button>
                    {notification.relatedRequest?._id ? (
                      <Link
                        to={`/borrowing/${notification.relatedRequest._id}`}
                        className="mt-2 inline-block text-sm text-primary hover:underline"
                      >
                        View request →
                      </Link>
                    ) : notification.relatedItem?._id ? (
                      <Link
                        to={`/items/${notification.relatedItem._id}`}
                        className="mt-2 inline-block text-sm text-primary hover:underline"
                      >
                        View item →
                      </Link>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>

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
