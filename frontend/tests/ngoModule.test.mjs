import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('DonorLifecyclePanel and allocationsApi contain no donor Accept/Reject NGO request controls', () => {
  const donorPanel = readFileSync(
    new URL('../src/components/donations/DonorLifecyclePanel.jsx', import.meta.url),
    'utf8',
  )
  const allocationsApi = readFileSync(
    new URL('../src/api/allocationsApi.js', import.meta.url),
    'utf8',
  )

  assert.equal(donorPanel.includes('Incoming NGO Requests'), false)
  assert.equal(donorPanel.includes('acceptNgoRequest'), false)
  assert.equal(donorPanel.includes('rejectNgoRequest'), false)
  assert.equal(donorPanel.includes('NGO Accepted Allocations'), true)

  assert.equal(allocationsApi.includes('acceptNgoRequest'), false)
  assert.equal(allocationsApi.includes('rejectNgoRequest'), false)
  assert.equal(allocationsApi.includes('acceptDonationAsNgo'), true)
  assert.equal(allocationsApi.includes('/ngo/matches'), true)
  assert.equal(allocationsApi.includes('/ngo/volunteers'), true)
  assert.equal(allocationsApi.includes('/donations/${encodeURIComponent(donationId)}/accept'), true)
  assert.equal(allocationsApi.includes('/allocations/${encodeURIComponent(allocationId)}/assign'), true)
})

test('Sidebar navigation config enforces exact 9 NGO items/order and role isolation for Donor, Volunteer, Admin', () => {
  const navSrc = readFileSync(
    new URL('../src/config/navigation.js', import.meta.url),
    'utf8',
  )
  const expectedNgoItems = [
    "{ id: 'overview', label: 'Overview', to: '/ngo'",
    "{ id: 'matches', label: 'Donation Matches', to: '/ngo/matches'",
    "{ id: 'discover', label: 'Available Donations', to: '/ngo/donations'",
    "{ id: 'accepted', label: 'Accepted Donations', to: '/ngo/accepted'",
    "{ id: 'requirements', label: 'My Requirements', to: '/ngo/requirements'",
    "{ id: 'volunteers', label: 'Volunteer Claims', to: '/ngo/volunteers'",
    "{ id: 'tracking', label: 'Pickup & Delivery', to: '/ngo/tracking'",
    "{ id: 'notifications', label: 'Notifications', to: '/ngo/notifications'",
    "{ id: 'profile', label: 'Organization Profile', to: '/ngo/profile'",
  ]

  let prevIdx = -1
  for (const snippet of expectedNgoItems) {
    const idx = navSrc.indexOf(snippet)
    assert.ok(idx > prevIdx, `Missing or out-of-order NGO sidebar item: ${snippet}`)
    prevIdx = idx
  }

  // Donor nav must never expose NGO requirements or volunteer discovery
  const donorBlockStart = navSrc.indexOf('export const DONOR_NAV_ITEMS')
  const donorBlockEnd = navSrc.indexOf('export const VOLUNTEER_NAV_ITEMS')
  const donorBlock = navSrc.slice(donorBlockStart, donorBlockEnd)
  assert.equal(donorBlock.includes('/ngo/'), false)
  assert.equal(donorBlock.includes('My Donations'), true)
  assert.equal(donorBlock.includes('Create Donation'), true)
  assert.equal(donorBlock.includes('Donation Tracking'), true)
})

test('App router protects all 9 NGO routes, Donor routes, Volunteer routes, Admin routes, and provides NotFoundPage', () => {
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const shellSrc = readFileSync(
    new URL('../src/components/dashboard/DashboardShell.jsx', import.meta.url),
    'utf8',
  )

  const ngoRoutes = [
    '/ngo',
    '/ngo/matches',
    '/ngo/donations',
    '/ngo/accepted',
    '/ngo/requirements',
    '/ngo/volunteers',
    '/ngo/tracking',
    '/ngo/notifications',
    '/ngo/profile',
  ]
  for (const r of ngoRoutes) {
    assert.equal(appSrc.includes(`path="${r}"`), true, `Missing route ${r}`)
  }

  assert.equal(appSrc.includes('path="/donor/donations/new"'), true)
  assert.equal(appSrc.includes('path="/donor/tracking"'), true)
  assert.equal(appSrc.includes('path="/donor/notifications"'), true)
  assert.equal(appSrc.includes('path="/volunteer/notifications"'), true)
  assert.equal(appSrc.includes('path="/admin/dashboard"'), true)
  assert.equal(appSrc.includes('<NotFoundPage />'), true)

  assert.equal(shellSrc.includes('Collapse sidebar'), true)
  assert.equal(shellSrc.includes('Open navigation menu'), true)
  assert.equal(shellSrc.includes('overflow-y-auto'), true)
  // Sign out belongs exclusively in the left sidebar / mobile drawer, not duplicated in top header
  assert.equal(shellSrc.split('onClick={onLogout}').length - 1, 1)
  assert.equal(shellSrc.includes('onClick={handleLogout}'), false)
})

