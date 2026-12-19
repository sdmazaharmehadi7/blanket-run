import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { PixelSnowflakeDecor } from './components/snow/PixelSnowflakeDecor'
import { Login } from './pages/Login'
import { ProfilePage } from './pages/ProfilePage'
import { Signup } from './pages/Signup'
import { AdminDashboard } from './pages/admin/AdminDashboard'
import { AdminLogin } from './pages/admin/AdminLogin'
import { DonorDashboard } from './pages/dashboards/DonorDashboard'
import { MyDonationsPage } from './pages/donor/MyDonationsPage'
import { NgoDashboard } from './pages/dashboards/NgoDashboard'
import { PendingVerification } from './pages/dashboards/PendingVerification'
import { VolunteerDashboard } from './pages/dashboards/VolunteerDashboard'
import { initSnow } from './snow/snow.js'
import { getDashboardPathForProfile } from './utils/roles'

function PublicAuthRoute({ children }) {
  const { isAuthenticated, isLoading, profile } = useAuth()
  if (!isLoading && isAuthenticated && profile) {
    return <Navigate to={getDashboardPathForProfile(profile)} replace />
  }
  return children
}

export function App() {
  const [selectedRole, setSelectedRole] = useState('donor')

  useEffect(() => initSnow(), [])

  return (
    <AuthProvider>
      <BrowserRouter>
        <PixelSnowflakeDecor />
        <Routes>
          <Route
            path="/login"
            element={
              <PublicAuthRoute>
                <Login
                  selectedRole={selectedRole}
                  onSelectRole={setSelectedRole}
                />
              </PublicAuthRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicAuthRoute>
                <Signup
                  selectedRole={selectedRole}
                  onSelectRole={setSelectedRole}
                />
              </PublicAuthRoute>
            }
          />
          <Route
            path="/admin/login"
            element={
              <PublicAuthRoute>
                <AdminLogin />
              </PublicAuthRoute>
            }
          />
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/donor"
            element={
              <ProtectedRoute allowedRoles={['DONOR']}>
                <DonorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/donations"
            element={
              <ProtectedRoute allowedRoles={['DONOR']}>
                <MyDonationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/ngo"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/pending"
            element={
              <ProtectedRoute allowedRoles={['NGO']} allowPendingNgo>
                <PendingVerification />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/pending-review"
            element={
              <ProtectedRoute allowPendingNgo allowPendingReview>
                <PendingVerification />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/volunteer"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowPendingNgo allowPendingReview>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
