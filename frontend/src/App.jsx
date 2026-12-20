import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import { AppQueryProvider } from './query/QueryProvider'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { PixelSnowflakeDecor } from './components/snow/PixelSnowflakeDecor'
import { Login } from './pages/Login'
import { NotFoundPage } from './pages/NotFoundPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { ProfilePage } from './pages/ProfilePage'
import { Signup } from './pages/Signup'
import { AdminDashboard } from './pages/admin/AdminDashboard'
import { AdminLogin } from './pages/admin/AdminLogin'
import { DonorDashboard } from './pages/dashboards/DonorDashboard'
import { NgoDashboard } from './pages/dashboards/NgoDashboard'
import { PendingVerification } from './pages/dashboards/PendingVerification'
import { VolunteerDashboard } from './pages/dashboards/VolunteerDashboard'
import { DonorTrackingPage } from './pages/donor/DonorTrackingPage'
import { MyDonationsPage } from './pages/donor/MyDonationsPage'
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
      <AppQueryProvider>
        <BrowserRouter>
        <PixelSnowflakeDecor />
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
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

          {/* Donor Routes */}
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
                <MyDonationsPage key="donor-list" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/donations/new"
            element={
              <ProtectedRoute allowedRoles={['DONOR']}>
                <MyDonationsPage key="donor-create" initialCreate />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/tracking"
            element={
              <ProtectedRoute allowedRoles={['DONOR']}>
                <DonorTrackingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/donor/notifications"
            element={
              <ProtectedRoute allowedRoles={['DONOR']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />

          {/* NGO Workspace Routes (ACTIVE NGO only) */}
          <Route
            path="/dashboard/ngo"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <Navigate to="/ngo" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="overview" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/matches"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="matches" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/donations"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="discover" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/accepted"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="accepted" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/requirements"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="requirements" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/volunteers"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="volunteers" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/tracking"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="tracking" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/notifications"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="notifications" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ngo/profile"
            element={
              <ProtectedRoute allowedRoles={['NGO']}>
                <NgoDashboard section="profile" />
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

          {/* Volunteer Routes (ACTIVE VOLUNTEER only) */}
          <Route
            path="/dashboard/volunteer"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <Navigate to="/volunteer" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="overview" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/pickups"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="pickups" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/claims"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="claims" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/assignments"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="assignments" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/delivery"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="delivery" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/collection-points"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="collection-points" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/shelter-needs"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="shelter-needs" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/history"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="history" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/notifications"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="notifications" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer/profile"
            element={
              <ProtectedRoute allowedRoles={['VOLUNTEER']}>
                <VolunteerDashboard section="profile" />
              </ProtectedRoute>
            }
          />

          {/* Shared Authenticated Profile */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowPendingNgo allowPendingReview>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
      </AppQueryProvider>
    </AuthProvider>
  )
}

export default App
