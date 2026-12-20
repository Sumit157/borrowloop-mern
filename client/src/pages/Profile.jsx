import { useState } from 'react';
import { useAuthStore } from '../store/useAuthStore.js';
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
    </div>
  );
}
