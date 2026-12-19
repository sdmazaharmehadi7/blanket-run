const PREFIX = 'blanketrun:pending_profile:'

const ALLOWED_PENDING_KEYS = [
  'fullName',
  'phone',
  'city',
  'address',
  'contactPerson',
  'orgRegId',
  'transportAvailability',
  'availability',
]

export function savePendingSignupProfile(email, details) {
  if (typeof window === 'undefined' || !email || !details) return
  const cleanEmail = String(email).trim().toLowerCase()
  const sanitized = {}
  ALLOWED_PENDING_KEYS.forEach((key) => {
    const val = details[key]
    if (typeof val === 'string' && val.trim()) {
      sanitized[key] = val.trim()
    }
  })
  try {
    window.sessionStorage.setItem(
      `${PREFIX}${cleanEmail}`,
      JSON.stringify(sanitized),
    )
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function getPendingSignupProfile(email) {
  if (typeof window === 'undefined' || !email) return null
  const cleanEmail = String(email).trim().toLowerCase()
  try {
    const raw = window.sessionStorage.getItem(`${PREFIX}${cleanEmail}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function clearPendingSignupProfile(email) {
  if (typeof window === 'undefined' || !email) return
  const cleanEmail = String(email).trim().toLowerCase()
  try {
    window.sessionStorage.removeItem(`${PREFIX}${cleanEmail}`)
  } catch {
    // Ignore
  }
}

export function clearAllPendingSignupProfiles() {
  if (typeof window === 'undefined') return
  try {
    const toRemove = []
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i)
      if (k && k.startsWith(PREFIX)) {
        toRemove.push(k)
      }
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k))
  } catch {
    // Ignore
  }
}
