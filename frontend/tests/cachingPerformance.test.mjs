import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CACHE_POLICIES,
  createAppQueryClient,
  normalizeQueryFilters,
  queryKeys,
} from '../src/query/queryClient.js'
import {
  invalidateAfterAdminNgoDecision,
  invalidateAfterDonationChange,
  invalidateAfterDonorLifecycleAction,
  invalidateAfterNgoAllocationAction,
  invalidateAfterNgoRequirementChange,
  invalidateAfterVolunteerAvailabilityChange,
  invalidateAfterVolunteerClaimChange,
  invalidateAfterVolunteerDeliveryAction,
  invalidateNotificationsCache,
} from '../src/query/cacheInvalidation.js'

test('queryKeys enforce strict user/role isolation and deterministic filter normalization', () => {
  assert.deepEqual(
    normalizeQueryFilters({ b: '  Blankets ', a: '', c: null, d: undefined, x: 5 }),
    { b: 'Blankets', x: 5 },
  )

  const key1 = queryKeys.ngoMatches('ngo-1', { category: 'Blankets', sortBy: 'best_match' })
  const key2 = queryKeys.ngoMatches('ngo-1', { sortBy: 'best_match', category: 'Blankets', city: '' })
  assert.deepEqual(key1, key2)

  const userADonor = queryKeys.donorDonations('user-a', { limit: 20 })
  const userBDonor = queryKeys.donorDonations('user-b', { limit: 20 })
  const userANgo = queryKeys.ngoAllocations('user-a')
  assert.notDeepEqual(userADonor, userBDonor)
  assert.notDeepEqual(userADonor.slice(0, 3), userANgo.slice(0, 3))
  assert.equal(userADonor[1], 'user-a')
  assert.equal(userADonor[2], 'DONOR')
  assert.equal(userANgo[2], 'NGO')
})

