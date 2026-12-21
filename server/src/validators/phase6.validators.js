import { z } from 'zod';

const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const page = z.coerce.number().int().min(1).max(10000).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(12);

export const reviewCreateSchema = z.object({
  borrowRequest: id,
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(500),
});
export const userReviewsParamsSchema = z.object({ id });
export const userReviewsQuerySchema = z.object({ page, limit });
export const reportCreateSchema = z.object({
  targetType: z.enum(['item', 'user']),
  targetId: id,
  reason: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional().default(''),
});
export const reportListSchema = z.object({
  page, limit,
  status: z.enum(['pending', 'reviewed', 'resolved', 'dismissed']).optional(),
});
export const reportUpdateSchema = z.object({
  status: z.enum(['reviewed', 'resolved', 'dismissed']),
  note: z.string().trim().max(500).optional().default(''),
}).refine((v) => v.status !== 'reviewed' || v.note.length > 0, {
  path: ['note'], message: 'A note is required when marking a report reviewed',
});
export const archiveItemSchema = z.object({ note: z.string().trim().max(500).optional().default('') });
export const reportIdSchema = z.object({ id });
export const itemIdSchema = z.object({ id });
