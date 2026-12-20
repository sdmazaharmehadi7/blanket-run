import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Bell, CheckCheck } from 'lucide-react'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notificationsApi'
import { DashboardShell } from '../components/dashboard/DashboardShell'
import { LoadingState } from '../components/ui/UiPrimitives'
import { invalidateNotificationsCache } from '../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../query/queryClient'
import { useAuthCacheScope } from '../query/useQueryScope'

export function NotificationsPage() {
  const qc = useQueryClient()
  const { userId, role, enabled } = useAuthCacheScope()
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState('')

  const { data, isPending, error: queryError } = useQuery({
    queryKey: queryKeys.notifications(userId, role, 30),
    queryFn: () => fetchNotifications({ limit: 30 }),
    enabled,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const notifications = data?.notifications || []
  const unreadCount = Number(data?.unreadCount || 0)
  const loading = isPending && !data
  const error = actionError || (queryError ? queryError.message || 'Unable to load notifications.' : '')

  const handleMarkRead = async (notificationId) => {
    setBusyId(notificationId)
    setActionError('')
    try {
      await markNotificationRead(notificationId)
      await invalidateNotificationsCache(qc, userId, role)
    } catch (err) {
      setActionError(err?.message || 'Failed to update notification.')
    } finally {
      setBusyId('')
    }
  }

  const handleMarkAll = async () => {
    setBusyId('all')
    setActionError('')
    try {
      await markAllNotificationsRead()
      await invalidateNotificationsCache(qc, userId, role)
    } catch (err) {
      setActionError(err?.message || 'Failed to mark notifications read.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <DashboardShell
      title="Notifications"
      subtitle="Stay updated on donation allocations, pickup schedules, arrivals, and verified deliveries."
    >
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              Activity Feed ({unreadCount} unread)
            </h2>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busyId === 'all'}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-50 disabled:opacity-60"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <LoadingState message="Loading notifications..." />
        ) : notifications.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
            No notifications yet.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Notifications list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-2.5"
          >
            {notifications.map((n) => (
              <div
                key={n.notificationId}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                  n.isRead
                    ? 'border-slate-200 bg-white/75'
                    : 'border-blue-200 bg-blue-50/75 font-medium'
                }`}
              >
                <div>
                  <div className="font-bold text-[var(--wh-ink-primary)]">{n.title}</div>
                  <p className="mt-0.5 text-[var(--wh-ink-secondary)]">{n.message}</p>
                  <div className="mt-1 font-winter-mono text-[10px] text-slate-500">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                  </div>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    disabled={busyId === n.notificationId}
                    onClick={() => handleMarkRead(n.notificationId)}
                    className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1d4ed8] disabled:opacity-60"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </DashboardShell>
  )
}
