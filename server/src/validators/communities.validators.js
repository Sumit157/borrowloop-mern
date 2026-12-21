import { z } from 'zod';
import mongoose from 'mongoose';

const objectId = z
  .string()
  .refine((value) => mongoose.isValidObjectId(value), { message: 'Invalid id' });

const pagination = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

export const listCommunitiesSchema = z.object({
  search: z.string().trim().max(80).optional(),
  type: z.enum(['campus', 'neighbourhood']).optional(),
  city: z.string().trim().max(80).optional(),
  ...pagination,
});

export const membersQuerySchema = z.object({ ...pagination });

export const communityIdParamSchema = z.object({ id: objectId });

export const createCommunitySchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(['campus', 'neighbourhood']),
  description: z.string().trim().max(500).optional(),
  city: z.string().trim().min(1).max(80),
  area: z.string().trim().min(1).max(80),
});
