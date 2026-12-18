import { Amplify } from 'aws-amplify'

const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID
const userPoolClientId = import.meta.env.VITE_COGNITO_CLIENT_ID

let configured = false

export function configureAmplify() {
  if (configured) return
  if (!userPoolId || !userPoolClientId) {
    console.warn(
      'Cognito environment variables are missing. Check frontend/.env.local.',
    )
    return
  }

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        loginWith: {
          email: true,
        },
        signUpVerificationMethod: 'code',
        userAttributes: {
          email: {
            required: true,
          },
        },
      },
    },
  })

  configured = true
}

export function getApiBaseUrl() {
  const raw = import.meta.env.VITE_API_BASE_URL || ''
  if (!raw || raw === 'YOUR_API_URL') return ''
  return raw.replace(/\/+$/, '')
}
