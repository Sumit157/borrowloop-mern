import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { useAuthStore } from '../store/useAuthStore.js';
import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import Input from '../components/common/Input.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import AuthImage from '../components/items/AuthImage.jsx';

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

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const EMPTY = {
  title: '',
  description: '',
  category: 'electronics',
  condition: 'good',
  city: '',
  area: '',
  pricing: 'free',
  amount: '',
  unit: 'day',
  visibility: 'community',
  startDate: '',
  endDate: '',
  borrowingRules: '',
  status: 'available',
  community: '',
};

export default function ListingForm() {
  const { id } = useParams(); // present on /items/:id/edit
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.user);
  const isEdit = Boolean(id);

  const [values, setValues] = useState(EMPTY);
  const [communities, setCommunities] = useState([]);
  const [existingImages, setExistingImages] = useState([]);
  const [removedIds, setRemovedIds] = useState([]);
  const [files, setFiles] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .get('/communities', { params: { limit: 50 } })
      .then(({ data }) => setCommunities(data.data.items))
      .catch(() => setCommunities([]));
  }, []);

  useEffect(() => {
    if (!isEdit) return undefined;
    let cancelled = false;
    api
      .get(`/items/${id}`)
      .then(({ data }) => {
        if (cancelled) return;
        const item = data.data.item;
        if (item.owner._id !== currentUser?._id) {
          setLoadError('You can only edit your own listings.');
          return;
        }
        setValues({
          title: item.title,
          description: item.description || '',
          category: item.category,
          condition: item.condition,
          city: item.city,
          area: item.area,
          pricing: item.pricing.type,
          amount: item.pricing.type === 'paid' ? String(item.pricing.amount) : '',
          unit: item.pricing.unit || 'day',
          visibility: item.visibility,
          startDate: item.availability.startDate.slice(0, 10),
          endDate: item.availability.endDate.slice(0, 10),
          borrowingRules: item.borrowingRules || '',
          status: item.status === 'archived' ? 'available' : item.status,
          community: item.community._id,
        });
        setExistingImages(item.images);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(apiError(err, 'Unable to load this listing.').message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, isEdit, currentUser]);

  // Object URLs for the picked files; revoked whenever the selection changes.
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const activeExisting = existingImages.filter((image) => !removedIds.includes(image.id));
  const slotsLeft = MAX_IMAGES - activeExisting.length - files.length;

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  function handleFiles(event) {
    setFormError('');
    const picked = Array.from(event.target.files || []);
    const accepted = [];
    for (const file of picked) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        setFormError('Only jpg, png and webp images are allowed.');
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setFormError('Each image must be 2 MB or smaller.');
        continue;
      }
      accepted.push(file);
    }
    setFiles((current) => [...current, ...accepted].slice(0, MAX_IMAGES - activeExisting.length));
    event.target.value = '';
  }

  function toggleRemove(imageId) {
    setRemovedIds((current) =>
      current.includes(imageId) ? current.filter((value) => value !== imageId) : [...current, imageId]
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});
    setSubmitting(true);

    try {
      const payload = {
        title: values.title.trim(),
        description: values.description.trim(),
        category: values.category,
        condition: values.condition,
        city: values.city.trim(),
        area: values.area.trim(),
        pricing: values.pricing,
        visibility: values.visibility,
        startDate: values.startDate,
        endDate: values.endDate,
        borrowingRules: values.borrowingRules.trim(),
      };
      if (values.pricing === 'paid') {
        payload.amount = Number(values.amount);
        payload.unit = values.unit;
      }
      if (!isEdit) payload.community = values.community;
      if (isEdit) payload.status = values.status;

      let response;
      if (files.length > 0) {
        const form = new FormData();
        for (const [key, value] of Object.entries(payload)) form.append(key, value);
        removedIds.forEach((imageId) => form.append('removeImages', imageId));
        files.forEach((file) => form.append('images', file));
        response = await api.post(isEdit ? `/items/${id}` : '/items', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        if (isEdit && removedIds.length > 0) payload.removeImages = removedIds;
        response = isEdit ? await api.patch(`/items/${id}`, payload) : await api.post('/items', payload);
      }

      navigate(`/items/${response.data.data.item._id}`);
    } catch (error) {
      const { message, fieldErrors: serverErrors } = apiError(error, 'Unable to save the listing.');
      setFormError(message);
      setFieldErrors(serverErrors);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingSpinner label="Loading listing..." />;
  if (loadError) {
    const denied = loadError === 'You can only edit your own listings.';
    return (
      <ErrorState title={denied ? 'Not your listing' : 'Listing not available'} message={loadError} />
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold text-text">{isEdit ? 'Edit listing' : 'Create a listing'}</h1>
      <p className="mt-1 text-sm text-muted">
        Share an item with your communities. Everything is validated on the server.
      </p>

      <Card className="mt-5">
        {/* min-w-0: grid items must be allowed to shrink below a select's
            intrinsic option width, or long community names widen the page. */}
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0" noValidate>
          {formError ? (
            <p role="alert" className="sm:col-span-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {formError}
            </p>
          ) : null}

          <Input
            label="Title"
            name="title"
            value={values.title}
            onChange={handleChange}
            error={fieldErrors.title}
            minLength={3}
            maxLength={100}
            required
            className="sm:col-span-2"
          />

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="listing-description" className="text-sm font-medium text-text">
              Description
            </label>
            <textarea
              id="listing-description"
              name="description"
              value={values.description}
              onChange={handleChange}
              maxLength={1000}
              rows={4}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
            />
            {fieldErrors.description ? <p className="text-xs text-red-400">{fieldErrors.description}</p> : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="listing-category" className="text-sm font-medium text-text">
              Category
            </label>
            <select
              id="listing-category"
              name="category"
              value={values.category}
              onChange={handleChange}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
            >
              {CATEGORY_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="listing-condition" className="text-sm font-medium text-text">
              Condition
            </label>
            <select
              id="listing-condition"
              name="condition"
              value={values.condition}
              onChange={handleChange}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
            >
              <option value="new">New</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
            </select>
          </div>

          {isEdit ? (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-text">Community</span>
              <p className="text-sm text-muted">
                {communities.find((community) => community._id === values.community)?.name || 'Assigned community'} —
                cannot be changed after creation.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="listing-community" className="text-sm font-medium text-text">
                Community
              </label>
              <select
                id="listing-community"
                name="community"
                value={values.community}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
              >
                <option value="">Choose a community you belong to</option>
                {communities.map((community) => (
                  <option key={community._id} value={community._id}>
                    {community.name}
                  </option>
                ))}
              </select>
              {fieldErrors.community ? <p className="text-xs text-red-400">{fieldErrors.community}</p> : null}
              {communities.length === 0 ? (
                <p className="text-xs text-muted">No communities yet — join one first to create a listing.</p>
              ) : null}
            </div>
          )}

          <Input label="City" name="city" value={values.city} onChange={handleChange} error={fieldErrors.city} required />
          <Input label="Area" name="area" value={values.area} onChange={handleChange} error={fieldErrors.area} required />

          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium text-text">Pricing</legend>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="radio"
                  name="pricing"
                  value="free"
                  checked={values.pricing === 'free'}
                  onChange={handleChange}
                  className="size-4 accent-primary"
                />
                Free
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="radio"
                  name="pricing"
                  value="paid"
                  checked={values.pricing === 'paid'}
                  onChange={handleChange}
                  className="size-4 accent-primary"
                />
                Paid
              </label>
              {values.pricing === 'paid' ? (
                <>
                  <div className="w-32">
                    <Input
                      label="Amount (₹)"
                      name="amount"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={values.amount}
                      onChange={handleChange}
                      error={fieldErrors.amount}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="listing-unit" className="text-sm font-medium text-text">
                      Unit
                    </label>
                    <select
                      id="listing-unit"
                      name="unit"
                      value={values.unit}
                      onChange={handleChange}
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <option value="day">Per day</option>
                      <option value="week">Per week</option>
                    </select>
                  </div>
                </>
              ) : null}
            </div>
          </fieldset>

          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium text-text">Visibility</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="radio"
                  name="visibility"
                  value="community"
                  checked={values.visibility === 'community'}
                  onChange={handleChange}
                  className="size-4 accent-primary"
                />
                Community only
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="radio"
                  name="visibility"
                  value="wider"
                  checked={values.visibility === 'wider'}
                  onChange={handleChange}
                  className="size-4 accent-primary"
                />
                Wider (any member with a community)
              </label>
            </div>
          </fieldset>

          <Input
            label="Available from"
            name="startDate"
            type="date"
            value={values.startDate}
            onChange={handleChange}
            error={fieldErrors.startDate}
            required
          />
          <Input
            label="Available until"
            name="endDate"
            type="date"
            value={values.endDate}
            onChange={handleChange}
            error={fieldErrors.endDate}
            required
          />

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="listing-rules" className="text-sm font-medium text-text">
              Borrowing rules (optional)
            </label>
            <textarea
              id="listing-rules"
              name="borrowingRules"
              value={values.borrowingRules}
              onChange={handleChange}
              maxLength={500}
              rows={2}
              placeholder="e.g. Return charged, no outdoor use"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          {isEdit ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="listing-status" className="text-sm font-medium text-text">
                Status
              </label>
              <select
                id="listing-status"
                name="status"
                value={values.status}
                onChange={handleChange}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-primary"
              >
                <option value="available">Available</option>
                <option value="unavailable">Unavailable</option>
              </select>
            </div>
          ) : null}

          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium text-text">Photos (max {MAX_IMAGES}, 2 MB each)</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {existingImages.map((image) => {
                const marked = removedIds.includes(image.id);
                return (
                  <label
                    key={image.id}
                    title={marked ? 'Will be removed' : 'Uncheck to keep'}
                    className={`relative cursor-pointer ${marked ? 'opacity-40' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={marked}
                      onChange={() => toggleRemove(image.id)}
                      className="absolute right-1 top-1 size-4 accent-primary"
                    />
                    <AuthImage itemId={id} imageId={image.id} alt="" className="h-16 w-16 rounded-md object-cover" />
                    {marked ? (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md bg-background/70 text-xs text-red-400">
                        remove
                      </span>
                    ) : null}
                  </label>
                );
              })}
              {files.map((file, index) => (
                <span key={`${file.name}-${index}`} className="rounded-lg border border-border px-2 py-1 text-xs text-text">
                  {file.name}
                </span>
              ))}
            </div>
            <input
              type="file"
              name="images"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFiles}
              disabled={slotsLeft <= 0}
              className="mt-3 block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary"
            />
            {slotsLeft <= 0 ? <p className="mt-1 text-xs text-muted">Maximum {MAX_IMAGES} images reached.</p> : null}
          </fieldset>

          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : isEdit ? 'Save changes' : 'Create listing'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
