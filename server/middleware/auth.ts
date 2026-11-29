import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { count, eq, ilike } from 'drizzle-orm';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { adminProfiles } from '../../src/db/schema.ts';
import {
  getSessionCookieFromRequest,
  isCustomerSessionToken,
  isStockPilotSessionToken,
  signSessionToken,
  verifySessionToken,
} from '../utils/session.ts';

export interface SafeAdminProfile {
  id: string;
  uid: string | null;
  email: string;
  fullName: string;
  role: string;
  businessName: string;
  businessAddress: string;
  city: string;
  country: string;
  businessPhone: string;
  currency: string;
  taxRate: number;
  dateFormat: string;
  lowStockThreshold: number;
  profilePicture: string | null;
  hasPasswordSet: boolean;
  passwordUpdatedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminProfile?: SafeAdminProfile;
}

export function sanitizeAdminProfile(row: typeof adminProfiles.$inferSelect): SafeAdminProfile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    businessName: row.businessName,
    businessAddress: row.businessAddress,
    city: row.city,
    country: row.country,
    businessPhone: row.businessPhone,
    currency: row.currency,
    taxRate: Number(row.taxRate ?? 0),
    dateFormat: row.dateFormat || 'DD-MM-YYYY',
    lowStockThreshold: row.lowStockThreshold,
    profilePicture: row.profilePicture ?? null,
    hasPasswordSet: Boolean(row.passwordHash),
    passwordUpdatedAt: row.passwordUpdatedAt ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getEnvAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

async function resolveAdminProfile(decoded: DecodedIdToken): Promise<SafeAdminProfile | null> {
  const email = (decoded.email || '').trim().toLowerCase();
  if (!email) {
    return null;
  }

  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Administrator';

  // 1. Match by Firebase UID first (preserves session even if admin updates their profile email)
  let matched = await db
    .select()
    .from(adminProfiles)
    .where(eq(adminProfiles.uid, decoded.uid))
    .limit(1);

  // 2. Fallback to email lookup for pre-authorized invites waiting for first sign-in
  if (matched.length === 0) {
    matched = await db
      .select()
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, email))
      .limit(1);
  }

  if (matched.length > 0) {
    const profile = matched[0];
    if (!profile.isActive) {
      return null;
    }
    if (!profile.uid) {
      const updated = await db
        .update(adminProfiles)
        .set({
          uid: decoded.uid,
          fullName: profile.fullName || displayName,
          updatedAt: new Date(),
        })
        .where(eq(adminProfiles.id, profile.id))
        .returning();
      return sanitizeAdminProfile(updated[0]);
    }
    return sanitizeAdminProfile(profile);
  }

  // 3. Bootstrap first admin or allowlisted email
  const [{ total }] = await db.select({ total: count() }).from(adminProfiles);
  const envAllowlist = getEnvAllowlist();

  if (Number(total) === 0 || envAllowlist.has(email)) {
    const role = Number(total) === 0 ? 'super_admin' : 'admin';
    const inserted = await db
      .insert(adminProfiles)
      .values({
        uid: decoded.uid,
        email,
        fullName: displayName,
        role,
        profilePicture: null,
      })
      .onConflictDoUpdate({
        target: adminProfiles.email,
        set: {
          uid: decoded.uid,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0] ? sanitizeAdminProfile(inserted[0]) : null;
  }

  return null;
}

async function resolveAdminFromSessionToken(token: string): Promise<SafeAdminProfile | null> {
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const rows = await db
    .select()
    .from(adminProfiles)
    .where(eq(adminProfiles.id, payload.sub))
    .limit(1);

  if (rows.length === 0 || !rows[0].isActive) {
    return null;
  }
  return sanitizeAdminProfile(rows[0]);
}

export async function resolveCookieSession(
  req: Request
): Promise<{ token: string; profile: SafeAdminProfile } | null> {
  const cookieToken = getSessionCookieFromRequest(req);
  if (!cookieToken) return null;

  const profile = await resolveAdminFromSessionToken(cookieToken);
  if (!profile) return null;

  const freshToken = signSessionToken(profile.id, profile.email);
  return { token: freshToken, profile };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
  }

  if (isCustomerSessionToken(token)) {
    return res.status(403).json({
      error: 'Forbidden: Customer accounts cannot access StockPilot administrator routes.',
    });
  }

  if (isStockPilotSessionToken(token)) {
    try {
      const adminProfile = await resolveAdminFromSessionToken(token);
      if (!adminProfile) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
      }
      req.adminProfile = adminProfile;
      return next();
    } catch (error) {
      console.error('Failed to verify session token in database:', error);
      return res.status(500).json({ error: 'Authentication verification failed. Please try again.' });
    }
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }

  if (decodedToken.email_verified === false) {
    return res.status(403).json({ error: 'Forbidden: Account email must be verified before signing in.' });
  }

  try {
    const adminProfile = await resolveAdminProfile(decodedToken);
    if (!adminProfile) {
      return res.status(403).json({
        error: 'Forbidden: This account is not authorized as a StockPilot administrator.',
      });
    }
    req.user = decodedToken;
    req.adminProfile = adminProfile;
    return next();
  } catch (error) {
    console.error('Failed to verify admin profile in database:', error);
    return res.status(500).json({ error: 'Authentication verification failed. Please try again.' });
  }
};

