import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QueryClientProvider, useIsFetching, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { SnowballLoader } from '../components/ui/SnowballLoader'
import { useActiveLoadingCount } from './loadingStore'
import {
  appQueryClient,
  QueryControlContext,
  queryKeys,
} from './queryClient'

function GlobalSnowLoader({ isAuthLoading, isManualRefreshing }) {
  const inlineLoadingCount = useActiveLoadingCount()
  const pendingQueries = useIsFetching({
    predicate: (q) => {
      if (q.state.status !== 'pending' || q.state.data !== undefined) return false
      if (
        q.queryKey?.[3] === 'notifications' &&
        typeof window !== 'undefined' &&
        !window.location.pathname.endsWith('/notifications')
      ) {
        return false
      }
      return true
    },
  })

  if (!isAuthLoading && !isManualRefreshing && inlineLoadingCount === 0 && pendingQueries === 0) {
    return null
  }

  return (
    <SnowballLoader
      label={isAuthLoading ? 'Verifying session...' : 'Loading Blanket Run...'}
    />
  )
}

function QueryScopeGuard({ children }) {
  const { user, profile, isAuthenticated, isLoading } = useAuth()
  const qc = useQueryClient()
  const userId = profile?.userId || user?.userId || ''
  const role = profile?.role || ''

  const [isManualRefreshing, setIsManualRefreshing] = useState(false)
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null)
  const [refreshError, setRefreshError] = useState('')
  const prevScopeRef = useRef('')
  const refreshingRef = useRef(false)

  useEffect(() => {
    const nextScope = isAuthenticated && userId ? `${userId}:${role}` : ''
    if (prevScopeRef.current && prevScopeRef.current !== nextScope) {
      qc.clear()
      setLastRefreshedAt(null)
      setRefreshError('')
    }
    prevScopeRef.current = nextScope
  }, [isAuthenticated, qc, role, userId])

  useEffect(() => {
    const handleClear = () => {
      qc.clear()
      setLastRefreshedAt(null)
      setRefreshError('')
    }
    window.addEventListener('blanketrun:auth-clear', handleClear)
    return () => window.removeEventListener('blanketrun:auth-clear', handleClear)
  }, [qc])

  const triggerManualRefresh = useCallback(async () => {
    if (!userId || refreshingRef.current) return
    refreshingRef.current = true
    setIsManualRefreshing(true)
    setRefreshError('')
    try {
      await qc.invalidateQueries({
        queryKey: queryKeys.userRoot(userId),
        refetchType: 'active',
      })
      const errored = qc
        .getQueryCache()
        .findAll({ queryKey: queryKeys.userRoot(userId), type: 'active' })
        .some((q) => q.state.status === 'error')
      if (errored) {
        setRefreshError('Unable to refresh some items. Showing last available cached data.')
      } else {
        setLastRefreshedAt(new Date())
      }
    } catch (err) {
      setRefreshError(err?.message || 'Unable to refresh right now. Showing cached data.')
    } finally {
      refreshingRef.current = false
      setIsManualRefreshing(false)
    }
  }, [qc, userId])

  const value = useMemo(
    () => ({
      userId,
      role,
      isManualRefreshing,
      lastRefreshedAt,
      refreshError,
      triggerManualRefresh,
    }),
    [userId, role, isManualRefreshing, lastRefreshedAt, refreshError, triggerManualRefresh],
  )

  return (
    <QueryControlContext.Provider value={value}>
      {children}
      <GlobalSnowLoader
        isAuthLoading={isLoading}
        isManualRefreshing={isManualRefreshing}
      />
    </QueryControlContext.Provider>
  )
}

export function AppQueryProvider({ children }) {
  return (
    <QueryClientProvider client={appQueryClient}>
      <QueryScopeGuard>{children}</QueryScopeGuard>
    </QueryClientProvider>
  )
}
