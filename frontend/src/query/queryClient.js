import { createContext } from 'react'
import { QueryClient } from '@tanstack/react-query'

export const CACHE_POLICIES = {
  STABLE: 3 * 60_000,
  MEDIUM: 2 * 60_000,
  OPERATIONAL: 45_000,
  TRACKING: 30_000,
}

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: CACHE_POLICIES.OPERATIONAL,
        gcTime: 15 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export const appQueryClient = createAppQueryClient()

export function normalizeQueryFilters(filters = {}) {
  const clean = {}
  for (const k of Object.keys(filters).sort()) {
    const val = filters[k]
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      clean[k] = typeof val === 'string' ? val.trim() : val
    }
  }
  return clean
}

export const queryKeys = {
  userRoot: (userId) => ['br', userId || 'anon'],
  notifications: (userId, role, limit = 30) => [
    'br',
    userId || 'anon',
    role || 'NONE',
    'notifications',
    { limit },
  ],
  donorDonations: (userId, params = {}) => [
    'br',
    userId || 'anon',
    'DONOR',
    'donations',
    normalizeQueryFilters(params),
  ],
  donorAllocations: (userId) => ['br', userId || 'anon', 'DONOR', 'allocations'],
  tracking: (userId, role, donationId) => [
    'br',
    userId || 'anon',
    role || 'NONE',
    'tracking',
    donationId || '',
  ],
  ngoMatches: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'NGO',
    'matches',
    normalizeQueryFilters(filters),
  ],
  ngoDiscover: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'NGO',
    'discover',
    normalizeQueryFilters(filters),
  ],
  ngoAllocations: (userId) => ['br', userId || 'anon', 'NGO', 'allocations'],
  ngoRequirements: (userId) => ['br', userId || 'anon', 'NGO', 'requirements'],
  ngoVolunteers: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'NGO',
    'volunteers',
    normalizeQueryFilters(filters),
  ],
  ngoClaims: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'NGO',
    'claims',
    normalizeQueryFilters(filters),
  ],
  volDashboard: (userId) => ['br', userId || 'anon', 'VOLUNTEER', 'dashboard'],
  volPickups: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'VOLUNTEER',
    'pickups',
    normalizeQueryFilters(filters),
  ],
  volAssignments: (userId) => ['br', userId || 'anon', 'VOLUNTEER', 'assignments'],
  volClaims: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'VOLUNTEER',
    'claims',
    normalizeQueryFilters(filters),
  ],
  volCollectionPoints: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'VOLUNTEER',
    'collection-points',
    normalizeQueryFilters(filters),
  ],
  volShelterNeeds: (userId, filters = {}) => [
    'br',
    userId || 'anon',
    'VOLUNTEER',
    'shelter-needs',
    normalizeQueryFilters(filters),
  ],
  volHistory: (userId) => ['br', userId || 'anon', 'VOLUNTEER', 'history'],
  adminNgos: (userId, statusFilter = '') => [
    'br',
    userId || 'anon',
    'ADMIN',
    'ngos',
    { status: statusFilter || '' },
  ],
}

export const QueryControlContext = createContext({
  userId: '',
  role: '',
  isManualRefreshing: false,
  lastRefreshedAt: null,
  refreshError: '',
  triggerManualRefresh: async () => {},
})
