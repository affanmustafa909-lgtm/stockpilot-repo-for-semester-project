import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { AdminProfile } from '../types/index.ts';
import { formatDate } from '../utils/formatters.ts';

interface AdminListItem {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  hasSignedIn: boolean;
  createdAt: string;
}

interface SettingsPayload {
  profile: AdminProfile;
  admins: AdminListItem[];
}

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_RAW_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB upload limit

function compressAndEncodeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const maxDim = 384;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const encoded = canvas.toDataURL(outputMime, 0.88);
        if (encoded.length > 1_900_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        } else {
          resolve(encoded);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function SettingsPage() {
  const { refreshProfile, adminProfile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [admins, setAdmins] = useState<AdminListItem[]>([]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [city, setCity] = useState('Sahiwal');
  const [country, setCountry] = useState('Pakistan');
  const [businessPhone, setBusinessPhone] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [taxRate, setTaxRate] = useState('0.00');
  const [dateFormat, setDateFormat] = useState('DD-MM-YYYY');
  const [lowStockThreshold, setLowStockThreshold] = useState('10');
  const [profilePicture, setProfilePicture] = useState<string | null>(null);
  const [hasPasswordSet, setHasPasswordSet] = useState(false);
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingPicture, setSavingPicture] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'super_admin'>('admin');
  const [inviting, setInviting] = useState(false);

  const [deleteAdminTarget, setDeleteAdminTarget] = useState<AdminListItem | null>(null);
  const [deleteAdminError, setDeleteAdminError] = useState<string | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<SettingsPayload>('/api/settings');
      setFullName(data.profile.fullName);
      setEmail(data.profile.email);
      setBusinessName(data.profile.businessName);
      setBusinessAddress(data.profile.businessAddress);
      setCity(data.profile.city || 'Sahiwal');
      setCountry(data.profile.country || 'Pakistan');
      setBusinessPhone(data.profile.businessPhone);
      setCurrency(data.profile.currency || 'PKR');
      setTaxRate(String(data.profile.taxRate ?? '0.00'));
      setDateFormat(data.profile.dateFormat || 'DD-MM-YYYY');
      setLowStockThreshold(String(data.profile.lowStockThreshold));
      setProfilePicture(data.profile.profilePicture || null);
      setHasPasswordSet(Boolean(data.profile.hasPasswordSet));
      setPasswordUpdatedAt(data.profile.passwordUpdatedAt || null);
      setAdmins(data.admins);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const persistProfile = async (nextPicture: string | null) => {
    const threshold = Number(lowStockThreshold) || 10;
    const parsedTaxRate = Number(taxRate);
    await apiRequest('/api/settings/profile', {
      method: 'PUT',
      body: JSON.stringify({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        businessName: businessName.trim(),
        businessAddress: businessAddress.trim(),
        city: city.trim(),
        country: country.trim(),
        businessPhone: businessPhone.trim(),
        currency,
        taxRate: Number.isFinite(parsedTaxRate) ? parsedTaxRate : 0,
        dateFormat,
        lowStockThreshold: threshold,
        profilePicture: nextPicture,
      }),
    });
    await refreshProfile();
    await loadSettings();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const threshold = Number(lowStockThreshold);
    if (!Number.isInteger(threshold) || threshold < 1) {
      showToast('Default low-stock threshold must be at least 1.', 'error');
      return;
    }
    const parsedTax = Number(taxRate);
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      showToast('Tax rate must be between 0 and 100%.', 'error');
      return;
    }

    setSaving(true);
    try {
      await persistProfile(profilePicture);
      showToast('Profile and business settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePictureSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast('Please select a PNG, JPEG, or WebP image file.', 'error');
      return;
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      showToast('Profile image must be 2 MB or smaller.', 'error');
      return;
    }

    setSavingPicture(true);
    try {
      const encoded = await compressAndEncodeImage(file);
      setProfilePicture(encoded);
      await persistProfile(encoded);
      showToast('Profile picture uploaded and saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload profile picture.', 'error');
    } finally {
      setSavingPicture(false);
    }
  };

  const handleRemovePicture = async () => {
    setSavingPicture(true);
    try {
      setProfilePicture(null);
      await persistProfile(null);
      showToast('Profile picture removed. Showing initials placeholder.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove profile picture.', 'error');
    } finally {
      setSavingPicture(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      showToast(
        'Password must be at least 8 characters and include both letters and numbers.',
        'error'
      );
      return;
    }

    setSavingPassword(true);
    try {
      await apiRequest('/api/settings/password', {
        method: 'PUT',
        body: JSON.stringify({
          currentPassword: hasPasswordSet ? currentPassword : '',
          newPassword,
          confirmPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshProfile();
      await loadSettings();
      showToast('Administrator password updated securely.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleInviteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      await apiRequest('/api/settings/admins', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          fullName: inviteName.trim(),
          role: inviteRole,
        }),
      });
      showToast(`Authorized ${inviteEmail.trim()} as StockPilot administrator.`, 'success');
      setInviteOpen(false);
      setInviteEmail('');
      setInviteName('');
      await loadSettings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to authorize admin.', 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleToggleAdmin = async (admin: AdminListItem) => {
    try {
      await apiRequest(`/api/settings/admins/${admin.id}/toggle`, {
        method: 'PATCH',
      });
      showToast(
        `${admin.fullName} is now ${admin.isActive ? 'deactivated' : 'active'}.`,
        'success'
      );
      await loadSettings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update administrator.', 'error');
    }
  };

  const handleConfirmDeleteAdmin = async () => {
    if (!deleteAdminTarget) return;
    setDeletingAdmin(true);
    setDeleteAdminError(null);
    try {
      await apiRequest(`/api/settings/admins/${deleteAdminTarget.id}`, {
        method: 'DELETE',
      });
      showToast(`Removed administrator "${deleteAdminTarget.fullName}".`, 'success');
      setDeleteAdminTarget(null);
      await loadSettings();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not remove administrator.';
      setDeleteAdminError(msg);
      showToast(msg, 'error');
    } finally {
      setDeletingAdmin(false);
    }
  };

  const initials = (fullName || adminProfile?.fullName || 'Admin')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <TableSkeleton rows={5} cols={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile, Picture & Business Settings */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Profile & Business Settings
            </h2>
            <p className="text-xs text-slate-500">
              Manage your administrator profile, avatar, and store details shown on invoices.
            </p>
          </div>

          {/* Profile Picture Upload / Change / Remove */}
          <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            {profilePicture ? (
              <img
                src={profilePicture}
                alt={fullName || 'Administrator avatar'}
                referrerPolicy="no-referrer"
                className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover bg-white"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-lg font-bold text-white">
                {initials}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Profile Picture</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {profilePicture
                  ? 'Custom image saved to your profile. Supports PNG, JPEG, or WebP (max 2 MB).'
                  : 'Showing your initials placeholder by default. Upload a photo anytime (PNG, JPEG, WebP).'}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePictureSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={savingPicture}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {profilePicture ? (
                    <>
                      <Camera className="h-3.5 w-3.5 text-emerald-600" />
                      {savingPicture ? 'Saving...' : 'Change Picture'}
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5 text-emerald-600" />
                      {savingPicture ? 'Uploading...' : 'Upload Profile Picture'}
                    </>
                  )}
                </button>
                {profilePicture && (
                  <button
                    type="button"
                    disabled={savingPicture}
                    onClick={handleRemovePicture}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Picture
                  </button>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Business Name *</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Business Address *
              </label>
              <input
                type="text"
                required
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="Main Circular Road, Farid Town"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">City *</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Sahiwal"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Country *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Pakistan"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Phone Number *</label>
                <input
                  type="text"
                  required
                  value={businessPhone}
                  onChange={(e) => setBusinessPhone(e.target.value)}
                  placeholder="+92 300 1234567"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Currency *</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="PKR">PKR (Rs.)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="AED">AED (د.إ)</option>
                  <option value="SAR">SAR (﷼)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tax Rate (%) *
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Date Format *</label>
                <select
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Default Min Stock *
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Profile & Settings'}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-6">
          {/* Password Management Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Password Management</h2>
                <p className="text-xs text-slate-500">
                  {hasPasswordSet
                    ? `Security password configured${passwordUpdatedAt ? ` (updated ${formatDate(passwordUpdatedAt, dateFormat)})` : ''}.`
                    : 'Set a dedicated security password stored with salted scrypt hashing.'}
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <KeyRound className="h-4 w-4" />
              </div>
            </div>

            <form onSubmit={handleUpdatePassword} className="mt-5 space-y-4">
              {hasPasswordSet && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Current Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    New Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, letters & numbers"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Confirm New Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <p className="text-[11px] text-slate-500">
                  Minimum 8 characters including letters and numbers.
                </p>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingPassword
                    ? 'Updating...'
                    : hasPasswordSet
                      ? 'Update Password'
                      : 'Set Password'}
                </button>
              </div>
            </form>
          </div>

          {/* Authorized Administrators Access Control */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Authorized Administrators
                </h2>
                <p className="text-xs text-slate-500">
                  Manage active accounts and roles. Only listed active administrators can access StockPilot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Authorize Admin
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {admins.map((adm) => {
                const isSelf = adm.id === adminProfile?.id;
                return (
                  <div key={adm.id} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {adm.fullName}
                        </p>
                        <span className="text-[11px] font-medium text-slate-500 capitalize">
                          · {adm.role.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-500">{adm.email}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Added {formatDate(adm.createdAt, dateFormat)} ·{' '}
                        {adm.hasSignedIn ? 'Verified Google account' : 'Pending first sign-in'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {adm.isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Revoked
                        </span>
                      )}

                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleAdmin(adm)}
                            title={adm.isActive ? 'Revoke access' : 'Restore access'}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            {adm.isActive ? (
                              <UserX className="h-3.5 w-3.5 text-amber-600" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteAdminError(null);
                              setDeleteAdminTarget(adm);
                            }}
                            title="Remove administrator"
                            aria-label={`Remove ${adm.fullName}`}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                Authentication tokens and signed sessions are verified server-side on every API
                call against this PostgreSQL administrator directory.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Authorize Admin Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Authorize New Administrator"
        subtitle="Pre-approve a Google Workspace or Gmail account to sign into StockPilot."
        maxWidth="md"
      >
        <form onSubmit={handleInviteAdmin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Full Name *</label>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="e.g. Usman Tariq"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Google Email *</label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="usman@stockpilot.pk"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Role</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={inviting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {inviting ? 'Authorizing...' : 'Authorize Admin'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteAdminTarget)}
        onClose={() => {
          setDeleteAdminTarget(null);
          setDeleteAdminError(null);
        }}
        onConfirm={handleConfirmDeleteAdmin}
        loading={deletingAdmin}
        error={deleteAdminError}
        title="Remove Administrator"
        description={`Are you sure you want to remove "${deleteAdminTarget?.fullName}" (${deleteAdminTarget?.email}) from authorized administrators?`}
        confirmLabel="Remove Admin"
      />
    </div>
  );
}
