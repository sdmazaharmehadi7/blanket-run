import { fetchAuthSession } from 'aws-amplify/auth'
import { getApiBaseUrl } from '../auth/amplifyConfig'

async function getAuthHeader() {
  const session = await fetchAuthSession()
  const idToken = session.tokens?.idToken?.toString()
  if (!idToken) {
    throw new Error('Authentication session expired. Please sign in again.')
  }
  return {
    Authorization: `Bearer ${idToken}`,
  }
}

async function apiRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl()
  if (!baseUrl) {
    const err = new Error(
      'Backend API URL (VITE_API_BASE_URL) is not configured yet.',
    )
    err.code = 'API_NOT_CONFIGURED'
    throw err
  }

  const authHeaders = await getAuthHeader()
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(options.headers || {}),
    },
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`)
    err.status = res.status
    err.code = data.code
    throw err
  }

  return data
}

export function fetchMyProfile() {
  return apiRequest('/me', { method: 'GET' })
}

export function initializeMyProfile(payload = {}) {
  return apiRequest('/me/initialize', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateMyProfile(payload) {
  return apiRequest('/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
