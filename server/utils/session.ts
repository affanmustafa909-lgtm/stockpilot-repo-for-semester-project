import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';

const SESSION_COOKIE_NAME = 'sp_session';
const TOKEN_PREFIX = 'sp1.';

const CUSTOMER_COOKIE_NAME = 'sp_customer_session';
const CUSTOMER_TOKEN_PREFIX = 'spc1.';

const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days for Admin
const CUSTOMER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days for persistent Customer login

// Ephemeral fallback avoids predictable static secrets if SESSION_SECRET is unset
const SESSION_SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');

interface SessionPayload {
  sub: string;
  email: string;
  role: 'admin' | 'customer';
  tv?: number;
  iat: number;
  exp: number;
}

export function isStockPilotSessionToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX);
}

export function isCustomerSessionToken(token: string): boolean {
  return token.startsWith(CUSTOMER_TOKEN_PREFIX);
}

function signTokenWithPrefix(
  prefix: string,
  role: 'admin' | 'customer',
  id: string,
  email: string,
  ttlSeconds = SESSION_TTL_SECONDS,
  tokenVersion?: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: id,
    email: email.toLowerCase(),
    role,
    ...(typeof tokenVersion === 'number' ? { tv: tokenVersion } : {}),
    iat: now,
    exp: now + ttlSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', SESSION_SECRET)
    .update(`${prefix}${encodedPayload}`)
    .digest('base64url');
  return `${prefix}${encodedPayload}.${signature}`;
}

function verifyTokenWithPrefix(
  token: string,
  prefix: string,
  expectedRole: 'admin' | 'customer'
): { sub: string; email: string; tv: number; iat: number } | null {
  if (!token.startsWith(prefix)) return null;
  const rest = token.slice(prefix.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = createHmac('sha256', SESSION_SECRET)
    .update(`${prefix}${encodedPayload}`)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.email !== 'string') {
      return null;
    }
    // Enforce role claim when present; backward-compatible for older admin tokens without role field
    if (expectedRole === 'customer' && parsed.role !== 'customer') {
      return null;
    }
    if (expectedRole === 'admin' && parsed.role && parsed.role !== 'admin') {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return null;
    }
    return {
      sub: parsed.sub,
      email: parsed.email,
      tv: typeof parsed.tv === 'number' ? parsed.tv : 1,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
    };
  } catch {
    return null;
  }
}

export function signSessionToken(adminId: string, email: string, tokenVersion = 1): string {
  return signTokenWithPrefix(TOKEN_PREFIX, 'admin', adminId, email, SESSION_TTL_SECONDS, tokenVersion);
}

export function verifySessionToken(
  token: string
): { sub: string; email: string; tv: number; iat: number } | null {
  return verifyTokenWithPrefix(token, TOKEN_PREFIX, 'admin');
}

export function signCustomerSessionToken(customerId: string, email: string): string {
  return signTokenWithPrefix(
    CUSTOMER_TOKEN_PREFIX,
    'customer',
    customerId,
    email,
    CUSTOMER_SESSION_TTL_SECONDS
  );
}

export function verifyCustomerSessionToken(token: string): { sub: string; email: string } | null {
  return verifyTokenWithPrefix(token, CUSTOMER_TOKEN_PREFIX, 'customer');
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function getSessionCookieFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export function getCustomerCookieFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[CUSTOMER_COOKIE_NAME] || null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

function buildCookieString(req: Request, name: string, value: string, maxAgeSeconds: number, expired = false): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (expired) {
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.append('Set-Cookie', buildCookieString(req, SESSION_COOKIE_NAME, token, SESSION_TTL_SECONDS));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.append('Set-Cookie', buildCookieString(req, SESSION_COOKIE_NAME, '', 0, true));
}

export function setCustomerSessionCookie(req: Request, res: Response, token: string): void {
  res.append(
    'Set-Cookie',
    buildCookieString(req, CUSTOMER_COOKIE_NAME, token, CUSTOMER_SESSION_TTL_SECONDS)
  );
}

export function clearCustomerSessionCookie(req: Request, res: Response): void {
  res.append('Set-Cookie', buildCookieString(req, CUSTOMER_COOKIE_NAME, '', 0, true));
}

// Lightweight bounded sliding-window rate limiter (in-memory per IP + bucket)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 25;
const MAX_TRACKED_KEYS = 5000;

function pruneExpiredRateEntries(now: number) {
  if (rateBuckets.size < MAX_TRACKED_KEYS) return;
  for (const [k, v] of rateBuckets.entries()) {
    if (v.resetAt <= now) {
      rateBuckets.delete(k);
    }
  }
  if (rateBuckets.size >= MAX_TRACKED_KEYS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey) rateBuckets.delete(oldestKey);
  }
}

export function checkActionRateLimit(
  req: Request,
  bucket: string,
  maxAttempts = MAX_ATTEMPTS,
  windowMs = WINDOW_MS
): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  pruneExpiredRateEntries(now);

  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function checkAuthRateLimit(req: Request): boolean {
  return checkActionRateLimit(req, 'auth', MAX_ATTEMPTS, WINDOW_MS);
}

