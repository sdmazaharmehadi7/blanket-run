import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runWithGetQueueAndRetry } from '../src/api/httpQueue.js'

test('Volunteer sidebar navigation contains exact 8 items in required order and isolates NGO/Donor routes', () => {
  const navSrc = readFileSync(
    new URL('../src/config/navigation.js', import.meta.url),
    'utf8',
  )

  const expectedVolunteerItems = [
    "{ id: 'overview', label: 'Overview', to: '/volunteer'",
    "{ id: 'pickups', label: 'Available Pickup Tasks', to: '/volunteer/pickups'",
    "{ id: 'claims', label: 'My Claims', to: '/volunteer/claims'",
    "{ id: 'assignments', label: 'My Assignments', to: '/volunteer/assignments'",
    "{ id: 'delivery', label: 'Pickup and Delivery', to: '/volunteer/delivery'",
    "{ id: 'history', label: 'Delivery History', to: '/volunteer/history'",
    "{ id: 'notifications', label: 'Notifications', to: '/volunteer/notifications'",
    "{ id: 'profile', label: 'Volunteer Profile', to: '/volunteer/profile'",
  ]

  let prevIdx = -1
  for (const snippet of expectedVolunteerItems) {
    const idx = navSrc.indexOf(snippet)
    assert.ok(idx > prevIdx, `Missing or out-of-order Volunteer sidebar item: ${snippet}`)
    prevIdx = idx
  }

  const volStart = navSrc.indexOf('export const VOLUNTEER_NAV_ITEMS')
  const volEnd = navSrc.indexOf('export const ADMIN_NAV_ITEMS')
  const volBlock = navSrc.slice(volStart, volEnd)
  assert.equal(volBlock.includes('/ngo/'), false)
  assert.equal(volBlock.includes('/donor/'), false)
  assert.equal(volBlock.includes('/admin/'), false)
})

test('App router protects all 8 Volunteer sidebar routes plus subviews cleanly', () => {
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const volRoutes = [
    '/volunteer',
    '/volunteer/pickups',
    '/volunteer/claims',
    '/volunteer/assignments',
    '/volunteer/delivery',
    '/volunteer/collection-points',
    '/volunteer/shelter-needs',
    '/volunteer/history',
    '/volunteer/notifications',
    '/volunteer/profile',
  ]
  for (const r of volRoutes) {
    assert.equal(appSrc.includes(`path="${r}"`), true, `Missing Volunteer route: ${r}`)
  }
  assert.equal(appSrc.includes('allowedRoles={[\'VOLUNTEER\']}'), true)
})

test('volunteerApi and VolunteerDashboard support claim requests, 5 claim statuses, withdrawal, cancel-request, and delivery execution', () => {
  const apiSrc = readFileSync(new URL('../src/api/volunteerApi.js', import.meta.url), 'utf8')
  const dashSrc = readFileSync(
    new URL('../src/pages/dashboards/VolunteerDashboard.jsx', import.meta.url),
    'utf8',
  )
  const panelSrc = readFileSync(
    new URL('../src/components/volunteer/VolunteerAvailablePickupsPanel.jsx', import.meta.url),
    'utf8',
  )
  const assignSrc = readFileSync(
    new URL('../src/components/volunteer/VolunteerAssignmentsPanel.jsx', import.meta.url),
    'utf8',
  )
  const ngoPanelSrc = readFileSync(
    new URL('../src/components/ngo/NgoAcceptedDonationsPanel.jsx', import.meta.url),
    'utf8',
  )

  assert.equal(apiSrc.includes('/volunteer/dashboard'), true)
  assert.equal(apiSrc.includes('/volunteer/pickups'), true)
  assert.equal(apiSrc.includes('/volunteer/claims'), true)
  assert.equal(apiSrc.includes('/withdraw'), true)
  assert.equal(apiSrc.includes('/volunteer/assignments'), true)
  assert.equal(apiSrc.includes('/cancel-request'), true)
  assert.equal(apiSrc.includes('/volunteer/collection-points'), true)
  assert.equal(apiSrc.includes('/volunteer/shelter-needs'), true)
  assert.equal(apiSrc.includes('/volunteer/history'), true)
  assert.equal(apiSrc.includes('/volunteer/availability'), true)
  assert.equal(apiSrc.includes('/in-transit'), true)

  for (const st of ['PENDING', 'APPROVED', 'REJECTED', 'NOT_SELECTED', 'WITHDRAWN']) {
    assert.equal(dashSrc.includes(st), true, `Missing claim status ${st} in VolunteerDashboard`)
  }
  assert.equal(dashSrc.includes('DUPLICATE_CLAIM'), true)
  assert.equal(dashSrc.includes('clientRequestId'), true)
  assert.equal(dashSrc.includes('NETWORK_OR_CORS_ERROR'), true)
  assert.equal(dashSrc.includes('verifyPickupOtp'), true)
  assert.equal(dashSrc.includes('Withdraw Claim'), true)

  assert.equal(panelSrc.includes('Submit Claim'), true)
  assert.equal(panelSrc.includes('disabled={disabled}'), true)
  assert.equal(assignSrc.includes('Request Cancellation'), true)
  assert.equal(ngoPanelSrc.includes('Reopen Task for Claims'), true)
})

