import { z } from 'zod';

const email = z.email().max(254).transform((value) => value.toLowerCase());

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  email,
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  // Deliberately no `role` field: anything else is stripped before the controller.
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(72),
});

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    bio: z.string().trim().max(500).optional(),
    avatar: z
      .string()
      .trim()
      .max(500)
      .refine(isHttpUrl, { message: 'Avatar must be an http or https URL' })
      .optional(),
    // email, passwordHash, role, isActive, isVerified are not accepted here.
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });
