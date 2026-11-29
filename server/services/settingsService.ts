import { asc, count, eq, ilike } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { adminProfiles } from '../../src/db/schema.ts';
import { sanitizeAdminProfile } from '../middleware/auth.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';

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

    const admins = await db
      .select({
        id: adminProfiles.id,
        email: adminProfiles.email,
        fullName: adminProfiles.fullName,
        role: adminProfiles.role,
        isActive: adminProfiles.isActive,
        createdAt: adminProfiles.createdAt,
        hasSignedIn: adminProfiles.uid,
      })
      .from(adminProfiles)
      .orderBy(asc(adminProfiles.createdAt));

    return {
      profile: sanitizeAdminProfile(profileRows[0]),
      admins: admins.map((a) => ({
        id: a.id,
        email: a.email,
        fullName: a.fullName,
        role: a.role,
        isActive: a.isActive,
        createdAt: a.createdAt,
        hasSignedIn: Boolean(a.hasSignedIn),
      })),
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
    const duplicateEmail = await db
      .select({ id: adminProfiles.id })
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, normalizedEmail))
      .limit(1);

    if (duplicateEmail.length > 0 && duplicateEmail[0].id !== adminId) {
      throw new AppError('Another administrator already uses this email address.', 409);
    }

    const updateValues: Partial<typeof adminProfiles.$inferInsert> = {
      fullName: data.fullName,
      email: normalizedEmail,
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
    }

    const nextHash = hashPassword(data.newPassword);
    const [updated] = await db
      .update(adminProfiles)
      .set({
        passwordHash: nextHash,
        passwordUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminProfiles.id, adminId))
      .returning();

    return sanitizeAdminProfile(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateAdminPassword error:', error);
    throw new AppError('Failed to update password.', 500, { cause: error });
  }
}

export async function addAuthorizedAdmin(data: {
  email: string;
  fullName: string;
  role: 'admin' | 'super_admin';
}) {
  try {
    const existing = await db
      .select({ id: adminProfiles.id })
      .from(adminProfiles)
      .where(ilike(adminProfiles.email, data.email))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('This email is already in the authorized administrators list.', 409);
    }

    const [created] = await db
      .insert(adminProfiles)
      .values({
        email: data.email.toLowerCase(),
        fullName: data.fullName,
        role: data.role,
        profilePicture: null,
      })
      .returning();

    return sanitizeAdminProfile(created);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('addAuthorizedAdmin error:', error);
    throw new AppError('Failed to authorize administrator.', 500, { cause: error });
  }
}

export async function toggleAdminStatus(targetAdminId: string, currentAdminId: string) {
  try {
    if (targetAdminId === currentAdminId) {
      throw new AppError('You cannot deactivate your own active administrator account.', 400);
    }

    const found = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, targetAdminId))
      .limit(1);
    if (found.length === 0) {
      throw new AppError('Administrator not found.', 404);
    }

    const [updated] = await db
      .update(adminProfiles)
      .set({
        isActive: !found[0].isActive,
        updatedAt: new Date(),
      })
      .where(eq(adminProfiles.id, targetAdminId))
      .returning();

    return sanitizeAdminProfile(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('toggleAdminStatus error:', error);
    throw new AppError('Failed to update administrator status.', 500, { cause: error });
  }
}

export async function deleteAuthorizedAdmin(targetAdminId: string, currentAdminId: string) {
  try {
    if (targetAdminId === currentAdminId) {
      throw new AppError('You cannot delete your own active administrator account.', 400);
    }

    const [{ total }] = await db.select({ total: count() }).from(adminProfiles);
    if (Number(total) <= 1) {
      throw new AppError('Cannot delete the only remaining administrator account.', 409);
    }

    const found = await db
      .select()
      .from(adminProfiles)
      .where(eq(adminProfiles.id, targetAdminId))
      .limit(1);
    if (found.length === 0) {
      throw new AppError('Administrator not found.', 404);
    }

    await db.delete(adminProfiles).where(eq(adminProfiles.id, targetAdminId));
    return { deleted: true, id: targetAdminId };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteAuthorizedAdmin error:', error);
    throw new AppError('Failed to remove administrator.', 500, { cause: error });
  }
}
