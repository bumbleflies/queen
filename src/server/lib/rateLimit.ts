import { rateLimit, type Options } from 'express-rate-limit';

/**
 * Rate limiters for the plain Express routes. The keys come from `req.ip`, so
 * `createApp` sets `trust proxy` for the single proxy hop (Traefik) in front of
 * the app; without it every request would share the proxy's bucket.
 *
 * Limits are deliberately generous for a human using the UI: they stop a
 * scripted flood, not a normal page load.
 */
export function createLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...options,
  });
}

/**
 * Login, invite redemption and session endpoints: each request can cost a DB
 * write or a token mint. Generous enough for a shared office IP (the client
 * asks `/auth/me` on navigation), still a hard cap against a scripted flood.
 */
export const authLimiter = createLimiter({ windowMs: 15 * 60 * 1000, limit: 300 });

/** Authenticated downloads such as the invoice CSV export, which are heavier than a page view. */
export const exportLimiter = createLimiter({ windowMs: 60 * 1000, limit: 30 });

/** The SPA fallback: one request per page load, so allow normal browsing bursts. */
export const pageLimiter = createLimiter({ windowMs: 60 * 1000, limit: 300 });
