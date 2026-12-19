import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  User,
  XCircle,
} from 'lucide-react'
import {
  approveNgoApplication,
  fetchNgoApplications,
  rejectNgoApplication,
} from '../../api/adminApi'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

const STATUS_FILTERS = [
  { id: '', label: 'All NGOs' },
  { id: 'PENDING_VERIFICATION', label: 'Pending' },
  { id: 'ACTIVE', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
]

export function AdminDashboard() {
  const [ngos, setNgos] = useState([])
  const [filter, setFilter] = useState('PENDING_VERIFICATION')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionBanner, setActionBanner] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [rejectingId, setRejectingId] = useState('')
  const [rejectReason, setRejectReason] = useState('')

  const loadNgos = useCallback(async (statusFilter) => {
    setIsLoading(true)
    setError('')
    try {
      const data = await fetchNgoApplications(statusFilter)
      setNgos(data.ngos || [])
    } catch (err) {
      setError(err?.message || 'Failed to load NGO applications.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchNgoApplications(filter)
      .then((data) => {
        if (!active) return
        setNgos(data.ngos || [])
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Failed to load NGO applications.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [filter])

  const handleApprove = async (ngo) => {
    setBusyId(ngo.userId)
    setActionBanner(null)
    try {
      await approveNgoApplication(ngo.userId)
      setActionBanner({
        type: 'success',
        text: `Approved ${ngo.fullName || ngo.email}. Status is now ACTIVE.`,
      })
      await loadNgos(filter)
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err?.message || 'Unable to approve NGO application.',
      })
    } finally {
      setBusyId('')
    }
  }

  const handleRejectSubmit = async (ngo) => {
    if (!rejectReason.trim()) {
      setActionBanner({
        type: 'error',
        text: 'Please provide a rejection reason before rejecting.',
      })
      return
    }
    setBusyId(ngo.userId)
    setActionBanner(null)
    try {
      await rejectNgoApplication(ngo.userId, rejectReason.trim())
      setActionBanner({
        type: 'success',
        text: `Rejected ${ngo.fullName || ngo.email} and recorded reason.`,
      })
      setRejectingId('')
      setRejectReason('')
      await loadNgos(filter)
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err?.message || 'Unable to reject NGO application.',
      })
    } finally {
      setBusyId('')
    }
  }

  return (
    <DashboardShell
      title="NGO Verification Console"
      subtitle="Review, approve, or reject NGO / Shelter applications. Changes take effect immediately in DynamoDB."
    >
      {/* Filter & Refresh Controls */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item.id || 'all'}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`font-winter-mono rounded-full px-3.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition-all ${
                filter === item.id
                  ? 'wh-btn-primary'
                  : 'wh-glass-card text-[var(--wh-ink-primary)] hover:bg-white/80'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => loadNgos(filter)}
          disabled={isLoading}
          className="font-winter-mono inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/85 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--wh-ink-primary)] uppercase hover:bg-white disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {actionBanner && (
        <div
          role="status"
          className={`mb-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
            actionBanner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {actionBanner.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{actionBanner.text}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div
          data-snow
          className="wh-glass-card flex items-center gap-3 rounded-2xl p-6 text-sm text-[var(--wh-ink-secondary)]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          <span>Loading NGO applications...</span>
        </div>
      ) : ngos.length === 0 ? (
        <div
          data-snow
          className="wh-glass-card rounded-2xl p-6 text-sm text-[var(--wh-ink-secondary)]"
        >
          No NGO applications match this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {ngos.map((ngo) => {
            const isBusy = busyId === ngo.userId
            const isRejecting = rejectingId === ngo.userId
            const statusBadgeClass =
              ngo.status === 'ACTIVE'
                ? 'bg-emerald-100 text-emerald-800'
                : ngo.status === 'REJECTED'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-900'

            return (
              <div
                key={ngo.userId}
                data-snow
                className="wh-glass-strong rounded-2xl p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Building2 className="h-4 w-4 text-[#1d4ed8]" />
                      <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
                        {ngo.fullName || 'Unnamed Organization'}
                      </h2>
                      <span
                        className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase ${statusBadgeClass}`}
                      >
                        {ngo.status}
                      </span>
                    </div>
                    {ngo.orgRegId && (
                      <p className="font-winter-mono text-xs text-[var(--wh-ink-muted)]">
                        Reg ID: {ngo.orgRegId}
                      </p>
                    )}
                  </div>

                  {/* Approve / Reject Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {ngo.status !== 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(ngo)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve
                      </button>
                    )}
                    {ngo.status !== 'REJECTED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(isRejecting ? '' : ngo.userId)
                          setRejectReason('')
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    )}
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/70 px-3 py-2">
                    <User className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
                    <span className="truncate">
                      {ngo.contactPerson || 'No contact person'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/70 px-3 py-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
                    <span className="truncate">{ngo.email}</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/70 px-3 py-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
                    <span className="truncate">{ngo.phone || 'No phone'}</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/70 px-3 py-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
                    <span className="truncate">
                      {[ngo.address, ngo.city].filter(Boolean).join(', ') ||
                        'No address'}
                    </span>
                  </div>
                </dl>

                {ngo.rejectionReason && (
                  <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2 text-xs text-rose-800">
                    <strong>Rejection reason:</strong> {ngo.rejectionReason}
                  </p>
                )}

                {Array.isArray(ngo.verificationHistory) &&
                  ngo.verificationHistory.length > 0 && (
                    <div className="mt-3 space-y-1 border-t border-[var(--wh-border-ice)] pt-3">
                      <p className="font-winter-mono flex items-center gap-1.5 text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
                        <Clock className="h-3 w-3" />
                        Verification History
                      </p>
                      {ngo.verificationHistory.map((entry, idx) => (
                        <p
                          key={`${entry.reviewedAt}-${idx}`}
                          className="text-[11px] text-[var(--wh-ink-secondary)]"
                        >
                          <span className="font-semibold">{entry.action}</span>{' '}
                          ({entry.status}) on{' '}
                          {new Date(entry.reviewedAt).toLocaleString()}
                          {entry.reason ? ` — ${entry.reason}` : ''}
                        </p>
                      ))}
                    </div>
                  )}

                {isRejecting && (
                  <div className="mt-4 space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                    <label
                      htmlFor={`reject-reason-${ngo.userId}`}
                      className="font-winter-mono block text-[11px] font-semibold text-rose-900 uppercase"
                    >
                      Rejection reason (required)
                    </label>
                    <input
                      id={`reject-reason-${ngo.userId}`}
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="e.g., Registration document could not be verified"
                      className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectSubmit(ngo)}
                        className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId('')
                          setRejectReason('')
                        }}
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </DashboardShell>
  )
}
