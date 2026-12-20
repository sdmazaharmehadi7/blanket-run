import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MapPin,
  Package,
  Truck,
  UserCheck,
} from 'lucide-react'
import {
  cancelAllocationPickup,
  confirmDonorHandover,
  confirmPickupSchedule,
  fetchDonationTracking,
} from '../../api/allocationsApi'
import { invalidateAfterDonorLifecycleAction } from '../../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'
import {
  DataField,
  EmptyState,
  ErrorState,
  FeedbackBanner,
  InformationCard,
  LoadingState,
  SectionHeader,
  StatusBadge,
} from '../ui/UiPrimitives'
import { DonationTrackingTimeline } from './DonationTrackingTimeline'

export function DonorLifecyclePanel({
  donations = [],
  allocations = [],
  loading = false,
  initialDonationId = '',
  onChanged,
}) {
  const qc = useQueryClient()
  const { userId, enabled } = useAuthCacheScope()
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [cancelTarget, setCancelTarget] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [copiedId, setCopiedId] = useState('')

  const [selectedDonationId, setSelectedDonationId] = useState(initialDonationId)
  const timelineSectionRef = useRef(null)
  const hasScrolledToTimelineRef = useRef(false)

  const activeDonationId =
    selectedDonationId && donations.some((d) => d.donationId === selectedDonationId)
      ? selectedDonationId
      : donations[0]?.donationId || ''

  const trackingQuery = useQuery({
    queryKey: queryKeys.tracking(userId, 'DONOR', activeDonationId),
    queryFn: () => fetchDonationTracking(activeDonationId),
    enabled: Boolean(enabled && activeDonationId),
    staleTime: CACHE_POLICIES.TRACKING,
  })

  const trackingLoading = Boolean(activeDonationId) && trackingQuery.isPending && !trackingQuery.data
  const tracking = trackingQuery.data || null
  const trackingError = trackingQuery.error?.message || ''

  const acceptedAllocations = allocations.filter(
    (a) => a.status !== 'REQUESTED' && a.status !== 'REJECTED',
  )
  const donationsById = Object.fromEntries(donations.map((d) => [d.donationId, d]))

  useEffect(() => {
    hasScrolledToTimelineRef.current = false
  }, [initialDonationId])

  useEffect(() => {
    if (!initialDonationId || loading || trackingLoading || hasScrolledToTimelineRef.current) return
    hasScrolledToTimelineRef.current = true
    const rafId = requestAnimationFrame(() => {
      timelineSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => cancelAnimationFrame(rafId)
  }, [initialDonationId, loading, trackingLoading])

  const runAction = async (id, fn, successText, donationId = '') => {
    setBusyId(id)
    setFeedback(null)
    try {
      const res = await fn()
      setFeedback({ type: 'success', text: successText })
      await invalidateAfterDonorLifecycleAction(qc, userId, donationId || activeDonationId)
      if (onChanged) await onChanged()
      return res
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Action failed. Please try again.',
      })
      return null
    } finally {
      setBusyId('')
    }
  }

  const handleCopyOtp = async (allocationId, code) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedId(allocationId)
      setTimeout(() => setCopiedId(''), 2000)
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  return (
    <div className="mt-6 space-y-6">
      <FeedbackBanner feedback={feedback} />

      {/* 1. NGO Accepted Allocations (Read-only visibility for Donor) */}
      <InformationCard className="space-y-4">
        <SectionHeader
          icon={Building2}
          title="NGO Accepted Allocations"
          subtitle="Verified NGOs match and accept available donations directly. Inspect allocated quantities and shelter recipients below."
          badge={
            <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
              {acceptedAllocations.length} Allocations
            </span>
          }
        />

        {loading ? (
          <LoadingState message="Loading NGO allocations..." />
        ) : acceptedAllocations.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No NGO allocations yet"
            description="Verified NGOs can match and accept your available donations directly."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="NGO accepted allocations list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-3"
          >
            {acceptedAllocations.map((alloc) => {
              const don = donationsById[alloc.donationId]
              const remainingQty = don?.quantityAvailable ?? 0
              const acceptedQty = alloc.allocatedQty || alloc.requestedQty || 0
              return (
                <div
                  key={alloc.allocationId}
                  className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#1d4ed8]" />
                        <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {alloc.ngoName}
                        </span>
                        {alloc.ngoOrgRegId && (
                          <span className="font-winter-mono rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                            Reg: {alloc.ngoOrgRegId}
                          </span>
                        )}
                        <StatusBadge status={alloc.status} />
                      </div>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        Donation: <strong>{alloc.donationTitle}</strong>
                        {alloc.createdAt
                          ? ` · Accepted ${new Date(alloc.createdAt).toLocaleString()}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <DataField
                      icon={Package}
                      label="Accepted Quantity"
                      value={`${acceptedQty} ${alloc.donationUnit}`}
                      hint={
                        alloc.status === 'COMPLETED'
                          ? `Delivered: ${alloc.deliveredQty ?? acceptedQty} ${alloc.donationUnit}`
                          : don
                            ? `Remaining unallocated: ${remainingQty} ${don.unit || 'pieces'}`
                            : undefined
                      }
                    />
                    <DataField
                      icon={MapPin}
                      label="Shelter Location"
                      value={alloc.ngoCity || alloc.city || '—'}
                      hint={alloc.ngoAddress || undefined}
                    />
                    <DataField
                      icon={UserCheck}
                      label="NGO Contact"
                      value={alloc.ngoContactPerson || alloc.ngoName}
                      hint={alloc.ngoPhone || undefined}
                    />
                    <DataField
                      icon={Calendar}
                      label="Schedule State"
                      value={
                        alloc.pickupDate
                          ? `${alloc.pickupDate} (${alloc.pickupTimeWindow})`
                          : 'Not scheduled yet'
                      }
                      hint={`Schedule: ${alloc.scheduleStatus || 'NOT_SCHEDULED'}`}
                    />
                  </dl>

                  {alloc.message && (
                    <p className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-xs text-[var(--wh-ink-primary)]">
                      Shelter note: &ldquo;{alloc.message}&rdquo;
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </InformationCard>

      {/* 2. Accepted Pickups, Volunteer, Schedule & Secure OTP */}
      <InformationCard className="space-y-4">
        <SectionHeader
          icon={Truck}
          title="Volunteer Assignment, Pickup Schedule & Secure OTP"
          subtitle="Confirm pickup schedules, disclose your single-use pickup OTP only to the arriving volunteer, and confirm physical handover."
        />

        {acceptedAllocations.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No active pickup handovers"
            description="Assigned volunteers, pickup schedules, and OTP controls will appear once an NGO accepts your donation."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Pickup handovers and OTP controls list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-4"
          >
            {acceptedAllocations.map((alloc) => {
              const isBusy = busyId === alloc.allocationId
              const otpActive = Boolean(alloc.otpState?.donorOtp)
              const otpVerified =
                Boolean(alloc.otpState?.verified) ||
                ['OTP_VERIFIED', 'COLLECTED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(
                  alloc.status,
                )
              const pickupCompleted = ['COLLECTED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(
                alloc.status,
              )
              const awaitingOtpRequest =
                Boolean(alloc.volunteerId) &&
                !alloc.otpState?.requested &&
                !otpVerified &&
                !['CANCELLED', 'REJECTED'].includes(alloc.status)
              const canCancel = [
                'ACCEPTED',
                'VOLUNTEER_ASSIGNED',
                'PICKUP_SCHEDULED',
                'SCHEDULE_CONFIRMED',
                'DELAYED',
                'VOLUNTEER_ARRIVED',
              ].includes(alloc.status)

              return (
                <div
                  key={alloc.allocationId}
                  className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {alloc.donationTitle}
                        </span>
                        <StatusBadge status={alloc.status} />
                      </div>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        Accepted NGO: <strong>{alloc.ngoName}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedDonationId(alloc.donationId)}
                      className="font-winter-mono rounded-lg border border-[var(--wh-border-ice)] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1d4ed8] hover:bg-blue-50"
                    >
                      View timeline
                    </button>
                  </div>

                  {/* Structured Volunteer & Schedule Summary */}
                  <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <DataField
                      icon={Package}
                      label="Shipment Quantity"
                      value={`Accepted: ${alloc.allocatedQty || alloc.requestedQty} ${alloc.donationUnit}`}
                      hint={
                        alloc.status === 'COMPLETED'
                          ? `Delivered: ${alloc.deliveredQty ?? alloc.allocatedQty} ${alloc.donationUnit}`
                          : `Drop-off: ${alloc.ngoCity || alloc.ngoAddress}`
                      }
                    />
                    <DataField
                      icon={UserCheck}
                      label={`Volunteer (${alloc.assignmentStatus || 'UNASSIGNED'})`}
                      value={
                        alloc.volunteerId
                          ? alloc.volunteerName
                          : 'Awaiting NGO claim approval'
                      }
                      hint={
                        alloc.volunteerId
                          ? [alloc.volunteerVehicle, alloc.volunteerPhone]
                            .filter(Boolean)
                            .join(' · ') || 'Approved assignee'
                          : undefined
                      }
                    />
                    <DataField
                      icon={Calendar}
                      label="Pickup Date & Window"
                      value={
                        alloc.pickupDate
                          ? `${alloc.pickupDate} · ${alloc.pickupTimeWindow}`
                          : 'Awaiting schedule proposal'
                      }
                      hint={`Schedule status: ${alloc.scheduleStatus || 'NOT_SCHEDULED'}`}
                    />
                    <DataField
                      icon={MapPin}
                      label="Pickup Address"
                      value={alloc.pickupAddress || alloc.city || '—'}
                      hint={alloc.pickupInstructions || undefined}
                    />
                  </dl>

                  {alloc.delayReason && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                      <strong>Delay note:</strong> {alloc.delayReason}
                    </p>
                  )}
                  {alloc.cancelReason && (
                    <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
                      <strong>Cancelled:</strong> {alloc.cancelReason}
                    </p>
                  )}

                  {/* Secure Donor Pickup Verification Section (Volunteer-requested OTP only) */}
                  {awaitingOtpRequest && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950">
                      <div className="flex items-center gap-2 font-semibold">
                        <Truck className="h-4 w-4 text-[#1d4ed8]" />
                        <span>
                          {alloc.status === 'VOLUNTEER_ARRIVED'
                            ? 'Volunteer arrived — awaiting Pickup OTP request'
                            : 'Waiting for volunteer to arrive'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">
                        {alloc.status === 'PICKUP_SCHEDULED'
                          ? 'Click Confirm Pickup Schedule below. The OTP will appear here once your assigned volunteer requests pickup verification in person.'
                          : 'For security, your 6-digit Pickup OTP is generated only when the assigned volunteer requests it upon arrival.'}
                      </p>
                    </div>
                  )}

                  {(alloc.otpState?.requested || otpVerified) && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-indigo-950">
                          <KeyRound className="h-4 w-4 text-indigo-700" />
                          <span>Pickup Verification OTP</span>
                        </div>
                        <span
                          className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${pickupCompleted
                            ? 'bg-emerald-100 text-emerald-800'
                            : otpVerified
                              ? 'bg-indigo-100 text-indigo-800'
                              : otpActive
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                        >
                          {pickupCompleted
                            ? `Pickup Completed (${alloc.status})`
                            : otpVerified
                              ? 'OTP Verified — Handover Ready'
                              : otpActive
                                ? 'OTP Requested by Volunteer'
                                : 'OTP Expired / Locked'}
                        </span>
                      </div>

                      {otpActive ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
                          <div>
                            <span className="font-winter-mono text-lg font-black tracking-[0.25em] text-indigo-950">
                              {alloc.otpState.donorOtp}
                            </span>
                            <p className="text-[11px] text-slate-600">
                              Expires at {new Date(alloc.otpState.expiresAt).toLocaleTimeString()} (5 min TTL) ·{' '}
                              {alloc.otpState.attempts}/{alloc.otpState.maxAttempts} attempts used · Share verbally only with the arriving volunteer.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyOtp(alloc.allocationId, alloc.otpState.donorOtp)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800"
                          >
                            <Copy className="h-3 w-3" />
                            {copiedId === alloc.allocationId ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      ) : otpVerified ? (
                        <p className="mt-1.5 text-[11px] text-emerald-900">
                          {pickupCompleted
                            ? 'OTP verified and items collected by volunteer.'
                            : `OTP verified${alloc.otpState?.verifiedAt ? ` at ${new Date(alloc.otpState.verifiedAt).toLocaleTimeString()}` : ''}. Volunteer can now confirm collection.`}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-rose-800">
                          Previous OTP expired or reached maximum attempts ({alloc.otpState?.attempts || 0}/
                          {alloc.otpState?.maxAttempts || 5}). Ask the volunteer to click Request Pickup OTP again.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Donor Coordination Action Bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    {alloc.status === 'PICKUP_SCHEDULED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(
                            alloc.allocationId,
                            () => confirmPickupSchedule(alloc.allocationId),
                            'Pickup schedule confirmed.',
                          )
                        }
                        className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Confirm Pickup Schedule
                      </button>
                    )}

                    {alloc.status === 'OTP_VERIFIED' && !alloc.donorHandoverConfirmedAt && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(
                            alloc.allocationId,
                            () => confirmDonorHandover(alloc.allocationId),
                            'Handover confirmed! Volunteer can now mark items collected.',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm Handover to Volunteer
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setCancelTarget(alloc.allocationId)
                          setCancelReason('')
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Cancel Pickup
                      </button>
                    )}
                  </div>

                  {cancelTarget === alloc.allocationId && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5">
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Reason for cancelling pickup..."
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:min-w-[200px] sm:flex-1"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          await runAction(
                            alloc.allocationId,
                            () => cancelAllocationPickup(alloc.allocationId, cancelReason),
                            'Pickup cancelled and donation quantity restored.',
                          )
                          setCancelTarget('')
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget('')}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Back
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </InformationCard>

      {/* 3. Donation Tracking Timeline */}
      <div
        id="donation-tracking-timeline"
        ref={timelineSectionRef}
        className="scroll-mt-4"
      >
        <InformationCard className="space-y-4">
        <SectionHeader
          icon={Package}
          title="Donation Tracking Timeline"
          subtitle="Follow every verified milestone from donation submission to NGO completion."
          action={
            donations.length > 0 && (
              <select
                aria-label="Select donation to track"
                value={activeDonationId}
                onChange={(e) => {
                  setSelectedDonationId(e.target.value)
                }}
                className="w-full max-w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] sm:w-auto sm:max-w-[300px]"
              >
                {donations.map((d) => (
                  <option key={d.donationId} value={d.donationId}>
                    {d.title} ({d.status})
                  </option>
                ))}
              </select>
            )
          }
        />

        {donations.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No donations to track"
            description="Create a donation above to see its live 9-stage tracking timeline."
          />
        ) : trackingLoading ? (
          <LoadingState message="Loading tracking timeline..." />
        ) : trackingError ? (
          <ErrorState message={trackingError} onRetry={onChanged} />
        ) : (
          <DonationTrackingTimeline tracking={activeDonationId ? tracking : null} />
        )}
        </InformationCard>
      </div>
    </div>
  )
}
