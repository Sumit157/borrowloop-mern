// Intent vocabulary, keyword tables and reply templates for the
// deterministic assistant. Pure data + pure functions: no I/O, no DOM.

export const INTENTS = [
  'SEARCH_ITEMS',
  'SHOW_MY_LISTINGS',
  'SHOW_MY_REQUESTS',
  'SHOW_NOTIFICATIONS',
  'EXPLAIN_BORROWING',
  'NAVIGATE_TO_PAGE',
  'UNKNOWN',
];

// Emotions are a curated subset of visi-react's FEELING_NAMES. Activities
// (thinking/speaking) are set by the client, never sent over the wire.
export const EMOTIONS = ['warm', 'curious', 'unsure', 'delighted'];

// Page word -> allowed route for NAVIGATE_TO_PAGE.
const PAGE_WORDS = [
  [['dashboard', 'home', 'main'], '/dashboard'],
  [['explore', 'browse', 'discover', 'marketplace'], '/explore'],
  [['listings', 'my listings', 'listing page'], '/my-listings'],
  [['borrowing', 'requests', 'activity'], '/borrowing'],
  [['notifications', 'notification', 'alerts', 'inbox'], '/notifications'],
  [['communities', 'community', 'groups'], '/communities'],
  [['profile', 'account', 'settings'], '/profile'],
  [['new listing', 'create listing', 'add listing', 'list an item', 'lend something'], '/items/new'],
];

// Words that carry no search value on their own.
const STOPWORDS = new Set([
  'a', 'an', 'the', 'near', 'me', 'please', 'in', 'my', 'area', 'one', 'some',
  'of', 'for', 'to', 'find', 'search', 'look', 'want', 'need', 'get', 'show',
  'something', 'anything', 'around', 'here', 'that', 'this', 'it', 'is', 'are',
  'can', 'i', 'you', 'we', 'with', 'by', 'on', 'at', 'and', 'or', 'buy', 'borrow',
]);

