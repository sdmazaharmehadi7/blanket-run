import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Hash,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
} from 'lucide-react'
import { FormField } from './FormField'
import { getRoleMeta } from '../../utils/roles'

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

export function SignupForm({ selectedRole }) {
  const roleMeta = getRoleMeta(selectedRole)
  const [formData, setFormData] = useState(INITIAL_VALUES)
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState(null)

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
    } else {
      if (!formData.fullName.trim()) {
        nextErrors.fullName = 'Full name is required.'
      }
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

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!validate()) {
      setFeedback({
        type: 'error',
        text: 'Please review the highlighted fields to continue.',
      })
      return
    }

    setFeedback({
      type: 'success',
      text: `Frontend validation passed for ${roleMeta.label} registration (${formData.email.trim()}). Backend account creation is not connected yet.`,
    })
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
                placeholder="+1 (555) 234-5678"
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
                placeholder="+1 (555) 234-5678"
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
            placeholder="Min. 8 characters"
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
              placeholder="e.g., Seattle"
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
                placeholder="e.g., Seattle"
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
              placeholder="e.g., Seattle"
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
        className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 active:scale-[0.99]"
      >
        <span>Register as {roleMeta.label}</span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <p className="pt-1 text-center text-xs text-slate-500">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-blue-600 transition-colors hover:text-blue-700"
        >
          Sign in instead
        </Link>
      </p>
    </form>
  )
}
