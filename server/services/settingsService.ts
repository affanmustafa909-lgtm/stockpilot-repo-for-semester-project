import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { adminProfiles } from '../../src/db/schema.ts';
import { sanitizeAdminProfile } from '../middleware/auth.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { signSessionToken } from '../utils/session.ts';

export async function getSettingsData(currentAdminId: string) {
  try {
    const profileRows = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, currentAdminId))
      .limit(1);

    if (profileRows.length === 0) {
      throw new AppError('Administrator profile not found.', 404);
    }

    const profile = sanitizeAdminProfile(profileRows[0]);
    return {
      profile,
      admins: [
        {
          id: profile.id,
          loginId: profile.loginId,
          email: profile.email,
          fullName: profile.fullName,
          role: profile.role,
          isActive: profile.isActive,
          createdAt: profile.createdAt,
          hasSignedIn: Boolean(profile.uid),
        },
      ],
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getSettingsData error:', error);
    throw new AppError('Failed to load settings.', 500, { cause: error });
  }
}

export async function updateSettingsProfile(
  adminId: string,
  data: {
    fullName: string;
    email: string;
    businessName: string;
    businessAddress: string;
    city: string;
    country: string;
    businessPhone: string;
    currency: string;
    taxRate: number;
    dateFormat: string;
    lowStockThreshold: number;
    profilePicture?: string | null;
  }
) {
  try {
    const existing = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, adminId))
      .limit(1);
    if (existing.length === 0) {
      throw new AppError('Administrator profile not found.', 404);
    }

    const normalizedEmail = data.email.trim().toLowerCase();
    const currentEmail = existing[0].email.trim().toLowerCase();
    if (normalizedEmail !== currentEmail) {
      throw new AppError(
        'Administrator email is locked by the single-administrator security policy.',
        403
      );
    }

    const updateValues: Partial<typeof adminProfiles.$inferInsert> = {
      fullName: data.fullName,
      email: currentEmail,
      businessName: data.businessName,
      businessAddress: data.businessAddress,
      city: data.city,
      country: data.country,
      businessPhone: data.businessPhone,
      currency: data.currency,
      taxRate: Number(data.taxRate).toFixed(2),
      dateFormat: data.dateFormat,
      lowStockThreshold: data.lowStockThreshold,
      updatedAt: new Date(),
    };

    if (data.profilePicture !== undefined) {
      updateValues.profilePicture =
        data.profilePicture === '' || data.profilePicture === null ? null : data.profilePicture;
    }

    const [updated] = await db
      .update(adminProfiles)
      .set(updateValues)
      .where(eq(adminProfiles.id, adminId))
      .returning();

    return sanitizeAdminProfile(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateSettingsProfile error:', error);
    throw new AppError('Failed to update settings.', 500, { cause: error });
  }
}