function normalize(message) {
  return String(message ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Longest-first so "show me my listings" never matches the bare page word.
function matchPageWord(text) {
  let best = null;
  for (const [words, path] of PAGE_WORDS) {
    for (const word of words) {
      if (text.includes(word) && (!best || word.length > best.word.length)) {
        best = { word, path };
      }
    }
  }
  return best;
}

// Removes verbs and stopwords, leaving the search terms. Category words are
// deliberately kept as search terms (the brief's example searches "camera",
// not a category filter); Explore also accepts ?category= on its own.
function extractQuery(text) {
  let rest = text;
  rest = rest.replace(
    /\b(find|search for|search|look for|looking for|need|want|get me|get|show me|show|any|where can i find|can i find|give me|i need|i want)\b/g,
    ' '
  );
  rest = rest.replace(/\b(near me|nearby|in my area|around here|please)\b/g, ' ');
  return rest
    .split(' ')
    .map((word) => word.replace(/[^a-z0-9&'-]/g, ''))
    .filter((word) => word && !STOPWORDS.has(word) && word.length > 1)
    .join(' ')
    .trim();
}

const SEARCH_VERB = /\b(find|search|look for|looking for|i need|i want|need|want|get me|show me|give me|where can i find|can i find)\b/;
const EXPLAIN_PATTERN =
  /\b(how (does|do|can) (it|this|borrowing|borrow)|how to borrow|how do i borrow|borrowing rules?|the rules|explain|what is borrowloop|how does it work|how it works|what can i (do|use)|how does the (process|system) work|what happens if)\b/;

// Transaction phrasing (approve/reject/cancel/confirm/handover/return/...)
// next to a request or borrowing. The assistant has no transaction authority:
// such messages get an explicit "I can't act on this" explanation and never an
// action — checked before every other rule so it cannot fall through to a
// navigation intent.
const CANNOT_ACT_PATTERN =
  /\b(approves?|approved|rejects?|rejected|cancels?|cancelled|canceled|confirms?|confirmed|disputes?|disputed|deletes?|deleted|marks?|marked|completes?|completed|delivers?|delivered|sends?|sent|creates?|created|makes?|made|starts?|started|handover|returns?|returned)\b[^.?!]*\b(request\w*|borrowing\w*|handover|return\w*)\b|\b(request\w*|borrowing\w*|handover|return\w*)\b[^.?!]*\b(approves?|approved|rejects?|rejected|cancels?|cancelled|canceled|confirms?|confirmed|disputes?|disputed)\b/;

const CANNOT_ACT_REPLY =
  'I only search and navigate — I can’t approve, reject, cancel, dispute or confirm anything myself. Open the request on your Borrowing page and use its action buttons there; nothing moves until both sides confirm.';

const NAVIGATE_PREFIX = /^\s*(go to|open|take me to|navigate to|switch to|show me the|show the|head to)\b/;

export const REPLIES = {
  SEARCH_ITEMS: (data) =>
    data.query
      ? `On it — searching for “${data.query}” on Explore.`
      : 'Opening Explore so you can browse everything available.',
  SHOW_MY_LISTINGS: () => 'Opening My Listings — everything you have up for borrow.',
  SHOW_MY_REQUESTS: () => 'Opening Borrowing — the requests you sent and received.',
  SHOW_NOTIFICATIONS: () => 'Opening Notifications — your latest activity.',
  EXPLAIN_BORROWING: (data) =>
    data?.cannotAct
      ? CANNOT_ACT_REPLY
      : 'Borrowing works in four steps: you request dates, the lender approves, you both confirm handover, and when you are done you both confirm return. Nothing moves without both sides agreeing, and the lender can reject any request. Overlapping approved reservations for the same item are blocked automatically.',
  NAVIGATE_TO_PAGE: (data) => `Taking you to ${data.label}.`,
  UNKNOWN: () =>
    'I did not catch that. I can search items, open your listings or requests, show notifications, or explain how borrowing works.',
};

export const SUGGESTIONS = {
  SEARCH_ITEMS: ['Find a drill', 'Search for a camera', 'Look for a tent'],
  SHOW_MY_LISTINGS: ['Create a listing', 'How does borrowing work?'],
  SHOW_MY_REQUESTS: ['How does borrowing work?', 'Show notifications'],
  SHOW_NOTIFICATIONS: [],
  EXPLAIN_BORROWING: ['Find something to borrow', 'Show my requests'],
  NAVIGATE_TO_PAGE: ['Show my requests', 'Search items'],
  UNKNOWN: ['Find a camera', 'Show my requests', 'How does borrowing work?', 'Show notifications'],
};

export const EMOTION_BY_INTENT = {
  SEARCH_ITEMS: 'curious',
  SHOW_MY_LISTINGS: 'warm',
  SHOW_MY_REQUESTS: 'warm',
  SHOW_NOTIFICATIONS: 'warm',
  EXPLAIN_BORROWING: 'warm',
  NAVIGATE_TO_PAGE: 'warm',
  UNKNOWN: 'unsure',
};

export function labelForPath(path) {
  const entry = PAGE_WORDS.find(([, p]) => p === path);
  if (!entry) return 'that page';
  return entry[0][0].replace(/^\w/, (c) => c.toUpperCase());
}

// Deterministic classification. Ordered: specific collection views first,
// then explanations, then search, then explicit navigation, then a
// context-aware bare-term follow-up, and finally the fallback.
export function classify(message, context = {}) {
  const text = normalize(message);

  // First: the assistant never acts on transactions, so this cannot fall
  // through to a navigation intent.
  if (CANNOT_ACT_PATTERN.test(text)) {
    return { intent: 'EXPLAIN_BORROWING', cannotAct: true };
  }

  if (/\bmy (borrow )?requests?\b|\bmy borrowings?\b|\bborrowing activity\b|\btrack (my|the) requests?\b|\brequests? (i|that) (sent|received)\b|\brequest status\b/.test(text)) {
    return { intent: 'SHOW_MY_REQUESTS' };
  }
  if (/\bmy (listing|listings|item|items|stuff)\b|\bwhat (did|have) i (list|listed|post|posted)\b|\bitems i (posted|listed|have)\b|\bthings i (am )?lending\b|\bwhat i.?m lending\b/.test(text)) {
    return { intent: 'SHOW_MY_LISTINGS' };
  }
  if (/\bnotifications?\b|\bunread\b|\balerts?\b|\binbox\b/.test(text)) {
    return { intent: 'SHOW_NOTIFICATIONS' };
  }
  if (EXPLAIN_PATTERN.test(text)) {
    return { intent: 'EXPLAIN_BORROWING' };
  }

  if (SEARCH_VERB.test(text)) {
    return { intent: 'SEARCH_ITEMS', query: extractQuery(text) };
  }

  if (NAVIGATE_PREFIX.test(text)) {
    const page = matchPageWord(text);
    if (page) return { intent: 'NAVIGATE_TO_PAGE', path: page.path };
  }
  // Bare page words ("dashboard", "notifications") without a verb.
  const barePage = matchPageWord(text);
  if (barePage && text === barePage.word) return { intent: 'NAVIGATE_TO_PAGE', path: barePage.path };

  // Context-aware follow-up: after a search, a bare noun continues it.
  if (context.lastIntent === 'SEARCH_ITEMS') {
    const query = extractQuery(text);
    if (query) return { intent: 'SEARCH_ITEMS', query };
  }

  return { intent: 'UNKNOWN' };
}
