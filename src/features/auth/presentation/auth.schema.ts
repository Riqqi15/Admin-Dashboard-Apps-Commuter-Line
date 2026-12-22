import { z } from 'zod';

export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,50}$/);
export const newPassword = z.string()
  .min(12)
  .max(128)
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[0-9]/, 'Password must include a digit')
  .regex(/[^A-Za-z0-9\s]/, 'Password must include a symbol');
export const loginSchema = z.strictObject({ username, password: z.string().min(1).max(128) });
export const changePasswordSchema = z.strictObject({ currentPassword: z.string().min(1).max(128), newPassword });
