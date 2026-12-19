import { authedJsonRequest } from './httpClient'

export function fetchNotifications({ limit = 20 } = {}) {
  return authedJsonRequest(`/notifications?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
  })
}

export function markNotificationRead(notificationId) {
  return authedJsonRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  })
}

export function markAllNotificationsRead() {
  return authedJsonRequest('/notifications/read-all', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
