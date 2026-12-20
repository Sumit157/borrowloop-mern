import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';

export default function CommunityDetail() {
  const { id } = useParams();
  const [community, setCommunity] = useState(null);
  const [members, setMembers] = useState(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/communities/${id}`);
      setCommunity(data.data.community);

      if (data.data.community.myStatus === 'active') {
        const membersRes = await api.get(`/communities/${id}/members`);
        setMembers(membersRes.data.data);
      } else {
        setMembers(null);
      }
    } catch (err) {
      setError(apiError(err, 'Unable to load this community.').message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(request) {
    setBusy(true);
    setActionError('');
    try {
      await request();
      await load();
    } catch (err) {
      setActionError(apiError(err, 'The action could not be completed.').message);
    } finally {
      setBusy(false);
    }
  }

  const join = () => act(() => api.post(`/communities/${id}/join`));
  const leave = () => act(() => api.delete(`/communities/${id}/leave`));

  if (loading) {
    return (
      <div className="pt-8">
        <LoadingSpinner label="Loading community..." />
      </div>
    );
  }

  if (error || !community) {
    return (
      <div>
        <ErrorState message={error || 'Community not found.'} onRetry={load} />
        <Link to="/communities" className="mt-4 inline-block text-sm text-primary hover:underline">
          Back to communities
        </Link>
      </div>
    );
  }

  const isMember = community.myStatus === 'active';

  return (
    <div>
      <Link to="/communities" className="text-sm text-muted hover:text-text">
        &larr; All communities
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{community.name}</h1>
            <Badge variant={community.type === 'campus' ? 'primary' : 'secondary'}>{community.type}</Badge>
            {community.myStatus !== 'none' ? (
              <Badge variant={community.myStatus === 'active' ? 'primary' : 'secondary'}>
                {community.myStatus}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted">
            {community.area}, {community.city} &middot; {community.memberCount} members
          </p>
        </div>

        {community.myStatus === 'none' ? (
          <Button onClick={join} disabled={busy}>
            {busy ? 'Joining...' : 'Join community'}
          </Button>
        ) : isMember ? (
          <Button variant="secondary" onClick={leave} disabled={busy}>
            {busy ? 'Leaving...' : 'Leave community'}
          </Button>
        ) : (
          <Badge variant="neutral">{community.myStatus}</Badge>
        )}
      </div>

      {actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {actionError}
        </p>
      ) : null}

      {community.description ? (
        <p className="mt-4 max-w-2xl text-sm text-muted">{community.description}</p>
      ) : null}

      <div className="mt-6">
        <h2 className="font-medium text-text">Members</h2>
        {!isMember ? (
          <Card className="mt-3">
            <p className="text-sm text-muted">Join this community to see its members.</p>
          </Card>
        ) : !members || members.items.length === 0 ? (
          <Card className="mt-3">
            <p className="text-sm text-muted">No members to show yet.</p>
          </Card>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {members.items.map((member) => (
              <Card key={member.user._id} className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-medium text-primary">
                  {member.user.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text">{member.user.name}</p>
                  <p className="text-xs text-muted">
                    joined {new Date(member.joinedAt).toLocaleDateString()}
                  </p>
                </div>
              </Card>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
