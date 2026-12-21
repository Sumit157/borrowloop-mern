// Action allowlist — the complete universe of things the assistant can make
// the UI do. Navigation only: there is no action type that changes data, so
// the assistant has no transaction authority by construction (Phase 5 safety).

export const ACTION_TYPES = ['NAVIGATE'];

// Exact-match route allowlist (D5.4): top-level pages only. Detail and edit
// pages are excluded so the assistant can never deep-link into a specific
// transaction, someone else's record, or an auth page.
export const ALLOWED_PATHS = [
  '/dashboard',
  '/explore',
  '/my-listings',
  '/borrowing',
  '/notifications',
  '/communities',
  '/profile',
  '/items/new',
];

export const ALLOWED_QUERY_KEYS = ['search', 'category'];

export const CATEGORY_VALUES = [
  'electronics',
  'tools',
  'books_media',
  'sports_outdoors',
  'furniture',
  'kitchen',
  'clothing',
  'other',
];

const MAX_QUERY_LEN = 80;

// Strips control characters, collapses whitespace, caps length. Returns null
// when nothing usable remains so an all-junk query never reaches the URL.
export function sanitizeSearch(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    // eslint-disable-next-line no-control-regex -- Control characters are removed before search text is used.
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LEN)
    .trim();
  return cleaned || null;
}

// Builds a NAVIGATE action or returns null when any part is out of policy.
// Strict by construction: unknown paths, unknown query keys, bad categories
// and oversized/junk searches all reject the whole action.
export function buildNavigateAction({ path, query } = {}) {
  if (!ALLOWED_PATHS.includes(path)) return null;

  const payload = { path };
  if (query !== undefined && query !== null) {
    if (typeof query !== 'object' || Array.isArray(query)) return null;
    const keys = Object.keys(query);
    if (keys.some((key) => !ALLOWED_QUERY_KEYS.includes(key))) return null;

    const cleanQuery = {};
    if ('search' in query) {
      const search = sanitizeSearch(query.search);
      if (search) cleanQuery.search = search;
    }
    if ('category' in query) {
      if (!CATEGORY_VALUES.includes(query.category)) return null;
      cleanQuery.category = query.category;
    }
    if (Object.keys(cleanQuery).length > 0) payload.query = cleanQuery;
  }

  return { type: 'NAVIGATE', payload };
}

// Final gate used by the controller (and tests): an action must be exactly
// { type: 'NAVIGATE', payload: { path[, query] } } with every value in policy.
export function isSafeAction(action) {
  if (!action || typeof action !== 'object') return false;
  if (action.type !== 'NAVIGATE') return false;
  const payload = action.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;

  const keys = Object.keys(payload);
  if (keys.some((key) => key !== 'path' && key !== 'query')) return false;
  return buildNavigateAction(payload) !== null;
}
