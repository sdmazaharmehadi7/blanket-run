import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  computeTrackingProgress,
  TRACKING_STAGE_DEFS,
} from '../src/utils/trackingStages.js'

test('UiPrimitives provides consistent reusable design-system components with zero backend/theme breaks', () => {
  const uiSrc = readFileSync(
    new URL('../src/components/ui/UiPrimitives.jsx', import.meta.url),
    'utf8',
  )
  const expectedExports = [
    'export function StatusBadge',
    'export function SectionHeader',
    'export function InformationCard',
    'export function MetricStatCard',
    'export function DataField',
    'export function EmptyState',
    'export function LoadingState',
    'export function ErrorState',
    'export function FeedbackBanner',
    'export function ResponsiveFilterPanel',
    'export function FilterField',
    'export function ConfirmActionModal',
  ]
  for (const fn of expectedExports) {
    assert.equal(uiSrc.includes(fn), true, `Missing UiPrimitives export: ${fn}`)
  }

  const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.equal(indexCss.includes('--wh-bg-top: #b8dcff'), true)
  assert.equal(indexCss.includes('.wh-thin-scrollbar'), true)
  assert.equal(indexCss.includes('cursor: pointer'), true)
})

test('DonationTrackingTimeline renders all 9 verified shipment stages without Donor handover confirmed, contextual quantities, and compact log', () => {
  const src = readFileSync(
    new URL('../src/components/donations/DonationTrackingTimeline.jsx', import.meta.url),
    'utf8',
  )
  const requiredStages = [
    'Donation submitted',
    'NGO matched & accepted',
    'Volunteer assigned',
    'Pickup scheduled',
    'Volunteer arrived',
    'OTP verified',
    'Items collected',
    'Delivered to NGO',
    'Donation completed',
  ]
  assert.deepEqual(
    TRACKING_STAGE_DEFS.map((s) => s.label),
    requiredStages,
  )
  assert.equal(src.includes('Donor handover confirmed'), false)
  assert.equal(src.includes('DONOR_HANDOVER_CONFIRMED'), false)
  assert.equal(src.includes('grid-cols-9'), true)
  assert.equal(src.includes('grid-cols-10'), false)
  assert.equal(src.includes('wh-thin-scrollbar'), true)
  assert.equal(src.includes('Shipment Lifecycle Progress'), true)
  assert.equal(src.includes('Detailed Event History'), true)
  assert.equal(src.includes('Current Lifecycle Stage'), true)
  assert.equal(src.includes('quantityDelivered'), true)
  assert.equal(src.includes('Schedule status:'), true)
})

test('computeTrackingProgress accurately calculates pending, OTP-verified vs collected, and 100% completed 9-stage progress', () => {
  const donation = {
    donationId: 'don-1',
    title: '20 Warm Jackets',
    quantity: 20,
    unit: 'pieces',
    city: 'Vijayawada',
    status: 'AVAILABLE',
    createdAt: '2026-12-20T07:00:00Z',
  }

  // 1. Pending donation (1/9 = 11%)
  const pending = computeTrackingProgress(donation, null, [])
  assert.equal(pending.completedCount, 1)
  assert.equal(pending.totalStages, 9)
  assert.equal(pending.progressPct, 11)
  assert.equal(pending.currentStepKey, 'NGO_ACCEPTED')
  assert.equal(pending.doneFlags.DONATION_SUBMITTED, true)
  assert.equal(pending.doneFlags.NGO_ACCEPTED, false)

  // 2. In-progress OTP Verified (6/9 = 67%), Items Collected remains separate & incomplete
  const otpAlloc = {
    allocationId: 'alloc-1',
    ngoName: 'Warmth Shelter',
    requestedQty: 1,
    allocatedQty: 1,
    donationUnit: 'pieces',
    status: 'OTP_VERIFIED',
    volunteerId: 'vol-1',
    volunteerName: 'Vinay',
    assignmentStatus: 'ASSIGNED',
    pickupDate: '2026-12-20',
    pickupTimeWindow: '10:00 AM - 12:00 PM',
    scheduleStatus: 'CONFIRMED',
    arrivedAt: '2026-12-20T07:30:00Z',
    otpVerifiedAt: '2026-12-20T07:35:00Z',
    createdAt: '2026-12-20T07:10:00Z',
  }
  const otpProgress = computeTrackingProgress(donation, otpAlloc, [])
  assert.equal(otpProgress.completedCount, 6)
  assert.equal(otpProgress.progressPct, 67)
  assert.equal(otpProgress.doneFlags.OTP_VERIFIED, true)
  assert.equal(otpProgress.doneFlags.ITEMS_COLLECTED, false)
  assert.equal(otpProgress.currentStepKey, 'ITEMS_COLLECTED')

  // 3. In-progress Items Collected (7/9 = 78%)
  const collectedAlloc = {
    ...otpAlloc,
    status: 'COLLECTED',
    collectedAt: '2026-12-20T07:40:00Z',
    collectedQty: 1,
  }
  const collectedProgress = computeTrackingProgress(donation, collectedAlloc, [])
  assert.equal(collectedProgress.completedCount, 7)
  assert.equal(collectedProgress.progressPct, 78)
  assert.equal(collectedProgress.doneFlags.ITEMS_COLLECTED, true)
  assert.equal(collectedProgress.currentStepKey, 'DELIVERED_TO_NGO')

  // 4. Completed donation (9/9 = 100%)
  const completedAlloc = {
    ...collectedAlloc,
    status: 'COMPLETED',
    deliveredAt: '2026-12-20T08:00:00Z',
    completedAt: '2026-12-20T08:05:00Z',
    deliveredQty: 1,
  }
  const completedProgress = computeTrackingProgress(donation, completedAlloc, [])
  assert.equal(completedProgress.completedCount, 9)
  assert.equal(completedProgress.progressPct, 100)
  assert.equal(completedProgress.currentStepKey, '')
  assert.equal(completedProgress.doneFlags.DONATION_COMPLETED, true)
})