test('requirementsApi defines CRUD and close operations for NGO requirements', () => {
  const reqApi = readFileSync(
    new URL('../src/api/requirementsApi.js', import.meta.url),
    'utf8',
  )
  assert.equal(reqApi.includes('fetchNgoRequirements'), true)
  assert.equal(reqApi.includes('createNgoRequirement'), true)
  assert.equal(reqApi.includes('updateNgoRequirement'), true)
  assert.equal(reqApi.includes('closeNgoRequirement'), true)
  assert.equal(reqApi.includes('/ngo/requirements'), true)
})

test('Volunteer Claims Management UI removes arbitrary non-claim assignment and supports claim/cancel/excess workflows', () => {
  const allocationsApi = readFileSync(
    new URL('../src/api/allocationsApi.js', import.meta.url),
    'utf8',
  )
  assert.equal(allocationsApi.includes('/ngo/claims'), true)
  assert.equal(allocationsApi.includes('/cancel-request/approve'), true)
  assert.equal(allocationsApi.includes('/resolve-excess'), true)

  const ngoAcceptedSrc = readFileSync(
    new URL('../src/components/ngo/NgoAcceptedDonationsPanel.jsx', import.meta.url),
    'utf8',
  )
  const ngoClaimsSrc = readFileSync(
    new URL('../src/components/ngo/NgoVolunteerDiscoveryPanel.jsx', import.meta.url),
    'utf8',
  )
  const ngoDashSrc = readFileSync(
    new URL('../src/pages/dashboards/NgoDashboard.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(ngoAcceptedSrc.includes('onAssignVolunteer'), false)
  assert.equal(ngoClaimsSrc.includes('onAssignVolunteer'), false)
  assert.equal(ngoDashSrc.includes('assignVolunteerToAllocation'), false)
  assert.equal(ngoClaimsSrc.includes('Approve Claim'), true)
  assert.equal(ngoClaimsSrc.includes('Reject Claim'), true)
  assert.equal(ngoAcceptedSrc.includes('Approve Cancellation &amp; Reopen Claims'), true)
  assert.equal(ngoAcceptedSrc.includes('Record Excess Decision'), true)
})

test('Quantity presentation, matching breakdown, and requirement fulfillment consistency across portals', () => {
  const matchesSrc = readFileSync(
    new URL('../src/components/ngo/NgoMatchesPanel.jsx', import.meta.url),
    'utf8',
  )
  const reqPanelSrc = readFileSync(
    new URL('../src/components/ngo/NgoRequirementsPanel.jsx', import.meta.url),
    'utf8',
  )
  const ngoAcceptedSrc = readFileSync(
    new URL('../src/components/ngo/NgoAcceptedDonationsPanel.jsx', import.meta.url),
    'utf8',
  )
  const acceptModalSrc = readFileSync(
    new URL('../src/components/ngo/AcceptDonationModal.jsx', import.meta.url),
    'utf8',
  )
  const timelineSrc = readFileSync(
    new URL('../src/components/donations/DonationTrackingTimeline.jsx', import.meta.url),
    'utf8',
  )
  const donorDashSrc = readFileSync(
    new URL('../src/pages/dashboards/DonorDashboard.jsx', import.meta.url),
    'utf8',
  )
  const myDonationsSrc = readFileSync(
    new URL('../src/pages/donor/MyDonationsPage.jsx', import.meta.url),
    'utf8',
  )
  const volDashSrc = readFileSync(
    new URL('../src/pages/dashboards/VolunteerDashboard.jsx', import.meta.url),
    'utf8',
  )

  // Match score breakdown unwraps backend m.breakdown.{factor}.score cleanly
  assert.equal(matchesSrc.includes('m.breakdown || {}'), true)
  assert.equal(matchesSrc.includes('entry.score'), true)
  assert.equal(matchesSrc.includes('entry.maxScore'), true)

  // Requirements UI reads fulfilledQuantity / fulfillmentPercentage cleanly
  assert.equal(reqPanelSrc.includes('fulfilledQuantity'), true)
  assert.equal(reqPanelSrc.includes('fulfillmentPercentage'), true)
  assert.equal(reqPanelSrc.includes('committedQuantity'), true)

  // Accept modal auto-links single unambiguous category requirement
  assert.equal(acceptModalSrc.includes('matchingReqs'), true)

  // Contextual quantities distinguished across Donor, NGO, and Volunteer portals
  assert.equal(donorDashSrc.includes('quantityDelivered'), true)
  assert.equal(myDonationsSrc.includes('quantityDelivered'), true)
  assert.equal(timelineSrc.includes('quantityDelivered'), true)
  assert.equal(ngoAcceptedSrc.includes('deliveredQty'), true)
  assert.equal(ngoAcceptedSrc.includes('confirmedQtyById'), true)
  assert.equal(volDashSrc.includes('deliveredQty'), true)
})
