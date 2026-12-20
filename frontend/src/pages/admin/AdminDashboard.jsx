import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react'
import {
  approveNgoApplication,
  fetchNgoApplications,
  rejectNgoApplication,
} from '../../api/adminApi'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import {
  DataField,
  EmptyState,
  ErrorState,
  FeedbackBanner,
  InformationCard,
  LoadingState,
  MetricStatCard,
  SectionHeader,
  StatusBadge,
} from '../../components/ui/UiPrimitives'
import { invalidateAfterAdminNgoDecision } from '../../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'

const STATUS_FILTERS = [
  { id: '', label: 'All NGOs' },
  { id: 'PENDING_VERIFICATION', label: 'Pending' },
  { id: 'ACTIVE', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
]

export function AdminDashboard() {
  const qc = useQueryClient()
  const { userId, enabled } = useAuthCacheScope()
  const [filter, setFilter] = useState('PENDING_VERIFICATION')
  const [searchQuery, setSearchQuery] = useState('')
  const [actionBanner, setActionBanner] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [rejectingId, setRejectingId] = useState('')
  const [rejectReason, setRejectReason] = useState('')

  const ngosQuery = useQuery({
    queryKey: queryKeys.adminNgos(userId, filter),
    queryFn: () => fetchNgoApplications(filter),
    enabled,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const ngos = ngosQuery.data?.ngos || []
  const isLoading = ngosQuery.isPending && !ngosQuery.data
  const error = !ngosQuery.data && ngosQuery.error ? ngosQuery.error.message || 'Failed to load NGO applications.' : ''

  const loadNgos = () => ngosQuery.refetch()

  const handleApprove = async (ngo) => {
    setBusyId(ngo.userId)
    setActionBanner(null)
    try {
      await approveNgoApplication(ngo.userId)
      setActionBanner({
        type: 'success',
        text: `Approved ${ngo.fullName || ngo.email}. Status is now ACTIVE.`,
      })
      await invalidateAfterAdminNgoDecision(qc, userId)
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
      await invalidateAfterAdminNgoDecision(qc, userId)
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err?.message || 'Unable to reject NGO application.',
      })
    } finally {
      setBusyId('')
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const visibleNgos = normalizedQuery
    ? ngos.filter((ngo) =>
        [ngo.fullName, ngo.orgRegId, ngo.contactPerson, ngo.email, ngo.city, ngo.address]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(normalizedQuery)),
      )
    : ngos

  const pendingCount = ngos.filter((n) => n.status === 'PENDING_VERIFICATION').length
  const activeCount = ngos.filter((n) => n.status === 'ACTIVE').length
  const rejectedCount = ngos.filter((n) => n.status === 'REJECTED').length

  return (
    <DashboardShell
      title="NGO Verification Console"
      subtitle="Review, approve, or reject NGO / Shelter applications. Verification actions update DynamoDB permissions immediately."
    >
      {/* Summary KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricStatCard
          label="Matching View"
          value={ngos.length}
          helper={filter ? `Filter: ${filter}` : 'All NGO records'}
          icon={Building2}
          loading={isLoading}
        />
        <MetricStatCard
          label="Pending Review"
          value={pendingCount}
          helper="Awaiting admin approval"
          icon={Clock}
          valueClassName="text-amber-700"
          loading={isLoading}
        />
        <MetricStatCard
          label="Active Shelters"
          value={activeCount}
          helper="Verified NGO portals"
          icon={ShieldCheck}
          valueClassName="text-emerald-700"
          loading={isLoading}
        />
        <MetricStatCard
          label="Rejected"
          value={rejectedCount}
          helper="Blocked from NGO portal"
          icon={XCircle}
          valueClassName="text-rose-700"
          loading={isLoading}
        />
      </div>

      {/* Filter Tabs, Search & Refresh Controls */}
      <InformationCard className="mb-6 space-y-4">
        <SectionHeader
          icon={ShieldCheck}
          title="Verification Filters & Oversight"
          subtitle="Filter applications by verification state or search by shelter name, city, contact person, or registration ID."
          action={
            <button
              type="button"
              onClick={() => loadNgos(filter)}
              disabled={isLoading}
              className="font-winter-mono inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3.5 py-2 text-[11px] font-semibold text-[var(--wh-ink-primary)] uppercase hover:bg-blue-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.id || 'all'}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`font-winter-mono rounded-full px-3.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition-all ${
                  filter === item.id
                    ? 'wh-btn-primary'
                    : 'wh-glass-card text-[var(--wh-ink-primary)] hover:bg-white/90'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              aria-label="Search NGO applications"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, city, reg ID, email..."
              className="h-9 w-full rounded-xl border border-[var(--wh-border-ice)] bg-white pr-3 pl-8 text-xs text-[var(--wh-ink-primary)]"
            />
          </div>
        </div>
      </InformationCard>

      {actionBanner && (
        <div className="mb-4">
          <FeedbackBanner feedback={actionBanner} />
        </div>
      )}

      {error && (
        <div className="mb-4">
          <ErrorState message={error} onRetry={() => loadNgos(filter)} />
        </div>
      )}

      {isLoading ? (
        <LoadingState message="Loading NGO applications..." />
      ) : visibleNgos.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No NGO applications match"
          description="Try selecting All NGOs above or clearing your search filter."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="NGO verification applications list"
          className="wh-scrollable-list wh-thin-scrollbar space-y-4"
        >
          {visibleNgos.map((ngo) => {
            const isBusy = busyId === ngo.userId
            const isRejecting = rejectingId === ngo.userId

            return (
              <div
                key={ngo.userId}
                data-snow
                className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Building2 className="h-4 w-4 text-[#1d4ed8]" />
                      <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
                        {ngo.fullName || 'Unnamed Organization'}
                      </h2>
                      <StatusBadge status={ngo.status} />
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

                <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <DataField
                    icon={User}
                    label="Contact Person"
                    value={ngo.contactPerson || 'Not provided'}
                  />
                  <DataField icon={Mail} label="Email" value={ngo.email} />
                  <DataField
                    icon={Phone}
                    label="Phone"
                    value={ngo.phone || 'Not provided'}
                  />
                  <DataField
                    icon={MapPin}
                    label="Address"
                    value={[ngo.address, ngo.city].filter(Boolean).join(', ') || 'Not provided'}
                  />
                </dl>

                {ngo.rejectionReason && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50/85 px-3.5 py-2 text-xs text-rose-800">
                    <strong>Rejection reason:</strong> {ngo.rejectionReason}
                  </p>
                )}

                {Array.isArray(ngo.verificationHistory) &&
                  ngo.verificationHistory.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--wh-border-ice)]/70 pt-3">
                      <p className="font-winter-mono flex items-center gap-1.5 text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
                        <Clock className="h-3 w-3" />
                        Verification History ({ngo.verificationHistory.length})
                      </p>
                      <div className="space-y-1">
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
                    </div>
                  )}

                {isRejecting && (
                  <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/75 p-4">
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
                      className="h-9 w-full rounded-xl border border-rose-300 bg-white px-3 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectSubmit(ngo)}
                        className="rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId('')
                          setRejectReason('')
                        }}
                        className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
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
