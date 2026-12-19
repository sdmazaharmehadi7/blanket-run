import { fetchAuthSession } from 'aws-amplify/auth'
import { getApiBaseUrl } from '../auth/amplifyConfig'
import { validatePhotoFile } from '../utils/donationValidation'

async function donationRequest(path, options = {}) {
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
      'Unable to reach the Donations API. Confirm the Donor backend routes are deployed to API Gateway and your connection is active.',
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

export function fetchDonorDonations({ limit = 10, nextToken = '' } = {}) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (nextToken) params.set('nextToken', nextToken)
  return donationRequest(`/donations?${params.toString()}`, { method: 'GET' })
}

export function createDonation(payload) {
  return donationRequest('/donations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateDonation(donationId, payload) {
  return donationRequest(`/donations/${encodeURIComponent(donationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function cancelDonation(donationId) {
  return donationRequest(`/donations/${encodeURIComponent(donationId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function uploadDonationPhoto(file) {
  const check = validatePhotoFile(file)
  if (!check.ok) {
    throw new Error(check.message)
  }

  const { uploadUrl, photoKey } = await donationRequest('/donations/upload-url', {
    method: 'POST',
    body: JSON.stringify({
      contentType: check.contentType,
      fileSize: file.size,
    }),
  })

  let putRes
  try {
    putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': check.contentType,
      },
      body: file,
    })
  } catch {
    const err = new Error(
      'Unable to upload photo to storage (network or CORS blocked). Please try again.',
    )
    err.code = 'STORAGE_UPLOAD_NETWORK_ERROR'
    throw err
  }

  if (!putRes.ok) {
    throw new Error(
      `Photo upload to storage failed (${putRes.status}). Please try again.`,
    )
  }
  return photoKey
}
