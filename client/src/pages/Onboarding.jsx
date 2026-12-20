import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';

// First-run step after registration: join a community (or skip).
export default function Onboarding() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/communities', { params: { limit: 12 } });
      setItems(data.data.items);
    } catch (err) {
      setError(apiError(err, 'Unable to load communities.').message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function join(communityId) {
    setBusyId(communityId);
    setActionError('');
    try {
      await api.post(`/communities/${communityId}/join`);
      await load();
    } catch (err) {
      setActionError(apiError(err, 'Could not join this community.').message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold text-text">Join a community</h1>
      <p className="mt-1 text-sm text-muted">
        BorrowLoop is community-based. Join a campus or neighbourhood group to start discovering
        items, or skip for now.
      </p>

      {actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {actionError}
        </p>
      ) : null}

      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={() => navigate('/dashboard')}>
          Skip for now
        </Button>
      </div>

      <div className="mt-4">
        {loading ? (
          <LoadingSpinner label="Loading communities..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              No communities exist yet. Create one from the Communities page after you finish.
            </p>
          </Card>
        ) : (
          <ul className="grid gap-3">
            {items.map((community) => (
              <Card key={community._id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text">{community.name}</span>
                    <Badge variant={community.type === 'campus' ? 'primary' : 'secondary'}>
                      {community.type}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {community.area}, {community.city} &middot; {community.memberCount} members
                  </p>
                </div>
                {community.myStatus === 'active' ? (
                  <Badge variant="primary">member</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => join(community._id)}
                    disabled={busyId === community._id}
                  >
                    {busyId === community._id ? 'Joining...' : 'Join'}
                  </Button>
                )}
              </Card>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
