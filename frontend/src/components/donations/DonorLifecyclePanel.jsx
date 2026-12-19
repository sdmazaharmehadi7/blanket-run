import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Ban,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  Truck,
} from 'lucide-react'
import {
  cancelAllocationPickup,
  confirmDonorHandover,
  confirmPickupSchedule,
  fetchDonationTracking,
  generatePickupOtp,
} from '../../api/allocationsApi'
import { DonationTrackingTimeline } from './DonationTrackingTimeline'

function badgeStyle(status) {
  if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-800'
  if (status === 'CANCELLED' || status === 'REJECTED') return 'bg-rose-100 text-rose-800'
  if (status === 'DELAYED') return 'bg-amber-100 text-amber-800'
  return 'bg-blue-100 text-blue-800'
}

export function DonorLifecyclePanel({
  donations = [],
  allocations = [],
  loading = false,
  onChanged,
}) {
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [cancelTarget, setCancelTarget] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [otpByAllocation, setOtpByAllocation] = useState({})
  const [copiedId, setCopiedId] = useState('')

  const [selectedDonationId, setSelectedDonationId] = useState('')
  const [trackingResult, setTrackingResult] = useState(null)

  const activeDonationId =
    selectedDonationId && donations.some((d) => d.donationId === selectedDonationId)
      ? selectedDonationId
      : donations[0]?.donationId || ''

  useEffect(() => {
    if (!activeDonationId) return
    let active = true
    fetchDonationTracking(activeDonationId)
      .then((data) => {
        if (active) setTrackingResult({ donationId: activeDonationId, data, error: '' })
      })
      .catch((err) => {
        if (active) {
          setTrackingResult({
            donationId: activeDonationId,
            data: null,
            error: err?.message || 'Unable to load tracking timeline.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [activeDonationId, allocations])

  const trackingLoading =
    Boolean(activeDonationId) && trackingResult?.donationId !== activeDonationId
  const tracking =
    trackingResult?.donationId === activeDonationId ? trackingResult.data : null
  const trackingError =
    trackingResult?.donationId === activeDonationId ? trackingResult.error : ''

  const acceptedAllocations = allocations.filter(
    (a) => a.status !== 'REQUESTED' && a.status !== 'REJECTED',
  )
  const donationsById = Object.fromEntries(donations.map((d) => [d.donationId, d]))

  const runAction = async (id, fn, successText) => {
    setBusyId(id)
    setFeedback(null)
    try {
      const res = await fn()
      setFeedback({ type: 'success', text: successText })
      if (onChanged) await onChanged()
      if (activeDonationId) {
        const refreshed = await fetchDonationTracking(activeDonationId).catch(() => null)
        if (refreshed) {
          setTrackingResult({ donationId: activeDonationId, data: refreshed, error: '' })
        }
      }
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

  const handleGenerateOtp = async (allocationId) => {
    const res = await runAction(
      allocationId,
      () => generatePickupOtp(allocationId),
      'Single-use pickup OTP issued. Share it only with the arriving volunteer.',
    )
    if (res?.pickupOtp) {
      setOtpByAllocation((prev) => ({ ...prev, [allocationId]: res }))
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
      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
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

      {/* 1. NGO Accepted Allocations (Read-only visibility for Donor) */}
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              NGO Accepted Allocations
            </h2>
            <p className="text-xs text-[var(--wh-ink-secondary)]">
              Verified NGOs match and accept available donations directly. Track which shelters received your items.
            </p>
          </div>
          <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
            {acceptedAllocations.length} Allocations
          </span>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
            Loading NGO allocations...
          </div>
        ) : acceptedAllocations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/60 p-4 text-center text-xs text-[var(--wh-ink-secondary)]">
            No NGO allocations yet. Verified NGOs can match and accept your available donations directly.
          </p>
        ) : (
          <div className="space-y-3">
            {acceptedAllocations.map((alloc) => {
              const don = donationsById[alloc.donationId]
              const remainingQty = don?.quantityAvailable ?? 0
              return (
                <div
                  key={alloc.allocationId}
                  className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#1d4ed8]" />
                        <span className="text-sm font-bold text-[var(--wh-ink-primary)]">
                          {alloc.ngoName}
                        </span>
                        {alloc.ngoOrgRegId && (
                          <span className="font-winter-mono rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                            Reg: {alloc.ngoOrgRegId}
                          </span>
                        )}
                        <span
                          className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeStyle(alloc.status)}`}
                        >
                          {alloc.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        For <strong>{alloc.donationTitle}</strong> · Accepted{' '}
                        <strong>
                          {alloc.allocatedQty || alloc.requestedQty} {alloc.donationUnit}
                        </strong>
                        {don ? ` · Remaining unallocated: ${remainingQty} ${don.unit || 'pieces'}` : ''}{' '}
                        · {alloc.ngoCity || alloc.city} ·{' '}
                        {alloc.createdAt ? new Date(alloc.createdAt).toLocaleString() : ''}
                      </p>
                      {alloc.ngoContactPerson && (
                        <p className="text-[11px] text-slate-600">
                          Contact: {alloc.ngoContactPerson}
                          {alloc.ngoPhone ? ` (${alloc.ngoPhone})` : ''}
                        </p>
                      )}
                      {alloc.message && (
                        <p className="rounded-lg bg-blue-50/70 px-3 py-2 text-xs text-[var(--wh-ink-primary)]">
                          &ldquo;{alloc.message}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 2. Accepted Pickups, Volunteer, Schedule & Secure OTP */}
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
            Volunteer Assignment, Pickup Schedule &amp; Secure OTP
          </h2>
          <p className="text-xs text-[var(--wh-ink-secondary)]">
            Confirm pickup schedules, issue your single-use pickup OTP, and confirm physical handover.
          </p>
        </div>

        {acceptedAllocations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/60 p-4 text-center text-xs text-[var(--wh-ink-secondary)]">
            Assigned volunteers, pickup schedules, and OTP controls will appear once an NGO accepts your donation.
          </p>
        ) : (
          <div className="space-y-4">
            {acceptedAllocations.map((alloc) => {
              const isBusy = busyId === alloc.allocationId
              const otpInfo = otpByAllocation[alloc.allocationId]
              const otpEligible =
                alloc.status === 'SCHEDULE_CONFIRMED' || alloc.status === 'VOLUNTEER_ARRIVED'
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
                  className="rounded-xl border border-[var(--wh-border-ice)] bg-white/85 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {alloc.donationTitle}
                        </span>
                        <span
                          className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeStyle(alloc.status)}`}
                        >
                          {alloc.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
                        Accepted NGO: <strong>{alloc.ngoName}</strong> ({alloc.allocatedQty || alloc.requestedQty}{' '}
                        {alloc.donationUnit}) · Drop-off: {alloc.ngoAddress || alloc.ngoCity}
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

                  {/* Volunteer & Schedule Summary */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs">
                      <div className="font-winter-mono mb-1 flex items-center gap-1.5 text-[10.5px] font-bold text-slate-600 uppercase">
                        <Truck className="h-3.5 w-3.5 text-[#1d4ed8]" />
                        Assigned Volunteer ({alloc.assignmentStatus})
                      </div>
                      {alloc.volunteerId ? (
                        <p className="text-[var(--wh-ink-primary)]">
                          <strong>{alloc.volunteerName}</strong>
                          {alloc.volunteerVehicle ? ` · ${alloc.volunteerVehicle}` : ''}
                          {alloc.volunteerPhone ? ` · Phone: ${alloc.volunteerPhone}` : ''}
                        </p>
                      ) : (
                        <p className="text-slate-500">
                          Awaiting NGO approval of submitted volunteer claims.
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs">
                      <div className="font-winter-mono mb-1 flex items-center gap-1.5 text-[10.5px] font-bold text-slate-600 uppercase">
                        <Calendar className="h-3.5 w-3.5 text-[#1d4ed8]" />
                        Pickup Schedule ({alloc.scheduleStatus})
                      </div>
                      {alloc.pickupDate ? (
                        <div>
                          <p className="text-[var(--wh-ink-primary)]">
                            <strong>{alloc.pickupDate}</strong> · {alloc.pickupTimeWindow}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            Address: {alloc.pickupAddress}
                            {alloc.pickupInstructions ? ` · Notes: ${alloc.pickupInstructions}` : ''}
                          </p>
                        </div>
                      ) : (
                        <p className="text-slate-500">Awaiting proposed pickup date and time.</p>
                      )}
                      {alloc.delayReason && (
                        <p className="mt-1 text-[11px] font-semibold text-amber-800">
                          Delay note: {alloc.delayReason}
                        </p>
                      )}
                      {alloc.cancelReason && (
                        <p className="mt-1 text-[11px] font-semibold text-rose-800">
                          Cancelled: {alloc.cancelReason}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* OTP Box (visible ONLY to authenticated Donor when eligible) */}
                  {otpEligible && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-indigo-950">
                          <KeyRound className="h-4 w-4 text-indigo-700" />
                          <span>Secure Single-Use Pickup OTP</span>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleGenerateOtp(alloc.allocationId)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {alloc.otpState?.issued || otpInfo
                            ? 'Regenerate OTP'
                            : 'Generate Pickup OTP'}
                        </button>
                      </div>

                      {otpInfo ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
                          <div>
                            <span className="font-winter-mono text-lg font-black tracking-[0.25em] text-indigo-950">
                              {otpInfo.pickupOtp}
                            </span>
                            <p className="text-[11px] text-slate-600">
                              Expires at {new Date(otpInfo.expiresAt).toLocaleTimeString()} · Share verbally only with the arriving volunteer.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyOtp(alloc.allocationId, otpInfo.pickupOtp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800"
                          >
                            <Copy className="h-3 w-3" />
                            {copiedId === alloc.allocationId ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-indigo-900">
                          {alloc.otpState?.issued
                            ? `An active OTP hash was issued (${alloc.otpState.attempts}/${alloc.otpState.maxAttempts} attempts used). Click Regenerate OTP if you refreshed or need a new code.`
                            : 'Click Generate Pickup OTP when the volunteer is ready to collect your donation.'}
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
                            'Pickup schedule confirmed. You can now generate a pickup OTP.',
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
                        className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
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
      </section>

      {/* 3. Donation Tracking Timeline */}
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              Donation Tracking Timeline
            </h2>
            <p className="text-xs text-[var(--wh-ink-secondary)]">
              Follow every verified milestone from donation submission to NGO completion.
            </p>
          </div>
          {donations.length > 0 && (
            <select
              aria-label="Select donation to track"
              value={activeDonationId}
              onChange={(e) => {
                setSelectedDonationId(e.target.value)
              }}
              className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-2 text-xs font-semibold text-[var(--wh-ink-primary)]"
            >
              {donations.map((d) => (
                <option key={d.donationId} value={d.donationId}>
                  {d.title} ({d.status})
                </option>
              ))}
            </select>
          )}
        </div>

        {donations.length === 0 ? (
          <p className="text-xs text-[var(--wh-ink-secondary)]">
            Create a donation above to see its live 10-stage tracking timeline.
          </p>
        ) : trackingLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-[var(--wh-ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
            Loading tracking timeline...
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
          <DonationTrackingTimeline tracking={activeDonationId ? tracking : null} />
        )}
      </section>
    </div>
  )
}
