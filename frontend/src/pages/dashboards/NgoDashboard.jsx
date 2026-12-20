import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Search,
  Sparkles,
  Truck,
} from 'lucide-react'
import {
  acceptDonationAsNgo,
  approveNgoClaim,
  approveVolunteerCancelRequest,
  cancelAllocationPickup,
  completeAllocationReceipt,
  discoverAvailableDonations,
  fetchDonationTracking,
  fetchMyAllocations,
  fetchNgoClaims,
  fetchNgoMatches,
  fetchNgoVolunteers,
  proposePickupSchedule,
  rejectNgoClaim,
  rejectVolunteerCancelRequest,
  releaseVolunteerAssignment,
  reportPickupDelay,
  resolveExcessInventory,
} from '../../api/allocationsApi'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/notificationsApi'
import {
  closeNgoRequirement,
  createNgoRequirement,
  fetchNgoRequirements,
  updateNgoRequirement,
} from '../../api/requirementsApi'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonationTrackingTimeline } from '../../components/donations/DonationTrackingTimeline'
import { AcceptDonationModal } from '../../components/ngo/AcceptDonationModal'
import { NgoAcceptedDonationsPanel } from '../../components/ngo/NgoAcceptedDonationsPanel'
import { NgoMatchesPanel } from '../../components/ngo/NgoMatchesPanel'
import { NgoRequirementsPanel } from '../../components/ngo/NgoRequirementsPanel'
import { NgoVolunteerDiscoveryPanel } from '../../components/ngo/NgoVolunteerDiscoveryPanel'
import {
  FeedbackBanner,
  LoadingState,
  MetricStatCard,
  StatusBadge,
} from '../../components/ui/UiPrimitives'
import {
  invalidateAfterNgoAllocationAction,
  invalidateAfterNgoRequirementChange,
  invalidateNotificationsCache,
} from '../../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'

const SECTION_HEADERS = {
  overview: {
    titleSuffix: 'Overview',
    subtitle:
      'Monitor shelter requirements, top intelligent donation matches, and active coordination.',
  },
  matches: {
    titleSuffix: 'Donation Matches',
    subtitle:
      'Inspect ranked multi-factor donation matches and accept full or partial supplies atomically.',
  },
  discover: {
    titleSuffix: 'Available Donations',
    subtitle:
      'Browse verified donor listings across cities without exposing private pickup addresses.',
  },
  accepted: {
    titleSuffix: 'Accepted Donations',
    subtitle:
      'Coordinate volunteers, pickup schedules, delays, and shelter delivery confirmation.',
  },
  requirements: {
    titleSuffix: 'My Requirements',
    subtitle:
      'Manage winter supply requirements that guide matching weights and auto-track fulfillment.',
  },
  volunteers: {
    titleSuffix: 'Volunteer Claims',
    subtitle:
      'Review volunteer claims, compare applicant workload and distance, and approve one volunteer per task.',
  },
  tracking: {
    titleSuffix: 'Pickup & Delivery',
    subtitle:
      'Track every handover milestone from NGO acceptance and OTP verification to shelter receipt.',
  },
  notifications: {
    titleSuffix: 'Notifications',
    subtitle:
      'View alerts for donor confirmations, volunteer arrivals, and shelter deliveries.',
  },
  profile: {
    titleSuffix: 'Organization Profile',
    subtitle:
      'Review shelter capabilities, service radius, and verification status used for matching.',
  },
}

function summarizeQueryErrors(entries) {
  const failed = []
  entries.forEach(([name, query]) => {
    if (query.isError && !query.data) {
      const reason = query.error
      const codeInfo = reason?.status ? `HTTP ${reason.status}` : reason?.message || 'Error'
      failed.push(`${name} (${codeInfo})`)
    }
  })
  return failed
}

const DEFAULT_MATCH_FILTERS = {
  category: '',
  city: '',
  matchQuality: '',
  urgency: '',
  minQuantity: '',
  sortBy: 'best_match',
}

const DEFAULT_VOL_FILTERS = {
  city: '',
  transport: '',
  availability: '',
  skill: '',
}

