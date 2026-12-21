import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { sanitizeSearch } from '../services/actionGuard.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import Input from '../components/common/Input.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ItemCard from '../components/items/ItemCard.jsx';

const CATEGORY_OPTIONS = [
  ['electronics', 'Electronics'],
  ['tools', 'Tools'],
  ['books_media', 'Books & media'],
  ['sports_outdoors', 'Sports & outdoors'],
  ['furniture', 'Furniture'],
  ['kitchen', 'Kitchen'],
  ['clothing', 'Clothing'],
  ['other', 'Other'],
];

const EMPTY_FILTERS = {
  search: '',
  category: '',
  community: '',
  pricing: '',
  city: '',
  area: '',
  availableNow: false,
};

// URL query values are untrusted: search is stripped/capped (same helper the
// assistant guard uses) and the category must be one of the known options,
// otherwise it is ignored (requirement 8).
const VALID_CATEGORIES = new Set(CATEGORY_OPTIONS.map(([value]) => value));

export default function Explore() {
  const navigate = useNavigate();
  // D5.2: filters initialise from the URL (deep links, assistant search).
  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') ?? '';
  const urlCategory = searchParams.get('category') ?? '';
  const initialSearch = sanitizeSearch(urlSearch) ?? '';
  const initialCategory = VALID_CATEGORIES.has(urlCategory) ? urlCategory : '';

  // Text inputs apply on submit (like Communities search) so typing never refetches.
  const [search, setSearch] = useState(initialSearch);
  const [cityInput, setCityInput] = useState('');
  const [areaInput, setAreaInput] = useState('');
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS, search: initialSearch, category: initialCategory });
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [communities, setCommunities] = useState([]);

  // URL -> state sync for later navigations (assistant search while already
  // on Explore). Deps are the URL values only, so local filter edits, which
  // never touch the URL, cannot loop.
  useEffect(() => {
    const nextSearch = sanitizeSearch(urlSearch) ?? '';
    const nextCategory = VALID_CATEGORIES.has(urlCategory) ? urlCategory : '';
    setFilters((current) =>
      current.search === nextSearch && current.category === nextCategory
        ? current
        : { ...current, search: nextSearch, category: nextCategory }
    );
    setSearch((current) => (current === nextSearch ? current : nextSearch));
    setPage(1);
  }, [urlSearch, urlCategory]);

  useEffect(() => {
    // Filter dropdown only; failures here must not break the page.
    api
      .get('/communities', { params: { limit: 50 } })
      .then(({ data }) => setCommunities(data.data.items))
      .catch(() => setCommunities([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const params = { page, sort };
    if (filters.search) params.search = filters.search;
    if (filters.category) params.category = filters.category;
    if (filters.community) params.community = filters.community;
    if (filters.pricing) params.pricing = filters.pricing;
    if (filters.city) params.city = filters.city;
    if (filters.area) params.area = filters.area;
    if (filters.availableNow) params.availableNow = 'true';

    api
      .get('/items', { params })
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
  }, [filters, sort, page]);

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
    setPage(1);
  }

  const hasFilters =
    filters.search || filters.category || filters.community || filters.pricing || filters.city || filters.area || filters.availableNow;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text">Explore</h1>
          <p className="mt-1 text-sm text-muted">Search and discover items near your communities.</p>
        </div>
        <Button onClick={() => navigate('/items/new')}>Create listing</Button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setFilters((current) => ({
            ...current,
            search: search.trim(),
            city: cityInput.trim(),
            area: areaInput.trim(),
          }));
          setPage(1);
        }}
        className="mt-5 flex flex-wrap items-end gap-3"
      >
        <div className="min-w-56 flex-1">
          <Input
            label="Search"
            name="search"
            placeholder="Search title or description"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="explore-category" className="text-sm font-medium text-text">
            Category
          </label>
          <select
            id="explore-category"
            value={filters.category}
            onChange={(event) => updateFilter('category', event.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All categories</option>
            {CATEGORY_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="explore-community" className="text-sm font-medium text-text">
            Community
          </label>
          <select
            id="explore-community"
            value={filters.community}
            onChange={(event) => updateFilter('community', event.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All communities</option>
            {communities.map((community) => (
              <option key={community._id} value={community._id}>
                {community.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="explore-pricing" className="text-sm font-medium text-text">
            Pricing
          </label>
          <select
            id="explore-pricing"
            value={filters.pricing}
            onChange={(event) => updateFilter('pricing', event.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">Any pricing</option>
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="explore-sort" className="text-sm font-medium text-text">
            Sort
          </label>
          <select
            id="explore-sort"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            checked={filters.availableNow}
            onChange={(event) => updateFilter('availableNow', event.target.checked)}
            className="size-4 accent-primary"
          />
          Available now
        </label>
        <div className="flex gap-3">
          <div className="w-36">
            <Input
              label="City"
              name="city"
              placeholder="e.g. Pune"
              value={cityInput}
              onChange={(event) => setCityInput(event.target.value)}
            />
          </div>
          <div className="w-36">
            <Input
              label="Area"
              name="area"
              placeholder="e.g. Kothrud"
              value={areaInput}
              onChange={(event) => setAreaInput(event.target.value)}
            />
          </div>
        </div>
        {hasFilters ? (
          <Button
            variant="ghost"
            onClick={() => {
              setFilters(EMPTY_FILTERS);
              setSearch('');
              setCityInput('');
              setAreaInput('');
              setPage(1);
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      <div className="mt-6">
        {loading ? (
          <LoadingSpinner label="Loading items..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilters((current) => ({ ...current }))} />
        ) : !result || result.items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              {hasFilters
                ? 'No items match your filters. Try clearing them or widening your search.'
                : 'No items available yet. Create the first listing or join a community to see more.'}
            </p>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((item) => (
                <ItemCard key={item._id} item={item} />
              ))}
            </div>

            {result.pages > 1 ? (
              <div className="mt-6 flex items-center justify-between">
                <Button variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span className="text-sm text-muted">
                  Page {result.page} of {result.pages} · {result.total} items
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
