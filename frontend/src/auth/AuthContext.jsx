import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { fetchMyProfile, updateMyProfile } from '../api/profileApi'
import { toBackendRole } from '../utils/roles'
import { configureAmplify } from './amplifyConfig'
import { AuthContext } from './useAuth'

configureAmplify()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')

  const resolveSession = useCallback(async () => {
    try {
      const currentUser = await getCurrentUser()
      const session = await fetchAuthSession()
      if (!session.tokens?.idToken) {
        setUser(null)
        setProfile(null)
        return null
      }
      setUser(currentUser)
      const backendProfile = await fetchMyProfile()
      setProfile(backendProfile)
      setSessionError('')
      return backendProfile
    } catch (err) {
      if (
        err?.name === 'UserUnAuthenticatedException' ||
        err?.name === 'NotAuthorizedException'
      ) {
        setUser(null)
        setProfile(null)
        return null
      }
      if (err?.code === 'API_NOT_CONFIGURED' || err?.status) {
        setSessionError(err.message)
      }
      setProfile(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      if (!active) return
      await resolveSession()
    })()
    return () => {
      active = false
    }
  }, [resolveSession])

  const login = useCallback(async ({ email, password }) => {
    const cleanEmail = email.trim().toLowerCase()
    const result = await signIn({
      username: cleanEmail,
      password,
    })

    if (result?.nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
      const err = new Error('Please verify your email address before signing in.')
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

    const backendProfile = await fetchMyProfile()
    setProfile(backendProfile)
    return backendProfile
  }, [])

  const signup = useCallback(async ({ email, password, fullName, role }) => {
    const cleanEmail = email.trim().toLowerCase()
    const requestedRole = toBackendRole(role)

    const userAttributes = {
      email: cleanEmail,
      'custom:requestedRole': requestedRole,
    }
    if (fullName?.trim()) {
      userAttributes.name = fullName.trim()
    }

    return signUp({
      username: cleanEmail,
      password,
      options: {
        userAttributes,
      },
    })
  }, [])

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

  const logout = useCallback(async () => {
    await signOut()
    setUser(null)
    setProfile(null)
    setSessionError('')
  }, [])

  const refreshProfile = useCallback(async () => {
    const backendProfile = await fetchMyProfile()
    setProfile(backendProfile)
    return backendProfile
  }, [])

  const saveProfile = useCallback(async (updates) => {
    const updated = await updateMyProfile(updates)
    setProfile(updated)
    return updated
  }, [])

  const value = useMemo(
    () => ({
      user,
      profile,
      role: profile?.role || null,
      status: profile?.status || null,
      isAuthenticated: Boolean(user && profile),
      isLoading,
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
      isLoading,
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