export function NgoDashboard({ section = 'overview' }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { userId, enabled } = useAuthCacheScope()

  const [selectedClaimsAllocId, setSelectedClaimsAllocId] = useState('')
  const [matchFilters, setMatchFilters] = useState(DEFAULT_MATCH_FILTERS)
  const [appliedMatchFilters, setAppliedMatchFilters] = useState(DEFAULT_MATCH_FILTERS)
  const [discoverCity, setDiscoverCity] = useState('')
  const [discoverCategory, setDiscoverCategory] = useState('')
  const [appliedDiscover, setAppliedDiscover] = useState({ city: '', category: '' })
  const [volFilters, setVolFilters] = useState(DEFAULT_VOL_FILTERS)
  const [appliedVolFilters, setAppliedVolFilters] = useState(DEFAULT_VOL_FILTERS)

  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)

  const [acceptTarget, setAcceptTarget] = useState(null)
  const [acceptReqId, setAcceptReqId] = useState('')
  const [selectedDonationId, setSelectedDonationId] = useState('')

  const matchesQuery = useQuery({
    queryKey: queryKeys.ngoMatches(userId, appliedMatchFilters),
    queryFn: () => fetchNgoMatches(appliedMatchFilters),
    enabled: enabled && ['overview', 'matches'].includes(section),
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const discoverQuery = useQuery({
    queryKey: queryKeys.ngoDiscover(userId, appliedDiscover),
    queryFn: () =>
      discoverAvailableDonations({
        city: appliedDiscover.city,
        category: appliedDiscover.category,
        limit: 30,
      }),
    enabled: enabled && section === 'discover',
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const allocationsQuery = useQuery({
    queryKey: queryKeys.ngoAllocations(userId),
    queryFn: () => fetchMyAllocations(),
    enabled: enabled && ['overview', 'accepted', 'volunteers', 'tracking'].includes(section),
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const requirementsQuery = useQuery({
    queryKey: queryKeys.ngoRequirements(userId),
    queryFn: () => fetchNgoRequirements(),
    enabled:
      enabled && ['overview', 'matches', 'discover', 'accepted', 'requirements'].includes(section),
    staleTime: CACHE_POLICIES.MEDIUM,
  })

  const volunteersQuery = useQuery({
    queryKey: queryKeys.ngoVolunteers(userId, appliedVolFilters),
    queryFn: () => fetchNgoVolunteers(appliedVolFilters),
    enabled: enabled && section === 'volunteers',
    staleTime: CACHE_POLICIES.MEDIUM,
  })

  const claimsQuery = useQuery({
    queryKey: queryKeys.ngoClaims(userId, {}),
    queryFn: () => fetchNgoClaims({}),
    enabled: enabled && ['accepted', 'volunteers'].includes(section),
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const notifQuery = useQuery({
    queryKey: queryKeys.notifications(userId, 'NGO', 30),
    queryFn: () => fetchNotifications({ limit: 30 }),
    enabled: enabled && section === 'notifications',
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const matches = matchesQuery.data?.matches || []
  const donations = discoverQuery.data?.donations || []
  const allocations = allocationsQuery.data?.allocations || []
  const requirements = requirementsQuery.data?.requirements || []
  const volunteers = volunteersQuery.data?.volunteers || []
  const claims = claimsQuery.data?.claims || []
  const notifications = notifQuery.data?.notifications || []
  const unreadCount = Number(notifQuery.data?.unreadCount || 0)

  const trackingDonationId =
    selectedDonationId && allocations.some((a) => a.donationId === selectedDonationId)
      ? selectedDonationId
      : allocations[0]?.donationId || ''

  const trackingQuery = useQuery({
    queryKey: queryKeys.tracking(userId, 'NGO', trackingDonationId),
    queryFn: () => fetchDonationTracking(trackingDonationId),
    enabled: Boolean(enabled && section === 'tracking' && trackingDonationId),
    staleTime: CACHE_POLICIES.TRACKING,
  })

  const trackingLoading =
    Boolean(trackingDonationId) && trackingQuery.isPending && !trackingQuery.data
  const tracking = trackingQuery.data || null
  const trackingError =
    !trackingQuery.data && trackingQuery.error
      ? trackingQuery.error.message || 'Unable to load live tracking timeline.'
      : ''

  const matchesLoading = matchesQuery.isPending && !matchesQuery.data
  const volsLoading = volunteersQuery.isPending && !volunteersQuery.data
  const loadingBySection = {
    overview:
      (matchesQuery.isPending && !matchesQuery.data) ||
      (requirementsQuery.isPending && !requirementsQuery.data) ||
      (allocationsQuery.isPending && !allocationsQuery.data),
    matches: matchesLoading,
    discover: discoverQuery.isPending && !discoverQuery.data,
    accepted:
      (allocationsQuery.isPending && !allocationsQuery.data) ||
      (claimsQuery.isPending && !claimsQuery.data),
    requirements: requirementsQuery.isPending && !requirementsQuery.data,
    volunteers:
      (claimsQuery.isPending && !claimsQuery.data) ||
      (allocationsQuery.isPending && !allocationsQuery.data) ||
      volsLoading,
    tracking: allocationsQuery.isPending && !allocationsQuery.data,
    notifications: notifQuery.isPending && !notifQuery.data,
    profile: false,
  }
  const loading = Boolean(loadingBySection[section])

  const apiErrors = summarizeQueryErrors([
    ['GET /ngo/matches', matchesQuery],
    ['GET /donations/discover', discoverQuery],
    ['GET /allocations', allocationsQuery],
    ['GET /ngo/requirements', requirementsQuery],
    ['GET /ngo/volunteers', volunteersQuery],
    ['GET /notifications', notifQuery],
    ['GET /ngo/claims', claimsQuery],
  ])

  const runAction = async (id, fn, okText, kind = 'allocation', donationId = '') => {
    setBusyId(id)
    setFeedback(null)
    try {
      await fn()
      setFeedback({ type: 'success', text: okText })
      if (kind === 'requirement') {
        await invalidateAfterNgoRequirementChange(qc, userId)
      } else if (kind === 'notification') {
        await invalidateNotificationsCache(qc, userId, 'NGO')
      } else {
        await invalidateAfterNgoAllocationAction(qc, userId, donationId)
      }
      return true
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Action failed.' })
      return false
    } finally {
      setBusyId('')
    }
  }

  const handleApplyMatchFilters = async (nextFilters) => {
    setMatchFilters(nextFilters)
    setAppliedMatchFilters(nextFilters)
    if (JSON.stringify(nextFilters) === JSON.stringify(appliedMatchFilters)) {
      await matchesQuery.refetch()
    }
  }

  const handleApplyVolunteerFilters = async (nextFilters) => {
    setVolFilters(nextFilters)
    setAppliedVolFilters(nextFilters)
    if (JSON.stringify(nextFilters) === JSON.stringify(appliedVolFilters)) {
      await volunteersQuery.refetch()
    }
  }

  const handleOpenAcceptModal = (don, reqId = '') => {
    setAcceptTarget(don)
    setAcceptReqId(reqId)
  }

  const handleConfirmAccept = async (donationId, payload) => {
    const ok = await runAction(
      'accept-modal',
      () => acceptDonationAsNgo(donationId, payload),
      'Donation accepted atomically! Donor pickup details are now available in Accepted Donations.',
      'allocation',
      donationId,
    )
    if (ok) {
      setAcceptTarget(null)
      setAcceptReqId('')
      navigate('/ngo/accepted')
    }
  }

  const activeRequirementsCount = requirements.filter((r) => r.status === 'ACTIVE').length
  const inProgressCount = allocations.filter(
    (a) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(a.status),
  ).length
  const completedCount = allocations.filter((a) => a.status === 'COMPLETED').length
  const headerMeta = SECTION_HEADERS[section] || SECTION_HEADERS.overview

  return (
    <DashboardShell
      title={`${profile?.fullName || 'NGO / Shelter'} — ${headerMeta.titleSuffix}`}
      subtitle={headerMeta.subtitle}
    >
      {apiErrors.length > 0 && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <div className="flex items-start gap-2 font-semibold">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <p>
                Some NGO backend endpoints returned errors ({apiErrors.length}):{' '}
                {apiErrors.join(', ')}.
              </p>
              <p className="mt-1 text-[11px] font-normal text-rose-800">
                If using the deployed AWS API Gateway, verify the updated SAM change set with the `/ngo/*` routes has been deployed, or point `VITE_API_BASE_URL` to your local API server (`http://127.0.0.1:3001`) for local testing.
              </p>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div className="mb-5">
          <FeedbackBanner feedback={feedback} />
        </div>
      )}

      {/* 1. OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricStatCard
              label="Active Requirements"
              value={activeRequirementsCount}
              helper={`${requirements.length} total posted`}
              icon={ClipboardList}
              loading={loading}
            />
            <MetricStatCard
              label="Matched Donations"
              value={matches.length}
              helper={`${matches.filter((m) => m.matchScore >= 70).length} high quality`}
              icon={Sparkles}
              valueClassName="text-[#1d4ed8]"
              loading={loading}
            />
            <MetricStatCard
              label="Accepted In Progress"
              value={inProgressCount}
              helper="Scheduled & in transit"
              icon={Truck}
              valueClassName="text-amber-700"
              loading={loading}
            />
            <MetricStatCard
              label="Delivered / Completed"
              value={completedCount}
              helper="Verified shelter receipts"
              icon={CheckCircle2}
              valueClassName="text-emerald-700"
              loading={loading}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section data-snow className="wh-glass-strong rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                  Top Intelligent Matches
                </h2>
                <Link
                  to="/ngo/matches"
                  className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                >
                  View all matches →
                </Link>
              </div>
              {loading ? (
                <LoadingState message="Loading recommended matches..." />
              ) : matches.length === 0 ? (
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  No direct matches yet. Post a requirement or browse Available Donations.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {matches.slice(0, 3).map((m) => (
                    <div
                      key={m.donation?.donationId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8]">
                            {Math.round(m.matchScore)}/100 · {m.matchQuality}
                          </span>
                          <span className="text-xs font-bold text-[var(--wh-ink-primary)]">
                            {m.donation?.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                          {m.donation?.quantityAvailable} {m.donation?.unit} available
                          {Number(m.donation?.quantity || 0) > Number(m.donation?.quantityAvailable || 0)
                            ? ` (of ${m.donation?.quantity})`
                            : ''}{' '}
                          · {m.donation?.city}
                          {m.reasons?.[0] ? ` · ${m.reasons[0]}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenAcceptModal(m.donation, m.matchedRequirementId)}
                        className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        Accept
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section data-snow className="wh-glass-strong rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                  Active Shelter Requirements
                </h2>
                <Link
                  to="/ngo/requirements"
                  className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                >
                  Manage requirements →
                </Link>
              </div>
              {requirements.length === 0 ? (
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  No shelter requirements yet. Create one to receive prioritized matches.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {requirements.slice(0, 3).map((r) => {
                    const fulfilled = Number(r.fulfilledQuantity ?? r.receivedQuantity ?? 0)
                    const required = Number(r.requiredQuantity || 0)
                    const remaining = Number(r.remainingQuantity ?? Math.max(0, required - fulfilled))
                    const committed = Number(r.committedQuantity || 0)
                    const pct =
                      r.fulfillmentPercentage ??
                      (required > 0 ? Math.round((fulfilled / required) * 100) : 0)
                    return (
                      <div
                        key={r.requirementId}
                        className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3"
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>{r.itemName}</span>
                          <span className="font-winter-mono text-[#1d4ed8]">
                            {fulfilled}/{required} fulfilled ({pct}%)
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                          {r.category} · {r.urgency} · {remaining} remaining
                          {committed > 0 ? ` · ${committed} in progress` : ''} · {r.city}
                        </p>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <StatusBadge status={r.status} />
                          <span className="font-winter-mono text-[10px] text-slate-500">
                            {pct}% complete
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* 2. DONATION MATCHES */}
      {section === 'matches' && (
        <NgoMatchesPanel
          matches={matches}
          filters={matchFilters}
          onFiltersChange={setMatchFilters}
          onApplyFilters={handleApplyMatchFilters}
          loading={matchesLoading || loading}
          onSelectAccept={handleOpenAcceptModal}
        />
      )}

      {/* 3. AVAILABLE DONATIONS (BROAD DISCOVERY) */}
      {section === 'discover' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Available Donations Catalog
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                Browse all verified donor offers across cities. Private donor street addresses remain hidden until acceptance.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const next = { city: discoverCity, category: discoverCategory }
                setAppliedDiscover(next)
                if (
                  next.city === appliedDiscover.city &&
                  next.category === appliedDiscover.category
                ) {
                  discoverQuery.refetch()
                }
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={discoverCity}
                onChange={(e) => setDiscoverCity(e.target.value)}
                placeholder="Filter city..."
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs"
              />
              <select
                value={discoverCategory}
                onChange={(e) => setDiscoverCategory(e.target.value)}
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs"
              >
                <option value="">All Categories</option>
                <option value="Blankets">Blankets</option>
                <option value="Jackets">Jackets</option>
                <option value="Sweaters">Sweaters</option>
                <option value="Winter Clothes">Winter Clothes</option>
                <option value="Other">Other</option>
              </select>
              <button
                type="submit"
                className="wh-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                <Search className="h-3.5 w-3.5" />
                Filter
              </button>
            </form>
          </div>

          {loading ? (
            <LoadingState message="Loading available donations..." />
          ) : donations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No available donations found for this filter.
            </p>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Available donations list"
              className="wh-scrollable-list wh-thin-scrollbar grid grid-cols-1 gap-4 md:grid-cols-2"
            >
              {donations.map((d) => (
                <div
                  key={d.donationId}
                  className="flex flex-col justify-between rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                        {d.category}
                      </span>
                      <span className="font-winter-mono text-xs font-semibold text-emerald-700">
                        {d.quantityAvailable} {d.unit} available
                        {Number(d.quantity || 0) > Number(d.quantityAvailable || 0)
                          ? ` (of ${d.quantity} donated)`
                          : ''}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {d.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
                      Condition: {d.condition} · <MapPin className="inline h-3 w-3" /> {d.city}
                      {d.pickupAvailability ? ` · ${d.pickupAvailability}` : ''}
                    </p>
                    {d.description && (
                      <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{d.description}</p>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleOpenAcceptModal(d)}
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Accept Full or Partial
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. ACCEPTED DONATIONS */}
      {section === 'accepted' && (
        <NgoAcceptedDonationsPanel
          allocations={allocations}
          claims={claims}
          loading={loading}
          busyId={busyId}
          onReviewClaims={(allocationId) => {
            setSelectedClaimsAllocId(allocationId)
            navigate('/ngo/volunteers')
          }}
          onReleaseVolunteer={(allocationId) =>
            runAction(
              allocationId,
              () => releaseVolunteerAssignment(allocationId, 'NGO reopened task for volunteer claims.'),
              'Volunteer assignment released. Allocation reopened for volunteer claims.',
            )
          }
          onApproveCancelRequest={(allocationId, reason) =>
            runAction(
              allocationId,
              () => approveVolunteerCancelRequest(allocationId, reason),
              'Volunteer cancellation approved and task reopened for new claims.',
            )
          }
          onRejectCancelRequest={(allocationId, reason) =>
            runAction(
              allocationId,
              () => rejectVolunteerCancelRequest(allocationId, reason),
              'Cancellation request declined. Volunteer remains assigned.',
            )
          }
          onResolveExcess={(allocationId, excessPayload) =>
            runAction(
              allocationId,
              () => resolveExcessInventory(allocationId, excessPayload),
              'Excess inventory handling decision recorded.',
            )
          }
          onProposeSchedule={(allocationId, schedPayload) =>
            runAction(
              allocationId,
              () => proposePickupSchedule(allocationId, schedPayload),
              'Pickup schedule proposed and sent to donor for confirmation.',
            )
          }
          onReportDelay={(allocationId, reason) =>
            runAction(
              allocationId,
              () => reportPickupDelay(allocationId, reason),
              'Pickup delay recorded and notifications sent.',
            )
          }
          onCancelPickup={(allocationId, reason) =>
            runAction(
              allocationId,
              () => cancelAllocationPickup(allocationId, reason),
              'Pickup cancelled and quantities restored atomically.',
            )
          }
          onCompleteReceipt={(allocationId, confirmedQuantity) =>
            runAction(
              allocationId,
              () => completeAllocationReceipt(allocationId, confirmedQuantity),
              'Receipt confirmed and shelter fulfillment updated.',
            )
          }
          onViewTracking={(donationId) => {
            setSelectedDonationId(donationId)
            navigate('/ngo/tracking')
          }}
        />
      )}

      {/* 5. MY REQUIREMENTS */}
      {section === 'requirements' && (
        <NgoRequirementsPanel
          requirements={requirements}
          defaultCity={profile?.city || ''}
          loading={loading}
          busyId={busyId}
          onCreate={(payload) =>
            runAction(
              'req-form',
              () => createNgoRequirement(payload),
              'Shelter requirement created successfully.',
              'requirement',
            )
          }
          onUpdate={(requirementId, payload) =>
            runAction(
              requirementId,
              () => updateNgoRequirement(requirementId, payload),
              'Requirement updated.',
              'requirement',
            )
          }
          onCloseReq={(requirementId) =>
            runAction(
              requirementId,
              () => closeNgoRequirement(requirementId),
              'Requirement closed.',
              'requirement',
            )
          }
        />
      )}

      {/* 6. VOLUNTEER CLAIMS MANAGEMENT */}
      {section === 'volunteers' && (
        <NgoVolunteerDiscoveryPanel
          claims={claims}
          volunteers={volunteers}
          allocations={allocations}
          selectedAllocationId={selectedClaimsAllocId}
          onSelectAllocationId={setSelectedClaimsAllocId}
          filters={volFilters}
          onFiltersChange={setVolFilters}
          onApplyFilters={handleApplyVolunteerFilters}
          loading={volsLoading || loading}
          busyId={busyId}
          onApproveClaim={(claimId) =>
            runAction(
              `claim-${claimId}`,
              () => approveNgoClaim(claimId),
              'Volunteer claim approved! Remaining pending claims for this allocation were marked NOT_SELECTED.',
            )
          }
          onRejectClaim={(claimId, reason) =>
            runAction(
              `claim-${claimId}`,
              () => rejectNgoClaim(claimId, reason),
              'Volunteer claim rejected.',
            )
          }
        />
      )}

      {/* 7. PICKUP & DELIVERY TRACKING */}
      {section === 'tracking' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Pickup &amp; Delivery Timeline Tracking
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                Inspect chronological handover milestones, OTP verification, collection, and shelter delivery confirmation.
              </p>
            </div>
            {allocations.length > 0 && (
              <select
                aria-label="Select accepted donation to track"
                value={trackingDonationId}
                onChange={(e) => {
                  setSelectedDonationId(e.target.value)
                }}
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs font-semibold"
              >
                {allocations.map((a) => (
                  <option key={a.allocationId} value={a.donationId}>
                    {a.donationTitle} ({a.status})
                  </option>
                ))}
              </select>
            )}
          </div>

          {loading ? (
            <LoadingState message="Loading live tracking timeline..." />
          ) : allocations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              Accept a donation to track live pickup and shelter delivery milestones.
            </p>
          ) : trackingLoading ? (
            <LoadingState message="Loading live tracking timeline..." />
          ) : trackingError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{trackingError}</span>
            </div>
          ) : (
            <DonationTrackingTimeline tracking={trackingDonationId ? tracking : null} />
          )}
        </section>
      )}

      {/* 8. NOTIFICATIONS */}
      {section === 'notifications' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Shelter Notifications
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                Real-time alerts for donor schedule confirmations, arrivals, collections, and completed deliveries.
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  runAction(
                    'notif-all',
                    () => markAllNotificationsRead(),
                    'All notifications marked read.',
                    'notification',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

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
              aria-label="Shelter notifications list"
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
                      onClick={() =>
                        runAction(
                          n.notificationId,
                          () => markNotificationRead(n.notificationId),
                          'Notification marked read.',
                          'notification',
                        )
                      }
                      className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1d4ed8]"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 9. ORGANIZATION PROFILE */}
      {section === 'profile' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Organization Profile &amp; Service Capabilities
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                These parameters directly configure how the Intelligent Matching Engine scores geographic proximity and logistics fit.
              </p>
            </div>
            <Link
              to="/profile"
              className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Edit Organization Profile →
            </Link>
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Organization Name</dt>
              <dd className="mt-1 font-bold text-[var(--wh-ink-primary)]">{profile?.fullName || 'Not set'}</dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Verification Status</dt>
              <dd className="mt-1 font-bold text-emerald-700">{profile?.status || 'ACTIVE'}</dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Primary City &amp; Address</dt>
              <dd className="mt-1 font-semibold text-[var(--wh-ink-primary)]">
                {profile?.city || 'City N/A'} — {profile?.address || 'Address not set'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Service Radius</dt>
              <dd className="mt-1 font-bold text-[#1d4ed8]">
                {profile?.serviceRadiusKm ? `${profile.serviceRadiusKm} km` : '25 km (default)'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Pickup Capability</dt>
              <dd className="mt-1 font-bold text-[var(--wh-ink-primary)]">
                {profile?.pickupCapability || 'FULL_PICKUP'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3.5">
              <dt className="font-winter-mono text-[10px] uppercase text-slate-500">Contact &amp; Reg ID</dt>
              <dd className="mt-1 font-semibold text-[var(--wh-ink-primary)]">
                {profile?.contactPerson || 'N/A'} {profile?.orgRegId ? `(${profile.orgRegId})` : ''}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Shared Atomic Acceptance Modal */}
      <AcceptDonationModal
        donation={acceptTarget}
        matchedRequirementId={acceptReqId}
        requirements={requirements}
        busy={busyId === 'accept-modal'}
        onClose={() => {
          setAcceptTarget(null)
          setAcceptReqId('')
        }}
        onSubmit={handleConfirmAccept}
      />
    </DashboardShell>
  )
}
