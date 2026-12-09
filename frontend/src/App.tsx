import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import Login from './pages/Login'
import Register from './pages/Register'
import GuardDashboard from './pages/guard/Dashboard'
import PatrolRound from './pages/guard/PatrolRound'
import AdminDashboard from './pages/admin/Dashboard'
import CheckpointManagement from './pages/admin/CheckpointManagement'
import GuardManagement from './pages/admin/GuardManagement'
import GuardApproval from './pages/admin/GuardApproval'
import Reports from './pages/admin/Reports'
import RosterManagement from './pages/admin/RosterManagement'

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route path="/guard" element={<ProtectedRoute><GuardDashboard /></ProtectedRoute>} />
      <Route path="/guard/patrol/:roundId" element={<ProtectedRoute><PatrolRound /></ProtectedRoute>} />

      <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/checkpoints" element={<AdminRoute><CheckpointManagement /></AdminRoute>} />
      <Route path="/admin/guards" element={<AdminRoute><GuardManagement /></AdminRoute>} />
      <Route path="/admin/guards/approval" element={<AdminRoute><GuardApproval /></AdminRoute>} />
      <Route path="/admin/roster" element={<AdminRoute><RosterManagement /></AdminRoute>} />
      <Route path="/admin/reports" element={<AdminRoute><Reports /></AdminRoute>} />

      <Route path="/" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <div className="flex items-center justify-center h-screen">Loading...</div>
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  // If admin tries to access guard routes, redirect to admin dashboard
  if (user.role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  // If guard is not approved, they shouldn't access routes
  if (user.status !== 'approved') {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <div className="flex items-center justify-center h-screen">Loading...</div>
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (user.role !== 'admin') {
    return <Navigate to="/guard" replace />
  }

  return <>{children}</>
}

export default App
