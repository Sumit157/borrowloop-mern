import { recognize, respondTo } from '../assistant/recognize.js';
import { INTENTS } from '../assistant/intents.js';
import { createLlmAdapter } from '../assistant/llmAdapter.js';

// Built once at module load; stays null unless LLM_API_URL + LLM_API_KEY are
// configured (D5.6 — off by default, no external service is required).
const llmRecognize = createLlmAdapter(process.env);

// Optional LLM path: the model may only suggest an intent, a reply and a
// search term. The response — including the action — is assembled by the same
// respondTo() the deterministic path uses, so the allowlist is the single
// chokepoint. Anything unusable falls back to deterministic recognition.
// Exported for tests: proves a hostile `action` field from a model is dropped.
export function viaLlm(llmResult) {
  if (!llmResult || !INTENTS.includes(llmResult.intent)) return null;
  const data = {};
  if (llmResult.intent === 'SEARCH_ITEMS') {
    data.query = llmResult.query || '';
  }
  if (llmResult.intent === 'NAVIGATE_TO_PAGE') return null; // page choice stays deterministic
  const result = respondTo(llmResult.intent, data);
  if (!result) return null;
  if (llmResult.reply) result.reply = llmResult.reply;
  return result;
}

export async function assist(req, res, next) {
  try {
    const { message, context, history } = req.body;

    if (llmRecognize) {
      try {
        const fromLlm = await llmRecognize({ message, context, history });
        const result = viaLlm(fromLlm);
        if (result) return res.status(200).json({ success: true, data: result });
      } catch {
        // fall through to deterministic
      }
    }

    const result = recognize({ message, context });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}
