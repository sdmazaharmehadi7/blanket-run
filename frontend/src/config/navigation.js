import {
  Bell,
  Building2,
  ClipboardList,
  Compass,
  History,
  LayoutDashboard,
  Package,
  PlusCircle,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Users,
} from 'lucide-react'

export const NGO_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', to: '/ngo', icon: LayoutDashboard, end: true },
  { id: 'matches', label: 'Donation Matches', to: '/ngo/matches', icon: Sparkles },
  { id: 'discover', label: 'Available Donations', to: '/ngo/donations', icon: Compass },
  { id: 'accepted', label: 'Accepted Donations', to: '/ngo/accepted', icon: Package },
  { id: 'requirements', label: 'My Requirements', to: '/ngo/requirements', icon: ClipboardList },
  { id: 'volunteers', label: 'Volunteer Claims', to: '/ngo/volunteers', icon: Users },
  { id: 'tracking', label: 'Pickup & Delivery', to: '/ngo/tracking', icon: Truck },
  { id: 'notifications', label: 'Notifications', to: '/ngo/notifications', icon: Bell },
  { id: 'profile', label: 'Organization Profile', to: '/ngo/profile', icon: Building2 },
]

export const DONOR_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', to: '/dashboard/donor', icon: LayoutDashboard, end: true },
  { id: 'donations', label: 'My Donations', to: '/donor/donations', icon: Package, end: true },
  { id: 'create', label: 'Create Donation', to: '/donor/donations/new', icon: PlusCircle },
  { id: 'tracking', label: 'Donation Tracking', to: '/donor/tracking', icon: RouteIcon },
  { id: 'notifications', label: 'Notifications', to: '/donor/notifications', icon: Bell },
  { id: 'profile', label: 'Profile', to: '/profile', icon: User },
]

export const VOLUNTEER_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', to: '/volunteer', icon: LayoutDashboard, end: true },
  { id: 'pickups', label: 'Available Pickup Tasks', to: '/volunteer/pickups', icon: Compass },
  { id: 'claims', label: 'My Claims', to: '/volunteer/claims', icon: ClipboardList },
  { id: 'assignments', label: 'My Assignments', to: '/volunteer/assignments', icon: Package },
  { id: 'delivery', label: 'Pickup and Delivery', to: '/volunteer/delivery', icon: Truck },
  { id: 'history', label: 'Delivery History', to: '/volunteer/history', icon: History },
  { id: 'notifications', label: 'Notifications', to: '/volunteer/notifications', icon: Bell },
  { id: 'profile', label: 'Volunteer Profile', to: '/volunteer/profile', icon: User },
]

export const ADMIN_NAV_ITEMS = [
  { id: 'approvals', label: 'NGO Approvals', to: '/admin/dashboard', icon: ShieldCheck, end: true },
  { id: 'profile', label: 'Profile', to: '/profile', icon: User },
]

export function getNavItemsForProfile(profile) {
  if (!profile) return []
  const role = String(profile.role || '').toUpperCase()
  const status = String(profile.status || '').toUpperCase()

  if (role === 'ADMIN' && status === 'ACTIVE') {
    return ADMIN_NAV_ITEMS
  }
  if (role === 'NGO') {
    if (status === 'ACTIVE') return NGO_NAV_ITEMS
    return [
      { id: 'pending', label: 'Verification Status', to: '/ngo/pending', icon: ShieldCheck, end: true },
      { id: 'profile', label: 'Profile', to: '/profile', icon: User },
    ]
  }
  if (role === 'DONOR' && status === 'ACTIVE') {
    return DONOR_NAV_ITEMS
  }
  if (role === 'VOLUNTEER' && status === 'ACTIVE') {
    return VOLUNTEER_NAV_ITEMS
  }
  return [
    { id: 'review', label: 'Account Status', to: '/account/pending-review', icon: ShieldCheck, end: true },
    { id: 'profile', label: 'Profile', to: '/profile', icon: User },
  ]
}