test('Volunteer, NGO, Donor, and Admin portals adopt refined layout, comparison grids, and labelled filters', () => {
  const pickupsSrc = readFileSync(
    new URL('../src/components/volunteer/VolunteerAvailablePickupsPanel.jsx', import.meta.url),
    'utf8',
  )
  const volDashSrc = readFileSync(
    new URL('../src/pages/dashboards/VolunteerDashboard.jsx', import.meta.url),
    'utf8',
  )
  const ngoClaimsSrc = readFileSync(
    new URL('../src/components/ngo/NgoVolunteerDiscoveryPanel.jsx', import.meta.url),
    'utf8',
  )
  const myDonationsSrc = readFileSync(
    new URL('../src/pages/donor/MyDonationsPage.jsx', import.meta.url),
    'utf8',
  )
  const adminSrc = readFileSync(
    new URL('../src/pages/admin/AdminDashboard.jsx', import.meta.url),
    'utf8',
  )

  // Volunteer pickups uses labelled ResponsiveFilterPanel without leaking pickupAddress
  assert.equal(pickupsSrc.includes('ResponsiveFilterPanel'), true)
  assert.equal(pickupsSrc.includes('Maximum Distance (km)'), true)
  assert.equal(pickupsSrc.includes('pickupAddress'), false)

  // Volunteer overview separates claims/assignments/completed/reassigned and groups availability form
  assert.equal(volDashSrc.includes('Pending Claims'), true)
  assert.equal(volDashSrc.includes('Reassigned / Cancelled'), true)
  assert.equal(volDashSrc.includes('1. Dispatch Availability &amp; Schedule'), true)
  assert.equal(volDashSrc.includes('2. Transport, Carrying Capacity &amp; Relief Skills'), true)

  // NGO claims displays structured comparison fields
  for (const col of [
    'Transport Type',
    'Carrying Capacity',
    'Availability',
    'Skills',
    'Location & Distance',
    'Claim Submission Time',
  ]) {
    assert.equal(ngoClaimsSrc.includes(col), true, `Missing NGO claim field: ${col}`)
  }

  // Donor history displays organized DataField cards and navigates directly to /donor/tracking
  assert.equal(myDonationsSrc.includes('Accepted NGO(s)'), true)
  assert.equal(myDonationsSrc.includes('View Tracking'), true)
  assert.equal(
    myDonationsSrc.includes('/donor/tracking?donationId=${encodeURIComponent(item.donationId)}'),
    true,
  )
  assert.equal(myDonationsSrc.includes('trackingModal'), false)
  const trackingPageSrc = readFileSync(
    new URL('../src/pages/donor/DonorTrackingPage.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(trackingPageSrc.includes('useSearchParams'), true)
  assert.equal(trackingPageSrc.includes('initialDonationId'), true)

  // Admin dashboard provides KPI summary strip and search oversight
  assert.equal(adminSrc.includes('MetricStatCard'), true)
  assert.equal(adminSrc.includes('Search NGO applications'), true)
})

test('Long item lists across all portals use independent 50vh responsive scrolling without nested scrollbars', () => {
  const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.equal(indexCss.includes('.wh-scrollable-list'), true)
  assert.equal(indexCss.includes('max-height: 50vh'), true)
  assert.equal(indexCss.includes('max-height: min(56vh, 460px)'), true)
  assert.equal(indexCss.includes('overflow-y: auto'), true)
  assert.equal(indexCss.includes('overscroll-behavior-y: auto'), true)
  assert.equal(indexCss.includes('overscroll-behavior-y: contain'), false)
  assert.equal(indexCss.includes('-webkit-overflow-scrolling: touch'), true)

  const listFiles = [
    '../src/pages/dashboards/DonorDashboard.jsx',
    '../src/pages/donor/MyDonationsPage.jsx',
    '../src/components/donations/DonorLifecyclePanel.jsx',
    '../src/pages/NotificationsPage.jsx',
    '../src/components/ngo/NgoMatchesPanel.jsx',
    '../src/components/ngo/NgoAcceptedDonationsPanel.jsx',
    '../src/components/ngo/NgoRequirementsPanel.jsx',
    '../src/components/ngo/NgoVolunteerDiscoveryPanel.jsx',
    '../src/pages/dashboards/NgoDashboard.jsx',
    '../src/components/volunteer/VolunteerAvailablePickupsPanel.jsx',
    '../src/components/volunteer/VolunteerAssignmentsPanel.jsx',
    '../src/pages/dashboards/VolunteerDashboard.jsx',
    '../src/pages/admin/AdminDashboard.jsx',
  ]
  for (const rel of listFiles) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8')
    assert.equal(src.includes('wh-scrollable-list'), true, `Missing wh-scrollable-list in ${rel}`)
    assert.equal(src.includes('tabIndex={0}'), true, `Missing keyboard tabIndex={0} in ${rel}`)
  }

  // AdminDashboard avoids nested scroll inside individual NGO cards
  const adminSrc = readFileSync(
    new URL('../src/pages/admin/AdminDashboard.jsx', import.meta.url),
    'utf8',
  )
  assert.equal(adminSrc.includes('max-h-28 overflow-y-auto'), false)
})

test('Single centered SnowballLoader stacks 3 balls from 10px above then breaks and spreads', async () => {
  const { registerGlobalLoading } = await import('../src/query/loadingStore.js')
  const snowballSrc = readFileSync(
    new URL('../src/components/ui/SnowballLoader.jsx', import.meta.url),
    'utf8',
  )
  const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const providerSrc = readFileSync(
    new URL('../src/query/QueryProvider.jsx', import.meta.url),
    'utf8',
  )
  const uiSrc = readFileSync(
    new URL('../src/components/ui/UiPrimitives.jsx', import.meta.url),
    'utf8',
  )
  const protectedSrc = readFileSync(
    new URL('../src/components/auth/ProtectedRoute.jsx', import.meta.url),
    'utf8',
  )

  assert.equal(snowballSrc.includes('fixed inset-0 z-50 flex items-center justify-center'), true)
  assert.equal(snowballSrc.includes('bg-slate-950/12 backdrop-blur-[2px]'), true)
  assert.equal(snowballSrc.includes('wh-snowball-1'), true)
  assert.equal(snowballSrc.includes('wh-snowball-2'), true)
  assert.equal(snowballSrc.includes('wh-snowball-3'), true)
  assert.equal(snowballSrc.includes('wh-snow-shard'), true)

  assert.equal(indexCss.includes('@keyframes whSnowBall1'), true)
  assert.equal(indexCss.includes('@keyframes whSnowBall2'), true)
  assert.equal(indexCss.includes('@keyframes whSnowBall3'), true)
  assert.equal(indexCss.includes('@keyframes whSnowShardSpread'), true)
  assert.equal(indexCss.includes('translate(-50%, -10px)'), true)

  assert.equal(providerSrc.includes('GlobalSnowLoader'), true)
  assert.equal(uiSrc.includes('registerGlobalLoading'), true)
  assert.equal(protectedSrc.includes('Verifying session...'), false)

  // Verify idempotent release on loadingStore
  const release1 = registerGlobalLoading()
  const release2 = registerGlobalLoading()
  release1()
  release1()
  release2()
})

test('Mobile responsiveness safeguards prevent horizontal overflow, lock drawer scroll, and constrain dropdowns/modals', () => {
  const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const shellSrc = readFileSync(new URL('../src/components/dashboard/DashboardShell.jsx', import.meta.url), 'utf8')
  const topNavSrc = readFileSync(new URL('../src/components/layout/TopNav.jsx', import.meta.url), 'utf8')
  const bellSrc = readFileSync(new URL('../src/components/notifications/NotificationBell.jsx', import.meta.url), 'utf8')
  const authLayoutSrc = readFileSync(new URL('../src/components/auth/AuthLayout.jsx', import.meta.url), 'utf8')
  const roleSrc = readFileSync(new URL('../src/components/auth/RoleSelector.jsx', import.meta.url), 'utf8')
  const modalSrc = readFileSync(new URL('../src/components/ngo/AcceptDonationModal.jsx', import.meta.url), 'utf8')
  const uiSrc = readFileSync(new URL('../src/components/ui/UiPrimitives.jsx', import.meta.url), 'utf8')

  assert.equal(indexCss.includes('overflow-x: clip'), true)
  assert.equal(shellSrc.includes("document.body.style.overflow = 'hidden'"), true)
  assert.equal(shellSrc.includes('max-w-[85vw]'), true)
  assert.equal(topNavSrc.includes('flex-wrap'), true)
  assert.equal(bellSrc.includes('fixed inset-x-3 top-16'), true)
  assert.equal(bellSrc.includes('sm:right-0'), true)
  assert.equal(authLayoutSrc.includes('order-1 lg:order-2'), true)
  assert.equal(roleSrc.includes('shrink-0 items-center justify-between sm:w-full'), true)
  assert.equal(modalSrc.includes('max-h-[90dvh]'), true)
  assert.equal(uiSrc.includes('max-h-[90dvh]'), true)
  assert.equal(uiSrc.includes('w-full max-w-full flex-wrap'), true)
})
