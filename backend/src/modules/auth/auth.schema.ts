/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Defines Zod input validation schemas for `/api/auth/register` and
 *    `/api/auth/login` at the HTTP transport boundary.
 * 2. Why This Design Is Optimal:
 *    Stripping unknown keys (`role` is deliberately excluded from the schema)
 *    defeats mass-assignment privilege escalation while normalizing name/email
 *    consistently before entering the domain service.
 * 3. Invariants & Trade-offs:
 *    Enforces minimum password length (8 chars) and trimmed email lowercasing;
 *    login enforces non-empty password without leaking registration rules.
 */
import { z } from 'zod';

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address')
    .max(254, 'Email is too long'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required').max(128),
});

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