test('httpQueue limits concurrent GET bursts to 2 and retries transient HTTP 503 responses', async () => {
  let inFlight = 0
  let maxInFlight = 0

  await Promise.all(
    Array.from({ length: 8 }, () =>
      runWithGetQueueAndRetry('GET', async () => {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise((r) => setTimeout(r, 10))
        inFlight -= 1
        return { ok: true, status: 200, data: {} }
      }),
    ),
  )
  assert.ok(maxInFlight <= 2, `Expected maxInFlight <= 2, got ${maxInFlight}`)

  let attempts = 0
  const retried = await runWithGetQueueAndRetry(
    'GET',
    async () => {
      attempts += 1
      if (attempts < 3) return { ok: false, status: 503, retryAfter: '1', data: {} }
      return { ok: true, status: 200, data: { recovered: true } }
    },
    async () => {},
  )
  assert.equal(attempts, 3)
  assert.equal(retried.status, 200)
  assert.equal(retried.data.recovered, true)

  // POST mutations must NEVER auto-retry 503 silently
  let postAttempts = 0
  const postRes = await runWithGetQueueAndRetry('POST', async () => {
    postAttempts += 1
    return { ok: false, status: 503, data: {} }
  })
  assert.equal(postAttempts, 1)
  assert.equal(postRes.status, 503)

  // Transient GET network/DNS blip recovery (ERR_NETWORK_CHANGED / ERR_NAME_NOT_RESOLVED)
  let netAttempts = 0
  const netRecovered = await runWithGetQueueAndRetry(
    'GET',
    async () => {
      netAttempts += 1
      if (netAttempts < 3) {
        const err = new Error('Network blip')
        err.code = 'NETWORK_OR_CORS_ERROR'
        throw err
      }
      return { ok: true, status: 200, data: { online: true } }
    },
    async () => {},
  )
  assert.equal(netAttempts, 3)
  assert.equal(netRecovered.data.online, true)

  // DonorLifecyclePanel must follow volunteer-requested OTP & Donor-only disclosure
  const donorLifecycleSrc = readFileSync(
    new URL('../src/components/donations/DonorLifecyclePanel.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(donorLifecycleSrc.includes('Waiting for volunteer to arrive'), true)
  assert.equal(donorLifecycleSrc.includes('OTP Requested by Volunteer'), true)
  assert.equal(donorLifecycleSrc.includes('alloc.otpState.donorOtp'), true)
  assert.equal(donorLifecycleSrc.includes('Generate Pickup OTP'), false)

  // VolunteerAssignmentsPanel must show Request Pickup OTP & enable collection after OTP_VERIFIED
  const assignSrc = readFileSync(
    new URL('../src/components/volunteer/VolunteerAssignmentsPanel.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(assignSrc.includes('Request Pickup OTP'), true)
  assert.equal(assignSrc.includes("const canCollect = task.status === 'OTP_VERIFIED'"), true)

  // NGO panel must show OTP verification status without exposing donor OTP
  const ngoPanelSrc = readFileSync(
    new URL('../src/components/ngo/NgoAcceptedDonationsPanel.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(
    ngoPanelSrc.includes('Verification &amp; Collection') ||
      ngoPanelSrc.includes('Verification & Collection'),
    true,
  )
  assert.equal(ngoPanelSrc.includes('donorOtp'), false)
})
