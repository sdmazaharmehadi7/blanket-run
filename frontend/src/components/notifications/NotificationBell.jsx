import { useEffect, useState } from 'react'
import { Bell, CheckCheck, Loader2, X } from 'lucide-react'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/notificationsApi'

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchNotifications({ limit: 20 })
      setItems(data.notifications || [])
      setUnreadCount(Number(data.unreadCount || 0))
    } catch (err) {
      setError(err?.message || 'Unable to load notifications.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchNotifications({ limit: 20 })
      .then((data) => {
        if (!active) return
        setItems(data.notifications || [])
        setUnreadCount(Number(data.unreadCount || 0))
        setError('')
      })
      .catch(() => {
        // Ignore initial badge fetch errors silently until bell is opened
      })
    return () => {
      active = false
    }
  }, [])

  const handleToggle = () => {
    const next = !open
    setOpen(next)
    if (next) load()
  }

  const handleMarkOne = async (id) => {
    try {
      await markNotificationRead(id)
      setItems((prev) =>
        prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n)),
      )
      setUnreadCount((c) => Math.max(0, c - 1))
    } catch {
      // Ignore transient error; user can retry
    }
  }

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
    } catch {
      // Ignore transient error
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        className="font-winter-mono relative inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/85 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white"
      >
        <Bell className="h-3.5 w-3.5 text-[#1d4ed8]" />
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#1d4ed8] px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="wh-glass-strong absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-[var(--wh-border-ice)] p-4 shadow-xl sm:w-96">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="font-winter-mono text-xs font-bold tracking-wider text-[var(--wh-ink-primary)] uppercase">
              Notifications ({unreadCount} unread)
            </span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAll}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1d4ed8] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1d4ed8]" />
              Loading updates...
            </div>
          ) : error ? (
            <p className="py-2 text-xs text-rose-700">{error}</p>
          ) : items.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--wh-ink-secondary)]">
              No notifications yet. Lifecycle updates will appear here.
            </p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {items.map((n) => (
                <button
                  key={n.notificationId}
                  type="button"
                  onClick={() => !n.isRead && handleMarkOne(n.notificationId)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    n.isRead
                      ? 'border-slate-200/70 bg-white/60 text-slate-600'
                      : 'border-blue-200 bg-blue-50/80 text-[var(--wh-ink-primary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{n.title}</span>
                    {!n.isRead && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#1d4ed8]" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed">{n.message}</p>
                  <p className="font-winter-mono mt-1 text-[10px] text-slate-400">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
