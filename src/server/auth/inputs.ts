import { z } from "zod";

export const normalizedEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const displayName = z.string().trim().min(1).max(100).refine((value) => !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(value));
export const currentPassword = z.string().min(1).max(256);
export const challengeToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const phoneInput = z.string().trim().min(1).max(32);
export const phoneCountryInput = z.string().trim().regex(/^[A-Za-z]{2}$/).optional();
export const otpCodeInput = z.string().trim().regex(/^\d{6}$/);
