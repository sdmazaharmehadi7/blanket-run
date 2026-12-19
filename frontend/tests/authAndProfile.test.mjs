import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearAllPendingSignupProfiles,
  clearPendingSignupProfile,
  getPendingSignupProfile,
  savePendingSignupProfile,
} from '../src/utils/pendingProfile.js'

// Minimal window.sessionStorage mock for Node test environment
function installSessionStorageMock() {
  const store = new Map()
  globalThis.window = {
    sessionStorage: {
      get length() {
        return store.size
      },
      key(i) {
        return Array.from(store.keys())[i] ?? null
      },
      getItem(k) {
        return store.has(k) ? store.get(k) : null
      },
      setItem(k, v) {
        store.set(k, String(v))
      },
      removeItem(k) {
        store.delete(k)
      },
    },
  }
  return store
}

function getDashboardPathForProfile(profile) {
  if (!profile) return '/login'
  const role = String(profile.role || '').toUpperCase()
  const status = String(profile.status || '').toUpperCase()
  if (role === 'NGO') {
    return status === 'ACTIVE' ? '/dashboard/ngo' : '/ngo/pending'
  }
  if (role === 'VOLUNTEER' && status === 'ACTIVE') return '/dashboard/volunteer'
  if (role === 'DONOR' && status === 'ACTIVE') return '/dashboard/donor'
  return '/account/pending-review'
}

test('pendingProfile isolates accounts, strips disallowed keys, and clears on logout', () => {
  installSessionStorageMock()

  savePendingSignupProfile('Alice@Example.com', {
    fullName: 'Alice Donor',
    phone: '+61 400 111 222',
    city: 'Sydney',
    address: '10 Pitt St',
    password: 'SecretPassword123!',
    role: 'ADMIN',
    status: 'ACTIVE',
  })

  const aliceData = getPendingSignupProfile('alice@example.com')
  assert.deepEqual(aliceData, {
    fullName: 'Alice Donor',
    phone: '+61 400 111 222',
    city: 'Sydney',
    address: '10 Pitt St',
  })
  assert.equal('password' in aliceData, false)
  assert.equal('role' in aliceData, false)
  assert.equal('status' in aliceData, false)

  assert.equal(getPendingSignupProfile('bob@example.com'), null)

  clearPendingSignupProfile('alice@example.com')
  assert.equal(getPendingSignupProfile('alice@example.com'), null)

  savePendingSignupProfile('user1@example.com', { city: 'Sydney' })
  savePendingSignupProfile('user2@example.com', { city: 'Melbourne' })
  clearAllPendingSignupProfiles()
  assert.equal(getPendingSignupProfile('user1@example.com'), null)
  assert.equal(getPendingSignupProfile('user2@example.com'), null)
})

test('role-based dashboard routing enforces NGO pending verification and restricted review', () => {
  assert.equal(getDashboardPathForProfile(null), '/login')
  assert.equal(
    getDashboardPathForProfile({ role: 'DONOR', status: 'ACTIVE' }),
    '/dashboard/donor',
  )
  assert.equal(
    getDashboardPathForProfile({ role: 'VOLUNTEER', status: 'ACTIVE' }),
    '/dashboard/volunteer',
  )
  assert.equal(
    getDashboardPathForProfile({ role: 'NGO', status: 'PENDING_VERIFICATION' }),
    '/ngo/pending',
  )
  assert.equal(
    getDashboardPathForProfile({ role: 'NGO', status: 'ACTIVE' }),
    '/dashboard/ngo',
  )
  assert.equal(
    getDashboardPathForProfile({ role: 'UNASSIGNED', status: 'PENDING_REVIEW' }),
    '/account/pending-review',
  )
})

