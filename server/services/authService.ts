import { count, eq, ilike } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { adminProfiles } from '../../src/db/schema.ts';
import { ensureInitialSeed } from '../../database/seed/seedData.ts';
import { sanitizeAdminProfile } from '../middleware/auth.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { signSessionToken } from '../utils/session.ts';

export async function loginWithEmailPassword(email: string, password: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, normalizedEmail))
      .limit(1);

    const admin = rows[0];
    if (!admin || !admin.passwordHash) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (!verifyPassword(password, admin.passwordHash)) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (!admin.isActive) {
      throw new AppError('This administrator account has been deactivated.', 403);
    }

    await ensureInitialSeed(admin.id);
    const token = signSessionToken(admin.id, admin.email);
    return {
      token,
      profile: sanitizeAdminProfile(admin),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('loginWithEmailPassword error:', error);
    throw new AppError('Unable to sign in right now. Please try again.', 500, { cause: error });
  }
}

export async function signupWithEmailPassword(data: {
  fullName: string;
  email: string;
  password: string;
}) {
  try {
    const normalizedEmail = data.email.trim().toLowerCase();
    const existingRows = await db
      .select()
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, normalizedEmail))
      .limit(1);

    const passwordHash = hashPassword(data.password);
    const now = new Date();

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      if (!existing.isActive) {
        throw new AppError('This account has been deactivated by an administrator.', 403);
      }
      if (existing.passwordHash || existing.uid) {
        throw new AppError(
          'An account with this email already exists. Please sign in instead.',
          409
        );
      }

      const [activated] = await db
        .update(adminProfiles)
        .set({
          fullName: data.fullName.trim(),
          passwordHash,
          passwordUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(adminProfiles.id, existing.id))
        .returning();

      await ensureInitialSeed(activated.id);
      const token = signSessionToken(activated.id, activated.email);
      return {
        token,
        profile: sanitizeAdminProfile(activated),
      };
    }

    const [{ total }] = await db.select({ total: count() }).from(adminProfiles);
    const allowlist = new Set(
      (process.env.ADMIN_EMAILS || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const isInviteOnlyMode =
      process.env.NODE_ENV === 'production' || process.env.ADMIN_INVITE_ONLY === 'true';

    if (Number(total) > 0 && isInviteOnlyMode && !allowlist.has(normalizedEmail)) {
      throw new AppError(
        'Administrator registration is invite-only. Ask a Super Admin to authorize your email in Settings.',
        403
      );
    }

    const role = Number(total) === 0 ? 'super_admin' : 'admin';

    const [created] = await db
      .insert(adminProfiles)
      .values({
        fullName: data.fullName.trim(),
        email: normalizedEmail,
        role,
        passwordHash,
        passwordUpdatedAt: now,
        profilePicture: null,
        isActive: true,
      })
      .returning();

    await ensureInitialSeed(created.id);
    const token = signSessionToken(created.id, created.email);
    return {
      token,
      profile: sanitizeAdminProfile(created),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('signupWithEmailPassword error:', error);
    throw new AppError('Unable to create account right now. Please try again.', 500, {
      cause: error,
    });
  }
}
