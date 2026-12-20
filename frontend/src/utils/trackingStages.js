export const TRACKING_STAGE_DEFS = [
  { step: 1, key: 'DONATION_SUBMITTED', shortLabel: 'Submitted', label: 'Donation submitted' },
  { step: 2, key: 'NGO_ACCEPTED', shortLabel: 'Accepted', label: 'NGO matched & accepted' },
  { step: 3, key: 'VOLUNTEER_ASSIGNED', shortLabel: 'Assigned', label: 'Volunteer assigned' },
  { step: 4, key: 'PICKUP_SCHEDULED', shortLabel: 'Scheduled', label: 'Pickup scheduled' },
  { step: 5, key: 'VOLUNTEER_ARRIVED', shortLabel: 'Arrived', label: 'Volunteer arrived' },
  { step: 6, key: 'OTP_VERIFIED', shortLabel: 'OTP Verified', label: 'OTP verified' },
  { step: 7, key: 'ITEMS_COLLECTED', shortLabel: 'Collected', label: 'Items collected' },
  { step: 8, key: 'DELIVERED_TO_NGO', shortLabel: 'Delivered', label: 'Delivered to NGO' },
  { step: 9, key: 'DONATION_COMPLETED', shortLabel: 'Completed', label: 'Donation completed' },
]

function getStageTimestamp(events, types) {
  const match = events.find((e) => types.includes(e.eventType))
  return match?.timestamp || ''
}