export async function updateAdminCredentials(
  adminId: string,
  data: {
    currentPassword: string;
    loginId: string;
    newPassword?: string;
    confirmPassword?: string;
  },
  authContext?: { recentAuthAtSeconds?: number }
) {
  try {
    const rows = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, adminId))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError('Administrator profile not found.', 404);
    }

    const admin = rows[0];
    if (!admin.passwordHash) {
      throw new AppError('Administrator password hash is not initialized.', 400);
    }

    // Current password serves as mandatory server-side reauthentication before sensitive changes
    if (!verifyPassword(data.currentPassword, admin.passwordHash)) {
      throw new AppError('Current password is incorrect.', 401);
    }

    // Require reasonably recent session authentication (max 24 hours) in addition to currentPassword
    if (
      authContext?.recentAuthAtSeconds &&
      Math.floor(Date.now() / 1000) - authContext.recentAuthAtSeconds > 24 * 60 * 60
    ) {
      throw new AppError('Your session is too old. Please sign in again before changing credentials.', 401);
    }

    const nextLoginId = data.loginId.trim().toLowerCase();
    const currentLoginId = admin.loginId.trim().toLowerCase();
    const loginIdChanged = nextLoginId !== currentLoginId;
    const passwordChanged = Boolean(data.newPassword && data.newPassword.length > 0);

    if (admin.mustChangePassword && !passwordChanged) {
      throw new AppError('Please choose a new password to replace the temporary password.', 400);
    }

    if (!loginIdChanged && !passwordChanged) {
      throw new AppError('Please enter a new Admin Login ID or a new password.', 400);
    }

    const now = new Date();
    const nextTokenVersion = (admin.tokenVersion || 1) + 1;

    const updateSet: Partial<typeof adminProfiles.$inferInsert> = {
      loginId: nextLoginId,
      tokenVersion: nextTokenVersion,
      updatedAt: now,
    };

    if (passwordChanged && data.newPassword) {
      updateSet.passwordHash = hashPassword(data.newPassword);
      updateSet.passwordUpdatedAt = now;
      updateSet.mustChangePassword = false;
    }

    const [updated] = await db
      .update(adminProfiles)
      .set(updateSet)
      .where(eq(adminProfiles.id, admin.id))
      .returning();

    console.info(
      '[ADMIN_AUTH_AUDIT]',
      JSON.stringify({
        event: 'admin_credentials_updated',
        adminId: updated.id,
        loginIdChanged,
        passwordChanged,
        tokenVersion: updated.tokenVersion,
        at: now.toISOString(),
      })
    );

    const token = signSessionToken(updated.id, updated.email, updated.tokenVersion);
    return {
      token,
      profile: sanitizeAdminProfile(updated),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateAdminCredentials error:', error);
    throw new AppError('Failed to update administrator credentials.', 500, { cause: error });
  }
}

export async function updateAdminPassword(
  adminId: string,
  data: { currentPassword: string; newPassword: string }
) {
  try {
    const rows = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, adminId))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError('Administrator profile not found.', 404);
    }

    const admin = rows[0];
    if (admin.passwordHash) {
      if (!data.currentPassword) {
        throw new AppError('Please enter your current password to set a new one.', 400);
      }
      if (!verifyPassword(data.currentPassword, admin.passwordHash)) {
        throw new AppError('Current password is incorrect.', 401);
      }
      if (data.newPassword === data.currentPassword) {
        throw new AppError('New password must be different from your current password.', 400);
      }
    }

    const now = new Date();
    const nextHash = hashPassword(data.newPassword);
    const nextTokenVersion = (admin.tokenVersion || 1) + 1;

    const [updated] = await db
      .update(adminProfiles)
      .set({
        passwordHash: nextHash,
        passwordUpdatedAt: now,
        mustChangePassword: false,
        tokenVersion: nextTokenVersion,
        updatedAt: now,
      })
      .where(eq(adminProfiles.id, adminId))
      .returning();

    console.info(
      '[ADMIN_AUTH_AUDIT]',
      JSON.stringify({
        event: 'admin_password_updated',
        adminId: updated.id,
        tokenVersion: updated.tokenVersion,
        at: now.toISOString(),
      })
    );

    const token = signSessionToken(updated.id, updated.email, updated.tokenVersion);
    return {
      token,
      profile: sanitizeAdminProfile(updated),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateAdminPassword error:', error);
    throw new AppError('Failed to update password.', 500, { cause: error });
  }
}

export async function addAuthorizedAdmin(_data: {
  email: string;
  fullName: string;
  role: 'admin' | 'super_admin';
}) {
  throw new AppError(
    'Single-administrator policy is active. Additional administrator accounts cannot be created.',
    403
  );
}

export async function toggleAdminStatus(_targetAdminId: string, _currentAdminId: string) {
  throw new AppError(
    'Single-administrator policy is active. Administrator access status cannot be modified here.',
    403
  );
}

export async function deleteAuthorizedAdmin(_targetAdminId: string, _currentAdminId: string) {
  throw new AppError(
    'Single-administrator policy is active. The authorized administrator account cannot be removed.',
    403
  );
}
