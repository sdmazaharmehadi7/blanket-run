import { AuthLayout } from '../components/auth/AuthLayout'
import { RoleSelector } from '../components/auth/RoleSelector'
import { SignupForm } from '../components/auth/SignupForm'

export function Signup({ selectedRole, onSelectRole }) {
  return (
    <AuthLayout
      mode="signup"
      title="Join Blanket Run"
      subtitle="Choose how you want to help and create your relief account."
      selectedRole={selectedRole}
    >
      <RoleSelector selectedRole={selectedRole} onSelectRole={onSelectRole} />
      <SignupForm selectedRole={selectedRole} />
    </AuthLayout>
  )
}
