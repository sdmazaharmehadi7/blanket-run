import { validatePhotoFile } from '../utils/donationValidation'
import { authedJsonRequest } from './httpClient'

export function fetchDonorDonations({ limit = 10, nextToken = '' } = {}) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (nextToken) params.set('nextToken', nextToken)
  return authedJsonRequest(`/donations?${params.toString()}`, { method: 'GET' })
}

export function createDonation(payload) {
  return authedJsonRequest('/donations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateDonation(donationId, payload) {
  return authedJsonRequest(`/donations/${encodeURIComponent(donationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function cancelDonation(donationId) {
  return authedJsonRequest(`/donations/${encodeURIComponent(donationId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function uploadDonationPhoto(file) {
  const check = validatePhotoFile(file)
  if (!check.ok) {
    throw new Error(check.message)
  }

  const { uploadUrl, photoKey } = await authedJsonRequest('/donations/upload-url', {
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
