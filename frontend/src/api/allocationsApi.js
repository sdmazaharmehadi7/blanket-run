import { authedJsonRequest } from './httpClient'

export function fetchNgoMatches({
  category = '',
  city = '',
  matchQuality = '',
  urgency = '',
  minQuantity = '',
  availability = '',
  sortBy = 'best_match',
  limit = 40,
} = {}) {
  const params = new URLSearchParams({ sortBy, limit: String(limit) })
  if (category.trim()) params.set('category', category.trim())
  if (city.trim()) params.set('city', city.trim())
  if (matchQuality.trim()) params.set('matchQuality', matchQuality.trim())
  if (urgency.trim()) params.set('urgency', urgency.trim())
  if (String(minQuantity || '').trim()) params.set('minQuantity', String(minQuantity).trim())
  if (availability.trim()) params.set('availability', availability.trim())
  return authedJsonRequest(`/ngo/matches?${params.toString()}`, { method: 'GET' })
}

export function fetchDonationMatchDetails(donationId) {
  return authedJsonRequest(`/ngo/matches/${encodeURIComponent(donationId)}`, {
    method: 'GET',
  })
}

export function discoverAvailableDonations({ city = '', category = '', limit = 20 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (city.trim()) params.set('city', city.trim())
  if (category.trim()) params.set('category', category.trim())
  return authedJsonRequest(`/donations/discover?${params.toString()}`, { method: 'GET' })
}

export function fetchNgoVolunteers({
  city = '',
  availability = '',
  transport = '',
  skill = '',
} = {}) {
  const params = new URLSearchParams()
  if (city.trim()) params.set('city', city.trim())
  if (availability.trim()) params.set('availability', availability.trim())
  if (transport.trim()) params.set('transport', transport.trim())
  if (skill.trim()) params.set('skill', skill.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/ngo/volunteers${suffix}`, { method: 'GET' })
}

export function fetchAvailableVolunteers({ city = '' } = {}) {
  return fetchNgoVolunteers({ city })
}

export function fetchMyAllocations() {
  return authedJsonRequest('/allocations', { method: 'GET' })
}

export function fetchDonationTracking(donationId) {
  return authedJsonRequest(`/donations/${encodeURIComponent(donationId)}/tracking`, {
    method: 'GET',
  })
}

export function acceptDonationAsNgo(
  donationId,
  { requestedQuantity, message = '', requirementId = '', clientRequestId = '' },
) {
  const payload = {
    requestedQuantity: Number(requestedQuantity),
    message: message.trim() || 'Accepted for shelter relief distribution.',
  }
  if (requirementId) payload.requirementId = requirementId
  if (clientRequestId) payload.clientRequestId = clientRequestId
  return authedJsonRequest(`/donations/${encodeURIComponent(donationId)}/accept`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function submitNgoDonationRequest(donationId, { requestedQuantity, message, requirementId = '' }) {
  return acceptDonationAsNgo(donationId, { requestedQuantity, message, requirementId })
}

export function assignVolunteerToAllocation(allocationId, volunteerId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/assign`, {
    method: 'POST',
    body: JSON.stringify({ volunteerId }),
  })
}

export function releaseVolunteerAssignment(allocationId, reason = '') {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/release`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function proposePickupSchedule(
  allocationId,
  { pickupDate, pickupTimeWindow, pickupInstructions = '' },
) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/schedule`, {
    method: 'POST',
    body: JSON.stringify({ pickupDate, pickupTimeWindow, pickupInstructions }),
  })
}

export function confirmPickupSchedule(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/schedule/confirm`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function reportPickupDelay(allocationId, reason) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/pickup/delay`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function cancelAllocationPickup(allocationId, reason = '') {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function markVolunteerArrived(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/arrive`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function requestPickupOtp(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/otp/request`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function verifyPickupOtp(allocationId, otp) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/otp/verify`, {
    method: 'POST',
    body: JSON.stringify({ otp }),
  })
}

export function confirmDonorHandover(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/confirm-handover`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function markItemsCollected(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/collect`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function markDeliveredToNgo(allocationId) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/deliver`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function completeAllocationReceipt(allocationId, confirmedQuantity) {
  const payload =
    confirmedQuantity != null && confirmedQuantity !== ''
      ? { confirmedQuantity: Number(confirmedQuantity) }
      : {}
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/complete`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchNgoClaims({ allocationId = '', status = '' } = {}) {
  const params = new URLSearchParams()
  if (allocationId.trim()) params.set('allocationId', allocationId.trim())
  if (status.trim()) params.set('status', status.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return authedJsonRequest(`/ngo/claims${suffix}`, { method: 'GET' })
}

export function approveNgoClaim(claimId) {
  return authedJsonRequest(`/ngo/claims/${encodeURIComponent(claimId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function rejectNgoClaim(claimId, reason = '') {
  return authedJsonRequest(`/ngo/claims/${encodeURIComponent(claimId)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function approveVolunteerCancelRequest(allocationId, reason = '') {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/cancel-request/approve`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function rejectVolunteerCancelRequest(allocationId, reason = '') {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/cancel-request/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function resolveExcessInventory(allocationId, { decision, notes = '' }) {
  return authedJsonRequest(`/allocations/${encodeURIComponent(allocationId)}/resolve-excess`, {
    method: 'POST',
    body: JSON.stringify({ decision, notes }),
  })
}
