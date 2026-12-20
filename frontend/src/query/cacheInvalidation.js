import { queryKeys } from './queryClient.js'

export async function invalidateAfterDonationChange(qc, userId, donationId = '') {
  const tasks = [
    qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'donations'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'allocations'] }),
    qc.invalidateQueries({
      predicate: (q) =>
        q.queryKey[0] === 'br' && ['matches', 'discover'].includes(q.queryKey[3]),
    }),
  ]
  if (donationId) {
    tasks.push(
      qc.invalidateQueries({
        queryKey: queryKeys.tracking(userId, 'DONOR', donationId),
      }),
    )
  } else {
    tasks.push(qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'tracking'] }))
  }
  await Promise.all(tasks)
}

export async function invalidateAfterDonorLifecycleAction(qc, userId, donationId = '') {
  const tasks = [
    qc.invalidateQueries({ queryKey: queryKeys.donorAllocations(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'donations'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'notifications'] }),
  ]
  if (donationId) {
    tasks.push(
      qc.invalidateQueries({
        queryKey: queryKeys.tracking(userId, 'DONOR', donationId),
      }),
    )
  } else {
    tasks.push(qc.invalidateQueries({ queryKey: ['br', userId, 'DONOR', 'tracking'] }))
  }
  await Promise.all(tasks)
}

export async function invalidateAfterNgoAllocationAction(qc, userId, donationId = '') {
  const tasks = [
    qc.invalidateQueries({ queryKey: queryKeys.ngoAllocations(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'matches'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'discover'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'claims'] }),
    qc.invalidateQueries({ queryKey: queryKeys.ngoRequirements(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'volunteers'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'notifications'] }),
  ]
  if (donationId) {
    tasks.push(
      qc.invalidateQueries({
        queryKey: queryKeys.tracking(userId, 'NGO', donationId),
      }),
    )
  } else {
    tasks.push(qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'tracking'] }))
  }
  await Promise.all(tasks)
}

export async function invalidateAfterNgoRequirementChange(qc, userId) {
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.ngoRequirements(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'NGO', 'matches'] }),
    qc.invalidateQueries({ queryKey: queryKeys.ngoAllocations(userId) }),
  ])
}

export async function invalidateAfterVolunteerClaimChange(qc, userId) {
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.volDashboard(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'pickups'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'claims'] }),
    qc.invalidateQueries({ queryKey: queryKeys.volAssignments(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'collection-points'] }),
  ])
}

export async function invalidateAfterVolunteerDeliveryAction(qc, userId) {
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.volDashboard(userId) }),
    qc.invalidateQueries({ queryKey: queryKeys.volAssignments(userId) }),
    qc.invalidateQueries({ queryKey: queryKeys.volHistory(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'claims'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'pickups'] }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'notifications'] }),
  ])
}

export async function invalidateAfterVolunteerAvailabilityChange(qc, userId) {
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.volDashboard(userId) }),
    qc.invalidateQueries({ queryKey: ['br', userId, 'VOLUNTEER', 'pickups'] }),
  ])
}

export async function invalidateAfterAdminNgoDecision(qc, userId) {
  await qc.invalidateQueries({ queryKey: ['br', userId, 'ADMIN', 'ngos'] })
}

export async function invalidateNotificationsCache(qc, userId, role) {
  await qc.invalidateQueries({ queryKey: ['br', userId, role, 'notifications'] })
}
