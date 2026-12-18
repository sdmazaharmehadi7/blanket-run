import { useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MapPin, Phone, Save, User } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { FormField } from '../components/auth/FormField'
import { DashboardShell } from '../components/dashboard/DashboardShell'

export function ProfilePage() {
  const { profile, saveProfile } = useAuth()
  const [formData, setFormData] = useState(() => ({
    fullName: profile?.fullName || '',
    phone: profile?.phone || '',
    city: profile?.city || '',
    address: profile?.address || '',
    profileInfo: profile?.profileInfo || '',
  }))
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    if (feedback) setFeedback(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.fullName.trim()) {
      setFeedback({ type: 'error', text: 'Full name cannot be empty.' })
      return
    }
    setIsSaving(true)
    setFeedback(null)
    try {
      await saveProfile({
        fullName: formData.fullName.trim(),
        phone: formData.phone.trim(),
        city: formData.city.trim(),
        address: formData.address.trim(),
        profileInfo: formData.profileInfo.trim(),
      })
      setFeedback({
        type: 'success',
        text: 'Profile updated in DynamoDB successfully.',
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Failed to update profile.',
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <DashboardShell
      title="Account Profile"
      subtitle="Manage your contact details. Role and verification status are managed by the backend."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          data-snow
          className="wh-glass-strong rounded-2xl p-6 lg:col-span-8"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
                  feedback.type === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {feedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="profile-fullname"
                name="fullName"
                label="Full name / Organization"
                value={formData.fullName}
                onChange={handleChange}
                icon={User}
              />
              <FormField
                id="profile-phone"
                name="phone"
                type="tel"
                label="Phone number"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+61 400 000 000"
                icon={Phone}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="profile-city"
                name="city"
                label="City"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g., Sydney"
                icon={MapPin}
              />
              <FormField
                id="profile-address"
                name="address"
                label="Address"
                value={formData.address}
                onChange={handleChange}
                placeholder="Pickup or shelter address"
                icon={MapPin}
              />
            </div>

            <div>
              <label
                htmlFor="profile-info"
                className="font-winter-mono mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
              >
                Profile information
              </label>
              <textarea
                id="profile-info"
                name="profileInfo"
                rows={3}
                value={formData.profileInfo}
                onChange={handleChange}
                placeholder="Additional details (availability notes, shelter capacity, pickup notes)"
                className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3.5 py-2.5 text-sm text-[var(--wh-ink-primary)] placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save profile'}</span>
            </button>
          </form>
        </div>

        <aside
          data-snow
          className="wh-glass-card rounded-2xl p-6 lg:col-span-4"
        >
          <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
            Trusted Identity
          </h2>
          <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
            These fields are enforced by Cognito and DynamoDB and cannot be
            modified from the browser.
          </p>
          <dl className="mt-4 space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/65 p-3">
              <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                Cognito Sub (userId)
              </dt>
              <dd className="font-winter-mono mt-1 break-all font-medium text-[var(--wh-ink-primary)]">
                {profile?.userId}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/65 p-3">
              <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                Assigned Role
              </dt>
              <dd className="font-winter-mono mt-1 font-semibold text-[#1d4ed8]">
                {profile?.role}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/65 p-3">
              <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                Account Status
              </dt>
              <dd className="font-winter-mono mt-1 font-semibold text-emerald-700">
                {profile?.status}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </DashboardShell>
  )
}
