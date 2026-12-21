import { z } from 'zod';
import { INTENTS } from '../assistant/intents.js';

// C0/C1 control characters are rejected outright; other text is capped tight
// because nothing here is persisted or rendered as HTML.
// eslint-disable-next-line no-control-regex -- The regex intentionally detects forbidden control characters.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function boundedText(max) {
  return z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(max, `Must be at most ${max} characters`)
    .refine((value) => !CONTROL_CHARS.test(value), { message: 'Control characters are not allowed' });
}

// context.page is informational only (it never drives an action — actions are
// built from the intent alone) but is still bounded to a simple path shape.
export const assistantRequestSchema = z.object({
  message: boundedText(300),
  context: z
    .object({
      page: z
        .string()
        .max(80)
        .regex(/^\/[a-z0-9\-/]*$/, 'Invalid page path')
        .optional(),
      lastIntent: z.enum(INTENTS).optional(),
    })
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(300),
      }),
    )
    .max(6)
    .optional(),
});
