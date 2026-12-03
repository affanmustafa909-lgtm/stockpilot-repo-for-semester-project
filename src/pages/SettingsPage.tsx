import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { AdminProfile } from '../types/index.ts';
import { formatDate } from '../utils/formatters.ts';

interface AdminListItem {
  id: string;
  loginId?: string;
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
  const { refreshProfile, adminProfile, updateAdminSession } = useAuth();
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

  const [loginIdInput, setLoginIdInput] = useState('');
  const [initialLoginId, setInitialLoginId] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingCredentials, setSavingCredentials] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<SettingsPayload>('/api/settings');
      setFullName(data.profile.fullName);
      setEmail(data.profile.email);
      setLoginIdInput(data.profile.loginId || '');
      setInitialLoginId(data.profile.loginId || '');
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

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedLoginId = loginIdInput.trim().toLowerCase();
    if (normalizedLoginId.length < 3 || !/^[a-z0-9._@-]+$/.test(normalizedLoginId)) {
      showToast(
        'Admin Login ID must be at least 3 characters (letters, numbers, dots, underscores, @, or hyphens).',
        'error'
      );
      return;
    }

    const loginIdChanged = normalizedLoginId !== initialLoginId.trim().toLowerCase();
    const passwordChanged = Boolean(newPassword || confirmPassword);

    if (!loginIdChanged && !passwordChanged) {
      showToast('Enter a new Admin Login ID or a new password to save changes.', 'error');
      return;
    }

    if (passwordChanged) {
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
      if (hasPasswordSet && newPassword === currentPassword) {
        showToast('New password must be different from your current password.', 'error');
        return;
      }
    }

    setSavingCredentials(true);
    try {
      if (!hasPasswordSet) {
        const res = await apiRequest<{ token: string; profile: AdminProfile }>(
          '/api/settings/password',
          {
            method: 'PUT',
            body: JSON.stringify({
              currentPassword: '',
              newPassword,
              confirmPassword,
            }),
          }
        );
        updateAdminSession(res.token, res.profile);
      } else {
        const res = await apiRequest<{ token: string; profile: AdminProfile }>(
          '/api/settings/admin-credentials',
          {
            method: 'PUT',
            body: JSON.stringify({
              currentPassword,
              loginId: normalizedLoginId,
              newPassword,
              confirmPassword,
            }),
          }
        );
        updateAdminSession(res.token, res.profile);
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadSettings();
      showToast(
        'Administrator credentials updated. Previous sessions have been invalidated.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update credentials.', 'error');
    } finally {
      setSavingCredentials(false);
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
                  Authorized Email Address (Locked)
                </label>
                <div className="relative mt-1.5">
                  <input
                    type="email"
                    readOnly
                    value={email}
                    className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 pr-8 text-sm text-slate-600 focus:outline-none"
                  />
                  <Lock className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                </div>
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
          {/* Admin Account (Login ID & Password) */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Admin Account</h2>
                <p className="text-xs text-slate-500">
                  {hasPasswordSet
                    ? `Update your Admin Login ID or password${passwordUpdatedAt ? ` (password updated ${formatDate(passwordUpdatedAt, dateFormat)})` : ''}. Saving rotates your active session and invalidates older tokens.`
                    : 'Set a dedicated security password stored with salted scrypt hashing.'}
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <KeyRound className="h-4 w-4" />
              </div>
            </div>

            <form onSubmit={handleUpdateCredentials} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="settings-admin-login-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Admin Login ID *
                </label>
                <input
                  id="settings-admin-login-id"
                  type="text"
                  required
                  minLength={3}
                  maxLength={64}
                  autoComplete="username"
                  value={loginIdInput}
                  onChange={(e) => setLoginIdInput(e.target.value)}
                  placeholder="Enter admin login ID"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Used on the Admin Access sign-in screen. Old Login ID stops working immediately after saving.
                </p>
              </div>

              {hasPasswordSet && (
                <div>
                  <label
                    htmlFor="settings-current-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Current Password *
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="settings-current-password"
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Required to confirm credential changes"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settings-new-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {hasPasswordSet ? 'New Password (optional)' : 'New Password *'}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="settings-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required={!hasPasswordSet}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={
                        hasPasswordSet
                          ? 'Leave blank to keep password'
                          : 'Min 8 chars, letters & numbers'
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="settings-confirm-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="settings-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required={!hasPasswordSet || Boolean(newPassword)}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-500">
                  Minimum 8 characters including letters and numbers.
                </p>
                <button
                  type="submit"
                  disabled={savingCredentials}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingCredentials
                    ? 'Updating...'
                    : hasPasswordSet
                      ? 'Save Admin Credentials'
                      : 'Set Password'}
                </button>
              </div>
            </form>
          </div>

          {/* Single Administrator Access Control */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Authorized Administrator
                </h2>
                <p className="text-xs text-slate-500">
                  Single-administrator security policy is active. Only this authorized account can
                  enter the Admin Portal.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <Lock className="h-3.5 w-3.5" />
                Single Admin Locked
              </span>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {admins.map((adm) => (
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
                    <p className="truncate text-xs text-slate-600">
                      Login ID: <span className="font-mono font-semibold text-slate-800">{adm.loginId || loginIdInput}</span>
                    </p>
                    <p className="truncate text-xs text-slate-500">{adm.email}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Configured {formatDate(adm.createdAt, dateFormat)} ·{' '}
                      {adm.hasSignedIn ? 'Verified Google account' : 'Single-admin password auth'}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 shrink-0">
                    <CheckCircle2 className="h-3 w-3" />
                    Authorized
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                Public administrator registration, new admin invitations, and customer access to
                admin routes are permanently blocked on the server.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
