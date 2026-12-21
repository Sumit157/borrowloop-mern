// Optional LLM adapter (D5.6): disabled unless LLM_API_URL + LLM_API_KEY are
// configured. The adapter may only suggest an intent, a reply and a search
// term — it never returns an action. Actions are built exclusively by
// respondTo() through the allowlist, so even a hostile or malformed model
// response cannot navigate arbitrarily or touch a transaction.
//
// Only the message, coarse context and recent turns leave the server: never
// tokens, emails, passwords or record ids.

import { INTENTS } from './intents.js';

const MODEL_INTENT_HINT = `Reply with JSON only: {"intent":"<one of ${INTENTS.join('|')}>","reply":"<short friendly reply>","query":"<search terms if intent is SEARCH_ITEMS>"}`;

function sanitizeText(value, max) {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex -- Model output is scrubbed before it reaches UI text.
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  return cleaned || null;
}

// Returns null when unconfigured (the default) or when the model's answer is
// unusable — the caller then falls back to deterministic recognition.
export function createLlmAdapter(config = process.env, fetchImpl = globalThis.fetch) {
  const url = config.LLM_API_URL;
  const key = config.LLM_API_KEY;
  if (!url || !key || typeof fetchImpl !== 'function') return null;

  return async function llmRecognize({ message, context = {}, history = [] }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.LLM_MODEL || undefined,
          messages: [
            {
              role: 'system',
              content: `You classify one user message for a borrowing marketplace assistant. ${MODEL_INTENT_HINT}. Never request or describe actions beyond navigation.`,
            },
            {
              role: 'user',
              content: JSON.stringify({
                message: String(message).slice(0, 300),
                page: context.page ?? null,
                history: history.slice(-6).map((turn) => ({ role: turn.role, text: String(turn.text).slice(0, 300) })),
              }),
            },
          ],
        }),
      });
      if (!response.ok) return null;

      const payload = await response.json();
      const raw = typeof payload === 'string' ? payload : payload.content ?? payload.message ?? payload.text ?? payload.reply;
      const text = typeof raw === 'string' ? raw : JSON.stringify(payload);
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return null;
      const parsed = JSON.parse(match[0]);

      const intent = INTENTS.includes(parsed.intent) ? parsed.intent : null;
      if (!intent) return null;
      return {
        intent,
        reply: sanitizeText(parsed.reply, 400),
        query: sanitizeText(parsed.query, 80),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}
