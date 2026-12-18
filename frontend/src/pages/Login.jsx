import { AuthLayout } from '../components/auth/AuthLayout'
import { RoleSelector } from '../components/auth/RoleSelector'
import { LoginForm } from '../components/auth/LoginForm'

export function Login({ selectedRole, onSelectRole }) {
  return (
    <AuthLayout
      mode="login"
      title="Welcome back"
      subtitle="Select your role and sign in to coordinate winter relief."
      selectedRole={selectedRole}
    >
      <RoleSelector selectedRole={selectedRole} onSelectRole={onSelectRole} />
      <LoginForm selectedRole={selectedRole} />
    </AuthLayout>
  )
}
