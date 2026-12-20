import { fetchAuthSession } from 'aws-amplify/auth'
import { getApiBaseUrl } from '../auth/amplifyConfig'
import { runWithGetQueueAndRetry } from './httpQueue'

export async function authedJsonRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl()
  if (!baseUrl) {
    const err = new Error('Backend API URL (VITE_API_BASE_URL) is not configured yet.')
    err.code = 'API_NOT_CONFIGURED'
    throw err
  }

  const session = await fetchAuthSession()
  const idToken = session.tokens?.idToken?.toString()
  if (!idToken) {
    throw new Error('Authentication session expired. Please sign in again.')
  }

  const method = String(options.method || 'GET').toUpperCase()

  const outcome = await runWithGetQueueAndRetry(method, async () => {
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
    return {
      ok: res.ok,
      status: res.status,
      retryAfter: res.headers?.get?.('Retry-After') || '',
      data,
    }
  })

  if (!outcome.ok) {
    const err = new Error(outcome.data.message || `Request failed (${outcome.status})`)
    err.status = outcome.status
    err.code = outcome.data.code
    throw err
  }
  return outcome.data
}
