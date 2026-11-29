import type { NextFunction, Request, Response } from 'express';
import { getCustomerCookieFromRequest, getSessionCookieFromRequest } from '../utils/session.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function extractOrigin(value?: string): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim().toLowerCase();

  if (host) {
    allowed.add(`${proto}://${host}`);
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }

  const appUrlOrigin = extractOrigin(process.env.APP_URL);
  if (appUrlOrigin) {
    allowed.add(appUrlOrigin);
  }

  return allowed;
}

/**
 * Protects cookie-authenticated state-changing endpoints against Cross-Site Request Forgery
 * even when cookies use SameSite=None inside HTTPS iframe contexts.
 */
export function requireSameOriginOnCookieMutations(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  // Signed payment webhooks authenticate with HMAC signatures rather than browser cookies
  if (req.path.startsWith('/store/webhooks/')) {
    return next();
  }

  // Requests using explicit Authorization Bearer tokens are immune to ambient browser cookie CSRF
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return next();
  }

  const hasAuthCookie = Boolean(
    getSessionCookieFromRequest(req) || getCustomerCookieFromRequest(req)
  );
  if (!hasAuthCookie) {
    return next();
  }

  const requestOrigin = extractOrigin(req.get('origin')) || extractOrigin(req.get('referer'));
  if (!requestOrigin) {
    return res.status(403).json({
      error: 'Forbidden: Missing Origin/Referer header on cookie-authenticated mutation.',
    });
  }

  const allowed = getAllowedOrigins(req);
  if (!allowed.has(requestOrigin)) {
    return res.status(403).json({
      error: 'Forbidden: Cross-origin cookie mutation blocked.',
    });
  }

  return next();
}
