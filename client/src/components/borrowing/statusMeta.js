// Shared presentation + client-side gating for borrow requests.
// Every rule here only controls what the UI shows: the server re-validates
// each transition and remains the single authority (see server borrowRules.js).

export const STATUS_META = {
  pending: { label: 'Pending', variant: 'warning' },
  approved: { label: 'Approved', variant: 'primary' },
  rejected: { label: 'Rejected', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
  handover_confirmed: { label: 'Handover pending', variant: 'secondary' },
  borrowed: { label: 'Borrowed', variant: 'primary' },
  return_requested: { label: 'Return pending', variant: 'warning' },
  completed: { label: 'Completed', variant: 'success' },
  overdue: { label: 'Overdue', variant: 'danger' },
  disputed: { label: 'Disputed', variant: 'danger' },
};

export const ACTION_LABELS = {
  approve: 'Approve request',
  reject: 'Reject',
  cancel: 'Cancel request',
  handover: 'Confirm handover',
  return: 'Confirm return',
  dispute: 'Raise dispute',
};

const HOLDING_RETURN_STATES = ['borrowed', 'return_requested', 'overdue'];

export function roleOf(request, userId) {
  if (request?.borrower?._id === userId) return 'borrower';
  if (request?.lender?._id === userId) return 'lender';
  return null;
}

function flagKey(role, prefix) {
  return `${prefix}ConfirmedBy${role === 'borrower' ? 'Borrower' : 'Lender'}`;
}

// Mirror of the server action matrix — display only, never a security control.
export function availableActions(request, userId) {
  const role = roleOf(request, userId);
  if (!role) return [];
  const status = request.status;
  const actions = [];

  if (role === 'lender' && status === 'pending') actions.push('approve', 'reject');
  if (role === 'borrower' && (status === 'pending' || status === 'approved')) actions.push('cancel');
  if ((status === 'approved' || status === 'handover_confirmed') && !request[flagKey(role, 'handover')]) {
    actions.push('handover');
  }
  if (HOLDING_RETURN_STATES.includes(status)) {
    if (!request[flagKey(role, 'return')]) actions.push('return');
    actions.push('dispute');
  }
  return actions;
}

export function statusHint(request, userId) {
  const role = roleOf(request, userId);
  if (!role) return '';
  const other = role === 'borrower' ? request.lender?.name : request.borrower?.name;
  const otherRole = role === 'borrower' ? 'Lender' : 'Borrower';
  const mine = (prefix) => Boolean(request[flagKey(role, prefix)]);

  switch (request.status) {
    case 'pending':
      return role === 'lender' ? 'Waiting for you to approve or reject.' : `Waiting for ${other} to approve or reject.`;
    case 'approved':
      return role === 'borrower'
        ? 'Approved. Confirm the handover once the item is with you.'
        : 'Approved. Waiting for the handover confirmation.';
    case 'handover_confirmed':
      return mine('handover')
        ? `Handover confirmed on your side. Waiting for ${other}.`
        : `${otherRole} confirmed the handover. Confirm it on your side.`;
    case 'borrowed':
      return 'Both parties confirmed the handover. Confirm the return when the item comes back.';
    case 'return_requested':
      return mine('return')
        ? `Return confirmed on your side. Waiting for ${other}.`
        : `${otherRole} confirmed the return. Confirm it to complete the borrowing.`;
    case 'completed':
      return 'Both parties confirmed the return. This borrowing is complete.';
    case 'overdue':
      return 'The return date has passed. Please arrange the return with the other party.';
    case 'disputed':
      return 'This borrowing is in dispute and awaiting resolution.';
    case 'rejected':
      return 'The lender declined this request.';
    case 'cancelled':
      return 'This request was cancelled.';
    default:
      return '';
  }
}

const TIMELINE_STEPS = ['Requested', 'Approved', 'Handover', 'Borrowed', 'Return', 'Completed'];

// Returns per-step state ('done' | 'current' | 'todo') for the detail
// timeline. Terminal rejections/cancellations stop at Requested.
export function timelineSteps(request) {
  const status = request.status;
  let index;
  switch (status) {
    case 'pending':
      index = 0;
      break;
    case 'approved':
      index = 1;
      break;
    case 'handover_confirmed':
      index = 2;
      break;
    case 'borrowed':
      index = 3;
      break;
    case 'return_requested':
      index = 4;
      break;
    case 'completed':
      index = 5;
      break;
    case 'overdue':
      index = request.returnConfirmedByBorrower || request.returnConfirmedByLender ? 4 : 3;
      break;
    case 'disputed':
      if (!request.handoverConfirmedByBorrower || !request.handoverConfirmedByLender) index = 1;
      else index = request.returnConfirmedByBorrower || request.returnConfirmedByLender ? 4 : 3;
      break;
    default:
      index = 0; // rejected / cancelled
  }
  return TIMELINE_STEPS.map((label, step) => ({
    label,
    state: step < index ? 'done' : step === index ? 'current' : 'todo',
  }));
}

// Same formula as the server (borrowRequests.controller computeAgreedAmount),
// display-only so the borrower sees the estimate before submitting.
export function estimateAmount(pricing, startDate, endDate) {
  if (pricing.type !== 'paid' || !startDate || !endDate) return 0;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  const days = Math.round((end - start) / 86400000) + 1;
  const units = pricing.unit === 'week' ? Math.ceil(days / 7) : days;
  return Math.round(pricing.amount * units * 100) / 100;
}

export function agreedLabel(amount) {
  return amount > 0 ? `₹${amount}` : 'Free';
}
