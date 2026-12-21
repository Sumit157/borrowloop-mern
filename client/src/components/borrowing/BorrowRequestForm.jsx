import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api.js';
import { apiError } from '../../utils/apiError.js';
import { emitVisiEvent } from '../visi/VisiEventHandler.js';
import Card from '../common/Card.jsx';
import Button from '../common/Button.jsx';
import { agreedLabel, estimateAmount } from './statusMeta.js';

function toInputDate(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function todayInput() {
  return toInputDate(new Date());
}

// Inline request form shown on the item page for non-owners.
// The server re-validates everything; these checks only front-load feedback.
export default function BorrowRequestForm({ item, onCreated }) {
  const navigate = useNavigate();
  const minStart = useMemo(() => {
    const today = todayInput();
    const from = toInputDate(item.availability.startDate);
    return today > from ? today : from;
  }, [item.availability.startDate]);
  const maxEnd = toInputDate(item.availability.endDate);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);

  const estimate = estimateAmount(item.pricing, startDate, endDate);

  function validate() {
    const errors = {};
    if (!startDate) errors.startDate = 'Pick a start date';
    if (!endDate) errors.endDate = 'Pick an end date';
    if (startDate && endDate && endDate < startDate) errors.endDate = 'End date must be on or after the start date';
    if (startDate && startDate < minStart) errors.startDate = 'Start date is outside the availability window';
    if (endDate && endDate > maxEnd) errors.endDate = 'End date is outside the availability window';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      const { data } = await api.post('/borrow-requests', { item: item._id, startDate, endDate });
      // Feelings only ever come from success callbacks.
      emitVisiEvent('request-submitted');
      setCreated(data.data.request);
      if (onCreated) onCreated(data.data.request);
    } catch (err) {
      const parsed = apiError(err, 'Unable to send this request.');
      setError(parsed.message);
      if (parsed.fieldErrors.startDate) setFieldErrors((e) => ({ ...e, startDate: parsed.fieldErrors.startDate }));
      if (parsed.fieldErrors.endDate) setFieldErrors((e) => ({ ...e, endDate: parsed.fieldErrors.endDate }));
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <Card>
        <h2 className="font-medium text-text">Request sent</h2>
        <p className="mt-2 text-sm text-muted">
          {item.owner?.name} has been notified and will approve or reject your request.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            onClick={() => {
              if (onCreated) onCreated(created);
              navigate(`/borrowing/${created._id}`);
            }}
          >
            View request
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setCreated(null);
              setStartDate('');
              setEndDate('');
            }}
          >
            Send another
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="font-medium text-text">Request to borrow</h2>
      <p className="mt-1 text-sm text-muted">
        Available {toInputDate(item.availability.startDate)} – {maxEnd}
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-muted">Start date</span>
          <input
            type="date"
            value={startDate}
            min={minStart}
            max={maxEnd}
            onChange={(event) => {
              setStartDate(event.target.value);
              setFieldErrors((e) => ({ ...e, startDate: '' }));
            }}
            className={`mt-1 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-text outline-none focus:border-primary ${
              fieldErrors.startDate ? 'border-danger' : 'border-border'
            }`}
          />
          {fieldErrors.startDate ? <span className="mt-1 block text-xs text-danger">{fieldErrors.startDate}</span> : null}
        </label>

        <label className="block text-sm">
          <span className="text-muted">End date</span>
          <input
            type="date"
            value={endDate}
            min={startDate || minStart}
            max={maxEnd}
            onChange={(event) => {
              setEndDate(event.target.value);
              setFieldErrors((e) => ({ ...e, endDate: '' }));
            }}
            className={`mt-1 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-text outline-none focus:border-primary ${
              fieldErrors.endDate ? 'border-danger' : 'border-border'
            }`}
          />
          {fieldErrors.endDate ? <span className="mt-1 block text-xs text-danger">{fieldErrors.endDate}</span> : null}
        </label>

        {error ? (
          <p role="alert" className="sm:col-span-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <p className="text-sm text-muted">
            {item.pricing.type === 'paid' ? (
              <>
                Estimated total: <span className="font-medium text-text">{agreedLabel(estimate)}</span>
                {estimate > 0 ? ' (agreed at request time)' : ''}
              </>
            ) : (
              'Free to borrow'
            )}
          </p>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Sending...' : 'Send request'}
          </Button>
        </div>
      </form>

      {item.pricing.type === 'paid' ? (
        <p className="mt-3 text-xs text-muted">
          Payment is arranged directly between members. BorrowLoop does not process payments.
        </p>
      ) : null}
    </Card>
  );
}
