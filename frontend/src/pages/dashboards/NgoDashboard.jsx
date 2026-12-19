import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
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

function summarizeSettledErrors(results) {
  const names = [
    'GET /ngo/matches',
    'GET /donations/discover',
    'GET /allocations',
    'GET /ngo/requirements',
    'GET /ngo/volunteers',
    'GET /notifications',
    'GET /ngo/claims',
  ]
  const failed = []
  results.forEach((res, idx) => {
    if (res.status === 'rejected') {
      const reason = res.reason
      const codeInfo = reason?.status ? `HTTP ${reason.status}` : reason?.message || 'Error'
      failed.push(`${names[idx]} (${codeInfo})`)
    }
  })
  return failed
}

export function NgoDashboard({ section = 'overview' }) {
  const { profile } = useAuth()
  const navigate = useNavigate()

  const [matches, setMatches] = useState([])
  const [donations, setDonations] = useState([])
  const [allocations, setAllocations] = useState([])
  const [requirements, setRequirements] = useState([])
  const [volunteers, setVolunteers] = useState([])
  const [claims, setClaims] = useState([])
  const [selectedClaimsAllocId, setSelectedClaimsAllocId] = useState('')
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)

  const [matchFilters, setMatchFilters] = useState({
    category: '',
    city: '',
    matchQuality: '',
    urgency: '',
    minQuantity: '',
    sortBy: 'best_match',
  })
  const [discoverCity, setDiscoverCity] = useState('')
  const [discoverCategory, setDiscoverCategory] = useState('')
  const [volFilters, setVolFilters] = useState({
    city: '',
    transport: '',
    availability: '',
    skill: '',
  })

  const [loading, setLoading] = useState(true)
  const [matchesLoading, setMatchesLoading] = useState(false)
  const [volsLoading, setVolsLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [apiErrors, setApiErrors] = useState([])

  const [acceptTarget, setAcceptTarget] = useState(null)
  const [acceptReqId, setAcceptReqId] = useState('')

  const [selectedDonationId, setSelectedDonationId] = useState('')
  const [trackingResult, setTrackingResult] = useState(null)

  const applySettledResults = useCallback((results) => {
    const [mRes, dRes, aRes, rRes, vRes, nRes, cRes] = results
    if (mRes.status === 'fulfilled') setMatches(mRes.value.matches || [])
    if (dRes.status === 'fulfilled') setDonations(dRes.value.donations || [])
    if (aRes.status === 'fulfilled') setAllocations(aRes.value.allocations || [])
    if (rRes.status === 'fulfilled') setRequirements(rRes.value.requirements || [])
    if (vRes.status === 'fulfilled') setVolunteers(vRes.value.volunteers || [])
    if (nRes.status === 'fulfilled') {
      setNotifications(nRes.value.notifications || [])
      setUnreadCount(Number(nRes.value.unreadCount || 0))
    }
    if (cRes?.status === 'fulfilled') setClaims(cRes.value.claims || [])
    setApiErrors(summarizeSettledErrors(results))
  }, [])

  const loadAll = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      fetchNgoMatches(matchFilters),
      discoverAvailableDonations({
        city: discoverCity,
        category: discoverCategory,
        limit: 30,
      }),
      fetchMyAllocations(),
      fetchNgoRequirements(),
      fetchNgoVolunteers(volFilters),
      fetchNotifications({ limit: 30 }),
      fetchNgoClaims({}),
    ])
    applySettledResults(results)
    setLoading(false)
  }, [applySettledResults, discoverCategory, discoverCity, matchFilters, volFilters])

  useEffect(() => {
    let active = true
    Promise.allSettled([
      fetchNgoMatches({ sortBy: 'best_match' }),
      discoverAvailableDonations({ limit: 30 }),
      fetchMyAllocations(),
      fetchNgoRequirements(),
      fetchNgoVolunteers({}),
      fetchNotifications({ limit: 30 }),
      fetchNgoClaims({}),
    ]).then((results) => {
      if (!active) return
      applySettledResults(results)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [applySettledResults])

  const trackingDonationId =
    selectedDonationId && allocations.some((a) => a.donationId === selectedDonationId)
      ? selectedDonationId
      : allocations[0]?.donationId || ''

  useEffect(() => {
    if (!trackingDonationId) return
    let active = true
    fetchDonationTracking(trackingDonationId)
      .then((data) => {
        if (active) setTrackingResult({ donationId: trackingDonationId, data, error: '' })
      })
      .catch((err) => {
        if (active) {
          setTrackingResult({
            donationId: trackingDonationId,
            data: null,
            error: err?.message || 'Unable to load live tracking timeline.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [trackingDonationId, allocations])

  const trackingLoading =
    Boolean(trackingDonationId) && trackingResult?.donationId !== trackingDonationId
  const tracking =
    trackingResult?.donationId === trackingDonationId ? trackingResult.data : null
  const trackingError =
    trackingResult?.donationId === trackingDonationId ? trackingResult.error : ''

  const runAction = async (id, fn, okText) => {
    setBusyId(id)
    setFeedback(null)
    try {
      await fn()
      setFeedback({ type: 'success', text: okText })
      await loadAll()
      return true
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Action failed.' })
      return false
    } finally {
      setBusyId('')
    }
  }

  const handleApplyMatchFilters = async (nextFilters) => {
    setMatchesLoading(true)
    try {
      const res = await fetchNgoMatches(nextFilters)
      setMatches(res.matches || [])
      setApiErrors((prev) => prev.filter((item) => !item.startsWith('GET /ngo/matches')))
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to load donation matches.',
      })
    } finally {
      setMatchesLoading(false)
    }
  }

  const handleApplyVolunteerFilters = async (nextFilters) => {
    setVolsLoading(true)
    try {
      const res = await fetchNgoVolunteers(nextFilters)
      setVolunteers(res.volunteers || [])
      setApiErrors((prev) => prev.filter((item) => !item.startsWith('GET /ngo/volunteers')))
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to load volunteer directory.',
      })
    } finally {
      setVolsLoading(false)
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
        <div
          role="status"
          className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10.5px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Active Requirements
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-[var(--wh-ink-primary)]">
                {activeRequirementsCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                {requirements.length} total posted
              </div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10.5px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Matched Donations
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-[#1d4ed8]">
                {matches.length}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                {matches.filter((m) => m.matchScore >= 70).length} high quality
              </div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10.5px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Accepted In Progress
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-amber-700">
                {inProgressCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                Scheduled &amp; in transit
              </div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10.5px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Delivered / Completed
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-emerald-700">
                {completedCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                Verified shelter receipts
              </div>
            </div>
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
                <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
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
                          {m.donation?.quantityAvailable} {m.donation?.unit} · {m.donation?.city}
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
                  {requirements.slice(0, 3).map((r) => (
                    <div
                      key={r.requirementId}
                      className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3"
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{r.itemName}</span>
                        <span className="font-winter-mono text-[#1d4ed8]">
                          {r.receivedQuantity}/{r.requiredQuantity} fulfilled
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                        {r.category} · {r.urgency} · {r.city} · Status: {r.status}
                      </p>
                    </div>
                  ))}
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
                loadAll()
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
            <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
              Loading available donations...
            </div>
          ) : donations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No available donations found for this filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
          onCompleteReceipt={(allocationId) =>
            runAction(
              allocationId,
              () => completeAllocationReceipt(allocationId),
              'Receipt confirmed and donation marked COMPLETED.',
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
            )
          }
          onUpdate={(requirementId, payload) =>
            runAction(
              requirementId,
              () => updateNgoRequirement(requirementId, payload),
              'Requirement updated.',
            )
          }
          onCloseReq={(requirementId) =>
            runAction(
              requirementId,
              () => closeNgoRequirement(requirementId),
              'Requirement closed.',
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
            <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
              Loading live tracking timeline...
            </div>
          ) : allocations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              Accept a donation to track live pickup and shelter delivery milestones.
            </p>
          ) : trackingLoading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
              Loading live tracking timeline...
            </div>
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
                  runAction('notif-all', () => markAllNotificationsRead(), 'All notifications marked read.')
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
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
                      onClick={() =>
                        runAction(
                          n.notificationId,
                          () => markNotificationRead(n.notificationId),
                          'Notification marked read.',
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
