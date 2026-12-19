import { useEffect, useState } from 'react'
import { AlertCircle, Bell, CheckCheck, Loader2 } from 'lucide-react'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notificationsApi'
import { DashboardShell } from '../components/dashboard/DashboardShell'

export function NotificationsPage() {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const reload = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchNotifications({ limit: 40 })
      setNotifications(data.notifications || [])
      setUnreadCount(Number(data.unreadCount || 0))
    } catch (err) {
      setError(err?.message || 'Unable to load notifications.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchNotifications({ limit: 40 })
      .then((data) => {
        if (!active) return
        setNotifications(data.notifications || [])
        setUnreadCount(Number(data.unreadCount || 0))
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Unable to load notifications.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleMarkRead = async (notificationId) => {
    setBusyId(notificationId)
    try {
      await markNotificationRead(notificationId)
      await reload()
    } catch (err) {
      setError(err?.message || 'Failed to update notification.')
    } finally {
      setBusyId('')
    }
  }

  const handleMarkAll = async () => {
    setBusyId('all')
    try {
      await markAllNotificationsRead()
      await reload()
    } catch (err) {
      setError(err?.message || 'Failed to mark notifications read.')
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
          <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
            Loading notifications...
          </div>
        ) : notifications.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
            No notifications yet.
          </p>
        ) : (
          <div className="space-y-2.5">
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
