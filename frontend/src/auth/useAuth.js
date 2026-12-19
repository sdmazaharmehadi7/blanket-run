import { createContext, useContext } from 'react'

export const AUTH_STATES = {
  INITIALIZING: 'INITIALIZING',
  SIGNED_OUT: 'SIGNED_OUT',
  AUTHENTICATED: 'AUTHENTICATED',
  PROFILE_LOADING: 'PROFILE_LOADING',
  PROFILE_READY: 'PROFILE_READY',
  PROFILE_MISSING: 'PROFILE_MISSING',
  PROFILE_ERROR: 'PROFILE_ERROR',
}

export const AuthContext = createContext(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return ctx
}
