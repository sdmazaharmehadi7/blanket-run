import { Building2, HandHeart, Truck } from 'lucide-react'

export const ROLES = [
  {
    id: 'donor',
    label: 'Donor',
    description: 'Donate winter essentials.',
    icon: HandHeart,
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15',
    iconActiveClass: 'bg-blue-600 text-white',
  },
  {
    id: 'ngo',
    label: 'NGO / Shelter',
    description: 'Request essentials for people in need.',
    icon: Building2,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15',
    iconActiveClass: 'bg-blue-600 text-white',
  },
  {
    id: 'volunteer',
    label: 'Volunteer',
    description: 'Deliver donations to their destinations.',
    icon: Truck,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15',
    iconActiveClass: 'bg-blue-600 text-white',
  },
]

export function getRoleMeta(roleId) {
  return ROLES.find((r) => r.id === roleId) || ROLES[0]
}

export function toBackendRole(uiRole) {
  const normalized = String(uiRole || '').toUpperCase()
  if (normalized === 'ADMIN') return 'ADMIN'
  if (normalized === 'NGO' || normalized === 'VOLUNTEER') return normalized
  return 'DONOR'
}

export function getDashboardPathForProfile(profile) {
  if (!profile) return '/login'
  const role = String(profile.role || '').toUpperCase()
  const status = String(profile.status || '').toUpperCase()

  if (role === 'ADMIN' && status === 'ACTIVE') {
    return '/admin/dashboard'
  }
  if (role === 'NGO') {
    return status === 'ACTIVE' ? '/dashboard/ngo' : '/ngo/pending'
  }
  if (role === 'VOLUNTEER' && status === 'ACTIVE') {
    return '/dashboard/volunteer'
  }
  if (role === 'DONOR' && status === 'ACTIVE') {
    return '/dashboard/donor'
  }
  return '/account/pending-review'
}

export function validateSelectedRole(selectedRole, backendRole) {
  const actual = String(backendRole || '').toUpperCase()
  const expected = toBackendRole(selectedRole)

  if (expected === 'ADMIN') {
    if (actual !== 'ADMIN') {
      return {
        ok: false,
        actualRole: actual || 'UNASSIGNED',
        message: `This account is registered as ${actual || 'UNASSIGNED'}. Administrator access is required.`,
      }
    }
    return { ok: true, message: '' }
  }

  if (!actual || actual === 'UNASSIGNED') {
    return { ok: true, message: '' }
  }
  if (expected !== actual) {
    return {
      ok: false,
      actualRole: actual,
      message: `This account is registered as ${actual}. Please select ${actual} to sign in.`,
    }
  }
  return { ok: true, message: '' }
}