export function computeTrackingProgress(donation, activeAlloc, scopedEvents = []) {
  const donCancelled = donation?.status === 'CANCELLED'
  const allocStatus = String(activeAlloc?.status || '').toUpperCase()
  const assignStatus = String(activeAlloc?.assignmentStatus || '').toUpperCase()
  const schedStatus = String(activeAlloc?.scheduleStatus || '').toUpperCase()

  const isCancelled = donCancelled || allocStatus === 'CANCELLED'
  const isRejected = allocStatus === 'REJECTED'
  const isReopened = assignStatus === 'REASSIGNMENT_REQUIRED'
  const isDelayed = allocStatus === 'DELAYED'

  const byTypes = new Set(scopedEvents.map((e) => e.eventType))

  const hasAccepted =
    Boolean(activeAlloc) && !['REQUESTED', 'REJECTED'].includes(allocStatus)
  const hasVolunteer =
    Boolean(activeAlloc?.volunteerId) && !isReopened && assignStatus !== 'UNASSIGNED'
  const hasSchedule =
    Boolean(activeAlloc?.pickupDate) ||
    ['PROPOSED', 'CONFIRMED'].includes(schedStatus) ||
    byTypes.has('PICKUP_SCHEDULED') ||
    byTypes.has('PICKUP_RESCHEDULED') ||
    byTypes.has('SCHEDULE_CONFIRMED')

  const reachedDelivered =
    ['DELIVERED', 'COMPLETED'].includes(allocStatus) ||
    Boolean(activeAlloc?.deliveredAt) ||
    byTypes.has('DELIVERED_TO_NGO')
  const reachedCollected =
    ['COLLECTED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(allocStatus) ||
    Boolean(activeAlloc?.collectedAt) ||
    byTypes.has('ITEMS_COLLECTED')
  const reachedOtp =
    Boolean(activeAlloc?.otpState?.verified) ||
    Boolean(activeAlloc?.otpVerifiedAt) ||
    ['OTP_VERIFIED', 'COLLECTED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(allocStatus) ||
    byTypes.has('OTP_VERIFIED')
  const reachedArrived =
    Boolean(activeAlloc?.arrivedAt) ||
    [
      'VOLUNTEER_ARRIVED',
      'OTP_VERIFIED',
      'COLLECTED',
      'IN_TRANSIT',
      'DELIVERED',
      'COMPLETED',
    ].includes(allocStatus) ||
    byTypes.has('VOLUNTEER_ARRIVED')
  const reachedCompleted =
    allocStatus === 'COMPLETED' ||
    Boolean(activeAlloc?.completedAt) ||
    byTypes.has('DONATION_COMPLETED')

  const doneFlags = {
    DONATION_SUBMITTED: Boolean(donation?.donationId),
    NGO_ACCEPTED: hasAccepted,
    VOLUNTEER_ASSIGNED: hasVolunteer,
    PICKUP_SCHEDULED: hasSchedule,
    VOLUNTEER_ARRIVED: reachedArrived,
    OTP_VERIFIED: reachedOtp,
    ITEMS_COLLECTED: reachedCollected,
    DELIVERED_TO_NGO: reachedDelivered,
    DONATION_COMPLETED: reachedCompleted,
  }

  const timestamps = {
    DONATION_SUBMITTED:
      donation?.createdAt || getStageTimestamp(scopedEvents, ['DONATION_SUBMITTED']),
    NGO_ACCEPTED:
      activeAlloc?.createdAt || getStageTimestamp(scopedEvents, ['NGO_ACCEPTED']),
    VOLUNTEER_ASSIGNED: hasVolunteer
      ? getStageTimestamp(scopedEvents, ['VOLUNTEER_ASSIGNED', 'VOLUNTEER_TASK_ASSIGNED'])
      : '',
    PICKUP_SCHEDULED: hasSchedule
      ? getStageTimestamp(scopedEvents, [
          'SCHEDULE_CONFIRMED',
          'PICKUP_SCHEDULED',
          'PICKUP_RESCHEDULED',
        ])
      : '',
    VOLUNTEER_ARRIVED:
      activeAlloc?.arrivedAt || getStageTimestamp(scopedEvents, ['VOLUNTEER_ARRIVED']),
    OTP_VERIFIED:
      activeAlloc?.otpVerifiedAt ||
      activeAlloc?.otpState?.verifiedAt ||
      getStageTimestamp(scopedEvents, ['OTP_VERIFIED']),
    ITEMS_COLLECTED:
      activeAlloc?.collectedAt || getStageTimestamp(scopedEvents, ['ITEMS_COLLECTED']),
    DELIVERED_TO_NGO:
      activeAlloc?.deliveredAt || getStageTimestamp(scopedEvents, ['DELIVERED_TO_NGO']),
    DONATION_COMPLETED:
      activeAlloc?.completedAt || getStageTimestamp(scopedEvents, ['DONATION_COMPLETED']),
  }

  const notes = {
    DONATION_SUBMITTED: donation?.title
      ? `${donation.quantity} ${donation.unit} listed in ${donation.city}`
      : '',
    NGO_ACCEPTED: hasAccepted
      ? `${activeAlloc.ngoName} accepted ${activeAlloc.allocatedQty || activeAlloc.requestedQty} ${activeAlloc.donationUnit}`
      : 'Waiting for NGO match & acceptance',
    VOLUNTEER_ASSIGNED: isReopened
      ? 'Reopened for new volunteer claims'
      : hasVolunteer
        ? `${activeAlloc.volunteerName}${activeAlloc.volunteerVehicle ? ` (${activeAlloc.volunteerVehicle})` : ''}`
        : 'Pending volunteer claim approval',
    PICKUP_SCHEDULED: hasSchedule
      ? `${activeAlloc.pickupDate || 'Date set'}${activeAlloc.pickupTimeWindow ? ` (${activeAlloc.pickupTimeWindow})` : ''} · Schedule: ${schedStatus || 'PROPOSED'}`
      : 'Awaiting pickup schedule proposal',
    VOLUNTEER_ARRIVED: reachedArrived
      ? 'Volunteer reached pickup location'
      : 'Volunteer not arrived yet',
    OTP_VERIFIED: reachedOtp
      ? 'Single-use 6-digit OTP verified'
      : activeAlloc?.otpState?.requested
        ? 'OTP requested — awaiting verification'
        : 'Pending volunteer OTP request on arrival',
    ITEMS_COLLECTED: reachedCollected
      ? `${activeAlloc?.collectedQty || activeAlloc?.allocatedQty || 0} ${activeAlloc?.donationUnit || 'pieces'} collected`
      : 'Pending collection confirmation',
    DELIVERED_TO_NGO: reachedDelivered
      ? `Dropped off at ${activeAlloc?.ngoName}`
      : allocStatus === 'IN_TRANSIT'
        ? 'Volunteer is in transit to shelter'
        : 'Pending delivery drop-off',
    DONATION_COMPLETED: reachedCompleted
      ? `${activeAlloc?.deliveredQty ?? activeAlloc?.allocatedQty ?? 0} ${activeAlloc?.donationUnit || 'pieces'} receipt confirmed by NGO`
      : 'Awaiting final NGO receipt confirmation',
  }

  let currentStepKey = ''
  if (!isCancelled && !isRejected) {
    for (const def of TRACKING_STAGE_DEFS) {
      if (!doneFlags[def.key]) {
        currentStepKey = def.key
        break
      }
    }
  }

  const completedCount = TRACKING_STAGE_DEFS.filter((d) => doneFlags[d.key]).length
  const progressPct = Math.round((completedCount / TRACKING_STAGE_DEFS.length) * 100)

  return {
    doneFlags,
    timestamps,
    notes,
    currentStepKey,
    completedCount,
    totalStages: TRACKING_STAGE_DEFS.length,
    progressPct,
    isCancelled,
    isRejected,
    isReopened,
    isDelayed,
  }
}
