import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  MapPin,
  Phone,
  Save,
  User,
} from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { FormField } from '../components/auth/FormField'
import { DashboardShell } from '../components/dashboard/DashboardShell'

function ProfileForm({ profile, onSave, onRefresh }) {
  const isNgo = profile?.role === 'NGO'
  const isVolunteer = profile?.role === 'VOLUNTEER'
  const [formData, setFormData] = useState(() => ({
    fullName: profile?.fullName || '',
    phone: profile?.phone || '',
    city: profile?.city || '',
    address: profile?.address || '',
    contactPerson: profile?.contactPerson || '',
    orgRegId: profile?.orgRegId || '',
    serviceRadiusKm: profile?.serviceRadiusKm ? String(profile.serviceRadiusKm) : '',
    pickupCapability: profile?.pickupCapability || 'FULL_PICKUP',
    latitude: profile?.latitude ? String(profile.latitude) : '',
    longitude: profile?.longitude ? String(profile.longitude) : '',
    transportAvailability: profile?.transportAvailability || '',
    transportType: profile?.transportType || '',
    carryingCapacity: profile?.carryingCapacity || '',
    volunteerAvailabilityStatus: profile?.volunteerAvailabilityStatus || 'AVAILABLE',
    availability: profile?.availability || '',
    skills: profile?.skills || '',
    profileInfo: profile?.profileInfo || '',
  }))
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const hasMissingContact =
    !profile?.phone || !profile?.city || !profile?.address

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

    // Only send non-empty fields so existing valid profile data is never overwritten with blanks
    const updates = {
      fullName: formData.fullName.trim(),
    }
    ;[
      'phone',
      'city',
      'address',
      'contactPerson',
      'orgRegId',
      'serviceRadiusKm',
      'pickupCapability',
      'latitude',
      'longitude',
      'transportAvailability',
      'transportType',
      'carryingCapacity',
      'volunteerAvailabilityStatus',
      'availability',
      'skills',
      'profileInfo',
    ].forEach((field) => {
      const trimmed = String(formData[field] || '').trim()
      if (trimmed) {
        updates[field] = trimmed
      }
    })

    setIsSaving(true)
    setFeedback(null)
    try {
      await onSave(updates)
      await onRefresh()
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
    <form onSubmit={handleSubmit} className="space-y-4">
      {hasMissingContact && !feedback && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-900"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Some contact details are not set yet. Complete your phone number,
            city, and address below and click Save profile.
          </span>
        </div>
      )}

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
          placeholder="Enter phone number"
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
          placeholder="Enter city"
          icon={MapPin}
        />
        <FormField
          id="profile-address"
          name="address"
          label="Address"
          value={formData.address}
          onChange={handleChange}
          placeholder="Enter pickup or shelter address"
          icon={MapPin}
        />
      </div>

      {isNgo && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="profile-contact-person"
              name="contactPerson"
              label="Contact person"
              value={formData.contactPerson}
              onChange={handleChange}
              placeholder="Primary NGO contact name"
              icon={User}
            />
            <FormField
              id="profile-org-reg-id"
              name="orgRegId"
              label="Organization registration ID"
              value={formData.orgRegId}
              onChange={handleChange}
              placeholder="Optional registration ID"
              optional
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="profile-service-radius"
              name="serviceRadiusKm"
              type="number"
              label="Service radius (km)"
              value={formData.serviceRadiusKm}
              onChange={handleChange}
              placeholder="e.g. 25"
              optional
            />
            <div>
              <label
                htmlFor="profile-pickup-cap"
                className="font-winter-mono mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
              >
                Pickup capability
              </label>
              <select
                id="profile-pickup-cap"
                name="pickupCapability"
                value={formData.pickupCapability}
                onChange={handleChange}
                className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3.5 py-2.5 text-sm text-[var(--wh-ink-primary)] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="FULL_PICKUP">Full Pickup (Volunteers &amp; Vehicle)</option>
                <option value="LOCAL_ONLY">Local Pickup Only</option>
                <option value="FLEXIBLE">Flexible Pickup / Drop-off</option>
                <option value="DROP_OFF_ONLY">Drop-off Only (No Pickup)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="profile-latitude"
              name="latitude"
              label="Shelter latitude (optional)"
              value={formData.latitude}
              onChange={handleChange}
              placeholder="e.g. -33.8688"
              optional
            />
            <FormField
              id="profile-longitude"
              name="longitude"
              label="Shelter longitude (optional)"
              value={formData.longitude}
              onChange={handleChange}
              placeholder="e.g. 151.2093"
              optional
            />
          </div>
        </div>
      )}

      {isVolunteer && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="profile-vol-status"
                className="font-winter-mono mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
              >
                Dispatch Availability
              </label>
              <select
                id="profile-vol-status"
                name="volunteerAvailabilityStatus"
                value={formData.volunteerAvailabilityStatus}
                onChange={handleChange}
                className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3.5 py-2.5 text-sm text-[var(--wh-ink-primary)] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="AVAILABLE">Available for Pickups</option>
                <option value="BUSY">Busy (Limited)</option>
                <option value="UNAVAILABLE">Unavailable / Paused</option>
              </select>
            </div>
            <FormField
              id="profile-transport-type"
              name="transportType"
              label="Transport Type"
              value={formData.transportType}
              onChange={handleChange}
              placeholder="e.g. Car, Van, Bike, Foot"
              optional
            />
            <FormField
              id="profile-capacity"
              name="carryingCapacity"
              label="Carrying Capacity"
              value={formData.carryingCapacity}
              onChange={handleChange}
              placeholder="e.g. 25 kg / 15 blankets"
              optional
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              id="profile-transport"
              name="transportAvailability"
              label="Transport Notes"
              value={formData.transportAvailability}
              onChange={handleChange}
              placeholder="e.g. SUV trunk available"
              optional
            />
            <FormField
              id="profile-availability"
              name="availability"
              label="Preferred Schedule"
              value={formData.availability}
              onChange={handleChange}
              placeholder="e.g. Weekends, Evenings"
              optional
            />
            <FormField
              id="profile-skills"
              name="skills"
              label="Skills"
              value={formData.skills}
              onChange={handleChange}
              placeholder="e.g. Heavy lifting, Sorting"
              optional
            />
          </div>
        </div>
      )}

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
  )
}

export function ProfilePage() {
  const { profile, saveProfile, refreshProfile } = useAuth()

  return (
    <DashboardShell
      title="Account Profile"
      subtitle="Manage your contact details. Role and verification status are managed by the backend."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          data-snow
          className="wh-glass-strong rounded-2xl p-4 sm:p-6 lg:col-span-8"
        >
          <ProfileForm
            key={profile?.updatedAt || profile?.userId || 'init'}
            profile={profile}
            onSave={saveProfile}
            onRefresh={refreshProfile}
          />
        </div>

        <aside
          data-snow
          className="wh-glass-card rounded-2xl p-4 sm:p-6 lg:col-span-4"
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
