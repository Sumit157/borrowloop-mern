import { z } from 'zod';
import mongoose from 'mongoose';
import { BORROW_STATUSES } from '../models/BorrowRequest.js';

const objectId = z
  .string()
  .refine((value) => mongoose.isValidObjectId(value), { message: 'Invalid id' });

const pagination = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

function startOfDay(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

// Only item + dates are accepted: lender, borrower, agreedAmount and status
// are all derived server-side and never trusted from the client.
export const createBorrowRequestSchema = z
  .object({
    item: objectId,
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  })
  // D4: borrowing may start today, not earlier.
  .refine((data) => startOfDay(data.startDate) >= startOfDay(new Date()), {
    message: 'startDate cannot be in the past',
    path: ['startDate'],
  });

export const listBorrowRequestsQuerySchema = z.object({
  status: z.enum(BORROW_STATUSES).optional(),
  item: objectId.optional(),
  ...pagination,
});

export const listNotificationsQuerySchema = z.object({ ...pagination });

export const borrowIdParamSchema = z.object({ id: objectId });

export const notificationIdParamSchema = z.object({ id: objectId });