test('createAppQueryClient serves cached data on sidebar revisits with zero extra API requests', async () => {
  const qc = createAppQueryClient()
  let matchesCalls = 0
  let claimsCalls = 0

  const fetchMatches = async () => {
    matchesCalls += 1
    await new Promise((r) => setTimeout(r, 15))
    return { matches: [{ donationId: 'don-1', score: 92 }] }
  }
  const fetchClaims = async () => {
    claimsCalls += 1
    await new Promise((r) => setTimeout(r, 15))
    return { claims: [{ claimId: 'clm-1', status: 'PENDING' }] }
  }

  // Visit 1: Best Matches
  const matchesKey = queryKeys.ngoMatches('ngo-1', { sortBy: 'best_match', limit: 40 })
  const firstMatches = await qc.fetchQuery({
    queryKey: matchesKey,
    queryFn: fetchMatches,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  assert.equal(firstMatches.matches.length, 1)
  assert.equal(matchesCalls, 1)

  // Visit 2: Volunteer Claims
  const claimsKey = queryKeys.ngoClaims('ngo-1', { status: 'ALL' })
  await qc.fetchQuery({
    queryKey: claimsKey,
    queryFn: fetchClaims,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  assert.equal(claimsCalls, 1)

  // Revisit Best Matches and Claims: 0 additional network calls while fresh
  const startRevisit = performance.now()
  const cachedMatches = await qc.fetchQuery({
    queryKey: matchesKey,
    queryFn: fetchMatches,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  const cachedClaims = await qc.fetchQuery({
    queryKey: claimsKey,
    queryFn: fetchClaims,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  const revisitMs = performance.now() - startRevisit

  assert.equal(matchesCalls, 1, 'Expected Best Matches to be served from cache without refetch')
  assert.equal(claimsCalls, 1, 'Expected Volunteer Claims to be served from cache without refetch')
  assert.deepEqual(cachedMatches, firstMatches)
  assert.equal(cachedClaims.claims[0].claimId, 'clm-1')
  assert.ok(revisitMs < 15, `Cached revisit should be near-instant, took ${revisitMs.toFixed(2)}ms`)

  qc.clear()
})

test('manual refresh refetches active queries while failures preserve previously cached data', async () => {
  const qc = createAppQueryClient()
  const key = queryKeys.volPickups('vol-1', {})
  let serverFail = false
  let calls = 0

  const fetcher = async () => {
    calls += 1
    if (serverFail) {
      throw new Error('Transient API outage')
    }
    return { pickups: [{ allocationId: 'alloc-1', version: calls }] }
  }

  // Initial fetch succeeds
  const initial = await qc.fetchQuery({
    queryKey: key,
    queryFn: fetcher,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  assert.equal(initial.pickups[0].version, 1)

  // Mark query stale via manual userRoot invalidation
  await qc.invalidateQueries({ queryKey: queryKeys.userRoot('vol-1'), refetchType: 'none' })
  assert.equal(qc.getQueryState(key)?.isInvalidated, true)

  // Attempt refresh when backend fails — cached data must remain intact
  serverFail = true
  await assert.rejects(
    () =>
      qc.fetchQuery({
        queryKey: key,
        queryFn: fetcher,
        staleTime: CACHE_POLICIES.OPERATIONAL,
      }),
    /Transient API outage/,
  )
  const preserved = qc.getQueryData(key)
  assert.equal(preserved?.pickups?.[0]?.version, 1, 'Previously cached data must remain visible on refresh failure')

  // Subsequent refresh succeeds with updated payload
  serverFail = false
  const refreshed = await qc.fetchQuery({
    queryKey: key,
    queryFn: fetcher,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })
  assert.equal(refreshed.pickups[0].version, 3)

  qc.clear()
})

test('mutation invalidators mark affected user queries stale without leaking across accounts', async () => {
  const qc = createAppQueryClient()

  const donorDonKey = queryKeys.donorDonations('donor-1', { limit: 20 })
  const donorAllocKey = queryKeys.donorAllocations('donor-1')
  const donorTrackKey = queryKeys.tracking('donor-1', 'DONOR', 'don-99')
  const otherDonorKey = queryKeys.donorDonations('donor-2', { limit: 20 })

  const ngoAllocKey = queryKeys.ngoAllocations('ngo-1')
  const ngoMatchKey = queryKeys.ngoMatches('ngo-1', { sortBy: 'best_match' })
  const ngoReqKey = queryKeys.ngoRequirements('ngo-1')

  const volClaimsKey = queryKeys.volClaims('vol-1')
  const volAssignKey = queryKeys.volAssignments('vol-1')
  const volHistKey = queryKeys.volHistory('vol-1')
  const volPickupsKey = queryKeys.volPickups('vol-1', {})

  const adminNgoKey = queryKeys.adminNgos('admin-1', 'PENDING_VERIFICATION')
  const notifKey = queryKeys.notifications('vol-1', 'VOLUNTEER', 30)

  for (const k of [
    donorDonKey,
    donorAllocKey,
    donorTrackKey,
    otherDonorKey,
    ngoAllocKey,
    ngoMatchKey,
    ngoReqKey,
    volClaimsKey,
    volAssignKey,
    volHistKey,
    volPickupsKey,
    adminNgoKey,
    notifKey,
  ]) {
    qc.setQueryData(k, { ok: true })
  }

  await invalidateAfterDonationChange(qc, 'donor-1', 'don-99')
  assert.equal(qc.getQueryState(donorDonKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(donorAllocKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(donorTrackKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(ngoMatchKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(otherDonorKey)?.isInvalidated, false)

  // Reset ngoMatchKey and verify NGO actions invalidate NGO domains cleanly
  qc.setQueryData(ngoMatchKey, { ok: true, reset: 1 })
  await invalidateAfterNgoRequirementChange(qc, 'ngo-1')
  assert.equal(qc.getQueryState(ngoReqKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(ngoMatchKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(ngoAllocKey)?.isInvalidated, true)

  qc.setQueryData(ngoAllocKey, { ok: true, reset: 2 })
  await invalidateAfterNgoAllocationAction(qc, 'ngo-1', 'don-99')
  assert.equal(qc.getQueryState(ngoAllocKey)?.isInvalidated, true)

  await invalidateAfterDonorLifecycleAction(qc, 'donor-1', 'don-99')
  assert.equal(qc.getQueryState(donorAllocKey)?.isInvalidated, true)

  await invalidateAfterVolunteerClaimChange(qc, 'vol-1')
  assert.equal(qc.getQueryState(volClaimsKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(volAssignKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(volPickupsKey)?.isInvalidated, true)

  qc.setQueryData(volPickupsKey, { ok: true, reset: 3 })
  await invalidateAfterVolunteerAvailabilityChange(qc, 'vol-1')
  assert.equal(qc.getQueryState(volPickupsKey)?.isInvalidated, true)

  await invalidateAfterVolunteerDeliveryAction(qc, 'vol-1')
  assert.equal(qc.getQueryState(volHistKey)?.isInvalidated, true)

  await invalidateAfterAdminNgoDecision(qc, 'admin-1')
  assert.equal(qc.getQueryState(adminNgoKey)?.isInvalidated, true)

  await invalidateNotificationsCache(qc, 'vol-1', 'VOLUNTEER')
  assert.equal(qc.getQueryState(notifKey)?.isInvalidated, true)

  // Clearing on logout wipes every query entry
  qc.clear()
  assert.equal(qc.getQueryCache().getAll().length, 0)
})

test('React Query provider, auth cache clearing, global refresh UI, and dashboards are wired across all portals', () => {
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const authSrc = readFileSync(new URL('../src/auth/AuthContext.jsx', import.meta.url), 'utf8')
  const providerSrc = readFileSync(new URL('../src/query/QueryProvider.jsx', import.meta.url), 'utf8')
  const shellSrc = readFileSync(new URL('../src/components/dashboard/DashboardShell.jsx', import.meta.url), 'utf8')

  assert.equal(appSrc.includes('AppQueryProvider'), true)
  assert.equal(authSrc.includes('blanketrun:auth-clear'), true)
  assert.equal(providerSrc.includes('qc.clear()'), true)
  assert.equal(providerSrc.includes('blanketrun:auth-clear'), true)
  assert.equal(providerSrc.includes('refreshingRef.current'), true)
  assert.equal(shellSrc.includes('triggerManualRefresh'), true)
  assert.equal(shellSrc.includes('Refresh dashboard data'), true)
  assert.equal(shellSrc.includes('refreshError'), true)

  const migratedFiles = [
    '../src/pages/dashboards/DonorDashboard.jsx',
    '../src/pages/donor/DonorTrackingPage.jsx',
    '../src/pages/donor/MyDonationsPage.jsx',
    '../src/components/donations/DonorLifecyclePanel.jsx',
    '../src/pages/dashboards/NgoDashboard.jsx',
    '../src/pages/dashboards/VolunteerDashboard.jsx',
    '../src/pages/admin/AdminDashboard.jsx',
    '../src/components/notifications/NotificationBell.jsx',
    '../src/pages/NotificationsPage.jsx',
  ]

  for (const relPath of migratedFiles) {
    const src = readFileSync(new URL(relPath, import.meta.url), 'utf8')
    assert.equal(
      src.includes('@tanstack/react-query'),
      true,
      `Expected @tanstack/react-query integration in ${relPath}`,
    )
    assert.equal(
      src.includes('useAuthCacheScope'),
      true,
      `Expected user/role cache scoping in ${relPath}`,
    )
    assert.equal(
      src.includes('queryKeys.'),
      true,
      `Expected shared queryKeys usage in ${relPath}`,
    )
  }
})
