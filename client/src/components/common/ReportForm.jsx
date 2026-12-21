import { useState } from 'react';
import api from '../../services/api.js';
import { apiError } from '../../utils/apiError.js';
import Button from './Button.jsx';

export default function ReportForm({ targetType, targetId }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      await api.post('/reports', { targetType, targetId, reason, description });
      setMessage('Report submitted. Track it from your profile.');
      setOpen(false);
    } catch (error) { setMessage(apiError(error, 'Unable to submit report.').message); }
    finally { setBusy(false); }
  }
  return <div className="mt-3">
    {!open ? <Button variant="ghost" onClick={() => setOpen(true)}>Report {targetType}</Button> : null}
    {open ? <form onSubmit={submit} className="mt-2 space-y-2">
      <label className="block text-sm text-text">Reason<input required minLength={3} maxLength={120} value={reason}
        onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded border border-border bg-background p-2" /></label>
      <label className="block text-sm text-text">Details (optional)<textarea maxLength={1000} value={description}
        onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-border bg-background p-2" /></label>
      <Button type="submit" disabled={busy}>Submit report</Button>
      <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </form> : null}
    {message ? <p role="status" className="mt-2 text-sm text-muted">{message}</p> : null}
  </div>;
}
