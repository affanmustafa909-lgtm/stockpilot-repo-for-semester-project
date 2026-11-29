import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, ilike } from 'drizzle-orm';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { customerProfiles } from '../../src/db/schema.ts';
import {
  getCustomerCookieFromRequest,
  isCustomerSessionToken,
  isStockPilotSessionToken,
  signCustomerSessionToken,
  verifyCustomerSessionToken,
} from '../utils/session.ts';

export interface SafeCustomerProfile {
  id: string;
  uid: string | null;
  email: string;
  fullName: string;
  phone: string;
  defaultCity: string;
  hasPasswordSet: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerAuthRequest extends Request {
  customer?: SafeCustomerProfile;
}

export function sanitizeCustomerProfile(
  row: typeof customerProfiles.$inferSelect
): SafeCustomerProfile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    defaultCity: row.defaultCity,
    hasPasswordSet: Boolean(row.passwordHash),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function resolveCustomerFromToken(
  token: string
): Promise<SafeCustomerProfile | null> {
  if (isStockPilotSessionToken(token)) {
    return null;
  }

  if (isCustomerSessionToken(token)) {
    const payload = verifyCustomerSessionToken(token);
    if (!payload) return null;

    const rows = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.id, payload.sub))
      .limit(1);

    if (rows.length === 0 || !rows[0].isActive) {
      return null;
    }
    return sanitizeCustomerProfile(rows[0]);
  }

  // Firebase ID token for Google Sign-In customer
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }

  if (decoded.email_verified === false) {
    return null;
  }

  const email = (decoded.email || '').trim().toLowerCase();
  if (!email) return null;

  let matched = await db
    .select()
    .from(customerProfiles)
    .where(eq(customerProfiles.uid, decoded.uid))
    .limit(1);

  if (matched.length === 0) {
    matched = await db
      .select()
      .from(customerProfiles)
      .where(ilike(customerProfiles.email, email))
      .limit(1);
  }

  if (matched.length > 0) {
    const row = matched[0];
    if (!row.isActive) return null;
    if (!row.uid) {
      const [updated] = await db
        .update(customerProfiles)
        .set({ uid: decoded.uid, updatedAt: new Date() })
        .where(eq(customerProfiles.id, row.id))
        .returning();
      return sanitizeCustomerProfile(updated);
    }
    return sanitizeCustomerProfile(row);
  }

  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Customer';

  const [created] = await db
    .insert(customerProfiles)
    .values({
      uid: decoded.uid,
      email,
      fullName: displayName,
      phone: '',
      defaultCity: 'Sahiwal',
      isActive: true,
    })
    .returning();

  return sanitizeCustomerProfile(created);
}

export async function resolveCustomerCookieSession(
  req: Request
): Promise<{ token: string; profile: SafeCustomerProfile } | null> {
  const cookieToken = getCustomerCookieFromRequest(req);
  if (!cookieToken || !isCustomerSessionToken(cookieToken)) return null;

  const profile = await resolveCustomerFromToken(cookieToken);
  if (!profile) return null;

  const freshToken = signCustomerSessionToken(profile.id, profile.email);
  return { token: freshToken, profile };
}

export const requireCustomerAuth = async (
  req: CustomerAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : null;
  const cookieToken = getCustomerCookieFromRequest(req);
  const token = bearerToken || cookieToken;

  if (!token) {
    return res.status(401).json({ error: 'Please sign in to your customer account to continue.' });
  }

  if (isStockPilotSessionToken(token)) {
    return res.status(403).json({
      error: 'Administrator tokens cannot be used on customer storefront endpoints.',
    });
  }

  try {
    const customer = await resolveCustomerFromToken(token);
    if (!customer) {
      return res.status(401).json({ error: 'Your customer session has expired. Please sign in again.' });
    }
    req.customer = customer;
    return next();
  } catch (error) {
    console.error('requireCustomerAuth error:', error);
    return res.status(500).json({ error: 'Unable to verify customer session.' });
  }
};

export const optionalCustomerAuth = async (
  req: CustomerAuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : null;
  const cookieToken = getCustomerCookieFromRequest(req);
  const token = bearerToken || cookieToken;

  if (token && !isStockPilotSessionToken(token)) {
    try {
      const customer = await resolveCustomerFromToken(token);
      if (customer) {
        req.customer = customer;
      }
    } catch {
      // Optional auth ignores transient lookup errors
    }
  }
  next();
};
