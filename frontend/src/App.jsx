import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { SnowfallOverlay } from './components/effects/SnowfallOverlay'
import { Login } from './pages/Login'
import { Signup } from './pages/Signup'

export function App() {
  const [selectedRole, setSelectedRole] = useState('donor')

  return (
    <BrowserRouter>
      <SnowfallOverlay />
      <Routes>
        <Route
          path="/login"
          element={
            <Login
              selectedRole={selectedRole}
              onSelectRole={setSelectedRole}
            />
          }
        />
        <Route
          path="/signup"
          element={
            <Signup
              selectedRole={selectedRole}
              onSelectRole={setSelectedRole}
            />
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
