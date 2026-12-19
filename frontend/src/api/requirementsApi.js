import { authedJsonRequest } from './httpClient'

export function fetchNgoRequirements({ status = '', category = '' } = {}) {
  const params = new URLSearchParams()
  if (status.trim()) params.set('status', status.trim())
  if (category.trim()) params.set('category', category.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/ngo/requirements${suffix}`, { method: 'GET' })
}

export function createNgoRequirement(payload) {
  return authedJsonRequest('/ngo/requirements', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateNgoRequirement(requirementId, payload) {
  return authedJsonRequest(`/ngo/requirements/${encodeURIComponent(requirementId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function closeNgoRequirement(requirementId) {
  return authedJsonRequest(`/ngo/requirements/${encodeURIComponent(requirementId)}/close`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
