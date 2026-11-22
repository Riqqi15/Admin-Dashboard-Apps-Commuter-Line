import { z } from 'zod';

// Registration carries no data; an empty object keeps unknown fields out.
export const registerSchema = z.strictObject({});
