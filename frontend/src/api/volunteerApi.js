import { authedJsonRequest } from './httpClient'

export function fetchVolunteerDashboard() {
  return authedJsonRequest('/volunteer/dashboard', { method: 'GET' })
}

export function fetchAvailablePickups({
  city = '',
  maxDistanceKm = '',
  category = '',
  pickupDate = '',
  transport = '',
  availability = '',
} = {}) {
  const params = new URLSearchParams()
  if (city.trim()) params.set('city', city.trim())
  if (String(maxDistanceKm || '').trim()) params.set('maxDistanceKm', String(maxDistanceKm).trim())
  if (category.trim()) params.set('category', category.trim())
  if (pickupDate.trim()) params.set('pickupDate', pickupDate.trim())
  if (transport.trim()) params.set('transport', transport.trim())
  if (availability.trim()) params.set('availability', availability.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/volunteer/pickups${suffix}`, { method: 'GET' })
}

export function claimPickupTask(allocationId, { notes = '', clientRequestId = '' } = {}) {
  const payload = {}
  if (notes.trim()) payload.notes = notes.trim()
  if (clientRequestId) payload.clientRequestId = clientRequestId
  return authedJsonRequest(`/volunteer/pickups/${encodeURIComponent(allocationId)}/claim`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchVolunteerClaims({ status = '' } = {}) {
  const params = new URLSearchParams()
  if (status.trim()) params.set('status', status.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/volunteer/claims${suffix}`, { method: 'GET' })
}

export function withdrawVolunteerClaim(claimId) {
  return authedJsonRequest(`/volunteer/claims/${encodeURIComponent(claimId)}/withdraw`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function requestVolunteerCancellation(allocationId, reason = '') {
  return authedJsonRequest(`/volunteer/assignments/${encodeURIComponent(allocationId)}/cancel-request`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function fetchVolunteerAssignments() {
  return authedJsonRequest('/volunteer/assignments', { method: 'GET' })
}

export function fetchVolunteerAssignmentDetail(allocationId) {
  return authedJsonRequest(`/volunteer/assignments/${encodeURIComponent(allocationId)}`, {
    method: 'GET',
  })
}

export function cancelVolunteerAssignment(allocationId, reason = '') {
  return authedJsonRequest(`/volunteer/assignments/${encodeURIComponent(allocationId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function markVolunteerArriving(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/arriving`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function markInTransit(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/in-transit`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function fetchCollectionPoints({ city = '', category = '' } = {}) {
  const params = new URLSearchParams()
  if (city.trim()) params.set('city', city.trim())
  if (category.trim()) params.set('category', category.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/volunteer/collection-points${suffix}`, { method: 'GET' })
}

export function fetchShelterNeeds({ city = '', category = '', limit = 50 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (city.trim()) params.set('city', city.trim())
  if (category.trim()) params.set('category', category.trim())
  return authedJsonRequest(`/volunteer/shelter-needs?${params.toString()}`, { method: 'GET' })
}

export function fetchVolunteerHistory() {
  return authedJsonRequest('/volunteer/history', { method: 'GET' })
}

export function updateVolunteerAvailability(payload) {
  return authedJsonRequest('/volunteer/availability', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
