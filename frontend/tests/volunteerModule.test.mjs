import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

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
