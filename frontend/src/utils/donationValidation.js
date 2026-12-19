export const DONATION_CATEGORIES = [
  'Blankets',
  'Jackets',
  'Sweaters',
  'Winter Clothes',
  'Other',
]

export const DONATION_UNITS = ['pieces', 'sets', 'boxes', 'bags']

export const DONATION_CONDITIONS = ['New', 'Gently Used', 'Used - Good']

export const DONATION_AVAILABILITIES = [
  'Weekdays',
  'Weekends',
  'Evenings',
  'Flexible',
]

export const MAX_DONATION_PHOTO_BYTES = 5 * 1024 * 1024
export const MAX_DONATION_PHOTOS = 4

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])

const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export function resolveImageContentType(file) {
  const rawType = String(file?.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  const normalized = rawType === 'image/jpg' ? 'image/jpeg' : rawType
  if (ALLOWED_IMAGE_TYPES.has(normalized)) {
    return normalized
  }
  if (!normalized && typeof file?.name === 'string') {
    const ext = file.name.split('.').pop()?.trim().toLowerCase() || ''
    return EXT_TO_MIME[ext] || ''
  }
  return ''
}

export function validatePhotoFile(file) {
  const contentType = resolveImageContentType(file)
  if (!contentType) {
    return {
      ok: false,
      contentType: '',
      message: 'Only JPEG, PNG, and WebP images are supported.',
    }
  }
  const size = Number(file?.size)
  if (!Number.isFinite(size) || size <= 0 || size > MAX_DONATION_PHOTO_BYTES) {
    return {
      ok: false,
      contentType,
      message: 'Each photo must be between 1 byte and 5 MB.',
    }
  }
  return { ok: true, contentType, message: '' }
}

export function validateDonationForm(form) {
  const category = String(form?.category || '').trim()
  if (!DONATION_CATEGORIES.includes(category)) {
    return { ok: false, message: 'Please select a valid item category.' }
  }

  const condition = String(form?.condition || '').trim()
  if (!DONATION_CONDITIONS.includes(condition)) {
    return { ok: false, message: 'Please select the item condition.' }
  }

  const title = String(form?.title || '').trim()
  if (title.length < 3 || title.length > 120) {
    return { ok: false, message: 'Title must be between 3 and 120 characters.' }
  }

  const description = String(form?.description || '').trim()
  if (!description || description.length > 600) {
    return {
      ok: false,
      message: 'Description is required and must be 600 characters or fewer.',
    }
  }

  const qty = Number(form?.quantity)
  if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
    return {
      ok: false,
      message: 'Quantity must be a whole number between 1 and 10,000.',
    }
  }

  const unit = String(form?.unit || '')
    .trim()
    .toLowerCase()
  if (!DONATION_UNITS.includes(unit)) {
    return { ok: false, message: 'Please select a valid quantity unit.' }
  }

  const pickupAvailability = String(form?.pickupAvailability || '').trim()
  if (!DONATION_AVAILABILITIES.includes(pickupAvailability)) {
    return { ok: false, message: 'Please select pickup availability.' }
  }

  const city = String(form?.city || '').trim()
  if (city.length < 2 || city.length > 80) {
    return { ok: false, message: 'City must be between 2 and 80 characters.' }
  }

  const pickupAddress = String(form?.pickupAddress || '').trim()
  if (pickupAddress.length < 4 || pickupAddress.length > 250) {
    return {
      ok: false,
      message: 'Pickup address must be between 4 and 250 characters.',
    }
  }

  return {
    ok: true,
    payload: {
      category,
      title,
      description,
      quantity: qty,
      unit,
      condition,
      pickupAddress,
      city,
      pickupAvailability,
    },
  }
}
