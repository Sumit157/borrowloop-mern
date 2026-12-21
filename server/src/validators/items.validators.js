import { z } from 'zod';
import mongoose from 'mongoose';
import { ITEM_CATEGORIES } from '../models/Item.js';

const objectId = z
  .string()
  .refine((value) => mongoose.isValidObjectId(value), { message: 'Invalid id' });

const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, { message: 'Invalid image id' });

const pagination = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

const sort = z.enum(['newest', 'oldest', 'price_asc', 'price_desc']).default('newest');

// removeImages arrives as a single string when multipart carries one occurrence.
const imageIdList = z
  .preprocess(
    (value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]),
    z.array(uuid).max(5)
  )
  .optional();

const pricingFields = {
  pricing: z.enum(['free', 'paid']),
  amount: z.coerce.number().min(0.01, 'Amount must be positive').max(100000).optional(),
  unit: z.enum(['day', 'week']).optional(),
};

const requiresAmountAndUnit = (data) => data.pricing !== 'paid' || (data.amount !== undefined && data.unit !== undefined);

export const createItemSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().max(1000).optional().default(''),
    category: z.enum(ITEM_CATEGORIES),
    community: objectId,
    condition: z.enum(['new', 'good', 'fair']),
    city: z.string().trim().min(1).max(80),
    area: z.string().trim().min(1).max(80),
    ...pricingFields,
    visibility: z.enum(['community', 'wider']).default('community'),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    borrowingRules: z.string().trim().max(500).optional().default(''),
    status: z.enum(['available', 'unavailable']).default('available'),
    // owner is never accepted: server sets it from the access token.
  })
  .refine(requiresAmountAndUnit, {
    message: 'Paid listings require an amount and a unit',
    path: ['amount'],
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

export const updateItemSchema = z
  .object({
    title: z.string().trim().min(3).max(100).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(ITEM_CATEGORIES).optional(),
    condition: z.enum(['new', 'good', 'fair']).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    area: z.string().trim().min(1).max(80).optional(),
    visibility: z.enum(['community', 'wider']).optional(),
    // status excludes `archived` — archiving only happens through DELETE.
    status: z.enum(['available', 'unavailable']).optional(),
    borrowingRules: z.string().trim().max(500).optional(),
    pricing: z.enum(['free', 'paid']).optional(),
    amount: z.coerce.number().min(0.01, 'Amount must be positive').max(100000).optional(),
    unit: z.enum(['day', 'week']).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    removeImages: imageIdList,
    // owner and community are never accepted: immutable after creation.
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' })
  .refine((data) => data.pricing !== 'paid' || (data.amount !== undefined && data.unit !== undefined), {
    message: 'Paid listings require an amount and a unit',
    path: ['amount'],
  })
  // amount/unit without pricing would be ambiguous — require the full price block.
  .refine((data) => data.pricing !== undefined || (data.amount === undefined && data.unit === undefined), {
    message: 'Pricing type is required when changing the price',
    path: ['pricing'],
  })
  .refine((data) => (data.startDate === undefined) === (data.endDate === undefined), {
    message: 'Both startDate and endDate are required together',
    path: ['endDate'],
  })
  .refine((data) => data.startDate === undefined || data.startDate <= data.endDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

export const listItemsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  community: objectId.optional(),
  city: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  pricing: z.enum(['free', 'paid']).optional(),
  availableNow: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  sort,
  ...pagination,
});

export const listMyListingsSchema = z.object({
  status: z.enum(['available', 'unavailable', 'archived']).optional(),
  sort,
  ...pagination,
});

export const itemIdParamSchema = z.object({ id: objectId });

export const imageParamsSchema = z.object({ id: objectId, imageId: uuid });
