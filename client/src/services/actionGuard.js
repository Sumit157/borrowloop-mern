// Client-side action allowlist — the second validation layer for assistant
// responses (PRD §9: every action is validated before execution). Mirrors the
// server's assistant/actions.js on purpose: the client never trusts that the
// response really came from our recognizer.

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

// C0 control codes, plus DEL. Tab, LF and CR stay allowed (same rule as the
// server) so a multi-line message survives validation on both sides.
function isControlCode(code) {
  return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127;
}

// Strips control characters, collapses whitespace, caps length. Null when
// nothing usable remains.
export function sanitizeSearch(value) {
  if (typeof value !== 'string') return null;
  let stripped = '';
  for (let i = 0; i < value.length; i += 1) {
    stripped += isControlCode(value.charCodeAt(i)) ? ' ' : value[i];
  }
  const cleaned = stripped
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LEN)
    .trim();
  return cleaned || null;
}

// Returns a normalized { type: 'NAVIGATE', payload } or null. Anything out of
// policy — unknown type, unknown path, unknown query key, bad category,
// junk search, extra payload keys — rejects the whole action.
export function validateAssistantAction(action) {
  if (!action || typeof action !== 'object') return null;
  if (action.type !== 'NAVIGATE') return null;

  const payload = action.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const payloadKeys = Object.keys(payload);
  if (payloadKeys.some((key) => key !== 'path' && key !== 'query')) return null;
  if (!ALLOWED_PATHS.includes(payload.path)) return null;

  const clean = { path: payload.path };

  if (payload.query !== undefined && payload.query !== null) {
    const query = payload.query;
    if (typeof query !== 'object' || Array.isArray(query)) return null;
    const queryKeys = Object.keys(query);
    if (queryKeys.some((key) => !ALLOWED_QUERY_KEYS.includes(key))) return null;

    const cleanQuery = {};
    if ('search' in query) {
      const search = sanitizeSearch(query.search);
      if (search) cleanQuery.search = search;
    }
    if ('category' in query) {
      if (!CATEGORY_VALUES.includes(query.category)) return null;
      cleanQuery.category = query.category;
    }
    if (Object.keys(cleanQuery).length > 0) clean.query = cleanQuery;
  }

  return { type: 'NAVIGATE', payload: clean };
}

// Normalized action payload -> a router target string.
export function buildTarget(payload) {
  if (!payload || typeof payload.path !== 'string') return null;
  const params = new URLSearchParams();
  if (payload.query?.search) params.set('search', payload.query.search);
  if (payload.query?.category) params.set('category', payload.query.category);
  const qs = params.toString();
  return qs ? `${payload.path}?${qs}` : payload.path;
}