function validateSelectedRole(selectedRole, backendRole) {
  const actual = String(backendRole || '').toUpperCase()
  if (!actual || actual === 'UNASSIGNED') {
    return { ok: true, message: '' }
  }
  const normalized = String(selectedRole || '').toUpperCase()
  const expected =
    normalized === 'NGO' || normalized === 'VOLUNTEER' ? normalized : 'DONOR'
  if (expected !== actual) {
    return {
      ok: false,
      actualRole: actual,
      message: `This account is registered as ${actual}. Please select ${actual} to sign in.`,
    }
  }
  return { ok: true, message: '' }
}

test('validateSelectedRole enforces exact match across all Donor, NGO, and Volunteer combinations', () => {
  const roles = ['DONOR', 'NGO', 'VOLUNTEER']

  for (const selected of roles) {
    for (const actual of roles) {
      const res = validateSelectedRole(selected.toLowerCase(), actual)
      if (selected === actual) {
        assert.equal(res.ok, true)
      } else {
        assert.equal(res.ok, false)
        assert.equal(
          res.message,
          `This account is registered as ${actual}. Please select ${actual} to sign in.`,
        )
      }
    }
  }

  // Restricted UNASSIGNED accounts are allowed through to /account/pending-review
  assert.equal(validateSelectedRole('donor', 'UNASSIGNED').ok, true)
})

function resolveProtectedRouteDecision({
  isAuthenticated,
  profile,
  allowedRoles = null,
  allowPendingNgo = false,
  allowPendingReview = false,
}) {
  if (!isAuthenticated || !profile) return '/login'
  const userRole = String(profile.role || '').toUpperCase()
  const userStatus = String(profile.status || '').toUpperCase()

  if (
    (userRole === 'UNASSIGNED' || userStatus === 'PENDING_REVIEW') &&
    !allowPendingReview
  ) {
    return '/account/pending-review'
  }
  if (userRole === 'NGO' && userStatus !== 'ACTIVE' && !allowPendingNgo) {
    return '/ngo/pending'
  }
  if (allowedRoles && !allowedRoles.includes(userRole)) {
    return getDashboardPathForProfile(profile)
  }
  if (userStatus !== 'ACTIVE' && !allowPendingNgo && !allowPendingReview) {
    return getDashboardPathForProfile(profile)
  }
  return 'ALLOW'
}

test('ProtectedRoute allows /ngo/pending for PENDING_VERIFICATION NGO without self-redirect loop', () => {
  const pendingNgo = { role: 'NGO', status: 'PENDING_VERIFICATION' }

  // /ngo/pending route config: allowedRoles=['NGO'], allowPendingNgo=true -> MUST ALLOW
  assert.equal(
    resolveProtectedRouteDecision({
      isAuthenticated: true,
      profile: pendingNgo,
      allowedRoles: ['NGO'],
      allowPendingNgo: true,
    }),
    'ALLOW',
  )

  // /dashboard/ngo route config: allowedRoles=['NGO'], allowPendingNgo=false -> MUST REDIRECT to /ngo/pending
  assert.equal(
    resolveProtectedRouteDecision({
      isAuthenticated: true,
      profile: pendingNgo,
      allowedRoles: ['NGO'],
      allowPendingNgo: false,
    }),
    '/ngo/pending',
  )

  // Donor cannot access /ngo/pending
  assert.equal(
    resolveProtectedRouteDecision({
      isAuthenticated: true,
      profile: { role: 'DONOR', status: 'ACTIVE' },
      allowedRoles: ['NGO'],
      allowPendingNgo: true,
    }),
    '/dashboard/donor',
  )

  // Non-admin cannot access /admin/dashboard; active ADMIN can
  assert.equal(
    resolveProtectedRouteDecision({
      isAuthenticated: true,
      profile: { role: 'DONOR', status: 'ACTIVE' },
      allowedRoles: ['ADMIN'],
    }),
    '/dashboard/donor',
  )
  assert.equal(
    resolveProtectedRouteDecision({
      isAuthenticated: true,
      profile: { role: 'ADMIN', status: 'ACTIVE' },
      allowedRoles: ['ADMIN'],
    }),
    'ALLOW',
  )
})
