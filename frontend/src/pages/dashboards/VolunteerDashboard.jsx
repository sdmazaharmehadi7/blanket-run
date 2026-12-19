import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Bell,
  CheckCheck,
  CheckCircle2,
  HandHeart,
  History,
  Loader2,
  MapPin,
  MapPinned,
  Save,
  Search,
  Truck,
  X,
} from 'lucide-react'
import {
  markDeliveredToNgo,
  markItemsCollected,
  markVolunteerArrived,
  reportPickupDelay,
  verifyPickupOtp,
} from '../../api/allocationsApi'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/notificationsApi'
import {
  claimPickupTask,
  fetchAvailablePickups,
  fetchCollectionPoints,
  fetchShelterNeeds,
  fetchVolunteerAssignmentDetail,
  fetchVolunteerAssignments,
  fetchVolunteerClaims,
  fetchVolunteerDashboard,
  fetchVolunteerHistory,
  markInTransit,
  markVolunteerArriving,
  requestVolunteerCancellation,
  updateVolunteerAvailability,
  withdrawVolunteerClaim,
} from '../../api/volunteerApi'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { VolunteerAssignmentsPanel } from '../../components/volunteer/VolunteerAssignmentsPanel'
import { VolunteerAvailablePickupsPanel } from '../../components/volunteer/VolunteerAvailablePickupsPanel'

const SECTION_META = {
  overview: {
    titleSuffix: 'Overview',
    subtitle:
      'Monitor nearby open pickups, your active assignments, availability status, and recent relief activity.',
  },
  pickups: {
    titleSuffix: 'Available Pickup Tasks',
    subtitle:
      'Discover open pickups filtered by city, distance, category, schedule, and vehicle requirement.',
  },
  claims: {
    titleSuffix: 'My Claims',
    subtitle:
      'Track pending, approved, rejected, not-selected, and withdrawn claim requests separately from confirmed assignments.',
  },
  assignments: {
    titleSuffix: 'My Assignments',
    subtitle:
      'View NGO-approved volunteer tasks with unlocked donor pickup addresses and pre-collection cancellation controls.',
  },
  delivery: {
    titleSuffix: 'Pickup and Delivery',
    subtitle:
      'Execute active pickups: arrival updates, single-use OTP verification, collection, transit, and shelter delivery.',
  },
  'collection-points': {
    titleSuffix: 'Collection Points',
    subtitle:
      'View authorized city collection hubs with available, reserved, and collected item summaries.',
  },
  'shelter-needs': {
    titleSuffix: 'Shelter Needs',
    subtitle:
      'Inspect active winter supply demand and urgency across verified NGO shelters.',
  },
  history: {
    titleSuffix: 'Delivery History',
    subtitle:
      'Review completed and delivered shelter transport assignments.',
  },
  notifications: {
    titleSuffix: 'Notifications',
    subtitle:
      'Stay updated on assignments, pickup confirmations, requirement changes, and completions.',
  },
  profile: {
    titleSuffix: 'Volunteer Profile',
    subtitle:
      'Control your dispatch availability, vehicle type, carrying capacity, and skills.',
  },
}

function summarizeErrors(results) {
  const names = [
    'GET /volunteer/dashboard',
    'GET /volunteer/pickups',
    'GET /volunteer/assignments',
    'GET /volunteer/collection-points',
    'GET /volunteer/shelter-needs',
    'GET /volunteer/history',
    'GET /notifications',
    'GET /volunteer/claims',
  ]
  const errs = []
  results.forEach((res, idx) => {
    if (res.status === 'rejected') {
      const code = res.reason?.status ? `HTTP ${res.reason.status}` : res.reason?.message || 'Error'
      errs.push(`${names[idx]} (${code})`)
    }
  })
  return errs
}

