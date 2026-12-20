import { authedJsonRequest } from './httpClient'

export function fetchMyProfile() {
  return authedJsonRequest('/me', { method: 'GET' })
}

export function initializeMyProfile(payload = {}) {
  return authedJsonRequest('/me/initialize', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateMyProfile(payload) {
  return authedJsonRequest('/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
