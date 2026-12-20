import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  confirmResetPassword,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'
import {
  fetchMyProfile,
  initializeMyProfile,
  updateMyProfile,
} from '../api/profileApi'
import {
  clearAllPendingSignupProfiles,
  clearPendingSignupProfile,
  getPendingSignupProfile,
  savePendingSignupProfile,
} from '../utils/pendingProfile'
import { toBackendRole, validateSelectedRole } from '../utils/roles'
import { configureAmplify } from './amplifyConfig'
import { AUTH_STATES, AuthContext } from './useAuth'

configureAmplify()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authState, setAuthState] = useState(AUTH_STATES.INITIALIZING)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [sessionError, setSessionError] = useState('')

  const authBusyRef = useRef(false)
  const loggingOutRef = useRef(false)

  const syncPendingProfileIfNeeded = useCallback(async (email, backendProfile) => {
    if (!email || !backendProfile) return backendProfile
    const cleanEmail = email.trim().toLowerCase()
    const pendingProfile = getPendingSignupProfile(cleanEmail)
    if (!pendingProfile) return backendProfile

    const missingFields = {}
    Object.entries(pendingProfile).forEach(([key, val]) => {
      if (typeof val === 'string' && val.trim() && !backendProfile[key]) {
        missingFields[key] = val.trim()
      }
    })

    try {
      const updated =
        Object.keys(missingFields).length > 0
          ? await updateMyProfile(missingFields)
          : backendProfile
      clearPendingSignupProfile(cleanEmail)
      return updated
    } catch {
      return backendProfile
    }
  }, [])

  const loadOrRecoverProfile = useCallback(
    async (emailHint, expectedRole = null) => {
      setAuthState(AUTH_STATES.PROFILE_LOADING)
      setSessionError('')
      try {
        let backendProfile = await fetchMyProfile()
        const targetEmail = backendProfile?.email || emailHint
        if (targetEmail) {
          backendProfile = await syncPendingProfileIfNeeded(
            targetEmail,
            backendProfile,
          )
        }
        if (expectedRole) {
          const check = validateSelectedRole(expectedRole, backendProfile?.role)
          if (!check.ok) {
            await signOut({ global: false })
            setUser(null)
            setProfile(null)
            setAuthState(AUTH_STATES.SIGNED_OUT)
            const mismatchErr = new Error(check.message)
            mismatchErr.code = 'RoleMismatchException'
            throw mismatchErr
          }
        }
        setProfile(backendProfile)
        setAuthState(AUTH_STATES.PROFILE_READY)
        return backendProfile
      } catch (err) {
        if (err?.code === 'RoleMismatchException') {
          throw err
        }
        if (err?.status === 404) {
          // Profile is genuinely missing in DynamoDB; attempt idempotent recovery
          const pending = emailHint ? getPendingSignupProfile(emailHint) : null
          try {
            const initialized = await initializeMyProfile(pending || {})
            if (emailHint) clearPendingSignupProfile(emailHint)
            if (expectedRole) {
              const check = validateSelectedRole(expectedRole, initialized?.role)
              if (!check.ok) {
                await signOut({ global: false })
                setUser(null)
                setProfile(null)
                setAuthState(AUTH_STATES.SIGNED_OUT)
                const mismatchErr = new Error(check.message)
                mismatchErr.code = 'RoleMismatchException'
                throw mismatchErr
              }
            }
            setProfile(initialized)
            setAuthState(AUTH_STATES.PROFILE_READY)
            return initialized
          } catch (initErr) {
            if (initErr?.code === 'RoleMismatchException') {
              throw initErr
            }
            setProfile(null)
            if (initErr?.status === 404 || initErr?.code === 'PROFILE_NOT_FOUND') {
              setAuthState(AUTH_STATES.PROFILE_MISSING)
              setSessionError(
                'Your Cognito account is verified, but your Blanket Run profile record is not initialized yet.',
              )
            } else {
              setAuthState(AUTH_STATES.PROFILE_ERROR)
              setSessionError(
                initErr?.message ||
                  'Unable to initialize your profile right now. Please try again.',
              )
            }
            return null
          }
        }

        // Network, 500, or API configuration error: keep Cognito session intact
        setProfile(null)
        setAuthState(AUTH_STATES.PROFILE_ERROR)
        setSessionError(
          err?.message ||
            'Unable to load your profile right now. Please retry.',
        )
        return null
      }
    },
    [syncPendingProfileIfNeeded],
  )

  const resolveSession = useCallback(async () => {
    if (loggingOutRef.current) return null
    try {
      const currentUser = await getCurrentUser()
      const session = await fetchAuthSession()
      if (!session.tokens?.idToken) {
        setUser(null)
        setProfile(null)
        setAuthState(AUTH_STATES.SIGNED_OUT)
        return null
      }
      setUser(currentUser)
      setAuthState(AUTH_STATES.AUTHENTICATED)
      const loginEmail = currentUser?.signInDetails?.loginId || ''
      return await loadOrRecoverProfile(loginEmail)
    } catch (err) {
      if (
        err?.name === 'UserUnAuthenticatedException' ||
        err?.name === 'NotAuthorizedException'
      ) {
        setUser(null)
        setProfile(null)
        setSessionError('')
        setAuthState(AUTH_STATES.SIGNED_OUT)
        return null
      }
      setProfile(null)
      setAuthState(AUTH_STATES.PROFILE_ERROR)
      setSessionError(err?.message || 'Unable to verify your session.')
      return null
    }
  }, [loadOrRecoverProfile])

  useEffect(() => {
    let active = true
    ;(async () => {
      if (!active) return
      await resolveSession()
    })()

    const unsubscribe = Hub.listen('auth', ({ payload }) => {
      if (!active) return
      if (payload.event === 'signedOut' || payload.event === 'tokenRefresh_failure') {
        setUser(null)
        setProfile(null)
        setAuthState(AUTH_STATES.SIGNED_OUT)
        if (payload.event === 'tokenRefresh_failure') {
          setSessionError('Your session expired. Please sign in again.')
        }
      }
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [resolveSession])

  const logout = useCallback(async () => {
    if (loggingOutRef.current) {
      return { ok: false, error: 'Sign out already in progress.' }
    }
    loggingOutRef.current = true
    setIsLoggingOut(true)
    setSessionError('')
    try {
      await signOut({ global: false })
      clearAllPendingSignupProfiles()
      window.dispatchEvent(new CustomEvent('blanketrun:auth-clear'))
      setUser(null)
      setProfile(null)
      setAuthState(AUTH_STATES.SIGNED_OUT)
      return { ok: true, error: null }
    } catch (err) {
      const msg = err?.message || 'Unable to sign out cleanly. Please try again.'
      setSessionError(msg)
      return { ok: false, error: msg }
    } finally {
      loggingOutRef.current = false
      setIsLoggingOut(false)
    }
  }, [])

  const login = useCallback(
    async ({ email, password, expectedRole = null }) => {
      if (authBusyRef.current || loggingOutRef.current) {
        throw new Error('Authentication operation already in progress.')
      }
      authBusyRef.current = true
      const cleanEmail = email.trim().toLowerCase()

      try {
        // Ensure any stale or previous Cognito session is cleared before verifying credentials
        try {
          const existingUser = await getCurrentUser()
          if (existingUser) {
            await signOut({ global: false })
            window.dispatchEvent(new CustomEvent('blanketrun:auth-clear'))
          }
        } catch {
          // No active Cognito user; proceed to normal signIn
        }

        let result
        try {
          result = await signIn({
            username: cleanEmail,
            password,
          })
        } catch (signInErr) {
          if (signInErr?.name === 'UserAlreadyAuthenticatedException') {
            await signOut({ global: false })
            result = await signIn({
              username: cleanEmail,
              password,
            })
          } else {
            throw signInErr
          }
        }

        if (result?.nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
          const err = new Error(
            'Please verify your email address before signing in.',
          )
          err.code = 'UserNotConfirmedException'
          throw err
        }

        if (!result.isSignedIn) {
          throw new Error(
            `Additional sign-in step required: ${result?.nextStep?.signInStep || 'UNKNOWN'}`,
          )
        }

        const currentUser = await getCurrentUser()
        await fetchAuthSession()
        setUser(currentUser)
        setAuthState(AUTH_STATES.AUTHENTICATED)
        return await loadOrRecoverProfile(cleanEmail, expectedRole)
      } finally {
        authBusyRef.current = false
      }
    },
    [loadOrRecoverProfile],
  )

  const signup = useCallback(
    async ({ email, password, fullName, role, profileDetails }) => {
      const cleanEmail = email.trim().toLowerCase()
      const requestedRole = toBackendRole(role)

      const userAttributes = {
        email: cleanEmail,
        'custom:requestedRole': requestedRole,
      }
      if (fullName?.trim()) {
        userAttributes.name = fullName.trim()
      }

      const res = await signUp({
        username: cleanEmail,
        password,
        options: {
          userAttributes,
        },
      })

      if (profileDetails && typeof profileDetails === 'object') {
        savePendingSignupProfile(cleanEmail, profileDetails)
      }

      return res
    },
    [],
  )

  const confirmEmail = useCallback(async ({ email, code }) => {
    return confirmSignUp({
      username: email.trim().toLowerCase(),
      confirmationCode: code.trim(),
    })
  }, [])

  const resendCode = useCallback(async (email) => {
    return resendSignUpCode({
      username: email.trim().toLowerCase(),
    })
  }, [])

  const startPasswordReset = useCallback(async (email) => {
    return resetPassword({
      username: email.trim().toLowerCase(),
    })
  }, [])

  const finishPasswordReset = useCallback(
    async ({ email, code, newPassword }) => {
      return confirmResetPassword({
        username: email.trim().toLowerCase(),
        confirmationCode: code.trim(),
        newPassword,
      })
    },
    [],
  )

  const refreshProfile = useCallback(async () => {
    const loginEmail = user?.signInDetails?.loginId || profile?.email || ''
    return loadOrRecoverProfile(loginEmail)
  }, [loadOrRecoverProfile, profile?.email, user])

  const saveProfile = useCallback(async (updates) => {
    const updated = await updateMyProfile(updates)
    setProfile(updated)
    setAuthState(AUTH_STATES.PROFILE_READY)
    return updated
  }, [])

  const isLoading =
    authState === AUTH_STATES.INITIALIZING ||
    authState === AUTH_STATES.AUTHENTICATED ||
    authState === AUTH_STATES.PROFILE_LOADING

  const value = useMemo(
    () => ({
      user,
      profile,
      authState,
      role: profile?.role || null,
      status: profile?.status || null,
      isAuthenticated: authState === AUTH_STATES.PROFILE_READY && Boolean(profile),
      hasCognitoUser: Boolean(user),
      isLoading,
      isLoggingOut,
      sessionError,
      login,
      signup,
      confirmEmail,
      resendCode,
      startPasswordReset,
      finishPasswordReset,
      logout,
      refreshProfile,
      saveProfile,
      reloadSession: resolveSession,
    }),
    [
      user,
      profile,
      authState,
      isLoading,
      isLoggingOut,
      sessionError,
      login,
      signup,
      confirmEmail,
      resendCode,
      startPasswordReset,
      finishPasswordReset,
      logout,
      refreshProfile,
      saveProfile,
      resolveSession,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