export function VolunteerDashboard({ section = 'overview' }) {
  const { profile, refreshProfile } = useAuth()
  const navigate = useNavigate()

  const [dashboard, setDashboard] = useState(null)
  const [pickups, setPickups] = useState([])
  const [volunteerSummary, setVolunteerSummary] = useState(null)
  const [assignments, setAssignments] = useState([])
  const [claims, setClaims] = useState([])
  const [claimsStatusFilter, setClaimsStatusFilter] = useState('ALL')
  const [collectionPoints, setCollectionPoints] = useState([])
  const [shelterNeeds, setShelterNeeds] = useState([])
  const [history, setHistory] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)

  const [pickupFilters, setPickupFilters] = useState({
    city: '',
    maxDistanceKm: '',
    category: '',
    pickupDate: '',
    transport: '',
    availability: '',
  })
  const [cpFilters, setCpFilters] = useState({ city: '', category: '' })
  const [needsFilters, setNeedsFilters] = useState({ city: '', category: '' })

  const [availForm, setAvailForm] = useState(() => ({
    volunteerAvailabilityStatus: profile?.volunteerAvailabilityStatus || 'AVAILABLE',
    transportType: profile?.transportType || '',
    carryingCapacity: profile?.carryingCapacity || '',
    transportAvailability: profile?.transportAvailability || '',
    availability: profile?.availability || '',
    skills: profile?.skills || '',
  }))

  const [loading, setLoading] = useState(true)
  const [pickupsLoading, setPickupsLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [apiErrors, setApiErrors] = useState([])
  const [detailModal, setDetailModal] = useState(null)

  // Stable per-allocation idempotency keys across retries until completed or 409 lost
  const claimKeysRef = useRef({})

  const applySettled = useCallback((results) => {
    const [dRes, pRes, aRes, cpRes, snRes, hRes, nRes, cRes] = results
    if (dRes.status === 'fulfilled') setDashboard(dRes.value)
    if (pRes.status === 'fulfilled') {
      setPickups(pRes.value.pickups || [])
      setVolunteerSummary(pRes.value.volunteerSummary || null)
    }
    if (aRes.status === 'fulfilled') setAssignments(aRes.value.allocations || [])
    if (cpRes.status === 'fulfilled') setCollectionPoints(cpRes.value.collectionPoints || [])
    if (snRes.status === 'fulfilled') setShelterNeeds(snRes.value.shelterNeeds || [])
    if (hRes.status === 'fulfilled') setHistory(hRes.value.history || [])
    if (nRes.status === 'fulfilled') {
      setNotifications(nRes.value.notifications || [])
      setUnreadCount(Number(nRes.value.unreadCount || 0))
    }
    if (cRes?.status === 'fulfilled') setClaims(cRes.value.claims || [])
    setApiErrors(summarizeErrors(results))
  }, [])

  const loadAll = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      fetchVolunteerDashboard(),
      fetchAvailablePickups(pickupFilters),
      fetchVolunteerAssignments(),
      fetchCollectionPoints(cpFilters),
      fetchShelterNeeds(needsFilters),
      fetchVolunteerHistory(),
      fetchNotifications({ limit: 30 }),
      fetchVolunteerClaims({}),
    ])
    applySettled(results)
    setLoading(false)
  }, [applySettled, cpFilters, needsFilters, pickupFilters])

  useEffect(() => {
    let active = true
    Promise.allSettled([
      fetchVolunteerDashboard(),
      fetchAvailablePickups({}),
      fetchVolunteerAssignments(),
      fetchCollectionPoints({}),
      fetchShelterNeeds({}),
      fetchVolunteerHistory(),
      fetchNotifications({ limit: 30 }),
      fetchVolunteerClaims({}),
    ]).then((results) => {
      if (!active) return
      applySettled(results)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [applySettled])

  const runAction = async (id, fn, okText) => {
    setBusyId(id)
    setFeedback(null)
    try {
      await fn()
      setFeedback({ type: 'success', text: okText })
      await loadAll()
      return true
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to complete action.' })
      return false
    } finally {
      setBusyId('')
    }
  }

  const handleClaimPickup = async (allocationId, notes = '') => {
    if (busyId === allocationId) return
    if (!claimKeysRef.current[allocationId]) {
      claimKeysRef.current[allocationId] =
        `volclaim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    }
    const clientRequestId = claimKeysRef.current[allocationId]

    setBusyId(allocationId)
    setFeedback(null)
    try {
      const res = await claimPickupTask(allocationId, { notes, clientRequestId })
      delete claimKeysRef.current[allocationId]
      setFeedback({
        type: 'success',
        text: `Pickup claim submitted (${res.claim?.status || 'PENDING'}). Donor pickup address unlocks once the NGO approves your claim.`,
      })
      await loadAll()
      navigate('/volunteer/claims')
    } catch (err) {
      if (err?.status === 409 || err?.code === 'DUPLICATE_CLAIM' || err?.code === 'TASK_ALREADY_CLAIMED') {
        delete claimKeysRef.current[allocationId]
        setFeedback({
          type: 'error',
          text:
            err?.message ||
            'Claim could not be submitted (already claimed or unavailable). Available pickups have been refreshed.',
        })
        await loadAll()
      } else if (err?.code === 'NETWORK_OR_CORS_ERROR') {
        const check = await fetchVolunteerClaims({}).catch(() => null)
        const alreadyMine = (check?.claims || []).some(
          (c) => c.allocationId === allocationId && ['PENDING', 'APPROVED'].includes(c.status),
        )
        if (alreadyMine) {
          delete claimKeysRef.current[allocationId]
          setFeedback({
            type: 'success',
            text: 'Network response was delayed, but your pickup claim was recorded.',
          })
          await loadAll()
          navigate('/volunteer/claims')
        } else {
          setFeedback({
            type: 'error',
            text: 'Network timeout before confirmation. You can safely retry Submit Claim.',
          })
        }
      } else {
        setFeedback({ type: 'error', text: err?.message || 'Unable to submit pickup claim.' })
      }
    } finally {
      setBusyId('')
    }
  }

  const handleApplyPickupFilters = async (nextFilters) => {
    setPickupsLoading(true)
    try {
      const res = await fetchAvailablePickups(nextFilters)
      setPickups(res.pickups || [])
      setVolunteerSummary(res.volunteerSummary || null)
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to filter pickups.' })
    } finally {
      setPickupsLoading(false)
    }
  }

  const handleInspectDetail = async (allocationId) => {
    try {
      const res = await fetchVolunteerAssignmentDetail(allocationId)
      setDetailModal(res.allocation)
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to load assignment detail.' })
    }
  }

  const handleSaveAvailability = async (e) => {
    e.preventDefault()
    const payload = {
      volunteerAvailabilityStatus: availForm.volunteerAvailabilityStatus,
    }
    if (availForm.transportType.trim()) payload.transportType = availForm.transportType.trim()
    if (availForm.carryingCapacity.trim()) {
      payload.carryingCapacity = availForm.carryingCapacity.trim()
    }
    if (availForm.transportAvailability.trim()) {
      payload.transportAvailability = availForm.transportAvailability.trim()
    }
    if (availForm.availability.trim()) payload.availability = availForm.availability.trim()
    if (availForm.skills.trim()) payload.skills = availForm.skills.trim()

    const ok = await runAction(
      'vol-avail',
      async () => {
        await updateVolunteerAvailability(payload)
        if (refreshProfile) await refreshProfile()
      },
      'Volunteer availability and capabilities updated.',
    )
    return ok
  }

  const meta = SECTION_META[section] || SECTION_META.overview
  const metrics = dashboard?.metrics || {
    availableNearbyCount: pickups.length,
    activeAssignmentsCount: assignments.filter(
      (a) => !['COMPLETED', 'DELIVERED', 'CANCELLED'].includes(a.status),
    ).length,
    pendingCollectionsCount: assignments.filter((a) =>
      ['VOLUNTEER_ASSIGNED', 'PICKUP_SCHEDULED', 'SCHEDULE_CONFIRMED', 'ARRIVING', 'VOLUNTEER_ARRIVED', 'OTP_VERIFIED', 'DELAYED'].includes(
        a.status,
      ),
    ).length,
    deliveriesCompletedCount: history.filter((h) =>
      ['DELIVERED', 'COMPLETED'].includes(h.status),
    ).length,
    availabilityStatus: profile?.volunteerAvailabilityStatus || 'AVAILABLE',
    maxAssignments: 3,
  }

  return (
    <DashboardShell
      title={`${profile?.fullName || 'Volunteer'} — ${meta.titleSuffix}`}
      subtitle={meta.subtitle}
    >
      {apiErrors.length > 0 && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <div className="flex items-start gap-2 font-semibold">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <span>
              Some Volunteer endpoints returned errors ({apiErrors.length}): {apiErrors.join(', ')}.
            </span>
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
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Available Nearby
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-[#1d4ed8]">
                {metrics.availableNearbyCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">Open pickups</div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Active Assignments
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-[var(--wh-ink-primary)]">
                {metrics.activeAssignmentsCount}/{metrics.maxAssignments || 3}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">Current tasks</div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Pending Collections
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-amber-700">
                {metrics.pendingCollectionsCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">Awaiting pickup</div>
            </div>
            <div data-snow className="wh-glass-card rounded-2xl p-4">
              <div className="font-winter-mono text-[10px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Deliveries Completed
              </div>
              <div className="font-winter-display mt-1 text-2xl font-black text-emerald-700">
                {metrics.deliveriesCompletedCount}
              </div>
              <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">Verified drop-offs</div>
            </div>
            <div data-snow className="wh-glass-card col-span-2 rounded-2xl p-4 lg:col-span-1">
              <div className="font-winter-mono text-[10px] font-semibold uppercase text-[var(--wh-ink-muted)]">
                Availability
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span
                  className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase ${
                    metrics.availabilityStatus === 'UNAVAILABLE'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {metrics.availabilityStatus}
                </span>
                <Link
                  to="/volunteer/profile"
                  className="text-[11px] font-semibold text-[#1d4ed8] hover:underline"
                >
                  Change
                </Link>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section data-snow className="wh-glass-strong rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                  Nearby Open Pickups
                </h2>
                <Link
                  to="/volunteer/pickups"
                  className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                >
                  Browse all →
                </Link>
              </div>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
              ) : (dashboard?.nearbyPickups || pickups).length === 0 ? (
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  No unassigned pickups right now. Check Shelter Needs or refresh shortly.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(dashboard?.nearbyPickups || pickups).slice(0, 3).map((p) => (
                    <div
                      key={p.allocationId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3"
                    >
                      <div>
                        <div className="text-xs font-bold text-[var(--wh-ink-primary)]">
                          {p.donationTitle} ({p.allocatedQty || p.requestedQty} {p.donationUnit})
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                          {p.pickupArea || p.city} → {p.ngoName}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          busyId === p.allocationId ||
                          p.myClaimStatus === 'PENDING' ||
                          !p.eligibleToClaim
                        }
                        onClick={() => handleClaimPickup(p.allocationId)}
                        className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        {busyId === p.allocationId
                          ? 'Submitting...'
                          : p.myClaimStatus === 'PENDING'
                            ? 'Claim Pending'
                            : 'Submit Claim'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section data-snow className="wh-glass-strong rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                  Recent Notifications &amp; Activity
                </h2>
                <Link
                  to="/volunteer/notifications"
                  className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                >
                  All alerts →
                </Link>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  No recent volunteer notifications yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {notifications.slice(0, 4).map((n) => (
                    <div
                      key={n.notificationId}
                      className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-3 text-xs"
                    >
                      <div className="font-bold text-[var(--wh-ink-primary)]">{n.title}</div>
                      <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* 2. AVAILABLE PICKUPS */}
      {section === 'pickups' && (
        <VolunteerAvailablePickupsPanel
          pickups={pickups}
          volunteerSummary={volunteerSummary}
          filters={pickupFilters}
          onFiltersChange={setPickupFilters}
          onApplyFilters={handleApplyPickupFilters}
          loading={pickupsLoading || loading}
          busyId={busyId}
          onClaimPickup={handleClaimPickup}
        />
      )}

      {/* 2B. MY CLAIMS */}
      {section === 'claims' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                My Pickup Claims ({claims.length})
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                Pending claims are requests awaiting NGO selection—only APPROVED claims grant assignment &amp; donor pickup address access.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'NOT_SELECTED', 'WITHDRAWN'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setClaimsStatusFilter(st)}
                  className={`font-winter-mono rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                    claimsStatusFilter === st
                      ? 'bg-[#1d4ed8] text-white'
                      : 'border border-[var(--wh-border-ice)] bg-white text-slate-700'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {claims.filter((c) => claimsStatusFilter === 'ALL' || c.status === claimsStatusFilter)
            .length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No claims match this filter yet. Visit Available Pickup Tasks to submit a claim.
            </p>
          ) : (
            <div className="space-y-3">
              {claims
                .filter((c) => claimsStatusFilter === 'ALL' || c.status === claimsStatusFilter)
                .map((c) => (
                  <div
                    key={c.claimId}
                    className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {c.donationTitle || 'Pickup Task'} ({c.quantity} {c.unit})
                        </span>
                        <span className="font-winter-mono rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-800 uppercase">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        Destination: <strong>{c.ngoName || 'Partner Shelter'}</strong>
                        {c.pickupArea || c.city ? ` · Area: ${c.pickupArea || c.city}` : ''}
                        {c.pickupDate ? ` · ${c.pickupDate} (${c.pickupTimeWindow})` : ''}
                      </p>
                      {c.decisionReason && (
                        <p className="text-[11px] text-slate-600">Note: {c.decisionReason}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {c.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={busyId === `withdraw-${c.claimId}`}
                          onClick={() =>
                            runAction(
                              `withdraw-${c.claimId}`,
                              () => withdrawVolunteerClaim(c.claimId),
                              'Pickup claim withdrawn cleanly.',
                            )
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Withdraw Claim
                        </button>
                      )}
                      {c.status === 'APPROVED' && (
                        <Link
                          to="/volunteer/assignments"
                          className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                        >
                          Open Assignment →
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* 3. MY ASSIGNMENTS & 4. PICKUP AND DELIVERY */}
      {(section === 'assignments' || section === 'delivery') && (
        <div className="space-y-4">
          {section === 'delivery' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/80 px-4 py-2.5 text-xs">
              <span className="font-semibold text-[var(--wh-ink-primary)]">
                Explore hub supplies &amp; shelter demand while running deliveries:
              </span>
              <div className="flex gap-3">
                <Link to="/volunteer/collection-points" className="font-semibold text-[#1d4ed8] hover:underline">
                  Collection Points →
                </Link>
                <Link to="/volunteer/shelter-needs" className="font-semibold text-[#1d4ed8] hover:underline">
                  Shelter Needs →
                </Link>
              </div>
            </div>
          )}
          <VolunteerAssignmentsPanel
            tasks={assignments}
            loading={loading}
            busyId={busyId}
            onMarkArriving={(id) =>
              runAction(id, () => markVolunteerArriving(id), 'Marked en route to donor pickup.')
            }
            onMarkArrived={(id) =>
              runAction(id, () => markVolunteerArrived(id), 'Donor and NGO notified of arrival.')
            }
            onVerifyOtp={(id, code) =>
              runAction(
                id,
                () => verifyPickupOtp(id, code),
                'OTP verified! Waiting for donor handover confirmation.',
              )
            }
            onMarkCollected={(id) =>
              runAction(id, () => markItemsCollected(id), 'Items collected and ready for transit.')
            }
            onMarkInTransit={(id) =>
              runAction(id, () => markInTransit(id), 'Delivery marked In Transit to shelter.')
            }
            onMarkDelivered={(id) =>
              runAction(
                id,
                () => markDeliveredToNgo(id),
                'Delivered to NGO! Awaiting shelter receipt confirmation.',
              )
            }
            onReportDelay={(id, reason) =>
              runAction(id, () => reportPickupDelay(id, reason), 'Pickup delay reported.')
            }
            onCancelAssignment={(id, reason) =>
              runAction(
                id,
                () => requestVolunteerCancellation(id, reason),
                'Pre-collection cancellation request sent to NGO for review.',
              )
            }
            onInspectDetail={handleInspectDetail}
          />
        </div>
      )}

      {/* 4. COLLECTION POINTS */}
      {section === 'collection-points' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MapPinned className="h-4 w-4 text-[#1d4ed8]" />
              <div>
                <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                  Collection Points Inventory
                </h2>
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  Area-level donation quantities across cities (private donor street addresses are kept confidential).
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                loadAll()
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={cpFilters.city}
                onChange={(e) => setCpFilters({ ...cpFilters, city: e.target.value })}
                placeholder="Filter city..."
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="wh-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                <Search className="h-3.5 w-3.5" />
                Filter
              </button>
            </form>
          </div>

          {collectionPoints.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No active collection areas matching your filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {collectionPoints.map((cp) => (
                <div
                  key={cp.collectionPointId}
                  className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {cp.areaName}
                    </h3>
                    <span className="font-winter-mono rounded-full bg-blue-50 px-2.5 py-0.5 text-[10.5px] font-bold text-[#1d4ed8]">
                      {cp.openPickupTasksCount} Open Pickups
                    </span>
                  </div>
                  <p className="text-[var(--wh-ink-secondary)]">
                    Categories: {cp.categories?.join(', ') || 'Winter items'}
                  </p>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="font-winter-mono text-[10px] text-slate-500">AVAILABLE</div>
                      <div className="font-bold text-slate-900">{cp.availableQuantity}</div>
                    </div>
                    <div className="rounded-lg bg-blue-50 p-2">
                      <div className="font-winter-mono text-[10px] text-blue-600">RESERVED</div>
                      <div className="font-bold text-[#1d4ed8]">{cp.reservedQuantity}</div>
                    </div>
                    <div className="rounded-lg bg-emerald-50 p-2">
                      <div className="font-winter-mono text-[10px] text-emerald-700">COLLECTED</div>
                      <div className="font-bold text-emerald-800">{cp.collectedQuantity}</div>
                    </div>
                  </div>
                  {cp.pickupAvailabilities?.length > 0 && (
                    <p className="text-[11px] text-slate-600">
                      Availability windows: {cp.pickupAvailabilities.join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. SHELTER NEEDS */}
      {section === 'shelter-needs' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HandHeart className="h-4 w-4 text-[#1d4ed8]" />
              <div>
                <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                  Active Shelter Needs
                </h2>
                <p className="text-xs text-[var(--wh-ink-secondary)]">
                  Urgent winter relief demands from verified NGOs in your network.
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                loadAll()
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={needsFilters.city}
                onChange={(e) => setNeedsFilters({ ...needsFilters, city: e.target.value })}
                placeholder="Filter city..."
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="wh-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                Filter
              </button>
            </form>
          </div>

          {shelterNeeds.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No active shelter requirements match this filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {shelterNeeds.map((n) => (
                <div
                  key={n.requirementId}
                  className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                      {n.category}
                    </span>
                    <span
                      className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        n.urgency === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-800'
                          : n.urgency === 'HIGH'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {n.urgency}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                    {n.itemName} — {n.ngoName}
                  </h3>
                  <p className="text-[var(--wh-ink-secondary)]">
                    <MapPin className="inline h-3.5 w-3.5" /> {n.city} · Needed:{' '}
                    <strong>{n.remainingQuantity}</strong> remaining of {n.requiredQuantity}
                    {n.requiredByDate ? ` · Due by ${n.requiredByDate}` : ''}
                  </p>
                  {n.description && <p className="text-slate-600">{n.description}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. DELIVERY HISTORY */}
      {section === 'history' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              Delivery History
            </h2>
          </div>
          {history.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              Completed and delivered volunteer pickups will appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {history.map((h) => (
                <div
                  key={h.allocationId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--wh-ink-primary)]">
                      {h.donationTitle} ({h.allocatedQty} {h.donationUnit})
                    </div>
                    <p className="text-[var(--wh-ink-secondary)]">
                      Delivered to {h.ngoName} ({h.ngoCity || h.city})
                      {h.deliveredAt ? ` · ${new Date(h.deliveredAt).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <span className="font-winter-mono rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-800 uppercase">
                    {h.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 7. NOTIFICATIONS */}
      {section === 'notifications' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#1d4ed8]" />
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Volunteer Notifications ({unreadCount} unread)
              </h2>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  runAction('notif-all', () => markAllNotificationsRead(), 'All alerts marked read.')
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-xs font-semibold text-[#1d4ed8]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
              No notifications yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.notificationId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                    n.isRead ? 'border-slate-200 bg-white/75' : 'border-blue-200 bg-blue-50/75'
                  }`}
                >
                  <div>
                    <div className="font-bold text-[var(--wh-ink-primary)]">{n.title}</div>
                    <p className="mt-0.5 text-[var(--wh-ink-secondary)]">{n.message}</p>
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

      {/* 8. VOLUNTEER PROFILE & AVAILABILITY */}
      {section === 'profile' && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Volunteer Dispatch Availability &amp; Transport
              </h2>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                Update your availability status and vehicle details directly via backend controls.
              </p>
            </div>
            <Link
              to="/profile"
              className="rounded-xl border border-[var(--wh-border-ice)] bg-white px-3.5 py-2 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-50"
            >
              Edit Contact &amp; Full Profile →
            </Link>
          </div>

          <form onSubmit={handleSaveAvailability} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Availability Status
                </label>
                <select
                  value={availForm.volunteerAvailabilityStatus}
                  onChange={(e) =>
                    setAvailForm({ ...availForm, volunteerAvailabilityStatus: e.target.value })
                  }
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="AVAILABLE">AVAILABLE — Open for Pickups</option>
                  <option value="BUSY">BUSY — Limited Capacity</option>
                  <option value="UNAVAILABLE">UNAVAILABLE — Paused</option>
                </select>
              </div>
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Transport Type
                </label>
                <input
                  type="text"
                  value={availForm.transportType}
                  onChange={(e) => setAvailForm({ ...availForm, transportType: e.target.value })}
                  placeholder="Car, Van, Bike..."
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Carrying Capacity
                </label>
                <input
                  type="text"
                  value={availForm.carryingCapacity}
                  onChange={(e) =>
                    setAvailForm({ ...availForm, carryingCapacity: e.target.value })
                  }
                  placeholder="e.g. 25 kg / 15 blankets"
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Schedule Availability
                </label>
                <input
                  type="text"
                  value={availForm.availability}
                  onChange={(e) => setAvailForm({ ...availForm, availability: e.target.value })}
                  placeholder="Weekends, Evenings..."
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Transport Notes
                </label>
                <input
                  type="text"
                  value={availForm.transportAvailability}
                  onChange={(e) =>
                    setAvailForm({ ...availForm, transportAvailability: e.target.value })
                  }
                  placeholder="Hatchback with folding seats..."
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="font-winter-mono mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                  Skills
                </label>
                <input
                  type="text"
                  value={availForm.skills}
                  onChange={(e) => setAvailForm({ ...availForm, skills: e.target.value })}
                  placeholder="Sorting, Heavy lifting..."
                  className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyId === 'vol-avail'}
              className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {busyId === 'vol-avail' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Availability
            </button>
          </form>
        </section>
      )}

      {/* Assignment Detail Modal */}
      {detailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="wh-glass-strong max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 shadow-2xl space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-[#1d4ed8]" />
                <h3 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                  {detailModal.donationTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                aria-label="Close details"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--wh-ink-secondary)]">
              Status: <strong>{detailModal.status}</strong> · Qty: {detailModal.allocatedQty}{' '}
              {detailModal.donationUnit} · Version #{detailModal.assignmentVersion ?? 1}
            </p>
            <div className="rounded-xl bg-white/80 p-3 text-xs space-y-1">
              <div>
                <strong>Pickup:</strong> {detailModal.pickupAddress || detailModal.city}
              </div>
              <div>
                <strong>Deliver To:</strong> {detailModal.ngoName} ({detailModal.ngoAddress || detailModal.ngoCity})
              </div>
              {detailModal.pickupInstructions && (
                <div>
                  <strong>Instructions:</strong> {detailModal.pickupInstructions}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  )
}
