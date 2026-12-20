import { authedJsonRequest } from './httpClient'

export function fetchNgoApplications(status = '') {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return authedJsonRequest(`/admin/ngos${query}`, { method: 'GET' })
}

export function approveNgoApplication(ngoUserId) {
  return authedJsonRequest(`/admin/ngos/${encodeURIComponent(ngoUserId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function rejectNgoApplication(ngoUserId, reason) {
  return authedJsonRequest(`/admin/ngos/${encodeURIComponent(ngoUserId)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}
