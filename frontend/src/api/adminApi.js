import { fetchAuthSession } from 'aws-amplify/auth'
import { getApiBaseUrl } from '../auth/amplifyConfig'

async function adminRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl()
  if (!baseUrl) {
    throw new Error('Backend API URL (VITE_API_BASE_URL) is not configured yet.')
  }

  const session = await fetchAuthSession()
  const idToken = session.tokens?.idToken?.toString()
  if (!idToken) {
    throw new Error('Authentication session expired. Please sign in again.')
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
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

export function fetchNgoApplications(status = '') {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return adminRequest(`/admin/ngos${query}`, { method: 'GET' })
}

export function approveNgoApplication(ngoUserId) {
  return adminRequest(`/admin/ngos/${encodeURIComponent(ngoUserId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function rejectNgoApplication(ngoUserId, reason) {
  return adminRequest(`/admin/ngos/${encodeURIComponent(ngoUserId)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}
