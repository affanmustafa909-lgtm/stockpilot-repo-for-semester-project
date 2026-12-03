import { createHash, timingSafeEqual } from 'node:crypto';
import { and, asc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { adminProfiles } from '../../src/db/schema.ts';
import { ensureInitialSeed } from '../../database/seed/seedData.ts';
import {
  getAuthorizedSingleAdminRow,
  getConfiguredAdminEmail,
  sanitizeAdminProfile,
} from '../middleware/auth.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { signSessionToken } from '../utils/session.ts';

function matchesEnvAdminPassword(candidate: string): boolean {
  const envPass = process.env.ADMIN_PASSWORD || '';
  if (!envPass) return false;
  const candidateDigest = createHash('sha256').update(candidate, 'utf8').digest();
  const envDigest = createHash('sha256').update(envPass, 'utf8').digest();
  return timingSafeEqual(candidateDigest, envDigest);
}

/**
 * One-time initial admin provisioning from environment variables.
 * Never overwrites an existing claimed admin (where passwordHash is already set).
 */
export async function provisionInitialAdminFromEnv(): Promise<{
  provisioned: boolean;
  reason: string;
  loginId?: string;
}> {
  const bootstrapLoginId = (process.env.ADMIN_LOGIN_ID || '').trim().toLowerCase();
  const bootstrapPassword = process.env.ADMIN_INITIAL_PASSWORD || '';
  const bootstrapEmail =
    (process.env.ADMIN_EMAIL || '').trim().toLowerCase() ||
    `${bootstrapLoginId || 'stockpilot-admin'}@stockpilot.local`;

  if (!bootstrapLoginId || !bootstrapPassword) {
    return {
      provisioned: false,
      reason: 'ADMIN_LOGIN_ID and ADMIN_INITIAL_PASSWORD are not set in environment.',
    };
  }

  const nextHash = hashPassword(bootstrapPassword);
  const now = new Date();

  const result = await db.transaction(async (tx) => {
    const alreadyClaimed = await tx
      .select({ id: adminProfiles.id, loginId: adminProfiles.loginId })
      .from(adminProfiles)
      .where(isNotNull(adminProfiles.passwordHash))
      .limit(1);

    if (alreadyClaimed.length > 0) {
      return {
        provisioned: false,
        reason: 'Administrator password already configured; skipping bootstrap.',
        loginId: alreadyClaimed[0].loginId,
      };
    }

    const existingRows = await tx
      .select()
      .from(adminProfiles)
      .orderBy(asc(adminProfiles.createdAt))
      .limit(1);

    if (existingRows.length > 0) {
      const primary = existingRows[0];
      const [updated] = await tx
        .update(adminProfiles)
        .set({
          loginId: bootstrapLoginId,
          email: bootstrapEmail,
          fullName: 'Store Administrator',
          uid: null,
          role: 'super_admin',
          isActive: true,
          passwordHash: nextHash,
          passwordUpdatedAt: now,
          mustChangePassword: true,
          tokenVersion: (primary.tokenVersion || 1) + 1,
          updatedAt: now,
        })
        .where(and(eq(adminProfiles.id, primary.id), isNull(adminProfiles.passwordHash)))
        .returning();

      if (!updated) {
        return { provisioned: false, reason: 'Admin already claimed.' };
      }
      await tx.delete(adminProfiles).where(ne(adminProfiles.id, updated.id));
      await ensureInitialSeed(updated.id);
      return { provisioned: true, reason: 'Provisioned single admin record.', loginId: updated.loginId };
    }

    const [created] = await tx
      .insert(adminProfiles)
      .values({
        loginId: bootstrapLoginId,
        email: bootstrapEmail,
        fullName: 'Store Administrator',
        role: 'super_admin',
        passwordHash: nextHash,
        passwordUpdatedAt: now,
        mustChangePassword: true,
        tokenVersion: 1,
        profilePicture: null,
        isActive: true,
      })
      .returning();

    await ensureInitialSeed(created.id);
    return { provisioned: true, reason: 'Created single admin record.', loginId: created.loginId };
  });

  if (result.provisioned) {
    console.info(
      '[ADMIN_AUTH_AUDIT]',
      JSON.stringify({
        event: 'initial_admin_provisioned',
        loginId: result.loginId,
        mustChangePassword: true,
        at: now.toISOString(),
      })
    );
  }
  return result;
}

export async function getAdminSetupStatus() {
  const configuredEmail = getConfiguredAdminEmail();
  const hasEnvPassword = Boolean((process.env.ADMIN_PASSWORD || '').trim());

  if (hasEnvPassword) {
    return {
      setupRequired: false,
      emailLockedToEnv: Boolean(configuredEmail),
      configuredEmail,
    };
  }

  const passwordClaimedRows = await db
    .select({ id: adminProfiles.id })
    .from(adminProfiles)
    .where(isNotNull(adminProfiles.passwordHash))
    .limit(1);

  return {
    setupRequired: passwordClaimedRows.length === 0,
    emailLockedToEnv: Boolean(configuredEmail),
    configuredEmail,
  };
}

export async function claimSingleAdminCredentials(data: {
  fullName?: string;
  loginId?: string;
  email?: string;
  password: string;
}) {
  try {
    if ((process.env.ADMIN_PASSWORD || '').trim()) {
      throw new AppError(
        'Administrator credentials are managed via server environment configuration.',
        403
      );
    }

    const normalizedLoginId = (data.loginId || data.email || '').trim().toLowerCase();
    const normalizedEmail =
      (data.email || '').trim().toLowerCase() || `${normalizedLoginId}@stockpilot.local`;
    const configuredEmail = getConfiguredAdminEmail();
    if (configuredEmail && normalizedEmail !== configuredEmail) {
      throw new AppError(
        `Only the configured administrator account (${configuredEmail}) can be set up.`,
        403
      );
    }

    const nextHash = hashPassword(data.password);
    const now = new Date();
    const requestedName = (data.fullName || '').trim();

    const admin = await db.transaction(async (tx) => {
      const existingClaimed = await tx
        .select({ id: adminProfiles.id })
        .from(adminProfiles)
        .where(isNotNull(adminProfiles.passwordHash))
        .limit(1);

      if (existingClaimed.length > 0) {
        throw new AppError(
          'Administrator credentials are already configured. Please sign in with your administrator credentials.',
          403
        );
      }

      const existingRows = await tx
        .select()
        .from(adminProfiles)
        .orderBy(asc(adminProfiles.createdAt))
        .limit(1);

      if (existingRows.length > 0) {
        const primary = existingRows[0];
        const sameEmail = primary.email.trim().toLowerCase() === normalizedEmail;
        const [updated] = await tx
          .update(adminProfiles)
          .set({
            loginId: normalizedLoginId,
            email: normalizedEmail,
            fullName:
              requestedName && requestedName !== 'Store Administrator'
                ? requestedName
                : sameEmail
                  ? primary.fullName || 'Store Administrator'
                  : requestedName || 'Store Administrator',
            uid: sameEmail ? primary.uid : null,
            role: 'super_admin',
            isActive: true,
            passwordHash: nextHash,
            passwordUpdatedAt: now,
            mustChangePassword: false,
            tokenVersion: (primary.tokenVersion || 1) + 1,
            updatedAt: now,
          })
          .where(and(eq(adminProfiles.id, primary.id), isNull(adminProfiles.passwordHash)))
          .returning();

        if (!updated) {
          throw new AppError(
            'Administrator credentials have already been claimed. Please sign in.',
            403
          );
        }

        await tx.delete(adminProfiles).where(ne(adminProfiles.id, updated.id));
        return updated;
      }

      const [created] = await tx
        .insert(adminProfiles)
        .values({
          loginId: normalizedLoginId,
          email: normalizedEmail,
          fullName: requestedName || 'Store Administrator',
          role: 'super_admin',
          passwordHash: nextHash,
          passwordUpdatedAt: now,
          mustChangePassword: false,
          tokenVersion: 1,
          profilePicture: null,
          isActive: true,
        })
        .returning();

      return created;
    });

    await ensureInitialSeed(admin.id);
    const token = signSessionToken(admin.id, admin.email, admin.tokenVersion);
    return {
      token,
      profile: sanitizeAdminProfile(admin),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('claimSingleAdminCredentials error:', error);
    throw new AppError('Unable to configure administrator credentials right now.', 500, {
      cause: error,
    });
  }
}

export async function loginWithEmailPassword(loginIdentifier: string, password: string) {
  try {
    const normalizedIdentifier = loginIdentifier.trim().toLowerCase();
    const admin = await getAuthorizedSingleAdminRow();

    if (!admin) {
      const configuredEmail = getConfiguredAdminEmail();
      if (
        configuredEmail &&
        normalizedIdentifier === configuredEmail &&
        matchesEnvAdminPassword(password)
      ) {
        const now = new Date();
        const [created] = await db
          .insert(adminProfiles)
          .values({
            loginId: configuredEmail,
            email: configuredEmail,
            fullName: 'Store Administrator',
            role: 'super_admin',
            passwordHash: hashPassword(password),
            passwordUpdatedAt: now,
            mustChangePassword: false,
            tokenVersion: 1,
            profilePicture: null,
            isActive: true,
          })
          .returning();
        await ensureInitialSeed(created.id);
        const token = signSessionToken(created.id, created.email, created.tokenVersion);
        return { token, profile: sanitizeAdminProfile(created) };
      }

      throw new AppError(
        'Access denied: This account is not authorized to access the StockPilot Admin Portal.',
        403
      );
    }

    // Strictly compare against the single authorized administrator's active Login ID
    if (normalizedIdentifier !== admin.loginId.trim().toLowerCase()) {
      throw new AppError(
        'Access denied: This account is not authorized to access the StockPilot Admin Portal.',
        403
      );
    }

    if (!admin.isActive) {
      throw new AppError('This administrator account has been deactivated.', 403);
    }

    if ((process.env.ADMIN_PASSWORD || '').trim()) {
      if (!matchesEnvAdminPassword(password)) {
        throw new AppError('Invalid Admin Login ID or password.', 401);
      }
    } else if (admin.passwordHash) {
      if (!verifyPassword(password, admin.passwordHash)) {
        throw new AppError('Invalid Admin Login ID or password.', 401);
      }
    } else {
      throw new AppError(
        'Password sign-in is not yet configured for this administrator.',
        401
      );
    }

    await ensureInitialSeed(admin.id);
    const token = signSessionToken(admin.id, admin.email, admin.tokenVersion);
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

export async function signupWithEmailPassword(_data: {
  fullName: string;
  email: string;
  password: string;
}) {
  throw new AppError(
    'Administrator registration is disabled. Access is restricted to the single authorized administrator.',
    403
  );
}
