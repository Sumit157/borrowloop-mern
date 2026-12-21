// Deterministic intent recognition: message + context -> the exact response
// contract from the phase brief. Actions are built only through the allowlist
// in actions.js — nothing here parses a route out of user text.

import { buildNavigateAction, isSafeAction } from './actions.js';
import {
  EMOTION_BY_INTENT,
  INTENTS,
  REPLIES,
  SUGGESTIONS,
  classify,
  labelForPath,
} from './intents.js';

// Builds the full response for an already-chosen intent. Used both by the
// deterministic path and (with validated inputs only) after the LLM adapter —
// so every action ever returned comes from this one function.
export function respondTo(intent, data = {}) {
  if (!INTENTS.includes(intent)) return null;

  let action = null;
  if (intent === 'SEARCH_ITEMS') {
    action = buildNavigateAction({
      path: '/explore',
      query: data.query ? { search: data.query } : undefined,
    });
  } else if (intent === 'SHOW_MY_LISTINGS') {
    action = buildNavigateAction({ path: '/my-listings' });
  } else if (intent === 'SHOW_MY_REQUESTS') {
    action = buildNavigateAction({ path: '/borrowing' });
  } else if (intent === 'SHOW_NOTIFICATIONS') {
    action = buildNavigateAction({ path: '/notifications' });
  } else if (intent === 'NAVIGATE_TO_PAGE') {
    action = data.path ? buildNavigateAction({ path: data.path }) : null;
  }
  // EXPLAIN_BORROWING and UNKNOWN deliberately produce no action.

  const replyData = { ...data, label: data.path ? labelForPath(data.path) : undefined };
  const result = {
    intent,
    reply: REPLIES[intent](replyData),
    action,
    emotion: EMOTION_BY_INTENT[intent] ?? 'neutral',
  };
  const suggestions = SUGGESTIONS[intent] ?? [];
  if (suggestions.length > 0) result.suggestions = suggestions;

  // Defensive: never ship an action that failed the allowlist for any reason.
  if (result.action && !isSafeAction(result.action)) result.action = null;
  return result;
}

export function recognize({ message, context = {} } = {}) {
  const classification = classify(message, context);
  return respondTo(classification.intent, classification);
}
