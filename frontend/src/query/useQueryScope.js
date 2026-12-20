import { useContext } from 'react'
import { useAuth } from '../auth/useAuth'
import { QueryControlContext } from './queryClient'

export function useDashboardRefresh() {
  return useContext(QueryControlContext)
}

export function useAuthCacheScope() {
  const { user, profile, isAuthenticated } = useAuth()
  const userId = profile?.userId || user?.userId || ''
  const role = profile?.role || ''
  return {
    userId,
    role,
    enabled: Boolean(isAuthenticated && userId && role),
  }
}
