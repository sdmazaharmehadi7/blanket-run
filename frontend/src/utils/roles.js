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
