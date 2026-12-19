import { fetchAuthSession } from 'aws-amplify/auth'
import { getApiBaseUrl } from '../auth/amplifyConfig'

export async function authedJsonRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl()
  if (!baseUrl) {
    throw new Error('Backend API URL (VITE_API_BASE_URL) is not configured yet.')
  }

  const session = await fetchAuthSession()
  const idToken = session.tokens?.idToken?.toString()
  if (!idToken) {
    throw new Error('Authentication session expired. Please sign in again.')
  }

  let res
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...(options.headers || {}),
      },
    })
  } catch {
    const err = new Error(
      'Unable to reach the Blanket Run API. Confirm the backend is available and your connection is active.',
    )
    err.code = 'NETWORK_OR_CORS_ERROR'
    throw err
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`)
    err.status = res.status
    err.code = data.code
    throw err
  }
  return data
}
