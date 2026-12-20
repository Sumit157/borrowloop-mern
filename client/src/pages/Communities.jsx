import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import Card from '../components/common/Card.jsx';
import Badge from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import Input from '../components/common/Input.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';

const statusVariant = { active: 'primary', pending: 'secondary', blocked: 'neutral' };

export default function Communities() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ search: '', type: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const params = { page };
    if (filters.search) params.search = filters.search;
    if (filters.type) params.type = filters.type;

    api
      .get('/communities', { params })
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
  }, [filters, page]);

  function handleSearch(event) {
    event.preventDefault();
    setFilters((current) => ({ ...current, search: search.trim() }));
    setPage(1);
  }

  function handleTypeChange(event) {
    setFilters((current) => ({ ...current, type: event.target.value }));
    setPage(1);
  }

  function handleCreated() {
    setShowCreate(false);
    setFilters((current) => ({ ...current })); // new object identity -> refetch
    setPage(1);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">Communities</h1>
          <p className="mt-1 text-sm text-muted">Campus and neighbourhood groups you can join.</p>
        </div>
        <Button variant="secondary" onClick={() => setShowCreate((open) => !open)}>
          {showCreate ? 'Cancel' : 'Create community'}
        </Button>
      </div>

      {showCreate ? <CreateCommunityForm onCreated={handleCreated} /> : null}

      <form onSubmit={handleSearch} className="mt-5 flex flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1">
          <Input
            label="Search"
            name="search"
            placeholder="Search by name or description"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="type-filter" className="text-sm font-medium text-text">
            Type
          </label>
          <select
            id="type-filter"
            value={filters.type}
            onChange={handleTypeChange}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All types</option>
            <option value="campus">Campus</option>
            <option value="neighbourhood">Neighbourhood</option>
          </select>
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <div className="mt-6">
        {loading ? (
          <LoadingSpinner label="Loading communities..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilters((current) => ({ ...current }))} />
        ) : !result || result.items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">No communities match your search yet.</p>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((community) => (
                <Card key={community._id} className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/communities/${community._id}`}
                      className="font-medium text-text hover:text-primary"
                    >
                      {community.name}
                    </Link>
                    <Badge variant={community.type === 'campus' ? 'primary' : 'secondary'}>
                      {community.type}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted">
                    {community.area}, {community.city}
                  </p>
                  {community.description ? (
                    <p className="line-clamp-2 text-sm text-muted">{community.description}</p>
                  ) : null}
                  <div className="mt-auto flex items-center justify-between pt-2">
                    <span className="text-xs text-muted">{community.memberCount} members</span>
                    {community.myStatus !== 'none' ? (
                      <Badge variant={statusVariant[community.myStatus] || 'neutral'}>
                        {community.myStatus}
                      </Badge>
                    ) : null}
                  </div>
                </Card>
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

function CreateCommunityForm({ onCreated }) {
  const [values, setValues] = useState({ name: '', type: 'campus', city: '', area: '', description: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});
    setSubmitting(true);
    try {
      const payload = { name: values.name.trim(), type: values.type, city: values.city.trim(), area: values.area.trim() };
      if (values.description.trim()) payload.description = values.description.trim();
      await api.post('/communities', payload);
      onCreated();
    } catch (error) {
      const { message, fieldErrors: serverErrors } = apiError(error, 'Unable to create the community.');
      setFormError(message);
      setFieldErrors(serverErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mt-5">
      <h2 className="font-medium text-text">Create a community</h2>
      <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
        {formError ? (
          <p role="alert" className="sm:col-span-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {formError}
          </p>
        ) : null}
        <Input label="Name" name="name" value={values.name} onChange={handleChange} error={fieldErrors.name} required />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="community-type" className="text-sm font-medium text-text">
            Type
          </label>
          <select
            id="community-type"
            name="type"
            value={values.type}
            onChange={handleChange}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="campus">Campus</option>
            <option value="neighbourhood">Neighbourhood</option>
          </select>
        </div>
        <Input label="City" name="city" value={values.city} onChange={handleChange} error={fieldErrors.city} required />
        <Input label="Area" name="area" value={values.area} onChange={handleChange} error={fieldErrors.area} required />
        <Input
          label="Description (optional)"
          name="description"
          value={values.description}
          onChange={handleChange}
          error={fieldErrors.description}
          className="sm:col-span-2"
        />
        <div className="sm:col-span-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create community'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
