import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import Login from './pages/Login'
import Register from './pages/Register'
import Scan from './pages/Scan'
import GuardDashboard from './pages/guard/Dashboard'
import PatrolRound from './pages/guard/PatrolRound'
import GuardLeaveRequest from './pages/guard/LeaveRequest'
import AdminDashboard from './pages/admin/Dashboard'
import CheckpointManagement from './pages/admin/Checkpoints'
import QRCodeDownload from './pages/admin/QRCodeDownload'
import LiveBoard from './pages/admin/LiveBoard'
import GuardManagement from './pages/admin/GuardManagement'
import GuardApproval from './pages/admin/GuardApproval'
import Reports from './pages/admin/Reports'
import RosterManagement from './pages/admin/RosterManagement'
import ShiftTemplates from './pages/admin/ShiftTemplates'
import ScheduleManagement from './pages/admin/ScheduleManagement'
import LeaveManagement from './pages/admin/LeaveManagement'

function App() {
  console.log('App component rendering')

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/scan" element={<Scan />} />

      <Route path="/guard" element={<ProtectedRoute><GuardDashboard /></ProtectedRoute>} />
      <Route path="/guard/patrol/:roundId" element={<ProtectedRoute><PatrolRound /></ProtectedRoute>} />
      <Route path="/guard/leave-request" element={<ProtectedRoute><GuardLeaveRequest /></ProtectedRoute>} />

      <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/checkpoints" element={<AdminRoute><CheckpointManagement /></AdminRoute>} />
      <Route path="/admin/qr-codes" element={<AdminRoute><QRCodeDownload /></AdminRoute>} />
      <Route path="/admin/live-board" element={<AdminRoute><LiveBoard /></AdminRoute>} />
      <Route path="/admin/guards" element={<AdminRoute><GuardManagement /></AdminRoute>} />
      <Route path="/admin/guards/approval" element={<AdminRoute><GuardApproval /></AdminRoute>} />
      <Route path="/admin/roster" element={<AdminRoute><RosterManagement /></AdminRoute>} />
      <Route path="/admin/reports" element={<AdminRoute><Reports /></AdminRoute>} />
      <Route path="/admin/shift-templates" element={<AdminRoute><ShiftTemplates /></AdminRoute>} />
      <Route path="/admin/schedule" element={<AdminRoute><ScheduleManagement /></AdminRoute>} />
      <Route path="/admin/leave-requests" element={<AdminRoute><LeaveManagement /></AdminRoute>} />

      <Route path="/" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  console.log('ProtectedRoute check:', { user: user?.email, role: user?.role, loading })

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
        <p className="text-gray-600">Loading...</p>
      </div>
    )
  }

  if (!user) {
    console.log('No user, redirecting to login')
    return <Navigate to="/login" replace />
  }

  // If admin tries to access guard routes, redirect to admin dashboard
  if (user.role === 'admin') {
    console.log('Admin accessing guard route, redirecting to /admin')
    return <Navigate to="/admin" replace />
  }

  // If guard is not approved, they shouldn't access routes
  if (user.status !== 'approved') {
    console.log('Guard not approved, redirecting to login')
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  console.log('AdminRoute check:', { user: user?.email, role: user?.role, loading })

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
        <p className="text-gray-600">Loading...</p>
      </div>
    )
  }

  if (!user) {
    console.log('No user in AdminRoute, redirecting to login')
    return <Navigate to="/login" replace />
  }

  if (user.role !== 'admin') {
    console.log('Non-admin accessing admin route, redirecting to /guard')
    return <Navigate to="/guard" replace />
  }

  console.log('Admin authenticated, rendering admin content')
  return <>{children}</>
}

export default App
