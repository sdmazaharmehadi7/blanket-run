import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Hash,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  User,
} from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { getRoleMeta, toBackendRole } from '../../utils/roles'
import { FormField } from './FormField'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const INITIAL_VALUES = {
  fullName: '',
  orgName: '',
  contactPerson: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  city: '',
  pickupAddress: '',
  orgAddress: '',
  orgRegId: '',
  transportAvailability: '',
  availability: '',
}

function mapSignupError(err) {
  const code = err?.name || err?.code || ''
  if (code === 'UsernameExistsException') {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (code === 'InvalidPasswordException') {
    return 'Password must meet Cognito requirements (8+ chars, uppercase, lowercase, number, and symbol).'
  }
  if (code === 'CodeMismatchException') {
    return 'Invalid verification code. Please check your inbox and try again.'
  }
  if (code === 'ExpiredCodeException') {
    return 'Verification code expired. Click "Resend code" to get a new one.'
  }
  return err?.message || 'Unable to complete registration. Please try again.'
}

export function SignupForm({ selectedRole }) {
  const roleMeta = getRoleMeta(selectedRole)
  const { signup, confirmEmail, resendCode } = useAuth()
  const navigate = useNavigate()

  const [formData, setFormData] = useState(INITIAL_VALUES)
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Email verification step state
  const [step, setStep] = useState('register') // 'register' | 'verify'
  const [pendingEmail, setPendingEmail] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [isResending, setIsResending] = useState(false)

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }))
    }
    if (feedback) setFeedback(null)
  }

  const validate = () => {
    const nextErrors = {}
    const email = formData.email.trim()
    const phoneDigits = formData.phone.replace(/\D/g, '')

    if (selectedRole === 'ngo') {
      if (!formData.orgName.trim()) {
        nextErrors.orgName = 'Organization name is required.'
      }
      if (!formData.contactPerson.trim()) {
        nextErrors.contactPerson = 'Contact person name is required.'
      }
      if (!formData.orgAddress.trim()) {
        nextErrors.orgAddress = 'Organization address is required.'
      }
    } else if (!formData.fullName.trim()) {
      nextErrors.fullName = 'Full name is required.'
    }

    if (!email) {
      nextErrors.email =
        selectedRole === 'ngo'
          ? 'Official email address is required.'
          : 'Email address is required.'
    } else if (!EMAIL_REGEX.test(email)) {
      nextErrors.email = 'Enter a valid email address.'
    }

    if (!formData.phone.trim()) {
      nextErrors.phone = 'Phone number is required.'
    } else if (phoneDigits.length < 7) {
      nextErrors.phone = 'Enter a valid phone number.'
    }

    if (!formData.city.trim()) {
      nextErrors.city = 'City is required.'
    }

    if (selectedRole === 'donor' && !formData.pickupAddress.trim()) {
      nextErrors.pickupAddress = 'Pickup address is required.'
    }

    if (selectedRole === 'volunteer') {
      if (!formData.transportAvailability) {
        nextErrors.transportAvailability = 'Select your transport option.'
      }
      if (!formData.availability) {
        nextErrors.availability = 'Select your availability.'
      }
    }

    if (!formData.password) {
      nextErrors.password = 'Password is required.'
    } else if (formData.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.'
    }

    if (!formData.confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your password.'
    } else if (formData.confirmPassword !== formData.password) {
      nextErrors.confirmPassword = 'Passwords do not match.'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) {
      setFeedback({
        type: 'error',
        text: 'Please review the highlighted fields to continue.',
      })
      return
    }

    setIsSubmitting(true)
    setFeedback(null)
    try {
      const cleanEmail = formData.email.trim().toLowerCase()
      const displayName =
        selectedRole === 'ngo'
          ? formData.orgName.trim()
          : formData.fullName.trim()

      const profileDetails = {
        fullName: displayName,
        phone: formData.phone.trim(),
        city: formData.city.trim(),
        address:
          selectedRole === 'donor'
            ? formData.pickupAddress.trim()
            : selectedRole === 'ngo'
              ? formData.orgAddress.trim()
              : '',
        contactPerson:
          selectedRole === 'ngo' ? formData.contactPerson.trim() : '',
        orgRegId: selectedRole === 'ngo' ? formData.orgRegId.trim() : '',
        transportAvailability:
          selectedRole === 'volunteer' ? formData.transportAvailability : '',
        availability:
          selectedRole === 'volunteer' ? formData.availability : '',
      }

      const res = await signup({
        email: cleanEmail,
        password: formData.password,
        fullName: displayName,
        role: toBackendRole(selectedRole),
        profileDetails,
      })

      setPendingEmail(cleanEmail)
      if (res?.isSignUpComplete) {
        setFeedback({
          type: 'success',
          text: 'Account created! Redirecting to sign in...',
        })
        setTimeout(() => navigate('/login'), 1200)
      } else {
        setStep('verify')
        setFeedback({
          type: 'success',
          text: `Verification code sent to ${cleanEmail}. Enter the 6-digit code from your email to confirm your account.`,
        })
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: mapSignupError(err),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirm = async (e) => {
    e.preventDefault()
    if (!verificationCode.trim()) {
      setFeedback({
        type: 'error',
        text: 'Please enter the verification code sent to your email.',
      })
      return
    }

    setIsSubmitting(true)
    setFeedback(null)
    try {
      await confirmEmail({
        email: pendingEmail,
        code: verificationCode,
      })
      setFeedback({
        type: 'success',
        text:
          selectedRole === 'ngo'
            ? 'Email verified! Your NGO profile is created with PENDING_VERIFICATION status. You can now sign in.'
            : 'Email verified! Your profile has been created. Redirecting to sign in...',
      })
      setTimeout(() => {
        navigate('/login', {
          state: { verifiedEmail: pendingEmail },
        })
      }, 1500)
    } catch (err) {
      setFeedback({
        type: 'error',
        text: mapSignupError(err),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResend = async () => {
    if (!pendingEmail || isResending) return
    setIsResending(true)
    setFeedback(null)
    try {
      await resendCode(pendingEmail)
      setFeedback({
        type: 'success',
        text: `A new verification code was sent to ${pendingEmail}.`,
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        text: mapSignupError(err),
      })
    } finally {
      setIsResending(false)
    }
  }

  if (step === 'verify') {
    return (
      <form onSubmit={handleConfirm} noValidate className="space-y-4">
        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
              feedback.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="rounded-xl border border-[var(--wh-border-ice)] bg-blue-50/70 px-3.5 py-2.5 text-xs text-[var(--wh-ink-secondary)]">
          Confirming email for{' '}
          <span className="font-semibold text-[var(--wh-ink-primary)]">
            {pendingEmail}
          </span>{' '}
          ({roleMeta.label})
        </div>

        <FormField
          id="verify-code"
          name="verificationCode"
          label="Verification code"
          value={verificationCode}
          onChange={(e) => {
            setVerificationCode(e.target.value)
            if (feedback) setFeedback(null)
          }}
          placeholder="Enter 6-digit code"
          autoComplete="one-time-code"
          icon={KeyRound}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-blue-600/35 disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          <span>{isSubmitting ? 'Verifying...' : 'Verify email & continue'}</span>
        </button>

        <div className="flex items-center justify-between pt-1 text-xs">
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending}
            className="inline-flex items-center gap-1.5 font-semibold text-[#1d4ed8] hover:text-[#1e40af] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`} />
            {isResending ? 'Sending...' : 'Resend code'}
          </button>
          <button
            type="button"
            onClick={() => setStep('register')}
            className="font-medium text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]"
          >
            Back to registration
          </button>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Role-specific identity & contact fields */}
      <div key={selectedRole} className="animate-fade-slide space-y-3.5">
        {selectedRole === 'ngo' ? (
          <>
            <FormField
              id="ngo-name"
              name="orgName"
              label="Organization name"
              value={formData.orgName}
              onChange={handleChange}
              placeholder="e.g., Northside Winter Shelter"
              icon={Building2}
              error={errors.orgName}
            />

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField
                id="ngo-contact-person"
                name="contactPerson"
                label="Contact person name"
                value={formData.contactPerson}
                onChange={handleChange}
                placeholder="Full name"
                icon={User}
                error={errors.contactPerson}
              />
              <FormField
                id="signup-phone"
                name="phone"
                type="tel"
                label="Contact phone number"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+61 400 000 000"
                icon={Phone}
                error={errors.phone}
              />
            </div>

            <FormField
              id="signup-email"
              name="email"
              type="email"
              label="Official email address"
              value={formData.email}
              onChange={handleChange}
              placeholder="relief@organization.org"
              autoComplete="email"
              icon={Mail}
              error={errors.email}
            />
          </>
        ) : (
          <>
            <FormField
              id="signup-fullname"
              name="fullName"
              label="Full name"
              value={formData.fullName}
              onChange={handleChange}
              placeholder="Enter your full name"
              autoComplete="name"
              icon={User}
              error={errors.fullName}
            />

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField
                id="signup-email"
                name="email"
                type="email"
                label="Email address"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                autoComplete="email"
                icon={Mail}
                error={errors.email}
              />
              <FormField
                id="signup-phone"
                name="phone"
                type="tel"
                label="Phone number"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+61 400 000 000"
                autoComplete="tel"
                icon={Phone}
                error={errors.phone}
              />
            </div>
          </>
        )}

        {/* Password pair */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <FormField
            id="signup-password"
            name="password"
            type="password"
            label="Password"
            value={formData.password}
            onChange={handleChange}
            placeholder="Min. 8 chars (Aa1!)"
            autoComplete="new-password"
            icon={Lock}
            error={errors.password}
          />
          <FormField
            id="signup-confirm-password"
            name="confirmPassword"
            type="password"
            label="Confirm password"
            value={formData.confirmPassword}
            onChange={handleChange}
            placeholder="Re-enter password"
            autoComplete="new-password"
            icon={Lock}
            error={errors.confirmPassword}
          />
        </div>

        {/* Role-specific location / logistics fields */}
        {selectedRole === 'donor' && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField
              id="signup-city"
              name="city"
              label="City"
              value={formData.city}
              onChange={handleChange}
              placeholder="e.g., Sydney"
              icon={MapPin}
              error={errors.city}
            />
            <FormField
              id="donor-pickup-address"
              name="pickupAddress"
              label="Pickup address"
              value={formData.pickupAddress}
              onChange={handleChange}
              placeholder="Street, apartment or landmark"
              icon={MapPin}
              error={errors.pickupAddress}
            />
          </div>
        )}

        {selectedRole === 'ngo' && (
          <>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField
                id="signup-city"
                name="city"
                label="City"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g., Sydney"
                icon={MapPin}
                error={errors.city}
              />
              <FormField
                id="ngo-reg-id"
                name="orgRegId"
                label="Organization registration ID"
                value={formData.orgRegId}
                onChange={handleChange}
                placeholder="e.g., NGO-2026-441"
                optional
                icon={Hash}
              />
            </div>

            <FormField
              id="ngo-address"
              name="orgAddress"
              label="Organization address"
              value={formData.orgAddress}
              onChange={handleChange}
              placeholder="Full shelter or distribution center address"
              icon={MapPin}
              error={errors.orgAddress}
            />
          </>
        )}

        {selectedRole === 'volunteer' && (
          <>
            <FormField
              id="signup-city"
              name="city"
              label="City"
              value={formData.city}
              onChange={handleChange}
              placeholder="e.g., Sydney"
              icon={MapPin}
              error={errors.city}
            />

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField
                id="volunteer-transport"
                name="transportAvailability"
                label="Transport availability"
                value={formData.transportAvailability}
                onChange={handleChange}
                placeholder="Select transport"
                options={['Bike', 'Car', 'Other', 'No vehicle']}
                error={errors.transportAvailability}
              />
              <FormField
                id="volunteer-availability"
                name="availability"
                label="Availability"
                value={formData.availability}
                onChange={handleChange}
                placeholder="Select schedule"
                options={['Weekdays', 'Weekends', 'Both']}
                error={errors.availability}
              />
            </div>
          </>
        )}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="wh-btn-primary mt-1 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-blue-600/35 active:scale-[0.99] disabled:opacity-60"
      >
        {isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ArrowRight className="h-4 w-4" />
        )}
        <span>
          {isSubmitting ? 'Creating account...' : `Register as ${roleMeta.label}`}
        </span>
      </button>

      <p className="pt-1 text-center text-xs text-[var(--wh-ink-secondary)]">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-[#1d4ed8] transition-colors hover:text-[#1e40af]"
        >
          Sign in instead
        </Link>
      </p>
    </form>
  )
}
