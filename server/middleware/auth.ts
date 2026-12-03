import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { asc, count, eq, ilike } from 'drizzle-orm';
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
  loginId: string;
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
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminProfile?: SafeAdminProfile;
  authIssuedAt?: number;
}

export function sanitizeAdminProfile(row: typeof adminProfiles.$inferSelect): SafeAdminProfile {
  return {
    id: row.id,
    uid: row.uid,
    loginId: row.loginId,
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
    mustChangePassword: Boolean(row.mustChangePassword),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getConfiguredAdminEmail(): string | null {
  const direct = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (direct) return direct;
  const firstFromList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .find(Boolean);
  return firstFromList || null;
}

export async function getAuthorizedSingleAdminRow(): Promise<typeof adminProfiles.$inferSelect | null> {
  const configuredEmail = getConfiguredAdminEmail();
  if (configuredEmail) {
    const matched = await db
      .select()
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, configuredEmail))
      .limit(1);
    return matched[0] || null;
  }

  const superAdmins = await db
    .select()
    .from(adminProfiles)
    .where(eq(adminProfiles.role, 'super_admin'))
    .orderBy(asc(adminProfiles.createdAt))
    .limit(1);

  if (superAdmins.length > 0) {
    return superAdmins[0];
  }

  const earliest = await db
    .select()
    .from(adminProfiles)
    .orderBy(asc(adminProfiles.createdAt))
    .limit(1);

  return earliest[0] || null;
}

export async function isAuthorizedSingleAdminEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const configuredEmail = getConfiguredAdminEmail();
  if (configuredEmail) {
    return normalized === configuredEmail;
  }

  const primary = await getAuthorizedSingleAdminRow();
  if (primary) {
    return primary.email.trim().toLowerCase() === normalized;
  }

  // Only allow initial bootstrap if zero admin rows exist and no ADMIN_EMAIL env override is configured
  const [{ total }] = await db.select({ total: count() }).from(adminProfiles);
  return Number(total) === 0;
}

async function resolveAdminProfile(decoded: DecodedIdToken): Promise<SafeAdminProfile | null> {
  const email = (decoded.email || '').trim().toLowerCase();
  if (!email) {
    return null;
  }

  // Strict single-admin check by verified email before any lookup or bootstrap
  const allowed = await isAuthorizedSingleAdminEmail(email);
  if (!allowed) {
    return null;
  }

  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Administrator';

  const matched = await db
    .select()
    .from(adminProfiles)
    .where(ilike(adminProfiles.email, email))
    .limit(1);

  if (matched.length > 0) {
    const profile = matched[0];
    if (!profile.isActive) {
      return null;
    }
    if (!profile.uid || profile.uid !== decoded.uid) {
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

  // Bootstrap ONLY the single authorized admin record if it doesn't exist yet
  const configuredEmail = getConfiguredAdminEmail();
  const [{ total }] = await db.select({ total: count() }).from(adminProfiles);

  if ((configuredEmail && email === configuredEmail) || Number(total) === 0) {
    const inserted = await db
      .insert(adminProfiles)
      .values({
        uid: decoded.uid,
        email,
        fullName: displayName,
        role: 'super_admin',
        profilePicture: null,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: adminProfiles.email,
        set: {
          uid: decoded.uid,
          role: 'super_admin',
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0] ? sanitizeAdminProfile(inserted[0]) : null;
  }

  return null;
}

async function resolveAdminFromSessionToken(
  token: string
): Promise<{ profile: SafeAdminProfile; tokenVersion: number; iat: number } | null> {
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

  const row = rows[0];
  if (payload.tv !== row.tokenVersion) {
    return null;
  }

  const primary = await getAuthorizedSingleAdminRow();
  if (!primary || primary.id !== row.id) {
    return null;
  }

  return {
    profile: sanitizeAdminProfile(row),
    tokenVersion: row.tokenVersion,
    iat: payload.iat,
  };
}

export async function resolveCookieSession(
  req: Request
): Promise<{ token: string; profile: SafeAdminProfile } | null> {
  const cookieToken = getSessionCookieFromRequest(req);
  if (!cookieToken) return null;

  const resolved = await resolveAdminFromSessionToken(cookieToken);
  if (!resolved) return null;

  const freshToken = signSessionToken(
    resolved.profile.id,
    resolved.profile.email,
    resolved.tokenVersion
  );
  return { token: freshToken, profile: resolved.profile };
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
      const resolved = await resolveAdminFromSessionToken(token);
      if (!resolved) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
      }
      req.adminProfile = resolved.profile;
      req.authIssuedAt = resolved.iat;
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

