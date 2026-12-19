import { useState } from 'react'
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, Package, X } from 'lucide-react'
import { createDonation, updateDonation, uploadDonationPhoto } from '../../api/donationsApi'
import {
  DONATION_AVAILABILITIES,
  DONATION_CATEGORIES,
  DONATION_CONDITIONS,
  DONATION_UNITS,
  MAX_DONATION_PHOTOS,
  validateDonationForm,
  validatePhotoFile,
} from '../../utils/donationValidation'
import { FormField } from '../auth/FormField'

const CATEGORIES = DONATION_CATEGORIES
const UNITS = DONATION_UNITS
const CONDITIONS = DONATION_CONDITIONS
const AVAILABILITIES = DONATION_AVAILABILITIES

export function DonationForm({ initialDonation = null, profile = null, onSuccess, onCancel }) {
  const isEditing = Boolean(initialDonation)
  const [clientRequestId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  )

  const [form, setForm] = useState(() => ({
    category: initialDonation?.category || 'Blankets',
    title: initialDonation?.title || '',
    description: initialDonation?.description || '',
    quantity: initialDonation?.quantity ? String(initialDonation.quantity) : '1',
    unit: initialDonation?.unit || 'pieces',
    condition: initialDonation?.condition || 'Gently Used',
    pickupAddress: initialDonation?.pickupAddress || profile?.address || '',
    city: initialDonation?.city || profile?.city || '',
    pickupAvailability: initialDonation?.pickupAvailability || 'Flexible',
  }))

  const [photoKeys, setPhotoKeys] = useState(
    () => initialDonation?.photoKeys || [],
  )
  const [isUploading, setIsUploading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (feedback) setFeedback(null)
  }

  const handlePhotoChange = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    if (photoKeys.length + files.length > MAX_DONATION_PHOTOS) {
      setFeedback({
        type: 'error',
        text: `You can attach up to ${MAX_DONATION_PHOTOS} photos.`,
      })
      return
    }
    for (const file of files) {
      const check = validatePhotoFile(file)
      if (!check.ok) {
        setFeedback({ type: 'error', text: check.message })
        return
      }
    }

    setIsUploading(true)
    setFeedback(null)
    try {
      for (const file of files) {
        const key = await uploadDonationPhoto(file)
        setPhotoKeys((prev) => (prev.includes(key) ? prev : [...prev, key]))
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to upload photo.',
      })
    } finally {
      setIsUploading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isSubmitting || isUploading) return

    const check = validateDonationForm(form)
    if (!check.ok) {
      setFeedback({ type: 'error', text: check.message })
      return
    }

    setIsSubmitting(true)
    setFeedback(null)
    try {
      const payload = {
        ...check.payload,
        photoKeys,
      }
      const saved = isEditing
        ? await updateDonation(initialDonation.donationId, payload)
        : await createDonation({ ...payload, clientRequestId })

      setFeedback({
        type: 'success',
        text: isEditing
          ? 'Donation updated successfully.'
          : 'Donation listed successfully!',
      })
      if (onSuccess) onSuccess(saved)
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to save donation.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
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
          id="don-category"
          name="category"
          label="Item category"
          value={form.category}
          onChange={handleChange}
          options={CATEGORIES}
        />
        <FormField
          id="don-condition"
          name="condition"
          label="Condition"
          value={form.condition}
          onChange={handleChange}
          options={CONDITIONS}
        />
      </div>

      <FormField
        id="don-title"
        name="title"
        label="Item title"
        value={form.title}
        onChange={handleChange}
        placeholder="e.g., 10 Heavy Wool Blankets"
        icon={Package}
      />

      <div>
        <label
          htmlFor="don-desc"
          className="font-winter-mono mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
        >
          Description
        </label>
        <textarea
          id="don-desc"
          name="description"
          rows={3}
          value={form.description}
          onChange={handleChange}
          placeholder="Sizes, warmth level, packaging or pickup notes"
          className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3.5 py-2.5 text-sm text-[var(--wh-ink-primary)] placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <FormField
          id="don-qty"
          name="quantity"
          type="number"
          label="Quantity"
          value={form.quantity}
          onChange={handleChange}
        />
        <FormField
          id="don-unit"
          name="unit"
          label="Unit"
          value={form.unit}
          onChange={handleChange}
          options={UNITS}
        />
        <FormField
          id="don-avail"
          name="pickupAvailability"
          label="Pickup availability"
          value={form.pickupAvailability}
          onChange={handleChange}
          options={AVAILABILITIES}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          id="don-city"
          name="city"
          label="City"
          value={form.city}
          onChange={handleChange}
          placeholder="e.g., Sydney"
        />
        <FormField
          id="don-address"
          name="pickupAddress"
          label="Pickup address"
          value={form.pickupAddress}
          onChange={handleChange}
          placeholder="Street address or landmark"
        />
      </div>

      {/* Optional Private S3 Photo Upload */}
      <div>
        <label className="font-winter-mono mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase">
          Donation photos (optional, up to 4)
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-3.5 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white">
            {isUploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1d4ed8]" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-[#1d4ed8]" />
            )}
            <span>{isUploading ? 'Uploading...' : 'Add photo'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={isUploading || photoKeys.length >= 4}
              onChange={handlePhotoChange}
              className="hidden"
            />
          </label>
          {photoKeys.map((key) => (
            <span
              key={key}
              className="font-winter-mono inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-blue-50/70 px-2.5 py-1 text-[10px] text-[#1e3a8a]"
            >
              {key.split('/').pop()}
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() =>
                  setPhotoKeys((prev) => prev.filter((k) => k !== key))
                }
                className="text-slate-500 hover:text-rose-600"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={isSubmitting || isUploading}
          className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>
            {isSubmitting
              ? 'Saving...'
              : isEditing
                ? 'Save changes'
                : 'Publish donation'}
          </span>
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2.5 text-sm font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
